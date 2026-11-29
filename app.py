import os
import re
import gc
import math
import time
import uuid
import wave
import shutil
import asyncio
import tempfile
import subprocess
import threading
from typing import Dict, List, Any, Optional, Tuple

import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from flask import Flask, request, jsonify, send_file

try:
    import edge_tts
    HAS_EDGE_TTS = True
except ImportError:
    HAS_EDGE_TTS = False

# ==============================================================================
# 1. NEXORA DECODING CINEMA ENGINE v27.0 — DARK MOTION GRAPHICS & STORYTELLING
# ==============================================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(BASE_DIR, "output")
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
SESSIONS_DIR = os.path.join(BASE_DIR, "sessions")
TMP_ROOT = os.path.join(BASE_DIR, "tmp_work")

for d in (OUTPUT_DIR, UPLOAD_DIR, SESSIONS_DIR, TMP_ROOT):
    os.makedirs(d, exist_ok=True)

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 300 * 1024 * 1024

SESSIONS: Dict[str, Dict[str, Any]] = {}
JOBS: Dict[str, Dict[str, Any]] = {}
LOCK = threading.Lock()
ACTIVE_JOBS = set()
SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{6,40}$")

HAS_FFMPEG = shutil.which("ffmpeg") is not None
HAS_FFPROBE = shutil.which("ffprobe") is not None

VIDEO_EXTS = {".mp4", ".mov", ".webm", ".mkv", ".avi"}
FONT_BOLD_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]
FONT_REG_CANDIDATES = [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]


def load_font(size: int, bold: bool = True) -> ImageFont.FreeTypeFont:
    candidates = FONT_BOLD_CANDIDATES if bold else FONT_REG_CANDIDATES
    for fp in candidates:
        if os.path.exists(fp):
            try:
                return ImageFont.truetype(fp, size=size)
            except Exception:
                pass
    return ImageFont.load_default()


def is_safe_id(val: str) -> bool:
    return bool(val and SAFE_ID_RE.match(val))


def purge_expired(max_age_sec: int = 1800):
    now = time.time()
    for folder in (OUTPUT_DIR, UPLOAD_DIR):
        try:
            for fn in os.listdir(folder):
                fp = os.path.join(folder, fn)
                if os.path.isfile(fp) and (now - os.path.getmtime(fp)) > max_age_sec:
                    os.remove(fp)
        except Exception:
            pass
    try:
        for sid in os.listdir(SESSIONS_DIR):
            sp = os.path.join(SESSIONS_DIR, sid)
            if os.path.isdir(sp) and (now - os.path.getmtime(sp)) > max_age_sec:
                shutil.rmtree(sp, ignore_errors=True)
    except Exception:
        pass


# ==============================================================================
# 2. CLEAN DEVANAGARI -> ASCII HINGLISH & AUTO STORY TITLE EXTRACTOR
# ==============================================================================
_CONSONANTS = {
    "क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "ng",
    "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "ny",
    "ट": "t", "ठ": "th", "ड": "d", "ढ": "dh", "ण": "n",
    "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
    "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m",
    "य": "y", "र": "r", "ल": "l", "व": "v", "श": "sh",
    "ष": "sh", "स": "s", "ह": "h", "क़": "q", "ख़": "kh",
    "ग़": "g", "ज़": "z", "ड़": "d", "ढ़": "dh", "फ़": "f",
}
_VOWELS_INDEP = {
    "अ": "a", "आ": "aa", "इ": "i", "ई": "ee", "उ": "u", "ऊ": "oo",
    "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
}
_MATRAS = {
    "ा": "aa", "ि": "i", "ी": "ee", "ु": "u", "ू": "oo",
    "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
    "ं": "n", "ँ": "n", "ः": "h", "्": "", "़": "",
}


def devanagari_to_hinglish(text: str) -> str:
    if not text:
        return ""
    replacements = {
        "ज़": "ज़", "फ़": "फ़", "ड़": "ड़", "ढ़": "ढ़",
        "क़": "क़", "ख़": "ख़", "ग़": "ग़", "—": "-", "–": "-",
        "‘": "'", "’": "'", "“": '"', "”": '"', "…": "...",
    }
    for k, v in replacements.items():
        text = text.replace(k, v)

    out_words: List[str] = []
    for token in text.split():
        res: List[str] = []
        n = len(token)
        i = 0
        while i < n:
            ch = token[i]
            if ch in _VOWELS_INDEP:
                res.append(_VOWELS_INDEP[ch])
                i += 1
            elif ch in _CONSONANTS:
                res.append(_CONSONANTS[ch])
                nxt = token[i + 1] if i + 1 < n else ""
                if nxt in _MATRAS:
                    res.append(_MATRAS[nxt])
                    i += 2
                else:
                    if i + 1 < n and ("\u0900" <= nxt <= "\u097F"):
                        res.append("a")
                    i += 1
            elif ch in _MATRAS:
                res.append(_MATRAS[ch])
                i += 1
            elif ch == "।":
                res.append(".")
                i += 1
            else:
                res.append(ch)
                i += 1
        word_str = re.sub(r"aa+", "aa", "".join(res))
        word_str = re.sub(r"[^\x20-\x7E]", "", word_str)
        if word_str:
            out_words.append(word_str)
    return " ".join(out_words)


def auto_derive_story_title(custom_script: str, provided_title: str) -> str:
    for line in str(custom_script or "").splitlines():
        s = line.strip()
        if s.lower().startswith("# title:") or s.lower().startswith("title:"):
            extracted = s.split(":", 1)[1].strip()
            if extracted:
                return devanagari_to_hinglish(extracted)[:65]

    clean_prov = str(provided_title or "").strip()
    if clean_prov:
        return clean_prov

    for line in str(custom_script or "").splitlines():
        if "|" in line:
            parts = [p.strip() for p in line.split("|")]
            if len(parts) >= 3:
                spoken = devanagari_to_hinglish(parts[-1])
                words = [w.strip(".,!?-") for w in spoken.split() if len(w.strip(".,!?-")) > 1]
                if words:
                    return " ".join(words[:6]).title()
    return "The Untold Truth"


# ==============================================================================
# 3. DECODINGYT AUTO-DIRECTOR BRAIN (ASSIGNS GRAPHICS VS USER CLIPS)
# ==============================================================================
MOTION_MODES = [
    "Zoom_In_Push",
    "Pan_Right_Drift",
    "Zoom_Out_Reveal",
    "Pan_Left_Drift",
    "Dramatic_Pulse_Zoom",
]


def build_google_flow_prompt(visual_prompt: str, idx: int) -> str:
    cam_moves = [
        "dark moody documentary cinema lighting, slow dolly push-in, shallow depth of field, 35mm film grain",
        "anamorphic night cinematography, subtle atmospheric shadows, slow camera pan, realistic textures",
        "dramatic low-key studio lighting, emotional close-up focus pull, high contrast dark aesthetic",
        "cinematic wide shot, slow zoom out, moody rain and streetlights bokeh, clean borderless frame",
    ]
    cam = cam_moves[idx % len(cam_moves)]
    base = re.sub(r"\b[48]k\b", "", visual_prompt, flags=re.IGNORECASE)
    base = re.sub(r"\bno\s+text\b", "", base, flags=re.IGNORECASE)
    base = re.sub(r"\s+", " ", base).strip(" ,.")
    return f"{base}, {cam}, Indian dark romantic mystery aesthetic, photorealistic, clean frame without text"


def detect_sfx_type(text_blob: str, mood: str) -> str:
    low = text_blob.lower()
    if any(k in low for k in ("message", "msg", "phone", "call", "notification", "ring", "screen", "chat")):
        return "phone_chime"
    if any(k in low for k in ("rain", "barish", "boond", "window", "khidki", "bheeg")):
        return "soft_rain"
    if any(k in low for k in ("heartbeat", "dil", "saansein", "dhadkan", "kareeb", "chhua", "kiss", "baahon")):
        return "soft_heartbeat"
    if any(k in low for k in ("clock", "ghadi", "raat ke 2", "aadhi raat", "waqt", "intezaar")):
        return "clock_tick"
    if any(k in low for k in ("door", "darwaza", "khula", "band", "kamre")):
        return "door_creak"
    if any(k in low for k in ("thunder", "bijli", "toofan", "storm")):
        return "thunder"
    if any(k in low for k in ("raaz", "dhokha", "sach", "aansu", "ro ", "dard", "secret")):
        return "emotional_swell"
    if mood == "sad_heartbreak":
        return "soft_rain"
    return "whoosh"


