import asyncio
import base64
import io
import os
import re
import subprocess
import tempfile
import time
from typing import Any, Dict, List, Tuple

import edge_tts
import requests
from flask import Flask, jsonify, request, send_file, send_from_directory
from gtts import gTTS

app = Flask(__name__, static_folder="static", static_url_path="/static")
app.config["MAX_CONTENT_LENGTH"] = 100 * 1024 * 1024  # 100 MB for long episode mux

ELEVENLABS_API_KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()
ELEVENLABS_MODEL_ID = os.environ.get("ELEVENLABS_MODEL_ID", "eleven_multilingual_v2").strip()

DEFAULT_EDGE_VOICES = {
    "hinglish": {
        "female": "en-IN-NeerjaNeural",
        "male": "en-IN-PrabhatNeural",
        "narrator": "en-IN-PrabhatNeural",
    },
    "hindi": {
        "female": "hi-IN-SwaraNeural",
        "male": "hi-IN-MadhurNeural",
        "narrator": "hi-IN-MadhurNeural",
    },
    "english": {
        "female": "en-US-JennyNeural",
        "male": "en-US-GuyNeural",
        "narrator": "en-GB-RyanNeural",
    },
    "bangla": {
        "female": "bn-IN-TanishaaNeural",
        "male": "bn-IN-BashkarNeural",
        "narrator": "bn-IN-BashkarNeural",
    },
}

EDGE_VOICE_CATALOG = [
    {"id": "en-IN-NeerjaNeural", "name": "Neerja (Hinglish Female)", "lang": "hinglish", "gender": "female", "engine": "edge-tts"},
    {"id": "en-IN-PrabhatNeural", "name": "Prabhat (Hinglish Male)", "lang": "hinglish", "gender": "male", "engine": "edge-tts"},
    {"id": "hi-IN-SwaraNeural", "name": "Swara (Hindi Female)", "lang": "hindi", "gender": "female", "engine": "edge-tts"},
    {"id": "hi-IN-MadhurNeural", "name": "Madhur (Hindi Male)", "lang": "hindi", "gender": "male", "engine": "edge-tts"},
    {"id": "en-US-AnaNeural", "name": "Ana (Child / Kid Voice)", "lang": "english", "gender": "female", "engine": "edge-tts"},
    {"id": "en-US-JennyNeural", "name": "Jenny (English Female)", "lang": "english", "gender": "female", "engine": "edge-tts"},
    {"id": "en-US-GuyNeural", "name": "Guy (English Male)", "lang": "english", "gender": "male", "engine": "edge-tts"},
    {"id": "en-GB-RyanNeural", "name": "Ryan (Deep Narrator)", "lang": "english", "gender": "male", "engine": "edge-tts"},
    {"id": "bn-IN-TanishaaNeural", "name": "Tanishaa (Bangla Female)", "lang": "bangla", "gender": "female", "engine": "edge-tts"},
    {"id": "bn-IN-BashkarNeural", "name": "Bashkar (Bangla Male)", "lang": "bangla", "gender": "male", "engine": "edge-tts"},
]

EMOTION_PROSODY = {
    "neutral": {"rate": 0, "pitch": 0, "stability": 0.52, "style": 0.25},
    "tender": {"rate": -6, "pitch": -2, "stability": 0.60, "style": 0.35},
    "whisper": {"rate": -12, "pitch": -4, "stability": 0.65, "style": 0.20},
    "crying": {"rate": -10, "pitch": 2, "stability": 0.30, "style": 0.65},
    "angry": {"rate": 8, "pitch": 3, "stability": 0.32, "style": 0.75},
    "laughing": {"rate": 7, "pitch": 4, "stability": 0.35, "style": 0.60},
    "surprised": {"rate": 9, "pitch": 5, "stability": 0.38, "style": 0.55},
}

_eleven_voices_cache: Dict[str, Any] = {"ts": 0.0, "voices": []}


