window.NexoraRender = (() => {
  const chromaCache = new Map();

  function clearChromaCache() {
    chromaCache.clear();
  }

  function processWhiteChromaKey(img, key, threshold = 235, feather = 22) {
    const cacheKey = `${key}_${threshold}_${feather}`;
    if (chromaCache.has(cacheKey)) return chromaCache.get(cacheKey);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const imgData = ctx.getImageData(0, 0, c.width, c.height);
    const d = imgData.data;
    const low = Math.max(0, threshold - feather);

    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const minC = Math.min(r, g, b);
      const maxC = Math.max(r, g, b);
      const sat = maxC - minC;
      // Detect near-white background pixels
      if (minC >= threshold && sat < 36) {
        d[i + 3] = 0;
      } else if (minC > low && sat < 48) {
        const ratio = (threshold - minC) / Math.max(1, feather);
        const alpha = Math.max(0, Math.min(1, ratio));
        d[i + 3] = Math.round(d[i + 3] * alpha);
        // Subtle edge decontamination
        d[i] = Math.round(r * 0.92);
        d[i + 1] = Math.round(g * 0.92);
        d[i + 2] = Math.round(b * 0.92);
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

    // Subtle anime city skyline silhouette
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
    const sway = Math.sin(t * 1.1) * 0.025;
    ctx.rotate(sway);
    ctx.scale(scale * (1 - breath * 0.4), scale * (1 + breath));

    const skin = char.skinColor || "#fde0cf";
    const hair = char.hairColor || "#1f2238";
    const outfit = char.outfitColor || "#ff4d79";
    const eyeCol = char.eyeColor || "#4f8cff";

    // Back hair
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.ellipse(0, -130, 96, 118, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shoulders / Outfit
    ctx.fillStyle = outfit;
    ctx.beginPath();
    ctx.moveTo(-125, 220);
    ctx.quadraticCurveTo(-115, 35, -38, 15);
    ctx.lineTo(38, 15);
    ctx.quadraticCurveTo(115, 35, 125, 220);
    ctx.closePath();
    ctx.fill();

    // Collar detail
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(-36, 16);
    ctx.lineTo(0, 62);
    ctx.lineTo(36, 16);
    ctx.closePath();
    ctx.fill();

    // Neck
    ctx.fillStyle = skin;
    ctx.fillRect(-20, -45, 40, 66);
    ctx.fillStyle = "rgba(0,0,0,0.12)";
    ctx.beginPath();
    ctx.ellipse(0, -34, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Anime face shape
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.moveTo(-72, -145);
    ctx.quadraticCurveTo(-74, -55, 0, -28);
    ctx.quadraticCurveTo(74, -55, 72, -145);
    ctx.quadraticCurveTo(70, -215, 0, -215);
    ctx.quadraticCurveTo(-70, -215, -72, -145);
    ctx.closePath();
    ctx.fill();

    // Blush (stronger on shy/love/happy)
    if (mood === "shy" || mood === "love" || mood === "happy") {
      ctx.fillStyle = mood === "love" ? "rgba(255, 85, 130, 0.42)" : "rgba(255, 120, 145, 0.28)";
      ctx.beginPath();
      ctx.ellipse(-42, -92, 18, 9, 0, 0, Math.PI * 2);
      ctx.ellipse(42, -92, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Eyes
    [-34, 34].forEach((ex, idx) => {
      const dir = idx === 0 ? -1 : 1;
      if (isBlinking) {
        ctx.strokeStyle = "#1c1c28";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(ex, -116, 16, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.ellipse(ex, -118, 18, mood === "surprised" ? 22 : 16, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = eyeCol;
        ctx.beginPath();
        ctx.ellipse(ex, -116, 12, 13, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#12131c";
        ctx.beginPath();
        ctx.ellipse(ex, -116, 6, 7, 0, 0, Math.PI * 2);
        ctx.fill();

        // Anime eye sparkles
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(ex - 5, -122, 4, 0, Math.PI * 2);
        ctx.arc(ex + 4, -111, 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Upper lash
        ctx.strokeStyle = "#161622";
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.arc(ex, -118, 19, 1.15 * Math.PI, 1.85 * Math.PI);
        ctx.stroke();
      }

      // Eyebrows by mood
      ctx.strokeStyle = hair;
      ctx.lineWidth = 4;
      ctx.beginPath();
      if (mood === "angry") {
        ctx.moveTo(ex - 16 * dir, -148);
        ctx.lineTo(ex + 16 * dir, -138);
      } else if (mood === "sad" || mood === "shy") {
        ctx.moveTo(ex - 16 * dir, -140);
        ctx.lineTo(ex + 16 * dir, -150);
      } else {
        ctx.moveTo(ex - 16, -146);
        ctx.quadraticCurveTo(ex, -153, ex + 16, -146);
      }
      ctx.stroke();
    });

    // Tear drop on sad
    if (mood === "sad") {
      ctx.fillStyle = "rgba(130, 210, 255, 0.85)";
      ctx.beginPath();
      ctx.ellipse(-42, -96 + ((t * 18) % 16), 3.5, 6, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Mouth with lip-sync
    const openH = Math.max(0, Math.min(18, mouthOpenAmt * 22));
    if (openH > 3) {
      ctx.fillStyle = "#7a2334";
      ctx.beginPath();
      ctx.ellipse(0, -64, 12, openH * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ff8fa3";
      ctx.beginPath();
      ctx.ellipse(0, -64 + openH * 0.25, 7, openH * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#5c2b29";
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      if (mood === "happy" || mood === "love") {
        ctx.arc(0, -70, 12, 0.15 * Math.PI, 0.85 * Math.PI);
      } else if (mood === "sad" || mood === "angry") {
        ctx.arc(0, -55, 11, 1.2 * Math.PI, 1.8 * Math.PI);
      } else {
        ctx.moveTo(-10, -65);
        ctx.quadraticCurveTo(0, -62, 10, -65);
      }
      ctx.stroke();
    }

    // Front anime bangs
    ctx.fillStyle = hair;
    ctx.beginPath();
    ctx.moveTo(-84, -145);
    ctx.quadraticCurveTo(-78, -235, 0, -235);
    ctx.quadraticCurveTo(78, -235, 84, -145);
    ctx.lineTo(54, -162);
    ctx.lineTo(34, -126);
    ctx.lineTo(14, -162);
    ctx.lineTo(-4, -122);
    ctx.lineTo(-28, -164);
    ctx.lineTo(-52, -130);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  function drawWeatherAndParticles(ctx, w, h, weather, t) {
    ctx.save();
    // Ambient floating dust / bokeh
    for (let i = 0; i < 18; i++) {
      const px = ((i * 197 + t * (12 + (i % 5) * 4)) % (w + 40)) - 20;
      const py = ((i * 131 + Math.sin(t + i) * 28) % h + h) % h;
      const rad = 2 + (i % 4) * 2.2;
      ctx.fillStyle = `rgba(255, 240, 210, ${0.12 + (i % 3) * 0.07})`;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    if (weather === "rain") {
      ctx.strokeStyle = "rgba(185, 220, 255, 0.42)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 55; i++) {
        const rx = ((i * 89 + t * 240) % (w + 100)) - 50;
        const ry = ((i * 113 + t * 920) % (h + 100)) - 50;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 8, ry + 28);
        ctx.stroke();
      }
    } else if (weather === "petals") {
      ctx.fillStyle = "rgba(255, 175, 204, 0.78)";
      for (let i = 0; i < 24; i++) {
        const px = ((i * 149 + t * 55 + Math.sin(t * 2 + i) * 35) % (w + 40)) - 20;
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
      ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
      for (let i = 0; i < 40; i++) {
        const px = ((i * 107 + Math.sin(t + i) * 24) % w + w) % w;
        const py = ((i * 79 + t * 65) % h + h) % h;
        ctx.beginPath();
        ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === "fireflies") {
      for (let i = 0; i < 20; i++) {
        const px = ((i * 173 + Math.sin(t * 0.8 + i) * 45) % w + w) % w;
        const py = ((i * 127 + Math.cos(t * 0.7 + i) * 40) % h + h) % h;
        const glow = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.5 + i));
        ctx.fillStyle = `rgba(255, 238, 120, ${glow})`;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawColorGradeAndOverlays(ctx, w, h, style, project, t) {
    ctx.save();
    // Light rays from top-left
    const ray = ctx.createRadialGradient(w * 0.15, 0, 10, w * 0.15, 0, h * 0.85);
    ray.addColorStop(0, "rgba(255, 240, 210, 0.16)");
    ray.addColorStop(1, "rgba(255, 240, 210, 0)");
    ctx.fillStyle = ray;
    ctx.fillRect(0, 0, w, h);

    // Mood tint
    if (style === "romantic") {
      ctx.fillStyle = "rgba(255, 110, 140, 0.08)";
      ctx.fillRect(0, 0, w, h);
    } else if (style === "sad") {
      ctx.fillStyle = "rgba(50, 110, 210, 0.13)";
      ctx.fillRect(0, 0, w, h);
    } else if (style === "flashback") {
      ctx.fillStyle = "rgba(180, 130, 60, 0.20)";
      ctx.fillRect(0, 0, w, h);
    } else if (style === "thriller") {
      ctx.fillStyle = "rgba(10, 50, 75, 0.16)";
      ctx.fillRect(0, 0, w, h);
    }

    // Vignette & subtle grain
    if (project.visuals.grain) {
      const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Cinema letterbox
    if (project.visuals.letterbox) {
      const barH = Math.round(h * 0.055);
      ctx.fillStyle = "#040508";
      ctx.fillRect(0, 0, w, barH);
      ctx.fillRect(0, h - barH, w, barH);
    }

    // Watermark
    if (project.brand.watermark) {
      ctx.font = `600 ${Math.round(w * 0.028)}px system-ui, sans-serif`;
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.textAlign = "right";
      ctx.fillText(project.brand.watermark, w - w * 0.04, h * 0.09);
    }
    ctx.restore();
  }

  function drawKaraokeCaptions(ctx, w, h, shot, localT, project) {
    const text = (shot.text || "").trim();
    if (!text) return;
    const subStyle = project.visuals.subStyle || "karaoke";
    const accent = project.brand.accent || "#ffe066";
    const words = shot.words && shot.words.length
      ? shot.words
      : text.split(/\s+/).map((word, idx, arr) => ({
          word,
          start: (idx / arr.length) * shot.duration,
          end: ((idx + 1) / arr.length) * shot.duration,
        }));

    // Group into 4-5 word chunks for Shorts punchiness
    const chunkSize = w < h ? 4 : 7;
    let activeIdx = words.findIndex((wd) => localT >= wd.start && localT <= wd.end);
    if (activeIdx === -1) activeIdx = Math.min(words.length - 1, Math.floor((localT / Math.max(0.1, shot.duration)) * words.length));
    const chunkStart = Math.floor(activeIdx / chunkSize) * chunkSize;
    const chunk = words.slice(chunkStart, chunkStart + chunkSize);

    ctx.save();
    const fontSize = Math.round(w < h ? w * 0.058 : h * 0.055);
    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
    ctx.textBaseline = "middle";

    // Speaker tag
    const baseY = h * (w < h ? 0.78 : 0.84);
    if (shot.speakerName && shot.speakerName !== "Narrator") {
      ctx.font = `800 ${Math.round(fontSize * 0.52)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      const tagW = ctx.measureText(shot.speakerName.toUpperCase()).width + 26;
      ctx.fillStyle = project.brand.primary || "#ff4d79";
      ctx.beginPath();
      ctx.roundRect(w / 2 - tagW / 2, baseY - fontSize * 1.18, tagW, fontSize * 0.72, 8);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(shot.speakerName.toUpperCase(), w / 2, baseY - fontSize * 0.82);
    }

    ctx.font = `900 ${fontSize}px system-ui, -apple-system, sans-serif`;
    const spaceW = ctx.measureText(" ").width;
    const widths = chunk.map((c) => ctx.measureText(c.word).width);
    const totalW = widths.reduce((a, b) => a + b, 0) + spaceW * Math.max(0, chunk.length - 1);

    if (subStyle === "neon" || subStyle === "cinematic") {
      ctx.fillStyle = subStyle === "neon" ? "rgba(14, 18, 34, 0.82)" : "rgba(0, 0, 0, 0.55)";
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
      const cx = cursorX + widths[i] / 2;
      ctx.translate(cx, baseY);
      if (isActive && subStyle === "karaoke") {
        ctx.scale(1.12, 1.12);
      }
      ctx.textAlign = "center";
      ctx.lineWidth = Math.max(5, fontSize * 0.16);
      ctx.strokeStyle = "#08090f";
      ctx.strokeText(wd.word, 0, 0);
      ctx.fillStyle = isActive ? accent : (isPast ? "#ffffff" : "rgba(255,255,255,0.82)");
      if (isActive && subStyle === "neon") {
        ctx.shadowColor = accent;
        ctx.shadowBlur = 16;
      }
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

    // Title / End card shots
    if (shot.isEndCard) {
      drawProceduralBackground(ctx, w, h, project.style, t);
      drawWeatherAndParticles(ctx, w, h, "fireflies", t);
      ctx.save();
      ctx.fillStyle = "rgba(8,10,18,0.62)";
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = "center";
      ctx.fillStyle = project.brand.accent || "#ffe066";
      ctx.font = `900 ${Math.round(w * 0.068)}px system-ui, sans-serif`;
      ctx.fillText(shot.text || "PART 2 COMING SOON", w / 2, h * 0.46);
      if (project.episode) {
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${Math.round(w * 0.036)}px system-ui, sans-serif`;
        ctx.fillText(project.episode, w / 2, h * 0.56);
      }
      ctx.restore();
      drawColorGradeAndOverlays(ctx, w, h, project.style, project, t);
      return;
    }

    ctx.save();
    // Impact camera shake
    if ((shot.sfx === "impact" || shot.sfx === "thunder" || shot.transition === "impact") && localT < 0.45) {
      const mag = (1 - localT / 0.45) * 14;
      ctx.translate(Math.sin(t * 95) * mag, Math.cos(t * 82) * mag);
    }

    // Whip pan transition
    if (shot.transition === "whip" && localT < 0.22) {
      const p = 1 - localT / 0.22;
      ctx.translate(p * w * 0.35, 0);
    }

    // 1. Background layer with slow Ken Burns zoom + parallax
    const bgImg = assets.get(`bg_${shot.sceneId}`);
    const kbZoom = 1.04 + progress * 0.09 + (project.visuals.beatCut ? Math.sin(t * 6.28) * 0.008 : 0);
    const panX = (shot.cameraSide === "left" ? -18 : shot.cameraSide === "right" ? 18 : 0) * (0.5 + progress * 0.5);

    ctx.save();
    ctx.translate(w / 2 + panX, h / 2);
    ctx.scale(kbZoom, kbZoom);
    if (bgImg) {
      const scale = Math.max(w / bgImg.width, h / bgImg.height);
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      ctx.drawImage(bgImg, -dw / 2, -dh / 2, dw, dh);
    } else {
      ctx.translate(-w / 2, -h / 2);
      drawProceduralBackground(ctx, w, h, shot.sceneStyle || project.style, t);
    }
    ctx.restore();

    // 2. Character layer (Shot/Reverse-Shot framing in 9:16)
    const char = project.characters.find((c) => c.id === shot.characterId);
    if (char) {
      const env = voiceEnvelopes.get(shot.id) || [];
      const envIdx = Math.floor(localT * 30);
      const amp = env[envIdx] ?? (localT < shot.duration * 0.85 ? Math.abs(Math.sin(t * 14)) * 0.5 : 0);
      const isTalking = amp > 0.16;
      const isBlinking = (t % 3.8) > 3.66;

      const moodImg = assets.get(`char_${char.id}_${shot.mood}`) || assets.get(`char_${char.id}_happy`);
      const blinkImg = assets.get(`char_${char.id}_eyes_closed`);
      const mouthImg = assets.get(`char_${char.id}_mouth_open`);

      let activeImg = moodImg;
      if (isBlinking && blinkImg) activeImg = blinkImg;
      else if (isTalking && mouthImg) activeImg = mouthImg;

      const charX = w < h
        ? w * (shot.cameraSide === "left" ? 0.46 : shot.cameraSide === "right" ? 0.54 : 0.5)
        : w * (shot.cameraSide === "left" ? 0.34 : shot.cameraSide === "right" ? 0.66 : 0.5);
      const charY = h * (w < h ? 0.63 : 0.68);
      const breathY = Math.sin(t * 2.3) * 5;
      const swayAng = Math.sin(t * 1.15) * 0.018;

      if (activeImg) {
        const keyed = processWhiteChromaKey(
          activeImg,
          `${char.id}_${activeImg.src.slice(0, 32)}_${shot.mood}_${isBlinking}_${isTalking}`,
          project.visuals.chromaThreshold,
          project.visuals.chromaFeather
        );
        const targetH = h * (w < h ? 0.64 : 0.78);
        const scale = targetH / Math.max(1, keyed.height);
        const dw = keyed.width * scale;
        const dh = keyed.height * scale;

        ctx.save();
        ctx.translate(charX, charY + breathY);
        ctx.rotate(swayAng);
        if (shot.cameraSide === "right" && w < h) ctx.scale(-1, 1);
        ctx.drawImage(keyed, -dw / 2, -dh * 0.62, dw, dh);
        ctx.restore();
      } else {
        const vecScale = (h / 1280) * (w < h ? 1.55 : 1.75);
        drawVectorAnimeCharacter(ctx, char, charX, charY + breathY, vecScale, shot.mood, t, amp, isBlinking);
      }
    }

    // 3. Weather + Particles
    drawWeatherAndParticles(ctx, w, h, shot.weather || "none", t);

    // 4. Color Grade, Rays, Vignette, Letterbox
    drawColorGradeAndOverlays(ctx, w, h, shot.sceneStyle || project.style, project, t);

    // 5. Hook Banner in first 3 seconds
    if (t < 3.0 && project.hookText) {
      const alpha = t < 2.5 ? 1 : (3.0 - t) * 2;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const fSize = Math.round(w * (w < h ? 0.052 : 0.036));
      ctx.font = `900 ${fSize}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      const boxW = Math.min(w * 0.9, ctx.measureText(project.hookText).width + 44);
      const boxY = h * 0.12;
      ctx.fillStyle = project.brand.primary || "#ff4d79";
      ctx.beginPath();
      ctx.roundRect(w / 2 - boxW / 2, boxY, boxW, fSize * 1.7, 12);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(project.hookText, w / 2, boxY + fSize * 0.86);
      ctx.restore();
    }

    // 6. Karaoke Captions
    drawKaraokeCaptions(ctx, w, h, shot, localT, project);

    // 7. Transitions (fade / dissolve / impact flash)
    if (shot.transition === "fade" && localT < 0.35) {
      ctx.fillStyle = `rgba(0,0,0,${1 - localT / 0.35})`;
      ctx.fillRect(0, 0, w, h);
    } else if (shot.transition === "impact" && localT < 0.22) {
      ctx.fillStyle = `rgba(255,255,255,${(1 - localT / 0.22) * 0.85})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  function renderThumbnail(canvas, opts, project, assets) {
    const ctx = canvas.getContext("2d");
    const w = canvas.width, h = canvas.height;
    drawProceduralBackground(ctx, w, h, project.style, 1.5);

    const firstBg = project.scenes[0] ? assets.get(`bg_${project.scenes[0].id}`) : null;
    if (firstBg) {
      const sc = Math.max(w / firstBg.width, h / firstBg.height);
      ctx.save();
      ctx.filter = "blur(4px) brightness(0.75)";
      ctx.drawImage(firstBg, (w - firstBg.width * sc) / 2, (h - firstBg.height * sc) / 2, firstBg.width * sc, firstBg.height * sc);
      ctx.restore();
    }

    // Glow behind character
    const glowX = opts.layout === "split" ? w * 0.30 : w * 0.50;
    const glowY = h * 0.45;
    const radG = ctx.createRadialGradient(glowX, glowY, 20, glowX, glowY, Math.max(w, h) * 0.55);
    radG.addColorStop(0, project.brand.primary || "#ff4d79");
    radG.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = radG;
    ctx.fillRect(0, 0, w, h);

    // Character close-up
    const char = project.characters.find((c) => c.id === opts.charId) || project.characters[0];
    if (char) {
      const img = assets.get(`char_${char.id}_${opts.mood}`) || assets.get(`char_${char.id}_happy`);
      const cx = opts.layout === "split" ? w * 0.28 : w * 0.5;
      const cy = opts.layout === "closeup" ? h * 0.62 : h * 0.58;
      if (img) {
        const keyed = processWhiteChromaKey(img, `thumb_${char.id}_${opts.mood}`, project.visuals.chromaThreshold, project.visuals.chromaFeather);
        const sc = (h * 0.92) / Math.max(1, keyed.height);
        ctx.drawImage(keyed, cx - (keyed.width * sc) / 2, cy - (keyed.height * sc) * 0.55, keyed.width * sc, keyed.height * sc);
      } else {
        drawVectorAnimeCharacter(ctx, char, cx, cy + h * 0.12, (h / 720) * 1.45, opts.mood, 1.0, 0.2, false);
      }
    }

    // Heavy vignette
    const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.22, w / 2, h / 2, Math.max(w, h) * 0.72);
    vig.addColorStop(0, "rgba(0,0,0,0)");
    vig.addColorStop(1, "rgba(0,0,0,0.78)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Headline text
    ctx.save();
    const tx = opts.layout === "split" ? w * 0.68 : w * 0.5;
    const ty = opts.layout === "split" ? h * 0.46 : (opts.layout === "poster" ? h * 0.18 : h * 0.78);
    const fSize = Math.round(w * (opts.layout === "split" ? 0.068 : 0.082));
    ctx.font = `900 ${fSize}px system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.lineWidth = Math.max(8, fSize * 0.18);
    ctx.strokeStyle = "#08090f";
    ctx.shadowColor = project.brand.primary || "#ff4d79";
    ctx.shadowBlur = 24;

    const words = (opts.title || "ANIME STORY").toUpperCase().split(/\s+/);
    const lines = [];
    let cur = "";
    words.forEach((wd) => {
      if ((cur + " " + wd).trim().length > 14 && cur) { lines.push(cur); cur = wd; }
      else cur = (cur + " " + wd).trim();
    });
    if (cur) lines.push(cur);

    lines.forEach((ln, idx) => {
      const ly = ty + idx * (fSize * 1.08);
      ctx.strokeText(ln, tx, ly);
      ctx.fillStyle = idx === 0 ? (project.brand.accent || "#ffe066") : "#ffffff";
      ctx.fillText(ln, tx, ly);
    });

    if (opts.sub) {
      const subF = Math.round(fSize * 0.36);
      ctx.font = `800 ${subF}px system-ui, sans-serif`;
      const bw = ctx.measureText(opts.sub).width + 36;
      const by = ty - fSize * 1.15;
      ctx.shadowBlur = 0;
      ctx.fillStyle = project.brand.primary || "#ff4d79";
      ctx.beginPath();
      ctx.roundRect(tx - bw / 2, by, bw, subF * 1.7, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.textBaseline = "middle";
      ctx.fillText(opts.sub, tx, by + subF * 0.85);
    }
    ctx.restore();
  }

  return {
    clearChromaCache,
    renderFrame,
    renderThumbnail,
  };
})();