def detect_line_emotion(hinglish_txt: str, speaker: str) -> str:
    low = hinglish_txt.lower()
    if any(k in low for k in ("dheeme", "chup", "kareeb", "saansein", "raaz", "chhua", "baahon", "khamosh")):
        return "intimate_whisper"
    if any(k in low for k in ("aansu", "ro ", "dard", "toot", "alvida", "chhod", "judai", "tanha")):
        return "emotional_ache"
    if "!" in hinglish_txt or any(k in low for k in ("achanak", "rok", "kya", "sach", "darwaza")):
        return "urgent_passion"
    if speaker in ("male", "female"):
        return "warm_dialogue"
    return "documentary_deep"


def extract_evidence_details(hinglish_txt: str, visual_prompt: str) -> Tuple[str, str]:
    """Extracts a DecodingYT-style Spotlight Evidence Card header & highlighted quote."""
    blob = f"{hinglish_txt} {visual_prompt}".lower()
    if any(k in blob for k in ("message", "msg", "chat", "whatsapp", "text", "notification")):
        tag = "ENCRYPTED CHAT LOG • 02:14 AM"
    elif any(k in blob for k in ("call", "phone", "ring", "number")):
        tag = "INCOMING CALL RECORD • UNKNOWN"
    elif any(k in blob for k in ("diary", "letter", "khat", "note", "likha", "page")):
        tag = "RECOVERED NOTE • EXHIBIT A"
    elif any(k in blob for k in ("raaz", "secret", "sach", "truth", "dhokha", "lie")):
        tag = "HIDDEN TRUTH • CASE FILE"
    else:
        tag = "STORY TIMELINE • KEY MOMENT"

    # Extract concise highlight line (max 75 chars)
    clean_quote = hinglish_txt.strip()
    if len(clean_quote) > 78:
        clean_quote = clean_quote[:75].rsplit(" ", 1)[0] + "..."
    return tag, clean_quote


def auto_assign_decoding_mode(idx: int, total_cnt: int, speaker: str, visual_prompt: str, hinglish_txt: str) -> Tuple[str, bool, str]:
    """
    DecodingYT Auto-Director Brain:
    - Scene 0: 'kinetic_hook' (Cold Open big typography — NO cut-and-paste middle clip!)
    - Evidence / Secret / Message / Dialogue scenes: 'evidence_card' (Spotlight glass card + red highlighter)
    - Emotional/Tension shift scenes: 'tension_graph' (Animated relationship & tension curve)
    - 3 to 4 key cinematic scenes: 'cinema_media' (Requests a visual/clip from user, with auto motion fallback)
    Returns: (visual_mode, needs_user_media, user_instruction)
    """
    low_all = f"{visual_prompt} {hinglish_txt}".lower()

    if idx == 0:
        return (
            "kinetic_hook",
            False,
            "Auto-Generated: DecodingYT Cold-Open Kinetic Hook (No upload needed)",
        )

    # Pick 3 or 4 high-impact visual scenes to ask the user for a clip/image
    media_slots = {2, 6, 10, 14}
    if idx in media_slots:
        return (
            "cinema_media",
            True,
            f"📌 এখানে একটি ভিডিও বা ছবি দাও: {visual_prompt}",
        )

    if any(k in low_all for k in ("message", "msg", "phone", "call", "diary", "letter", "raaz", "sach", "dhokha", "secret", "chat")) or speaker in ("male", "female"):
        return (
            "evidence_card",
            False,
            "Auto-Generated: DecodingYT Spotlight Evidence & Highlighter Card",
        )

    if idx in (4, 8, 12, 16) or any(k in low_all for k in ("dil", "dhadkan", "bharosa", "waqt", "badal", "toot", "tension")):
        return (
            "tension_graph",
            False,
            "Auto-Generated: Animated Relationship & Tension Curve",
        )

    return (
        "evidence_card",
        False,
        "Auto-Generated: Dark Minimalist Cinema Typography Card",
    )


def parse_user_script(custom_script: str, mood: str, aspect: str) -> Tuple[List[Dict[str, Any]], str]:
    base_seed = int(time.time()) % 100000
    character_dna = ""
    raw_lines: List[Tuple[str, str, str]] = []

    for line in str(custom_script or "").splitlines():
        line = line.strip()
        if not line:
            continue
        if line.lower().startswith("# dna:") or line.lower().startswith("dna:"):
            character_dna = line.split(":", 1)[1].strip()
            continue
        if line.startswith("#") or "|" not in line:
            continue
        parts = [p.strip() for p in line.split("|")]
        if len(parts) >= 3:
            sp = parts[0].lower()
            if sp not in ("narrator", "male", "female", "child"):
                sp = "narrator"
            visual_prompt = parts[1]
            spoken_hindi = parts[3] if len(parts) >= 4 else parts[2]
            raw_lines.append((sp, visual_prompt, spoken_hindi))

    scenes: List[Dict[str, Any]] = []
    total_cnt = len(raw_lines)

    for idx, (sp, visual_prompt, spoken_hindi) in enumerate(raw_lines):
        auto_caption = devanagari_to_hinglish(spoken_hindi)
        combined_txt = f"{visual_prompt} {auto_caption}"
        v_mode, needs_media, user_hint = auto_assign_decoding_mode(idx, total_cnt, sp, visual_prompt, auto_caption)
        ev_tag, ev_quote = extract_evidence_details(auto_caption, visual_prompt)
        flow_prompt = build_google_flow_prompt(visual_prompt, idx)

        scenes.append({
            "index": idx,
            "seed": base_seed + idx * 43,
            "speaker": sp,
            "emotion": detect_line_emotion(auto_caption, sp),
            "visual_mode": v_mode,  # 'kinetic_hook' | 'evidence_card' | 'tension_graph' | 'cinema_media'
            "needs_user_media": needs_media,
            "user_hint": user_hint,
            "evidence_tag": ev_tag,
            "evidence_quote": ev_quote,
            "visual_prompt": visual_prompt,
            "flow_prompt": flow_prompt,
            "hindi_dub": spoken_hindi,
            "auto_caption": auto_caption,
            "anim_type": MOTION_MODES[idx % len(MOTION_MODES)],
            "sfx_type": detect_sfx_type(combined_txt, mood),
            "media_ready": True,
            "media_type": "auto",
            "media_file": "",
            "thumb_file": "",
        })

    return scenes, character_dna


# ==============================================================================
# 4. DECODINGYT DARK MOTION GRAPHICS ENGINE (ZERO CARTOON, 24FPS NATIVE)
# ==============================================================================
def wrap_text_lines(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_width: int) -> List[str]:
    words = text.split()
    lines: List[str] = []
    cur = ""
    for w in words:
        test = f"{cur} {w}".strip()
        bbox = draw.textbbox((0, 0), test, font=font)
        if (bbox[2] - bbox[0]) <= max_width:
            cur = test
        else:
            if cur:
                lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def build_decoding_grid_backdrop(out_w: int, out_h: int, mood: str) -> Image.Image:
    """Creates DecodingYT signature matte dark background with subtle blueprint grid & ambient glow."""
    y_grid = np.linspace(0, 1, out_h, dtype=np.float32)[:, None, None]
    x_grid = np.linspace(0, 1, out_w, dtype=np.float32)[None, :, None]

    c_top = np.array([10, 12, 20], dtype=np.float32)
    c_bot = np.array([4, 5, 10], dtype=np.float32)
    grad = c_top * (1.0 - y_grid) + c_bot * y_grid

    if mood == "sad_heartbreak":
        glow_col = np.array([24, 58, 96], dtype=np.float32)
    elif mood == "secret_suspense":
        glow_col = np.array([92, 18, 28], dtype=np.float32)
    else:
        glow_col = np.array([82, 24, 38], dtype=np.float32)

    dist2 = (x_grid - 0.5) ** 2 + (y_grid - 0.42) ** 2
    glow = np.exp(-dist2 * 6.5) * glow_col
    arr = np.clip(grad + glow, 0, 255).astype(np.uint8)
    base = Image.fromarray(arr, mode="RGB")

    draw = ImageDraw.Draw(base, "RGBA")
    step = 44 if out_w > out_h else 36
    for gx in range(0, out_w, step):
        draw.line([(gx, 0), (gx, out_h)], fill=(148, 163, 184, 16), width=1)
    for gy in range(0, out_h, step):
        draw.line([(0, gy), (out_w, gy)], fill=(148, 163, 184, 16), width=1)

    return base


