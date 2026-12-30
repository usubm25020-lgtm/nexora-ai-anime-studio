window.NexoraExport = (() => {
  let cancelFlag = false;

  function cancel() {
    cancelFlag = true;
  }

  function supportsWebCodecs() {
    return typeof VideoEncoder !== "undefined" &&
           typeof AudioEncoder !== "undefined" &&
           typeof VideoFrame !== "undefined" &&
           typeof AudioData !== "undefined" &&
           typeof window.Mp4Muxer !== "undefined";
  }

  async function pickVideoCodecConfig(width, height, fps) {
    const candidates = [
      "avc1.4d002a", // Main L4.2 (1080p30+)
      "avc1.42002a", // Baseline L4.2
      "avc1.420028", // Baseline L4.0
      "avc1.42001f", // Baseline L3.1 (720p)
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
    const sampleRates = [48000, 44100];
    for (const sampleRate of sampleRates) {
      const cfg = {
        codec: "mp4a.40.2",
        sampleRate,
        numberOfChannels: 2,
        bitrate: 128000,
      };
      try {
        const res = await AudioEncoder.isConfigSupported(cfg);
        if (res.supported) return cfg;
      } catch (_) {}
    }
    return null;
  }

  async function exportWebCodecsMP4({
    width,
    height,
    fps = 30,
    timeline,
    project,
    assets,
    voiceBuffers,
    voiceEnvelopes,
    customMusicBuffer,
    onProgress,
  }) {
    cancelFlag = false;
    const videoCfg = await pickVideoCodecConfig(width, height, fps);
    if (!videoCfg) throw new Error("WEBCODECS_UNSUPPORTED: No H.264 profile supported.");

    const audioCfg = await pickAudioCodecConfig();
    if (!audioCfg) throw new Error("WEBCODECS_UNSUPPORTED: AAC AudioEncoder not supported.");

    const sr = audioCfg.sampleRate;
    onProgress("Mixing voices, music & SFX offline...", 14, "Calculating...");
    const mixedAudio = await window.NexoraAudio.renderOfflineMix(
      timeline,
      project,
      voiceBuffers,
      customMusicBuffer,
      sr
    );
    if (cancelFlag) throw new Error("Export cancelled.");

    const target = new window.Mp4Muxer.ArrayBufferTarget();
    const muxer = new window.Mp4Muxer.Muxer({
      target,
      video: { codec: "avc", width, height },
      audio: { codec: "aac", numberOfChannels: 2, sampleRate: sr },
      fastStart: "in-memory",
    });

    let encoderErr = null;
    const videoEncoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => { encoderErr = e; },
    });
    videoEncoder.configure(videoCfg);

    const audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => { encoderErr = e; },
    });
    audioEncoder.configure(audioCfg);

    // 1. Encode offline mixed stereo AAC audio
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
      const audioData = new AudioData({
        format: "f32-planar",
        sampleRate: sr,
        numberOfFrames: frames,
        numberOfChannels: 2,
        timestamp: Math.round((offset / sr) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
      while (audioEncoder.encodeQueueSize > 12) {
        await new Promise((r) => setTimeout(r, 10));
      }
    }
    await audioEncoder.flush();

    // 2. Render & encode video frames deterministically
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    const totalFrames = Math.max(1, Math.ceil(timeline.totalDuration * fps));
    const frameDurUs = Math.round((1 / fps) * 1_000_000);
    const t0 = performance.now();

    for (let f = 0; f < totalFrames; f++) {
      if (cancelFlag) throw new Error("Export cancelled.");
      if (encoderErr) throw encoderErr;
      const t = f / fps;
      window.NexoraRender.renderFrame(ctx, width, height, t, timeline, project, assets, voiceEnvelopes);

      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(t * 1_000_000),
        duration: frameDurUs,
      });
      videoEncoder.encode(frame, { keyFrame: f % (fps * 2) === 0 });
      frame.close();

      while (videoEncoder.encodeQueueSize > 6) {
        await new Promise((r) => setTimeout(r, 12));
      }

      if (f % 6 === 0 || f === totalFrames - 1) {
        const pct = 20 + Math.round((f / totalFrames) * 77);
        const elapsed = (performance.now() - t0) / 1000;
        const rate = (f + 1) / Math.max(0.05, elapsed);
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

    const blob = new Blob([target.buffer], { type: "video/mp4" });
    onProgress("Export complete!", 100, "Done");
    return { blob, ext: "mp4", mime: "video/mp4" };
  }

  async function exportMediaRecorderFallback({
    width,
    height,
    fps = 30,
    timeline,
    project,
    assets,
    voiceBuffers,
    voiceEnvelopes,
    customMusicBuffer,
    onProgress,
  }) {
    cancelFlag = false;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");

    // Draw frame 0 before captureStream so iOS Safari initializes video track cleanly
    window.NexoraRender.renderFrame(ctx, width, height, 0, timeline, project, assets, voiceEnvelopes);

    const mimeCandidates = [
      "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
      "video/mp4;codecs=avc1,mp4a.40.2",
      "video/mp4",
      "video/webm;codecs=vp9,opus",
      "video/webm;codecs=vp8,opus",
      "video/webm",
    ];
    const mimeType = (typeof MediaRecorder !== "undefined" && mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m))) || "";
    const ext = mimeType.includes("webm") ? "webm" : "mp4";

    const liveCtx = window.NexoraAudio.ensureLiveCtx();
    if (liveCtx.state === "suspended") {
      try { await liveCtx.resume(); } catch (_) {}
    }

    const videoStream = canvas.captureStream(fps);
    const { stream: audioStream, ctx: audioCtx, startAt } = window.NexoraAudio.startLiveRecordingStream(
      timeline,
      project,
      voiceBuffers,
      customMusicBuffer
    );

    const combined = new MediaStream([
      ...videoStream.getVideoTracks(),
      ...audioStream.getAudioTracks(),
    ]);

    const recOpts = mimeType ? { mimeType, videoBitsPerSecond: 4_000_000 } : { videoBitsPerSecond: 4_000_000 };
    const recorder = new MediaRecorder(combined, recOpts);
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };

    return await new Promise((resolve, reject) => {
      recorder.onerror = (e) => {
        window.NexoraAudio.stopLive();
        reject(e.error || new Error("MediaRecorder failed."));
      };
      recorder.onstop = () => {
        window.NexoraAudio.stopLive();
        const finalMime = recorder.mimeType || mimeType || (ext === "mp4" ? "video/mp4" : "video/webm");
        const finalExt = finalMime.includes("webm") ? "webm" : "mp4";
        onProgress("Export complete!", 100, "Done");
        resolve({ blob: new Blob(chunks, { type: finalMime }), ext: finalExt, mime: finalMime });
      };
      recorder.start(250);

      function tick() {
        if (cancelFlag) {
          try { recorder.stop(); } catch (_) {}
          reject(new Error("Export cancelled."));
          return;
        }
        const t = Math.max(0, audioCtx.currentTime - startAt);
        window.NexoraRender.renderFrame(ctx, width, height, t, timeline, project, assets, voiceEnvelopes);
        const pct = Math.min(99, 15 + Math.round((t / Math.max(0.1, timeline.totalDuration)) * 84));
        const rem = Math.max(0, Math.ceil(timeline.totalDuration - t));
        onProgress(`Recording with iOS/Browser audio (${ext.toUpperCase()})...`, pct, `ETA ~${rem}s`);
        if (t >= timeline.totalDuration + 0.15) {
          try { recorder.stop(); } catch (_) {}
          return;
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  // Smart export: tries fast WebCodecs first, automatically falls back to iOS-safe MediaRecorder on codec failure
  async function exportAuto(opts) {
    if (opts.mode !== "mediarecorder" && supportsWebCodecs()) {
      try {
        return await exportWebCodecsMP4(opts);
      } catch (err) {
        if (cancelFlag || String(err.message || "").includes("cancelled")) throw err;
        opts.onProgress("Switching to iOS-compatible MP4 recorder...", 15, "Starting...");
      }
    }
    return await exportMediaRecorderFallback(opts);
  }

  return {
    supportsWebCodecs,
    cancel,
    exportWebCodecsMP4,
    exportMediaRecorderFallback,
    exportAuto,
  };
})();