def _estimate_word_timings(text: str, total_duration: float) -> List[Dict[str, Any]]:
    words = [w for w in re.split(r"\s+", text.strip()) if w]
    if not words:
        return []
    weights = []
    for w in words:
        clean_len = max(1, len(re.sub(r"[^\w]", "", w)))
        pause = 0.28 if re.search(r"[.!?।]$", w) else (0.14 if re.search(r"[,;:]$", w) else 0.0)
        weights.append(clean_len + pause * 8.0)
    total_w = sum(weights) or 1.0
    cursor = 0.0
    result = []
    for w, wt in zip(words, weights):
        dur = (wt / total_w) * total_duration
        result.append({"word": w, "start": round(cursor, 3), "end": round(cursor + dur, 3)})
        cursor += dur
    return result


def _alignment_to_words(alignment: Dict[str, Any]) -> List[Dict[str, Any]]:
    chars = alignment.get("characters") or []
    starts = alignment.get("character_start_times_seconds") or []
    ends = alignment.get("character_end_times_seconds") or []
    if not chars or len(chars) != len(starts) or len(chars) != len(ends):
        return []
    words: List[Dict[str, Any]] = []
    buf = []
    w_start = None
    w_end = 0.0
    for ch, s, e in zip(chars, starts, ends):
        if ch.isspace():
            if buf:
                words.append({"word": "".join(buf), "start": round(float(w_start), 3), "end": round(float(w_end), 3)})
                buf = []
                w_start = None
        else:
            if w_start is None:
                w_start = s
            buf.append(ch)
            w_end = e
    if buf and w_start is not None:
        words.append({"word": "".join(buf), "start": round(float(w_start), 3), "end": round(float(w_end), 3)})
    return words


def _fetch_elevenlabs_voices() -> List[Dict[str, Any]]:
    if not ELEVENLABS_API_KEY:
        return []
    now = time.time()
    if now - _eleven_voices_cache["ts"] < 300 and _eleven_voices_cache["voices"]:
        return _eleven_voices_cache["voices"]
    resp = requests.get("https://api.elevenlabs.io/v1/voices", headers={"xi-api-key": ELEVENLABS_API_KEY}, timeout=15)
    resp.raise_for_status()
    voices = []
    for v in resp.json().get("voices", []):
        labels = v.get("labels") or {}
        voices.append({
            "id": v.get("voice_id"),
            "name": f"{v.get('name')} ({labels.get('accent', 'Multilingual')})",
            "lang": "multilingual",
            "gender": labels.get("gender", "neutral"),
            "engine": "elevenlabs",
        })
    _eleven_voices_cache["ts"] = now
    _eleven_voices_cache["voices"] = voices
    return voices


def _tts_elevenlabs(text: str, voice_id: str, emotion: str, stability: float, style: float) -> Tuple[bytes, List[Dict[str, Any]]]:
    if not ELEVENLABS_API_KEY:
        raise RuntimeError("ELEVENLABS_API_KEY not set.")
    if not voice_id:
        voices = _fetch_elevenlabs_voices()
        if not voices:
            raise RuntimeError("No ElevenLabs voices found.")
        voice_id = voices[0]["id"]
    emo = EMOTION_PROSODY.get(emotion, EMOTION_PROSODY["neutral"])
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps"
    payload = {
        "text": text,
        "model_id": ELEVENLABS_MODEL_ID,
        "voice_settings": {
            "stability": max(0.0, min(1.0, stability if stability is not None else emo["stability"])),
            "similarity_boost": 0.78,
            "style": max(0.0, min(1.0, style if style is not None else emo["style"])),
            "use_speaker_boost": True,
        },
    }
    resp = requests.post(
        url,
        headers={"xi-api-key": ELEVENLABS_API_KEY, "Content-Type": "application/json", "Accept": "application/json"},
        json=payload,
        timeout=30,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"ElevenLabs HTTP {resp.status_code}: {resp.text[:200]}")
    body = resp.json()
    audio_b64 = body.get("audio_base64")
    if not audio_b64:
        raise RuntimeError("ElevenLabs returned empty audio.")
    return base64.b64decode(audio_b64), _alignment_to_words(body.get("alignment") or {})


