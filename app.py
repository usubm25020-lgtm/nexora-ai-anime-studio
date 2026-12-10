
import os
import re
import uuid
import json
import time
import shutil
import asyncio
import threading
import subprocess

from pathlib import Path
from flask import Flask, request, jsonify, send_file
from werkzeug.utils import secure_filename
import edge_tts

app = Flask(__name__)

BASE = Path(__file__).resolve().parent
UPLOADS = BASE / "uploads"
OUTPUTS = BASE / "outputs"
TEMP = BASE / "temp"

for folder in (UPLOADS, OUTPUTS, TEMP):
    folder.mkdir(exist_ok=True)

app.config["MAX_CONTENT_LENGTH"] = 300 * 1024 * 1024

jobs = {}
jobs_lock = threading.Lock()

MALE_VOICE = "hi-IN-MadhurNeural"
FEMALE_VOICE = "hi-IN-SwaraNeural"

FPS = 30
WIDTH = 1920
HEIGHT = 1080


def update_job(job_id, **values):
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id].update(values)


def run_command(command, timeout=1800):
    result = subprocess.run(
        command,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        timeout=timeout
    )

    if result.returncode != 0:
        raise RuntimeError(
            result.stderr[-5000:] or "FFmpeg error"
        )

    return result


def get_duration(audio_path):
    result = run_command([
        "ffprobe",
        "-v", "error",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1",
        str(audio_path)
    ])

    return max(1.0, float(result.stdout.strip()))


def ass_time(seconds):
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = seconds % 60

    return f"{hours}:{minutes:02d}:{secs:05.2f}"


def create_ass(text, duration, output_path):
    safe_text = (
        text.replace("\\", "")
        .replace("{", "")
        .replace("}", "")
        .replace("\n", " ")
    )

    safe_text = safe_text.replace("\r", " ")

    content = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Noto Sans Devanagari,48,&H00FFFFFF,&H000000FF,&H00101010,&H90000000,0,0,0,0,100,100,0,0,1,3,1,2,100,100,80,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,{ass_time(duration)},Default,,0,0,0,,{safe_text}
