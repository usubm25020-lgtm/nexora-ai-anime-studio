
"""
NEXORA STUDIO — Production Flask + Edge-TTS Backend
Ready for Render deployment:
    gunicorn app:app --bind 0.0.0.0:$PORT --timeout 120
"""

import asyncio
import base64
import io
import logging
import os
from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS
import edge_tts

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("nexora-tts")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "*"}})

ALLOWED_VOICES = {
    "hi-IN-MadhurNeural",
    "hi-IN-SwaraNeural",
    "en-IN-PrabhatNeural",
    "en-IN-NeerjaNeural",
}
DEFAULT_VOICE = "hi-IN-MadhurNeural"


async def synthesize_mp3_bytes(text: str, voice: str, rate: str = "+0%", pitch: str = "+0Hz") -> bytes:
    """Stream neural TTS audio from edge-tts directly into an in-memory buffer."""
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    buffer = io.BytesIO()
    async for chunk in communicate.stream():
        if chunk.get("type") == "audio" and chunk.get("data"):
            buffer.write(chunk["data"])
    audio_bytes = buffer.getvalue()
    if not audio_bytes:
        raise RuntimeError("Edge-TTS returned an empty audio stream.")
    return audio_bytes


@app.route("/", methods=["GET"])
def serve_studio():
    """Serve the NEXORA STUDIO frontend (index.html) directly at the root URL."""
    index_path = os.path.join(BASE_DIR, "index.html")
    if os.path.exists(index_path):
        return send_from_directory(BASE_DIR, "index.html")
    return jsonify({
        "status": "ok",
        "service": "NEXORA STUDIO Neural TTS Engine",
        "note": "index.html not found next to app.py. Upload index.html to the same folder to load the Studio UI.",
        "voices": sorted(ALLOWED_VOICES),
    }), 200


@app.route("/health", methods=["GET"])
def health_check():
    """Health check endpoint for Render monitoring."""
    return jsonify({
        "status": "ok",
        "service": "NEXORA STUDIO Neural TTS Engine",
        "voices": sorted(ALLOWED_VOICES),
    }), 200


@app.route("/api/tts", methods=["POST", "OPTIONS"])
def api_tts():
    """
    Synthesize Hinglish / Hindi / Indian-English speech via Edge-TTS.
    Returns raw `audio/mpeg` binary by default, or Base64 JSON if `format == "json"`.
    """
    if request.method == "OPTIONS":
        return ("", 204)

    try:
        data = request.get_json(silent=True) or {}
        text = str(data.get("text", "")).strip()
        voice = str(data.get("voice", DEFAULT_VOICE)).strip() or DEFAULT_VOICE
        rate = str(data.get("rate", "+0%")).strip() or "+0%"
        pitch = str(data.get("pitch", "+0Hz")).strip() or "+0Hz"
        out_format = str(data.get("format", "binary")).strip().lower()

        if not text:
            return jsonify({"error": "Missing required 'text' field."}), 400
        if len(text) > 5000:
            return jsonify({"error": "Text exceeds maximum length of 5000 characters."}), 400
        if voice not in ALLOWED_VOICES:
            logger.warning("Requested unsupported voice '%s'; falling back to '%s'", voice, DEFAULT_VOICE)
            voice = DEFAULT_VOICE

        audio_bytes = asyncio.run(synthesize_mp3_bytes(text=text, voice=voice, rate=rate, pitch=pitch))

        if out_format == "json":
            return jsonify({
                "voice": voice,
                "mime": "audio/mpeg",
                "audio_base64": base64.b64encode(audio_bytes).decode("ascii"),
            }), 200

        return Response(
            audio_bytes,
            status=200,
            mimetype="audio/mpeg",
            headers={
                "Content-Disposition": 'inline; filename="nexora-voiceover.mp3"',
                "Cache-Control": "no-store",
            },
        )
    except Exception as exc:
        logger.exception("TTS synthesis failed")
        return jsonify({"error": f"TTS synthesis failed: {str(exc)}"}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=False)