async def _tts_edge_async(text: str, voice: str, rate_pct: int, pitch_hz: int) -> Tuple[bytes, List[Dict[str, Any]]]:
    communicate = edge_tts.Communicate(text=text, voice=voice, rate=f"{rate_pct:+d}%", pitch=f"{pitch_hz:+d}Hz")
    audio_chunks: List[bytes] = []
    words: List[Dict[str, Any]] = []
    async for chunk in communicate.stream():
        ctype = chunk.get("type")
        if ctype == "audio":
            audio_chunks.append(chunk["data"])
        elif ctype == "WordBoundary":
            start_s = chunk.get("offset", 0) / 10_000_000.0
            dur_s = chunk.get("duration", 0) / 10_000_000.0
            w_text = (chunk.get("text") or "").strip()
            if w_text:
                words.append({"word": w_text, "start": round(start_s, 3), "end": round(start_s + max(0.05, dur_s), 3)})
    audio_bytes = b"".join(audio_chunks)
    if not audio_bytes:
        raise RuntimeError("edge-tts returned empty audio.")
    return audio_bytes, words


def _tts_edge(text: str, voice: str, emotion: str, pitch_offset: int, rate_offset: int) -> Tuple[bytes, List[Dict[str, Any]]]:
    emo = EMOTION_PROSODY.get(emotion, EMOTION_PROSODY["neutral"])
    total_rate = max(-40, min(40, emo["rate"] + rate_offset))
    total_pitch = max(-25, min(30, emo["pitch"] + pitch_offset))
    return asyncio.run(asyncio.wait_for(_tts_edge_async(text, voice, total_rate, total_pitch), timeout=25))


def _tts_gtts(text: str, language: str) -> Tuple[bytes, List[Dict[str, Any]]]:
    lang_map = {"hinglish": ("en", "co.in"), "hindi": ("hi", "co.in"), "english": ("en", "com"), "bangla": ("bn", "co.in")}
    lang_code, tld = lang_map.get(language, ("en", "co.in"))
    buf = io.BytesIO()
    gTTS(text=text, lang=lang_code, tld=tld, slow=False).write_to_fp(buf)
    audio_bytes = buf.getvalue()
    if not audio_bytes:
        raise RuntimeError("gTTS returned empty audio.")
    return audio_bytes, _estimate_word_timings(text, max(1.0, len(text.split()) * 0.42))


def _select_edge_voice(language: str, gender: str, requested_voice: str) -> str:
    if requested_voice and requested_voice.endswith("Neural"):
        return requested_voice
    lang_group = DEFAULT_EDGE_VOICES.get(language, DEFAULT_EDGE_VOICES["hinglish"])
    return lang_group.get(gender, lang_group["female"])


@app.route("/")
def index():
    return send_from_directory("static", "index.html")


@app.route("/api/health")
def health():
    return jsonify({
        "ok": True,
        "service": "Nexora Anime Story Studio (Cutout Pro + iOS Mux)",
        "elevenlabs_enabled": bool(ELEVENLABS_API_KEY),
        "timestamp": int(time.time()),
    })


@app.route("/api/voices")
def list_voices():
    eleven_voices = []
    if ELEVENLABS_API_KEY:
        try:
            eleven_voices = _fetch_elevenlabs_voices()
        except Exception:
            pass
    return jsonify({
        "ok": True,
        "elevenlabs_enabled": bool(ELEVENLABS_API_KEY),
        "voices": {
            "elevenlabs": eleven_voices,
            "edge_tts": EDGE_VOICE_CATALOG,
            "gtts": [
                {"id": "gtts-hinglish", "name": "Google TTS (Hinglish)", "lang": "hinglish", "engine": "gtts"},
                {"id": "gtts-hindi", "name": "Google TTS (Hindi)", "lang": "hindi", "engine": "gtts"},
                {"id": "gtts-english", "name": "Google TTS (English)", "lang": "english", "engine": "gtts"},
                {"id": "gtts-bangla", "name": "Google TTS (Bangla)", "lang": "bangla", "engine": "gtts"},
            ],
        },
    })


