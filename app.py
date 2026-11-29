import os
import re
import time
import base64
import shutil
import asyncio
import tempfile
import subprocess
from typing import Tuple

from flask import Flask, request, jsonify, send_file

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

# ==============================================================================
# NEXORA DECODING STUDIO v28.0 — STUDIO VOICE MASTERING BACKEND
# Lightweight, Zero-RAM-Crash API powering the 60fps GPU HTML5 Canvas Studio
# ==============================================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 50 * 1024 * 1024

HAS_FFMPEG = shutil.which("ffmpeg") is not None
HAS_FFPROBE = shutil.which("ffprobe") is not None


def probe_duration(path: str) -> float:
    if not HAS_FFPROBE or not os.path.exists(path):
        return 0.0
    try:
        res = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                path,
            ],
            capture_output=True, text=True, check=True,
        )
        return float(res.stdout.strip())
    except Exception:
        return 0.0


def sanitize_text(raw: str) -> str:
    txt = str(raw or "")
    txt = txt.replace("—", ", ").replace("–", ", ").replace("…", "...")
    txt = re.sub(r"[\r\n\t]+", " ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def pick_voice_config(speaker: str, voice_mode: str, emotion: str) -> Tuple[str, str]:
    """
    Always keeps pitch at +0Hz so Microsoft edge-tts never rejects requests.
    Delivers natural documentary pacing tailored for DecodingYT storytelling.
    """
    sp = (speaker or "narrator").lower().strip()
    emo = (emotion or "documentary").lower().strip()

    if voice_mode == "builtin_multi":
        if sp == "female":
            rate = "-5%" if emo in ("whisper", "sad") else "-1%"
            return "hi-IN-SwaraNeural", rate
        if sp == "male":
            rate = "-6%" if emo in ("whisper", "sad") else "-3%"
            return "hi-IN-MadhurNeural", rate

    # Default: Deep, composed documentary narrator
    if emo in ("whisper", "sad"):
        return "hi-IN-MadhurNeural", "-6%"
    if emo == "urgent":
        return "hi-IN-MadhurNeural", "+2%"
    return "hi-IN-MadhurNeural", "-4%"


def synthesize_edge_tts(text: str, voice: str, rate: str, dst_mp3: str) -> None:
    last_err = None
    for attempt in range(4):
        try:
            use_rate = rate if attempt < 2 else "+0%"

            async def _run():
                comm = edge_tts.Communicate(text, voice=voice, rate=use_rate, pitch="+0Hz")
                await comm.save(dst_mp3)

            loop = asyncio.new_event_loop()
            try:
                loop.run_until_complete(_run())
            finally:
                loop.close()

            if os.path.exists(dst_mp3) and os.path.getsize(dst_mp3) > 300:
                return
        except Exception as exc:
            last_err = exc
            time.sleep(0.45 * (attempt + 1))

    raise RuntimeError(f"Voice server timeout ({last_err})")


def master_studio_voice(raw_mp3: str, out_mp3: str, speaker: str) -> None:
    """
    Broadcast-grade vocal mastering chain (NO asetrate distortion, NO robotic echo):
    - 65Hz highpass: removes sub rumble
    - 105Hz +4.2dB: deep chest baritone warmth
    - 270Hz -2.8dB: removes boxy/muddy TTS resonance
    - 3400Hz +2.4dB: crystal-clear vocal presence
    - 6800Hz -1.8dB: smooth de-esser
    - Gentle compressor + YouTube -14 LUFS loudness normalization
    """
    if not HAS_FFMPEG:
        shutil.copyfile(raw_mp3, out_mp3)
        return

    bass_boost = "4.5" if speaker != "female" else "2.2"
    full_chain = (
        "highpass=f=65,"
        f"equalizer=f=105:t=q:w=1.1:g={bass_boost},"
        "equalizer=f=270:t=q:w=1.3:g=-2.8,"
        "equalizer=f=3400:t=q:w=1.3:g=2.4,"
        "equalizer=f=6800:t=q:w=1.5:g=-1.8,"
        "acompressor=threshold=0.125:ratio=2.8:attack=5:release=110:makeup=1.5,"
        "loudnorm=I=-14:TP=-1.5:LRA=9"
    )
    res = subprocess.run(
        [
            "ffmpeg", "-y", "-i", raw_mp3,
            "-af", full_chain,
            "-ar", "44100", "-ac", "2", "-b:a", "192k",
            out_mp3,
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    if res.returncode == 0 and os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 500:
        return

    # Safe fallback chain if loudnorm isn't available on a build
    fallback_chain = (
        "highpass=f=65,"
        f"equalizer=f=105:t=q:w=1.1:g={bass_boost},"
        "equalizer=f=270:t=q:w=1.3:g=-2.5,"
        "equalizer=f=3400:t=q:w=1.3:g=2.2,"
        "acompressor=threshold=0.125:ratio=2.5:attack=5:release=110:makeup=1.4"
    )
    res2 = subprocess.run(
        [
            "ffmpeg", "-y", "-i", raw_mp3,
            "-af", fallback_chain,
            "-ar", "44100", "-ac", "2", "-b:a", "192k",
            out_mp3,
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    if res2.returncode != 0 or not os.path.exists(out_mp3):
        shutil.copyfile(raw_mp3, out_mp3)


@app.route("/")
def index():
    return send_file(os.path.join(BASE_DIR, "index.html"))


@app.route("/api/health")
def api_health():
    return jsonify({
        "ok": True,
        "engine": "NEXORA_DECODING_V28",
        "ffmpeg": HAS_FFMPEG,
        "tts": HAS_EDGE_TTS,
    })


@app.route("/api/tts", methods=["POST"])
def api_tts():
    if not HAS_EDGE_TTS:
        return jsonify({"error": "edge-tts is not installed on server."}), 500

    data = request.get_json(silent=True) or {}
    text = sanitize_text(data.get("text", ""))
    if not text:
        return jsonify({"error": "Empty text provided."}), 400

    speaker = str(data.get("speaker", "narrator")).lower()
    voice_mode = str(data.get("voice_mode", "single_storyteller")).lower()
    emotion = str(data.get("emotion", "documentary")).lower()

    voice, rate = pick_voice_config(speaker, voice_mode, emotion)
    work_dir = tempfile.mkdtemp(prefix="nx_tts_")

    try:
        raw_mp3 = os.path.join(work_dir, "raw.mp3")
        master_mp3 = os.path.join(work_dir, "master.mp3")

        synthesize_edge_tts(text, voice, rate, raw_mp3)
        master_studio_voice(raw_mp3, master_mp3, speaker)

        dur = probe_duration(master_mp3)
        if dur <= 0.1:
            dur = max(2.0, len(text.split()) * 0.36)

        with open(master_mp3, "rb") as f:
            audio_b64 = base64.b64encode(f.read()).decode("ascii")

        return jsonify({
            "ok": True,
            "audio_b64": audio_b64,
            "duration": round(dur, 3),
            "mime": "audio/mpeg",
        })
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
