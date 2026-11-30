import os
import re
import time
import base64
import shutil
import asyncio
import tempfile
import subprocess
from typing import List

import requests
from flask import Flask, request, jsonify, send_file, after_this_request

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

# ==============================================================================
# NEXORA MOTION STUDIO PRO v31.3 — SARVAM BULBUL v3 & ZERO SILENT FALLBACK
# ==============================================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 250 * 1024 * 1024

HAS_FFMPEG = shutil.which("ffmpeg") is not None
HAS_FFPROBE = shutil.which("ffprobe") is not None

SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"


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


def normalize_sarvam_key(raw: str) -> str:
    k = str(raw or "").strip()
    # Auto-fix phone keyboard auto-capitalization (Sk_ -> sk_)
    if k.startswith("Sk_") or k.startswith("SK_"):
        k = "sk_" + k[3:]
    return k


def sanitize_text(raw: str) -> str:
    txt = str(raw or "")
    txt = txt.replace("—", ", ").replace("–", ", ").replace("…", "...")
    txt = re.sub(r"[\r\n\t]+", " ", txt)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt


def chunk_text(text: str, max_len: int = 440) -> List[str]:
    if len(text) <= max_len:
        return [text]
    parts = re.split(r"(?<=[।.!?])\s+", text)
    chunks, cur = [], ""
    for p in parts:
        if not p:
            continue
        if len(cur) + len(p) + 1 <= max_len:
            cur = f"{cur} {p}".strip()
        else:
            if cur:
                chunks.append(cur)
            cur = p
    if cur:
        chunks.append(cur)
    return chunks or [text[:max_len]]


