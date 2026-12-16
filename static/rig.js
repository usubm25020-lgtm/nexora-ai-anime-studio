
window.NexoraRig = (() => {
  "use strict";

  const TAU = Math.PI * 2;

  function safeColor(v, fallback) {
    return typeof v === "string" && v.trim() ? v : fallback;
  }

  function shadeColor(hex, amount) {
    const c = safeColor(hex, "#4f8cff").replace("#", "");
    if (!/^[0-9a-f]{6}$/i.test(c)) return hex || "#4f8cff";

    const n = parseInt(c, 16);
    const r = Math.max(0, Math.min(255, (n >> 16) + amount));
    const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
    const b = Math.max(0, Math.min(255, (n & 255) + amount));

    return `rgb(${r},${g},${b})`;
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function gradient(ctx, x1, y1, x2, y2, stops) {
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    stops.forEach(([p, c]) => g.addColorStop(p, c));
    return g;
  }

  function drawLimb(ctx, x1, y1, x2, y2, w1, w2, color, outline) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    ctx.strokeStyle = outline || "#171827";
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    ctx.moveTo(x1 + nx * w1, y1 + ny * w1);
    ctx.lineTo(x2 + nx * w2, y2 + ny * w2);
    ctx.lineTo(x2 - nx * w2, y2 - ny * w2);
    ctx.lineTo(x1 - nx * w1, y1 - ny * w1);
    ctx.closePath();

    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawJoint(ctx, x, y, radius, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = "#171827";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function computePose(action, t, amp) {
    const walk = Math.sin(t * 6);
    const run = Math.sin(t * 12);
    const talk = Math.sin(t * 7) * Math.min(1, Math.max(0, amp * 1.8));
    const breath = Math.sin(t * 2.2);

    const p = {
      bobY: breath * 2,
      bodyLean: 0,
      headTilt: Math.sin(t * 1.3) * 0.018,
      headTurn: Math.sin(t * 0.8) * 0.10,

      lShoulder: 0.12,
      lElbow: 0.22,
      rShoulder: -0.12,
      rElbow: -0.22,

      lHip: 0.02,
      lKnee: 0,
      rHip: -0.02,
      rKnee: 0,

      aura: false,
      tremble: 0,
      breath
    };

    switch (action) {
      case "talk":
        p.headTilt = talk * 0.055;
        p.rShoulder = -0.48 - talk * 0.24;
        p.rElbow = -0.82;
        p.lShoulder = 0.25 + talk * 0.12;
        p.lElbow = 0.42;
        break;

      case "walk":
        p.bobY = Math.abs(walk) * -5;
        p.bodyLean = 0.055;
        p.lHip = walk * 0.42;
        p.rHip = -walk * 0.42;
        p.lKnee = Math.max(0, -walk * 0.55);
        p.rKnee = Math.max(0, walk * 0.55);
        p.lShoulder = -walk * 0.34;
        p.rShoulder = walk * 0.34;
        p.lElbow = -0.28;
        p.rElbow = -0.28;
        break;

      case "run":
        p.bobY = Math.abs(run) * -11;
        p.bodyLean = 0.19;
        p.lHip = run * 0.66;
        p.rHip = -run * 0.66;
        p.lKnee = Math.max(0.1, -run * 0.9);
        p.rKnee = Math.max(0.1, run * 0.9);
        p.lShoulder = -run * 0.68;
        p.rShoulder = run * 0.68;
        p.lElbow = -1.0;
        p.rElbow = -1.0;
        break;

      case "point":
        p.bodyLean = 0.07;
        p.rShoulder = -1.48;
        p.rElbow = -0.05;
        p.lShoulder = 0.35;
        p.lElbow = 0.45;
        break;

      case "angry":
      case "shout":
        p.bodyLean = 0.10;
        p.tremble = 1.5;
        p.lShoulder = 0.75;
        p.rShoulder = -0.75;
        p.lElbow = 1.1;
        p.rElbow = -1.1;
        p.aura = true;
        break;

      case "fight":
      case "power":
        p.bodyLean = 0.13;
        p.bobY = Math.sin(t * 4.5) * 4;
        p.lShoulder = 0.9;
        p.rShoulder = -1.1;
        p.lElbow = 1.2;
        p.rElbow = -0.65;
        p.lHip = 0.26;
        p.rHip = -0.25;
        p.aura = true;
        break;

      case "cry":
        p.bodyLean = 0.10;
        p.headTilt = 0.17;
        p.tremble = 1.1;
        p.lShoulder = 0.65;
        p.rShoulder = -0.65;
        p.lElbow = 1.4;
        p.rElbow = -1.4;
        break;

      case "shy":
      case "blush":
        p.headTilt = 0.11;
        p.lShoulder = 0.35;
        p.rShoulder = -0.35;
        p.lElbow = 0.78;
        p.rElbow = -0.78;
        break;

      case "shock":
        p.bobY = -5 + Math.sin(t * 16) * 2;
        p.bodyLean = -0.08;
        p.lShoulder = 1.1;
        p.rShoulder = -1.1;
        p.lElbow = 1.0;
        p.rElbow = -1.0;
        p.tremble = 1.8;
        break;

      case "phone":
        p.rShoulder = -0.82;
        p.rElbow = -1.5;
        p.headTilt = -0.08;
        break;

      case "sit":
        p.bobY = 58;
        p.lHip = 1.2;
        p.rHip = 1.12;
        p.lKnee = -1.2;
        p.rKnee = -1.1;
        break;

      case "hug":
        p.bodyLean = 0.09;
        p.lShoulder = 1.0;
        p.rShoulder = -1.0;
        p.lElbow = 0.55;
        p.rElbow = -0.55;
        break;
    }

    return p;
  }

  function drawAura(ctx, color, t) {
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const pulse = 1 + Math.sin(t * 5 + i) * 0.07;
      const g = ctx.createRadialGradient(
        0, -165, 10,
        0, -165, 180 * pulse
      );
      g.addColorStop(0, color || "rgba(0,220,255,0.28)");
      g.addColorStop(1, "rgba(0,0,0,0)");

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(0, -165, 100 * pulse, 195 * pulse, 0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawHairBack(ctx, style, color, female, sway) {
    ctx.save();
    ctx.fillStyle = shadeColor(color, -24);
    ctx.strokeStyle = "#171522";
    ctx.lineWidth = 2.5;

    if (style === "long" || style === "ponytail") {
      ctx.beginPath();
      ctx.moveTo(-43, -35);
      ctx.bezierCurveTo(-68, 10, -65 + sway * 12, 90, -47 + sway * 15, 135);
      ctx.lineTo(-20 + sway * 12, 119);
      ctx.lineTo(0 + sway * 13, 139);
      ctx.lineTo(25 + sway * 12, 118);
      ctx.lineTo(48 + sway * 15, 135);
      ctx.bezierCurveTo(66, 65, 60, 5, 43, -35);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      if (style === "ponytail") {
        ctx.beginPath();
        ctx.moveTo(35, -37);
        ctx.quadraticCurveTo(78 + sway * 16, -8, 65 + sway * 22, 75);
        ctx.quadraticCurveTo(35, 50, 28, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    } else if (style === "bob") {
      ctx.beginPath();
      ctx.moveTo(-46, -34);
      ctx.quadraticCurveTo(-62, 20, -45, 52);
      ctx.lineTo(45, 52);
      ctx.quadraticCurveTo(62, 20, 46, -34);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.ellipse(0, -25, 52, 45, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHairFront(ctx, style, color, turn, sway) {
    ctx.save();
    const ox = turn * 10;
    ctx.fillStyle = color;
    ctx.strokeStyle = "#171522";
    ctx.lineWidth = 2.5;

    ctx.beginPath();

    if (style === "spiky" || style === "messy") {
      ctx.moveTo(-49 + ox, -15);
      ctx.lineTo(-59 + ox, -48);
      ctx.lineTo(-35 + ox, -51);
      ctx.lineTo(-42 + ox, -78);
      ctx.lineTo(-9 + ox, -63);
      ctx.lineTo(7 + ox, -85);
      ctx.lineTo(25 + ox, -61);
      ctx.lineTo(52 + ox, -72);
      ctx.lineTo(46 + ox, -44);
      ctx.lineTo(58 + ox, -23);
      ctx.lineTo(40 + ox, -5);
      ctx.lineTo(26 + ox + sway * 4, -29);
      ctx.lineTo(12 + ox, -5);
      ctx.lineTo(-2 + ox + sway * 4, -27);
      ctx.lineTo(-19 + ox, -5);
      ctx.lineTo(-35 + ox + sway * 4, -24);
    } else if (style === "slick") {
      ctx.moveTo(-49 + ox, -15);
      ctx.quadraticCurveTo(-48 + ox, -76, 5 + ox, -75);
      ctx.quadraticCurveTo(55 + ox, -72, 48 + ox, -10);
      ctx.quadraticCurveTo(15 + ox, -39, -49 + ox, -15);
    } else {
      ctx.moveTo(-50 + ox, -12);
      ctx.quadraticCurveTo(-55 + ox, -78, 0 + ox, -76);
      ctx.quadraticCurveTo(55 + ox, -78, 50 + ox, -12);
      ctx.lineTo(37 + ox, -26);
      ctx.lineTo(25 + ox + sway * 3, -4);
      ctx.lineTo(12 + ox, -29);
      ctx.lineTo(-2 + ox + sway * 3, -4);
      ctx.lineTo(-19 + ox, -28);
      ctx.lineTo(-34 + ox + sway * 3, -7);
    }

    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Hair shine
    ctx.strokeStyle = "rgba(255,255,255,0.30)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(ox, -38, 29, Math.PI * 1.18, Math.PI * 1.82);
    ctx.stroke();

    // Individual hair strands
    ctx.strokeStyle = "rgba(255,255,255,0.13)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-25 + ox, -48);
    ctx.quadraticCurveTo(-10 + ox, -68, 12 + ox, -62);
    ctx.stroke();

    ctx.restore();
  }

  function drawEye(ctx, x, y, eyeColor, mood, female, blink, turn) {
    ctx.save();

    if (blink) {
      ctx.strokeStyle = "#211a25";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x - 10, y);
      ctx.quadraticCurveTo(x, y + 5, x + 10, y);
      ctx.stroke();
      ctx.restore();
      return;
    }

    const surprised = mood === "surprised" || mood === "shock";
    const sad = mood === "sad" || mood === "cry";
    const angry = mood === "angry";

    const eyeH = surprised ? 14 : female ? 12 : 10;

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(x, y, 11, eyeH, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x, y, 10, eyeH - 1, 0, 0, TAU);
    ctx.clip();

    const irisX = x + turn * 3;
    const irisG = ctx.createRadialGradient(irisX, y - 3, 1, irisX, y, 10);
    irisG.addColorStop(0, "#b9f4ff");
    irisG.addColorStop(0.35, eyeColor);
    irisG.addColorStop(1, shadeColor(eyeColor, -65));

    ctx.fillStyle = irisG;
    ctx.beginPath();
    ctx.ellipse(irisX, y, 7.2, eyeH, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#10121a";
    ctx.beginPath();
    ctx.ellipse(irisX, y, 3.4, eyeH * 0.65, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(irisX - 3, y - 4, 2.8, 0, TAU);
    ctx.arc(irisX + 3, y + 3, 1.3, 0, TAU);
    ctx.fill();

    ctx.restore();

    // Eyelid
    ctx.strokeStyle = "#171522";
    ctx.lineWidth = female ? 4 : 3;
    ctx.beginPath();
    ctx.arc(x, y, 11, Math.PI * 1.05, Math.PI * 1.95);
    ctx.stroke();

    // Eyebrow
    ctx.strokeStyle = shadeColor("#242033", 0);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();

    if (angry) {
      ctx.moveTo(x - 10, y - 15);
      ctx.lineTo(x + 9, y - 21);
    } else if (sad) {
      ctx.moveTo(x - 10, y - 20);
      ctx.lineTo(x + 9, y - 14);
    } else {
      ctx.moveTo(x - 9, y - 18);
      ctx.quadraticCurveTo(x, y - 22, x + 9, y - 18);
    }

    ctx.stroke();
    ctx.restore();
  }

  function drawCharacter(ctx, char = {}, opts = {}) {
    const x = Number(opts.x || 0);
    const y = Number(opts.y || 0);
    const scale = Math.max(0.05, Number(opts.scale || 1));
    const t = Number(opts.t || 0);
    const amp = Math.max(0, Math.min(1, Number(opts.amp || 0)));

    const gender = String(char.gender || "female").toLowerCase();
    const female = gender === "female";

    const skin = safeColor(char.skinColor, "#f5cdb8");
    const hair = safeColor(char.hairColor, "#252238");
    const outfit = safeColor(char.outfitColor, "#e94f83");
    const accent = safeColor(char.accentColor, "#ffe27a");
    const pants = safeColor(char.pantsColor, "#22263b");
    const eyeColor = safeColor(char.eyeColor, "#4f9bff");

    const hairStyle = char.hairStyle || (female ? "long" : "spiky");
    const outfitType = char.outfit || (female ? "school" : "jacket");
    const accessory = char.accessory || "none";

    const mood = opts.mood || "happy";
    const action = opts.action || "idle";
    const facing = opts.facing === "left" ? -1 : 1;

    const pose = computePose(action, t, amp);
    const sway = Math.sin(t * 2.1);
    const trembleX = Math.sin(t * 65) * pose.tremble;

    ctx.save();
    ctx.translate(x + trembleX, y + pose.bobY);
    ctx.scale(scale * facing, scale);

    if (opts.dim) ctx.filter = "brightness(0.75)";

    // Ground shadow
    ctx.save();
    ctx.fillStyle = "rgba(0,0,0,0.32)";
    ctx.beginPath();
    ctx.ellipse(0, 3, 57, 12, 0, 0, TAU);
    ctx.fill();
    ctx.restore();

    if (pose.aura || accessory === "aura") {
      drawAura(ctx, opts.rimColor, t);
    }

    const hipY = -168;
    const shoulderY = -112;
    const shoulderW = female ? 31 : 38;

    // Legs
    function drawLeg(side, hipAngle, kneeAngle, back) {
      const hx = side * (female ? 15 : 18);
      const thighLen = 78;
      const calfLen = 78;

      const kneeX = hx + Math.sin(hipAngle) * thighLen;
      const kneeY = hipY + Math.cos(hipAngle) * thighLen;

      const footAngle = hipAngle + kneeAngle;
      const footX = kneeX + Math.sin(footAngle) * calfLen;
      const footY = kneeY + Math.cos(footAngle) * calfLen;

      const legColor = outfitType === "school" && female
        ? skin
        : outfitType === "saree"
          ? outfit
          : shadeColor(pants, back ? -12 : 0);

      drawLimb(ctx, hx, hipY, kneeX, kneeY, 15, 11, legColor);
      drawJoint(ctx, kneeX, kneeY, 10, skin);
      drawLimb(
        ctx, kneeX, kneeY, footX, footY,
        10.5, 7.5, legColor
      );

      // Shoe
      ctx.save();
      ctx.translate(footX, footY);
      ctx.rotate(-footAngle * 0.25);
      ctx.fillStyle = "#191c2b";
      ctx.strokeStyle = "#0b0d14";
      ctx.lineWidth = 2;

      roundRect(ctx, -9, -5, 29, 15, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.fillRect(-4, 6, 21, 2.5);
      ctx.restore();
    }

    drawLeg(-1, pose.lHip, pose.lKnee, true);
    drawLeg(1, pose.rHip, pose.rKnee, false);

    // Body group
    ctx.save();
    ctx.translate(0, hipY);
    ctx.rotate(pose.bodyLean);

    // Back arm
    function drawArm(side, shoulderAngle, elbowAngle, back) {
      const sx = side * shoulderW;
      const sy = shoulderY + 6;
      const upperLen = 53;
      const lowerLen = 51;

      const elbowX = sx + Math.sin(shoulderAngle) * upperLen;
      const elbowY = sy + Math.cos(shoulderAngle) * upperLen;

      const handAngle = shoulderAngle + elbowAngle;
      const handX = elbowX + Math.sin(handAngle) * lowerLen;
      const handY = elbowY + Math.cos(handAngle) * lowerLen;

      const sleeve = shadeColor(outfit, back ? -20 : 5);
      const forearm = outfitType === "casual" ? skin : sleeve;

      drawLimb(ctx, sx, sy, elbowX, elbowY, 12, 9, sleeve);
      drawJoint(ctx, elbowX, elbowY, 8, sleeve);
      drawLimb(ctx, elbowX, elbowY, handX, handY, 8, 6.5, forearm);

      // Wrist
      drawJoint(ctx, handX, handY, 7, skin);

      // Hand and fingers
      ctx.save();
      ctx.translate(handX, handY);
      ctx.fillStyle = skin;
      ctx.strokeStyle = "#171827";
      ctx.lineWidth = 1.6;

      ctx.beginPath();
      ctx.ellipse(2, 0, 7, 8, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = shadeColor(skin, -25);
      ctx.lineWidth = 1.1;

      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(3 + i * 2, -4);
        ctx.lineTo(5 + i * 2, 1);
        ctx.stroke();
      }

      if (action === "phone" && side === 1) {
        ctx.save();
        ctx.translate(5, -14);
        ctx.rotate(-0.22);
        ctx.fillStyle = "#101522";
        ctx.strokeStyle = "#32dfff";
        ctx.lineWidth = 2;
        roundRect(ctx, -7, -16, 15, 27, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#d5f5ff";
        ctx.fillRect(-3, -12, 7, 1.5);
        ctx.restore();
      }

      ctx.restore();
    }

    drawArm(-1, pose.lShoulder, pose.lElbow, true);

    // Main torso gradient
    const bodyGradient = gradient(ctx, -shoulderW, shoulderY, shoulderW, 5, [
      [0, shadeColor(outfit, -28)],
      [0.42, outfit],
      [1, shadeColor(outfit, -15)]
    ]);

    ctx.fillStyle = bodyGradient;
    ctx.strokeStyle = "#171827";
    ctx.lineWidth = 2.7;

    ctx.beginPath();

    if (female) {
      ctx.moveTo(-shoulderW, shoulderY);
      ctx.quadraticCurveTo(-27, -65, -27, 6);
      ctx.lineTo(27, 6);
      ctx.quadraticCurveTo(27, -65, shoulderW, shoulderY);
    } else {
      ctx.moveTo(-shoulderW, shoulderY);
      ctx.lineTo(shoulderW, shoulderY);
      ctx.lineTo(29, 5);
      ctx.lineTo(-29, 5);
    }

    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Outfit folds
    ctx.save();
    ctx.strokeStyle = "rgba(255,255,255,0.17)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-22, -84);
    ctx.quadraticCurveTo(-7, -65, -15, -39);
    ctx.moveTo(22, -78);
    ctx.quadraticCurveTo(9, -59, 19, -34);
    ctx.moveTo(-12, -19);
    ctx.quadraticCurveTo(0, -27, 13, -18);
    ctx.stroke();
    ctx.restore();

    // Outfit types
    if (outfitType === "jacket" || outfitType === "suit") {
      ctx.fillStyle = "#f2f4ff";
      ctx.beginPath();
      ctx.moveTo(-12, shoulderY);
      ctx.lineTo(12, shoulderY);
      ctx.lineTo(0, shoulderY + 45);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(0,0,0,0.22)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, shoulderY);
      ctx.lineTo(0, -12);
      ctx.stroke();

      if (outfitType === "suit") {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(-4, shoulderY + 6);
        ctx.lineTo(4, shoulderY + 6);
        ctx.lineTo(6, shoulderY + 52);
        ctx.lineTo(0, shoulderY + 60);
        ctx.lineTo(-6, shoulderY + 52);
        ctx.closePath();
        ctx.fill();
      }
    }

    if (outfitType === "school") {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(-18, shoulderY);
      ctx.lineTo(0, shoulderY + 34);
      ctx.lineTo(18, shoulderY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-5, shoulderY + 26);
      ctx.lineTo(5, shoulderY + 26);
      ctx.lineTo(3, shoulderY + 52);
      ctx.lineTo(0, shoulderY + 58);
      ctx.lineTo(-3, shoulderY + 52);
      ctx.closePath();
      ctx.fill();

      if (female) {
        ctx.fillStyle = gradient(ctx, -35, 0, 35, 45, [
          [0, shadeColor(pants, -15)],
          [1, pants]
        ]);

        ctx.beginPath();
        ctx.moveTo(-28, -4);
        ctx.lineTo(28, -4);
        ctx.lineTo(43, 52);
        ctx.lineTo(-43, 52);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = "rgba(255,255,255,0.23)";
        ctx.lineWidth = 1.5;
        for (let i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * 10, 1);
          ctx.lineTo(i * 15, 48);
          ctx.stroke();
        }
      }
    }

    if (outfitType === "hoodie") {
      ctx.strokeStyle = "rgba(255,255,255,0.6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-8, shoulderY + 10);
      ctx.lineTo(-8, shoulderY + 44);
      ctx.moveTo(8, shoulderY + 10);
      ctx.lineTo(8, shoulderY + 44);
      ctx.stroke();

      ctx.fillStyle = shadeColor(outfit, -22);
      ctx.beginPath();
      ctx.arc(0, shoulderY - 1, 22, Math.PI, TAU);
      ctx.fill();
    }

    if (outfitType === "saree") {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-shoulderW + 4, shoulderY);
      ctx.lineTo(-6, shoulderY);
      ctx.lineTo(30, 12);
      ctx.lineTo(12, 16);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = outfit;
      ctx.beginPath();
      ctx.moveTo(-28, 0);
      ctx.lineTo(28, 0);
      ctx.lineTo(38, 130);
      ctx.lineTo(-38, 130);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    if (accessory === "scarf") {
      ctx.fillStyle = accent;
      roundRect(ctx, -24, shoulderY - 8, 48, 18, 8);
      ctx.fill();
      roundRect(ctx, 7, shoulderY + 4, 13, 52 + sway * 4, 5);
      ctx.fill();
    }

    // Neck
    ctx.fillStyle = skin;
    ctx.strokeStyle = "#171827";
    ctx.lineWidth = 2;
    roundRect(ctx, -10, shoulderY - 20, 20, 29, 6);
    ctx.fill();
    ctx.stroke();

    // Neck shadow
    ctx.fillStyle = "rgba(0,0,0,0.13)";
    ctx.fillRect(-9, shoulderY - 18, 18, 9);

    // Head
    ctx.save();
    ctx.translate(0, shoulderY - 54);
    ctx.rotate(pose.headTilt);

    drawHairBack(ctx, hairStyle, hair, female, sway);

    // Head shape
    const faceGradient = gradient(ctx, -40, -45, 42, 38, [
      [0, shadeColor(skin, 12)],
      [0.55, skin],
      [1, shadeColor(skin, -12)]
    ]);

    ctx.fillStyle = faceGradient;
    ctx.strokeStyle = "#171827";
    ctx.lineWidth = 2.5;

    ctx.beginPath();
    ctx.moveTo(-42, -16);
    ctx.quadraticCurveTo(-42, 30, 0, 44);
    ctx.quadraticCurveTo(42, 30, 42, -16);
    ctx.quadraticCurveTo(42, -56, 0, -56);
    ctx.quadraticCurveTo(-42, -56, -42, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const faceX = pose.headTurn * 13;

    // Blush
    if (
      mood === "shy" ||
      mood === "love" ||
      mood === "happy" ||
      action === "shy" ||
      action === "blush"
    ) {
      ctx.fillStyle = mood === "love"
        ? "rgba(255,65,120,0.43)"
        : "rgba(255,110,145,0.28)";

      ctx.beginPath();
      ctx.ellipse(-22 + faceX, 9, 10, 5, 0, 0, TAU);
      ctx.ellipse(22 + faceX, 9, 10, 5, 0, 0, TAU);
      ctx.fill();
    }

    // Eyes
    drawEye(
      ctx, -18 + faceX, -3,
      eyeColor, mood, female, !!opts.isBlinking,
      pose.headTurn
    );

    drawEye(
      ctx, 18 + faceX, -3,
      eyeColor, mood, female, !!opts.isBlinking,
      pose.headTurn
    );

    // Tears
    if (mood === "sad" || action === "cry") {
      const drop = (t * 24) % 20;
      ctx.fillStyle = "rgba(130,215,255,0.9)";
      ctx.beginPath();
      ctx.ellipse(-22 + faceX, 10 + drop, 2.5, 5, 0, 0, TAU);
      ctx.ellipse(22 + faceX, 10 + ((drop + 8) % 20), 2.5, 5, 0, 0, TAU);
      ctx.fill();
    }

    // Glasses
    if (accessory === "glasses") {
      ctx.strokeStyle = "#222638";
      ctx.lineWidth = 2.4;
      ctx.strokeRect(-30 + faceX, -12, 22, 17);
      ctx.strokeRect(8 + faceX, -12, 22, 17);
      ctx.beginPath();
      ctx.moveTo(-8 + faceX, -4);
      ctx.lineTo(8 + faceX, -4);
      ctx.stroke();
    }

    // Nose
    ctx.strokeStyle = "rgba(120,75,65,0.55)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(faceX, 5);
    ctx.quadraticCurveTo(faceX + 2, 9, faceX + 3, 12);
    ctx.stroke();

    // Mouth
    const openH = Math.max(0, Math.min(12, amp * 18));

    if (openH > 2.2 && opts.isSpeaking !== false) {
      ctx.fillStyle = "#741f36";
      ctx.strokeStyle = "#25141e";
      ctx.lineWidth = 1.6;

      ctx.beginPath();
      ctx.ellipse(faceX, 23, 8, openH * 0.62, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#ff91aa";
      ctx.beginPath();
      ctx.ellipse(faceX, 23 + openH * 0.2, 4.2, openH * 0.2, 0, 0, TAU);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#572c36";
      ctx.lineWidth = 2.3;
      ctx.lineCap = "round";
      ctx.beginPath();

      if (mood === "happy" || mood === "love") {
        ctx.arc(faceX, 18, 8, 0.15 * Math.PI, 0.85 * Math.PI);
      } else if (
        mood === "sad" ||
        mood === "angry" ||
        action === "cry"
      ) {
        ctx.arc(faceX, 29, 7, 1.15 * Math.PI, 1.85 * Math.PI);
      } else if (mood === "surprised" || action === "shock") {
        ctx.ellipse(faceX, 24, 4, 6, 0, 0, TAU);
      } else {
        ctx.moveTo(faceX - 7, 23);
        ctx.quadraticCurveTo(faceX, 25, faceX + 7, 23);
      }

      ctx.stroke();
    }

    // Hair front
    drawHairFront(ctx, hairStyle, hair, pose.headTurn, sway);

    if (accessory === "headband") {
      ctx.strokeStyle = accent;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(-44, -26);
      ctx.quadraticCurveTo(0, -35, 44, -26);
      ctx.stroke();
    }

    // Small hair accessory
    if (accessory === "clip") {
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(35, -25, 6, 0, TAU);
      ctx.fill();
    }

    // Reaction effects
    if (mood === "angry" || action === "angry") {
      ctx.save();
      ctx.translate(48, -56 + Math.sin(t * 8) * 2);
      ctx.strokeStyle = "#ff385e";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-8, -8);
      ctx.lineTo(-3, -2);
      ctx.lineTo(-8, 5);
      ctx.moveTo(8, -8);
      ctx.lineTo(3, -2);
      ctx.lineTo(8, 5);
      ctx.stroke();
      ctx.restore();
    }

    if (mood === "surprised" || action === "shock") {
      ctx.font = "900 32px system-ui";
      ctx.textAlign = "center";
      ctx.fillStyle = "#ffe066";
      ctx.strokeStyle = "#171827";
      ctx.lineWidth = 3;
      ctx.strokeText("!", 49, -45 + Math.sin(t * 12) * 3);
      ctx.fillText("!", 49, -45 + Math.sin(t * 12) * 3);
    }

    if (mood === "love") {
      ctx.font = "900 22px system-ui";
      ctx.fillStyle = "#ff4d79";
      ctx.fillText("♥", 45, -65 - (t * 20 % 24));
    }

    ctx.restore(); // Head

    // Front arm
    drawArm(1, pose.rShoulder, pose.rElbow, false);

    ctx.restore(); // Body
    ctx.restore(); // Character
  }

  // PROP ENGINE
  function drawProp(ctx, prop = {}, x, y, scale = 1, t = 0) {
    const type = String(prop.type || "lamp").toLowerCase();
    const color = safeColor(prop.color, "#ff4d79");

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    if (prop.glow) {
      ctx.shadowColor = color;
      ctx.shadowBlur = 24;
    }

    if (type === "car") {
      ctx.fillStyle = color;
      ctx.strokeStyle = "#111522";
      ctx.lineWidth = 3;

      roundRect(ctx, -125, -52, 250, 48, 12);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-82, -52);
      ctx.lineTo(-48, -96);
      ctx.lineTo(48, -96);
      ctx.lineTo(86, -52);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "rgba(130,215,255,0.75)";
      ctx.beginPath();
      ctx.moveTo(-70, -54);
      ctx.lineTo(-42, -88);
      ctx.lineTo(42, -88);
      ctx.lineTo(72, -54);
      ctx.closePath();
      ctx.fill();

      [-74, 74].forEach(wx => {
        ctx.fillStyle = "#11131b";
        ctx.beginPath();
        ctx.arc(wx, -4, 24, 0, TAU);
        ctx.fill();

        ctx.fillStyle = "#a8b5d1";
        ctx.beginPath();
        ctx.arc(wx, -4, 11, 0, TAU);
        ctx.fill();
      });
    }

    else if (type === "lamp" || type === "lantern") {
      ctx.strokeStyle = "#2b3248";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -140);
      ctx.stroke();

      const g = ctx.createRadialGradient(0, -148, 4, 0, -148, 72);
      g.addColorStop(0, "rgba(255,232,140,0.95)");
      g.addColorStop(1, "rgba(255,200,90,0)");

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, -148, 72, 0, TAU);
      ctx.fill();

      ctx.fillStyle = "#fff3b0";
      roundRect(ctx, -14, -164, 28, 32, 6);
      ctx.fill();
    }

    else if (type === "campfire") {
      ctx.fillStyle = "#5c3a21";
      ctx.fillRect(-34, -10, 68, 12);

      const flick = Math.sin(t * 14) * 6;
      ctx.fillStyle = "#ff5722";
      ctx.beginPath();
      ctx.moveTo(-26, -8);
      ctx.quadraticCurveTo(0, -82 + flick, 26, -8);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.moveTo(-14, -8);
      ctx.quadraticCurveTo(0, -52 - flick, 14, -8);
      ctx.closePath();
      ctx.fill();
    }

    else if (type === "sword") {
      ctx.rotate(-0.35);
      ctx.fillStyle = "#dbe7ff";
      ctx.strokeStyle = "#10121c";
      ctx.lineWidth = 2;

      ctx.beginPath();
      ctx.moveTo(-6, -20);
      ctx.lineTo(0, -165);
      ctx.lineTo(6, -20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(-20, -24, 40, 9);
      ctx.fillStyle = "#1f2436";
      ctx.fillRect(-5, -15, 10, 32);
    }

    else if (type === "umbrella") {
      ctx.strokeStyle = "#1f2436";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -120);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(0, -110, 68, Math.PI, 0);
      ctx.closePath();
      ctx.fill();
    }

    else if (type === "chair" || type === "table") {
      ctx.fillStyle = "#6e472b";
      ctx.strokeStyle = "#1a120b";
      ctx.lineWidth = 2.5;

      if (type === "table") {
        ctx.fillRect(-85, -72, 170, 14);
        ctx.strokeRect(-85, -72, 170, 14);
        ctx.fillRect(-72, -58, 12, 58);
        ctx.fillRect(60, -58, 12, 58);
      } else {
        ctx.fillRect(-34, -56, 68, 10);
        ctx.fillRect(-34, -112, 10, 112);
        ctx.fillRect(24, -56, 10, 56);
      }
    }

    else if (type === "tree") {
      ctx.fillStyle = "#4d3222";
      ctx.fillRect(-16, -130, 32, 130);

      ctx.fillStyle = color === "#ff4d79" ? "#2d6a4f" : color;
      ctx.beginPath();
      ctx.arc(0, -165, 68, 0, TAU);
      ctx.arc(-44, -132, 46, 0, TAU);
      ctx.arc(44, -132, 46, 0, TAU);
      ctx.fill();
    }

    else if (type === "moon") {
      const g = ctx.createRadialGradient(0, 0, 18, 0, 0, 96);
      g.addColorStop(0, "rgba(255,248,214,0.95)");
      g.addColorStop(0.55, "rgba(255,236,179,0.35)");
      g.addColorStop(1, "rgba(255,236,179,0)");

      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 96, 0, TAU);
      ctx.fill();

      ctx.fillStyle = "#fff9e2";
      ctx.beginPath();
      ctx.arc(0, 0, 44, 0, TAU);
      ctx.fill();
    }

    else if (type === "ghost") {
      const fy = Math.sin(t * 3.5) * 10;

      ctx.fillStyle = "rgba(180,235,255,0.58)";
      ctx.beginPath();
      ctx.arc(0, -90 + fy, 36, Math.PI, 0);
      ctx.lineTo(36, -12 + fy);
      ctx.lineTo(14, -26 + fy);
      ctx.lineTo(0, -10 + fy);
      ctx.lineTo(-16, -26 + fy);
      ctx.lineTo(-36, -12 + fy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#08121f";
      ctx.beginPath();
      ctx.arc(-12, -88 + fy, 5, 0, TAU);
      ctx.arc(12, -88 + fy, 5, 0, TAU);
      ctx.fill();
    }

    else if (type === "door") {
      ctx.fillStyle = "#3a2518";
      ctx.strokeStyle = "#120c08";
      ctx.lineWidth = 4;
      ctx.fillRect(-52, -195, 104, 195);
      ctx.strokeRect(-52, -195, 104, 195);

      ctx.fillStyle = "#ffe066";
      ctx.beginPath();
      ctx.arc(34, -95, 6, 0, TAU);
      ctx.fill();
    }

    else if (type === "phone" || type === "letter" || type === "bag") {
      ctx.fillStyle = type === "letter"
        ? "#fff9eb"
        : type === "phone"
          ? "#111622"
          : color;

      ctx.strokeStyle = "#10121c";
      ctx.lineWidth = 2.5;
      roundRect(ctx, -24, -36, 48, 36, 6);
      ctx.fill();
      ctx.stroke();

      if (type === "letter") {
        ctx.beginPath();
        ctx.moveTo(-24, -36);
        ctx.lineTo(0, -14);
        ctx.lineTo(24, -36);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  return {
    drawCharacter,
    drawProp,
    computePose
  };
})();
