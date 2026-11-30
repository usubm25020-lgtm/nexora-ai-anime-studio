import os
import re
import wave
import base64
import shutil
import asyncio
import tempfile
import subprocess
import edge_tts
from flask import Flask, request, jsonify, send_from_directory

app = Flask(__name__, static_folder=".", static_url_path="")

HAS_FFMPEG = shutil.which("ffmpeg") is not None


def chunk_text(text: str, max_chars: int = 340):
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


def master_human_deep_voice(src_audio: str, dst_wav: str, depth_preset: str = "deep_baritone") -> None:
    """
    Studio Broadcast Mastering Chain:
    - Removes sub-rumble (<70Hz) & boxy robotic mid-resonance (320Hz)
    - Boosts warm chest baritone (130Hz) & crisp vocal presence (3.4kHz + 7.5kHz air)
    - Smooth broadcast compression & -14 LUFS YouTube loudness normalization
    """
    if not HAS_FFMPEG:
        shutil.copyfile(src_audio, dst_wav)
        return

    if depth_preset == "ultra_deep":
        bass_gain = "5.2"
        presence_gain = "2.6"
    elif depth_preset == "natural_warm":
        bass_gain = "2.5"
        presence_gain = "2.2"
    elif depth_preset == "crisp_studio":
        bass_gain = "3.0"
        presence_gain = "3.6"
    else:  # deep_baritone (default documentary authority)
        bass_gain = "4.2"
        presence_gain = "2.9"

    af_chain = (
        "highpass=f=70,"
        f"equalizer=f=130:t=q:w=1.1:g={bass_gain},"
        "equalizer=f=320:t=q:w=1.4:g=-2.4,"
        f"equalizer=f=3400:t=q:w=1.3:g={presence_gain},"
        "equalizer=f=7600:t=q:w=1.5:g=1.8,"
        "acompressor=threshold=-18dB:ratio=3.2:attack=12:release=160,"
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


async def _run_edge_chunk(text: str, voice_name: str, rate_str: str, pitch_str: str, out_mp3: str) -> None:
    comm = edge_tts.Communicate(text, voice_name, rate=rate_str, pitch=pitch_str)
    await comm.save(out_mp3)


def synthesize_local_neural_tts(
    text: str,
    voice_profile: str,
    emotion: str,
    depth_preset: str,
    dst_wav: str,
    work_dir: str
) -> None:
    voice_map = {
        "hi_male_deep": "hi-IN-MadhurNeural",
        "hi_female_clear": "hi-IN-SwaraNeural",
        "en_in_male": "en-IN-PrabhatNeural",
        "en_in_female": "en-IN-NeerjaNeural",
        "bn_male_deep": "bn-IN-BashkarNeural",
        "bn_female_clear": "bn-IN-TanishaaNeural",
        # Legacy speaker name compatibility
        "aditya": "hi-IN-MadhurNeural",
        "shubh": "hi-IN-MadhurNeural",
        "rahul": "hi-IN-MadhurNeural",
        "priya": "hi-IN-SwaraNeural",
        "ritu": "hi-IN-SwaraNeural",
    }
    voice_name = voice_map.get((voice_profile or "").lower().strip(), "hi-IN-MadhurNeural")

    # Natural human prosody rate & pitch tuning
    if emotion == "urgent":
        rate_str = "+4%"
    elif emotion in ("calm", "whisper", "sad"):
        rate_str = "-6%"
    else:
        rate_str = "-2%"

    if depth_preset == "ultra_deep":
        pitch_str = "-6Hz"
    elif depth_preset == "deep_baritone":
        pitch_str = "-4Hz"
    elif depth_preset == "crisp_studio":
        pitch_str = "-1Hz"
    else:
        pitch_str = "-2Hz"

    chunks = chunk_text(text, 340)
    wav_parts = []

    for idx, ch in enumerate(chunks):
        raw_mp3 = os.path.join(work_dir, f"chunk_{idx}.mp3")
        raw_wav = os.path.join(work_dir, f"chunk_{idx}.wav")
        asyncio.run(_run_edge_chunk(ch, voice_name, rate_str, pitch_str, raw_mp3))

        if HAS_FFMPEG:
            subprocess.run(
                ["ffmpeg", "-y", "-i", raw_mp3, "-ar", "44100", "-ac", "1", "-c:a", "pcm_s16le", raw_wav],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True
            )
            wav_parts.append(raw_wav)
        else:
            wav_parts.append(raw_mp3)

    if len(wav_parts) == 1:
        shutil.copyfile(wav_parts[0], dst_wav)
        return

    if HAS_FFMPEG:
        list_file = os.path.join(work_dir, "concat_list.txt")
        with open(list_file, "w", encoding="utf-8") as lf:
            for wp in wav_parts:
                lf.write(f"file '{wp}'\n")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", list_file, "-c", "copy", dst_wav],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True
        )
    else:
        shutil.copyfile(wav_parts[0], dst_wav)


@app.route("/")
def serve_index():
    return send_from_directory(".", "index.html")


@app.route("/api/health")
def api_health():
    return jsonify({
        "ok": True,
        "engine": "v33.0-LocalNeuralPro",
        "ffmpeg_ready": HAS_FFMPEG,
    })


@app.route("/api/tts", methods=["POST"])
def api_tts():
    data = request.get_json(silent=True) or {}
    text = str(data.get("text", "")).strip()
    speaker = str(data.get("speaker", "hi_male_deep")).strip()
    emotion = str(data.get("emotion", "documentary")).strip().lower()
    depth_preset = str(data.get("depth", "deep_baritone")).strip().lower()

    if not text:
        return jsonify({"ok": False, "error": "Empty text provided."}), 400

    work_dir = tempfile.mkdtemp(prefix="nexora_v33_")
    try:
        raw_wav = os.path.join(work_dir, "raw_tts.wav")
        mastered_wav = os.path.join(work_dir, "mastered_tts.wav")

        synthesize_local_neural_tts(text, speaker, emotion, depth_preset, raw_wav, work_dir)
        master_human_deep_voice(raw_wav, mastered_wav, depth_preset)
        dur = get_wav_duration(mastered_wav)

        with open(mastered_wav, "rb") as f:
            b64 = base64.b64encode(f.read()).decode("ascii")

        return jsonify({
            "ok": True,
            "audio_b64": b64,
            "engine_used": f"local_neural_{depth_preset}",
            "duration": dur,
        })

    except Exception as e:
        return jsonify({"ok": False, "error": str(e)}), 500
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port)
