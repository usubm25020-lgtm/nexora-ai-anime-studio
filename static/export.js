window.NexoraExport = (() => {
  let cancelFlag = false;

  function cancel() {
    cancelFlag = true;
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
           (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function supportsWebCodecsVideo() {
    return typeof VideoEncoder !== "undefined" &&
           typeof VideoFrame !== "undefined" &&
           typeof window.Mp4Muxer !== "undefined";
  }

  function supportsWebCodecs() {
    return supportsWebCodecsVideo() &&
           typeof AudioEncoder !== "undefined" &&
           typeof AudioData !== "undefined";
  }

  // Encode OfflineAudioContext AudioBuffer to 16-bit PCM WAV Blob (100% iOS-safe)
  function encodeAudioBufferToWav(audioBuf) {
    const sr = audioBuf.sampleRate;
    const isLong = audioBuf.duration > 180;
    const numCh = isLong ? 1 : Math.min(2, audioBuf.numberOfChannels);
    const numFrames = audioBuf.length;
    const bytesPerSample = 2;
    const blockAlign = numCh * bytesPerSample;
    const dataSize = numFrames * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const view = new DataView(buf);

    const writeStr = (off, s) => {
      for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
    };
    writeStr(0, "RIFF");
    view.setUint32(4, 36 + dataSize, true);
    writeStr(8, "WAVE");
    writeStr(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numCh, true);
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    writeStr(36, "data");
    view.setUint32(40, dataSize, true);

    const ch0 = audioBuf.getChannelData(0);
    const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
    let pos = 44;
    if (numCh === 1) {
      for (let i = 0; i < numFrames; i++) {
        const s = Math.max(-1, Math.min(1, (ch0[i] + ch1[i]) * 0.5));
        view.setInt16(pos, s < 0 ? s * 0x8000 : s * 0x7fff, true);
        pos += 2;
      }
    } else {
      for (let i = 0; i < numFrames; i++) {
        const s0 = Math.max(-1, Math.min(1, ch0[i]));
        const s1 = Math.max(-1, Math.min(1, ch1[i]));
        view.setInt16(pos, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
        view.setInt16(pos + 2, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
        pos += 4;
      }
    }
    return new Blob([buf], { type: "audio/wav" });
  }

  async function pickVideoCodecConfig(width, height, fps) {
    const candidates = [
      "avc1.4d002a", // Main L4.2
      "avc1.42002a", // Baseline L4.2
      "avc1.420028", // Baseline L4.0
      "avc1.42001f", // Baseline L3.1
    ];
    for (const codec of candidates) {
      const cfg = {
        codec,
        width,
        height,
        bitrate: width * height > 1000000 ? 6_000_000 : 3_500_000,
        framerate: fps,
      };
      try {
        const res = await VideoEncoder.isConfigSupported(cfg);
        if (res.supported) return cfg;
      } catch (_) {}
    }
    return null;
  }

  async function pickAudioCodecConfig() {
    for (const sampleRate of [48000, 44100]) {
      const cfg = { codec: "mp4a.40.2", sampleRate, numberOfChannels: 2, bitrate: 128000 };
      try {
        const res = await AudioEncoder.isConfigSupported(cfg);
        if (res.supported) return cfg;
      } catch (_) {}
    }
    return null;
  }

  // Fast 100% local MP4 (used on Android/Desktop Chrome where WebCodecs H.264 + AAC works natively)
  async function exportWebCodecsMP4({
    width, height, fps = 30, timeline, project, assets, voiceBuffers, voiceEnvelopes, customMusicBuffer, onProgress,
  }) {
    cancelFlag = false;
    const videoCfg = await pickVideoCodecConfig(width, height, fps);
    if (!videoCfg) throw new Error("WEBCODECS_UNSUPPORTED: No H.264 profile.");
    const audioCfg = await pickAudioCodecConfig();
    if (!audioCfg) throw new Error("WEBCODECS_UNSUPPORTED: No AAC encoder.");

    const sr = audioCfg.sampleRate;
    onProgress("Mixing voices, music & SFX offline...", 14, "Calculating...");
    const mixedAudio = await window.NexoraAudio.renderOfflineMix(timeline, project, voiceBuffers, customMusicBuffer, sr);
    if (cancelFlag) throw new Error("Export cancelled.");

    const target = new window.Mp4Muxer.ArrayBufferTarget();
    const muxer = new window.Mp4Muxer.Muxer({
      target,
      video: { codec: "avc", width, height },
      audio: { codec: "aac", numberOfChannels: 2, sampleRate: sr },
      fastStart: "in-memory",
    });

    let encoderErr = null;
    const videoEncoder = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encoderErr = e; } });
    videoEncoder.configure(videoCfg);
    const audioEncoder = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { encoderErr = e; } });
    audioEncoder.configure(audioCfg);

    onProgress("Encoding AAC audio track...", 18, "Almost ready...");
    const ch0 = mixedAudio.getChannelData(0);
    const ch1 = mixedAudio.numberOfChannels > 1 ? mixedAudio.getChannelData(1) : ch0;
    const chunkSize = 4096;
    for (let offset = 0; offset < mixedAudio.length; offset += chunkSize) {
      if (cancelFlag) throw new Error("Export cancelled.");
      if (encoderErr) throw encoderErr;
      const frames = Math.min(chunkSize, mixedAudio.length - offset);
      const planar = new Float32Array(frames * 2);
      planar.set(ch0.subarray(offset, offset + frames), 0);
      planar.set(ch1.subarray(offset, offset + frames), frames);
      const ad = new AudioData({ format: "f32-planar", sampleRate: sr, numberOfFrames: frames, numberOfChannels: 2, timestamp: Math.round((offset / sr) * 1_000_000), data: planar });
      audioEncoder.encode(ad);
      ad.close();
      while (audioEncoder.encodeQueueSize > 12) await new Promise((r) => setTimeout(r, 10));
    }
    await audioEncoder.flush();

    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    const totalFrames = Math.max(1, Math.ceil(timeline.totalDuration * fps));
    const frameDurUs = Math.round((1 / fps) * 1_000_000);
    const t0 = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (cancelFlag) throw new Error("Export cancelled.");
      if (encoderErr) throw encoderErr;
      const t = f / fps;
      window.NexoraRender.renderFrame(ctx, width, height, t, timeline, project, assets, voiceEnvelopes);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1_000_000), duration: frameDurUs });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();
      while (videoEncoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 12));
      if (f % 6 === 0 || f === totalFrames - 1) {
        const pct = 20 + Math.round((f / totalFrames) * 77);
        const rate = (f + 1) / Math.max(0.05, (performance.now() - t0) / 1000);
        const etaSec = Math.max(0, Math.round((totalFrames - f) / Math.max(0.1, rate)));
        onProgress(`Rendering frame ${f + 1} / ${totalFrames}`, pct, `ETA ~${etaSec}s`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    onProgress("Muxing MP4 file...", 98, "1s");
    await videoEncoder.flush();
    videoEncoder.close();
    audioEncoder.close();
    muxer.finalize();

    onProgress("Export complete!", 100, "Done");
    return { blob: new Blob([target.buffer], { type: "video/mp4" }), ext: "mp4", mime: "video/mp4" };
  }

  // Video-only fast WebCodecs MP4 (for iOS Safari 16.4+ before fast server audio mux)
  async function exportVideoOnlyWebCodecs({ width, height, fps = 30, timeline, project, assets, voiceEnvelopes, onProgress }) {
    const videoCfg = await pickVideoCodecConfig(width, height, fps);
    if (!videoCfg) throw new Error("No VideoEncoder H.264 support.");

    const target = new window.Mp4Muxer.ArrayBufferTarget();
    const muxer = new window.Mp4Muxer.Muxer({ target, video: { codec: "avc", width, height }, fastStart: "in-memory" });

    let encoderErr = null;
    const videoEncoder = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { encoderErr = e; } });
    videoEncoder.configure(videoCfg);

    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    const totalFrames = Math.max(1, Math.ceil(timeline.totalDuration * fps));
    const frameDurUs = Math.round((1 / fps) * 1_000_000);
    const t0 = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (cancelFlag) throw new Error("Export cancelled.");
      if (encoderErr) throw encoderErr;
      const t = f / fps;
      window.NexoraRender.renderFrame(ctx, width, height, t, timeline, project, assets, voiceEnvelopes);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1_000_000), duration: frameDurUs });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();
      while (videoEncoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 12));
      if (f % 6 === 0 || f === totalFrames - 1) {
        const pct = 20 + Math.round((f / totalFrames) * 65);
        const rate = (f + 1) / Math.max(0.05, (performance.now() - t0) / 1000);
        const etaSec = Math.max(0, Math.round((totalFrames - f) / Math.max(0.1, rate)));
        onProgress(`Rendering video ${f + 1} / ${totalFrames}`, pct, `ETA ~${etaSec}s`);
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await videoEncoder.flush();
    videoEncoder.close();
    muxer.finalize();
    return { blob: new Blob([target.buffer], { type: "video/mp4" }), ext: "mp4" };
  }

  // Video-only MediaRecorder (never relies on broken iOS live audio capture!)
  async function exportVideoOnlyMediaRecorder({ width, height, fps = 30, timeline, project, assets, voiceEnvelopes, onProgress }) {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d");
    window.NexoraRender.renderFrame(ctx, width, height, 0, timeline, project, assets, voiceEnvelopes);

    const mimeCandidates = [
      "video/mp4;codecs=avc1.42E01E",
      "video/mp4;codecs=avc1",
      "video/mp4",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];
    const mimeType = (typeof MediaRecorder !== "undefined" && mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))) || "";
    const stream = canvas.captureStream(fps);
    const recOpts = mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : { videoBitsPerSecond: 4_000_000 };
    const recorder = new MediaRecorder(stream, recOpts);
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    return await new Promise((resolve, reject) => {
      recorder.onerror = (e) => reject(e.error || new Error("Video recorder failed."));
      recorder.onstop = () => {
        const finalMime = recorder.mimeType || mimeType || "video/mp4";
        const ext = finalMime.includes("webm") ? "webm" : "mp4";
        resolve({ blob: new Blob(chunks, { type: finalMime }), ext });
      };
      recorder.start(250);
      const t0 = performance.now();

      function tick() {
        if (cancelFlag) {
          try { recorder.stop(); } catch (_) {}
          reject(new Error("Export cancelled."));
          return;
        }
        const t = (performance.now() - t0) / 1000;
        window.NexoraRender.renderFrame(ctx, width, height, Math.min(t, timeline.totalDuration), timeline, project, assets, voiceEnvelopes);
        const pct = Math.min(85, 20 + Math.round((t / Math.max(0.1, timeline.totalDuration)) * 65));
        const rem = Math.max(0, Math.ceil(timeline.totalDuration - t));
        onProgress("Recording video frames (iOS Safe)...", pct, `ETA ~${rem}s`);
        if (t >= timeline.totalDuration + 0.12) {
          try { recorder.stop(); } catch (_) {}
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  async function muxOnServer(videoBlob, wavBlob, ext, onProgress) {
    onProgress("Merging crystal-clear AAC audio on server (~3s)...", 90, "3–5s");
    const fd = new FormData();
    fd.append("video", videoBlob, `video.${ext}`);
    fd.append("audio", wavBlob, "audio.wav");

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch("/api/mux", { method: "POST", body: fd });
      if (res.ok) {
        const mp4Blob = await res.blob();
        onProgress("Export complete (Guaranteed Sound)!", 100, "Done");
        return { blob: mp4Blob, ext: "mp4", mime: "video/mp4", wavBlob };
      }
      let errMsg = `Server mux HTTP ${res.status}`;
      try { const j = await res.json(); if (j.error) errMsg = j.error; } catch (_) {}
      if (attempt === 1) throw new Error(errMsg);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  // GUARANTEED SOUND PIPELINE FOR iOS + FAST LOCAL FOR ANDROID/DESKTOP
  async function exportAuto(opts) {
    cancelFlag = false;

    // 1. On non-iOS browsers with full WebCodecs (H.264 + AAC), do 100% local fast MP4
    if (!isIOS() && opts.mode !== "mediarecorder" && supportsWebCodecs()) {
      try {
        return await exportWebCodecsMP4(opts);
      } catch (err) {
        if (cancelFlag || String(err.message || "").includes("cancelled")) throw err;
        opts.onProgress("Switching to guaranteed audio mux pipeline...", 14, "Starting...");
      }
    }

    // 2. iOS Safari (or fallback): Mix offline 44.1kHz WAV + Render Video + Fast Server FFmpeg Mux
    opts.onProgress("Mixing voices, music & SFX offline (iOS Safe)...", 14, "Mixing...");
    const mixedAudio = await window.NexoraAudio.renderOfflineMix(
      opts.timeline,
      opts.project,
      opts.voiceBuffers,
      opts.customMusicBuffer,
      44100
    );
    if (cancelFlag) throw new Error("Export cancelled.");
    const wavBlob = encodeAudioBufferToWav(mixedAudio);

    let videoRes = null;
    if (opts.mode !== "mediarecorder" && supportsWebCodecsVideo()) {
      try {
        videoRes = await exportVideoOnlyWebCodecs(opts);
      } catch (err) {
        if (cancelFlag || String(err.message || "").includes("cancelled")) throw err;
        videoRes = null;
      }
    }
    if (!videoRes) {
      videoRes = await exportVideoOnlyMediaRecorder(opts);
    }
    if (cancelFlag) throw new Error("Export cancelled.");

    return await muxOnServer(videoRes.blob, wavBlob, videoRes.ext, opts.onProgress);
  }

  return {
    isIOS,
    supportsWebCodecs,
    cancel,
    exportWebCodecsMP4,
    exportAuto,
  };
})();
