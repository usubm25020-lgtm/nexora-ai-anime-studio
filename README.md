# Nexora Anime Story Studio

Mobile-first anime-cinematic story video creator designed for Hinglish, Hindi, English, and Bangla creators. Runs 100% free on Render's Free Docker tier.

## Deploy to Render (Exact Steps)

1. Push all files (`Dockerfile`, `requirements.txt`, `app.py`, `README.md`, and `static/`) to a GitHub repository.
2. Go to [render.com](https://render.com) → **New +** → **Web Service**.
3. Connect your GitHub repository.
4. Set:
   - **Runtime**: `Docker`
   - **Instance Type**: `Free`
   - **Health Check Path**: `/api/health`
5. (Optional) Under **Environment Variables**, add:
   - `ELEVENLABS_API_KEY` = your ElevenLabs API key (enables `eleven_multilingual_v2` with exact word timestamps).
   - `ELEVENLABS_MODEL_ID` = `eleven_multilingual_v2` (optional, default).
6. Click **Create Web Service**. Render builds the Docker image with Python 3.11 + `ffmpeg` and starts gunicorn.

## Honest Free-Tier Limitations & Workarounds

- **Microsoft `edge-tts` on Render IPs**: Microsoft frequently rate-limits or blocks shared cloud datacenter IPs. Nexora detects this automatically, displays the exact error in **Voice Test**, and falls back to `gTTS` (Indian English / Hindi / Bangla) without crashing. For studio-grade emotional Hinglish voices, set `ELEVENLABS_API_KEY`.
- **Piper Local TTS**: Omitted from the Docker image because Piper ONNX voice models + runtime consume ~120–180 MB RAM, risking OOM kills on Render's 512 MB free limit alongside Flask and ffmpeg.
- **Cloud Save**: Render's free filesystem is ephemeral (wiped on sleep/redeploy). Projects, uploaded images, and cached TTS audio are stored persistently in browser **IndexedDB**, with **Export/Import JSON** and **Share Link** (URL hash) for moving between devices.
- **Cold Starts**: Render free services sleep after 15 minutes idle and take 30–60 seconds to wake. The frontend automatically retries `/api/health` and `/api/tts` with a visible status banner.
- **Browser Export**: Uses WebCodecs (`VideoEncoder` H.264 + `AudioEncoder` AAC + `mp4-muxer`) + `OfflineAudioContext` for faster-than-real-time MP4 exports with guaranteed audio. On older Android devices lacking WebCodecs, it falls back to `MediaRecorder` with the mixed audio stream attached, plus an emergency `/api/convert` ffmpeg button if WebM needs conversion to MP4.