@app.route("/api/tts", methods=["POST"])
def synthesize_tts():
    data = request.get_json(silent=True) or {}
    text = (data.get("text") or "").strip()
    if not text:
        return jsonify({"ok": False, "error": "Text is required."}), 400
    if len(text) > 1500:
        return jsonify({"ok": False, "error": "Single line too long (max 1500 chars)."}), 400

    language = (data.get("language") or "hinglish").lower()
    gender = (data.get("gender") or "female").lower()
    emotion = (data.get("emotion") or "neutral").lower()
    voice_id = (data.get("voice_id") or "").strip()
    pitch_offset = int(data.get("pitch_offset") or 0)
    rate_offset = int(data.get("rate_offset") or 0)
    stability = data.get("stability")
    style = data.get("style")

    errors: List[Dict[str, str]] = []
    engines = (["elevenlabs"] if ELEVENLABS_API_KEY else []) + ["edge-tts", "gtts"]

    for eng in engines:
        try:
            if eng == "elevenlabs":
                el_v = voice_id if (voice_id and not voice_id.endswith("Neural") and not voice_id.startswith("gtts-")) else ""
                audio_bytes, words = _tts_elevenlabs(text, el_v, emotion, stability, style)
            elif eng == "edge-tts":
                edge_v = _select_edge_voice(language, gender, voice_id)
                audio_bytes, words = _tts_edge(text, edge_v, emotion, pitch_offset, rate_offset)
            else:
                audio_bytes, words = _tts_gtts(text, language)

            return jsonify({
                "ok": True,
                "engine": eng,
                "mime": "audio/mpeg",
                "audio_base64": base64.b64encode(audio_bytes).decode("ascii"),
                "words": words,
                "fallback_errors": errors,
            })
        except Exception as exc:
            errors.append({"engine": eng, "error": str(exc)})

    return jsonify({"ok": False, "error": "All TTS engines failed.", "fallback_errors": errors}), 502


@app.route("/api/tts/test", methods=["POST"])
def test_tts():
    data = request.get_json(silent=True) or {}
    language = (data.get("language") or "hinglish").lower()
    samples = {
        "hinglish": "Kya tumne kabhi socha hai, ek pal poori zindagi badal sakta hai?",
        "hindi": "क्या तुमने कभी सोचा है, एक पल पूरी ज़िंदगी बदल सकता है?",
        "english": "Have you ever wondered if a single moment can change everything?",
        "bangla": "তুমি কি কখনো ভেবেছ, একটি মুহূর্ত পুরো জীবন বদলে দিতে পারে?",
    }
    sample = samples.get(language, samples["hinglish"])
    report = []
    active = None
    sample_b64 = None

    if ELEVENLABS_API_KEY:
        t0 = time.time()
        try:
            ab, wd = _tts_elevenlabs(sample, "", "tender", 0.5, 0.35)
            report.append({"engine": "elevenlabs", "ok": True, "ms": int((time.time() - t0) * 1000), "words": len(wd)})
            active, sample_b64 = "elevenlabs", base64.b64encode(ab).decode("ascii")
        except Exception as exc:
            report.append({"engine": "elevenlabs", "ok": False, "error": str(exc)})

    t0 = time.time()
    try:
        ev = _select_edge_voice(language, "female", "")
        ab, wd = _tts_edge(sample, ev, "neutral", 0, 0)
        report.append({"engine": "edge-tts", "ok": True, "voice": ev, "ms": int((time.time() - t0) * 1000), "words": len(wd)})
        if not active:
            active, sample_b64 = "edge-tts", base64.b64encode(ab).decode("ascii")
    except Exception as exc:
        report.append({"engine": "edge-tts", "ok": False, "error": str(exc)})

    t0 = time.time()
    try:
        ab, wd = _tts_gtts(sample, language)
        report.append({"engine": "gtts", "ok": True, "ms": int((time.time() - t0) * 1000), "words": len(wd)})
        if not active:
            active, sample_b64 = "gtts", base64.b64encode(ab).decode("ascii")
    except Exception as exc:
        report.append({"engine": "gtts", "ok": False, "error": str(exc)})

    return jsonify({"ok": active is not None, "active_engine": active, "report": report, "sample_audio_base64": sample_b64, "mime": "audio/mpeg"})