def render_decoding_motion_graphic_clip(
    dst_mp4: str,
    dur_sec: float,
    out_w: int,
    out_h: int,
    scene_idx: int,
    total_scenes: int,
    visual_mode: str,
    evidence_tag: str,
    evidence_quote: str,
    mood: str,
):
    """
    Renders 24fps DecodingYT-style Dark Minimalist Motion Graphics:
    - 'kinetic_hook': Big cold-open mystery typography + crimson pulse bar
    - 'evidence_card': Glassmorphic Spotlight Card with animated red highlighter sweep
    - 'tension_graph': Live animated relationship/suspense curve with glowing beacon
    """
    fps = 24
    total_frames = max(24, int(round(dur_sec * fps)))
    base_bg = build_decoding_grid_backdrop(out_w, out_h, mood)

    is_wide = out_w > out_h
    font_hero = load_font(34 if is_wide else 28, bold=True)
    font_card = load_font(24 if is_wide else 20, bold=True)
    font_tag = load_font(13 if is_wide else 12, bold=True)
    font_meta = load_font(12, bold=False)

    accent_rgb = (56, 189, 248) if mood == "sad_heartbreak" else (239, 68, 68)
    gold_rgb = (251, 191, 36)

    rng = np.random.default_rng(300 + scene_idx)
    dust_x = rng.uniform(0, out_w, 28)
    dust_y = rng.uniform(0, out_h, 28)
    dust_vx = rng.uniform(-6.0, 6.0, 28)
    dust_vy = rng.uniform(-12.0, -3.0, 28)

    cmd = [
        "ffmpeg", "-y",
        "-f", "rawvideo", "-vcodec", "rawvideo",
        "-s", f"{out_w}x{out_h}", "-pix_fmt", "rgb24", "-r", str(fps),
        "-i", "-",
        "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22", "-threads", "2",
        "-pix_fmt", "yuv420p", dst_mp4,
    ]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    try:
        for f_idx in range(total_frames):
            t = f_idx / float(fps)
            prog = f_idx / float(max(1, total_frames - 1))
            ease = 1.0 - (1.0 - min(1.0, prog * 2.6)) ** 3

            frame = base_bg.copy()
            draw = ImageDraw.Draw(frame, "RGBA")

            # Floating atmospheric dust particles
            for p_i in range(28):
                px = int((dust_x[p_i] + dust_vx[p_i] * t) % out_w)
                py = int((dust_y[p_i] + dust_vy[p_i] * t) % out_h)
                draw.ellipse([px - 1, py - 1, px + 1, py + 1], fill=(248, 250, 252, 55))

            # Subtle top timeline indicator bar
            bar_w = int((out_w - 80) * ((scene_idx + prog) / float(max(1, total_scenes))))
            draw.rectangle([40, 22, out_w - 40, 25], fill=(30, 41, 59, 160))
            draw.rectangle([40, 22, 40 + bar_w, 25], fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 230))

            if visual_mode == "kinetic_hook":
                # DecodingYT Cold-Open Big Kinetic Typography
                pill_w = 240
                px1 = (out_w - pill_w) // 2
                py1 = int(out_h * 0.24)
                draw.rounded_rectangle(
                    [px1, py1, px1 + pill_w, py1 + 28],
                    radius=14,
                    fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 45),
                    outline=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 210),
                    width=1,
                )
                draw.text((px1 + 24, py1 + 6), "CASE FILE • UNSOLVED STORY", fill=(248, 250, 252, 240), font=font_tag)

                lines = wrap_text_lines(draw, evidence_quote.upper(), font_hero, int(out_w * 0.78))[:3]
                start_y = int(out_h * 0.35 + (1.0 - ease) * 24)
                for li, l_txt in enumerate(lines):
                    bbox = draw.textbbox((0, 0), l_txt, font=font_hero)
                    lw = bbox[2] - bbox[0]
                    lx = (out_w - lw) // 2
                    ly = start_y + li * 46
                    if li == len(lines) - 1:
                        # Animated crimson underline bar
                        uw = int(lw * min(1.0, prog * 2.2))
                        draw.rectangle([lx, ly + 38, lx + uw, ly + 42], fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 240))
                    draw.text((lx, ly), l_txt, fill=(255, 255, 255, int(255 * ease)), font=font_hero)

            elif visual_mode == "tension_graph":
                # DecodingYT Animated Relationship / Tension Graph Card
                cw = int(out_w * (0.74 if is_wide else 0.88))
                ch = int(out_h * 0.46)
                cx1 = (out_w - cw) // 2
                cy1 = int(out_h * 0.22)
                cx2 = cx1 + cw
                cy2 = cy1 + ch

                draw.rounded_rectangle([cx1, cy1, cx2, cy2], radius=16, fill=(11, 15, 28, 235), outline=(51, 65, 85, 220), width=2)
                draw.text((cx1 + 22, cy1 + 16), "EMOTIONAL TENSION & TRUST INDEX", fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 255), font=font_tag)
                draw.text((cx1 + 22, cy1 + 36), evidence_quote[:56], fill=(226, 232, 240, 230), font=font_meta)

                # Plot animated curve
                gx1, gy1 = cx1 + 28, cy1 + 72
                gx2, gy2 = cx2 - 28, cy2 - 26
                gw, gh = gx2 - gx1, gy2 - gy1
                draw.line([(gx1, gy2), (gx2, gy2)], fill=(71, 85, 105, 180), width=1)
                draw.line([(gx1, gy1), (gx1, gy2)], fill=(71, 85, 105, 180), width=1)

                pts = []
                steps = 40
                draw_steps = max(2, int(steps * min(1.0, prog * 1.4)))
                for s_i in range(draw_steps):
                    u = s_i / float(steps - 1)
                    # Dramatic rise then sudden drop curve
                    val = 0.25 + 0.62 * math.sin(u * math.pi * 0.85) - (0.35 * max(0.0, u - 0.68) * 2.2)
                    val = max(0.08, min(0.94, val))
                    px = int(gx1 + u * gw)
                    py = int(gy2 - val * gh)
                    pts.append((px, py))

                if len(pts) >= 2:
                    draw.line(pts, fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 255), width=4)
                    lx, ly = pts[-1]
                    pulse_r = int(7 + 3 * math.sin(t * 10.0))
                    draw.ellipse([lx - pulse_r, ly - pulse_r, lx + pulse_r, ly + pulse_r], fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 90))
                    draw.ellipse([lx - 4, ly - 4, lx + 4, ly + 4], fill=(255, 255, 255, 255))

            else:
                # DecodingYT Spotlight Evidence Card + Red Highlighter Sweep
                scale_zoom = 0.96 + 0.05 * prog
                cw = int(out_w * (0.72 if is_wide else 0.88) * scale_zoom)
                ch = int(out_h * 0.42 * scale_zoom)
                cx1 = (out_w - cw) // 2
                cy1 = int(out_h * 0.24)
                cx2 = cx1 + cw
                cy2 = cy1 + ch

                # Card shadow & glass body
                draw.rounded_rectangle([cx1 + 6, cy1 + 8, cx2 + 6, cy2 + 8], radius=16, fill=(0, 0, 0, 150))
                draw.rounded_rectangle(
                    [cx1, cy1, cx2, cy2],
                    radius=16,
                    fill=(13, 18, 34, 242),
                    outline=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 190),
                    width=2,
                )

                # Header bar inside card
                draw.ellipse([cx1 + 20, cy1 + 19, cx1 + 28, cy1 + 27], fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 255))
                draw.text((cx1 + 36, cy1 + 16), evidence_tag, fill=(gold_rgb[0], gold_rgb[1], gold_rgb[2], 255), font=font_tag)
                draw.line([(cx1 + 18, cy1 + 42), (cx2 - 18, cy1 + 42)], fill=(51, 65, 85, 180), width=1)

                lines = wrap_text_lines(draw, f'"{evidence_quote}"', font_card, cw - 48)[:3]
                ty = cy1 + 60
                for li, l_txt in enumerate(lines):
                    bbox = draw.textbbox((0, 0), l_txt, font=font_card)
                    lw = bbox[2] - bbox[0]
                    if li == 0:
                        # Animated red/amber highlighter sweep behind key line
                        hw = int((lw + 12) * min(1.0, prog * 2.4))
                        draw.rounded_rectangle(
                            [cx1 + 20, ty - 2, cx1 + 20 + hw, ty + 30],
                            radius=4,
                            fill=(accent_rgb[0], accent_rgb[1], accent_rgb[2], 75),
                        )
                    draw.text((cx1 + 24, ty), l_txt, fill=(248, 250, 252, 255), font=font_card)
                    ty += 38

            # Smooth 0.20s edge fades
            if t < 0.20:
                alpha = (1.0 - t / 0.20)
                frame = Image.blend(frame, Image.new("RGB", (out_w, out_h), (0, 0, 0)), alpha)
            elif dur_sec - t < 0.20:
                alpha = (1.0 - (dur_sec - t) / 0.20)
                frame = Image.blend(frame, Image.new("RGB", (out_w, out_h), (0, 0, 0)), alpha)

            if proc.stdin:
                proc.stdin.write(frame.tobytes())
    finally:
        if proc.stdin:
            proc.stdin.close()
        proc.wait()