def synthesize_sarvam_tts(
    text: str,
    api_key: str,
    speaker: str,
    emotion: str,
    dst_wav: str,
    work_dir: str,
) -> None:
    # Map old v2 / generic speaker names to bulbul:v3 speakers
    sp_map = {
        "narrator": "aditya",
        "male": "aditya",
        "abhilash": "aditya",
        "deep_male": "shubh",
        "karun": "shubh",
        "calm_male": "rahul",
        "hitesh": "rahul",
        "female": "priya",
        "anushka": "priya",
        "soft_female": "ritu",
        "vidya": "ritu",
    }
    sarvam_speaker = sp_map.get(speaker, speaker or "aditya")

    pace = 1.04
    if emotion == "urgent":
        pace = 1.09
    elif emotion in ("calm", "whisper", "sad"):
        pace = 0.98

    chunks = chunk_text(text, 440)
    wav_parts = []

    headers = {
        "api-subscription-key": normalize_sarvam_key(api_key),
        "Content-Type": "application/json",
    }

    for idx, ch in enumerate(chunks):
        payload = {
            "inputs": [ch],
            "target_language_code": "hi-IN",
            "speaker": sarvam_speaker,
            "model": "bulbul:v3",
            "pace": pace,
            "speech_sample_rate": 22050,
            "enable_preprocessing": True,
        }
        resp = requests.post(SARVAM_TTS_URL, headers=headers, json=payload, timeout=30)

        # Safe fallback: if a specific speaker name is rejected by v3, retry with default v3 speaker
        if resp.status_code == 400 and "speaker" in resp.text.lower():
            payload.pop("speaker", None)
            resp = requests.post(SARVAM_TTS_URL, headers=headers, json=payload, timeout=30)

        if resp.status_code != 200:
            raise RuntimeError(f"Sarvam AI HTTP {resp.status_code}: {resp.text[:220]}")

        body = resp.json()
        audios = body.get("audios") or []
        if not audios:
            raise RuntimeError("Sarvam AI returned empty audio.")

        part_path = os.path.join(work_dir, f"sv_{idx}.wav")
        with open(part_path, "wb") as f:
            f.write(base64.b64decode(audios[0]))
        wav_parts.append(part_path)

    if len(wav_parts) == 1:
        shutil.copyfile(wav_parts[0], dst_wav)
        return

    if HAS_FFMPEG:
        list_file = os.path.join(work_dir, "concat.txt")
        with open(list_file, "w", encoding="utf-8") as lf:
            for wp in wav_parts:
                lf.write(f"file '{wp}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_file, "-c", "copy", dst_wav],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
    else:
        shutil.copyfile(wav_parts[0], dst_wav)


def synthesize_edge_tts(text: str, speaker: str, emotion: str, dst_mp3: str) -> None:
    if not HAS_EDGE_TTS:
        raise RuntimeError("edge-tts is not installed.")
    voice = "hi-IN-SwaraNeural" if speaker in ("female", "anushka", "vidya", "priya", "ritu") else "hi-IN-MadhurNeural"
    rate = "+5%" if emotion == "urgent" else "+2%"

    last_err = None
    for attempt in range(3):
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
            time.sleep(0.4 * (attempt + 1))

    raise RuntimeError(f"Default TTS timeout ({last_err})")


def master_editorial_voice(raw_audio: str, out_mp3: str, is_female: bool) -> None:
    if not HAS_FFMPEG:
        shutil.copyfile(raw_audio, out_mp3)
        return

    bass = "2.8" if not is_female else "1.4"
    chain = (
        "highpass=f=65,"
        f"equalizer=f=120:t=q:w=1.2:g={bass},"
        "equalizer=f=300:t=q:w=1.3:g=-2.0,"
        "equalizer=f=3400:t=q:w=1.2:g=2.2,"
        "acompressor=threshold=0.14:ratio=2.5:attack=6:release=110:makeup=1.4,"
        "loudnorm=I=-14:TP=-1.5:LRA=9,"
        "apad=pad_dur=0.35"
    )
    res = subprocess.run(
        [
            "ffmpeg", "-y", "-i", raw_audio,
            "-af", chain,
            "-ar", "44100", "-ac", "2", "-b:a", "192k",
            out_mp3,
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    if res.returncode == 0 and os.path.exists(out_mp3) and os.path.getsize(out_mp3) > 500:
        return

    fb = subprocess.run(
        [
            "ffmpeg", "-y", "-i", raw_audio,
            "-af", "highpass=f=65,apad=pad_dur=0.35",
            "-ar", "44100", "-ac", "2", "-b:a", "192k",
            out_mp3,
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    if fb.returncode != 0 or not os.path.exists(out_mp3):
        shutil.copyfile(raw_audio, out_mp3)


@app.route("/")
def index():
    return send_file(os.path.join(BASE_DIR, "index.html"))


@app.route("/api/health")
def api_health():
    return jsonify({
        "ok": True,
        "engine": "NEXORA_V31.3_BULBUL_V3",
        "ffmpeg": HAS_FFMPEG,
        "sarvam_env_ready": bool(normalize_sarvam_key(os.environ.get("SARVAM_API_KEY", ""))),
        "hf_env_ready": bool(os.environ.get("HF_TOKEN", "").strip()),
        "edge_preview": HAS_EDGE_TTS,
    })


@app.route("/api/tts", methods=["POST"])
def api_tts():
    data = request.get_json(silent=True) or {}
    text = sanitize_text(data.get("text", ""))
    if not text:
        return jsonify({"ok": False, "error": "Empty text provided."}), 400

    speaker = str(data.get("speaker", "aditya")).lower().strip()
    voice_mode = str(data.get("voice_mode", "sarvam_pro")).lower().strip()
    emotion = str(data.get("emotion", "documentary")).lower().strip()

    # Priority: User's Voice Vault Key -> Render Environment Variable
    sarvam_key = normalize_sarvam_key(
        request.headers.get("X-Sarvam-Key", "")
        or data.get("sarvam_key", "")
        or os.environ.get("SARVAM_API_KEY", "")
    )

    is_female = speaker in ("female", "anushka", "manisha", "vidya", "arya", "priya", "ritu")
    work_dir = tempfile.mkdtemp(prefix="nx_v31_tts_")

    try:
        raw_audio = os.path.join(work_dir, "raw_voice.wav")
        master_mp3 = os.path.join(work_dir, "master.mp3")
        used_engine = "unknown"

        # STRICT MODE: NEVER silently fall back to edge-tts!
        if voice_mode in ("sarvam_pro", "auto_switcher"):
            if not sarvam_key:
                return jsonify({
                    "ok": False,
                    "needs_fallback_approval": True,
                    "error": "Sarvam AI API Key pawa jayni! VOICE VAULT-e key save koro ba Render Environment-e SARVAM_API_KEY dao."
                }), 400
            try:
                synthesize_sarvam_tts(text, sarvam_key, speaker, emotion, raw_audio, work_dir)
                used_engine = "sarvam_bulbul_v3"
            except Exception as sv_err:
                return jsonify({
                    "ok": False,
                    "needs_fallback_approval": True,
                    "error": str(sv_err)
                }), 502

        elif voice_mode in ("edge_approved", "edge_preview"):
            # Only runs if user explicitly approved last-resort fallback OR chose Free Preview
            raw_audio = os.path.join(work_dir, "raw_edge.mp3")
            synthesize_edge_tts(text, speaker, emotion, raw_audio)
            used_engine = "edge_tts_approved" if voice_mode == "edge_approved" else "edge_free_preview"
        else:
            return jsonify({"ok": False, "error": f"Unknown voice_mode: {voice_mode}"}), 400

        master_editorial_voice(raw_audio, master_mp3, is_female)

        dur = probe_duration(master_mp3)
        if dur <= 0.1:
            dur = max(1.8, len(text.split()) * 0.34)

        with open(master_mp3, "rb") as f:
            audio_b64 = base64.b64encode(f.read()).decode("ascii")

        return jsonify({
            "ok": True,
            "engine_used": used_engine,
            "audio_b64": audio_b64,
            "duration": round(dur, 3),
            "mime": "audio/mpeg",
        })
    except Exception as exc:
        return jsonify({"ok": False, "error": str(exc)}), 500
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


@app.route("/api/fix_mp4", methods=["POST"])
def api_fix_mp4():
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
        cmd = [
            "ffmpeg", "-y",
            "-fflags", "+genpts",
            "-i", in_path,
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "20",
            "-pix_fmt", "yuv420p",
            "-r", "30",
            "-c:a", "aac", "-b:a", "192k", "-ar", "44100",
            "-movflags", "+faststart",
            out_path,
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, text=True)
        if res.returncode != 0 or not os.path.exists(out_path) or os.path.getsize(out_path) < 1000:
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
            download_name="MINDDECODE_YOUTUBE_READY.mp4",
        )
    except Exception as exc:
        shutil.rmtree(work_dir, ignore_errors=True)
        return jsonify({"error": str(exc)}), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