@app.route("/api/mux", methods=["POST"])
def mux_video_audio():
    """Fast iOS-safe audio+video muxer: combines browser video + offline WAV into Apple-compatible H.264 + AAC MP4."""
    if "video" not in request.files or "audio" not in request.files:
        return jsonify({"ok": False, "error": "Both video and audio files are required."}), 400

    v_file = request.files["video"]
    a_file = request.files["audio"]
    v_name = (v_file.filename or "video.mp4").lower()
    v_ext = ".webm" if v_name.endswith(".webm") else ".mp4"

    with tempfile.TemporaryDirectory() as tmpdir:
        v_path = os.path.join(tmpdir, f"in_video{v_ext}")
        a_path = os.path.join(tmpdir, "in_audio.wav")
        out_path = os.path.join(tmpdir, "final.mp4")
        v_file.save(v_path)
        a_file.save(a_path)

        # Fast path: copy H.264 video stream directly (takes ~1-3s even on Render free CPU)
        fast_cmd = [
            "ffmpeg", "-y",
            "-i", v_path,
            "-i", a_path,
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "copy",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            "-movflags", "+faststart",
            "-shortest",
            out_path,
        ]
        reencode_cmd = [
            "ffmpeg", "-y",
            "-i", v_path,
            "-i", a_path,
            "-map", "0:v:0",
            "-map", "1:a:0",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2",
            "-movflags", "+faststart",
            "-shortest",
            out_path,
        ]

        try:
            proc = None
            if v_ext == ".mp4":
                proc = subprocess.run(fast_cmd, capture_output=True, text=True, timeout=60)
            if proc is None or proc.returncode != 0 or not os.path.exists(out_path) or os.path.getsize(out_path) < 1000:
                proc = subprocess.run(reencode_cmd, capture_output=True, text=True, timeout=110)
                if proc.returncode != 0:
                    return jsonify({"ok": False, "error": f"ffmpeg mux failed: {proc.stderr[-280:]}"}), 500
            with open(out_path, "rb") as f:
                mp4_bytes = f.read()
        except subprocess.TimeoutExpired:
            return jsonify({"ok": False, "error": "Muxing timed out on free server. Try 720p or shorter part."}), 504

        return send_file(
            io.BytesIO(mp4_bytes),
            mimetype="video/mp4",
            as_attachment=True,
            download_name="nexora-episode.mp4",
        )


@app.route("/api/convert", methods=["POST"])
def emergency_convert():
    if "file" not in request.files:
        return jsonify({"ok": False, "error": "No file uploaded."}), 400
    with tempfile.TemporaryDirectory() as tmpdir:
        in_p = os.path.join(tmpdir, "in.webm")
        out_p = os.path.join(tmpdir, "out.mp4")
        request.files["file"].save(in_p)
        cmd = ["ffmpeg", "-y", "-i", in_p, "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out_p]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=90)
            if proc.returncode != 0:
                return jsonify({"ok": False, "error": proc.stderr[-280:]}), 500
            with open(out_p, "rb") as f:
                data = f.read()
        except subprocess.TimeoutExpired:
            return jsonify({"ok": False, "error": "Server conversion timed out."}), 504
        return send_file(io.BytesIO(data), mimetype="video/mp4", as_attachment=True, download_name="nexora-episode.mp4")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 10000)), debug=False)
