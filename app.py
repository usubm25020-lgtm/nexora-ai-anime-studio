import asyncio
import io
import os
from flask import Flask, request, send_file, jsonify, send_from_directory
from flask_cors import CORS
import edge_tts

app = Flask(__name__, static_folder=".")
CORS(app, resources={r"/*": {"origins": "*"}})


@app.route("/")
def serve_index():
    if os.path.exists("index.html"):
        return send_from_directory(".", "index.html")
    return jsonify({"status": "ok", "service": "NEXORA Render TTS Backend"})


@app.route("/health")
def health():
    return jsonify({"status": "healthy"})


@app.route("/api/tts", methods=["POST", "OPTIONS"])
def generate_tts():
    if request.method == "OPTIONS":
        return ("", 204)

    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    voice = (data.get("voice") or "hi-IN-MadhurNeural").strip()
    rate = (data.get("rate") or "-6%").strip()

    if not text:
        return jsonify({"error": "Text is required"}), 400

    async def _synthesize():
        communicate = edge_tts.Communicate(text=text, voice=voice, rate=rate)
        audio_buffer = io.BytesIO()
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_buffer.write(chunk["data"])
        audio_buffer.seek(0)
        return audio_buffer

    try:
        mp3_stream = asyncio.run(_synthesize())
        if mp3_stream.getbuffer().nbytes < 256:
            return jsonify({"error": "Generated audio was empty"}), 500

        return send_file(
            mp3_stream,
            mimetype="audio/mpeg",
            as_attachment=False,
            download_name="voice.mp3"
        )
    except Exception as e:
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
