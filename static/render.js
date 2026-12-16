
window.NexoraRender = (() => {
  "use strict";

  const chromaCache = new Map();
  const MAX_CACHE = 24;

  const safe = (v, fallback) =>
    v === undefined || v === null ? fallback : v;

  const clamp = (v, min, max) =>
    Math.max(min, Math.min(max, Number(v) || 0));

  const getVisuals = (p) => p?.visuals || {};
  const getBrand = (p) => p?.brand || {};
  const getCharacters = (p) =>
    Array.isArray(p?.characters) ? p.characters : [];
  const getScenes = (p) =>
    Array.isArray(p?.scenes) ? p.scenes : [];

  function clearChromaCache() {
    chromaCache.clear();
  }

  function easeInOut(t) {
    t = clamp(t, 0, 1);
    return t < 0.5
      ? 2 * t * t
      : 1 - Math.pow(-2 * t + 2, 2) / 2;
  }

  function getContrastTextColor(hex) {
    const c = String(hex || "#ff4d79").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return "#ffffff";

    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);

    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66
      ? "#0b0d14"
      : "#ffffff";
  }

  function ensureReadableAccent(hex) {
    const c = String(hex || "#ffe066").replace("#", "");
    if (!/^[0-9a-fA-F]{6}$/.test(c)) return "#ffe066";

    const r = parseInt(c.slice(0, 2), 16);
    const g = parseInt(c.slice(2, 4), 16);
    const b = parseInt(c.slice(4, 6), 16);

    if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.34) {
      const lift = v => Math.min(255, Math.round(v + (255 - v) * 0.58));
      return `rgb(${lift(r)}, ${lift(g)}, ${lift(b)})`;
    }

    return hex;
  }

  function getRimColor(style) {
    const map = {
      romantic: "rgba(255,148,120,0.78)",
      sad: "rgba(105,180,255,0.75)",
      thriller: "rgba(0,235,255,0.80)",
      comedy: "rgba(255,224,102,0.75)",
      flashback: "rgba(224,178,115,0.72)"
    };

    return map[style] || "rgba(255,148,120,0.72)";
  }

  // --------------------------------------------------
  // SMART CHROMA KEY - SAFE CACHE
  // --------------------------------------------------

  const imageIds = new WeakMap();
  let imageCounter = 0;

  function getImageId(img) {
    if (!imageIds.has(img)) {
      imageIds.set(img, ++imageCounter);
    }
    return imageIds.get(img);
  }

  function processSmartChromaKey(
    img,
    key,
    threshold = 235,
    feather = 22
  ) {
    if (!img) return img;

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;

    if (!w || !h) return img;

    threshold = clamp(threshold ?? 235, 1, 255);
    feather = clamp(feather ?? 22, 1, 100);

    const cacheKey =
      `${getImageId(img)}_${key}_${threshold}_${feather}`;

    if (chromaCache.has(cacheKey)) {
      return chromaCache.get(cacheKey);
    }

    try {
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;

      const ctx = canvas.getContext("2d", {
        willReadFrequently: true
      });

      if (!ctx) return img;

      ctx.drawImage(img, 0, 0, w, h);

      const imageData = ctx.getImageData(0, 0, w, h);
      const d = imageData.data;
      const total = w * h;

      const bgMask = new Uint8Array(total);
      const visited = new Uint8Array(total);
      const queue = new Int32Array(total);

      let head = 0;
      let tail = 0;

      const low = Math.max(0, threshold - feather);

      function isBackground(p) {
        const i = p * 4;

        if (d[i + 3] < 20) return true;

        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];

        const minC = Math.min(r, g, b);
        const maxC = Math.max(r, g, b);

        return minC >= low && (maxC - minC) < 45;
      }

      function enqueue(x, y) {
        if (x < 0 || y < 0 || x >= w || y >= h) return;

        const p = y * w + x;
        if (visited[p]) return;

        visited[p] = 1;

        if (isBackground(p)) {
          bgMask[p] = 1;
          queue[tail++] = p;
        }
      }

      for (let x = 0; x < w; x++) {
        enqueue(x, 0);
        enqueue(x, h - 1);
      }

      for (let y = 1; y < h - 1; y++) {
        enqueue(0, y);
        enqueue(w - 1, y);
      }

      while (head < tail) {
        const p = queue[head++];
        const x = p % w;
        const y = Math.floor(p / w);

        enqueue(x - 1, y);
        enqueue(x + 1, y);
        enqueue(x, y - 1);
        enqueue(x, y + 1);
      }

      for (let p = 0; p < total; p++) {
        if (!bgMask[p]) continue;

        const i = p * 4;
        const minC = Math.min(d[i], d[i + 1], d[i + 2]);

        const alpha = clamp(
          (threshold - minC) / feather,
          0,
          1
        );

        d[i + 3] = Math.round(d[i + 3] * alpha);
      }

      ctx.putImageData(imageData, 0, 0);

      if (chromaCache.size >= MAX_CACHE) {
        const oldest = chromaCache.keys().next().value;
        chromaCache.delete(oldest);
      }

      chromaCache.set(cacheKey, canvas);

      return canvas;

    } catch (error) {
      console.warn("NEXORA Chroma Key:", error);
      return img;
    }
  }

  // --------------------------------------------------
  // BACKGROUND
  // --------------------------------------------------

  function drawProceduralBackground(ctx, w, h, style, t) {
    const palettes = {
      romantic: ["#2b1238", "#7d2a5c", "#f38c6e"],
      sad: ["#0b1324", "#1b2e4b", "#3f5d7d"],
      thriller: ["#060912", "#102838", "#1d1030"],
      comedy: ["#1f305e", "#4b7bec", "#f7b731"],
      flashback: ["#261d14", "#5c4631", "#a3835c"]
    };

    const pal = palettes[style] || palettes.romantic;

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, pal[0]);
    grad.addColorStop(0.58, pal[1]);
    grad.addColorStop(1, pal[2]);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();

    ctx.fillStyle = "rgba(8,10,18,0.48)";

    const horizonY = h * 0.76;

    for (let i = 0; i < 14; i++) {
      const bw = w / 11;
      const bh = ((i * 79) % 160) + h * 0.10;
      const bx = i * (w / 12) - Math.sin(t * 0.12) * 12;

      ctx.fillRect(
        bx,
        horizonY - bh * 0.55,
        bw * 0.88,
        bh * 0.55 + h * 0.25
      );
    }

    const floor = ctx.createLinearGradient(0, horizonY, 0, h);
    floor.addColorStop(0, "rgba(10,12,22,0.65)");
    floor.addColorStop(1, "rgba(5,6,12,0.92)");

    ctx.fillStyle = floor;
    ctx.fillRect(0, horizonY, w, h - horizonY);

    ctx.restore();
  }

  // --------------------------------------------------
  // SPEED LINES
  // --------------------------------------------------

  function drawMangaSpeedLines(ctx, w, h, t) {
    ctx.save();
    ctx.translate(w / 2, h / 2);

    ctx.strokeStyle = "rgba(255,255,255,0.24)";

    const maxR = Math.hypot(w, h) * 0.65;

    for (let i = 0; i < 42; i++) {
      const ang =
        (i / 42) * Math.PI * 2 +
        Math.sin(t * 24 + i) * 0.02;

      const inner = maxR * (0.46 + (i % 4) * 0.06);

      ctx.lineWidth = 1.5 + (i % 3);
      ctx.beginPath();

      ctx.moveTo(
        Math.cos(ang) * inner,
        Math.sin(ang) * inner
      );

      ctx.lineTo(
        Math.cos(ang) * maxR,
        Math.sin(ang) * maxR
      );

      ctx.stroke();
    }

    ctx.restore();
  }

  // --------------------------------------------------
  // WEATHER
  // --------------------------------------------------

  function drawWeatherAndParticles(ctx, w, h, weather, t) {
    ctx.save();

    for (let i = 0; i < 18; i++) {
      const px =
        ((i * 197 + t * (12 + (i % 5) * 4)) % (w + 40)) - 20;

      const py =
        ((i * 131 + Math.sin(t + i) * 28) % h + h) % h;

      ctx.fillStyle =
        `rgba(255,240,210,${0.12 + (i % 3) * 0.07})`;

      ctx.beginPath();
      ctx.arc(px, py, 2 + (i % 4) * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (weather === "rain") {
      ctx.strokeStyle = "rgba(185,220,255,0.44)";
      ctx.lineWidth = 1.6;

      for (let i = 0; i < 58; i++) {
        const rx = ((i * 89 + t * 240) % (w + 100)) - 50;
        const ry = ((i * 113 + t * 920) % (h + 100)) - 50;

        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 28);
        ctx.stroke();
      }

    } else if (weather === "petals") {
      ctx.fillStyle = "rgba(255,175,204,0.80)";

      for (let i = 0; i < 24; i++) {
        const px =
          ((i * 149 + t * 55 + Math.sin(t * 2 + i) * 35) % (w + 40)) - 20;

        const py = ((i * 97 + t * 85) % (h + 40)) - 20;

        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(t * 1.5 + i);

        ctx.beginPath();
        ctx.ellipse(0, 0, 7, 4, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

    } else if (weather === "snow") {
      ctx.fillStyle = "rgba(255,255,255,0.80)";

      for (let i = 0; i < 40; i++) {
        const px = ((i * 107 + Math.sin(t + i) * 24) % w + w) % w;
        const py = ((i * 79 + t * 65) % h + h) % h;

        ctx.beginPath();
        ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (weather === "fireflies") {
      for (let i = 0; i < 22; i++) {
        const px =
          ((i * 173 + Math.sin(t * 0.8 + i) * 45) % w + w) % w;

        const py =
          ((i * 127 + Math.cos(t * 0.7 + i) * 40) % h + h) % h;

        ctx.fillStyle =
          `rgba(255,238,120,${0.4 + 0.6 * Math.abs(Math.sin(t * 2.5 + i))})`;

        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // --------------------------------------------------
  // COLOR GRADING
  // --------------------------------------------------

  function drawColorGradeAndOverlays(ctx, w, h, style, project) {
    const visuals = getVisuals(project);
    const brand = getBrand(project);

    ctx.save();

    const ray = ctx.createRadialGradient(
      w * 0.15, 0, 10,
      w * 0.15, 0, h * 0.85
    );

    ray.addColorStop(0, "rgba(255,240,210,0.14)");
    ray.addColorStop(1, "rgba(255,240,210,0)");

    ctx.fillStyle = ray;
    ctx.fillRect(0, 0, w, h);

    const overlays = {
      romantic: "rgba(255,110,140,0.08)",
      sad: "rgba(50,110,210,0.13)",
      flashback: "rgba(180,130,60,0.20)",
      thriller: "rgba(10,50,75,0.16)"
    };

    if (overlays[style]) {
      ctx.fillStyle = overlays[style];
      ctx.fillRect(0, 0, w, h);
    }

    if (visuals.grain) {
      const vig = ctx.createRadialGradient(
        w / 2, h / 2, Math.min(w, h) * 0.34,
        w / 2, h / 2, Math.max(w, h) * 0.72
      );

      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");

      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    if (visuals.letterbox) {
      const barH = Math.round(h * 0.055);

      ctx.fillStyle = "#040508";
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    if (brand.watermark) {
      ctx.font = `600 ${Math.round(w * 0.028)}px system-ui`;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.textAlign = "right";
      ctx.fillText(String(brand.watermark), w - w * 0.04, h * 0.09);
    }

    ctx.restore();
  }

  // --------------------------------------------------
  // CAPTIONS
  // --------------------------------------------------

  function drawKaraokeCaptions(ctx, w, h, shot, localT, project) {
    const visuals = getVisuals(project);
    const brand = getBrand(project);

    const subStyle = visuals.subStyle || "karaoke";

    if (subStyle === "none") return;

    const text = String(shot.text || "").trim();
    if (!text) return;

    const accent = ensureReadableAccent(brand.accent);
    const primaryBg = brand.primary || "#ff4d79";
    const primaryTxt = getContrastTextColor(primaryBg);

    const sizeScale = clamp(
      safe(visuals.captionSize, 100) / 100,
      0.5,
      1.8
    );

    const posPct = clamp(
      safe(visuals.captionY, w < h ? 78 : 84) / 100,
      0.1,
      0.96
    );

    const words =
      Array.isArray(shot.words) && shot.words.length
        ? shot.words
        : text.split(/\s+/).map((word, idx, arr) => ({
            word,
            start: (idx / arr.length) * shot.duration,
            end: ((idx + 1) / arr.length) * shot.duration
          }));

    const chunkSize = w < h ? 4 : 7;

    let activeIdx = words.findIndex(
      wd => localT >= Number(wd.start) && localT < Number(wd.end)
    );

    if (activeIdx === -1) {
      activeIdx = Math.min(
        words.length - 1,
        Math.floor(
          localT / Math.max(0.1, shot.duration) * words.length
        )
      );
    }

    const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
    const chunk = words.slice(chunkStart, chunkStart + chunkSize);

    ctx.save();

    let fontSize = Math.round(
      (w < h ? w * 0.056 : h * 0.054) * sizeScale
    );

    ctx.font = `900 ${fontSize}px system-ui`;

    let spaceW = ctx.measureText(" ").width;
    let widths = chunk.map(c => ctx.measureText(String(c.word)).width);

    let totalW =
      widths.reduce((a, b) => a + b, 0) +
      spaceW * Math.max(0, chunk.length - 1);

    while (totalW > w * 0.88 && fontSize > 18) {
      fontSize -= 2;
      ctx.font = `900 ${fontSize}px system-ui`;

      spaceW = ctx.measureText(" ").width;
      widths = chunk.map(c => ctx.measureText(String(c.word)).width);

      totalW =
        widths.reduce((a, b) => a + b, 0) +
        spaceW * Math.max(0, chunk.length - 1);
    }

    ctx.textBaseline = "middle";

    const baseY = h * posPct;

    if (shot.speakerName && shot.speakerName !== "Narrator") {
      ctx.font = `800 ${Math.round(fontSize * 0.5)}px system-ui`;
      ctx.textAlign = "center";

      const name = String(shot.speakerName).toUpperCase();
      const tagW = ctx.measureText(name).width + 24;

      ctx.fillStyle = primaryBg;
      ctx.beginPath();
      ctx.roundRect(
        w / 2 - tagW / 2,
        baseY - fontSize * 1.18,
        tagW,
        fontSize * 0.68,
        8
      );
      ctx.fill();

      ctx.fillStyle = primaryTxt;
      ctx.fillText(name, w / 2, baseY - fontSize * 0.84);
    }

    ctx.font = `900 ${fontSize}px system-ui`;

    if (subStyle === "neon" || subStyle === "cinematic") {
      ctx.fillStyle =
        subStyle === "neon"
          ? "rgba(14,18,34,0.82)"
          : "rgba(0,0,0,0.58)";

      ctx.beginPath();
      ctx.roundRect(
        w / 2 - totalW / 2 - 20,
        baseY - fontSize * 0.68,
        totalW + 40,
        fontSize * 1.36,
        14
      );
      ctx.fill();
    }

    let cursorX = w / 2 - totalW / 2;

    chunk.forEach((wd, i) => {
      const globalIdx = chunkStart + i;
      const isActive = globalIdx === activeIdx;
      const isPast = globalIdx < activeIdx;

      ctx.save();

      ctx.translate(cursorX + widths[i] / 2, baseY);

      if (isActive && subStyle === "karaoke") {
        ctx.scale(1.1, 1.1);
      }

      ctx.textAlign = "center";
      ctx.lineWidth = Math.max(5, fontSize * 0.16);
      ctx.strokeStyle = "#08090f";

      ctx.strokeText(String(wd.word), 0, 0);

      ctx.fillStyle = isActive
        ? accent
        : isPast
          ? "#ffffff"
          : "rgba(255,255,255,0.82)";

      if (isActive && subStyle === "neon") {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 16;
      }

      ctx.fillText(String(wd.word), 0, 0);

      ctx.restore();

      cursorX += widths[i] + spaceW;
    });

    ctx.restore();
  }

  // --------------------------------------------------
  // CINEMATIC CAMERA
  // --------------------------------------------------

  function computeCamera(shot, progress, t, w, h) {
    const cam = shot.camera || "medium";
    const motion = shot.cameraMotion || "orbit_25d";

    const e = easeInOut(progress);

    let zoom =
      cam === "wide" ? 0.90 :
      cam === "closeup" ? 1.32 :
      cam === "extreme" ? 1.62 :
      1.06;

    let panX = 0;
    let panY =
      cam === "closeup" ? h * 0.11 :
      cam === "extreme" ? h * 0.21 :
      0;

    let rot = cam === "dutch" ? -0.065 : 0;
    let dollyDelta = 0;

    switch (motion) {
      case "zoom_in":
        zoom += e * 0.16;
        break;

      case "zoom_out":
        zoom += (1 - e) * 0.16;
        break;

      case "dolly_in":
        zoom += e * 0.10;
        dollyDelta = e * 0.20;
        break;

      case "pan_left":
        panX = (0.5 - e) * w * 0.10;
        break;

      case "pan_right":
        panX = (e - 0.5) * w * 0.10;
        break;

      case "orbit_25d":
        panX = Math.sin(t * 0.75) * w * 0.032;
        panY += Math.cos(t * 0.55) * h * 0.012;
        zoom += e * 0.05;
        break;

      case "shake":
        panX = Math.sin(t * 58) * 10;
        panY += Math.cos(t * 49) * 8;
        break;
    }

    return {
      zoom,
      panX,
      panY,
      rot,
      dollyDelta,
      cam
    };
  }

  // --------------------------------------------------
  // MAIN FRAME RENDERER
  // --------------------------------------------------

  function renderFrame(ctx, w, h, t, timeline, project, assets, voiceEnvelopes) {
    ctx.clearRect(0, 0, w, h);

    project = project || {};
    assets = assets || new Map();

    const visuals = getVisuals(project);
    const brand = getBrand(project);
    const characters = getCharacters(project);

    const shots = Array.isArray(timeline?.shots)
      ? timeline.shots
      : [];

    if (!shots.length) {
      drawProceduralBackground(ctx, w, h, project.style, t);
      return;
    }

    const shot =
      shots.find(s => t >= s.start && t < s.end) ||
      shots[shots.length - 1];

    if (!shot) return;

    const duration = Math.max(
      0.1,
      Number(shot.duration || shot.end - shot.start) || 0.1
    );

    const localT = clamp(t - Number(shot.start || 0), 0, duration);
    const progress = clamp(localT / duration, 0, 1);

    const style = shot.sceneStyle || project.style || "romantic";

    if (shot.isEndCard) {
      drawProceduralBackground(ctx, w, h, style, t);
      drawWeatherAndParticles(ctx, w, h, "fireflies", t);

      ctx.save();

      ctx.fillStyle = "rgba(8,10,18,0.68)";
      ctx.fillRect(0, 0, w, h);

      ctx.textAlign = "center";
      ctx.fillStyle = ensureReadableAccent(brand.accent);

      let fSize = Math.round(w * 0.062);
      const txt = String(shot.text || "PART 2 COMING SOON");

      ctx.font = `900 ${fSize}px system-ui`;

      while (ctx.measureText(txt).width > w * 0.86 && fSize > 22) {
        fSize -= 2;
        ctx.font = `900 ${fSize}px system-ui`;
      }

      ctx.lineWidth = Math.max(5, fSize * 0.14);
      ctx.strokeStyle = "#06070c";

      ctx.strokeText(txt, w / 2, h * 0.48);
      ctx.fillText(txt, w / 2, h * 0.48);

      ctx.restore();

      drawColorGradeAndOverlays(ctx, w, h, style, project);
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

    if (
      (shot.sfx === "impact" ||
       shot.sfx === "thunder" ||
       shot.transition === "impact") &&
      localT < 0.45
    ) {
      const mag = (1 - localT / 0.45) * 14;

      ctx.translate(
        Math.sin(t * 95) * mag,
        Math.cos(t * 82) * mag
      );
    }

    if (shot.transition === "whip" && localT < 0.22) {
      ctx.translate((1 - localT / 0.22) * w * 0.35, 0);
    }

    // BACKGROUND

    const bgImg = assets.get(`bg_${shot.sceneId}`);
    const bgZoom = Math.max(
      1.06,
      camState.zoom * 0.96 +
      (visuals.beatCut ? Math.sin(t * 6.28) * 0.008 : 0)
    );

    ctx.save();

    ctx.translate(
      w / 2 + camState.panX * 0.45,
      h / 2 + camState.panY * 0.35
    );

    ctx.scale(bgZoom, bgZoom);

    if (camState.cam === "closeup" || camState.cam === "extreme") {
      ctx.filter =
        camState.cam === "extreme"
          ? "blur(5px) brightness(0.84)"
          : "blur(2.5px) brightness(0.92)";
    }

    if (bgImg) {
      const bw = bgImg.naturalWidth || bgImg.width;
      const bh = bgImg.naturalHeight || bgImg.height;

      if (bw && bh) {
        const sc = Math.max(w / bw, h / bh);

        ctx.drawImage(
          bgImg,
          -bw * sc / 2,
          -bh * sc / 2,
          bw * sc,
          bh * sc
        );
      }
    } else {
      ctx.translate(-w / 2, -h / 2);
      drawProceduralBackground(ctx, w, h, style, t);
    }

    ctx.restore();

    // VOICE

    const env = voiceEnvelopes?.get?.(shot.id) || [];

    const vSpeed = Math.max(
      0.1,
      Number(project.audio?.videoSpeed || 1)
    );

    const envIndex = Math.floor(localT * vSpeed * 30);

    const hasVoiceEnvelope =
      env && env.length > 0;

    const amp = hasVoiceEnvelope
      ? clamp(env[envIndex] ?? 0, 0, 1)
      : 0;

    const rimCol = getRimColor(style);

    const letterboxOff = visuals.letterbox
      ? Math.round(h * 0.055)
      : 0;

    const groundY = h - letterboxOff - h * 0.03;

    const stageItems = [];

    let actorsList =
      Array.isArray(shot.actors) && shot.actors.length
        ? shot.actors
        : null;

    if (!actorsList && shot.characterId) {
      actorsList = [{
        id: shot.characterId,
        x: w < h
          ? (shot.cameraSide === "left" ? 0.46 : 0.54)
          : (shot.cameraSide === "left" ? 0.36 : 0.64),
        z: 1,
        facing: shot.cameraSide === "right" ? "left" : "right",
        mood: shot.mood || "happy",
        action: "talk"
      }];
    }

    let needSpeedLines = shot.transition === "impact";

    if (actorsList) {
      actorsList.forEach((ac, idx) => {
        const char = characters.find(c =>
          c.id === ac.id ||
          String(c.name || "").toLowerCase() ===
          String(ac.id || "").toLowerCase()
        );

        if (!char) return;

        const isSpeaker =
          char.id === shot.characterId ||
          (actorsList.length === 1 &&
           shot.speakerName !== "Narrator");

        const act = ac.action || (isSpeaker ? "talk" : "idle");

        if (
          ["run", "fight", "shock", "angry"].includes(act)
        ) {
          needSpeedLines = true;
        }

        stageItems.push({
          kind: "actor",
          z: clamp(ac.z ?? 1, 0.1, 2),
          idx,
          char,
          ac,
          isSpeaker,
          act
        });
      });
    }

    if (Array.isArray(shot.props)) {
      shot.props.forEach((pr, idx) => {
        stageItems.push({
          kind: "prop",
          z: clamp(pr.z ?? 0.92, 0.1, 2),
          idx,
          pr
        });
      });
    }

    stageItems.sort((a, b) => a.z - b.z);

    stageItems.forEach(item => {
      const zParallax = item.z;

      const depthScale =
        item.z *
        (camState.zoom + camState.dollyDelta * item.z);

      if (item.kind === "prop") {
        const pr = item.pr;

        const startX = Number(pr.x ?? 0.5);
        const endX = pr.toX !== undefined
          ? Number(pr.toX)
          : startX;

        const curX = startX + (endX - startX) * progress;

        const px = w * curX + camState.panX * zParallax;
        const py = h * Number(pr.y ?? 0.88) +
          camState.panY * zParallax;

        const pScale =
          (h / 1080) *
          Number(pr.scale || 1) *
          depthScale;

        if (window.NexoraRig?.drawProp) {
          window.NexoraRig.drawProp(ctx, pr, px, py, pScale, t);
        }

        return;
      }

      const { char, ac, isSpeaker, act } = item;

      const startX = Number(ac.x ?? 0.5);
      const endX = ac.toX !== undefined
        ? Number(ac.toX)
        : startX;

      const curX = startX + (endX - startX) * progress;

      const px = w * curX + camState.panX * zParallax;

      const py =
        groundY +
        (1 - item.z) * (-h * 0.08) +
        camState.panY * zParallax;

      const isBlinking =
        ((t + item.idx * 1.3) % 3.7) > 3.56;

      const moodKey =
        ac.mood || shot.mood || "happy";

      const customImg =
        assets.get(`char_${char.id}_${moodKey}`) ||
        assets.get(`char_${char.id}_happy`);

      if (customImg) {
        const keyed = processSmartChromaKey(
          customImg,
          `${char.id}_${moodKey}`,
          visuals.chromaThreshold ?? 235,
          visuals.chromaFeather ?? 22
        );

        const targetH =
          h * (w < h ? 0.68 : 0.80) * depthScale;

        const sc = targetH / Math.max(1, keyed.height);

        const dw = keyed.width * sc;
        const dh = keyed.height * sc;

        ctx.save();

        ctx.translate(px, py + Math.sin(t * 2.2) * 4);

        if (ac.facing === "left") {
          ctx.scale(-1, 1);
        }

        if (!isSpeaker && actorsList.length > 1) {
          ctx.filter = "brightness(0.72)";
        }

        ctx.shadowColor = rimCol;
        ctx.shadowBlur = 18;

        ctx.drawImage(
          keyed,
          -dw / 2,
          -dh,
          dw,
          dh
        );

        ctx.restore();

      } else if (window.NexoraRig?.drawCharacter) {
        const rigBase =
          (h / 560) * (w < h ? 0.72 : 1.02);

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
          isSpeaking: isSpeaker && hasVoiceEnvelope,
          rimColor: rimCol,
          dim: !isSpeaker && actorsList.length > 1
        });
      }
    });

    // EFFECTS

    if (needSpeedLines) {
      drawMangaSpeedLines(ctx, w, h, t);
    }

    drawWeatherAndParticles(
      ctx,
      w,
      h,
      shot.weather || "none",
      t
    );

    drawColorGradeAndOverlays(
      ctx,
      w,
      h,
      style,
      project
    );

    // HOOK

    if (t < 3 && project.hookText) {
      ctx.save();

      ctx.globalAlpha = Math.max(
        0,
        Math.min(1, t < 2.5 ? 1 : (3 - t) * 2)
      );

      let fSize = Math.round(
        w * (w < h ? 0.05 : 0.036)
      );

      ctx.font = `900 ${fSize}px system-ui`;

      while (
        ctx.measureText(project.hookText).width > w * 0.84 &&
        fSize > 16
      ) {
        fSize -= 2;
        ctx.font = `900 ${fSize}px system-ui`;
      }

      ctx.textAlign = "center";

      const boxW = Math.min(
        w * 0.92,
        ctx.measureText(project.hookText).width + 40
      );

      const boxY = h * 0.11;
      const hookBg = brand.primary || "#ff4d79";

      ctx.fillStyle = hookBg;

      ctx.beginPath();
      ctx.roundRect(
        w / 2 - boxW / 2,
        boxY,
        boxW,
        fSize * 1.7,
        12
      );
      ctx.fill();

      ctx.fillStyle = getContrastTextColor(hookBg);
      ctx.textBaseline = "middle";

      ctx.fillText(
        project.hookText,
        w / 2,
        boxY + fSize * 0.86
      );

      ctx.restore();
    }

    drawKaraokeCaptions(
      ctx,
      w,
      h,
      shot,
      localT,
      project
    );

    // TRANSITIONS

    if (shot.transition === "fade" && localT < 0.35) {
      ctx.fillStyle =
        `rgba(0,0,0,${1 - localT / 0.35})`;

      ctx.fillRect(0, 0, w, h);

    } else if (
      shot.transition === "impact" &&
      localT < 0.22
    ) {
      ctx.fillStyle =
        `rgba(255,255,255,${(1 - localT / 0.22) * 0.85})`;

      ctx.fillRect(0, 0, w, h);
    }

    ctx.restore();
  }

  // --------------------------------------------------
  // THUMBNAIL RENDERER
  // --------------------------------------------------

  function renderThumbnail(canvas, opts, project, assets) {
    if (!canvas) return;

    opts = opts || {};
    project = project || {};
    assets = assets || new Map();

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    if (!w || !h) return;

    const isVert = h > w;
    const visuals = getVisuals(project);
    const brand = getBrand(project);
    const characters = getCharacters(project);

    drawProceduralBackground(
      ctx,
      w,
      h,
      project.style || "romantic",
      1.5
    );

    const scenes = getScenes(project);

    const firstBg = scenes[0]
      ? assets.get(`bg_${scenes[0].id}`)
      : null;

    if (firstBg) {
      const bw = firstBg.naturalWidth || firstBg.width;
      const bh = firstBg.naturalHeight || firstBg.height;

      if (bw && bh) {
        const sc = Math.max(w / bw, h / bh);

        ctx.save();
        ctx.filter = "blur(5px) brightness(0.68) contrast(1.15)";

        ctx.drawImage(
          firstBg,
          (w - bw * sc) / 2,
          (h - bh * sc) / 2,
          bw * sc,
          bh * sc
        );

        ctx.restore();
      }
    }

    const glowX =
      opts.layout === "split" && !isVert
        ? w * 0.28
        : w * 0.50;

    const radG = ctx.createRadialGradient(
      glowX, h * 0.42, 15,
      glowX, h * 0.42,
      Math.max(w, h) * 0.52
    );

    radG.addColorStop(0, brand.primary || "#ff4d79");
    radG.addColorStop(0.55, "rgba(124,92,255,0.25)");
    radG.addColorStop(1, "rgba(0,0,0,0)");

    ctx.fillStyle = radG;
    ctx.fillRect(0, 0, w, h);

    const char =
      characters.find(c => c.id === opts.charId) ||
      characters[0];

    if (char) {
      const mood = opts.mood || "surprised";

      const img =
        assets.get(`char_${char.id}_${mood}`) ||
        assets.get(`char_${char.id}_happy`);

      const cx =
        opts.layout === "split" && !isVert
          ? w * 0.27
          : w * 0.50;

      if (img) {
        const keyed = processSmartChromaKey(
          img,
          `thumb_${char.id}_${mood}`,
          visuals.chromaThreshold ?? 235,
          visuals.chromaFeather ?? 22
        );

        const sc =
          (h * (isVert ? 0.85 : 1.18)) /
          Math.max(1, keyed.height);

        ctx.save();

        ctx.shadowColor = getRimColor(project.style);
        ctx.shadowBlur = 26;

        ctx.drawImage(
          keyed,
          cx - (keyed.width * sc) / 2,
          opts.layout === "poster" ? h * 0.22 : h * 0.04,
          keyed.width * sc,
          keyed.height * sc
        );

        ctx.restore();

      } else if (window.NexoraRig?.drawCharacter) {
        const rigScale =
          (h / 360) * (isVert ? 0.92 : 1.48);

        window.NexoraRig.drawCharacter(ctx, char, {
          x: cx,
          y: h * (isVert ? 1.12 : 1.56),
          scale: rigScale,
          facing: "right",
          mood,
          action:
            mood === "angry"
              ? "angry"
              : mood === "surprised"
                ? "shock"
                : "talk",
          t: 1.2,
          amp: 0.35,
          isBlinking: false,
          isSpeaking: true,
          rimColor: getRimColor(project.style)
        });
      }
    }

    // VIGNETTE

    const vig = ctx.createRadialGradient(
      w / 2, h / 2, Math.min(w, h) * 0.28,
      w / 2, h / 2, Math.max(w, h) * 0.75
    );

    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.72)");

    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    if (opts.layout !== "poster") {
      const scrim = ctx.createLinearGradient(
        0, h * 0.45, 0, h
      );

      scrim.addColorStop(0, "rgba(6,8,14,0)");
      scrim.addColorStop(0.55, "rgba(6,8,14,0.68)");
      scrim.addColorStop(1, "rgba(6,8,14,0.94)");

      ctx.fillStyle = scrim;
      ctx.fillRect(0, h * 0.45, w, h * 0.55);
    }

    // TITLE

    ctx.save();

    const isSplit =
      opts.layout === "split" && !isVert;

    const tx = isSplit ? w * 0.70 : w * 0.50;

    const safeW = isSplit ? w * 0.52 : w * 0.88;
    const safeH = isSplit ? h * 0.68 : h * 0.34;

    const title = String(
      opts.title ||
      project.hookText ||
      project.title ||
      "ANIME STORY"
    ).trim();

    const words = title.toUpperCase()
      .split(/\s+/)
      .slice(0, 8);

    const lines = [];
    let cur = "";

    words.forEach(wd => {
      if (
        (cur + " " + wd).trim().length >
          (isSplit ? 11 : 14) &&
        cur
      ) {
        lines.push(cur);
        cur = wd;
      } else {
        cur = (cur + " " + wd).trim();
      }
    });

    if (cur) lines.push(cur);

    const finalLines = lines.slice(0, 3);

    let fSize = Math.round(
      w * (
        isSplit
          ? 0.082
          : isVert
            ? 0.095
            : 0.088
      )
    );

    const measureBlock = sz => {
      ctx.font = `900 ${sz}px system-ui`;

      return {
        maxW: Math.max(
          ...finalLines.map(line =>
            ctx.measureText(line).width
          )
        ),
        totalH: finalLines.length * sz * 1.12,
        lineH: sz * 1.12
      };
    };

    let m = measureBlock(fSize);

    while (
      (m.maxW > safeW || m.totalH > safeH) &&
      fSize > 24
    ) {
      fSize -= 2;
      m = measureBlock(fSize);
    }

    const blockTopY =
      opts.layout === "poster"
        ? h * 0.14
        : isSplit
          ? (h - m.totalH) / 2 + h * 0.04
          : h - h * 0.06 - m.totalH;

    if (opts.sub && String(opts.sub).trim()) {
      const subTxt = String(opts.sub).trim().toUpperCase();

      const subF = Math.max(16, Math.round(fSize * 0.32));

      ctx.font = `800 ${subF}px system-ui`;

      const bw = Math.min(
        safeW,
        ctx.measureText(subTxt).width + 34
      );

      const bh = subF * 1.75;

      const by = Math.max(
        h * 0.04,
        blockTopY - bh - 16
      );

      const badgeBg = brand.primary || "#ff4d79";

      ctx.fillStyle = badgeBg;

      ctx.beginPath();
      ctx.roundRect(
        tx - bw / 2,
        by,
        bw,
        bh,
        10
      );
      ctx.fill();

      ctx.fillStyle = getContrastTextColor(badgeBg);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      ctx.fillText(subTxt, tx, by + bh / 2);
    }

    ctx.font = `900 ${fSize}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(8, fSize * 0.18);
    ctx.strokeStyle = "#06070c";
    ctx.shadowColor = "rgba(0,0,0,0.85)";
    ctx.shadowBlur = 18;

    const accentCol = ensureReadableAccent(brand.accent);

    finalLines.forEach((ln, idx) => {
      const ly = blockTopY + idx * m.lineH;

      ctx.strokeText(ln, tx, ly);

      ctx.fillStyle =
        idx === 0 ? accentCol : "#ffffff";

      ctx.fillText(ln, tx, ly);
    });

    ctx.restore();
  }

  return {
    clearChromaCache,
    renderFrame,
    renderThumbnail
  };
})();