"""

    output_path.write_text(content, encoding="utf-8")


def generate_tts(text, voice, output_path):
    async def create():
        communicate = edge_tts.Communicate(
            text=text,
            voice=voice,
            rate="+0%",
            volume="+0%"
        )
        await communicate.save(str(output_path))

    asyncio.run(create())


def create_scene_video(image_path, audio_path, subtitle_path,
                       output_path, duration):

    # Escape path for FFmpeg filter syntax.
    subtitle_file = str(subtitle_path.resolve())
    subtitle_file = subtitle_file.replace("\\", "/")
    subtitle_file = subtitle_file.replace(":", r"\:")
    subtitle_file = subtitle_file.replace("'", r"\'")

    filter_graph = (
        "[0:v]"
        "scale=1920:1080:force_original_aspect_ratio=increase,"
        "crop=1920:1080,"
        "zoompan=z='min(zoom+0.00035,1.06)':"
        "x='iw/2-(iw/zoom/2)':"
        "y='ih/2-(ih/zoom/2)':"
        "d=1:s=1920x1080:fps=30,"
        "setsar=1,"
        f"ass='{subtitle_file}'"
        "[v]"
    )

    command = [
        "ffmpeg", "-y",
        "-loop", "1",
        "-framerate", str(FPS),
        "-i", str(image_path),
        "-i", str(audio_path),
        "-filter_complex", filter_graph,
        "-map", "[v]",
        "-map", "1:a",
        "-t", f"{duration:.3f}",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-crf", "24",
        "-threads", "1",
        "-pix_fmt", "yuv420p",
        "-c:a", "aac",
        "-b:a", "128k",
        "-ar", "44100",
        "-movflags", "+faststart",
        str(output_path)
    ]

    run_command(command)


def join_scenes(scene_files, output_path, music_path=None):
    concat_file = TEMP / f"concat_{uuid.uuid4().hex}.txt"

    lines = []
    for file in scene_files:
        escaped = str(file.resolve()).replace("'", "'\\''")
        lines.append(f"file '{escaped}'")

    concat_file.write_text(
        "\n".join(lines),
        encoding="utf-8"
    )

    silent_output = output_path.with_name(
        output_path.stem + "_joined.mp4"
    )

    run_command([
        "ffmpeg", "-y",
        "-f", "concat",
        "-safe", "0",
        "-i", str(concat_file),
        "-c", "copy",
        str(silent_output)
    ])

    if music_path:
        command = [
            "ffmpeg", "-y",
            "-i", str(silent_output),
            "-stream_loop", "-1",
            "-i", str(music_path),
            "-filter_complex",
            "[0:a]volume=1.0[voice];"
            "[1:a]volume=0.12[music];"
            "[voice][music]amix=inputs=2:"
            "duration=first:dropout_transition=2[a]",
            "-map", "0:v",
            "-map", "[a]",
            "-c:v", "copy",
            "-c:a", "aac",
            "-b:a", "160k",
            "-shortest",
            "-movflags", "+faststart",
            str(output_path)
        ]

        run_command(command)
        silent_output.unlink(missing_ok=True)
    else:
        silent_output.replace(output_path)

    concat_file.unlink(missing_ok=True)


def render_job(job_id, scenes, voice, music_path):
    work_dir = TEMP / job_id
    work_dir.mkdir(exist_ok=True)

    try:
        voice_id = (
            MALE_VOICE if voice == "male"
            else FEMALE_VOICE
        )

        scene_files = []
        total = len(scenes)

        for index, scene in enumerate(scenes):
            scene_number = index + 1

            update_job(
                job_id,
                status="processing",
                progress=int(index / total * 90),
                message=f"Creating Scene {scene_number} of {total}"
            )

            text = scene["text"].strip()
            image_path = Path(scene["image"])

            if not image_path.exists():
                raise RuntimeError(
                    f"Image missing for Scene {scene_number}"
                )

            audio_path = work_dir / f"voice_{index:03d}.mp3"
            subtitle_path = work_dir / f"subtitle_{index:03d}.ass"
            video_path = work_dir / f"scene_{index:03d}.mp4"

            generate_tts(text, voice_id, audio_path)

            duration = get_duration(audio_path)

            create_ass(
                text,
                duration,
                subtitle_path
            )

            create_scene_video(
                image_path,
                audio_path,
                subtitle_path,
                video_path,
                duration
            )

            scene_files.append(video_path)

            update_job(
                job_id,
                progress=int((index + 1) / total * 90),
                message=f"Scene {scene_number} completed"
            )

        output_path = OUTPUTS / f"NEXORA_{job_id}.mp4"

        update_job(
            job_id,
            message="Combining scenes and audio",
            progress=94
        )

        join_scenes(
            scene_files,
            output_path,
            music_path
        )

        shutil.rmtree(work_dir, ignore_errors=True)

        update_job(
            job_id,
            status="completed",
            progress=100,
            message="Video successfully created",
            download=f"/download/{job_id}"
        )

    except Exception as error:
        shutil.rmtree(work_dir, ignore_errors=True)

        update_job(
            job_id,
            status="error",
            message=str(error),
            progress=0
        )


@app.route("/")
def home():
    return app.send_static_file("index.html") if False else send_file(
        BASE / "index.html"
    )


@app.route("/health")
def health():
    return jsonify({
        "status": "online",
        "app": "NEXORA STUDIO 3.1"
    })


@app.route("/api/create", methods=["POST"])
def create_video():
    try:
        metadata_raw = request.form.get("metadata", "")
        metadata = json.loads(metadata_raw)

        scenes = metadata.get("scenes", [])
        voice = metadata.get("voice", "male")

        if not scenes:
            return jsonify({
                "error": "No scenes found"
            }), 400

        if len(scenes) > 40:
            return jsonify({
                "error": "Maximum 40 scenes allowed"
            }), 400

        prepared_scenes = []

        for index, scene in enumerate(scenes):
            text = str(scene.get("text", "")).strip()

            if not text:
                return jsonify({
                    "error": f"Scene {index + 1} has no narration"
                }), 400

            image_file = request.files.get(f"scene_{index}")

            if not image_file or not image_file.filename:
                return jsonify({
                    "error": f"Please upload an image for Scene {index + 1}"
                }), 400

            extension = Path(
                secure_filename(image_file.filename)
            ).suffix.lower()

            if extension not in [
                ".jpg", ".jpeg", ".png", ".webp"
            ]:
                return jsonify({
                    "error": f"Invalid image in Scene {index + 1}"
                }), 400

            image_name = f"{uuid.uuid4().hex}{extension}"
            image_path = UPLOADS / image_name
            image_file.save(image_path)

            prepared_scenes.append({
                "text": text,
                "image": str(image_path)
            })

        music_path = None
        music_file = request.files.get("music")

        if music_file and music_file.filename:
            extension = Path(
                secure_filename(music_file.filename)
            ).suffix.lower()

            if extension not in [
                ".mp3", ".wav", ".m4a", ".aac", ".ogg"
            ]:
                return jsonify({
                    "error": "Unsupported music format"
                }), 400

            music_path = UPLOADS / f"{uuid.uuid4().hex}{extension}"
            music_file.save(music_path)

        job_id = uuid.uuid4().hex

        with jobs_lock:
            jobs[job_id] = {
                "status": "queued",
                "progress": 0,
                "message": "Waiting to start",
                "download": None
            }

        thread = threading.Thread(
            target=render_job,
            args=(job_id, prepared_scenes, voice, music_path),
            daemon=True
        )
        thread.start()

        return jsonify({
            "job_id": job_id,
            "message": "Video generation started"
        })

    except Exception as error:
        return jsonify({
            "error": str(error)
        }), 400


@app.route("/api/status/<job_id>")
def job_status(job_id):
    with jobs_lock:
        job = jobs.get(job_id)

    if not job:
        return jsonify({
            "error": "Job not found"
        }), 404

    return jsonify(job)


@app.route("/download/<job_id>")
def download_video(job_id):
    with jobs_lock:
        job = jobs.get(job_id)

    if not job or job.get("status") != "completed":
        return jsonify({
            "error": "Video not ready"
        }), 404

    path = OUTPUTS / f"NEXORA_{job_id}.mp4"

    if not path.exists():
        return jsonify({
            "error": "Output file not found. The server may have restarted."
        }), 404

    return send_file(
        path,
        as_attachment=True,
        download_name="NEXORA_STUDIO_VIDEO.mp4"
    )


@app.errorhandler(413)
def too_large(error):
    return jsonify({
        "error": "Upload too large. Please reduce image sizes."
    }), 413


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", 10000))
    )
