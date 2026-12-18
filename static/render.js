window.NexoraRender = (() => {
  const chromaCache = new Map();

  function clearChromaCache() {
    chromaCache.clear();
  }

  function easeOutCubic(x) {
    return 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
  }

  function getContrastTextColor(hex) {
    const c = (hex || "#ff4d79").replace("#", "");
    if (c.length !== 6) return "#ffffff";
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66 ? "#0b0d14" : "#ffffff";
  }

  function ensureReadableAccent(hex) {
    const c = (hex || "#ffe066").replace("#", "");
    if (c.length !== 6) return "#ffe066";
    const r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.34) {
      const lift = (v) => Math.min(255, Math.round(v + (255 - v) * 0.58));
      return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
    }
    return hex;
  }

  function getRimColor(style, mood) {
    if (mood === "angry") return "rgba(255, 50, 75, 0.90)";
    if (mood === "sad") return "rgba(80, 165, 255, 0.85)";
    if (mood === "love" || mood === "shy") return "rgba(255, 110, 175, 0.85)";
    if (mood === "surprised") return "rgba(255, 224, 90, 0.88)";
    const map = {
      romantic: "rgba(255, 148, 120, 0.78)",
      sad: "rgba(105, 180, 255, 0.75)",
      thriller: "rgba(0, 235, 255, 0.80)",
      comedy: "rgba(255, 224, 102, 0.75)",
      flashback: "rgba(224, 178, 115, 0.72)",
    };
    return map[style] || "rgba(255, 148, 120, 0.72)";
  }

  // SMART FLOOD-FILL CHROMA-KEY + DESPILL (White-BG OR Green-Screen OR Transparent PNG)
  function processCutout(img, key, mode = "white", threshold = 234, feather = 24) {
    if (mode === "none") return img;
    const cacheKey = `${mode}_${key}_${threshold}_${feather}`;
    if (chromaCache.has(cacheKey)) return chromaCache.get(cacheKey);

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);

    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const total = w * h;
    const low = Math.max(0, threshold - feather);

    const bgMask = new Uint8Array(total);
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let qHead = 0, qTail = 0;

    const isOuterBg = (p) => {
      const i = p * 4;
      if (d[i + 3] < 20) return true;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      if (mode === "green") {
        return g > 110 && g > r * 1.28 && g > b * 1.28;
      }
      const minC = Math.min(r, g, b);
      const sat = Math.max(r, g, b) - minC;
      return minC >= low && sat < 52;
    };

    const enqueue = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      visited[p] = 1;
      if (isOuterBg(p)) { bgMask[p] = 1; queue[qTail++] = p; }
    };

    for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { enqueue(0, y); enqueue(w - 1, y); }

    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % w, y = (p - x) / w;
      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    for (let p = 0; p < total; p++) {
      const i = p * 4;
      if (bgMask[p]) {
        if (mode === "green") {
          d[i + 3] = 0;
        } else {
          const minC = Math.min(d[i], d[i + 1], d[i + 2]);
          if (minC >= threshold) {
            d[i + 3] = 0;
          } else {
            const alpha = Math.max(0, Math.min(1, (threshold - minC) / Math.max(1, feather)));
            d[i + 3] = Math.round(d[i + 3] * alpha * 0.45);
            d[i] = Math.round(d[i] * 0.84);
            d[i + 1] = Math.round(d[i + 1] * 0.84);
            d[i + 2] = Math.round(d[i + 2] * 0.84);
          }
        }
      } else {
        // 1px anti-halo edge contraction & despill
        const x = p % w, y = (p - x) / w;
        const nearBg = (x > 0 && bgMask[p - 1]) || (x < w - 1 && bgMask[p + 1]) || (y > 0 && bgMask[p - w]) || (y < h - 1 && bgMask[p + w]);
        if (nearBg) {
          if (mode === "green") {
            d[i + 1] = Math.min(d[i + 1], Math.max(d[i], d[i + 2]));
            d[i + 3] = Math.round(d[i + 3] * 0.78);
          } else if (Math.min(d[i], d[i + 1], d[i + 2]) > low - 24) {
            d[i + 3] = Math.round(d[i + 3] * 0.58);
            d[i] = Math.round(d[i] * 0.82);
            d[i + 1] = Math.round(d[i + 1] * 0.82);
            d[i + 2] = Math.round(d[i + 2] * 0.82);
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    chromaCache.set(cacheKey, c);
    return c;
  }

  function drawProceduralBackground(ctx, w, h, style, t) {
    const palettes = {
      romantic: ["#2b1238", "#7d2a5c", "#f38c6e"],
      sad: ["#0b1324", "#1b2e4b", "#3f5d7d"],
      thriller: ["#060912", "#102838", "#1d1030"],
      comedy: ["#1f305e", "#4b7bec", "#f7b731"],
      flashback: ["#261d14", "#5c4631", "#a3835c"],
    };
    const pal = palettes[style] || palettes.thriller;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, pal[0]); grad.addColorStop(0.58, pal[1]); grad.addColorStop(1, pal[2]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = "rgba(8, 10, 18, 0.45)";
    const baseY = h * 0.76;
    for (let i = 0; i < 14; i++) {
      const bw = w / 12;
      const bh = ((i * 73) % 140) + h * 0.12;
      ctx.fillRect(i * (w / 13) - Math.sin(t * 0.12) * 10, baseY - bh * 0.5, bw * 0.9, h - baseY + bh * 0.5);
    }
    ctx.restore();
  }

  function drawMangaSpeedLines(ctx, w, h, t) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    const maxR = Math.hypot(w, h) * 0.65;
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + Math.sin(t * 24 + i) * 0.02;
      const inner = maxR * (0.48 + (i % 4) * 0.06);
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * maxR, Math.sin(ang) * maxR);
      ctx.stroke();
    }
    ctx.restore();
  }

  // AUTO MOOD VFX ICONS (Draws near character head for 1-image expressiveness)
  function drawMoodReactionVfx(ctx, x, headY, scale, mood, t, localT) {
    ctx.save();
    ctx.translate(x, headY);
    const pop = easeOutCubic(Math.min(1, localT / 0.22));
    ctx.scale(scale * pop, scale * pop);

    if (mood === "angry") {
      // Anime anger vein symbol (💢)
      const pulse = 1 + Math.sin(t * 14) * 0.12;
      ctx.save();
      ctx.translate(78, -28);
      ctx.scale(pulse, pulse);
      ctx.strokeStyle = "#ff2e55";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.shadowColor = "#ff2e55";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(-12, -12); ctx.quadraticCurveTo(-2, -2, -12, 8);
      ctx.moveTo(12, -12); ctx.quadraticCurveTo(2, -2, 12, 8);
      ctx.moveTo(-8, -16); ctx.quadraticCurveTo(0, -4, 8, -16);
      ctx.moveTo(-8, 12); ctx.quadraticCurveTo(0, 0, 8, 12);
      ctx.stroke();
      ctx.restore();
    } else if (mood === "surprised") {
      // Shock exclamation mark (!)
      const bounce = Math.sin(t * 18) * 4;
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#0b0d14";
      ctx.lineWidth = 5;
      ctx.font = "900 54px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.shadowColor = "#ffe066";
      ctx.shadowBlur = 14;
      ctx.strokeText("!", 82, -16 + bounce);
      ctx.fillText("!", 82, -16 + bounce);
    } else if (mood === "love" || mood === "shy") {
      // Floating anime hearts / sparkles
      ctx.fillStyle = "#ff5c93";
      ctx.shadowColor = "#ff5c93";
      ctx.shadowBlur = 12;
      for (let i = 0; i < 3; i++) {
        const hy = -10 - (((t * 36) + i * 26) % 78);
        const hx = 68 + Math.sin(t * 3 + i * 2) * 18 + (i === 1 ? -140 : 0);
        const alpha = 1 - Math.abs(hy + 10) / 78;
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.font = `900 ${24 + (i % 2) * 8}px system-ui, sans-serif`;
        ctx.fillText(mood === "shy" && i % 2 === 1 ? "✦" : "♥", hx, hy);
      }
    } else if (mood === "sad") {
      // Falling translucent tear / gloom drop beside face
      const dy = ((t * 42) % 64);
      ctx.globalAlpha = Math.max(0, 1 - dy / 64);
      ctx.fillStyle = "#7cc6ff";
      ctx.beginPath();
      ctx.moveTo(72, -18 + dy);
      ctx.quadraticCurveTo(82, -2 + dy, 72, 6 + dy);
      ctx.quadraticCurveTo(62, -2 + dy, 72, -18 + dy);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawWeatherAndParticles(ctx, w, h, weather, t) {
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const px = ((i * 197 + t * (12 + (i % 5) * 4)) % (w + 40)) - 20;
      const py = ((i * 131 + Math.sin(t + i) * 28) % h + h) % h;
      ctx.fillStyle = `rgba(255, 240, 210, ${0.11 + (i % 3) * 0.06})`;
      ctx.beginPath(); ctx.arc(px, py, 2 + (i % 4) * 2.2, 0, Math.PI * 2); ctx.fill();
    }
    if (weather === "rain") {
      ctx.strokeStyle = "rgba(185, 220, 255, 0.42)"; ctx.lineWidth = 1.6;
      for (let i = 0; i < 55; i++) {
        const rx = ((i * 89 + t * 240) % (w + 100)) - 50;
        const ry = ((i * 113 + t * 920) % (h + 100)) - 50;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 8, ry + 28); ctx.stroke();
      }
    } else if (weather === "petals") {
      ctx.fillStyle = "rgba(255, 175, 204, 0.80)";
      for (let i = 0; i < 24; i++) {
        const px = ((i * 149 + t * 55 + Math.sin(t * 2 + i) * 35) % (w + 40)) - 20;
        const py = ((i * 97 + t * 85) % (h + 40)) - 20;
        ctx.save(); ctx.translate(px, py); ctx.rotate(t * 1.5 + i);
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    } else if (weather === "snow") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.80)";
      for (let i = 0; i < 40; i++) {
        const px = ((i * 107 + Math.sin(t + i) * 24) % w + w) % w;
        const py = ((i * 79 + t * 65) % h + h) % h;
        ctx.beginPath(); ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
      }
    } else if (weather === "fireflies") {
      for (let i = 0; i < 22; i++) {
        const px = ((i * 173 + Math.sin(t * 0.8 + i) * 45) % w + w) % w;
        const py = ((i * 127 + Math.cos(t * 0.7 + i) * 40) % h + h) % h;
        ctx.fillStyle = `rgba(255, 238, 120, ${0.4 + 0.6 * Math.abs(Math.sin(t * 2.5 + i))})`;
        ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
      }
    } else if (weather === "fog") {
      const fog = ctx.createLinearGradient(0, h * 0.55, 0, h);
      fog.addColorStop(0, "rgba(180, 210, 235, 0)");
      fog.addColorStop(1, "rgba(180, 210, 235, 0.24)");
      ctx.fillStyle = fog; ctx.fillRect(0, h * 0.55, w, h * 0.45);
    }
    ctx.restore();
  }

  function drawColorGradeAndOverlays(ctx, w, h, style, project) {
    ctx.save();
    const ray = ctx.createRadialGradient(w * 0.15, 0, 10, w * 0.15, 0, h * 0.85);
    ray.addColorStop(0, "rgba(255, 240, 210, 0.14)");
    ray.addColorStop(1, "rgba(255, 240, 210, 0)");
    ctx.fillStyle = ray; ctx.fillRect(0, 0, w, h);

    if (style === "romantic") { ctx.fillStyle = "rgba(255, 110, 140, 0.08)"; ctx.fillRect(0, 0, w, h); }
    else if (style === "sad") { ctx.fillStyle = "rgba(50, 110, 210, 0.13)"; ctx.fillRect(0, 0, w, h); }
    else if (style === "flashback") { ctx.fillStyle = "rgba(180, 130, 60, 0.20)"; ctx.fillRect(0, 0, w, h); }
    else if (style === "thriller") { ctx.fillStyle = "rgba(10, 50, 75, 0.15)"; ctx.fillRect(0, 0, w, h); }

    if (project.visuals.grain) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.36, w / 2, h / 2, Math.max(w, h) * 0.74);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
    }

    if (project.visuals.letterbox) {
      const barH = Math.round(h * 0.055);
      ctx.fillStyle = "#040508";
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    if (project.brand.watermark) {
      ctx.font = `600 ${Math.round(w * 0.024)}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.textAlign = "right";
      ctx.fillText(project.brand.watermark, w - w * 0.035, h * 0.09);
    }
    ctx.restore();
  }

  function drawKaraokeCaptions(ctx, w, h, shot, localT, project) {
    const subStyle = project.visuals.subStyle || "karaoke";
    if (subStyle === "none") return;
    const text = (shot.text || "").trim();
    if (!text) return;

    const accent = ensureReadableAccent(project.brand.accent || "#ffe066");
    const primaryBg = project.brand.primary || "#ff4d79";
    const primaryTxt = getContrastTextColor(primaryBg);
    const sizeScale = (project.visuals.captionSize || 100) / 100;
    const posPct = (project.visuals.captionY || (w < h ? 78 : 84)) / 100;

    const words = shot.words && shot.words.length
      ? shot.words
      : text.split(/\s+/).map((word, idx, arr) => ({
          word,
          start: (idx / arr.length) * shot.duration,
          end: ((idx + 1) / arr.length) * shot.duration,
        }));

    const chunkSize = w < h ? 4 : 8;
    let activeIdx = words.findIndex((wd) => localT >= wd.start && localT <= wd.end);
    if (activeIdx === -1) activeIdx = Math.min(words.length - 1, Math.floor((localT / Math.max(0.1, shot.duration)) * words.length));
    const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
    const chunk = words.slice(chunkStart, chunkStart + chunkSize);

    ctx.save();
    let fontSize = Math.round((w < h ? w * 0.056 : h * 0.052) * sizeScale);
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;

    let spaceW = ctx.measureText(" ").width;
    let widths = chunk.map((c) => ctx.measureText(c.word).width);
    let totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, chunk.length - 1);
    while (totalW > w * 0.88 && fontSize > 18) {
      fontSize -= 2;
      ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
      spaceW = ctx.measureText(" ").width;
      widths = chunk.map((c) => ctx.measureText(c.word).width);
      totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, chunk.length - 1);
    }

    ctx.textBaseline = "middle";
    const baseY = h * posPct;

    if (shot.speakerName && shot.speakerName !== "Narrator") {
      ctx.font = `800 ${Math.round(fontSize * 0.50)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      const tagW = ctx.measureText(shot.speakerName.toUpperCase()).width + 24;
      ctx.fillStyle = primaryBg;
      ctx.beginPath(); ctx.roundRect(w / 2 - tagW / 2, baseY - fontSize * 1.18, tagW, fontSize * 0.68, 8); ctx.fill();
      ctx.fillStyle = primaryTxt;
      ctx.fillText(shot.speakerName.toUpperCase(), w / 2, baseY - fontSize * 0.84);
    }

    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
    if (subStyle === "neon" || subStyle === "cinematic") {
      ctx.fillStyle = subStyle === "neon" ? "rgba(14, 18, 34, 0.82)" : "rgba(0, 0, 0, 0.62)";
      ctx.beginPath(); ctx.roundRect(w / 2 - totalW / 2 - 20, baseY - fontSize * 0.68, totalW + 40, fontSize * 1.36, 14); ctx.fill();
    }

    let cursorX = w / 2 - totalW / 2;
    chunk.forEach((wd, i) => {
      const globalIdx = chunkStart + i;
      const isActive = globalIdx === activeIdx;
      const isPast = globalIdx < activeIdx;
      ctx.save();
      ctx.translate(cursorX + widths[i] / 2, baseY);
      if (isActive && subStyle === "karaoke") ctx.scale(1.10, 1.10);
      ctx.textAlign = "center";
      ctx.lineWidth = Math.max(5, fontSize * 0.16);
      ctx.strokeStyle = "#08090f";
      ctx.strokeText(wd.word, 0, 0);
      ctx.fillStyle = isActive ? accent : (isPast ? "#ffffff" : "rgba(255,255,255,0.82)");
      if (isActive && subStyle === "neon") { ctx.shadowColor = accent; ctx.shadowBlur = 16; }
      ctx.fillText(wd.word, 0, 0);
      ctx.restore();
      cursorX += widths[i] + spaceW;
    });
    ctx.restore();
  }

  function getCharacterImage(charId, mood, assets) {
    return assets.get(`char_${charId}_${mood}`) ||
           assets.get(`char_${charId}_happy`) ||
           assets.get(`char_${charId}_angry`) ||
           assets.get(`char_${charId}_sad`) ||
           assets.get(`char_${charId}_surprised`) ||
           null;
  }

  function drawCutoutActor(ctx, w, h, char, opts, project, assets) {
    const { mood, x, bottomY, scaleBoost, flipX, t, localT, amp, isSpeaker, dim, sceneStyle } = opts;
    const isTalking = isSpeaker && amp > 0.15;
    const isBlinking = ((t + (isSpeaker ? 0 : 1.4)) % 3.9) > 3.76;

    const moodImg = getCharacterImage(char.id, mood, assets);
    // Clean Full-Scene Mode: if no image uploaded for this character, draw nothing (no ugly placeholder!)
    if (!moodImg) return;

    const blinkImg = assets.get(`char_${char.id}_eyes_closed`);
    const mouthImg = assets.get(`char_${char.id}_mouth_open`);
    let activeImg = moodImg;
    let slotTag = mood;
    if (isBlinking && blinkImg) { activeImg = blinkImg; slotTag = "eyes_closed"; }
    else if (isTalking && mouthImg) { activeImg = mouthImg; slotTag = "mouth_open"; }

    const keyed = processCutout(
      activeImg,
      `${char.id}_${slotTag}_${activeImg.src.length}`,
      project.visuals.keyMode || "white",
      project.visuals.chromaThreshold ?? 234,
      project.visuals.chromaFeather ?? 24
    );

    // Smooth spring-eased entrance + breathing + subtle voice bounce
    const enterP = easeOutCubic(Math.min(1, localT / 0.35));
    const slideOffset = isSpeaker ? (1 - enterP) * (flipX ? 28 : -28) : 0;
    const breathScale = 1 + Math.sin(t * 2.2) * 0.009;
    const voicePop = isSpeaker ? amp * 0.022 : 0;
    let swayRot = Math.sin(t * 1.1) * 0.012;
    let moodShakeX = 0;
    let moodDropY = 0;
    let moodZoom = 1.0;

    // Auto Mood Motion for active speaker
    if (isSpeaker) {
      if (mood === "angry") {
        moodShakeX = Math.sin(t * 58) * (localT < 0.8 ? 4.5 : 1.6);
        moodZoom = 1.05;
      } else if (mood === "sad") {
        moodDropY = 16;
        swayRot = -0.025 + Math.sin(t * 0.9) * 0.008;
      } else if (mood === "surprised" && localT < 0.5) {
        moodZoom = 1.08 * (1 - (localT / 0.5) * 0.04);
        moodShakeX = Math.sin(t * 70) * (1 - localT / 0.5) * 5;
      } else if (mood === "shy") {
        swayRot = 0.028 + Math.sin(t * 1.6) * 0.014;
      }
    }

    const targetH = h * (w < h ? 0.72 : 0.88) * scaleBoost * moodZoom * (breathScale + voicePop);
    const sc = targetH / Math.max(1, keyed.height);
    const dw = keyed.width * sc;
    const dh = keyed.height * sc;
    const rimCol = getRimColor(sceneStyle, isSpeaker ? mood : "neutral");

    ctx.save();
    ctx.translate(x + slideOffset + moodShakeX, bottomY + moodDropY + Math.sin(t * 2.2) * 3);
    ctx.rotate(swayRot);
    if (flipX) ctx.scale(-1, 1);

    if (dim) {
      ctx.filter = "brightness(0.60) saturate(0.80)";
    } else {
      if (mood === "sad" && isSpeaker) ctx.filter = "saturate(0.72) brightness(0.90) hue-rotate(8deg)";
      else if (mood === "angry" && isSpeaker) ctx.filter = "contrast(1.10) saturate(1.15)";
      if (project.visuals.grain) {
        ctx.shadowColor = rimCol;
        ctx.shadowBlur = (mood === "angry" || mood === "surprised") && isSpeaker ? 28 : 20;
      }
    }
    ctx.drawImage(keyed, -dw / 2, -dh, dw, dh);
    ctx.restore();

    // Draw anime reaction icon beside head for active speaker
    if (isSpeaker && !dim && (mood === "angry" || mood === "surprised" || mood === "love" || mood === "shy" || mood === "sad")) {
      const headY = bottomY + moodDropY - dh * 0.82;
      const vfxScale = (h / 720) * (w < h ? 0.78 : 1.0);
      drawMoodReactionVfx(ctx, x + slideOffset, headY, vfxScale, mood, t, localT);
    }
  }

  function renderFrame(ctx, w, h, t, timeline, project, assets, voiceEnvelopes) {
    ctx.clearRect(0, 0, w, h);
    const shotIdx = timeline.shots.findIndex((s) => t >= s.start && t < s.end);
    const shot = shotIdx >= 0 ? timeline.shots[shotIdx] : timeline.shots[timeline.shots.length - 1];
    if (!shot) {
      drawProceduralBackground(ctx, w, h, project.style, t);
      return;
    }
    const localT = Math.max(0, t - shot.start);
    const progress = Math.min(1, localT / Math.max(0.1, shot.duration));
    const cam = shot.camera || "medium";

    if (shot.isEndCard) {
      drawProceduralBackground(ctx, w, h, project.style, t);
      drawWeatherAndParticles(ctx, w, h, "fireflies", t);
      ctx.save();
      ctx.fillStyle = "rgba(8,10,18,0.68)"; ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.fillStyle = ensureReadableAccent(project.brand.accent || "#ffe066");
      let fSize = Math.round(w * 0.056);
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      const txt = shot.text || "TO BE CONTINUED...";
      while (ctx.measureText(txt).width > w * 0.86 && fSize > 22) { fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`; }
      ctx.lineWidth = Math.max(5, fSize * 0.14); ctx.strokeStyle = "#06070c";
      ctx.strokeText(txt, w / 2, h * 0.48); ctx.fillText(txt, w / 2, h * 0.48);
      ctx.restore();
      drawColorGradeAndOverlays(ctx, w, h, project.style, project);
      return;
    }

    ctx.save();
    if (cam === "dutch") {
      ctx.translate(w / 2, h / 2); ctx.rotate(-0.06); ctx.scale(1.12, 1.12); ctx.translate(-w / 2, -h / 2);
    }
    if ((shot.sfx === "impact" || shot.sfx === "dramatic_hit" || shot.sfx === "thunder" || shot.transition === "impact" || shot.mood === "surprised") && localT < 0.42) {
      const mag = (1 - localT / 0.42) * (shot.mood === "surprised" && shot.transition !== "impact" ? 6 : 14);
      ctx.translate(Math.sin(t * 95) * mag, Math.cos(t * 82) * mag);
    }
    if (shot.transition === "whip" && localT < 0.22) {
      ctx.translate((1 - localT / 0.22) * w * 0.35, 0);
    }

    // 1. Background Layer (2.5D Ken Burns + Parallax + Close-Up Depth Blur)
    const activeChar = project.characters.find((c) => c.id === shot.characterId);
    const hasActiveCutout = activeChar ? !!getCharacterImage(activeChar.id, shot.mood, assets) : false;

    const bgImg = assets.get(`bg_${shot.sceneId}`);
    const bgZoom = (cam === "closeup" ? 1.14 : cam === "extreme" ? 1.24 : 1.05) + progress * 0.08 + (project.visuals.beatCut ? Math.sin(t * 6.28) * 0.008 : 0);
    const panX = (shot.cameraSide === "left" ? -16 : shot.cameraSide === "right" ? 16 : 0) * (0.4 + progress * 0.6);

    ctx.save();
    ctx.translate(w / 2 + panX * 0.5, h / 2);
    ctx.scale(bgZoom, bgZoom);
    // Only blur background on close-ups when a character cutout is actually present in front of it
    if (hasActiveCutout && (cam === "closeup" || cam === "extreme")) {
      ctx.filter = cam === "extreme" ? "blur(5px) brightness(0.84)" : "blur(2.5px) brightness(0.92)";
    }
    if (bgImg) {
      const sc = Math.max(w / bgImg.width, h / bgImg.height);
      ctx.drawImage(bgImg, (-bgImg.width * sc) / 2, (-bgImg.height * sc) / 2, bgImg.width * sc, bgImg.height * sc);
    } else {
      ctx.translate(-w / 2, -h / 2);
      drawProceduralBackground(ctx, w, h, shot.sceneStyle || project.style, t);
    }
    ctx.restore();

    // 2. Character Cutout Layer (2-Character Stage in 16:9 OR Active Speaker)
    const env = voiceEnvelopes.get(shot.id) || [];
    const vSpeed = Number(project.audio.videoSpeed || 1.0);
    const amp = env[Math.floor(localT * vSpeed * 30)] ?? (localT < shot.duration * 0.85 ? Math.abs(Math.sin(t * 14)) * 0.45 : 0);
    const letterboxOff = project.visuals.letterbox ? Math.round(h * 0.055) : 0;
    const camScale = cam === "wide" ? 0.86 : cam === "closeup" ? 1.22 : cam === "extreme" ? 1.45 : 1.0;
    const camDropY = cam === "closeup" ? h * 0.14 : cam === "extreme" ? h * 0.28 : 0;
    const bottomEdge = h - letterboxOff + 14 + camDropY;

    let listenerChar = null;
    if (project.visuals.twoCharStage && w > h && activeChar && hasActiveCutout && cam !== "extreme") {
      for (let i = shotIdx - 1; i >= 0; i--) {
        const prev = timeline.shots[i];
        if (prev.sceneId !== shot.sceneId) break;
        if (prev.characterId && prev.characterId !== activeChar.id && getCharacterImage(prev.characterId, "happy", assets)) {
          listenerChar = project.characters.find((c) => c.id === prev.characterId) || null;
          break;
        }
      }
    }

    if (listenerChar) {
      const lx = shot.cameraSide === "left" ? w * 0.72 : w * 0.28;
      drawCutoutActor(ctx, w, h, listenerChar, {
        mood: "happy", x: lx + panX, bottomY: bottomEdge, scaleBoost: camScale * 0.90,
        flipX: shot.cameraSide === "left", t, localT: 1, amp: 0, isSpeaker: false, dim: true, sceneStyle: shot.sceneStyle || project.style,
      }, project, assets);
    }

    if (activeChar && hasActiveCutout) {
      const ax = listenerChar
        ? (shot.cameraSide === "left" ? w * 0.30 : w * 0.70)
        : (w < h ? w * 0.50 : (shot.cameraSide === "left" ? w * 0.38 : shot.cameraSide === "right" ? w * 0.62 : w * 0.50));
      drawCutoutActor(ctx, w, h, activeChar, {
        mood: shot.mood || "happy", x: ax + panX * 1.1, bottomY: bottomEdge, scaleBoost: camScale,
        flipX: shot.cameraSide === "right" && !listenerChar && w < h, t, localT, amp, isSpeaker: true, dim: false, sceneStyle: shot.sceneStyle || project.style,
      }, project, assets);
    }

    // Manga speed lines on impact or angry outbursts
    if ((shot.transition === "impact" || shot.sfx === "impact" || shot.sfx === "dramatic_hit" || shot.mood === "angry") && localT < 0.75) {
      drawMangaSpeedLines(ctx, w, h, t);
    }

    drawWeatherAndParticles(ctx, w, h, shot.weather || "none", t);
    drawColorGradeAndOverlays(ctx, w, h, shot.sceneStyle || project.style, project);

    // Subtle full-screen mood flash for sad/angry/surprised
    if (shot.mood === "sad") {
      ctx.fillStyle = "rgba(20, 60, 140, 0.14)";
      ctx.fillRect(0, 0, w, h);
    } else if (shot.mood === "angry" && localT < 0.35) {
      ctx.fillStyle = `rgba(255, 30, 60, ${(1 - localT / 0.35) * 0.18})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (t < 3.0 && project.hookText) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, t < 2.5 ? 1 : (3.0 - t) * 2));
      let fSize = Math.round(w * (w < h ? 0.050 : 0.034));
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      while (ctx.measureText(project.hookText).width > w * 0.84 && fSize > 16) { fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`; }
      ctx.textAlign = "center";
      const boxW = Math.min(w * 0.92, ctx.measureText(project.hookText).width + 40);
      const boxY = h * 0.11;
      const hookBg = project.brand.primary || "#ff4d79";
      ctx.fillStyle = hookBg;
      ctx.beginPath(); ctx.roundRect(w / 2 - boxW / 2, boxY, boxW, fSize * 1.7, 12); ctx.fill();
      ctx.fillStyle = getContrastTextColor(hookBg); ctx.textBaseline = "middle";
      ctx.fillText(project.hookText, w / 2, boxY + fSize * 0.86);
      ctx.restore();
    }

    drawKaraokeCaptions(ctx, w, h, shot, localT, project);

    if (shot.transition === "fade" && localT < 0.35) {
      ctx.fillStyle = `rgba(0,0,0,${1 - localT / 0.35})`; ctx.fillRect(0, 0, w, h);
    } else if (shot.transition === "impact" && localT < 0.20) {
      ctx.fillStyle = `rgba(255,255,255,${(1 - localT / 0.20) * 0.85})`; ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  function renderThumbnail(canvas, opts, project, assets) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const isVert = h > w;

    drawProceduralBackground(ctx, w, h, project.style, 1.5);
    const char = project.characters.find((c) => c.id === opts.charId) || project.characters[0];
    const charImg = char ? getCharacterImage(char.id, opts.mood, assets) : null;

    const firstBg = project.scenes[0] ? assets.get(`bg_${project.scenes[0].id}`) : null;
    if (firstBg) {
      const sc = Math.max(w / firstBg.width, h / firstBg.height);
      ctx.save();
      ctx.filter = charImg ? "blur(5px) brightness(0.68) contrast(1.15)" : "brightness(0.86) contrast(1.12)";
      ctx.drawImage(firstBg, (w - firstBg.width * sc) / 2, (h - firstBg.height * sc) / 2, firstBg.width * sc, firstBg.height * sc);
      ctx.restore();
    }

    const isSplit = opts.layout === "split" && !isVert && !!charImg;

    if (charImg) {
      const glowX = isSplit ? w * 0.28 : w * 0.50;
      const radG = ctx.createRadialGradient(glowX, h * 0.42, 15, glowX, h * 0.42, Math.max(w, h) * 0.52);
      radG.addColorStop(0, project.brand.primary || "#ff4d79");
      radG.addColorStop(0.55, "rgba(124, 92, 255, 0.25)");
      radG.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = radG; ctx.fillRect(0, 0, w, h);

      const cx = isSplit ? w * 0.27 : w * 0.50;
      const keyed = processCutout(charImg, `thumb_${char.id}_${opts.mood}_${charImg.src.length}`, project.visuals.keyMode || "white", project.visuals.chromaThreshold ?? 234, project.visuals.chromaFeather ?? 24);
      const sc = (h * (isVert ? 0.85 : 1.18)) / Math.max(1, keyed.height);
      ctx.save();
      ctx.shadowColor = getRimColor(project.style, opts.mood); ctx.shadowBlur = 26;
      ctx.drawImage(keyed, cx - (keyed.width * sc) / 2, opts.layout === "poster" ? h * 0.22 : h * 0.04, keyed.width * sc, keyed.height * sc);
      ctx.restore();
    }

    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)"); vig.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);

    if (opts.layout !== "poster") {
      const scrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
      scrim.addColorStop(0, "rgba(6,8,14,0)"); scrim.addColorStop(0.55, "rgba(6,8,14,0.68)"); scrim.addColorStop(1, "rgba(6,8,14,0.94)");
      ctx.fillStyle = scrim; ctx.fillRect(0, h * 0.45, w, h * 0.55);
    }

    ctx.save();
    const tx = isSplit ? w * 0.70 : w * 0.50;
    const safeW = isSplit ? w * 0.52 : w * 0.88;
    const safeH = isSplit ? h * 0.68 : h * 0.34;

    const words = (opts.title || project.hookText || project.title || "ANIME STORY").trim().toUpperCase().split(/\s+/).slice(0, 8);
    const lines = [];
    let cur = "";
    words.forEach((wd) => {
      if ((cur + " " + wd).trim().length > (isSplit ? 11 : 14) && cur) { lines.push(cur); cur = wd; }
      else cur = (cur + " " + wd).trim();
    });
    if (cur) lines.push(cur);
    const finalLines = lines.slice(0, 3);

    let fSize = Math.round(w * (isSplit ? 0.082 : (isVert ? 0.095 : 0.088)));
    const measureBlock = (sz) => {
      ctx.font = `900 ${sz}px system-ui, -apple-system, sans-serif`;
      return { maxW: Math.max(...finalLines.map((l) => ctx.measureText(l).width)), totalH: finalLines.length * sz * 1.12, lineH: sz * 1.12 };
    };
    let m = measureBlock(fSize);
    while ((m.maxW > safeW || m.totalH > safeH) && fSize > 24) { fSize -= 2; m = measureBlock(fSize); }

    const blockTopY = opts.layout === "poster" ? h * 0.14 : (isSplit ? (h - m.totalH) / 2 + h * 0.04 : h - h * 0.06 - m.totalH);

    if (opts.sub && opts.sub.trim()) {
      const subTxt = opts.sub.trim().toUpperCase();
      const subF = Math.max(16, Math.round(fSize * 0.32));
      ctx.font = `800 ${subF}px system-ui, sans-serif`;
      const bw = Math.min(safeW, ctx.measureText(subTxt).width + 34);
      const bh = subF * 1.75;
      const by = Math.max(h * 0.04, blockTopY - bh - 16);
      const badgeBg = project.brand.primary || "#ff4d79";
      ctx.fillStyle = badgeBg; ctx.beginPath(); ctx.roundRect(tx - bw / 2, by, bw, bh, 10); ctx.fill();
      ctx.fillStyle = getContrastTextColor(badgeBg); ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(subTxt, tx, by + bh / 2);
    }

    ctx.font = `900 ${fSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(8, fSize * 0.18);
    ctx.strokeStyle = "#06070c"; ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = 18;
    const accentCol = ensureReadableAccent(project.brand.accent || "#ffe066");
    finalLines.forEach((ln, idx) => {
      const ly = blockTopY + idx * m.lineH;
      ctx.strokeText(ln, tx, ly);
      ctx.fillStyle = idx === 0 ? accentCol : "#ffffff";
      ctx.fillText(ln, tx, ly);
    });
    ctx.restore();
  }

  return { clearChromaCache, renderFrame, renderThumbnail };
})();
