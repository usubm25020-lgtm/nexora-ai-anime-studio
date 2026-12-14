window.NexoraRender = (() => {
  const chromaCache = new Map();

  function clearChromaCache() {
    chromaCache.clear();
  }

  function getContrastTextColor(hex) {
    const c = (hex || "#ff4d79").replace("#", "");
    if (c.length !== 6) return "#ffffff";
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    return lum > 0.66 ? "#0b0d14" : "#ffffff";
  }

  function ensureReadableAccent(hex) {
    const c = (hex || "#ffe066").replace("#", "");
    if (c.length !== 6) return "#ffe066";
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum < 0.34) {
      // Lift dark colors so captions stay readable over dark anime scenes
      const lift = (v) => Math.min(255, Math.round(v + (255 - v) * 0.58));
      return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
    }
    return hex;
  }

  // SMART FLOOD-FILL CHROMA-KEY: removes only outer connected white background
  // Protects white shirts, eyes, collars, and highlights inside the character
  function processSmartChromaKey(img, key, threshold = 235, feather = 22) {
    const cacheKey = `ff_${key}_${threshold}_${feather}`;
    if (chromaCache.has(cacheKey)) return chromaCache.get(cacheKey);

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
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

    const isOuterWhite = (p) => {
      const i = p * 4;
      if (d[i + 3] < 20) return true;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const minC = Math.min(r, g, b);
      const sat = Math.max(r, g, b) - minC;
      return minC >= low && sat < 50;
    };

    const enqueue = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      visited[p] = 1;
      if (isOuterWhite(p)) {
        bgMask[p] = 1;
        queue[qTail++] = p;
      }
    };

    // Seed from all 4 outer edges of the image
    for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
    for (let y = 1; y < h - 1; y++) { enqueue(0, y); enqueue(w - 1, y); }

    while (qHead < qTail) {
      const p = queue[qHead++];
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) enqueue(x - 1, y);
      if (x < w - 1) enqueue(x + 1, y);
      if (y > 0) enqueue(x, y - 1);
      if (y < h - 1) enqueue(x, y + 1);
    }

    // Apply alpha removal + feathering only on outer background & 1px border
    for (let p = 0; p < total; p++) {
      const i = p * 4;
      if (bgMask[p]) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const minC = Math.min(r, g, b);
        if (minC >= threshold) {
          d[i + 3] = 0;
        } else {
          const alpha = Math.max(0, Math.min(1, (threshold - minC) / Math.max(1, feather)));
          d[i + 3] = Math.round(d[i + 3] * alpha * 0.55);
          d[i] = Math.round(r * 0.88);
          d[i + 1] = Math.round(g * 0.88);
          d[i + 2] = Math.round(b * 0.88);
        }
      } else {
        // 1px anti-halo smoothing on pixels touching removed background
        const x = p % w;
        const y = (p - x) / w;
        const touchesBg =
          (x > 0 && bgMask[p - 1]) ||
          (x < w - 1 && bgMask[p + 1]) ||
          (y > 0 && bgMask[p - w]) ||
          (y < h - 1 && bgMask[p + w]);
        if (touchesBg) {
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (Math.min(r, g, b) > low - 20) {
            d[i + 3] = Math.round(d[i + 3] * 0.65);
            d[i] = Math.round(r * 0.86);
            d[i + 1] = Math.round(g * 0.86);
            d[i + 2] = Math.round(b * 0.86);
          }
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    chromaCache.set(cacheKey, c);
    return c;
  }

  function getRimColor(style) {
    const map = {
      romantic: "rgba(255, 148, 120, 0.75)",
      sad: "rgba(105, 180, 255, 0.72)",
      thriller: "rgba(0, 235, 255, 0.78)",
      comedy: "rgba(255, 224, 102, 0.72)",
      flashback: "rgba(224, 178, 115, 0.70)",
    };
    return map[style] || "rgba(255, 148, 120, 0.70)";
  }

  function drawProceduralBackground(ctx, w, h, style, t) {
    const palettes = {
      romantic: ["#2b1238", "#7d2a5c", "#f38c6e"],
      sad: ["#0b1324", "#1b2e4b", "#3f5d7d"],
      thriller: ["#070b14", "#102838", "#231036"],
      comedy: ["#1f305e", "#4b7bec", "#f7b731"],
      flashback: ["#261d14", "#5c4631", "#a3835c"],
    };
    const pal = palettes[style] || palettes.romantic;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, pal[0]);
    grad.addColorStop(0.58, pal[1]);
    grad.addColorStop(1, pal[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.fillStyle = "rgba(8, 10, 18, 0.45)";
    const baseY = h * 0.74;
    for (let i = 0; i < 14; i++) {
      const bw = w / 12;
      const bh = ((i * 73) % 140) + h * 0.12;
      const bx = i * (w / 13) - Math.sin(t * 0.15) * 10;
      ctx.fillRect(bx, baseY - bh * 0.5, bw * 0.9, h - baseY + bh * 0.5);
    }
    ctx.restore();
  }

  function drawVectorAnimeCharacter(ctx, char, x, y, scale, mood, t, mouthOpenAmt, isBlinking) {
    ctx.save();
    ctx.translate(x, y);
    const breath = Math.sin(t * 2.2) * 0.014;
    ctx.rotate(Math.sin(t * 1.1) * 0.022);
    ctx.scale(scale * (1 - breath * 0.4), scale * (1 + breath));

    const skin = char.skinColor || "#fde0cf";
    const hair = char.hairColor || "#1f2238";
    const outfit = char.outfitColor || "#ff4d79";
    const eyeCol = char.eyeColor || "#4f8cff";

    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.ellipse(0, -130, 96, 118, 0, 0, Math.PI * 2); ctx.fill();

    ctx.fillStyle = outfit;
    ctx.beginPath();
    ctx.moveTo(-130, 260); ctx.quadraticCurveTo(-118, 35, -38, 15);
    ctx.lineTo(38, 15); ctx.quadraticCurveTo(118, 35, 130, 260);
    ctx.closePath(); ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath(); ctx.moveTo(-36, 16); ctx.lineTo(0, 62); ctx.lineTo(36, 16); ctx.closePath(); ctx.fill();

    ctx.fillStyle = skin;
    ctx.fillRect(-20, -45, 40, 66);

    ctx.beginPath();
    ctx.moveTo(-72, -145); ctx.quadraticCurveTo(-74, -55, 0, -28);
    ctx.quadraticCurveTo(74, -55, 72, -145); ctx.quadraticCurveTo(70, -215, 0, -215);
    ctx.quadraticCurveTo(-70, -215, -72, -145); ctx.closePath(); ctx.fill();

    if (mood === "shy" || mood === "love" || mood === "happy") {
      ctx.fillStyle = mood === "love" ? "rgba(255, 85, 130, 0.42)" : "rgba(255, 120, 145, 0.28)";
      ctx.beginPath(); ctx.ellipse(-42, -92, 18, 9, 0, 0, Math.PI * 2); ctx.ellipse(42, -92, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
    }

    [-34, 34].forEach((ex, idx) => {
      const dir = idx === 0 ? -1 : 1;
      if (isBlinking) {
        ctx.strokeStyle = "#1c1c28"; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(ex, -116, 16, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.ellipse(ex, -118, 18, mood === "surprised" ? 22 : 16, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = eyeCol;
        ctx.beginPath(); ctx.ellipse(ex, -116, 12, 13, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#12131c";
        ctx.beginPath(); ctx.ellipse(ex, -116, 6, 7, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(ex - 5, -122, 4, 0, Math.PI * 2); ctx.arc(ex + 4, -111, 2.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#161622"; ctx.lineWidth = 4.5;
        ctx.beginPath(); ctx.arc(ex, -118, 19, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke();
      }
      ctx.strokeStyle = hair; ctx.lineWidth = 4;
      ctx.beginPath();
      if (mood === "angry") { ctx.moveTo(ex - 16 * dir, -148); ctx.lineTo(ex + 16 * dir, -138); }
      else if (mood === "sad" || mood === "shy") { ctx.moveTo(ex - 16 * dir, -140); ctx.lineTo(ex + 16 * dir, -150); }
      else { ctx.moveTo(ex - 16, -146); ctx.quadraticCurveTo(ex, -153, ex + 16, -146); }
      ctx.stroke();
    });

    if (mood === "sad") {
      ctx.fillStyle = "rgba(130, 210, 255, 0.85)";
      ctx.beginPath(); ctx.ellipse(-42, -96 + ((t * 18) % 16), 3.5, 6, 0, 0, Math.PI * 2); ctx.fill();
    }

    const openH = Math.max(0, Math.min(18, mouthOpenAmt * 22));
    if (openH > 3) {
      ctx.fillStyle = "#7a2334";
      ctx.beginPath(); ctx.ellipse(0, -64, 12, openH * 0.65, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = "#5c2b29"; ctx.lineWidth = 3.2;
      ctx.beginPath();
      if (mood === "happy" || mood === "love") ctx.arc(0, -70, 12, 0.15 * Math.PI, 0.85 * Math.PI);
      else if (mood === "sad" || mood === "angry") ctx.arc(0, -55, 11, 1.2 * Math.PI, 1.8 * Math.PI);
      else { ctx.moveTo(-10, -65); ctx.quadraticCurveTo(0, -62, 10, -65); }
      ctx.stroke();
    }

    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-84, -145); ctx.quadraticCurveTo(-78, -235, 0, -235); ctx.quadraticCurveTo(78, -235, 84, -145);
    ctx.lineTo(54, -162); ctx.lineTo(34, -126); ctx.lineTo(14, -162); ctx.lineTo(-4, -122);
    ctx.lineTo(-28, -164); ctx.lineTo(-52, -130); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawWeatherAndParticles(ctx, w, h, weather, t) {
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const px = ((i * 197 + t * (12 + (i % 5) * 4)) % (w + 40)) - 20;
      const py = ((i * 131 + Math.sin(t + i) * 28) % h + h) % h;
      ctx.fillStyle = `rgba(255, 240, 210, ${0.12 + (i % 3) * 0.07})`;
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
      ctx.fillStyle = "rgba(255, 175, 204, 0.78)";
      for (let i = 0; i < 24; i++) {
        const px = ((i * 149 + t * 55 + Math.sin(t * 2 + i) * 35) % (w + 40)) - 20;
        const py = ((i * 97 + t * 85) % (h + 40)) - 20;
        ctx.save(); ctx.translate(px, py); ctx.rotate(t * 1.5 + i);
        ctx.beginPath(); ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      }
    } else if (weather === "snow") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      for (let i = 0; i < 40; i++) {
        const px = ((i * 107 + Math.sin(t + i) * 24) % w + w) % w;
        const py = ((i * 79 + t * 65) % h + h) % h;
        ctx.beginPath(); ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2); ctx.fill();
      }
    } else if (weather === "fireflies") {
      for (let i = 0; i < 20; i++) {
        const px = ((i * 173 + Math.sin(t * 0.8 + i) * 45) % w + w) % w;
        const py = ((i * 127 + Math.cos(t * 0.7 + i) * 40) % h + h) % h;
        ctx.fillStyle = `rgba(255, 238, 120, ${0.4 + 0.6 * Math.abs(Math.sin(t * 2.5 + i))})`;
        ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
      }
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
    else if (style === "thriller") { ctx.fillStyle = "rgba(10, 50, 75, 0.16)"; ctx.fillRect(0, 0, w, h); }

    if (project.visuals.grain) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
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
      ctx.font = `600 ${Math.round(w * 0.028)}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.textAlign = "right";
      ctx.fillText(project.brand.watermark, w - w * 0.04, h * 0.09);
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

    const chunkSize = w < h ? 4 : 7;
    let activeIdx = words.findIndex((wd) => localT >= wd.start && localT <= wd.end);
    if (activeIdx === -1) activeIdx = Math.min(words.length - 1, Math.floor((localT / Math.max(0.1, shot.duration)) * words.length));
    const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
    const chunk = words.slice(chunkStart, chunkStart + chunkSize);

    ctx.save();
    let fontSize = Math.round((w < h ? w * 0.056 : h * 0.054) * sizeScale);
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
      ctx.beginPath();
      ctx.roundRect(w / 2 - tagW / 2, baseY - fontSize * 1.18, tagW, fontSize * 0.68, 8);
      ctx.fill();
      ctx.fillStyle = primaryTxt;
      ctx.fillText(shot.speakerName.toUpperCase(), w / 2, baseY - fontSize * 0.84);
    }

    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
    if (subStyle === "neon" || subStyle === "cinematic") {
      ctx.fillStyle = subStyle === "neon" ? "rgba(14, 18, 34, 0.82)" : "rgba(0, 0, 0, 0.58)";
      ctx.beginPath();
      ctx.roundRect(w / 2 - totalW / 2 - 20, baseY - fontSize * 0.68, totalW + 40, fontSize * 1.36, 14);
      ctx.fill();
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

  function renderFrame(ctx, w, h, t, timeline, project, assets, voiceEnvelopes) {
    ctx.clearRect(0, 0, w, h);
    const shot = timeline.shots.find((s) => t >= s.start && t < s.end) || timeline.shots[timeline.shots.length - 1];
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
      ctx.fillStyle = "rgba(8,10,18,0.68)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.fillStyle = ensureReadableAccent(project.brand.accent || "#ffe066");
      let fSize = Math.round(w * 0.062);
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      const txt = shot.text || "PART 2 COMING SOON";
      while (ctx.measureText(txt).width > w * 0.86 && fSize > 22) {
        fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      }
      ctx.lineWidth = Math.max(5, fSize * 0.14);
      ctx.strokeStyle = "#06070c";
      ctx.strokeText(txt, w / 2, h * 0.48);
      ctx.fillText(txt, w / 2, h * 0.48);
      ctx.restore();
      drawColorGradeAndOverlays(ctx, w, h, project.style, project);
      return;
    }

    ctx.save();
    // Dutch tilt for suspense / thriller camera angle
    if (cam === "dutch") {
      ctx.translate(w / 2, h / 2);
      ctx.rotate(-0.065);
      ctx.scale(1.12, 1.12);
      ctx.translate(-w / 2, -h / 2);
    }

    if ((shot.sfx === "impact" || shot.sfx === "thunder" || shot.transition === "impact") && localT < 0.45) {
      const mag = (1 - localT / 0.45) * 14;
      ctx.translate(Math.sin(t * 95) * mag, Math.cos(t * 82) * mag);
    }
    if (shot.transition === "whip" && localT < 0.22) {
      ctx.translate((1 - localT / 0.22) * w * 0.35, 0);
    }

    // 1. Background layer with Camera Zoom + Depth-of-Field Blur on Close-ups
    const bgImg = assets.get(`bg_${shot.sceneId}`);
    const camBgBoost = cam === "wide" ? 0.96 : cam === "closeup" ? 1.14 : cam === "extreme" ? 1.24 : 1.04;
    const kbZoom = camBgBoost + progress * 0.08 + (project.visuals.beatCut ? Math.sin(t * 6.28) * 0.008 : 0);
    const panX = (shot.cameraSide === "left" ? -18 : shot.cameraSide === "right" ? 18 : 0) * (0.5 + progress * 0.5);

    ctx.save();
    ctx.translate(w / 2 + panX, h / 2);
    ctx.scale(kbZoom, kbZoom);
    if (cam === "closeup" || cam === "extreme") {
      ctx.filter = cam === "extreme" ? "blur(5px) brightness(0.85)" : "blur(2.5px) brightness(0.92)";
    }
    if (bgImg) {
      const sc = Math.max(w / bgImg.width, h / bgImg.height);
      ctx.drawImage(bgImg, (-bgImg.width * sc) / 2, (-bgImg.height * sc) / 2, bgImg.width * sc, bgImg.height * sc);
    } else {
      ctx.translate(-w / 2, -h / 2);
      drawProceduralBackground(ctx, w, h, shot.sceneStyle || project.style, t);
    }
    ctx.restore();

    // 2. Character Layer: Bottom-Grounded + Smart Flood-Fill + Rim Light + Camera Scale
    const char = project.characters.find((c) => c.id === shot.characterId);
    if (char) {
      const env = voiceEnvelopes.get(shot.id) || [];
      const vSpeed = Number(project.audio.videoSpeed || 1.0);
      const amp = env[Math.floor(localT * vSpeed * 30)] ?? (localT < shot.duration * 0.85 ? Math.abs(Math.sin(t * 14)) * 0.5 : 0);
      const isTalking = amp > 0.16;
      const isBlinking = (t % 3.8) > 3.66;

      const moodImg = assets.get(`char_${char.id}_${shot.mood}`) || assets.get(`char_${char.id}_happy`);
      const blinkImg = assets.get(`char_${char.id}_eyes_closed`);
      const mouthImg = assets.get(`char_${char.id}_mouth_open`);
      let activeImg = moodImg;
      if (isBlinking && blinkImg) activeImg = blinkImg;
      else if (isTalking && mouthImg) activeImg = mouthImg;

      const camScale = cam === "wide" ? 0.84 : cam === "closeup" ? 1.24 : cam === "extreme" ? 1.50 : 1.0;
      const camDropY = cam === "closeup" ? h * 0.14 : cam === "extreme" ? h * 0.28 : 0;

      const charX = w < h
        ? w * (shot.cameraSide === "left" ? 0.46 : shot.cameraSide === "right" ? 0.54 : 0.50)
        : w * (shot.cameraSide === "left" ? 0.36 : shot.cameraSide === "right" ? 0.64 : 0.50);
      const breathY = Math.sin(t * 2.3) * 4;
      const letterboxOff = project.visuals.letterbox ? Math.round(h * 0.055) : 0;

      if (activeImg) {
        const keyed = processSmartChromaKey(
          activeImg,
          `${char.id}_${activeImg.src.slice(0, 32)}_${shot.mood}_${isBlinking}_${isTalking}`,
          project.visuals.chromaThreshold,
          project.visuals.chromaFeather
        );
        const baseH = h * (w < h ? 0.72 : 0.86) * camScale;
        const sc = baseH / Math.max(1, keyed.height);
        const dw = keyed.width * sc;
        const dh = keyed.height * sc;
        // Anchor character cleanly to bottom edge so it never floats mid-air
        const bottomEdge = h - letterboxOff + 14 + camDropY;

        ctx.save();
        ctx.translate(charX, bottomEdge + breathY);
        ctx.rotate(Math.sin(t * 1.15) * 0.014);
        if (shot.cameraSide === "right" && w < h) ctx.scale(-1, 1);

        // Mood-matched Rim Light glow around silhouette
        ctx.shadowColor = getRimColor(shot.sceneStyle || project.style);
        ctx.shadowBlur = 20;
        ctx.drawImage(keyed, -dw / 2, -dh, dw, dh);
        ctx.restore();
      } else {
        const vecScale = (h / 1280) * (w < h ? 1.55 : 1.75) * camScale;
        const vecY = h - letterboxOff - h * 0.20 + camDropY;
        ctx.save();
        ctx.shadowColor = getRimColor(shot.sceneStyle || project.style);
        ctx.shadowBlur = 16;
        drawVectorAnimeCharacter(ctx, char, charX, vecY + breathY, vecScale, shot.mood, t, amp, isBlinking);
        ctx.restore();
      }
    }

    drawWeatherAndParticles(ctx, w, h, shot.weather || "none", t);
    drawColorGradeAndOverlays(ctx, w, h, shot.sceneStyle || project.style, project);

    // Hook Banner (Auto-Contrast Protected)
    if (t < 3.0 && project.hookText) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, t < 2.5 ? 1 : (3.0 - t) * 2));
      let fSize = Math.round(w * (w < h ? 0.050 : 0.036));
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      while (ctx.measureText(project.hookText).width > w * 0.84 && fSize > 16) {
        fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      }
      ctx.textAlign = "center";
      const boxW = Math.min(w * 0.92, ctx.measureText(project.hookText).width + 40);
      const boxY = h * 0.11;
      const hookBg = project.brand.primary || "#ff4d79";
      ctx.fillStyle = hookBg;
      ctx.beginPath(); ctx.roundRect(w / 2 - boxW / 2, boxY, boxW, fSize * 1.7, 12); ctx.fill();
      ctx.fillStyle = getContrastTextColor(hookBg);
      ctx.textBaseline = "middle";
      ctx.fillText(project.hookText, w / 2, boxY + fSize * 0.86);
      ctx.restore();
    }

    drawKaraokeCaptions(ctx, w, h, shot, localT, project);

    if (shot.transition === "fade" && localT < 0.35) {
      ctx.fillStyle = `rgba(0,0,0,${1 - localT / 0.35})`; ctx.fillRect(0, 0, w, h);
    } else if (shot.transition === "impact" && localT < 0.22) {
      ctx.fillStyle = `rgba(255,255,255,${(1 - localT / 0.22) * 0.85})`; ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // HIGH-CONTRAST ZERO-CUTOFF THUMBNAIL ENGINE
  function renderThumbnail(canvas, opts, project, assets) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    const isVert = h > w;

    drawProceduralBackground(ctx, w, h, project.style, 1.5);
    const firstBg = project.scenes[0] ? assets.get(`bg_${project.scenes[0].id}`) : null;
    if (firstBg) {
      const sc = Math.max(w / firstBg.width, h / firstBg.height);
      ctx.save();
      ctx.filter = "blur(5px) brightness(0.68) contrast(1.15)";
      ctx.drawImage(firstBg, (w - firstBg.width * sc) / 2, (h - firstBg.height * sc) / 2, firstBg.width * sc, firstBg.height * sc);
      ctx.restore();
    }

    const glowX = opts.layout === "split" && !isVert ? w * 0.28 : w * 0.50;
    const glowY = h * 0.42;
    const radG = ctx.createRadialGradient(glowX, glowY, 15, glowX, glowY, Math.max(w, h) * 0.52);
    radG.addColorStop(0, project.brand.primary || "#ff4d79");
    radG.addColorStop(0.55, "rgba(124, 92, 255, 0.25)");
    radG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = radG;
    ctx.fillRect(0, 0, w, h);

    const char = project.characters.find((c) => c.id === opts.charId) || project.characters[0];
    if (char) {
      const img = assets.get(`char_${char.id}_${opts.mood}`) || assets.get(`char_${char.id}_happy`);
      const cx = opts.layout === "split" && !isVert ? w * 0.27 : w * 0.50;
      if (img) {
        const keyed = processSmartChromaKey(img, `thumb_${char.id}_${opts.mood}`, project.visuals.chromaThreshold, project.visuals.chromaFeather);
        const targetH = h * (isVert ? 0.85 : 1.18);
        const sc = targetH / Math.max(1, keyed.height);
        const dw = keyed.width * sc;
        const dh = keyed.height * sc;
        const drawTop = opts.layout === "poster" ? h * 0.22 : h * 0.04;
        ctx.save();
        ctx.shadowColor = getRimColor(project.style);
        ctx.shadowBlur = 26;
        ctx.drawImage(keyed, cx - dw / 2, drawTop, dw, dh);
        ctx.restore();
      } else {
        drawVectorAnimeCharacter(ctx, char, cx, h * 0.64, (h / 720) * (isVert ? 1.05 : 1.65), opts.mood, 1.0, 0.2, false);
      }
    }

    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.75);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.72)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    if (opts.layout !== "poster") {
      const scrim = ctx.createLinearGradient(0, h * 0.45, 0, h);
      scrim.addColorStop(0, "rgba(6,8,14,0)");
      scrim.addColorStop(0.55, "rgba(6,8,14,0.68)");
      scrim.addColorStop(1, "rgba(6,8,14,0.94)");
      ctx.fillStyle = scrim;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);
    }

    ctx.save();
    const isSplit = opts.layout === "split" && !isVert;
    const tx = isSplit ? w * 0.70 : w * 0.50;
    const safeW = isSplit ? w * 0.52 : w * 0.88;
    const safeH = isSplit ? h * 0.68 : h * 0.34;

    const rawTitle = (opts.title || project.hookText || project.title || "ANIME STORY").trim().toUpperCase();
    const words = rawTitle.split(/\s+/).slice(0, 8);
    const lines = [];
    const maxCharsPerLine = isSplit ? 11 : 14;
    let cur = "";
    words.forEach((wd) => {
      if ((cur + " " + wd).trim().length > maxCharsPerLine && cur) { lines.push(cur); cur = wd; }
      else cur = (cur + " " + wd).trim();
    });
    if (cur) lines.push(cur);
    const finalLines = lines.slice(0, 3);

    let fSize = Math.round(w * (isSplit ? 0.082 : (isVert ? 0.095 : 0.088)));
    const measureBlock = (sz) => {
      ctx.font = `900 ${sz}px system-ui, -apple-system, sans-serif`;
      const maxW = Math.max(...finalLines.map((l) => ctx.measureText(l).width));
      const lineH = sz * 1.12;
      return { maxW, totalH: finalLines.length * lineH, lineH };
    };

    let m = measureBlock(fSize);
    while ((m.maxW > safeW || m.totalH > safeH) && fSize > 24) {
      fSize -= 2;
      m = measureBlock(fSize);
    }

    let blockTopY;
    if (opts.layout === "poster") blockTopY = h * 0.14;
    else if (isSplit) blockTopY = (h - m.totalH) / 2 + h * 0.04;
    else blockTopY = h - h * 0.06 - m.totalH;

    if (opts.sub && opts.sub.trim()) {
      const subTxt = opts.sub.trim().toUpperCase();
      const subF = Math.max(16, Math.round(fSize * 0.32));
      ctx.font = `800 ${subF}px system-ui, sans-serif`;
      const bw = Math.min(safeW, ctx.measureText(subTxt).width + 34);
      const bh = subF * 1.75;
      const by = Math.max(h * 0.04, blockTopY - bh - 16);
      const badgeBg = project.brand.primary || "#ff4d79";
      ctx.fillStyle = badgeBg;
      ctx.beginPath(); ctx.roundRect(tx - bw / 2, by, bw, bh, 10); ctx.fill();
      ctx.fillStyle = getContrastTextColor(badgeBg);
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(subTxt, tx, by + bh / 2);
    }

    ctx.font = `900 ${fSize}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.lineJoin = "round"; ctx.lineWidth = Math.max(8, fSize * 0.18);
    ctx.strokeStyle = "#06070c";
    ctx.shadowColor = "rgba(0, 0, 0, 0.85)"; ctx.shadowBlur = 18;

    const accentCol = ensureReadableAccent(project.brand.accent || "#ffe066");
    finalLines.forEach((ln, idx) => {
      const ly = blockTopY + idx * m.lineH;
      ctx.strokeText(ln, tx, ly);
      ctx.fillStyle = idx === 0 ? accentCol : "#ffffff";
      ctx.fillText(ln, tx, ly);
    });
    ctx.restore();
  }

  return {
    clearChromaCache,
    renderFrame,
    renderThumbnail,
  };
})();
