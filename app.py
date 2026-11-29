import os
import re
import time
import base64
import shutil
import asyncio
import tempfile
import subprocess
from typing import Tuple

from flask import Flask, request, jsonify, send_file, after_this_request

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

# ==============================================================================
# NEXORA MOTION STUDIO PRO v30.0 — BROADCAST VOICE & YOUTUBE MP4 FIXER BACKEND
# ==============================================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 250 * 1024 * 1024  # Up to 250MB for MP4 fix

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
    sp = (speaker or "narrator").lower().strip()
    emo = (emotion or "documentary").lower().strip()

    if voice_mode == "builtin_multi":
        if sp == "female":
            return "hi-IN-SwaraNeural", "+4%" if emo != "sad" else "-2%"
        if sp == "male":
            return "hi-IN-MadhurNeural", "+6%" if emo != "sad" else "-2%"

    if emo in ("whisper", "sad"):
        return "hi-IN-MadhurNeural", "+0%"
    if emo == "urgent":
        return "hi-IN-MadhurNeural", "+9%"
    return "hi-IN-MadhurNeural", "+6%"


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
    if not HAS_FFMPEG:
        shutil.copyfile(raw_mp3, out_mp3)
        return

    bass_boost = "4.0" if speaker != "female" else "2.0"
    full_chain = (
        "silenceremove=start_periods=1:start_duration=0.04:start_threshold=-42dB,"
        "areverse,silenceremove=start_periods=1:start_duration=0.06:start_threshold=-42dB,areverse,"
        "highpass=f=70,"
        f"equalizer=f=115:t=q:w=1.1:g={bass_boost},"
        "equalizer=f=280:t=q:w=1.3:g=-3.0,"
        "equalizer=f=3600:t=q:w=1.2:g=3.2,"
        "equalizer=f=7500:t=q:w=1.5:g=-1.5,"
        "acompressor=threshold=0.12:ratio=3.0:attack=4:release=90:makeup=1.8,"
        "loudnorm=I=-14:TP=-1.5:LRA=8"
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

    fallback_chain = (
        "highpass=f=70,"
        f"equalizer=f=115:t=q:w=1.1:g={bass_boost},"
        "equalizer=f=280:t=q:w=1.3:g=-2.8,"
        "equalizer=f=3600:t=q:w=1.2:g=2.8,"
        "acompressor=threshold=0.125:ratio=2.8:attack=5:release=100:makeup=1.6"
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
        "engine": "NEXORA_PRO_V30",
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
            dur = max(1.8, len(text.split()) * 0.32)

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


@app.route("/api/fix_mp4", methods=["POST"])
def api_fix_mp4():
    """
    Repairs browser MediaRecorder duration/metadata header and outputs a
    100% YouTube-ready CFR MP4 (+faststart) so CapCut re-export is never needed.
    """
    if not HAS_FFMPEG:
        return jsonify({"error": "FFmpeg not available on server."}), 500

    vid = request.files.get("video")
    if not vid:
        return jsonify({"error": "No video uploaded."}), 400

    work_dir = tempfile.mkdtemp(prefix="nx_mp4_")
    in_path = os.path.join(work_dir, "raw_input.webm")
    out_path = os.path.join(work_dir, "youtube_ready.mp4")

    try:
        vid.save(in_path)

        # Transcode/repair cleanly to standard YouTube H.264 + AAC + faststart
        cmd = [
            "ffmpeg", "-y",
            "-fflags", "+genpts",
            "-i", in_path,
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "21",
            "-pix_fmt", "yuv420p",
            "-r", "30",
            "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
            "-movflags", "+faststart",
            out_path,
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if res.returncode != 0 or not os.path.exists(out_path) or os.path.getsize(out_path) < 1000:
            # Fast stream-copy fallback if libx264 isn't compiled
            cmd_fb = [
                "ffmpeg", "-y", "-fflags", "+genpts", "-i", in_path,
                "-c", "copy", "-movflags", "+faststart", out_path,
            ]
            res2 = subprocess.run(cmd_fb, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
            if res2.returncode != 0 or not os.path.exists(out_path):
                shutil.rmtree(work_dir, ignore_errors=True)
                return jsonify({"error": "FFmpeg MP4 repair failed."}), 500

        @after_this_request
        def _cleanup(response):
            shutil.rmtree(work_dir, ignore_errors=True)
            return response

        return send_file(
            out_path,
            mimetype="video/mp4",
            as_attachment=True,
            download_name="NEXORA_YOUTUBE_READY.mp4",
        )
    except Exception as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        return jsonify({"error": str(exc)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
