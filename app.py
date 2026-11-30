import os
import re
import wave
import base64
import shutil
import asyncio
import tempfile
import subprocess
import requests
import edge_tts
from flask import Flask, request, jsonify, send_from_directory

app = Flask(__name__, static_folder=".", static_url_path="")

HAS_FFMPEG = shutil.which("ffmpeg") is not None


def chunk_text(text: str, max_chars: int = 320):
    text = re.sub(r"\s+", " ", str(text or "")).strip()
    if not text:
        return []
    if len(text) <= max_chars:
        return [text]

    sentences = re.split(r"(?<=[।.!?])\s+", text)
    chunks, cur = [], ""
    for s in sentences:
        if len(cur) + len(s) + 1 <= max_chars:
            cur = f"{cur} {s}".strip()
        else:
            if cur:
                chunks.append(cur)
            if len(s) <= max_chars:
                cur = s
            else:
                words = s.split(" ")
                cur = ""
                for w in words:
                    if len(cur) + len(w) + 1 <= max_chars:
                        cur = f"{cur} {w}".strip()
                    else:
                        if cur:
                            chunks.append(cur)
                        cur = w
    if cur:
        chunks.append(cur)
    return chunks


def get_wav_duration(wav_path: str) -> float:
    try:
        with wave.open(wav_path, "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            return round(frames / float(rate), 2) if rate > 0 else 0.0
    except Exception:
        return 0.0


def master_documentary_voice(src_audio: str, dst_wav: str) -> None:
    """Apply warm documentary bass, vocal presence, compression & -14 LUFS loudness."""
    if not HAS_FFMPEG:
        shutil.copyfile(src_audio, dst_wav)
        return

    af_chain = (
        "highpass=f=75,"
        "equalizer=f=145:t=q:w=1.2:g=3.2,"
        "equalizer=f=3200:t=q:w=1.4:g=2.5,"
        "acompressor=threshold=-18dB:ratio=3.0:attack=15:release=180,"
        "loudnorm=I=-14:TP=-1.5:LRA=11"
    )
    cmd = [
        "ffmpeg", "-y", "-i", src_audio,
        "-af", af_chain,
        "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le",
        dst_wav
    ]
    res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if res.returncode != 0 or not os.path.exists(dst_wav):
        shutil.copyfile(src_audio, dst_wav)


def synthesize_clone_gpu(text: str, clone_url: str, emotion: str, dst_wav: str, work_dir: str) -> None:
    base = str(clone_url or "").strip().rstrip("/")
    if not base.startswith("http"):
        raise RuntimeError("Clone GPU URL thik kore paste koro (https://....trycloudflare.com).")

    chunks = chunk_text(text, 300)
    wav_parts = []
    for idx, ch in enumerate(chunks):
        resp = requests.post(
            f"{base}/clone_tts",
            json={"text": ch, "emotion": emotion},
            timeout=110,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Clone GPU HTTP {resp.status_code}: {resp.text[:180]}")
        body = resp.json()
        if not body.get("audio_b64"):
            raise RuntimeError("Clone GPU returned empty audio.")
        part_path = os.path.join(work_dir, f"cl_{idx}.wav")
        with open(part_path, "wb") as f:
            f.write(base64.b64decode(body["audio_b64"]))
        wav_parts.append(part_path)

    if len(wav_parts) == 1:
        shutil.copyfile(wav_parts[0], dst_wav)
        return

    if HAS_FFMPEG:
        list_file = os.path.join(work_dir, "cl_concat.txt")
        with open(list_file, "w", encoding="utf-8") as lf:
            for wp in wav_parts:
                lf.write(f"file '{wp}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_file, "-c", "copy", dst_wav],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
    else:
        shutil.copyfile(wav_parts[0], dst_wav)


def synthesize_sarvam_tts(text: str, api_key: str, speaker: str, emotion: str, dst_wav: str, work_dir: str) -> None:
    if not api_key:
        raise RuntimeError("Sarvam AI API key missing.")

    valid_speakers = {"aditya", "shubh", "rahul", "priya", "ritu", "rohan", "neha", "amit", "pooja"}
    sp = speaker.lower().strip() if speaker else "aditya"
    if sp not in valid_speakers:
        sp = "aditya"

    pace = 1.0
    if emotion == "urgent":
        pace = 1.06
    elif emotion in ("calm", "whisper", "sad"):
        pace = 0.94

    chunks = chunk_text(text, 450)
    wav_parts = []
    for idx, ch in enumerate(chunks):
        resp = requests.post(
            "https://api.sarvam.ai/text-to-speech",
            headers={
                "api-subscription-key": api_key,
                "Content-Type": "application/json",
            },
            json={
                "inputs": [ch],
                "target_language_code": "hi-IN",
                "speaker": sp,
                "model": "bulbul:v3",
                "pace": pace,
                "enable_preprocessing": True,
            },
            timeout=35,
        )
        if resp.status_code != 200:
            raise RuntimeError(f"Sarvam HTTP {resp.status_code}: {resp.text[:180]}")
        body = resp.json()
        audios = body.get("audios") or []
        if not audios:
            raise RuntimeError("Sarvam AI returned no audio.")
        part_path = os.path.join(work_dir, f"sv_{idx}.wav")
        with open(part_path, "wb") as f:
            f.write(base64.b64decode(audios[0]))
        wav_parts.append(part_path)

    if len(wav_parts) == 1:
        shutil.copyfile(wav_parts[0], dst_wav)
        return

    if HAS_FFMPEG:
        list_file = os.path.join(work_dir, "sv_concat.txt")
        with open(list_file, "w", encoding="utf-8") as lf:
            for wp in wav_parts:
                lf.write(f"file '{wp}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_file, "-c", "copy", dst_wav],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
    else:
        shutil.copyfile(wav_parts[0], dst_wav)


async def _run_edge_tts(text: str, voice_name: str, rate_str: str, out_mp3: str) -> None:
    comm = edge_tts.Communicate(text, voice_name, rate=rate_str)
    await comm.save(out_mp3)


def synthesize_edge_tts(text: str, speaker: str, emotion: str, dst_audio: str) -> None:
    female_speakers = {"priya", "ritu", "neha", "pooja"}
    voice_name = "hi-IN-SwaraNeural" if (speaker or "").lower() in female_speakers else "hi-IN-MadhurNeural"
    rate_str = "+4%" if emotion == "urgent" else ("-4%" if emotion == "calm" else "+0%")
    asyncio.run(_run_edge_tts(text, voice_name, rate_str, dst_audio))


@app.route("/")
def serve_index():
    return send_from_directory(".", "index.html")


@app.route("/api/health")
def api_health():
    return jsonify({
        "ok": True,
        "engine": "v32.1",
        "sarvam_env_ready": bool(os.environ.get("SARVAM_API_KEY", "").strip()),
        "clone_env_ready": bool(os.environ.get("CLONE_GPU_URL", "").strip()),
        "ffmpeg_ready": HAS_FFMPEG,
    })


@app.route("/api/tts", methods=["POST"])
def api_tts():
    data = request.get_json(silent=True) or {}
    text = str(data.get("text", "")).strip()
    speaker = str(data.get("speaker", "aditya")).strip()
    voice_mode = str(data.get("voice_mode", "sarvam_pro")).strip()
    emotion = str(data.get("emotion", "documentary")).strip().lower()

    if not text:
        return jsonify({"ok": False, "error": "Empty text provided."}), 400

    sarvam_key = str(
        request.headers.get("X-Sarvam-Key", "")
        or data.get("sarvam_key", "")
        or os.environ.get("SARVAM_API_KEY", "")
    ).strip()

    clone_url = str(
        request.headers.get("X-Clone-Url", "")
        or data.get("clone_url", "")
        or os.environ.get("CLONE_GPU_URL", "")
    ).strip()

    work_dir = tempfile.mkdtemp(prefix="nexora_tts_")
    try:
        raw_audio = os.path.join(work_dir, "raw_voice.wav")
        mastered_wav = os.path.join(work_dir, "mastered.wav")
        used_engine = voice_mode

        if voice_mode == "clone_gpu":
            if not clone_url:
                return jsonify({
                    "ok": False,
                    "error": "Clone GPU URL pawa jayni! Colab-er trycloudflare URL-ta VOICE VAULT-e save koro."
                }), 400
            synthesize_clone_gpu(text, clone_url, emotion, raw_audio, work_dir)
            used_engine = "my_cloned_voice_gpu"

        elif voice_mode == "sarvam_pro":
            try:
                synthesize_sarvam_tts(text, sarvam_key, speaker, emotion, raw_audio, work_dir)
                used_engine = "sarvam_bulbul_v3"
            except Exception as sv_err:
                return jsonify({
                    "ok": False,
                    "error": str(sv_err),
                    "needs_fallback_approval": True
                }), 502

        elif voice_mode in ("edge_approved", "edge_preview"):
            raw_mp3 = os.path.join(work_dir, "raw_edge.mp3")
            synthesize_edge_tts(text, speaker, emotion, raw_mp3)
            raw_audio = raw_mp3
            used_engine = "edge_tts_neural"

        else:
            return jsonify({"ok": False, "error": f"Unknown voice_mode: {voice_mode}"}), 400

        master_documentary_voice(raw_audio, mastered_wav)
        dur = get_wav_duration(mastered_wav)

        with open(mastered_wav, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")

        return jsonify({
            "ok": True,
            "audio_b64": b64,
            "engine_used": used_engine,
            "duration": dur,
        })

    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
