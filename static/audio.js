window.NexoraAudio = (() => {
  let liveCtx = null;
  let liveNodes = [];
  let liveMaster = null;

  function ensureLiveCtx() {
    if (!liveCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      liveCtx = new AC({ sampleRate: 48000 });
    }
    if (liveCtx.state === "suspended") liveCtx.resume().catch(() => {});
    return liveCtx;
  }

  function stopLive() {
    liveNodes.forEach((n) => {
      try { n.stop && n.stop(); } catch (_) {}
      try { n.disconnect && n.disconnect(); } catch (_) {}
    });
    liveNodes = [];
    if (liveMaster) {
      try { liveMaster.disconnect(); } catch (_) {}
      liveMaster = null;
    }
  }

  function base64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  async function decodeBase64Audio(b64) {
    const ctx = ensureLiveCtx();
    const buf = base64ToArrayBuffer(b64);
    const decoded = await ctx.decodeAudioData(buf.slice(0));
    return normalizeAudioBuffer(decoded, 0.24);
  }

  function normalizeAudioBuffer(audioBuf, targetRms = 0.24) {
    let sumSq = 0, count = 0;
    for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
      const data = audioBuf.getChannelData(ch);
      for (let i = 0; i < data.length; i++) sumSq += data[i] * data[i];
      count += data.length;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, count));
    if (rms < 0.0005) return audioBuf;
    let gain = targetRms / rms;
    let peak = 0;
    for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
      const data = audioBuf.getChannelData(ch);
      for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    }
    if (peak * gain > 0.94) gain = 0.94 / Math.max(0.001, peak);
    for (let ch = 0; ch < audioBuf.numberOfChannels; ch++) {
      const data = audioBuf.getChannelData(ch);
      for (let i = 0; i < data.length; i++) data[i] *= gain;
    }
    return audioBuf;
  }

  function computeAmplitudeEnvelope(audioBuf, fps = 30) {
    if (!audioBuf) return [];
    const data = audioBuf.getChannelData(0);
    const step = Math.max(1, Math.floor(audioBuf.sampleRate / fps));
    const env = [];
    for (let i = 0; i < data.length; i += step) {
      let sum = 0;
      const end = Math.min(data.length, i + step);
      for (let j = i; j < end; j++) sum += Math.abs(data[j]);
      env.push(Math.min(1, (sum / (end - i)) * 4.5));
    }
    return env;
  }

  function createReverbImpulse(ctx, seconds = 0.85, decay = 3.2) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return impulse;
  }

  function createNoiseBuffer(ctx, duration = 2.0) {
    const len = Math.floor(ctx.sampleRate * duration);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function connectVoiceFilter(ctx, src, dest, filterType, sharedHallImp) {
    if (!filterType || filterType === "normal") {
      // Clean broadcast studio vocal polish (zero echo!)
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass"; hp.frequency.value = 85;
      const presence = ctx.createBiquadFilter();
      presence.type = "peaking"; presence.frequency.value = 3200; presence.gain.value = 2.5; presence.Q.value = 1.1;
      src.connect(hp); hp.connect(presence); presence.connect(dest);
      return;
    }
    if (filterType === "phone") {
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 450;
      const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2600;
      const g = ctx.createGain(); g.gain.value = 1.15;
      src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(dest);
      return;
    }
    if (filterType === "thought") {
      const dry = ctx.createGain(); dry.gain.value = 0.72;
      const conv = ctx.createConvolver(); conv.buffer = sharedHallImp;
      const wet = ctx.createGain(); wet.gain.value = 0.35;
      src.connect(dry); dry.connect(dest);
      src.connect(conv); conv.connect(wet); wet.connect(dest);
      return;
    }
    if (filterType === "cave") {
      // Controlled subtle cave ambience (not muddy)
      const dry = ctx.createGain(); dry.gain.value = 0.88;
      const conv = ctx.createConvolver(); conv.buffer = sharedHallImp;
      const wet = ctx.createGain(); wet.gain.value = 0.32;
      src.connect(dry); dry.connect(dest);
      src.connect(conv); conv.connect(wet); wet.connect(dest);
      return;
    }
    src.connect(dest);
  }

  function scheduleProceduralMusic(ctx, dest, mood, totalDuration, startOffset = 0) {
    if (!mood || mood === "none") return [];
    const nodes = [];
    const presets = {
      cinematic: { bpm: 84, chords: [[146.83, 220.0, 293.66, 349.23], [116.54, 174.61, 233.08, 293.66], [130.81, 196.0, 261.63, 329.63], [110.0, 164.81, 220.0, 277.18]], wave: "triangle" },
      romantic: { bpm: 76, chords: [[261.63, 329.63, 392.0, 493.88], [220.0, 261.63, 329.63, 392.0], [174.61, 220.0, 261.63, 329.63], [196.0, 246.94, 293.66, 392.0]], wave: "sine" },
      sad: { bpm: 64, chords: [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [130.81, 196.0, 261.63], [164.81, 196.0, 246.94]], wave: "sine" },
      suspense: { bpm: 86, chords: [[98.0, 146.83, 185.0], [103.83, 155.56, 196.0], [92.5, 138.59, 174.61], [98.0, 146.83, 185.0]], wave: "triangle" },
      happy: { bpm: 106, chords: [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]], wave: "triangle" },
    };
    const p = presets[mood] || presets.cinematic;
    const beatDur = 60 / p.bpm;
    const barDur = beatDur * 4;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = mood === "suspense" ? 480 : 1250;
    filter.connect(dest);

    let bar = 0;
    for (let t = 0; t < totalDuration; t += barDur) {
      const chord = p.chords[bar % p.chords.length];
      bar++;
      const barStart = startOffset + t;
      const barEnd = Math.min(startOffset + totalDuration, barStart + barDur);
      if (barEnd <= barStart) break;

      // Warm sustained pad
      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = p.wave;
        osc.frequency.setValueAtTime(freq, barStart);
        g.gain.setValueAtTime(0.0001, barStart);
        g.gain.linearRampToValueAtTime(0.048, barStart + 0.45);
        g.gain.setValueAtTime(0.044, Math.max(barStart + 0.5, barEnd - 0.45));
        g.gain.linearRampToValueAtTime(0.0001, barEnd);
        osc.connect(g); g.connect(filter);
        osc.start(barStart); osc.stop(barEnd + 0.05);
        nodes.push(osc);
      });

      // Soft piano/pulse layer
      for (let b = 0; b < 4; b++) {
        const nt = barStart + b * beatDur;
        if (nt >= startOffset + totalDuration) break;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        const mult = mood === "suspense" ? 0.5 : (b === 0 ? 1 : 2);
        osc.frequency.setValueAtTime(chord[b % chord.length] * mult, nt);
        g.gain.setValueAtTime(0.0001, nt);
        g.gain.linearRampToValueAtTime(mood === "suspense" ? 0.08 : 0.045, nt + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0005, nt + beatDur * 0.92);
        osc.connect(g); g.connect(filter);
        osc.start(nt); osc.stop(nt + beatDur);
        nodes.push(osc);
      }
    }
    return nodes;
  }

  function scheduleAmbience(ctx, dest, ambience, startTime, duration) {
    if (!ambience || ambience === "none" || duration <= 0.1) return [];
    const nodes = [];
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, 2.5);
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    const g = ctx.createGain();

    if (ambience === "rain") {
      filter.type = "bandpass"; filter.frequency.value = 1750; filter.Q.value = 0.65; g.gain.value = 0.085;
    } else if (ambience === "wind") {
      filter.type = "lowpass"; filter.frequency.value = 360; g.gain.value = 0.11;
    } else if (ambience === "waves") {
      filter.type = "lowpass"; filter.frequency.value = 500; g.gain.value = 0.09;
    } else if (ambience === "crickets") {
      filter.type = "bandpass"; filter.frequency.value = 4200; filter.Q.value = 10; g.gain.value = 0.035;
    }
    src.connect(filter); filter.connect(g); g.connect(dest);
    src.start(startTime); src.stop(startTime + duration);
    nodes.push(src);
    return nodes;
  }

  // PRO LAYERED CINEMATIC SFX ENGINE
  function scheduleSfx(ctx, dest, sfx, t) {
    if (!sfx || sfx === "none") return [];
    const nodes = [];

    if (sfx === "impact" || sfx === "dramatic_hit") {
      // Layer 1: Sub-bass cinematic boom
      const sub = ctx.createOscillator();
      const sg = ctx.createGain();
      sub.type = "sine";
      sub.frequency.setValueAtTime(115, t);
      sub.frequency.exponentialRampToValueAtTime(28, t + 0.55);
      sg.gain.setValueAtTime(0.55, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      sub.connect(sg); sg.connect(dest);
      sub.start(t); sub.stop(t + 0.68);
      nodes.push(sub);

      // Layer 2: Crisp punch transient noise
      const nSrc = ctx.createBufferSource();
      nSrc.buffer = createNoiseBuffer(ctx, 0.35);
      const nf = ctx.createBiquadFilter();
      nf.type = "lowpass"; nf.frequency.setValueAtTime(2200, t); nf.frequency.exponentialRampToValueAtTime(180, t + 0.28);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.32, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
      nSrc.connect(nf); nf.connect(ng); ng.connect(dest);
      nSrc.start(t); nSrc.stop(t + 0.32);
      nodes.push(nSrc);
    } else if (sfx === "whoosh") {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 0.65);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.Q.value = 1.8;
      f.frequency.setValueAtTime(180, t);
      f.frequency.exponentialRampToValueAtTime(2400, t + 0.22);
      f.frequency.exponentialRampToValueAtTime(240, t + 0.55);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.30, t + 0.18);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t); src.stop(t + 0.62);
      nodes.push(src);
    } else if (sfx === "heartbeat") {
      [0, 0.22, 0.92, 1.14].forEach((off, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(idx % 2 === 0 ? 68 : 56, t + off);
        osc.frequency.exponentialRampToValueAtTime(30, t + off + 0.16);
        g.gain.setValueAtTime(idx % 2 === 0 ? 0.42 : 0.28, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.20);
        osc.connect(g); g.connect(dest);
        osc.start(t + off); osc.stop(t + off + 0.22);
        nodes.push(osc);
      });
    } else if (sfx === "thunder") {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 2.2);
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(650, t);
      f.frequency.exponentialRampToValueAtTime(75, t + 1.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.46, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.1);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t); src.stop(t + 2.15);
      nodes.push(src);
    } else if (sfx === "riser") {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 1.6);
      const f = ctx.createBiquadFilter();
      f.type = "bandpass"; f.Q.value = 3.0;
      f.frequency.setValueAtTime(180, t); f.frequency.exponentialRampToValueAtTime(3200, t + 1.45);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.32, t + 1.42); g.gain.exponentialRampToValueAtTime(0.001, t + 1.55);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t); src.stop(t + 1.58);
      nodes.push(src);
    } else if (sfx === "sword_slash") {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 0.35);
      const f = ctx.createBiquadFilter();
      f.type = "highpass"; f.frequency.setValueAtTime(1800, t); f.frequency.exponentialRampToValueAtTime(5200, t + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t); src.stop(t + 0.30);
      nodes.push(src);
    } else if (sfx === "door") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140, t); osc.frequency.exponentialRampToValueAtTime(34, t + 0.26);
      g.gain.setValueAtTime(0.42, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.30);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 0.32);
      nodes.push(osc);
    } else if (sfx === "chime" || sfx === "phone" || sfx === "notification") {
      const freqs = sfx === "phone" ? [880, 1108, 880, 1108] : (sfx === "notification" ? [660, 990] : [523.25, 659.25, 783.99, 1046.5]);
      freqs.forEach((fr, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(fr, t + idx * 0.09);
        g.gain.setValueAtTime(0.20, t + idx * 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.09 + 0.36);
        osc.connect(g); g.connect(dest);
        osc.start(t + idx * 0.09); osc.stop(t + idx * 0.09 + 0.38);
        nodes.push(osc);
      });
    } else if (sfx === "footsteps") {
      [0, 0.36, 0.72, 1.08].forEach((off) => {
        const src = ctx.createBufferSource();
        src.buffer = createNoiseBuffer(ctx, 0.12);
        const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 340;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.26, t + off); g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.10);
        src.connect(f); f.connect(g); g.connect(dest);
        src.start(t + off); src.stop(t + off + 0.11);
        nodes.push(src);
      });
    }
    return nodes;
  }

  function buildMixGraph(ctx, destination, timeline, project, voiceBuffers, customMusicBuffer, playbackOffset = 0, baseTime = 0) {
    const nodes = [];
    const totalDur = timeline.totalDuration;
    const remDur = Math.max(0.1, totalDur - playbackOffset);
    const vSpeed = Number(project.audio.videoSpeed || 1.0);

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -11;
    compressor.knee.value = 12;
    compressor.ratio.value = 5;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;
    compressor.connect(destination);

    const voiceBus = ctx.createGain();
    voiceBus.gain.value = 1.0;
    voiceBus.connect(compressor);

    // Default reverb is 0% (clean studio). Only adds reverb if user explicitly raises slider.
    const reverbAmt = (project.audio.reverb || 0) / 100;
    if (reverbAmt > 0.01) {
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, 0.8, 3.2);
      const wet = ctx.createGain();
      wet.gain.value = reverbAmt * 0.35;
      voiceBus.connect(convolver);
      convolver.connect(wet);
      wet.connect(compressor);
    }

    const sharedHallImp = createReverbImpulse(ctx, 1.4, 2.4);

    const musicBus = ctx.createGain();
    const baseMusicGain = (project.audio.musicVol ?? 26) / 100;
    musicBus.gain.setValueAtTime(baseMusicGain, baseTime);
    musicBus.connect(compressor);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime((project.audio.sfxVol ?? 90) / 100, baseTime);
    sfxBus.connect(compressor);

    const ambBus = ctx.createGain();
    ambBus.gain.setValueAtTime((project.audio.ambienceVol ?? 80) / 100, baseTime);
    ambBus.connect(compressor);

    if (customMusicBuffer) {
      const mSrc = ctx.createBufferSource();
      mSrc.buffer = customMusicBuffer;
      mSrc.loop = true;
      mSrc.connect(musicBus);
      mSrc.start(baseTime, playbackOffset % customMusicBuffer.duration, remDur);
      nodes.push(mSrc);
    } else if (project.audio.musicMood && project.audio.musicMood !== "none") {
      nodes.push(...scheduleProceduralMusic(ctx, musicBus, project.audio.musicMood, remDur, baseTime));
    }

    timeline.sceneSpans.forEach((sp) => {
      if (sp.end <= playbackOffset) return;
      const sStart = Math.max(sp.start, playbackOffset);
      nodes.push(...scheduleAmbience(ctx, ambBus, sp.ambience, baseTime + (sStart - playbackOffset), sp.end - sStart));
    });

    timeline.shots.forEach((shot) => {
      if (shot.end <= playbackOffset) return;
      const relStart = baseTime + Math.max(0, shot.start - playbackOffset);

      if (shot.sfx && shot.sfx !== "none" && shot.start >= playbackOffset - 0.05) {
        nodes.push(...scheduleSfx(ctx, sfxBus, shot.sfx, relStart));
      }

      const vBuf = voiceBuffers.get(shot.id);
      if (vBuf) {
        const src = ctx.createBufferSource();
        src.buffer = vBuf;
        src.playbackRate.value = vSpeed;
        const scaledDur = vBuf.duration / vSpeed;
        const skipScaled = Math.max(0, playbackOffset - shot.start);
        if (skipScaled < scaledDur) {
          connectVoiceFilter(ctx, src, voiceBus, shot.voiceFilter || "normal", sharedHallImp);
          src.start(relStart, skipScaled * vSpeed);
          nodes.push(src);

          const duckStart = Math.max(baseTime, relStart - 0.06);
          const duckEnd = relStart + (scaledDur - skipScaled);
          musicBus.gain.setValueAtTime(baseMusicGain, duckStart);
          musicBus.gain.linearRampToValueAtTime(baseMusicGain * 0.25, duckStart + 0.10);
          musicBus.gain.setValueAtTime(baseMusicGain * 0.25, Math.max(duckStart + 0.12, duckEnd - 0.06));
          musicBus.gain.linearRampToValueAtTime(baseMusicGain, duckEnd + 0.22);
        }
      }
    });

    return { nodes, compressor };
  }

  function startLivePlayback(timeline, project, voiceBuffers, customMusicBuffer, offsetSec) {
    stopLive();
    const ctx = ensureLiveCtx();
    liveMaster = ctx.createGain();
    liveMaster.connect(ctx.destination);
    const startAt = ctx.currentTime + 0.03;
    const { nodes } = buildMixGraph(ctx, liveMaster, timeline, project, voiceBuffers, customMusicBuffer, offsetSec, startAt);
    liveNodes = nodes;
    return { ctx, startAt };
  }

  function startLiveRecordingStream(timeline, project, voiceBuffers, customMusicBuffer) {
    stopLive();
    const ctx = ensureLiveCtx();
    const dest = ctx.createMediaStreamDestination();
    liveMaster = ctx.createGain();
    liveMaster.connect(dest);
    liveMaster.connect(ctx.destination);
    const startAt = ctx.currentTime + 0.05;
    const { nodes } = buildMixGraph(ctx, liveMaster, timeline, project, voiceBuffers, customMusicBuffer, 0, startAt);
    liveNodes = nodes;
    return { stream: dest.stream, ctx, startAt };
  }

  async function renderOfflineMix(timeline, project, voiceBuffers, customMusicBuffer, sampleRate = 48000) {
    const length = Math.max(sampleRate, Math.ceil((timeline.totalDuration + 0.35) * sampleRate));
    const offline = new OfflineAudioContext(2, length, sampleRate);
    buildMixGraph(offline, offline.destination, timeline, project, voiceBuffers, customMusicBuffer, 0, 0);
    return await offline.startRendering();
  }

  return {
    ensureLiveCtx,
    stopLive,
    decodeBase64Audio,
    computeAmplitudeEnvelope,
    startLivePlayback,
    startLiveRecordingStream,
    renderOfflineMix,
  };
})();