# ==============================================================================
# 5. CLEAN CINEMA SUBTITLE ENGINE (ZERO STACKING, NO FAKE TIMESTAMP PROMO)
# ==============================================================================
def build_word_timings(text: str, dur_sec: float) -> List[Tuple[str, float, float]]:
    words = str(text or "").split()
    if not words:
        return []
    weights: List[float] = []
    for w in words:
        base_w = max(2.0, float(len(re.sub(r"[^a-zA-Z0-9]", "", w))))
        if w.endswith((",", ";", ":")):
            base_w += 2.2
        elif w.endswith((".", "!", "?", "।")):
            base_w += 3.2
        weights.append(base_w)
    total_w = sum(weights) or 1.0
    span = max(0.3, dur_sec - 0.16)
    timings: List[Tuple[str, float, float]] = []
    acc = 0.0
    for w, wt in zip(words, weights):
        st = 0.05 + (acc / total_w) * span
        acc += wt
        en = 0.05 + (acc / total_w) * span
        timings.append((w, st, en))
    return timings


def fmt_ass_time(sec: float) -> str:
    s = max(0.0, sec)
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    rem = s % 60
    return f"{h}:{m:02d}:{rem:05.2f}"


def generate_ass_subtitle_file(
    ass_path: str,
    render_scenes: List[Dict[str, Any]],
    out_w: int,
    out_h: int,
    mood: str,
):
    font_sz = 32 if out_w > out_h else 28
    margin_v = 38 if out_w > out_h else 110

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {out_w}
PlayResY: {out_h}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: CapStyle,DejaVu Sans,{font_sz},&H00FFFFFF&,&H0094A3B8&,&H00060810&,&HC405070E&,-1,0,0,0,100,100,0,0,3,5,0,2,32,32,{margin_v},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    events: List[str] = []
    cur_t = 0.0

    for sc in render_scenes:
        dur = float(sc.get("duration_sec", 4.0))
        st_abs = cur_t
        en_abs = cur_t + dur
        sp = sc.get("speaker", "narrator")

        # DecodingYT Crimson / Cyan / Gold keyword highlight
        if sp == "female":
            accent_bgr = "&H009948EC&"  # Soft Rose
        elif sp == "male":
            accent_bgr = "&H00F8BD38&"  # Electric Cyan
        else:
            accent_bgr = "&H004444EF&" if mood != "sad_heartbreak" else "&H00F8BD38&"

        timings = build_word_timings(sc.get("auto_caption", ""), dur)
        group_size = 3
        total_w_cnt = len(timings)

        for g_start in range(0, total_w_cnt, group_size):
            grp = timings[g_start : g_start + group_size]
            next_g_idx = g_start + group_size
            if next_g_idx < total_w_cnt:
                grp_end_abs = st_abs + timings[next_g_idx][1] - 0.01
            else:
                grp_end_abs = en_abs - 0.05

            for local_i, (w_str, w_st, w_en) in enumerate(grp):
                seg_s = st_abs + w_st
                if local_i + 1 < len(grp):
                    seg_e = st_abs + grp[local_i + 1][1] - 0.005
                else:
                    seg_e = grp_end_abs

                seg_e = min(grp_end_abs, seg_e)
                if seg_e <= seg_s + 0.03:
                    continue

                styled_words: List[str] = []
                for j, (jw, _, _) in enumerate(grp):
                    clean_jw = re.sub(r"[^\x20-\x7E]", "", jw).replace("{", "").replace("}", "")
                    if j == local_i:
                        styled_words.append(f"{{\\c{accent_bgr}\\fscx105\\fscy105}}{clean_jw}{{\\c&H00FFFFFF&\\fscx100\\fscy100}}")
                    elif j < local_i:
                        styled_words.append(clean_jw)
                    else:
                        styled_words.append(f"{{\\c&H0094A3B8&}}{clean_jw}{{\\c&H00FFFFFF&}}")

                line_txt = " ".join(styled_words)
                events.append(
                    f"Dialogue: 1,{fmt_ass_time(seg_s)},{fmt_ass_time(seg_e)},CapStyle,,0,0,0,,{line_txt}"
                )

        cur_t = en_abs

    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(header + "\n".join(events) + "\n")


