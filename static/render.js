window.NexoraRender = (() => {
  const chromaCache = new Map();

  function clearChromaCache() {
    chromaCache.clear();
  }

  function easeInOut(t) {
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function getContrastTextColor(hex) {
    const c = (hex || "#ff4d79").replace("#", "");
    if (c.length !== 6) return "#ffffff";
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66 ? "#0b0d14" : "#ffffff";
  }

  function ensureReadableAccent(hex) {
    const c = (hex || "#ffe066").replace("#", "");
    if (c.length !== 6) return "#ffe066";
    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);
    if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.34) {
      const lift = (v) => Math.min(255, Math.round(v + (255 - v) * 0.58));
      return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
    }
    return hex;
  }

  function getRimColor(style) {
    const map = {
      romantic: "rgba(255, 148, 120, 0.78)",
      sad: "rgba(105, 180, 255, 0.75)",
      thriller: "rgba(0, 235, 255, 0.80)",
      comedy: "rgba(255, 224, 102, 0.75)",
      flashback: "rgba(224, 178, 115, 0.72)",
    };
    return map[style] || "rgba(255, 148, 120, 0.72)";
  }

  function processSmartChromaKey(img, key, threshold = 235, feather = 22) {
    const cacheKey = `ff_${key}_${threshold}_${feather}`;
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

    const isOuterWhite = (p) => {
      const i = p * 4;
      if (d[i + 3] < 20) return true;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const minC = Math.min(r, g, b);
      return minC >= low && (Math.max(r, g, b) - minC) < 50;
    };
    const enqueue = (x, y) => {
      const p = y * w + x;
      if (visited[p]) return;
      visited[p] = 1;
      if (isOuterWhite(p)) { bgMask[p] = 1; queue[qTail++] = p; }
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
      if (!bgMask[p]) continue;
      const i = p * 4;
      const minC = Math.min(d[i], d[i + 1], d[i + 2]);
      d[i + 3] = minC >= threshold ? 0 : Math.round(d[i + 3] * Math.max(0, (threshold - minC) / Math.max(1, feather)) * 0.5);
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
    const pal = palettes[style] || palettes.romantic;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, pal[0]);
    grad.addColorStop(0.58, pal[1]);
    grad.addColorStop(1, pal[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Anime skyline + floor horizon
    ctx.save();
    ctx.fillStyle = "rgba(8, 10, 18, 0.48)";
    const horizonY = h * 0.76;
    for (let i = 0; i < 14; i++) {
      const bw = w / 11;
      const bh = ((i * 79) % 160) + h * 0.10;
      const bx = i * (w / 12) - Math.sin(t * 0.12) * 12;
      ctx.fillRect(bx, horizonY - bh * 0.55, bw * 0.88, bh * 0.55 + h * 0.25);
    }
    // Ground plane
    const gFloor = ctx.createLinearGradient(0, horizonY, 0, h);
    gFloor.addColorStop(0, "rgba(10, 12, 22, 0.65)");
    gFloor.addColorStop(1, "rgba(5, 6, 12, 0.92)");
    ctx.fillStyle = gFloor;
    ctx.fillRect(0, horizonY, w, h - horizonY);
    ctx.restore();
  }

  function drawMangaSpeedLines(ctx, w, h, t) {
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    const maxR = Math.hypot(w, h) * 0.65;
    for (let i = 0; i < 42; i++) {
      const ang = (i / 42) * Math.PI * 2 + Math.sin(t * 24 + i) * 0.02;
      const inner = maxR * (0.46 + (i % 4) * 0.06);
      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      ctx.lineTo(Math.cos(ang) * maxR, Math.sin(ang) * maxR);
      ctx.stroke();
    }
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
      ctx.strokeStyle = "rgba(185, 220, 255, 0.44)"; ctx.lineWidth = 1.6;
      for (let i = 0; i < 58; i++) {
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
      ctx.beginPath(); ctx.roundRect(w / 2 - tagW / 2, baseY - fontSize * 1.18, tagW, fontSize * 0.68, 8); ctx.fill();
      ctx.fillStyle = primaryTxt;
      ctx.fillText(shot.speakerName.toUpperCase(), w / 2, baseY - fontSize * 0.84);
    }

    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
    if (subStyle === "neon" || subStyle === "cinematic") {
      ctx.fillStyle = subStyle === "neon" ? "rgba(14, 18, 34, 0.82)" : "rgba(0, 0, 0, 0.58)";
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

  // 2.5D CAMERA ENGINE (Dolly, Orbit, Pan, Zoom, Dutch Tilt, Shake)
  function computeCamera(shot, progress, t, w, h) {
    const cam = shot.camera || "medium";
    const motion = shot.cameraMotion || "orbit_25d";
    const e = easeInOut(progress);

    let zoom = cam === "wide" ? 0.90 : cam === "closeup" ? 1.32 : cam === "extreme" ? 1.62 : 1.06;
    let panX = 0;
    let panY = cam === "closeup" ? h * 0.11 : cam === "extreme" ? h * 0.21 : 0;
    let rot = cam === "dutch" ? -0.065 : 0;
    let dollyDelta = 0;

    if (motion === "zoom_in") {
      zoom += e * 0.16;
    } else if (motion === "zoom_out") {
      zoom += (1 - e) * 0.16;
    } else if (motion === "dolly_in") {
      zoom += e * 0.10;
      dollyDelta = e * 0.20; // Foreground scales faster than background for 2.5D depth
    } else if (motion === "pan_left") {
      panX = (0.5 - e) * w * 0.10;
    } else if (motion === "pan_right") {
      panX = (e - 0.5) * w * 0.10;
    } else if (motion === "orbit_25d") {
      panX = Math.sin(t * 0.75) * w * 0.032;
      panY += Math.cos(t * 0.55) * h * 0.012;
      zoom += e * 0.05;
    } else if (motion === "shake") {
      panX = Math.sin(t * 58) * 10;
      panY += Math.cos(t * 49) * 8;
    }
    return { zoom, panX, panY, rot, dollyDelta, cam };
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
      while (ctx.measureText(txt).width > w * 0.86 && fSize > 22) { fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`; }
      ctx.lineWidth = Math.max(5, fSize * 0.14); ctx.strokeStyle = "#06070c";
      ctx.strokeText(txt, w / 2, h * 0.48); ctx.fillText(txt, w / 2, h * 0.48);
      ctx.restore();
      drawColorGradeAndOverlays(ctx, w, h, project.style, project);
      return;
    }

    const camState = computeCamera(shot, progress, t, w, h);

    ctx.save();
    if (camState.rot !== 0) {
      ctx.translate(w / 2, h / 2);
      ctx.rotate(camState.rot);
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

    // 1. Background Layer (2.5D Parallax factor 0.45x)
    const bgImg = assets.get(`bg_${shot.sceneId}`);
    const bgZoom = Math.max(1.06, camState.zoom * 0.96 + (project.visuals.beatCut ? Math.sin(t * 6.28) * 0.008 : 0));
    ctx.save();
    ctx.translate(w / 2 + camState.panX * 0.45, h / 2 + camState.panY * 0.35);
    ctx.scale(bgZoom, bgZoom);
    if (camState.cam === "closeup" || camState.cam === "extreme") {
      ctx.filter = camState.cam === "extreme" ? "blur(5px) brightness(0.84)" : "blur(2.5px) brightness(0.92)";
    }
    if (bgImg) {
      const sc = Math.max(w / bgImg.width, h / bgImg.height);
      ctx.drawImage(bgImg, (-bgImg.width * sc) / 2, (-bgImg.height * sc) / 2, bgImg.width * sc, bgImg.height * sc);
    } else {
      ctx.translate(-w / 2, -h / 2);
      drawProceduralBackground(ctx, w, h, shot.sceneStyle || project.style, t);
    }
    ctx.restore();

    // 2. Depth-Sorted 2.5D Stage (Multi-Characters + Props/Objects)
    const env = voiceEnvelopes.get(shot.id) || [];
    const vSpeed = Number(project.audio.videoSpeed || 1.0);
    const amp = env[Math.floor(localT * vSpeed * 30)] ?? (localT < shot.duration * 0.85 ? Math.abs(Math.sin(t * 14)) * 0.48 : 0);
    const rimCol = getRimColor(shot.sceneStyle || project.style);
    const letterboxOff = project.visuals.letterbox ? Math.round(h * 0.055) : 0;
    const groundY = h - letterboxOff - h * 0.03;

    const stageItems = [];

    // Build actors list (supports multi-character JSON OR single-character fallback)
    let actorsList = Array.isArray(shot.actors) && shot.actors.length ? shot.actors : null;
    if (!actorsList && shot.characterId) {
      actorsList = [{
        id: shot.characterId,
        x: w < h ? (shot.cameraSide === "left" ? 0.46 : 0.54) : (shot.cameraSide === "left" ? 0.36 : 0.64),
        z: 1.0,
        facing: shot.cameraSide === "right" ? "left" : "right",
        mood: shot.mood || "happy",
        action: amp > 0.14 ? "talk" : "idle",
      }];
    }

    let needSpeedLines = shot.transition === "impact";
    if (actorsList) {
      actorsList.forEach((ac, idx) => {
        const char = project.characters.find((c) => c.id === ac.id || c.name.toLowerCase() === String(ac.id || "").toLowerCase());
        if (!char) return;
        const isSpeaker = char.id === shot.characterId || (actorsList.length === 1 && shot.speakerName !== "Narrator");
        const act = ac.action || (isSpeaker ? "talk" : "idle");
        if (act === "run" || act === "fight" || act === "shock" || act === "angry") needSpeedLines = true;
        stageItems.push({ kind: "actor", z: Number(ac.z || 1.0), idx, char, ac, isSpeaker, act });
      });
    }

    if (Array.isArray(shot.props)) {
      shot.props.forEach((pr, idx) => {
        stageItems.push({ kind: "prop", z: Number(pr.z || 0.92), idx, pr });
      });
    }

    // Sort back-to-front by z depth
    stageItems.sort((a, b) => a.z - b.z);

    stageItems.forEach((item) => {
      const zParallax = item.z;
      const depthScale = item.z * (camState.zoom + camState.dollyDelta * item.z);

      if (item.kind === "prop") {
        const pr = item.pr;
        const startX = Number(pr.x ?? 0.5);
        const endX = pr.toX !== undefined ? Number(pr.toX) : startX;
        const curX = startX + (endX - startX) * progress;
        const px = w * curX + camState.panX * zParallax;
        const py = h * Number(pr.y ?? 0.88) + camState.panY * zParallax;
        const pScale = (h / 1080) * Number(pr.scale || 1.0) * depthScale;
        window.NexoraRig.drawProp(ctx, pr, px, py, pScale, t);
      } else {
        const { char, ac, isSpeaker, act } = item;
        const startX = Number(ac.x ?? 0.5);
        const endX = ac.toX !== undefined ? Number(ac.toX) : startX;
        const curX = startX + (endX - startX) * progress;
        const px = w * curX + camState.panX * zParallax;
        const py = groundY + (1 - item.z) * (-h * 0.08) + camState.panY * zParallax;
        const isBlinking = ((t + item.idx * 1.3) % 3.7) > 3.56;

        // If user explicitly uploaded a custom photo for this character, still support it;
        // otherwise render the full-body articulated anime rig!
        const moodKey = ac.mood || shot.mood || "happy";
        const customImg = assets.get(`char_${char.id}_${moodKey}`) || assets.get(`char_${char.id}_happy`);
        if (customImg) {
          const keyed = processSmartChromaKey(customImg, `${char.id}_${moodKey}`, project.visuals.chromaThreshold, project.visuals.chromaFeather);
          const targetH = h * (w < h ? 0.68 : 0.80) * depthScale;
          const sc = targetH / Math.max(1, keyed.height);
          const dw = keyed.width * sc, dh = keyed.height * sc;
          ctx.save();
          ctx.translate(px, py + Math.sin(t * 2.2) * 4);
          if (ac.facing === "left") ctx.scale(-1, 1);
          if (!isSpeaker && actorsList.length > 1) ctx.filter = "brightness(0.72)";
          ctx.shadowColor = rimCol; ctx.shadowBlur = 18;
          ctx.drawImage(keyed, -dw / 2, -dh, dw, dh);
          ctx.restore();
        } else {
          const rigBase = (h / 560) * (w < h ? 0.72 : 1.02);
          window.NexoraRig.drawCharacter(ctx, char, {
            x: px,
            y: py,
            scale: rigBase * depthScale,
            facing: ac.facing || "right",
            mood: moodKey,
            action: act,
            t,
            amp: isSpeaker ? amp : 0,
            isBlinking,
            isSpeaking: isSpeaker,
            rimColor: rimCol,
            dim: !isSpeaker && actorsList.length > 1,
          });
        }
      }
    });

    // 3. Manga Speed Lines + Weather + Color Grade
    if (needSpeedLines) drawMangaSpeedLines(ctx, w, h, t);
    drawWeatherAndParticles(ctx, w, h, shot.weather || "none", t);
    drawColorGradeAndOverlays(ctx, w, h, shot.sceneStyle || project.style, project);

    // 4. First 3s Hook Banner
    if (t < 3.0 && project.hookText) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, t < 2.5 ? 1 : (3.0 - t) * 2));
      let fSize = Math.round(w * (w < h ? 0.050 : 0.036));
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      while (ctx.measureText(project.hookText).width > w * 0.84 && fSize > 16) { fSize -= 2; ctx.font = `900 ${fSize}px system-ui, sans-serif`; }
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
    const radG = ctx.createRadialGradient(glowX, h * 0.42, 15, glowX, h * 0.42, Math.max(w, h) * 0.52);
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
        const sc = (h * (isVert ? 0.85 : 1.18)) / Math.max(1, keyed.height);
        ctx.save();
        ctx.shadowColor = getRimColor(project.style); ctx.shadowBlur = 26;
        ctx.drawImage(keyed, cx - (keyed.width * sc) / 2, opts.layout === "poster" ? h * 0.22 : h * 0.04, keyed.width * sc, keyed.height * sc);
        ctx.restore();
      } else {
        // Dramatic close-up of full-body rig
        const rigScale = (h / 360) * (isVert ? 0.92 : 1.48);
        window.NexoraRig.drawCharacter(ctx, char, {
          x: cx,
          y: h * (isVert ? 1.12 : 1.56),
          scale: rigScale,
          facing: "right",
          mood: opts.mood || "surprised",
          action: opts.mood === "angry" ? "angry" : opts.mood === "surprised" ? "shock" : "talk",
          t: 1.2,
          amp: 0.35,
          isBlinking: false,
          isSpeaking: true,
          rimColor: getRimColor(project.style),
        });
      }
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
    const isSplit = opts.layout === "split" && !isVert;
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
