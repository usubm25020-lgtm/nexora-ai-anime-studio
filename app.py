
"""
NEXORA STUDIO v2.0 — Neural TTS Backend & Frontend Host
Supports deep cinematic pitch/rate tuning via edge-tts and streams MP3 directly
from memory (zero temp files), while serving index.html at the root URL.
"""

import asyncio
import io
import os
from flask import Flask, Response, jsonify, request, send_from_directory
from flask_cors import CORS
import edge_tts

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__, static_folder=BASE_DIR)
CORS(app, resources={r"/*": {"origins": "*"}})

ALLOWED_VOICES = {
    "hi-IN-MadhurNeural",
    "hi-IN-SwaraNeural",
    "en-IN-PrabhatNeural",
    "en-IN-NeerjaNeural",
}


async def synthesize_mp3_bytes(text: str, voice: str, rate: str = "-6%", pitch: str = "-7Hz") -> bytes:
    """Streams edge-tts audio chunks into an in-memory buffer."""
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate, pitch=pitch)
    buffer = io.BytesIO()
    async for chunk in communicate.stream():
        if chunk["type"] == "audio":
            buffer.write(chunk["data"])
    audio_bytes = buffer.getvalue()
    if not audio_bytes:
        raise RuntimeError("Edge-TTS returned empty audio stream.")
    return audio_bytes


@app.route("/", methods=["GET"])
def serve_studio():
    """Serves the single-file NEXORA STUDIO web application."""
    index_path = os.path.join(BASE_DIR, "index.html")
    if os.path.exists(index_path):
        return send_from_directory(BASE_DIR, "index.html")
    return jsonify({
        "service": "NEXORA STUDIO Neural TTS Engine",
        "status": "ok",
        "voices": sorted(ALLOWED_VOICES),
        "note": "Upload index.html next to app.py to serve the web UI at /"
    })


@app.route("/api/health", methods=["GET"])
def health_check():
    return jsonify({
        "service": "NEXORA STUDIO Neural TTS Engine v2.0",
        "status": "ok",
        "voices": sorted(ALLOWED_VOICES)
    })


@app.route("/api/tts", methods=["POST", "OPTIONS"])
def api_tts():
    if request.method == "OPTIONS":
        return ("", 204)

    try:
        payload = request.get_json(silent=True) or {}
        text = str(payload.get("text", "")).strip()
        voice = str(payload.get("voice", "hi-IN-MadhurNeural")).strip()
        rate = str(payload.get("rate", "-6%")).strip() or "-6%"
        pitch = str(payload.get("pitch", "-7Hz")).strip() or "-7Hz"

        if not text:
            return jsonify({"error": "Missing 'text' field."}), 400
        if voice not in ALLOWED_VOICES:
            voice = "hi-IN-MadhurNeural"

        # Sanitize rate/pitch formats so edge-tts never throws ValueError
        if not (rate.endswith("%") and (rate.startswith("+") or rate.startswith("-") or rate == "0%")):
            rate = "-6%"
        if not (pitch.endswith("Hz") and (pitch.startswith("+") or pitch.startswith("-"))):
            pitch = "-7Hz"

        mp3_data = asyncio.run(synthesize_mp3_bytes(text=text, voice=voice, rate=rate, pitch=pitch))

        return Response(
            mp3_data,
            status=200,
            mimetype="audio/mpeg",
            headers={
                "Content-Disposition": "inline; filename=nexora_voice.mp3",
                "Cache-Control": "no-store"
            }
        )
    except Exception as exc:
        return jsonify({"error": f"TTS synthesis failed: {str(exc)}"}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)