# ==============================================================================
# 6. CLEAN NATURAL DOCUMENTARY VOICE & DARK CINEMA SOUNDSCAPE (NO ROBOTIC ECHO)
# ==============================================================================
class NexoraDecodingAudioEngine:
    @staticmethod
    def probe_dur(path: str) -> float:
        if not HAS_FFPROBE or not os.path.exists(path):
            return 0.0
        try:
            res = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", path],
                capture_output=True, text=True, check=True,
            )
            return float(res.stdout.strip())
        except Exception:
            return 0.0

    @classmethod
    def get_clean_voice_profile(cls, sc: Dict[str, Any], voice_mode: str) -> Dict[str, Any]:
        """Natural human documentary cadence — no heavy pitch distortion or echo."""
        sp = sc.get("speaker", "narrator").lower()
        emo = sc.get("emotion", "documentary_deep")

        if voice_mode == "builtin_multi":
            if sp == "female":
                rate = "-4%" if emo in ("intimate_whisper", "emotional_ache") else "+0%"
                return {"voice": "hi-IN-SwaraNeural", "rate": rate, "warmth_factor": 0.992}
            if sp == "male":
                rate = "-5%" if emo in ("intimate_whisper", "emotional_ache") else "-1%"
                return {"voice": "hi-IN-MadhurNeural", "rate": rate, "warmth_factor": 0.968}

        rate = "-5%" if emo in ("intimate_whisper", "emotional_ache") else "-2%"
        return {"voice": "hi-IN-MadhurNeural", "rate": rate, "warmth_factor": 0.972}

    @staticmethod
    def sanitize_tts_text(raw_text: str) -> str:
        clean = str(raw_text or "").replace("—", ", ").replace("–", ", ").replace("…", "...")
        clean = re.sub(r"\s+", " ", clean).strip()
        return clean or "कहानी आगे बढ़ती है।"

    @classmethod
    def dub_scene_clean_studio(cls, sc: Dict[str, Any], idx: int, voice_mode: str, work_dir: str) -> Tuple[str, float]:
        if not HAS_EDGE_TTS:
            raise RuntimeError("edge-tts is not installed on the server.")

        prof = cls.get_clean_voice_profile(sc, voice_mode)
        text = cls.sanitize_tts_text(sc.get("hindi_dub") or "")
        sp = sc.get("speaker", "narrator")
        emo = sc.get("emotion", "documentary_deep")
        wf_val = float(prof.get("warmth_factor", 0.972))

        mp3_p = os.path.join(work_dir, f"v_{idx:03d}.mp3")
        mono_wav = os.path.join(work_dir, f"vm_{idx:03d}.wav")
        stereo_wav = os.path.join(work_dir, f"v_{idx:03d}.wav")

        last_err = None
        for attempt in range(4):
            try:
                use_rate = prof["rate"] if attempt < 2 else "+0%"
                async def _synth():
                    comm = edge_tts.Communicate(text, voice=prof["voice"], rate=use_rate, pitch="+0Hz")
                    await comm.save(mp3_p)

                loop = asyncio.new_event_loop()
                try:
                    loop.run_until_complete(_synth())
                finally:
                    loop.close()

                if os.path.exists(mp3_p) and os.path.getsize(mp3_p) > 250:
                    break
            except Exception as e:
                last_err = e
                time.sleep(0.5 * (attempt + 1))

        speech_dur = cls.probe_dur(mp3_p)
        if speech_dur <= 0.20:
            raise RuntimeError(f"Voice timeout on Scene {idx + 1} ({last_err}).")

        shifted_dur = speech_dur / wf_val
        pause_tail = 0.36 if emo in ("emotional_ache", "urgent_passion") else 0.26
        final_dur = round(shifted_dur + pause_tail, 2)

        # Clean studio mastering (Zero metallic echo, pure warm human clarity)
        inv_tempo = 1.0 / wf_val
        studio_af = (
            f"asetrate=24000*{wf_val:.4f},aresample=22050,atempo={inv_tempo:.4f},"
            "highpass=f=70,"
            "equalizer=f=110:t=q:w=1.2:g=3.6,"
            "equalizer=f=300:t=q:w=1.3:g=-2.0,"
            "equalizer=f=3000:t=q:w=1.4:g=2.0,"
            "acompressor=threshold=-17dB:ratio=2.6:attack=6:release=120,"
            f"apad=whole_dur={final_dur:.3f}"
        )
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", mp3_p,
                "-af", studio_af,
                "-t", f"{final_dur:.3f}",
                "-ar", "22050", "-ac", "1", mono_wav,
            ],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
        if os.path.exists(mp3_p):
            os.remove(mp3_p)

        with wave.open(mono_wav, "rb") as wf:
            samples = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16).astype(np.float32) / 32768.0

        l_gain, r_gain = (1.03, 0.92) if sp == "male" else ((0.92, 1.03) if sp == "female" else (1.0, 1.0))
        stereo = np.empty((len(samples), 2), dtype=np.int16)
        stereo[:, 0] = (np.clip(samples * l_gain, -0.98, 0.98) * 32767.0).astype(np.int16)
        stereo[:, 1] = (np.clip(samples * r_gain, -0.98, 0.98) * 32767.0).astype(np.int16)

        with wave.open(stereo_wav, "wb") as swf:
            swf.setnchannels(2)
            swf.setsampwidth(2)
            swf.setframerate(22050)
            swf.writeframes(stereo.tobytes())

        if os.path.exists(mono_wav):
            os.remove(mono_wav)
        return stereo_wav, final_dur

    @staticmethod
    def generate_3d_foley_sfx(sfx_type: str, n_samples: int, rate: int = 22050) -> np.ndarray:
        out = np.zeros((n_samples, 2), dtype=np.float32)
        sfx_len = min(n_samples, int(rate * 1.85))
        if sfx_len <= 10:
            return out
        t = np.linspace(0, sfx_len / float(rate), sfx_len, endpoint=False, dtype=np.float32)
        rng = np.random.default_rng(202)

        if sfx_type == "phone_chime":
            c1 = np.exp(-t * 8.5) * np.sin(2.0 * np.pi * 659.25 * t)
            c2 = np.exp(-np.maximum(0.0, t - 0.14) * 7.5) * np.sin(2.0 * np.pi * 987.77 * t) * (t >= 0.14)
            sig = (c1 + c2) * 0.25
            out[:sfx_len, 0] = sig * 0.85
            out[:sfx_len, 1] = sig * 1.15
        elif sfx_type == "soft_rain":
            rain_l = np.convolve(rng.normal(0.0, 0.18, sfx_len).astype(np.float32), np.ones(16) / 16.0, mode="same")
            rain_r = np.convolve(rng.normal(0.0, 0.18, sfx_len).astype(np.float32), np.ones(16) / 16.0, mode="same")
            env = np.sin(np.pi * (t / (sfx_len / float(rate))))
            out[:sfx_len, 0] = rain_l * env * 0.45
            out[:sfx_len, 1] = rain_r * env * 0.45
        elif sfx_type == "soft_heartbeat":
            b1 = np.exp(-t * 14.0) * np.sin(2.0 * np.pi * 55.0 * t)
            b2 = np.exp(-np.maximum(0.0, t - 0.28) * 14.0) * np.sin(2.0 * np.pi * 48.0 * t) * (t >= 0.28)
            sig = (b1 + b2) * 0.58
            out[:sfx_len, 0] = sig
            out[:sfx_len, 1] = sig
        elif sfx_type == "emotional_swell":
            f1 = np.sin(2.0 * np.pi * 220.00 * t)
            f2 = np.sin(2.0 * np.pi * 261.63 * t)
            env = np.sin(np.pi * (t / (sfx_len / float(rate)))) ** 1.6
            sig = (0.5 * f1 + 0.4 * f2) * env * 0.22
            out[:sfx_len, 0] = sig
            out[:sfx_len, 1] = sig
        elif sfx_type == "clock_tick":
            for tick_t in (0.15, 0.85, 1.55):
                mask = (t >= tick_t) & (t < tick_t + 0.04)
                lt = np.maximum(0.0, t - tick_t)
                sig = mask * np.exp(-lt * 95.0) * np.sin(2.0 * np.pi * 1150.0 * lt) * 0.30
                out[:sfx_len, 0] += sig * 0.8
                out[:sfx_len, 1] += sig * 1.2
        else:
            noise = np.convolve(rng.normal(0.0, 0.22, sfx_len).astype(np.float32), np.ones(16) / 16.0, mode="same")
            env = np.sin(np.pi * (t / (sfx_len / float(rate)))) ** 2.0
            sig = noise * env * 0.30
            out[:sfx_len, 0] = sig
            out[:sfx_len, 1] = sig

        return out

    @classmethod
    def build_stereo_soundscape(
        cls,
        render_scenes: List[Dict[str, Any]],
        mood: str,
        out_wav: str,
        custom_bgm_path: Optional[str] = None,
        work_dir: str = "",
    ):
        rate = 22050
        has_custom = bool(custom_bgm_path and os.path.exists(custom_bgm_path))
        target_wav = os.path.join(work_dir, "sfx_only.wav") if (has_custom and work_dir) else out_wav

        with wave.open(target_wav, "wb") as wf:
            wf.setnchannels(2)
            wf.setsampwidth(2)
            wf.setframerate(rate)
            cur_t = 0.0

            for sc in render_scenes:
                dur = float(sc.get("duration_sec", 4.0))
                n = max(1, int(round(dur * rate)))
                t = np.linspace(cur_t, cur_t + dur, n, endpoint=False, dtype=np.float32)

                if has_custom:
                    bgm_mono = np.zeros(n, dtype=np.float32)
                else:
                    # Subtle dark documentary ambient pulse (non-intrusive)
                    pulse = 0.85 + 0.15 * np.sin(2.0 * np.pi * 0.45 * t)
                    pad = (
                        0.45 * np.sin(2.0 * np.pi * 110.00 * t)
                        + 0.30 * np.sin(2.0 * np.pi * 130.81 * t)
                        + 0.25 * np.sin(2.0 * np.pi * 55.00 * t)
                    )
                    bgm_mono = pad * 0.10 * pulse

                sfx_stereo = cls.generate_3d_foley_sfx(sc.get("sfx_type", "whoosh"), n, rate=rate)
                mix_stereo = np.empty((n, 2), dtype=np.float32)
                mix_stereo[:, 0] = bgm_mono + sfx_stereo[:, 0]
                mix_stereo[:, 1] = bgm_mono + sfx_stereo[:, 1]

                wf.writeframes((np.clip(mix_stereo, -0.95, 0.95) * 32767.0).astype(np.int16).tobytes())
                cur_t += dur
                gc.collect()

        if has_custom:
            subprocess.run(
                [
                    "ffmpeg", "-y",
                    "-stream_loop", "-1", "-i", custom_bgm_path,
                    "-i", target_wav,
                    "-filter_complex", "[0:a]volume=0.28[bg];[1:a]volume=1.0[sx];[bg][sx]amix=inputs=2:duration=shortest[out]",
                    "-map", "[out]", "-ar", "22050", "-ac", "2", out_wav,
                ],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
            )


