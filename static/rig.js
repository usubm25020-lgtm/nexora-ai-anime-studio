window.NexoraRig = (() => {
  function shadeColor(hex, pct) {
    const c = (hex || "#4f8cff").replace("#", "");
    if (c.length !== 6) return hex || "#4f8cff";
    const num = parseInt(c, 16);
    const r = Math.max(0, Math.min(255, ((num >> 16) & 255) + pct));
    const g = Math.max(0, Math.min(255, ((num >> 8) & 255) + pct));
    const b = Math.max(0, Math.min(255, (num & 255) + pct));
    return `rgb(${r},${g},${b})`;
  }

  function drawLimbSegment(ctx, x1, y1, x2, y2, w1, w2, fill, stroke = "#141622") {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    ctx.save();
    ctx.fillStyle = fill;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
    ctx.lineTo(x2 + nx * w2, y2 + ny * w2);
    ctx.arc(x2, y2, w2, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.lineTo(x1 - nx * w1, y1 - ny * w1);
    ctx.arc(x1, y1, w1, Math.atan2(-ny, -nx), Math.atan2(ny, nx), false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function computePose(action, t, amp) {
    const s = Math.sin(t * 2.5);
    const fast = Math.sin(t * 8.0);
    const run = Math.sin(t * 13.0);
    const talkWave = Math.sin(t * 6.5) * Math.min(1, amp * 1.8);

    const p = {
      bobY: s * 2.5,
      bodyLean: Math.sin(t * 1.2) * 0.025,
      headTilt: Math.sin(t * 1.4) * 0.03,
      headTurn: Math.sin(t * 0.9) * 0.14,
      lShoulder: 0.22, lElbow: 0.18,
      rShoulder: -0.22, rElbow: -0.18,
      lHip: 0.06, lKnee: 0.04,
      rHip: -0.06, rKnee: -0.04,
      aura: false,
      tremble: 0,
    };

    if (action === "talk") {
      p.headTilt = talkWave * 0.06;
      p.rShoulder = -0.55 - talkWave * 0.35;
      p.rElbow = -0.85 - talkWave * 0.25;
      p.lShoulder = 0.28 + talkWave * 0.15;
      p.lElbow = 0.35;
    } else if (action === "walk") {
      p.bobY = Math.abs(fast) * -7;
      p.bodyLean = 0.06;
      p.lHip = fast * 0.42;
      p.lKnee = Math.max(0, -fast * 0.5);
      p.rHip = -fast * 0.42;
      p.rKnee = Math.max(0, fast * 0.5);
      p.lShoulder = -fast * 0.38;
      p.lElbow = -0.25;
      p.rShoulder = fast * 0.38;
      p.rElbow = -0.25;
    } else if (action === "run") {
      p.bobY = Math.abs(run) * -13;
      p.bodyLean = 0.24;
      p.lHip = run * 0.72;
      p.lKnee = Math.max(0.1, -run * 0.95);
      p.rHip = -run * 0.72;
      p.rKnee = Math.max(0.1, run * 0.95);
      p.lShoulder = -run * 0.75;
      p.lElbow = -1.1;
      p.rShoulder = run * 0.75;
      p.rElbow = -1.1;
    } else if (action === "point") {
      p.bodyLean = 0.09;
      p.rShoulder = -1.45;
      p.rElbow = -0.08;
      p.lShoulder = 0.35;
      p.lElbow = 0.45;
    } else if (action === "angry" || action === "shout") {
      p.tremble = 1.8;
      p.bodyLean = 0.10;
      p.lShoulder = 0.78; p.lElbow = 1.15;
      p.rShoulder = -0.78; p.rElbow = -1.15;
      p.lHip = 0.14; p.rHip = -0.14;
      p.aura = true;
    } else if (action === "fight" || action === "power") {
      p.bobY = Math.sin(t * 4.5) * 4;
      p.bodyLean = 0.14;
      p.lShoulder = 0.95; p.lElbow = 1.25;
      p.rShoulder = -1.15; p.rElbow = -0.65;
      p.lHip = 0.28; p.lKnee = 0.26;
      p.rHip = -0.26; p.rKnee = 0.24;
      p.aura = true;
    } else if (action === "cry") {
      p.tremble = 1.3;
      p.bodyLean = 0.12;
      p.headTilt = 0.18;
      p.lShoulder = 0.65; p.lElbow = 1.55;
      p.rShoulder = -0.65; p.rElbow = -1.55;
    } else if (action === "shy" || action === "blush") {
      p.headTilt = 0.10;
      p.lShoulder = 0.32; p.lElbow = 0.75;
      p.rShoulder = -0.32; p.rElbow = -0.75;
      p.lHip = -0.06; p.rHip = 0.06;
    } else if (action === "shock") {
      p.bobY = -6 + Math.sin(t * 16) * 2;
      p.bodyLean = -0.10;
      p.lShoulder = 1.15; p.lElbow = 1.05;
      p.rShoulder = -1.15; p.rElbow = -1.05;
      p.tremble = 2.2;
    } else if (action === "phone") {
      p.rShoulder = -0.85; p.rElbow = -1.55;
      p.lShoulder = 0.25; p.lElbow = 0.35;
      p.headTilt = -0.06;
    } else if (action === "sit") {
      p.bobY = 58;
      p.lHip = 1.25; p.lKnee = -1.25;
      p.rHip = 1.15; p.rKnee = -1.15;
      p.lShoulder = 0.25; p.lElbow = 0.45;
      p.rShoulder = -0.25; p.rElbow = -0.45;
    } else if (action === "hug") {
      p.bodyLean = 0.10;
      p.lShoulder = 1.05; p.lElbow = 0.55;
      p.rShoulder = -1.05; p.rElbow = -0.55;
    }
    return p;
  }

  function drawAnimeAura(ctx, color, t) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const pulse = 1 + Math.sin(t * 8 + i * 2) * 0.08;
      const g = ctx.createRadialGradient(0, -140, 20, 0, -140, (145 + i * 35) * pulse);
      g.addColorStop(0, color || "rgba(0, 212, 255, 0.38)");
      g.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -140, 115 * pulse, 210 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHairBack(ctx, style, color, isFemale, sway) {
    ctx.save();
    ctx.fillStyle = shadeColor(color, -18);
    ctx.strokeStyle = "#10121c";
    ctx.lineWidth = 2.6;

    if (style === "long" || (!style && isFemale)) {
      ctx.beginPath();
      ctx.moveTo(-48, -32);
      ctx.quadraticCurveTo(-68 + sway * 16, 48, -52 + sway * 26, 132);
      ctx.lineTo(-18 + sway * 20, 118);
      ctx.lineTo(0 + sway * 18, 138);
      ctx.lineTo(24 + sway * 20, 118);
      ctx.lineTo(54 + sway * 26, 132);
      ctx.quadraticCurveTo(68 + sway * 16, 48, 48, -32);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (style === "ponytail") {
      ctx.beginPath();
      ctx.moveTo(24, -44);
      ctx.quadraticCurveTo(78 + sway * 18, -16, 62 + sway * 28, 72);
      ctx.quadraticCurveTo(36 + sway * 16, 48, 22, -16);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else if (style === "bob") {
      ctx.beginPath();
      ctx.moveTo(-48, -28);
      ctx.quadraticCurveTo(-60, 18, -42, 42);
      ctx.lineTo(42, 42);
      ctx.quadraticCurveTo(60, 18, 48, -28);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, -24, 52, 46, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }

  function drawHairFront(ctx, style, color, headTurn, sway) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#10121c";
    ctx.lineWidth = 2.6;
    const ox = headTurn * 10;

    ctx.beginPath();
    if (style === "spiky" || style === "messy") {
      ctx.moveTo(-50 + ox, -18);
      ctx.lineTo(-60 + ox, -46);
      ctx.lineTo(-36 + ox, -52);
      ctx.lineTo(-42 + ox, -78);
      ctx.lineTo(-10 + ox, -64);
      ctx.lineTo(6 + ox, -84);
      ctx.lineTo(24 + ox, -62);
      ctx.lineTo(52 + ox, -72);
      ctx.lineTo(46 + ox, -46);
      ctx.lineTo(58 + ox, -26);
      ctx.lineTo(44 + ox, -8);
      ctx.lineTo(30 + ox + sway * 4, -28);
      ctx.lineTo(14 + ox + sway * 5, -4);
      ctx.lineTo(-2 + ox + sway * 4, -26);
      ctx.lineTo(-18 + ox + sway * 5, -2);
      ctx.lineTo(-34 + ox + sway * 4, -24);
      ctx.closePath();
    } else if (style === "slick") {
      ctx.moveTo(-48 + ox, -14);
      ctx.quadraticCurveTo(-50 + ox, -72, 2 + ox, -72);
      ctx.quadraticCurveTo(50 + ox, -70, 48 + ox, -14);
      ctx.quadraticCurveTo(18 + ox, -38, -48 + ox, -14);
      ctx.closePath();
    } else {
      // Classic sleek anime bangs
      ctx.moveTo(-50 + ox, -10);
      ctx.quadraticCurveTo(-52 + ox, -74, 0 + ox, -74);
      ctx.quadraticCurveTo(52 + ox, -74, 50 + ox, -10);
      ctx.lineTo(38 + ox, -24);
      ctx.lineTo(26 + ox + sway * 3, -6);
      ctx.lineTo(12 + ox, -28);
      ctx.lineTo(-2 + ox + sway * 3, -4);
      ctx.lineTo(-18 + ox, -28);
      ctx.lineTo(-32 + ox + sway * 3, -8);
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    // Anime hair shine band
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ox, -36, 30, 1.18 * Math.PI, 1.82 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  function drawReactionVfx(ctx, mood, action, t) {
    ctx.save();
    if (mood === "angry" || action === "angry") {
      // Anime anger vein icon
      ctx.strokeStyle = "#ff3b5c";
      ctx.lineWidth = 3.5;
      ctx.translate(44, -56);
      ctx.beginPath();
      ctx.moveTo(-8, -8); ctx.quadraticCurveTo(-2, -2, -8, 4);
      ctx.moveTo(8, -8); ctx.quadraticCurveTo(2, -2, 8, 4);
      ctx.moveTo(-4, -12); ctx.quadraticCurveTo(0, -4, 4, -12);
      ctx.moveTo(-4, 8); ctx.quadraticCurveTo(0, 0, 4, 8);
      ctx.stroke();
    } else if (mood === "surprised" || action === "shock") {
      // Exclamation mark + sweat drop
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#10121c";
      ctx.lineWidth = 2.5;
      ctx.font = "900 34px system-ui, sans-serif";
      ctx.strokeText("!", 48, -48 + Math.sin(t * 14) * 3);
      ctx.fillText("!", 48, -48 + Math.sin(t * 14) * 3);
    } else if (mood === "love") {
      ctx.fillStyle = "#ff4d79";
      const hy = -68 - ((t * 22) % 24);
      ctx.font = "900 24px system-ui, sans-serif";
      ctx.fillText("♥", 40, hy);
    }
    ctx.restore();
  }

  function drawCharacter(ctx, char, opts) {
    const {
      x, y, scale = 1, facing = "right", mood = "happy", action = "idle",
      t = 0, amp = 0, isBlinking = false, isSpeaking = false,
      rimColor = "rgba(255,148,120,0.6)", dim = false
    } = opts;

    const isFemale = (char.gender || "female").toLowerCase() === "female";
    const skin = char.skinColor || "#fde0cf";
    const hair = char.hairColor || "#1f2238";
    const outfit = char.outfitColor || "#ff4d79";
    const accent = char.accentColor || "#ffe066";
    const pants = char.pantsColor || "#1e2438";
    const eyeCol = char.eyeColor || "#4f8cff";
    const hairStyle = char.hairStyle || (isFemale ? "long" : "spiky");
    const outfitType = char.outfit || (isFemale ? "school" : "jacket");
    const accessory = char.accessory || "none";

    const pose = computePose(action, t, amp);
    const dir = facing === "left" ? -1 : 1;
    const trembleX = pose.tremble ? Math.sin(t * 65) * pose.tremble : 0;
    const sway = Math.sin(t * 2.1);

    ctx.save();
    ctx.translate(x + trembleX, y);
    ctx.scale(scale * dir, scale);

    if (dim) ctx.filter = "brightness(0.72)";

    // Ground contact shadow
    ctx.fillStyle = "rgba(0,0,0,0.42)";
    ctx.beginPath();
    ctx.ellipse(0, 4, 62, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shonen power / anger aura
    if (pose.aura || accessory === "aura") {
      drawAnimeAura(ctx, rimColor, t);
    }

    // Subtle rim light
    ctx.shadowColor = isSpeaking ? rimColor : "rgba(0,0,0,0.45)";
    ctx.shadowBlur = isSpeaking ? 18 : 8;

    // Root pelvis position (feet touch y = 0)
    const hipY = -168 + pose.bobY;

    // ---- LEGS (Thigh + Calf + Shoe) ----
    const drawLeg = (side, hipAng, kneeAng, shade) => {
      const hx = side * (isFemale ? 15 : 18);
      const thighLen = 78;
      const calfLen = 78;
      const kx = hx + Math.sin(hipAng) * thighLen;
      const ky = hipY + Math.cos(hipAng) * thighLen;
      const fx = kx + Math.sin(hipAng + kneeAng) * calfLen;
      const fy = ky + Math.cos(hipAng + kneeAng) * calfLen;

      const legColor = (outfitType === "school" && isFemale) || outfitType === "saree"
        ? (outfitType === "saree" ? outfit : skin)
        : shadeColor(pants, shade);

      drawLimbSegment(ctx, hx, hipY, kx, ky, 15, 11, legColor);
      drawLimbSegment(ctx, kx, ky, fx, fy, 10.5, 7.5, outfitType === "school" && isFemale ? "#f4f6ff" : legColor);

      // Anime Shoe
      ctx.save();
      ctx.translate(fx, fy);
      ctx.fillStyle = "#191d2b";
      ctx.strokeStyle = "#0b0d14";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-10, -4, 28, 14, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = accent;
      ctx.fillRect(-6, 5, 22, 3);
      ctx.restore();
    };

    // Back leg first
    drawLeg(-1, pose.lHip, pose.lKnee, -14);
    drawLeg(1, pose.rHip, pose.rKnee, 0);

    // ---- TORSO & UPPER BODY ----
    ctx.save();
    ctx.translate(0, hipY);
    ctx.rotate(pose.bodyLean);

    const shoulderY = -112;
    const shoulderW = isFemale ? 30 : 38;

    // Helper for arms (Upper arm + Forearm + Hand)
    const drawArm = (side, shAng, elAng, shade) => {
      const sx = side * shoulderW;
      const sy = shoulderY + 6;
      const uLen = 54;
      const fLen = 52;
      const ex = sx + Math.sin(shAng) * uLen;
      const ey = sy + Math.cos(shAng) * uLen;
      const hx = ex + Math.sin(shAng + elAng) * fLen;
      const hy = ey + Math.cos(shAng + elAng) * fLen;

      const sleeveCol = shadeColor(outfit, shade);
      drawLimbSegment(ctx, sx, sy, ex, ey, 11, 9, sleeveCol);
      drawLimbSegment(ctx, ex, ey, hx, hy, 8.5, 6.5, outfitType === "casual" ? skin : sleeveCol);

      // Hand
      ctx.fillStyle = skin;
      ctx.strokeStyle = "#141622";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(hx, hy, 8, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();

      // Smartphone prop in hand when action === "phone"
      if (action === "phone" && side === 1) {
        ctx.save();
        ctx.translate(hx + 2, hy - 4);
        ctx.rotate(-0.35);
        ctx.fillStyle = "#111622";
        ctx.strokeStyle = "#00e5ff";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.roundRect(-7, -14, 14, 24, 3); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    };

    // Back Arm
    drawArm(-1, pose.lShoulder, pose.lElbow, -16);

    // Torso / Outfit Body
    ctx.save();
    ctx.fillStyle = outfit;
    ctx.strokeStyle = "#121521";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (isFemale) {
      ctx.moveTo(-shoulderW, shoulderY);
      ctx.lineTo(shoulderW, shoulderY);
      ctx.quadraticCurveTo(22, -45, 28, 6);
      ctx.lineTo(-28, 6);
      ctx.quadraticCurveTo(-22, -45, -shoulderW, shoulderY);
    } else {
      ctx.moveTo(-shoulderW, shoulderY);
      ctx.lineTo(shoulderW, shoulderY);
      ctx.lineTo(28, 4);
      ctx.lineTo(-28, 4);
    }
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // Outfit Details (Jacket zipper / School tie / Hoodie / Saree / Suit)
    if (outfitType === "jacket" || outfitType === "suit") {
      ctx.fillStyle = "#f4f6ff";
      ctx.beginPath();
      ctx.moveTo(-12, shoulderY); ctx.lineTo(12, shoulderY); ctx.lineTo(0, shoulderY + 46); ctx.closePath();
      ctx.fill();
      if (outfitType === "suit") {
        ctx.fillStyle = accent;
        ctx.beginPath(); ctx.moveTo(-4, shoulderY + 6); ctx.lineTo(4, shoulderY + 6); ctx.lineTo(6, shoulderY + 52); ctx.lineTo(0, shoulderY + 60); ctx.lineTo(-6, shoulderY + 52); ctx.closePath(); ctx.fill();
      }
    } else if (outfitType === "school") {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.moveTo(-18, shoulderY); ctx.lineTo(0, shoulderY + 34); ctx.lineTo(18, shoulderY); ctx.closePath(); ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath(); ctx.arc(0, shoulderY + 28, 7, 0, Math.PI * 2); ctx.fill();
      if (isFemale) {
        // Pleated anime skirt
        ctx.fillStyle = pants;
        ctx.beginPath();
        ctx.moveTo(-28, -4); ctx.lineTo(28, -4); ctx.lineTo(44, 52); ctx.lineTo(-44, 52); ctx.closePath();
        ctx.fill(); ctx.stroke();
      }
    } else if (outfitType === "saree") {
      // Diagonal saree pallu drape
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-shoulderW + 4, shoulderY); ctx.lineTo(-6, shoulderY); ctx.lineTo(30, 12); ctx.lineTo(12, 16); ctx.closePath();
      ctx.fill();
      ctx.fillStyle = outfit;
      ctx.beginPath(); ctx.moveTo(-28, 0); ctx.lineTo(28, 0); ctx.lineTo(38, 130); ctx.lineTo(-38, 130); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (outfitType === "hoodie") {
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-8, shoulderY + 10); ctx.lineTo(-8, shoulderY + 44); ctx.moveTo(8, shoulderY + 10); ctx.lineTo(8, shoulderY + 44); ctx.stroke();
    }

    // Scarf accessory
    if (accessory === "scarf") {
      ctx.fillStyle = accent;
      ctx.strokeStyle = "#121521"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(-24, shoulderY - 8, 48, 18, 8); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(6, shoulderY + 4, 14, 48 + sway * 4, 5); ctx.fill(); ctx.stroke();
    }
    ctx.restore();

    // ---- NECK & 2.5D ARTICULATED HEAD ----
    ctx.save();
    ctx.translate(0, shoulderY - 6);
    ctx.rotate(pose.headTilt);

    // Neck
    ctx.fillStyle = skin;
    ctx.strokeStyle = "#121521"; ctx.lineWidth = 2.2;
    ctx.fillRect(-10, -20, 20, 26);
    ctx.fillStyle = "rgba(0,0,0,0.14)";
    ctx.beginPath(); ctx.ellipse(0, -14, 11, 6, 0, 0, Math.PI * 2); ctx.fill();

    // Head group centered at (0, -48)
    ctx.translate(0, -48);
    drawHairBack(ctx, hairStyle, hair, isFemale, sway);

    // Head Oval
    ctx.fillStyle = skin;
    ctx.strokeStyle = "#121521";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-42, -16);
    ctx.quadraticCurveTo(-42, 32, 0, 44);
    ctx.quadraticCurveTo(42, 32, 42, -16);
    ctx.quadraticCurveTo(42, -56, 0, -56);
    ctx.quadraticCurveTo(-42, -56, -42, -16);
    ctx.closePath();
    ctx.fill(); ctx.stroke();

    // 2.5D Face Feature Offset (simulates head turn depth)
    const fx = pose.headTurn * 14;

    // Blush
    if (mood === "shy" || mood === "love" || mood === "happy" || action === "shy") {
      ctx.fillStyle = mood === "love" ? "rgba(255, 75, 120, 0.45)" : "rgba(255, 115, 145, 0.30)";
      ctx.beginPath();
      ctx.ellipse(-20 + fx, 8, 10, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(20 + fx, 8, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expressive Anime Eyes
    [-18, 18].forEach((ex, idx) => {
      const cx = ex + fx;
      const eDir = idx === 0 ? -1 : 1;
      if (isBlinking) {
        ctx.strokeStyle = "#161824"; ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.arc(cx, -2, 10, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      } else {
        const eh = mood === "surprised" || action === "shock" ? 13 : (isFemale ? 11.5 : 9.5);
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.ellipse(cx, -3, 11, eh, 0, 0, Math.PI * 2); ctx.fill();

        // Iris
        ctx.fillStyle = eyeCol;
        ctx.beginPath(); ctx.ellipse(cx + pose.headTurn * 3, -2, 7.2, eh * 0.78, 0, 0, Math.PI * 2); ctx.fill();

        // Pupil
        ctx.fillStyle = "#10121a";
        ctx.beginPath(); ctx.ellipse(cx + pose.headTurn * 3, -2, 3.6, eh * 0.42, 0, 0, Math.PI * 2); ctx.fill();

        // Anime eye sparkles
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(cx - 3, -6, 2.8, 0, Math.PI * 2);
        ctx.arc(cx + 3, 1, 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Upper lash
        ctx.strokeStyle = "#11131e"; ctx.lineWidth = isFemale ? 3.8 : 3.2;
        ctx.beginPath(); ctx.arc(cx, -3, 11.5, 1.12 * Math.PI, 1.88 * Math.PI); ctx.stroke();
      }

      // Eyebrows
      ctx.strokeStyle = hair; ctx.lineWidth = 3;
      ctx.beginPath();
      if (mood === "angry" || action === "angry" || action === "fight") {
        ctx.moveTo(cx - 10 * eDir, -20); ctx.lineTo(cx + 10 * eDir, -14);
      } else if (mood === "sad" || action === "cry" || mood === "shy") {
        ctx.moveTo(cx - 10 * eDir, -14); ctx.lineTo(cx + 10 * eDir, -21);
      } else {
        ctx.moveTo(cx - 10, -18); ctx.quadraticCurveTo(cx, -23, cx + 10, -18);
      }
      ctx.stroke();
    });

    // Tears
    if (mood === "sad" || action === "cry") {
      ctx.fillStyle = "rgba(130, 215, 255, 0.88)";
      const drop = (t * 22) % 18;
      ctx.beginPath();
      ctx.ellipse(-22 + fx, 8 + drop, 2.6, 5, 0, 0, Math.PI * 2);
      ctx.ellipse(22 + fx, 10 + ((drop + 8) % 18), 2.6, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Glasses accessory
    if (accessory === "glasses") {
      ctx.strokeStyle = "#222638"; ctx.lineWidth = 2.4;
      ctx.strokeRect(-30 + fx, -12, 22, 16);
      ctx.strokeRect(8 + fx, -12, 22, 16);
      ctx.beginPath(); ctx.moveTo(-8 + fx, -4); ctx.lineTo(8 + fx, -4); ctx.stroke();
    }

    // Nose
    ctx.strokeStyle = "rgba(120, 75, 65, 0.5)"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(fx, 4); ctx.lineTo(fx + 2, 11); ctx.stroke();

    // Mouth with Audio Lip-Sync
    const openH = Math.max(0, Math.min(13, amp * 18));
    if (openH > 2.4) {
      ctx.fillStyle = "#7a1f32";
      ctx.strokeStyle = "#161622"; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.ellipse(fx, 23, 8.5, openH * 0.62, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ff8fa3";
      ctx.beginPath(); ctx.ellipse(fx, 23 + openH * 0.2, 4.5, openH * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = "#4d2323"; ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (mood === "happy" || mood === "love") ctx.arc(fx, 20, 8, 0.15 * Math.PI, 0.85 * Math.PI);
      else if (mood === "sad" || mood === "angry" || action === "cry") ctx.arc(fx, 28, 7.5, 1.2 * Math.PI, 1.8 * Math.PI);
      else { ctx.moveTo(fx - 7, 23); ctx.quadraticCurveTo(fx, 25, fx + 7, 23); }
      ctx.stroke();
    }

    drawHairFront(ctx, hairStyle, hair, pose.headTurn, sway);
    if (accessory === "headband") {
      ctx.strokeStyle = accent; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(-44, -26); ctx.quadraticCurveTo(0, -34, 44, -26); ctx.stroke();
    }
    drawReactionVfx(ctx, mood, action, t);
    ctx.restore(); // end head

    // Front Arm drawn over torso
    drawArm(1, pose.rShoulder, pose.rElbow, 8);
    ctx.restore(); // end torso
    ctx.restore(); // end character
  }

  // ---------------- PROPS / OBJECTS ("BOSTU") ENGINE ----------------
  function drawProp(ctx, prop, x, y, scale, t) {
    const type = (prop.type || "lamp").toLowerCase();
    const col = prop.color || "#ff4d79";
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (prop.glow) {
      ctx.shadowColor = col;
      ctx.shadowBlur = 24;
    }

    if (type === "car") {
      ctx.fillStyle = col;
      ctx.strokeStyle = "#0e1018"; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(-125, -52, 250, 48, 12);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-82, -52); ctx.lineTo(-48, -96); ctx.lineTo(48, -96); ctx.lineTo(86, -52); ctx.closePath();
      ctx.fill(); ctx.stroke();
      // Windows
      ctx.fillStyle = "rgba(130, 215, 255, 0.72)";
      ctx.beginPath();
      ctx.moveTo(-70, -54); ctx.lineTo(-42, -88); ctx.lineTo(42, -88); ctx.lineTo(72, -54); ctx.closePath();
      ctx.fill();
      // Headlight beam
      const beam = ctx.createLinearGradient(125, -28, 260, -10);
      beam.addColorStop(0, "rgba(255, 244, 160, 0.65)");
      beam.addColorStop(1, "rgba(255, 244, 160, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath(); ctx.moveTo(124, -36); ctx.lineTo(260, -68); ctx.lineTo(260, 8); ctx.lineTo(124, -18); ctx.closePath(); ctx.fill();
      // Wheels
      [-74, 74].forEach((wx) => {
        ctx.fillStyle = "#11131b"; ctx.beginPath(); ctx.arc(wx, -4, 24, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#9aa6c4"; ctx.beginPath(); ctx.arc(wx, -4, 11, 0, Math.PI * 2); ctx.fill();
      });
    } else if (type === "lamp" || type === "lantern") {
      ctx.strokeStyle = "#2b3248"; ctx.lineWidth = 6;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -140); ctx.stroke();
      const g = ctx.createRadialGradient(0, -148, 4, 0, -148, 72);
      g.addColorStop(0, "rgba(255, 232, 140, 0.95)");
      g.addColorStop(1, "rgba(255, 200, 90, 0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(0, -148, 72, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff3b0";
      ctx.beginPath(); ctx.roundRect(-14, -164, 28, 32, 6); ctx.fill();
    } else if (type === "campfire") {
      ctx.fillStyle = "#5c3a21";
      ctx.fillRect(-34, -10, 68, 12);
      const flick = Math.sin(t * 14) * 6;
      ctx.fillStyle = "#ff5722";
      ctx.beginPath(); ctx.moveTo(-26, -8); ctx.quadraticCurveTo(0, -82 + flick, 26, -8); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#ffe066";
      ctx.beginPath(); ctx.moveTo(-14, -8); ctx.quadraticCurveTo(0, -52 - flick, 14, -8); ctx.closePath(); ctx.fill();
    } else if (type === "sword") {
      ctx.rotate(-0.35);
      ctx.fillStyle = "#dbe7ff"; ctx.strokeStyle = "#10121c"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, -20); ctx.lineTo(0, -165); ctx.lineTo(6, -20); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.fillRect(-20, -24, 40, 9);
      ctx.fillStyle = "#1f2436"; ctx.fillRect(-5, -15, 10, 32);
    } else if (type === "umbrella") {
      ctx.strokeStyle = "#1f2436"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -120); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(0, -110, 68, Math.PI, 0); ctx.closePath(); ctx.fill();
    } else if (type === "chair" || type === "table") {
      ctx.fillStyle = "#6e472b"; ctx.strokeStyle = "#1a120b"; ctx.lineWidth = 2.5;
      if (type === "table") {
        ctx.fillRect(-85, -72, 170, 14); ctx.strokeRect(-85, -72, 170, 14);
        ctx.fillRect(-72, -58, 12, 58); ctx.fillRect(60, -58, 12, 58);
      } else {
        ctx.fillRect(-34, -56, 68, 10); ctx.fillRect(-34, -112, 10, 112); ctx.fillRect(24, -56, 10, 56);
      }
    } else if (type === "tree") {
      ctx.fillStyle = "#4d3222"; ctx.fillRect(-16, -130, 32, 130);
      ctx.fillStyle = prop.color || "#2d6a4f";
      ctx.beginPath(); ctx.arc(0, -165, 68, 0, Math.PI * 2); ctx.arc(-44, -132, 46, 0, Math.PI * 2); ctx.arc(44, -132, 46, 0, Math.PI * 2); ctx.fill();
    } else if (type === "moon") {
      const g = ctx.createRadialGradient(0, 0, 18, 0, 0, 96);
      g.addColorStop(0, "rgba(255, 248, 214, 0.95)");
      g.addColorStop(0.55, "rgba(255, 236, 179, 0.35)");
      g.addColorStop(1, "rgba(255, 236, 179, 0)");
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff9e2"; ctx.beginPath(); ctx.arc(0, 0, 44, 0, Math.PI * 2); ctx.fill();
    } else if (type === "ghost") {
      const fy = Math.sin(t * 3.5) * 10;
      ctx.fillStyle = "rgba(180, 235, 255, 0.55)";
      ctx.beginPath(); ctx.arc(0, -90 + fy, 36, Math.PI, 0); ctx.lineTo(36, -12 + fy); ctx.lineTo(14, -26 + fy); ctx.lineTo(0, -10 + fy); ctx.lineTo(-16, -26 + fy); ctx.lineTo(-36, -12 + fy); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#08121f"; ctx.beginPath(); ctx.arc(-12, -88 + fy, 5, 0, Math.PI * 2); ctx.arc(12, -88 + fy, 5, 0, Math.PI * 2); ctx.fill();
    } else if (type === "door") {
      ctx.fillStyle = "#3a2518"; ctx.strokeStyle = "#120c08"; ctx.lineWidth = 4;
      ctx.fillRect(-52, -195, 104, 195); ctx.strokeRect(-52, -195, 104, 195);
      ctx.fillStyle = "#ffe066"; ctx.beginPath(); ctx.arc(34, -95, 6, 0, Math.PI * 2); ctx.fill();
    } else if (type === "phone" || type === "letter" || type === "bag") {
      ctx.fillStyle = type === "letter" ? "#fff9eb" : (type === "phone" ? "#111622" : col);
      ctx.strokeStyle = "#10121c"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.roundRect(-24, -36, 48, 36, 6); ctx.fill(); ctx.stroke();
      if (type === "letter") {
        ctx.beginPath(); ctx.moveTo(-24, -36); ctx.lineTo(0, -14); ctx.lineTo(24, -36); ctx.stroke();
      }
    }
    ctx.restore();
  }

  return {
    drawCharacter,
    drawProp,
  };
})();
