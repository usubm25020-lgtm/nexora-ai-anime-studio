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
    return normalizeAudioBuffer(decoded, 0.22);
  }

  function normalizeAudioBuffer(audioBuf, targetRms = 0.22) {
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

  function createReverbImpulse(ctx, seconds = 1.0, decay = 2.6) {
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

  function makePhoneDistortionCurve(amount = 24) {
    const n = 256;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
    return curve;
  }

  // Per-line cinematic voice filter routing (Normal / Cave Echo / Phone Call / Inner Thought)
  function connectWithVoiceFilter(ctx, src, dest, filterType, sharedCaveImpulse, sharedThoughtImpulse) {
    if (!filterType || filterType === "normal") {
      src.connect(dest);
      return;
    }

    if (filterType === "cave") {
      // Dry + multi-tap cave delay + lush hall tail
      const dry = ctx.createGain();
      dry.gain.value = 0.85;
      src.connect(dry);
      dry.connect(dest);

      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.24;
      const fb = ctx.createGain();
      fb.gain.value = 0.36;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1600;
      const wetDelay = ctx.createGain();
      wetDelay.gain.value = 0.42;

      src.connect(delay);
      delay.connect(lp);
      lp.connect(fb);
      fb.connect(delay);
      lp.connect(wetDelay);
      wetDelay.connect(dest);

      const conv = ctx.createConvolver();
      conv.buffer = sharedCaveImpulse;
      const wetRev = ctx.createGain();
      wetRev.gain.value = 0.45;
      src.connect(conv);
      conv.connect(wetRev);
      wetRev.connect(dest);
      return;
    }

    if (filterType === "phone") {
      // Narrow telephone bandpass + subtle speaker grit
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 420;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2750;
      const shaper = ctx.createWaveShaper();
      shaper.curve = makePhoneDistortionCurve(18);
      const gain = ctx.createGain();
      gain.gain.value = 1.15;

      src.connect(hp);
      hp.connect(lp);
      lp.connect(shaper);
      shaper.connect(gain);
      gain.connect(dest);
      return;
    }

    if (filterType === "thought") {
      // Soft dreamy inner-monologue / flashback reverb
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 260;
      const dry = ctx.createGain();
      dry.gain.value = 0.65;
      const conv = ctx.createConvolver();
      conv.buffer = sharedThoughtImpulse;
      const wet = ctx.createGain();
      wet.gain.value = 0.58;

      src.connect(hp);
      hp.connect(dry);
      dry.connect(dest);
      hp.connect(conv);
      conv.connect(wet);
      wet.connect(dest);
      return;
    }

    src.connect(dest);
  }

  function scheduleProceduralMusic(ctx, dest, mood, totalDuration, startOffset = 0) {
    if (!mood || mood === "none") return [];
    const nodes = [];
    const presets = {
      romantic: { bpm: 78, chords: [[261.63, 329.63, 392.0, 493.88], [220.0, 261.63, 329.63, 392.0], [174.61, 220.0, 261.63, 329.63], [196.0, 246.94, 293.66, 392.0]], wave: "triangle" },
      sad: { bpm: 64, chords: [[220.0, 261.63, 329.63], [174.61, 220.0, 261.63], [130.81, 196.0, 261.63], [164.81, 196.0, 246.94]], wave: "sine" },
      suspense: { bpm: 88, chords: [[110.0, 130.81, 155.56], [116.54, 138.59, 164.81], [98.0, 123.47, 146.83], [110.0, 130.81, 155.56]], wave: "sawtooth" },
      happy: { bpm: 108, chords: [[261.63, 329.63, 392.0], [196.0, 246.94, 293.66], [220.0, 261.63, 329.63], [174.61, 220.0, 261.63]], wave: "triangle" },
    };
    const p = presets[mood] || presets.romantic;
    const beatDur = 60 / p.bpm;
    const barDur = beatDur * 4;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = mood === "suspense" ? 520 : 1400;
    filter.connect(dest);

    let bar = 0;
    for (let t = 0; t < totalDuration; t += barDur) {
      const chord = p.chords[bar % p.chords.length];
      bar++;
      const barStart = startOffset + t;
      const barEnd = Math.min(startOffset + totalDuration, barStart + barDur);
      if (barEnd <= barStart) break;

      chord.forEach((freq) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = p.wave;
        osc.frequency.setValueAtTime(freq, barStart);
        g.gain.setValueAtTime(0.0001, barStart);
        g.gain.linearRampToValueAtTime(0.055, barStart + 0.35);
        g.gain.setValueAtTime(0.05, Math.max(barStart + 0.4, barEnd - 0.35));
        g.gain.linearRampToValueAtTime(0.0001, barEnd);
        osc.connect(g); g.connect(filter);
        osc.start(barStart); osc.stop(barEnd + 0.05);
        nodes.push(osc);
      });

      for (let b = 0; b < 4; b++) {
        const nt = barStart + b * beatDur;
        if (nt >= startOffset + totalDuration) break;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(chord[b % chord.length] * (mood === "suspense" ? 0.5 : 2), nt);
        g.gain.setValueAtTime(0.0001, nt);
        g.gain.linearRampToValueAtTime(0.06, nt + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0005, nt + beatDur * 0.9);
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
      filter.type = "bandpass"; filter.frequency.value = 1800; filter.Q.value = 0.7; g.gain.value = 0.10;
    } else if (ambience === "wind") {
      filter.type = "lowpass"; filter.frequency.value = 420; g.gain.value = 0.14;
    } else if (ambience === "waves") {
      filter.type = "lowpass"; filter.frequency.value = 550; g.gain.value = 0.10;
    } else if (ambience === "crickets") {
      filter.type = "bandpass"; filter.frequency.value = 4300; filter.Q.value = 9; g.gain.value = 0.05;
    }
    src.connect(filter); filter.connect(g); g.connect(dest);
    src.start(startTime); src.stop(startTime + duration);
    nodes.push(src);
    return nodes;
  }

  function scheduleSfx(ctx, dest, sfx, t) {
    if (!sfx || sfx === "none") return [];
    const nodes = [];
    if (sfx === "heartbeat") {
      [0, 0.24, 0.9, 1.14].forEach((off) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(72, t + off);
        osc.frequency.exponentialRampToValueAtTime(36, t + off + 0.14);
        g.gain.setValueAtTime(0.35, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.18);
        osc.connect(g); g.connect(dest);
        osc.start(t + off); osc.stop(t + off + 0.2);
        nodes.push(osc);
      });
    } else if (sfx === "impact" || sfx === "door") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(sfx === "door" ? 130 : 110, t);
      osc.frequency.exponentialRampToValueAtTime(28, t + 0.35);
      g.gain.setValueAtTime(0.45, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 0.42);
      nodes.push(osc);
    } else if (sfx === "whoosh" || sfx === "thunder") {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 1.5);
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      f.type = sfx === "thunder" ? "lowpass" : "bandpass";
      f.frequency.setValueAtTime(sfx === "thunder" ? 220 : 300, t);
      f.frequency.exponentialRampToValueAtTime(sfx === "thunder" ? 70 : 1800, t + 0.35);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(sfx === "thunder" ? 0.4 : 0.25, t + 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, t + (sfx === "thunder" ? 1.4 : 0.45));
      src.connect(f); f.connect(g); g.connect(dest);
      src.start(t); src.stop(t + 1.5);
      nodes.push(src);
    } else if (sfx === "chime" || sfx === "phone") {
      const freqs = sfx === "phone" ? [880, 1108, 880, 1108] : [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((fr, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(fr, t + idx * 0.11);
        g.gain.setValueAtTime(0.22, t + idx * 0.11);
        g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.11 + 0.35);
        osc.connect(g); g.connect(dest);
        osc.start(t + idx * 0.11); osc.stop(t + idx * 0.11 + 0.38);
        nodes.push(osc);
      });
    } else if (sfx === "riser") {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(120, t);
      osc.frequency.exponentialRampToValueAtTime(920, t + 1.2);
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.22, t + 1.15);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.25);
      osc.connect(g); g.connect(dest);
      osc.start(t); osc.stop(t + 1.3);
      nodes.push(osc);
    } else if (sfx === "footsteps") {
      [0, 0.35, 0.7, 1.05].forEach((off) => {
        const src = ctx.createBufferSource();
        src.buffer = createNoiseBuffer(ctx, 0.12);
        const f = ctx.createBiquadFilter();
        f.type = "lowpass"; f.frequency.value = 380;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.25, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.1);
        src.connect(f); f.connect(g); g.connect(dest);
        src.start(t + off); src.stop(t + off + 0.12);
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
    compressor.threshold.value = -10;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.15;
    compressor.connect(destination);

    const voiceBus = ctx.createGain();
    voiceBus.gain.value = 1.0;
    voiceBus.connect(compressor);

    const reverbAmt = (project.audio.reverb || 0) / 100;
    if (reverbAmt > 0.01) {
      const convolver = ctx.createConvolver();
      convolver.buffer = createReverbImpulse(ctx, 0.9, 2.8);
      const wet = ctx.createGain();
      wet.gain.value = reverbAmt * 0.45;
      voiceBus.connect(convolver);
      convolver.connect(wet);
      wet.connect(compressor);
    }

    const sharedCaveImpulse = createReverbImpulse(ctx, 1.8, 2.0);
    const sharedThoughtImpulse = createReverbImpulse(ctx, 2.2, 1.8);

    const musicBus = ctx.createGain();
    const baseMusicGain = (project.audio.musicVol ?? 32) / 100;
    musicBus.gain.setValueAtTime(baseMusicGain, baseTime);
    musicBus.connect(compressor);

    const sfxBus = ctx.createGain();
    sfxBus.gain.setValueAtTime((project.audio.sfxVol ?? 85) / 100, baseTime);
    sfxBus.connect(compressor);

    const ambBus = ctx.createGain();
    ambBus.gain.setValueAtTime((project.audio.ambienceVol ?? 100) / 100, baseTime);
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
          connectWithVoiceFilter(ctx, src, voiceBus, shot.voiceFilter || "normal", sharedCaveImpulse, sharedThoughtImpulse);
          src.start(relStart, skipScaled * vSpeed);
          nodes.push(src);

          const duckStart = Math.max(baseTime, relStart - 0.06);
          const duckEnd = relStart + (scaledDur - skipScaled);
          musicBus.gain.setValueAtTime(baseMusicGain, duckStart);
          musicBus.gain.linearRampToValueAtTime(baseMusicGain * 0.28, duckStart + 0.10);
          musicBus.gain.setValueAtTime(baseMusicGain * 0.28, Math.max(duckStart + 0.12, duckEnd - 0.06));
          musicBus.gain.linearRampToValueAtTime(baseMusicGain, duckEnd + 0.20);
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
    const length = Math.max(sampleRate, Math.ceil((timeline.totalDuration + 0.4) * sampleRate));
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