# ==============================================================================
# 7. DECODINGYT 16:9 RENDERER (MOTION GRAPHICS + USER MEDIA CLIPS)
# ==============================================================================
def update_job(job_id: str, **kwargs):
    with LOCK:
        if job_id in JOBS:
            JOBS[job_id].update(kwargs)


def render_user_video_clip(src_video: str, dst_mp4: str, target_dur: float, out_w: int, out_h: int):
    src_dur = NexoraDecodingAudioEngine.probe_dur(src_video)
    fade_out_st = max(0.1, target_dur - 0.22)

    if src_dur > 0.8 and 0.45 <= (target_dur / src_dur) <= 1.85:
        pts_mult = target_dur / src_dur
        vf = (
            f"setpts={pts_mult:.4f}*PTS,"
            f"scale={out_w}:{out_h}:force_original_aspect_ratio=increase,"
            f"crop={out_w}:{out_h},"
            "fps=24,"
            "eq=contrast=1.10:brightness=-0.02:saturation=1.15,"
            "vignette=PI/5,"
            f"fade=t=in:st=0:d=0.20,fade=t=out:st={fade_out_st:.3f}:d=0.20"
        )
        cmd = [
            "ffmpeg", "-y", "-i", src_video, "-t", f"{target_dur:.3f}",
            "-an", "-vf", vf,
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22", "-threads", "2",
            "-pix_fmt", "yuv420p", dst_mp4,
        ]
    else:
        vf = (
            f"scale={out_w}:{out_h}:force_original_aspect_ratio=increase,"
            f"crop={out_w}:{out_h},"
            "fps=24,"
            "eq=contrast=1.10:brightness=-0.02:saturation=1.15,"
            "vignette=PI/5,"
            f"fade=t=in:st=0:d=0.20,fade=t=out:st={fade_out_st:.3f}:d=0.20"
        )
        cmd = [
            "ffmpeg", "-y", "-stream_loop", "-1", "-i", src_video, "-t", f"{target_dur:.3f}",
            "-an", "-vf", vf,
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22", "-threads", "2",
            "-pix_fmt", "yuv420p", dst_mp4,
        ]

    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)


def render_user_image_clip(src_img: str, dst_mp4: str, dur_sec: float, out_w: int, out_h: int, motion: str):
    fps = 24
    total_f = max(24, int(round(dur_sec * fps)))
    fade_out_st = max(0.1, dur_sec - 0.22)
    up_w, up_h = out_w * 2, out_h * 2

    if motion == "Pan_Right_Drift":
        zp = f"zoompan=z='1.12':x='(iw-iw/zoom)*(on/{total_f})':y='(ih-ih/zoom)*0.35':d={total_f}:s={out_w}x{out_h}:fps={fps}"
    elif motion == "Pan_Left_Drift":
        zp = f"zoompan=z='1.12':x='(iw-iw/zoom)*(1-on/{total_f})':y='(ih-ih/zoom)*0.35':d={total_f}:s={out_w}x{out_h}:fps={fps}"
    elif motion == "Zoom_Out_Reveal":
        zp = f"zoompan=z='max(1.02,1.18-0.16*(on/{total_f}))':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.35':d={total_f}:s={out_w}x{out_h}:fps={fps}"
    else:
        zp = f"zoompan=z='min(1.18,1.02+0.16*(on/{total_f}))':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.35':d={total_f}:s={out_w}x{out_h}:fps={fps}"

    vf = (
        f"scale={up_w}:{up_h}:force_original_aspect_ratio=increase,"
        f"crop={up_w}:{up_h},"
        f"{zp},"
        "eq=contrast=1.10:brightness=-0.02:saturation=1.15,"
        "vignette=PI/5,"
        f"fade=t=in:st=0:d=0.20,fade=t=out:st={fade_out_st:.3f}:d=0.20"
    )
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-loop", "1", "-i", src_img,
            "-t", f"{dur_sec:.3f}",
            "-vf", vf,
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22", "-threads", "2",
            "-pix_fmt", "yuv420p", dst_mp4,
        ],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
    )


def run_final_render(job_id: str, session_id: str):
    work_dir = tempfile.mkdtemp(prefix=f"nxr_{job_id}_", dir=TMP_ROOT)
    try:
        purge_expired(1800)
        if not HAS_FFMPEG:
            raise RuntimeError("FFmpeg not available on server.")

        with LOCK:
            sess = SESSIONS.get(session_id)
        if not sess:
            raise RuntimeError("Session expired. Please reload scenes.")

        render_scenes = [dict(s) for s in sess["scenes"]]
        sess_dir = os.path.join(SESSIONS_DIR, session_id)

        mood = sess["genre"]
        topic = sess["topic"]
        aspect = sess["aspect_ratio"]
        voice_mode = sess["voice_mode"]
        uploaded_audio_id = sess.get("uploaded_audio_id", "")
        uploaded_bgm_id = sess.get("uploaded_bgm_id", "")

        out_w, out_h = (540, 960) if aspect == "9:16" else (960, 540)

        # 1. Dub Clean Natural Documentary Voices (Sequential from Scene 1 — zero cut-and-paste jump!)
        master_voice = os.path.join(work_dir, "master_voice.wav")
        voice_chunks: List[str] = []

        if voice_mode == "uploaded":
            if not is_safe_id(uploaded_audio_id):
                raise RuntimeError("Please upload your MP3/WAV voiceover first!")
            uploaded_audio_path = None
            for fn in os.listdir(UPLOAD_DIR):
                if fn.startswith(uploaded_audio_id):
                    uploaded_audio_path = os.path.join(UPLOAD_DIR, fn)
                    break
            if not uploaded_audio_path:
                raise FileNotFoundError("Uploaded audio file not found.")

            update_job(job_id, progress=16, current_scene="Syncing External Voiceover...")
            subprocess.run(
                ["ffmpeg", "-y", "-i", uploaded_audio_path, "-ar", "22050", "-ac", "2", master_voice],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
            )
            total_el_dur = NexoraDecodingAudioEngine.probe_dur(master_voice)
            per_sc = max(1.5, total_el_dur / float(len(render_scenes)))
            for idx, sc in enumerate(render_scenes):
                sc["duration_sec"] = per_sc
        else:
            for idx, sc in enumerate(render_scenes):
                update_job(
                    job_id,
                    status="running",
                    progress=8 + int((idx / float(len(render_scenes))) * 24),
                    current_scene=f"Generating Clean Studio Voice ({idx + 1}/{len(render_scenes)})...",
                )
                dub_wav, actual_dur = NexoraDecodingAudioEngine.dub_scene_clean_studio(sc, idx, voice_mode, work_dir)
                sc["duration_sec"] = actual_dur
                voice_chunks.append(dub_wav)

            a_list = os.path.join(work_dir, "a_list.txt")
            with open(a_list, "w", encoding="utf-8") as af:
                for ac in voice_chunks:
                    af.write(f"file '{ac}'\n")
            subprocess.run(
                ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", a_list, "-c", "copy", master_voice],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
            )

        # 2. Render DecodingYT Motion Graphics & User Cinema Clips
        total_sc = len(render_scenes)
        video_chunks: List[str] = []

        for idx, sc in enumerate(render_scenes):
            v_mode = sc.get("visual_mode", "evidence_card")
            update_job(
                job_id,
                status="running",
                progress=34 + int((idx / float(total_sc)) * 54),
                current_scene=f"Rendering Scene {idx + 1}/{total_sc} [{v_mode.upper()}]...",
            )

            actual_dur = float(sc.get("duration_sec", 4.0))
            v_chunk = os.path.join(work_dir, f"vc_{idx:03d}.mp4")
            mtype = sc.get("media_type", "auto")

            if mtype == "video" and sc.get("media_file"):
                med_path = os.path.join(sess_dir, sc["media_file"])
                render_user_video_clip(med_path, v_chunk, actual_dur, out_w, out_h)
            elif mtype == "image" and sc.get("media_file"):
                med_path = os.path.join(sess_dir, sc["media_file"])
                render_user_image_clip(med_path, v_chunk, actual_dur, out_w, out_h, sc.get("anim_type", "Zoom_In_Push"))
            else:
                render_decoding_motion_graphic_clip(
                    dst_mp4=v_chunk,
                    dur_sec=actual_dur,
                    out_w=out_w,
                    out_h=out_h,
                    scene_idx=idx,
                    total_scenes=total_sc,
                    visual_mode=v_mode if v_mode != "cinema_media" else "evidence_card",
                    evidence_tag=sc.get("evidence_tag", "STORY TIMELINE"),
                    evidence_quote=sc.get("evidence_quote", sc.get("auto_caption", "")),
                    mood=mood,
                )

            video_chunks.append(v_chunk)
            gc.collect()

        # 3. Burn Clean Subtitles & Master Audio
        update_job(job_id, progress=90, current_scene="Mastering Clean Subtitles & Documentary Audio...")

        ass_file = os.path.join(work_dir, "captions.ass")
        generate_ass_subtitle_file(ass_file, render_scenes, out_w, out_h, mood)

        v_list = os.path.join(work_dir, "v_list.txt")
        with open(v_list, "w", encoding="utf-8") as vf:
            for vc in video_chunks:
                vf.write(f"file '{vc}'\n")

        joined_v = os.path.join(work_dir, "joined_v.mp4")
        subprocess.run(
            ["ffmpeg", "-y", "-f", "concat", "-safe", "0", "-i", v_list, "-c", "copy", joined_v],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )

        for vc in video_chunks:
            if os.path.exists(vc):
                os.remove(vc)

        custom_bgm_path = None
        if is_safe_id(uploaded_bgm_id):
            for fn in os.listdir(UPLOAD_DIR):
                if fn.startswith(uploaded_bgm_id):
                    custom_bgm_path = os.path.join(UPLOAD_DIR, fn)
                    break

        sfx_bgm_wav = os.path.join(work_dir, "sfx_bgm.wav")
        NexoraDecodingAudioEngine.build_stereo_soundscape(
            render_scenes, mood, sfx_bgm_wav, custom_bgm_path=custom_bgm_path, work_dir=work_dir
        )

        slug = re.sub(r"[^a-zA-Z0-9]+", "_", topic)[:32].strip("_") or "NEXORA_DECODING"
        out_name = f"{slug}_{job_id}.mp4"
        out_path = os.path.join(OUTPUT_DIR, out_name)

        esc_ass = ass_file.replace("\\", "/").replace(":", "\\:")
        filter_complex = (
            f"[0:v]ass='{esc_ass}'[vout];"
            "[1:a]asplit=2[v_main][v_sc];"
            "[2:a][v_sc]sidechaincompress=threshold=0.03:ratio=4.5:attack=12:release=250[bg_ducked];"
            "[v_main]volume=1.42[v_loud];"
            "[bg_ducked]volume=0.60[bg_loud];"
            "[v_loud][bg_loud]amix=inputs=2:duration=first[aout]"
        )

        res = subprocess.run(
            [
                "ffmpeg", "-y",
                "-i", joined_v,
                "-i", master_voice,
                "-i", sfx_bgm_wav,
                "-filter_complex", filter_complex,
                "-map", "[vout]", "-map", "[aout]",
                "-c:v", "libx264", "-preset", "ultrafast", "-crf", "22", "-threads", "2",
                "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k",
                "-movflags", "+faststart", "-shortest", out_path,
            ],
            capture_output=True, text=True,
        )
        if res.returncode != 0:
            raise RuntimeError(f"FFmpeg final master error: {res.stderr[-250:]}")

        actual_total_dur = NexoraDecodingAudioEngine.probe_dur(out_path) or 60.0
        size_mb = round(os.path.getsize(out_path) / (1024.0 * 1024.0), 2)
        dur_min = round(actual_total_dur / 60.0, 2)
        update_job(
            job_id,
            status="done",
            progress=100,
            current_scene=f"Completed ({dur_min} min • {size_mb} MB) & Auto-Downloading!",
            file_name=out_name,
            size_mb=size_mb,
            duration_min=dur_min,
        )

    except Exception as exc:
        update_job(job_id, status="error", error=str(exc), current_scene="Failed")
    finally:
        with LOCK:
            ACTIVE_JOBS.discard(job_id)
        shutil.rmtree(work_dir, ignore_errors=True)
        gc.collect()


