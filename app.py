import os, io, re, glob, time, hashlib, asyncio, subprocess, tempfile, urllib.request, urllib.parse
from flask import Flask, request, send_file, send_from_directory, jsonify
import edge_tts

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 120 * 1024 * 1024
BASE = os.path.dirname(os.path.abspath(__file__))
TEMP = os.path.join(BASE, "temp")
os.makedirs(TEMP, exist_ok=True)

VOICES = {
    "en-IN-NeerjaNeural", "en-IN-PrabhatNeural",
    "hi-IN-SwaraNeural", "hi-IN-MadhurNeural",
    "bn-BD-NabanitaNeural", "bn-BD-PradeepNeural",
    "en-US-AriaNeural", "en-US-GuyNeural",
}
EDGE = {"bad_until": 0}
UA = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36"


def trim_cache(limit=300):
    files = sorted(glob.glob(os.path.join(TEMP, "*.mp3")), key=os.path.getmtime)
    for f in files[: max(0, len(files) - limit)]:
        try:
            os.remove(f)
        except OSError:
            pass


def chunks(text, n=180):
    out, cur = [], ""
    for p in re.split(r"(?<=[.!?।…,])\s+", text):
        while len(p) > n:
            out.append(p[:n])
            p = p[n:]
        if len(cur) + len(p) + 1 <= n:
            cur = (cur + " " + p).strip()
        else:
            if cur:
                out.append(cur)
            cur = p
    if cur:
        out.append(cur)
    return out


def google_tts(text, voice):
    host = "translate.google.co.in" if voice.startswith("en-IN") else "translate.google.com"
    lang = "en" if voice.startswith("en") else voice[:2]
    data = b""
    for part in chunks(text):
        url = f"https://{host}/translate_tts?ie=UTF-8&client=tw-ob&tl={lang}&q={urllib.parse.quote(part)}"
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=20) as r:
            data += r.read()
    if len(data) < 500:
        raise RuntimeError("empty audio")
    return data


async def edge_save(text, voice, rate, pitch, path):
    await asyncio.wait_for(edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(path), 30)


def served(path, engine):
    resp = send_file(path, mimetype="audio/mpeg")
    resp.headers["X-Engine"] = engine
    return resp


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
    if (not text or voice not in VOICES or not re.fullmatch(r"[+-]\d{1,2}%", rate)
            or not re.fullmatch(r"[+-]\d{1,3}Hz", pitch)):
        return jsonify(error="bad request"), 400
    key = hashlib.sha1(f"{voice}|{rate}|{pitch}|{text}".encode()).hexdigest()
    p_edge = os.path.join(TEMP, key + ".mp3")
    p_g = os.path.join(TEMP, key + ".g.mp3")
    if os.path.exists(p_edge):
        return served(p_edge, "edge")
    errs = []
    if time.time() > EDGE["bad_until"]:
        try:
            asyncio.run(edge_save(text, voice, rate, pitch, p_edge + ".part"))
            os.replace(p_edge + ".part", p_edge)
            trim_cache()
            return served(p_edge, "edge")
        except Exception as e:
            EDGE["bad_until"] = time.time() + 90
            errs.append("microsoft: " + (str(e) or e.__class__.__name__)[:120])
    else:
        errs.append("microsoft: recently failed, backup use hochche")
    if os.path.exists(p_g):
        return served(p_g, "google")
    try:
        with open(p_g, "wb") as fh:
            fh.write(google_tts(text, voice))
        trim_cache()
        return served(p_g, "google")
    except Exception as e:
        errs.append("google: " + (str(e) or e.__class__.__name__)[:120])
        try:
            os.remove(p_g)
        except OSError:
            pass
    return jsonify(error=" | ".join(errs)), 502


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
                 "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out],
                capture_output=True, timeout=540)
        except subprocess.TimeoutExpired:
            return jsonify(error="timeout"), 504
        if r.returncode != 0 or not os.path.exists(out):
            return jsonify(error="ffmpeg failed"), 500
        with open(out, "rb") as fh:
            data = io.BytesIO(fh.read())
    return send_file(data, mimetype="video/mp4", as_attachment=True, download_name="golpo.mp4")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 10000)))
