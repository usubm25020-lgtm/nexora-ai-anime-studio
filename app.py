import os, io, re, glob, time, hashlib, asyncio, subprocess, tempfile
from flask import Flask, request, send_file, send_from_directory, jsonify
import edge_tts

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 120 * 1024 * 1024
BASE = os.path.dirname(os.path.abspath(__file__))
TEMP = os.path.join(BASE, "temp")
os.makedirs(TEMP, exist_ok=True)

VOICES = {
    "bn-BD-NabanitaNeural", "bn-BD-PradeepNeural",
    "hi-IN-SwaraNeural", "hi-IN-MadhurNeural",
    "en-US-AriaNeural", "en-US-GuyNeural",
}


def trim_cache(limit=300):
    files = sorted(glob.glob(os.path.join(TEMP, "*.mp3")), key=os.path.getmtime)
    for f in files[: max(0, len(files) - limit)]:
        try:
            os.remove(f)
        except OSError:
            pass


@app.get("/")
def index():
    return send_from_directory(BASE, "index.html")


@app.get("/api/health")
def health():
    return jsonify(ok=True)


@app.post("/api/tts")
def tts():
    d = request.get_json(silent=True) or {}
    text = str(d.get("text", "")).strip()[:600]
    voice = d.get("voice")
    rate = str(d.get("rate", "+0%"))
    pitch = str(d.get("pitch", "+0Hz"))
    if not text or voice not in VOICES or not re.fullmatch(r"[+-]\d{1,2}%", rate) or not re.fullmatch(r"[+-]\d{1,3}Hz", pitch):
        return jsonify(error="bad request"), 400
    key = hashlib.sha1(f"{voice}|{rate}|{pitch}|{text}".encode()).hexdigest()
    path = os.path.join(TEMP, key + ".mp3")
    if not os.path.exists(path):
        try:
            part = path + ".part"
            asyncio.run(edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(part))
            os.replace(part, path)
            trim_cache()
        except Exception as e:
            return jsonify(error=str(e)[:200]), 502
    return send_file(path, mimetype="audio/mpeg")


@app.post("/api/convert")
def convert():
    f = request.files.get("video")
    if not f:
        return jsonify(error="no file"), 400
    with tempfile.TemporaryDirectory(dir=TEMP) as tmp:
        src, out = os.path.join(tmp, "in.webm"), os.path.join(tmp, "out.mp4")
        f.save(src)
        try:
            r = subprocess.run(
                ["ffmpeg", "-y", "-i", src, "-c:v", "libx264", "-preset", "ultrafast",
                 "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k",
                 "-movflags", "+faststart", out],
                capture_output=True, timeout=540,
            )
        except subprocess.TimeoutExpired:
            return jsonify(error="timeout"), 504
        if r.returncode != 0 or not os.path.exists(out):
            return jsonify(error="ffmpeg failed"), 500
        with open(out, "rb") as fh:
            data = io.BytesIO(fh.read())
    return send_file(data, mimetype="video/mp4", as_attachment=True, download_name="golpo.mp4")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 10000)))