# ==============================================================================
# 8. REST API ENDPOINTS (NEXORA DECODING STUDIO CONTROLLER)
# ==============================================================================
def save_uploaded_media(file_storage, sess_dir: str, idx: int) -> Tuple[str, str, str]:
    ext = os.path.splitext(file_storage.filename or "")[1].lower()
    uid = uuid.uuid4().hex[:6]
    if ext in VIDEO_EXTS:
        vname = f"vid_{idx:03d}_{uid}{ext}"
        vpath = os.path.join(sess_dir, vname)
        file_storage.save(vpath)
        tname = f"thumb_{idx:03d}_{uid}.jpg"
        tpath = os.path.join(sess_dir, tname)
        subprocess.run(
            ["ffmpeg", "-y", "-i", vpath, "-vframes", "1", "-vf", "scale=480:-1", tpath],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        if not os.path.exists(tpath):
            Image.new("RGB", (480, 270), (15, 23, 42)).save(tpath)
        return "video", vname, tname

    iname = f"img_{idx:03d}_{uid}.jpg"
    ipath = os.path.join(sess_dir, iname)
    with Image.open(file_storage.stream) as raw_im:
        im = raw_im.convert("RGB")
        im.thumbnail((1280, 1280), Image.Resampling.BILINEAR)
        im.save(ipath, format="JPEG", quality=90)
    return "image", iname, iname


@app.route("/")
def index():
    return send_file(os.path.join(BASE_DIR, "index.html"))


@app.route("/api/health")
def api_health():
    return jsonify({"ok": True, "ffmpeg": HAS_FFMPEG, "voice_ready": HAS_EDGE_TTS, "decoding_v27": True})


@app.route("/api/audio/upload", methods=["POST"])
def api_audio_upload():
    f = request.files.get("audio")
    if not f or not f.filename:
        return jsonify({"error": "Select an audio file first."}), 400
    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in (".wav", ".mp3", ".m4a", ".ogg"):
        return jsonify({"error": "Supported formats: MP3, WAV, M4A, OGG."}), 400
    aud_id = f"el_{uuid.uuid4().hex[:12]}"
    f.save(os.path.join(UPLOAD_DIR, f"{aud_id}{ext}"))
    return jsonify({"ok": True, "audio_id": aud_id, "file_name": f.filename})


@app.route("/api/bgm/upload", methods=["POST"])
def api_bgm_upload():
    f = request.files.get("bgm")
    if not f or not f.filename:
        return jsonify({"error": "Select a BGM audio file first."}), 400
    ext = os.path.splitext(f.filename)[1].lower()
    if ext not in (".wav", ".mp3", ".m4a", ".ogg"):
        return jsonify({"error": "Supported formats: MP3, WAV, M4A, OGG."}), 400
    bgm_id = f"bgm_{uuid.uuid4().hex[:12]}"
    f.save(os.path.join(UPLOAD_DIR, f"{bgm_id}{ext}"))
    return jsonify({"ok": True, "bgm_id": bgm_id, "file_name": f.filename})


@app.route("/api/prepare", methods=["POST"])
def api_prepare():
    data = request.get_json(silent=True) or {}
    mood = str(data.get("genre", "secret_suspense")).lower()
    aspect = str(data.get("aspect_ratio", "16:9"))
    voice_mode = str(data.get("voice_mode", "single_storyteller"))
    raw_script = str(data.get("custom_script", ""))

    scenes, character_dna = parse_user_script(raw_script, mood, aspect)
    if not scenes:
        return jsonify({"error": "Paste a valid 3-column script first (Speaker | Visual Scene | Spoken Hindi)."}), 400

    auto_title = auto_derive_story_title(raw_script, str(data.get("topic", "")))
    session_id = f"ses_{uuid.uuid4().hex[:10]}"
    os.makedirs(os.path.join(SESSIONS_DIR, session_id), exist_ok=True)

    with LOCK:
        SESSIONS[session_id] = {
            "session_id": session_id,
            "topic": auto_title,
            "character_dna": character_dna,
            "genre": mood,
            "aspect_ratio": aspect,
            "voice_mode": voice_mode,
            "uploaded_audio_id": str(data.get("uploaded_audio_id", "")),
            "uploaded_bgm_id": str(data.get("uploaded_bgm_id", "")),
            "scenes": scenes,
        }

    return jsonify({"ok": True, "session_id": session_id, "auto_title": auto_title})


@app.route("/api/session/<session_id>")
def api_session(session_id: str):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session ID."}), 400
    with LOCK:
        sess = SESSIONS.get(session_id)
    if not sess:
        return jsonify({"error": "Session expired."}), 404
    return jsonify(sess)


@app.route("/api/session/<session_id>/thumb/<int:idx>")
def api_session_thumb(session_id: str, idx: int):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    with LOCK:
        sess = SESSIONS.get(session_id)
    if not sess or idx < 0 or idx >= len(sess["scenes"]):
        return jsonify({"error": "Not found."}), 404
    sc = sess["scenes"][idx]
    fpath = os.path.join(SESSIONS_DIR, session_id, sc.get("thumb_file", ""))
    if sc.get("thumb_file") and os.path.exists(fpath):
        return send_file(fpath)
    return jsonify({"error": "No uploaded preview"}), 404


@app.route("/api/session/<session_id>/mode", methods=["POST"])
def api_change_visual_mode(session_id: str):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    data = request.get_json(silent=True) or {}
    idx = int(data.get("idx", -1))
    mode = str(data.get("mode", ""))
    with LOCK:
        sess = SESSIONS.get(session_id)
        if not sess or not (0 <= idx < len(sess["scenes"])) or mode not in ("kinetic_hook", "evidence_card", "tension_graph", "cinema_media"):
            return jsonify({"error": "Invalid visual mode."}), 400
        sess["scenes"][idx]["visual_mode"] = mode
    return jsonify({"ok": True})


@app.route("/api/session/<session_id>/anim", methods=["POST"])
def api_change_anim(session_id: str):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    data = request.get_json(silent=True) or {}
    idx = int(data.get("idx", -1))
    anim = str(data.get("anim", ""))
    with LOCK:
        sess = SESSIONS.get(session_id)
        if not sess or not (0 <= idx < len(sess["scenes"])) or anim not in MOTION_MODES:
            return jsonify({"error": "Invalid motion."}), 400
        sess["scenes"][idx]["anim_type"] = anim
    return jsonify({"ok": True})


@app.route("/api/session/<session_id>/replace/<int:idx>", methods=["POST"])
def api_replace_media(session_id: str, idx: int):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    with LOCK:
        sess = SESSIONS.get(session_id)
    if not sess or idx < 0 or idx >= len(sess["scenes"]):
        return jsonify({"error": "Scene not found."}), 404

    f = request.files.get("media")
    if not f or not f.filename:
        return jsonify({"error": "Select a video (.mp4) or image file first."}), 400

    sess_dir = os.path.join(SESSIONS_DIR, session_id)
    os.makedirs(sess_dir, exist_ok=True)
    mtype, mfile, tfile = save_uploaded_media(f, sess_dir, idx)

    with LOCK:
        sess["scenes"][idx]["media_ready"] = True
        sess["scenes"][idx]["media_type"] = mtype
        sess["scenes"][idx]["visual_mode"] = "cinema_media"
        sess["scenes"][idx]["media_file"] = mfile
        sess["scenes"][idx]["thumb_file"] = tfile
    return jsonify({"ok": True})


@app.route("/api/session/<session_id>/batch_upload", methods=["POST"])
def api_batch_upload(session_id: str):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    with LOCK:
        sess = SESSIONS.get(session_id)
    if not sess:
        return jsonify({"error": "Session expired."}), 404

    files = request.files.getlist("media")
    if not files:
        return jsonify({"error": "No files selected."}), 400

    sess_dir = os.path.join(SESSIONS_DIR, session_id)
    os.makedirs(sess_dir, exist_ok=True)
    total_scenes = len(sess["scenes"])

    explicit_map: Dict[int, Any] = {}
    unmapped_files: List[Any] = []
    for f in files:
        if not f or not f.filename:
            continue
        stem = os.path.splitext(f.filename)[0]
        m = re.match(r"^(?:scene[_-]?)?(\d{1,3})$", stem.strip(), re.IGNORECASE)
        if m:
            num = int(m.group(1))
            if 1 <= num <= total_scenes and num - 1 not in explicit_map:
                explicit_map[num - 1] = f
                continue
        unmapped_files.append(f)

    unmapped_files.sort(key=lambda x: [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", x.filename or "")])

    # Prioritize filling the slots where the Auto-Director requested user media
    req_slots = [i for i, s in enumerate(sess["scenes"]) if s.get("needs_user_media")]
    other_slots = [i for i in range(total_scenes) if i not in req_slots]
    ordered_slots = req_slots + other_slots

    u_ptr = 0
    for idx in ordered_slots:
        target_f = explicit_map.get(idx)
        if target_f is None and u_ptr < len(unmapped_files):
            target_f = unmapped_files[u_ptr]
            u_ptr += 1
        if target_f is not None:
            mtype, mfile, tfile = save_uploaded_media(target_f, sess_dir, idx)
            with LOCK:
                sess["scenes"][idx]["media_ready"] = True
                sess["scenes"][idx]["media_type"] = mtype
                sess["scenes"][idx]["visual_mode"] = "cinema_media"
                sess["scenes"][idx]["media_file"] = mfile
                sess["scenes"][idx]["thumb_file"] = tfile

    return jsonify({"ok": True})


@app.route("/api/session/<session_id>/swap", methods=["POST"])
def api_swap_scenes(session_id: str):
    if not is_safe_id(session_id):
        return jsonify({"error": "Invalid session."}), 400
    data = request.get_json(silent=True) or {}
    a = int(data.get("a", -1))
    b = int(data.get("b", -1))
    with LOCK:
        sess = SESSIONS.get(session_id)
        if not sess or not (0 <= a < len(sess["scenes"]) and 0 <= b < len(sess["scenes"])):
            return jsonify({"error": "Invalid scene indices."}), 400
        sa, sb = sess["scenes"][a], sess["scenes"][b]
        for k in ("visual_mode", "media_ready", "media_type", "media_file", "thumb_file"):
            sa[k], sb[k] = sb[k], sa[k]
    return jsonify({"ok": True})


@app.route("/api/render", methods=["POST"])
def api_render():
    data = request.get_json(silent=True) or {}
    session_id = str(data.get("session_id", "")).strip()
    if not is_safe_id(session_id):
        return jsonify({"error": "Prepare scenes first."}), 400

    with LOCK:
        sess = SESSIONS.get(session_id)
        if not sess:
            return jsonify({"error": "Session expired."}), 404
        if data.get("topic"):
            sess["topic"] = str(data["topic"]).strip()
        if data.get("voice_mode"):
            sess["voice_mode"] = str(data["voice_mode"])
        if data.get("uploaded_audio_id"):
            sess["uploaded_audio_id"] = str(data["uploaded_audio_id"])
        if data.get("uploaded_bgm_id"):
            sess["uploaded_bgm_id"] = str(data["uploaded_bgm_id"])

        if len(ACTIVE_JOBS) >= 1:
            return jsonify({"error": "Server is currently rendering another video. Please wait."}), 429

        job_id = f"nx_{uuid.uuid4().hex[:10]}"
        ACTIVE_JOBS.add(job_id)
        JOBS[job_id] = {
            "job_id": job_id,
            "status": "queued",
            "progress": 3,
            "current_scene": "Starting DecodingYT 16:9 Cinema Render...",
            "error": None,
        }

    threading.Thread(target=run_final_render, args=(job_id, session_id), daemon=True).start()
    return jsonify({"ok": True, "job_id": job_id})


@app.route("/api/status/<job_id>")
def api_status(job_id: str):
    if not is_safe_id(job_id):
        return jsonify({"error": "Invalid job ID."}), 400
    with LOCK:
        job = JOBS.get(job_id)
    if not job:
        return jsonify({"error": "Job expired."}), 404
    return jsonify(job)


@app.route("/api/video/<job_id>")
def api_video(job_id: str):
    if not is_safe_id(job_id):
        return jsonify({"error": "Invalid job ID."}), 400
    with LOCK:
        job = JOBS.get(job_id)
    if not job or not job.get("file_name"):
        return jsonify({"error": "Video not ready."}), 404
    fname = os.path.basename(job["file_name"])
    target = os.path.join(OUTPUT_DIR, fname)
    if not os.path.exists(target):
        return jsonify({"error": "File purged from storage."}), 404
    return send_file(target, as_attachment=(request.args.get("dl") == "1"), download_name=fname, mimetype="video/mp4")


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)), debug=False)
