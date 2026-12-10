
import os
import re
import uuid
import time
import threading
import subprocess
from pathlib import Path

import edge_tts
from flask import Flask, request, jsonify, send_file, send_from_directory

app = Flask(__name__)

BASE = Path(__file__).resolve().parent
UPLOAD = BASE / "uploads"
OUTPUT = BASE / "outputs"
TEMP = BASE / "temp"

for folder in [UPLOAD, OUTPUT, TEMP]:
    folder.mkdir(exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 300 * 1024 * 1024

jobs = {}
jobs_lock = threading.Lock()

VOICES = {
    "male": "hi-IN-MadhurNeural",
    "female": "hi-IN-SwaraNeural"
}


def run_command(cmd):
    result = subprocess.run(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=3600
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr[-3000:])

    return result


def clean_text(text):
    return re.sub(r"\s+", " ", text).strip()


def split_script(script):
    paragraphs = [
        clean_text(p)
        for p in re.split(r"\n\s*\n", script)
        if clean_text(p)
    ]

    if not paragraphs:
        raise ValueError("Please enter your Hindi script.")

    return paragraphs


def escape_subtitle_path(path):
    return str(path).replace("\\", "\\\\").replace(":", "\\:").replace("'", "\\'")


def timestamp(seconds):
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = seconds % 60

    return (
        f"{hours:02d}:{minutes:02d}:"
        f"{secs:06.3f}".replace(".", ",")
    )


async def create_voice(text, voice, output_path):
    communicate = edge_tts.Communicate(
        text=text,
        voice=voice,
        rate="+0%",
        volume="+0%"
    )

    await communicate.save(str(output_path))


def get_duration(audio):
    result = run_command([
        "ffprobe", "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(audio)
    ])

    return max(float(result.stdout.strip()), 1.0)


def update_job(job_id, **kwargs):
    with jobs_lock:
        jobs[job_id].update(kwargs)


def render_video(job_id, script, image_paths, voice, music_path):
    work = TEMP / job_id
    work.mkdir(parents=True, exist_ok=True)

    try:
        paragraphs = split_script(script)

        if not image_paths:
            raise ValueError("Upload at least one image.")

        total = len(paragraphs)
        segments = []
        segment_files = []
        elapsed = 0.0

        for index, paragraph in enumerate(paragraphs):
            update_job(
                job_id,
                progress=int((index / total) * 80),
                message=f"Generating scene {index + 1}/{total}"
            )

            audio = work / f"voice_{index:03d}.mp3"
            image = image_paths[index % len(image_paths)]
            subtitle = work / f"subtitle_{index:03d}.srt"
            segment = work / f"scene_{index:03d}.mp4"

            import asyncio
            asyncio.run(create_voice(paragraph, voice, audio))

            duration = get_duration(audio)

            with open(subtitle, "w", encoding="utf-8") as f:
                f.write(
                    "1\n"
                    f"{timestamp(0)} --> {timestamp(duration)}\n"
                    f"{paragraph}\n"
                )

            subtitle_filter = escape_subtitle_path(subtitle)

            video_filter = (
                "scale=1920:1080:force_original_aspect_ratio=increase,"
                "crop=1920:1080,"
                "zoompan=z='min(zoom+0.0007,1.08)':"
                "x='iw/2-(iw/zoom/2)':"
                "y='ih/2-(ih/zoom/2)':"
                "d=1:s=1920x1080:fps=30,"
                f"subtitles='{subtitle_filter}':"
                "force_style='FontName=Noto Sans Devanagari,"
                "FontSize=25,PrimaryColour=&H00FFFFFF,"
                "OutlineColour=&H00000000,Outline=2,"
                "Shadow=1,Alignment=2,MarginV=65'"
            )

            run_command([
                "ffmpeg", "-y",
                "-loop", "1",
                "-framerate", "30",
                "-i", str(image),
                "-i", str(audio),
                "-vf", video_filter,
                "-t", str(duration),
                "-c:v", "libx264",
                "-preset", "ultrafast",
                "-tune", "stillimage",
                "-pix_fmt", "yuv420p",
                "-r", "30",
                "-c:a", "aac",
                "-b:a", "160k",
                "-shortest",
                str(segment)
            ])

            segments.append(segment)
            segment_files.append(str(segment))
            elapsed += duration

        update_job(
            job_id,
            progress=85,
            message="Combining cinematic scenes..."
        )

        concat_file = work / "concat.txt"

        with open(concat_file, "w", encoding="utf-8") as f:
            for segment in segments:
                safe_path = str(segment).replace("'", "'\\''")
                f.write(f"file '{safe_path}'\n")

        silent_video = work / "silent.mp4"

        run_command([
            "ffmpeg", "-y",
            "-f", "concat",
            "-safe", "0",
            "-i", str(concat_file),
            "-c", "copy",
            str(silent_video)
        ])

        final_video = OUTPUT / f"{job_id}.mp4"

        if music_path:
            run_command([
                "ffmpeg", "-y",
                "-i", str(silent_video),
                "-stream_loop", "-1",
                "-i", str(music_path),
                "-filter_complex",
                "[1:a]volume=0.12[music];"
                "[0:a][music]amix=inputs=2:"
                "duration=first:dropout_transition=2[a]",
                "-map", "0:v",
                "-map", "[a]",
                "-c:v", "copy",
                "-c:a", "aac",
                "-b:a", "192k",
                "-shortest",
                str(final_video)
            ])
        else:
            os.replace(silent_video, final_video)

        update_job(
            job_id,
            status="completed",
            progress=100,
            message="Your video is ready!",
            download=f"/download/{job_id}"
        )

    except Exception as e:
        update_job(
            job_id,
            status="error",
            message=str(e)
        )


@app.route("/")
def home():
    return send_from_directory(BASE, "index.html")


@app.route("/api/create", methods=["POST"])
def create():
    script = request.form.get("script", "").strip()
    voice_type = request.form.get("voice", "male")

    if not script:
        return jsonify(error="Hindi script is required."), 400

    if voice_type not in VOICES:
        return jsonify(error="Invalid voice selection."), 400

    images = request.files.getlist("images")

    if not images or not any(i.filename for i in images):
        return jsonify(error="Upload at least one image."), 400

    job_id = uuid.uuid4().hex
    image_paths = []

    try:
        job_folder = UPLOAD / job_id
        job_folder.mkdir(parents=True, exist_ok=True)

        for i, image in enumerate(images):
            if not image.filename:
                continue

            ext = Path(image.filename).suffix.lower()

            if ext not in [".jpg", ".jpeg", ".png", ".webp"]:
                continue

            path = job_folder / f"image_{i:03d}{ext}"
            image.save(path)
            image_paths.append(path)

        if not image_paths:
            return jsonify(error="No valid images found."), 400

        music_path = None
        music = request.files.get("music")

        if music and music.filename:
            ext = Path(music.filename).suffix.lower()

            if ext not in [".mp3", ".wav", ".m4a", ".aac"]:
                return jsonify(error="Unsupported music format."), 400

            music_path = job_folder / f"background{ext}"
            music.save(music_path)

        jobs[job_id] = {
            "status": "processing",
            "progress": 0,
            "message": "Starting..."
        }

        thread = threading.Thread(
            target=render_video,
            args=(
                job_id,
                script,
                image_paths,
                VOICES[voice_type],
                music_path
            ),
            daemon=True
        )

        thread.start()

        return jsonify(job_id=job_id)

    except Exception as e:
        return jsonify(error=str(e)), 500


@app.route("/api/status/<job_id>")
def status(job_id):
    with jobs_lock:
        job = jobs.get(job_id)

    if not job:
        return jsonify(error="Job not found."), 404

    return jsonify(job)


@app.route("/download/<job_id>")
def download(job_id):
    video = OUTPUT / f"{job_id}.mp4"

    if not video.exists():
        return jsonify(error="Video is not ready."), 404

    return send_file(
        video,
        as_attachment=True,
        download_name="NEXORA_CINEMATIC_VIDEO.mp4"
    )


@app.route("/health")
def health():
    return jsonify(status="online", app="NEXORA STUDIO 3.0")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 10000)))
