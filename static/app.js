(() => {
  const MOODS = ["happy", "shy", "sad", "angry", "surprised", "love"];
  const EMOTIONS = ["neutral", "tender", "whisper", "crying", "angry", "laughing", "surprised"];
  const SFX_LIST = ["none", "heartbeat", "impact", "whoosh", "door", "footsteps", "phone", "chime", "thunder", "riser"];
  const AMBIENCE_LIST = ["none", "rain", "waves", "wind", "crickets"];
  const WEATHER_LIST = ["none", "rain", "petals", "snow", "fireflies"];
  const TRANSITIONS = ["dissolve", "fade", "whip", "match", "impact"];

  const uid = () => Math.random().toString(36).slice(2, 10);

  // ---------------- IndexedDB Storage ----------------
  const DB_NAME = "NexoraAnimeStudioDB";
  const DB_VER = 1;
  let db = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains("projects")) d.createObjectStore("projects", { keyPath: "id" });
        if (!d.objectStoreNames.contains("images")) d.createObjectStore("images", { keyPath: "key" });
        if (!d.objectStoreNames.contains("audioCache")) d.createObjectStore("audioCache", { keyPath: "key" });
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
    });
  }

  function idbGet(store, key) {
    return new Promise((resolve) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  function idbPut(store, val) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(val);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function idbGetAll(store) {
    return new Promise((resolve) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  }

  function idbDelete(store, key) {
    return new Promise((resolve) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(key);
      tx.oncomplete = () => resolve();
    });
  }

  // ---------------- Templates ----------------
  function makeTemplate(type) {
    const c1 = uid(), c2 = uid(), s1 = uid(), s2 = uid();
    const base = {
      id: uid(),
      updatedAt: Date.now(),
      language: "hinglish",
      format: "9:16",
      episode: "Episode 1",
      style: type === "sad" ? "sad" : type === "thriller" ? "thriller" : type === "comedy" ? "comedy" : "romantic",
      audio: { musicMood: type === "thriller" ? "suspense" : type === "sad" ? "sad" : type === "comedy" ? "happy" : "romantic", musicVol: 32, reverb: 15 },
      visuals: { subStyle: "karaoke", chromaThreshold: 235, chromaFeather: 22, letterbox: true, grain: true, beatCut: false },
      brand: { primary: "#ff4d79", accent: "#ffe066", watermark: "@NexoraStories" },
      characters: [
        { id: c1, name: "Meera", gender: "female", voiceId: "en-IN-NeerjaNeural", pitch: 0, rate: 0, stability: 0.5, style: 0.35, hairColor: "#1b1e34", outfitColor: "#ff4d79", eyeColor: "#4f8cff", skinColor: "#fde0cf" },
        { id: c2, name: "Aarav", gender: "male", voiceId: "en-IN-PrabhatNeural", pitch: -2, rate: 0, stability: 0.5, style: 0.35, hairColor: "#2c221e", outfitColor: "#3867d6", eyeColor: "#20bf6b", skinColor: "#f6d2bc" },
      ],
    };

    if (type === "sad") {
      return {
        ...base,
        title: "Baarish Ki Aakhiri Train",
        hookText: "Us raat usne alvida bhi nahi kaha...",
        endCard: "Kya Aarav wapas aayega? Part 2 ke liye Follow karo!",
        scenes: [
          {
            id: s1, title: "Station Platform — Baarish", ambience: "rain", weather: "rain", style: "sad",
            lines: [
              { id: uid(), characterId: "", text: "Raat ke gyarah baje the, aur baarish rukne ka naam nahi le rahi thi.", mood: "sad", emotion: "tender", sfx: "thunder", transition: "fade" },
              { id: uid(), characterId: c1, text: "Aarav, ek baar peeche toh mud kar dekho!", mood: "sad", emotion: "crying", sfx: "heartbeat", transition: "dissolve" },
              { id: uid(), characterId: c2, text: "Agar main ruk gaya, Meera, toh kabhi ja nahi paunga.", mood: "sad", emotion: "whisper", sfx: "none", transition: "dissolve" },
            ],
          },
          {
            id: s2, title: "Train Departure", ambience: "rain", weather: "rain", style: "sad",
            lines: [
              { id: uid(), characterId: "", text: "Train ki seeti baji, aur uske haath mein sirf ek bheega hua khat reh gaya.", mood: "sad", emotion: "tender", sfx: "whoosh", transition: "whip" },
            ],
          },
        ],
      };
    }

    if (type === "thriller") {
      return {
        ...base,
        title: "Room 404 Ka Raaz",
        hookText: "Phone pe uski apni aawaz thi... par woh wahan nahi thi!",
        endCard: "Darwaze ke peeche kaun tha? Part 2 Tomorrow!",
        scenes: [
          {
            id: s1, title: "Dark Corridor", ambience: "wind", weather: "none", style: "thriller",
            lines: [
              { id: uid(), characterId: "", text: "Raat ke do baje Meera ka phone baja. Screen par uska khud ka number tha.", mood: "surprised", emotion: "whisper", sfx: "phone", transition: "fade" },
              { id: uid(), characterId: c1, text: "Hello? Kaun bol raha hai? Mazak mat karo!", mood: "surprised", emotion: "angry", sfx: "heartbeat", transition: "impact" },
              { id: uid(), characterId: c2, text: "Peeche mat mudna Meera. Room 404 ka darwaza abhi khula hai.", mood: "angry", emotion: "whisper", sfx: "door", transition: "whip" },
            ],
          },
        ],
      };
    }

    if (type === "comedy") {
      return {
        ...base,
        title: "Chai Aur Exam Tension",
        hookText: "Exam se 10 minute pehle usne galat subject padh liya!",
        endCard: "Part 2 mein dekho result kya aaya! 😂",
        scenes: [
          {
            id: s1, title: "College Canteen", ambience: "none", weather: "petals", style: "comedy",
            lines: [
              { id: uid(), characterId: c2, text: "Bhai, aaj Maths ka paper hai na? Maine poori raat formula ratta maara hai!", mood: "happy", emotion: "laughing", sfx: "chime", transition: "fade" },
              { id: uid(), characterId: c1, text: "Aarav... aaj Physics ka exam hai. Date sheet dekhi thi tune?", mood: "surprised", emotion: "surprised", sfx: "impact", transition: "impact" },
              { id: uid(), characterId: c2, text: "Mera toh game baj gaya! Ab sirf chai aur bhagwan bacha sakte hain!", mood: "angry", emotion: "laughing", sfx: "whoosh", transition: "whip" },
            ],
          },
        ],
      };
    }

    // Default: Love story
    return {
      ...base,
      title: "College Terrace Ki Shaam",
      hookText: "3 saal chhupaya, aaj kehna hi padega...",
      endCard: "Meera ka jawab kya hoga? Part 2 ke liye Follow karo! ❤️",
      scenes: [
        {
          id: s1, title: "Sunset Rooftop", ambience: "wind", weather: "petals", style: "romantic",
          lines: [
            { id: uid(), characterId: "", text: "College ka aakhiri din tha, aur aasmaan bilkul gulabi ho chuka tha.", mood: "love", emotion: "tender", sfx: "chime", transition: "fade" },
            { id: uid(), characterId: c2, text: "Meera, main teen saal se tumse ek baat kehna chahta tha.", mood: "shy", emotion: "tender", sfx: "heartbeat", transition: "dissolve" },
            { id: uid(), characterId: c1, text: "Mujhe laga tum kabhi bologe hi nahi, Aarav.", mood: "love", emotion: "whisper", sfx: "none", transition: "dissolve" },
          ],
        },
      ],
    };
  }

  // ---------------- App State ----------------
  let project = makeTemplate("love");
  let historyUndo = [];
  let historyRedo = [];
  let serverVoices = { elevenlabs: [], edge_tts: [], gtts: [] };
  let assetsMap = new Map(); // key -> HTMLImageElement
  let voiceBuffers = new Map(); // shotId -> AudioBuffer
  let voiceEnvelopes = new Map(); // shotId -> Float32Array/Array
  let voiceWordsMap = new Map(); // shotId -> [{word, start, end}]
  let customMusicBuffer = null;
  let lastExportBlob = null;

  let isPlaying = false;
  let playStartCtxTime = 0;
  let playOffset = 0;
  let currentTimeSec = 0;
  let rafId = null;

  const $ = (id) => document.getElementById(id);

  function toast(msg, type = "") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    $("toastContainer").appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function pushUndo() {
    historyUndo.push(JSON.stringify(project));
    if (historyUndo.length > 30) historyUndo.shift();
    historyRedo = [];
  }

  let saveTimer = null;
  function scheduleAutosave() {
    project.updatedAt = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (db) idbPut("projects", project).catch(() => {});
    }, 350);
  }

  // ---------------- Cold-Start Tolerant Fetch ----------------
  async function apiFetch(url, opts = {}, retries = 3) {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetch(url, opts);
        return res;
      } catch (err) {
        if (attempt === retries) throw err;
        showServerBanner("Waking up Render free server (can take 30–60s on first load)...", "warn");
        await new Promise((r) => setTimeout(r, 4000 * (attempt + 1)));
      }
    }
  }

  function showServerBanner(text, kind = "warn") {
    const b = $("serverBanner");
    b.textContent = text;
    b.className = `banner banner-${kind}`;
    b.classList.remove("hidden");
  }

  function hideServerBanner() {
    $("serverBanner").classList.add("hidden");
  }

  async function wakeServerAndLoadVoices() {
    showServerBanner("Connecting to Nexora server (Render free tier may take 30–60s to wake)...", "warn");
    try {
      const h = await apiFetch("/api/health", {}, 4);
      const hData = await h.json();
      if (hData.ok) {
        showServerBanner(
          hData.elevenlabs_enabled
            ? "Server online • ElevenLabs Premium + Free Neural TTS active"
            : "Server online • Free Neural TTS active (set ELEVENLABS_API_KEY on Render for ElevenLabs)",
          "ok"
        );
        setTimeout(hideServerBanner, 4500);
      }
      const vRes = await apiFetch("/api/voices", {}, 2);
      const vData = await vRes.json();
      if (vData.ok) {
        serverVoices = vData.voices;
        renderCharactersUI();
      }
    } catch (err) {
      showServerBanner("Server offline or still waking up. Tap 'Voice Test' in a moment to retry.", "warn");
    }
  }

  // ---------------- Timeline Builder ----------------
  function buildTimeline() {
    const shots = [];
    const sceneSpans = [];
    let cursor = 0;
    let sideToggle = 0;

    project.scenes.forEach((sc) => {
      const scStart = cursor;
      sc.lines.forEach((ln) => {
        const char = project.characters.find((c) => c.id === ln.characterId);
        const vBuf = voiceBuffers.get(ln.id);
        const wordCount = Math.max(1, (ln.text || "").trim().split(/\s+/).length);
        const dur = vBuf ? Math.max(1.2, vBuf.duration + 0.35) : Math.max(2.2, wordCount * 0.44 + 0.4);
        const camSide = char ? (sideToggle++ % 2 === 0 ? "left" : "right") : "center";

        shots.push({
          id: ln.id,
          sceneId: sc.id,
          sceneTitle: sc.title,
          sceneStyle: sc.style || project.style,
          weather: sc.weather || "none",
          characterId: ln.characterId,
          speakerName: char ? char.name : "Narrator",
          text: ln.text,
          mood: ln.mood || "happy",
          emotion: ln.emotion || "neutral",
          sfx: ln.sfx || "none",
          transition: ln.transition || "dissolve",
          cameraSide: camSide,
          start: cursor,
          duration: dur,
          end: cursor + dur,
          words: voiceWordsMap.get(ln.id) || null,
          isEndCard: false,
        });
        cursor += dur;
      });
      sceneSpans.push({ sceneId: sc.id, ambience: sc.ambience || "none", start: scStart, end: cursor });
    });

    if (project.endCard && project.endCard.trim()) {
      shots.push({
        id: "end_card",
        sceneId: "end",
        sceneTitle: "End Card",
        text: project.endCard.trim(),
        start: cursor,
        duration: 2.8,
        end: cursor + 2.8,
        isEndCard: true,
      });
      cursor += 2.8;
    }

    return { shots, sceneSpans, totalDuration: Math.max(1, cursor) };
  }

  // ---------------- Hook Doctor ----------------
  function runHookDoctor() {
    const tl = buildTimeline();
    const findings = [];
    const firstShot = tl.shots.find((s) => !s.isEndCard);
    const hookText = (project.hookText || (firstShot ? firstShot.text : "")).trim();
    const hookWords = hookText ? hookText.split(/\s+/).length : 0;

    if (!hookText) {
      findings.push({ lvl: "err", msg: "Missing Hook: Add a punchy first-3-second hook banner so viewers don't swipe away." });
    } else if (hookWords > 12) {
      findings.push({ lvl: "warn", msg: `Hook is ${hookWords} words (long). Trim to 6–10 punchy Hinglish words for instant reading.` });
    } else {
      findings.push({ lvl: "ok", msg: `Strong hook length (${hookWords} words) — readable inside 3 seconds.` });
    }

    const curiosityRe = /(kya|kyun|kaise|raaz|kabhi|aakhiri|sab|sach|peeche|chhod|secret|why|never|last|\?|!)/i;
    if (curiosityRe.test(hookText)) {
      findings.push({ lvl: "ok", msg: "Curiosity trigger detected in opening hook." });
    } else {
      findings.push({ lvl: "warn", msg: "Low curiosity gap: Add a question or mystery word (e.g., 'Kya', 'Raaz', 'Aakhiri', '?') in the hook." });
    }

    const slowShots = tl.shots.filter((s) => !s.isEndCard && s.duration > 8.0);
    if (slowShots.length) {
      findings.push({ lvl: "warn", msg: `${slowShots.length} shot(s) exceed 8 seconds. Split long dialogues so visuals change every 5–8s.` });
    } else {
      findings.push({ lvl: "ok", msg: "Pacing looks great: every shot changes within 8 seconds." });
    }

    if (project.format === "9:16" && tl.totalDuration > 58) {
      findings.push({ lvl: "warn", msg: `Runtime is ~${Math.round(tl.totalDuration)}s. Keep Reels/Shorts under 55s or split into Part 2.` });
    } else {
      findings.push({ lvl: "ok", msg: `Estimated runtime: ~${Math.round(tl.totalDuration)}s (good fit for ${project.format}).` });
    }

    if (!project.endCard || !project.endCard.trim()) {
      findings.push({ lvl: "err", msg: "Missing Cliffhanger / Part 2 End Card. Add one to boost comments & follows." });
    } else {
      findings.push({ lvl: "ok", msg: "Cliffhanger / Part 2 End Card is set." });
    }

    const box = $("hookDoctorBox");
    box.innerHTML = `<strong>🩺 Hook Doctor Report</strong>` + findings.map((f) => `<div class="doctor-item doctor-${f.lvl}">• ${f.msg}</div>`).join("");
    box.classList.remove("hidden");
  }

  // ---------------- Voice Synthesis & Preloading ----------------
  async function synthesizeLine(shot, force = false) {
    if (shot.isEndCard || !shot.text.trim()) return null;
    const char = project.characters.find((c) => c.id === shot.characterId);
    const voiceId = char ? char.voiceId : "";
    const gender = char ? char.gender : "narrator";
    const pitch = char ? Number(char.pitch || 0) : -3;
    const rate = char ? Number(char.rate || 0) : -4;
    const cacheKey = `${project.language}|${voiceId}|${gender}|${shot.emotion}|${pitch}|${rate}|${shot.text.trim()}`;

    if (!force) {
      const cached = await idbGet("audioCache", cacheKey);
      if (cached && cached.audio_base64) {
        const buf = await window.NexoraAudio.decodeBase64Audio(cached.audio_base64);
        voiceBuffers.set(shot.id, buf);
        voiceEnvelopes.set(shot.id, window.NexoraAudio.computeAmplitudeEnvelope(buf, 30));
        voiceWordsMap.set(shot.id, cached.words || []);
        return cached.engine || "cache";
      }
    }

    const res = await apiFetch("/api/tts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: shot.text,
        language: project.language,
        gender,
        emotion: shot.emotion,
        voice_id: voiceId,
        pitch_offset: pitch,
        rate_offset: rate,
        stability: char ? char.stability : 0.55,
        style: char ? char.style : 0.3,
      }),
    }, 2);

    const data = await res.json();
    if (!data.ok) {
      const errMsg = (data.fallback_errors || []).map((e) => `${e.engine}: ${e.error}`).join(" | ") || data.error;
      throw new Error(errMsg);
    }

    await idbPut("audioCache", { key: cacheKey, audio_base64: data.audio_base64, words: data.words, engine: data.engine });
    const buf = await window.NexoraAudio.decodeBase64Audio(data.audio_base64);
    voiceBuffers.set(shot.id, buf);
    voiceEnvelopes.set(shot.id, window.NexoraAudio.computeAmplitudeEnvelope(buf, 30));
    voiceWordsMap.set(shot.id, data.words || []);
    return data.engine;
  }

  async function preloadAllVoices(onStep) {
    const tl = buildTimeline();
    const speakShots = tl.shots.filter((s) => !s.isEndCard && s.text.trim());
    let done = 0;
    let lastEngine = "";
    $("voiceStatusPill").textContent = `Voices: 0/${speakShots.length}`;

    for (const sh of speakShots) {
      try {
        lastEngine = await synthesizeLine(sh);
        done++;
        $("voiceStatusPill").textContent = `Voices: ${done}/${speakShots.length} (${lastEngine})`;
        if (onStep) onStep(done, speakShots.length, lastEngine);
      } catch (err) {
        toast(`Voice error on "${sh.text.slice(0, 24)}...": ${err.message}`, "err");
        $("voiceStatusPill").textContent = "Voices: Error (see toast)";
        throw err;
      }
    }
    renderTimelineStrip();
    updateCanvasSizeAndFrame();
    return lastEngine;
  }

  // ---------------- Image Assets & Prompts ----------------
  function buildImagePrompt(char, slot) {
    const base = `anime character portrait of ${char.name}, ${char.gender}, consistent face, crisp cel-shaded modern Makoto Shinkai anime style, upper body, plain solid pure white background (#FFFFFF), no text, no watermark`;
    if (slot === "eyes_closed") return `${base}, peaceful expression with eyes gently closed`;
    if (slot === "mouth_open") return `${base}, speaking expression with mouth slightly open`;
    return `${base}, ${slot} facial expression`;
  }

  function buildBgPrompt(scene) {
    return `cinematic anime background art of ${scene.title}, ${scene.style || project.style} lighting, Makoto Shinkai aesthetic, atmospheric depth, no characters, no people, no text, 16:9 widescreen`;
  }

  async function loadAllImagesFromDB() {
    assetsMap.clear();
    const all = await idbGetAll("images");
    await Promise.all(all.map((rec) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => { assetsMap.set(rec.key, img); resolve(); };
      img.onerror = () => resolve();
      img.src = rec.dataUrl;
    })));
  }

  function saveUploadedImage(key, file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = reader.result;
        await idbPut("images", { key, dataUrl });
        const img = new Image();
        img.onload = () => {
          assetsMap.set(key, img);
          window.NexoraRender.clearChromaCache();
          resolve();
        };
        img.src = dataUrl;
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  // ---------------- UI Rendering ----------------
  function syncHeaderAndFields() {
    $("projectSubtitle").textContent = `${project.title || "Untitled"} • ${project.format}`;
    $("inpTitle").value = project.title || "";
    $("selLanguage").value = project.language || "hinglish";
    $("selFormat").value = project.format || "9:16";
    $("inpEpisode").value = project.episode || "";
    $("inpHookText").value = project.hookText || "";
    $("inpEndCard").value = project.endCard || "";
    $("selStyle").value = project.style || "romantic";
    $("selMusicMood").value = project.audio.musicMood || "romantic";
    $("rngMusicVol").value = project.audio.musicVol ?? 32;
    $("lblMusicVol").textContent = `${project.audio.musicVol ?? 32}%`;
    $("rngReverb").value = project.audio.reverb ?? 15;
    $("lblReverb").textContent = `${project.audio.reverb ?? 15}%`;
    $("selSubStyle").value = project.visuals.subStyle || "karaoke";
    $("rngChroma").value = project.visuals.chromaThreshold ?? 235;
    $("lblChroma").textContent = project.visuals.chromaThreshold ?? 235;
    $("rngFeather").value = project.visuals.chromaFeather ?? 22;
    $("lblFeather").textContent = project.visuals.chromaFeather ?? 22;
    $("inpBrandPrimary").value = project.brand.primary || "#ff4d79";
    $("inpBrandAccent").value = project.brand.accent || "#ffe066";
    $("inpWatermark").value = project.brand.watermark || "";
    $("chkLetterbox").checked = !!project.visuals.letterbox;
    $("chkGrain").checked = !!project.visuals.grain;
    $("chkBeatCut").checked = !!project.visuals.beatCut;
  }

  function buildVoiceOptionsHTML(selectedId) {
    const groups = [
      { label: "ElevenLabs (Premium)", list: serverVoices.elevenlabs || [] },
      { label: "Edge Neural (Free)", list: serverVoices.edge_tts || [] },
      { label: "Google TTS (Fallback)", list: serverVoices.gtts || [] },
    ];
    let html = `<option value="">Auto (Best for Language)</option>`;
    groups.forEach((g) => {
      if (!g.list.length) return;
      html += `<optgroup label="${g.label}">`;
      g.list.forEach((v) => {
        html += `<option value="${v.id}" ${v.id === selectedId ? "selected" : ""}>${v.name}</option>`;
      });
      html += `</optgroup>`;
    });
    return html;
  }

  function renderCharactersUI() {
    const wrap = $("charactersList");
    wrap.innerHTML = "";
    project.characters.forEach((ch) => {
      const div = document.createElement("div");
      div.className = "subcard";
      div.innerHTML = `
        <div class="grid-3">
          <label class="field"><span>Name</span><input type="text" data-k="name" value="${ch.name}" /></label>
          <label class="field"><span>Gender</span>
            <select data-k="gender">
              <option value="female" ${ch.gender === "female" ? "selected" : ""}>Female</option>
              <option value="male" ${ch.gender === "male" ? "selected" : ""}>Male</option>
            </select>
          </label>
          <label class="field"><span>Voice</span><select data-k="voiceId">${buildVoiceOptionsHTML(ch.voiceId)}</select></label>
        </div>
        <div class="grid-3 mt-xs">
          <label class="field"><span>Pitch (${ch.pitch || 0} Hz)</span><input type="range" min="-10" max="10" data-k="pitch" value="${ch.pitch || 0}" /></label>
          <label class="field"><span>Hair / Outfit (Vector Fallback)</span>
            <div class="row-gap">
              <input type="color" data-k="hairColor" value="${ch.hairColor || "#1b1e34"}" />
              <input type="color" data-k="outfitColor" value="${ch.outfitColor || "#ff4d79"}" />
            </div>
          </label>
          <div class="row-gap" style="align-items:flex-end; justify-content:flex-end;">
            <button class="btn btn-sm btn-outline btn-prev-voice">▶ Preview Voice</button>
            <button class="btn btn-sm btn-danger btn-del-char">Delete</button>
          </div>
        </div>
      `;
      div.querySelectorAll("[data-k]").forEach((inp) => {
        inp.addEventListener("change", () => {
          pushUndo();
          ch[inp.dataset.k] = inp.type === "range" ? Number(inp.value) : inp.value;
          scheduleAutosave();
          renderScenesUI();
          renderImageSlotsUI();
          renderThumbCharSelect();
        });
      });
      div.querySelector(".btn-prev-voice").addEventListener("click", async () => {
        toast(`Testing ${ch.name}'s voice...`);
        try {
          const fakeShot = { id: "prev_" + ch.id, characterId: ch.id, text: `Namaste, main ${ch.name} hoon.`, emotion: "tender", isEndCard: false };
          const eng = await synthesizeLine(fakeShot, true);
          const buf = voiceBuffers.get(fakeShot.id);
          if (buf) {
            const ctx = window.NexoraAudio.ensureLiveCtx();
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.connect(ctx.destination);
            src.start();
            toast(`Played via ${eng}`, "ok");
          }
        } catch (err) {
          toast(`Preview failed: ${err.message}`, "err");
        }
      });
      div.querySelector(".btn-del-char").addEventListener("click", () => {
        pushUndo();
        project.characters = project.characters.filter((c) => c.id !== ch.id);
        scheduleAutosave();
        renderAll();
      });
      wrap.appendChild(div);
    });
  }

  function renderScenesUI() {
    const wrap = $("scenesList");
    wrap.innerHTML = "";
    project.scenes.forEach((sc, sIdx) => {
      const box = document.createElement("div");
      box.className = "scene-box";
      box.innerHTML = `
        <div class="card-head">
          <div class="row-gap wrap" style="flex:1">
            <input type="text" class="sc-title" value="${sc.title}" placeholder="Scene Name" style="max-width:220px; background:#1b2133; color:#fff; border:1px solid #29324b; padding:7px 10px; border-radius:8px;" />
            <select class="sc-amb" style="background:#1b2133; color:#fff; border:1px solid #29324b; padding:7px; border-radius:8px;">
              ${AMBIENCE_LIST.map((a) => `<option value="${a}" ${sc.ambience === a ? "selected" : ""}>Ambience: ${a}</option>`).join("")}
            </select>
            <select class="sc-weather" style="background:#1b2133; color:#fff; border:1px solid #29324b; padding:7px; border-radius:8px;">
              ${WEATHER_LIST.map((w) => `<option value="${w}" ${sc.weather === w ? "selected" : ""}>Weather: ${w}</option>`).join("")}
            </select>
          </div>
          <div class="row-gap">
            <button class="btn btn-sm btn-accent btn-add-line">+ Line</button>
            <button class="btn btn-sm btn-danger btn-del-sc">✕</button>
          </div>
        </div>
        <div class="lines-container"></div>
      `;

      box.querySelector(".sc-title").addEventListener("input", (e) => { sc.title = e.target.value; scheduleAutosave(); });
      box.querySelector(".sc-amb").addEventListener("change", (e) => { sc.ambience = e.target.value; scheduleAutosave(); });
      box.querySelector(".sc-weather").addEventListener("change", (e) => { sc.weather = e.target.value; scheduleAutosave(); });
      box.querySelector(".btn-add-line").addEventListener("click", () => {
        pushUndo();
        sc.lines.push({
          id: uid(),
          characterId: project.characters[0]?.id || "",
          text: "",
          mood: "happy",
          emotion: "neutral",
          sfx: "none",
          transition: "dissolve",
        });
        scheduleAutosave();
        renderScenesUI();
      });
      box.querySelector(".btn-del-sc").addEventListener("click", () => {
        if (project.scenes.length <= 1) return toast("Keep at least 1 scene.", "err");
        pushUndo();
        project.scenes.splice(sIdx, 1);
        scheduleAutosave();
        renderAll();
      });

      const linesWrap = box.querySelector(".lines-container");
      sc.lines.forEach((ln, lIdx) => {
        const card = document.createElement("div");
        card.className = "line-card";
        card.draggable = true;
        card.innerHTML = `
          <div class="line-head">
            <div class="row-gap wrap">
              <span class="drag-handle" title="Drag to reorder">☰</span>
              <select class="ln-char" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px 8px; border-radius:7px;">
                <option value="">Narrator</option>
                ${project.characters.map((c) => `<option value="${c.id}" ${ln.characterId === c.id ? "selected" : ""}>${c.name}</option>`).join("")}
              </select>
              <select class="ln-mood" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${MOODS.map((m) => `<option value="${m}" ${ln.mood === m ? "selected" : ""}>Mood: ${m}</option>`).join("")}
              </select>
              <select class="ln-emo" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${EMOTIONS.map((e) => `<option value="${e}" ${ln.emotion === e ? "selected" : ""}>Voice: ${e}</option>`).join("")}
              </select>
              <select class="ln-sfx" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${SFX_LIST.map((x) => `<option value="${x}" ${ln.sfx === x ? "selected" : ""}>SFX: ${x}</option>`).join("")}
              </select>
              <select class="ln-tr" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${TRANSITIONS.map((tr) => `<option value="${tr}" ${ln.transition === tr ? "selected" : ""}>Cut: ${tr}</option>`).join("")}
              </select>
            </div>
            <div class="row-gap">
              <button class="icon-btn btn-up" title="Move Up">↑</button>
              <button class="icon-btn btn-dn" title="Move Down">↓</button>
              <button class="icon-btn btn-del-ln" title="Delete">✕</button>
            </div>
          </div>
          <textarea class="ln-text" rows="2" placeholder="Write Hinglish dialogue or narration..." style="width:100%; background:#131724; color:#fff; border:1px solid #29324b; border-radius:8px; padding:8px; font-size:14px;">${ln.text}</textarea>
        `;

        card.querySelector(".ln-char").addEventListener("change", (e) => { ln.characterId = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-mood").addEventListener("change", (e) => { ln.mood = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-emo").addEventListener("change", (e) => { ln.emotion = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-sfx").addEventListener("change", (e) => { ln.sfx = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-tr").addEventListener("change", (e) => { ln.transition = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-text").addEventListener("input", (e) => { ln.text = e.target.value; scheduleAutosave(); });

        card.querySelector(".btn-up").addEventListener("click", () => {
          if (lIdx === 0) return;
          pushUndo();
          [sc.lines[lIdx - 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx - 1]];
          scheduleAutosave(); renderScenesUI();
        });
        card.querySelector(".btn-dn").addEventListener("click", () => {
          if (lIdx >= sc.lines.length - 1) return;
          pushUndo();
          [sc.lines[lIdx + 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx + 1]];
          scheduleAutosave(); renderScenesUI();
        });
        card.querySelector(".btn-del-ln").addEventListener("click", () => {
          pushUndo();
          sc.lines.splice(lIdx, 1);
          scheduleAutosave(); renderScenesUI();
        });

        card.addEventListener("dragstart", (e) => e.dataTransfer.setData("text/plain", JSON.stringify({ sIdx, lIdx })));
        card.addEventListener("dragover", (e) => e.preventDefault());
        card.addEventListener("drop", (e) => {
          e.preventDefault();
          try {
            const from = JSON.parse(e.dataTransfer.getData("text/plain"));
            if (from.sIdx === sIdx && from.lIdx !== lIdx) {
              pushUndo();
              const [moved] = sc.lines.splice(from.lIdx, 1);
              sc.lines.splice(lIdx, 0, moved);
              scheduleAutosave(); renderScenesUI();
            }
          } catch (_) {}
        });

        linesWrap.appendChild(card);
      });

      wrap.appendChild(box);
    });
  }

  function renderImageSlotsUI() {
    const cWrap = $("charImageSlots");
    cWrap.innerHTML = "";
    const slots = [...MOODS, "eyes_closed", "mouth_open"];

    project.characters.forEach((ch) => {
      const box = document.createElement("div");
      box.className = "subcard";
      box.innerHTML = `<strong>${ch.name}</strong> <span class="hint">(Optional eyes_closed = blink, mouth_open = lip-sync)</span><div class="slot-grid"></div>`;
      const grid = box.querySelector(".slot-grid");

      slots.forEach((sl) => {
        const key = `char_${ch.id}_${sl}`;
        const existing = assetsMap.get(key);
        const card = document.createElement("div");
        card.className = "slot-card";
        card.innerHTML = `
          <div class="slot-title">${sl.replace("_", " ")}</div>
          <div class="slot-thumb">${existing ? `<img src="${existing.src}" />` : "Vector Fallback"}</div>
          <div class="row-gap">
            <label class="btn btn-sm btn-accent" style="flex:1; text-align:center;">
              Upload
              <input type="file" accept="image/*" hidden />
            </label>
            <button class="btn btn-sm btn-outline btn-copy-p" title="Copy AI Image Prompt">Prompt</button>
          </div>
          ${existing ? `<button class="btn btn-sm btn-ghost btn-clear-img">Remove</button>` : ""}
        `;
        card.querySelector("input[type=file]").addEventListener("change", async (e) => {
          if (!e.target.files[0]) return;
          await saveUploadedImage(key, e.target.files[0]);
          toast(`Saved ${ch.name} (${sl})`, "ok");
          renderImageSlotsUI();
        });
        card.querySelector(".btn-copy-p").addEventListener("click", () => {
          navigator.clipboard.writeText(buildImagePrompt(ch, sl));
          toast("Image prompt copied! Paste into any AI image generator.", "ok");
        });
        const clr = card.querySelector(".btn-clear-img");
        if (clr) {
          clr.addEventListener("click", async () => {
            await idbDelete("images", key);
            assetsMap.delete(key);
            renderImageSlotsUI();
          });
        }
        grid.appendChild(card);
      });
      cWrap.appendChild(box);
    });

    const bWrap = $("sceneBgSlots");
    bWrap.innerHTML = `<div class="slot-grid"></div>`;
    const bGrid = bWrap.querySelector(".slot-grid");
    project.scenes.forEach((sc) => {
      const key = `bg_${sc.id}`;
      const existing = assetsMap.get(key);
      const card = document.createElement("div");
      card.className = "slot-card";
      card.innerHTML = `
        <div class="slot-title">${sc.title}</div>
        <div class="slot-thumb">${existing ? `<img src="${existing.src}" />` : "Procedural Anime BG"}</div>
        <div class="row-gap">
          <label class="btn btn-sm btn-accent" style="flex:1; text-align:center;">
            Upload BG
            <input type="file" accept="image/*" hidden />
          </label>
          <button class="btn btn-sm btn-outline btn-copy-p">Prompt</button>
        </div>
        ${existing ? `<button class="btn btn-sm btn-ghost btn-clear-img">Remove</button>` : ""}
      `;
      card.querySelector("input[type=file]").addEventListener("change", async (e) => {
        if (!e.target.files[0]) return;
        await saveUploadedImage(key, e.target.files[0]);
        toast(`Saved background for ${sc.title}`, "ok");
        renderImageSlotsUI();
      });
      card.querySelector(".btn-copy-p").addEventListener("click", () => {
        navigator.clipboard.writeText(buildBgPrompt(sc));
        toast("Background prompt copied!", "ok");
      });
      const clr = card.querySelector(".btn-clear-img");
      if (clr) {
        clr.addEventListener("click", async () => {
          await idbDelete("images", key);
          assetsMap.delete(key);
          renderImageSlotsUI();
        });
      }
      bGrid.appendChild(card);
    });
  }

  function renderTimelineStrip() {
    const tl = buildTimeline();
    $("lblShotCount").textContent = `${tl.shots.length} shots • ${Math.round(tl.totalDuration)}s`;
    $("rngTimeline").max = tl.totalDuration.toFixed(2);
    const strip = $("timelineStrip");
    strip.innerHTML = "";
    tl.shots.forEach((sh) => {
      const el = document.createElement("div");
      el.className = "tl-shot" + (currentTimeSec >= sh.start && currentTimeSec < sh.end ? " active" : "");
      el.innerHTML = `
        <div class="tl-shot-top"><span>${sh.speakerName || "End Card"}</span><span>${sh.duration.toFixed(1)}s</span></div>
        <div class="tl-shot-txt">${sh.text || "(empty)"}</div>
      `;
      el.addEventListener("click", () => {
        stopPreview();
        currentTimeSec = sh.start + 0.05;
        updateCanvasSizeAndFrame();
      });
      strip.appendChild(el);
    });
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateCanvasSizeAndFrame() {
    const canvas = $("previewCanvas");
    if (project.format === "16:9") {
      if (canvas.width !== 1280 || canvas.height !== 720) { canvas.width = 1280; canvas.height = 720; }
    } else {
      if (canvas.width !== 720 || canvas.height !== 1280) { canvas.width = 720; canvas.height = 1280; }
    }
    const tl = buildTimeline();
    const ctx = canvas.getContext("2d");
    window.NexoraRender.renderFrame(ctx, canvas.width, canvas.height, currentTimeSec, tl, project, assetsMap, voiceEnvelopes);
    $("rngTimeline").value = currentTimeSec;
    $("lblTime").textContent = `${formatMMSS(currentTimeSec)} / ${formatMMSS(tl.totalDuration)}`;
  }

  function stopPreview() {
    isPlaying = false;
    cancelAnimationFrame(rafId);
    window.NexoraAudio.stopLive();
    $("btnPlayPause").textContent = "▶ Play";
  }

  async function startPreview() {
    const tl = buildTimeline();
    const missingVoices = tl.shots.some((s) => !s.isEndCard && s.text.trim() && !voiceBuffers.has(s.id));
    if (missingVoices) {
      $("previewOverlayStatus").textContent = "Loading voices...";
      $("previewOverlayStatus").classList.remove("hidden");
      try {
        await preloadAllVoices();
      } catch (_) {
        toast("Playing preview without missing server voices.", "err");
      }
      $("previewOverlayStatus").classList.add("hidden");
    }
    const freshTl = buildTimeline();
    if (currentTimeSec >= freshTl.totalDuration - 0.1) currentTimeSec = 0;
    playOffset = currentTimeSec;
    const { ctx, startAt } = window.NexoraAudio.startLivePlayback(freshTl, project, voiceBuffers, customMusicBuffer, playOffset);
    playStartCtxTime = startAt;
    isPlaying = true;
    $("btnPlayPause").textContent = "⏸ Pause";

    function loop() {
      if (!isPlaying) return;
      currentTimeSec = playOffset + Math.max(0, ctx.currentTime - playStartCtxTime);
      if (currentTimeSec >= freshTl.totalDuration) {
        stopPreview();
        currentTimeSec = 0;
        updateCanvasSizeAndFrame();
        return;
      }
      updateCanvasSizeAndFrame();
      rafId = requestAnimationFrame(loop);
    }
    rafId = requestAnimationFrame(loop);
  }

  function renderThumbCharSelect() {
    const sel = $("selThumbChar");
    sel.innerHTML = project.characters.map((c) => `<option value="${c.id}">${c.name}</option>`).join("");
  }

  function drawThumbPreview() {
    const canvas = $("thumbCanvas");
    const ratio = $("selThumbRatio").value;
    canvas.width = ratio === "9:16" ? 1080 : 1280;
    canvas.height = ratio === "9:16" ? 1920 : 720;
    window.NexoraRender.renderThumbnail(canvas, {
      layout: $("selThumbLayout").value,
      title: $("inpThumbTitle").value,
      sub: $("inpThumbSub").value,
      charId: $("selThumbChar").value,
      mood: $("selThumbMood").value,
    }, project, assetsMap);
  }

  function renderAll() {
    syncHeaderAndFields();
    renderCharactersUI();
    renderScenesUI();
    renderImageSlotsUI();
    renderTimelineStrip();
    renderThumbCharSelect();
    updateCanvasSizeAndFrame();
  }

  // ---------------- Event Wiring ----------------
  function bindEvents() {
    // Stepper
    document.querySelectorAll(".step-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopPreview();
        document.querySelectorAll(".step-tab").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".step-panel").forEach((p) => p.classList.remove("active"));
        btn.classList.add("active");
        $(`step-${btn.dataset.step}`).classList.add("active");
        if (btn.dataset.step === "preview") {
          renderTimelineStrip();
          updateCanvasSizeAndFrame();
        }
        if (btn.dataset.step === "images") renderImageSlotsUI();
      });
    });

    // Core project fields
    const bindField = (id, fn) => $(id).addEventListener("input", () => { fn($(id)); scheduleAutosave(); });
    bindField("inpTitle", (el) => { project.title = el.value; $("projectSubtitle").textContent = `${project.title} • ${project.format}`; });
    bindField("selLanguage", (el) => { project.language = el.value; });
    bindField("selFormat", (el) => {
      project.format = el.value;
      $("selExportPreset").value = el.value === "16:9" ? "1280x720" : "720x1280";
      updateCanvasSizeAndFrame();
    });
    bindField("inpEpisode", (el) => { project.episode = el.value; });
    bindField("inpHookText", (el) => { project.hookText = el.value; });
    bindField("inpEndCard", (el) => { project.endCard = el.value; });
    bindField("selStyle", (el) => { project.style = el.value; updateCanvasSizeAndFrame(); });

    bindField("selMusicMood", (el) => { project.audio.musicMood = el.value; });
    bindField("rngMusicVol", (el) => { project.audio.musicVol = Number(el.value); $("lblMusicVol").textContent = `${el.value}%`; });
    bindField("rngReverb", (el) => { project.audio.reverb = Number(el.value); $("lblReverb").textContent = `${el.value}%`; });
    bindField("selSubStyle", (el) => { project.visuals.subStyle = el.value; updateCanvasSizeAndFrame(); });
    bindField("rngChroma", (el) => { project.visuals.chromaThreshold = Number(el.value); $("lblChroma").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bindField("rngFeather", (el) => { project.visuals.chromaFeather = Number(el.value); $("lblFeather").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bindField("inpBrandPrimary", (el) => { project.brand.primary = el.value; updateCanvasSizeAndFrame(); });
    bindField("inpBrandAccent", (el) => { project.brand.accent = el.value; updateCanvasSizeAndFrame(); });
    bindField("inpWatermark", (el) => { project.brand.watermark = el.value; updateCanvasSizeAndFrame(); });
    $("chkLetterbox").addEventListener("change", (e) => { project.visuals.letterbox = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkGrain").addEventListener("change", (e) => { project.visuals.grain = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkBeatCut").addEventListener("change", (e) => { project.visuals.beatCut = e.target.checked; scheduleAutosave(); });

    // Custom music upload
    $("inpCustomMusic").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const arr = await f.arrayBuffer();
        const ctx = window.NexoraAudio.ensureLiveCtx();
        customMusicBuffer = await ctx.decodeAudioData(arr);
        toast("Custom royalty-free music loaded!", "ok");
      } catch (err) {
        toast("Could not decode audio file.", "err");
      }
    });
    $("btnClearMusic").addEventListener("click", () => { customMusicBuffer = null; $("inpCustomMusic").value = ""; toast("Reverted to procedural music."); });

    // Templates & Story Helper
    document.querySelectorAll(".tpl-btn").forEach((b) => {
      b.addEventListener("click", () => {
        pushUndo();
        project = makeTemplate(b.dataset.tpl);
        voiceBuffers.clear();
        scheduleAutosave();
        renderAll();
        toast(`Loaded ${b.dataset.tpl} template!`, "ok");
      });
    });

    $("btnPart2").addEventListener("click", () => {
      pushUndo();
      const clone = JSON.parse(JSON.stringify(project));
      clone.id = uid();
      clone.title = `${project.title} — Part 2`;
      clone.episode = "Part 2";
      clone.hookText = "Part 1 ke baad jo hua, woh kisi ne nahi socha tha...";
      project = clone;
      scheduleAutosave();
      renderAll();
      toast("Created Part 2 copy!", "ok");
    });

    $("btnGenPrompt").addEventListener("click", () => {
      const idea = $("inpIdea").value.trim() || "An emotional college love story in the rain";
      const prompt = `Write a 45-second cinematic anime short story in Hinglish (Hindi written in Roman English letters) based on this idea: "${idea}".\nRules:\n1. Start with a 6-10 word curiosity hook.\n2. Format every line strictly as: CharacterName (emotion): Dialogue\n3. Keep each line short (5-7 seconds spoken) for fast visual pacing.\n4. End on a dramatic cliffhanger for Part 2.`;
      navigator.clipboard.writeText(prompt);
      toast("AI Story Prompt copied! Paste into any AI, then use 'Paste Quick Script'.", "ok");
    });

    $("btnPasteScript").addEventListener("click", () => $("quickPasteWrap").classList.toggle("hidden"));
    $("btnApplyQuickPaste").addEventListener("click", () => {
      const raw = $("inpQuickPaste").value.trim();
      if (!raw) return;
      pushUndo();
      const targetScene = project.scenes[0];
      raw.split("\n").map((l) => l.trim()).filter(Boolean).forEach((row) => {
        const m = row.match(/^([^(:]+)(?:\(([^)]+)\))?\s*:\s*(.+)$/);
        if (m) {
          const spk = m[1].trim();
          const emo = (m[2] || "neutral").trim().toLowerCase();
          const txt = m[3].trim();
          let charId = "";
          if (spk.toLowerCase() !== "narrator") {
            let found = project.characters.find((c) => c.name.toLowerCase() === spk.toLowerCase());
            if (!found) {
              found = { id: uid(), name: spk, gender: "female", voiceId: "", pitch: 0, rate: 0, stability: 0.5, style: 0.35, hairColor: "#22263d", outfitColor: "#7c5cff", eyeColor: "#4f8cff", skinColor: "#fde0cf" };
              project.characters.push(found);
            }
            charId = found.id;
          }
          targetScene.lines.push({
            id: uid(),
            characterId: charId,
            text: txt,
            mood: MOODS.includes(emo) ? emo : "happy",
            emotion: EMOTIONS.includes(emo) ? emo : "neutral",
            sfx: "none",
            transition: "dissolve",
          });
        } else {
          targetScene.lines.push({ id: uid(), characterId: "", text: row, mood: "happy", emotion: "neutral", sfx: "none", transition: "dissolve" });
        }
      });
      $("inpQuickPaste").value = "";
      $("quickPasteWrap").classList.add("hidden");
      scheduleAutosave();
      renderAll();
      toast("Script imported into Scene 1!", "ok");
    });

    // Add Character / Scene
    $("btnAddChar").addEventListener("click", () => {
      pushUndo();
      project.characters.push({
        id: uid(), name: `Character ${project.characters.length + 1}`, gender: "female",
        voiceId: "", pitch: 0, rate: 0, stability: 0.5, style: 0.35,
        hairColor: "#2b213a", outfitColor: "#20bf6b", eyeColor: "#ff4d79", skinColor: "#fde0cf",
      });
      scheduleAutosave(); renderAll();
    });

    $("btnAddScene").addEventListener("click", () => {
      pushUndo();
      project.scenes.push({ id: uid(), title: `Scene ${project.scenes.length + 1}`, ambience: "none", weather: "none", style: project.style, lines: [] });
      scheduleAutosave(); renderAll();
    });

    // Hook Doctor & Voice Test
    $("btnHookDoctor").addEventListener("click", runHookDoctor);
    $("btnVoiceTest").addEventListener("click", async () => {
      const box = $("voiceTestBox");
      box.innerHTML = "Testing server voice engines (ElevenLabs → edge-tts → gTTS)...";
      box.classList.remove("hidden");
      try {
        const res = await apiFetch("/api/tts/test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: project.language }),
        }, 2);
        const data = await res.json();
        box.innerHTML = `<strong>🔊 Voice Engine Diagnostic (Active: ${data.active_engine || "None"})</strong>` +
          (data.report || []).map((r) =>
            `<div class="doctor-item ${r.ok ? "doctor-ok" : "doctor-warn"}">• <b>${r.engine}</b>: ${r.ok ? `OK (${r.ms}ms, ${r.words} word timings)` : r.error}</div>`
          ).join("");
        if (data.sample_audio_base64) {
          const buf = await window.NexoraAudio.decodeBase64Audio(data.sample_audio_base64);
          const ctx = window.NexoraAudio.ensureLiveCtx();
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start();
        }
      } catch (err) {
        box.innerHTML = `<div class="doctor-err">Voice test failed: ${err.message}</div>`;
      }
    });

    // Preview Controls
    $("btnPlayPause").addEventListener("click", () => isPlaying ? stopPreview() : startPreview());
    $("btnStop").addEventListener("click", () => { stopPreview(); currentTimeSec = 0; updateCanvasSizeAndFrame(); });
    $("rngTimeline").addEventListener("input", (e) => { stopPreview(); currentTimeSec = Number(e.target.value); updateCanvasSizeAndFrame(); });
    $("btnPreloadVoices").addEventListener("click", () => preloadAllVoices().then((eng) => toast(`All voices preloaded (${eng})!`, "ok")).catch(() => {}));

    // Export Controls
    $("exportEngineBadge").textContent = window.NexoraExport.supportsWebCodecs()
      ? "WebCodecs H.264 + AAC Ready"
      : "WebCodecs Unavailable (Will use MediaRecorder)";

    $("btnExportVideo").addEventListener("click", async () => {
      stopPreview();
      const [w, h] = $("selExportPreset").value.split("x").map(Number);
      const mode = $("selExportMode").value;
      $("exportProgressWrap").classList.remove("hidden");
      $("btnCancelExport").classList.remove("hidden");
      $("btnExportVideo").disabled = true;
      $("exportResultBox").innerHTML = "";
      $("btnServerConvert").classList.add("hidden");

      const setProg = (phase, pct, eta) => {
        $("exportPhaseText").textContent = phase;
        $("exportBarFill").style.width = `${pct}%`;
        $("exportEtaText").textContent = eta;
      };

      try {
        setProg("Synthesizing & caching all voices...", 2, "Please wait");
        await preloadAllVoices((d, tot) => setProg(`Synthesizing voice ${d}/${tot}...`, Math.round((d / tot) * 10), "Fetching TTS"));
        const tl = buildTimeline();
        const opts = {
          width: w, height: h, fps: 30, timeline: tl, project,
          assets: assetsMap, voiceBuffers, voiceEnvelopes, customMusicBuffer, onProgress: setProg,
        };

        let result;
        if (mode === "webcodecs" && window.NexoraExport.supportsWebCodecs()) {
          result = await window.NexoraExport.exportWebCodecsMP4(opts);
        } else {
          result = await window.NexoraExport.exportMediaRecorderFallback(opts);
        }

        lastExportBlob = result.blob;
        const url = URL.createObjectURL(result.blob);
        const fname = `${(project.title || "nexora-anime").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.${result.ext}`;
        $("exportResultBox").innerHTML = `
          <a class="btn btn-accent" href="${url}" download="${fname}">⬇ Save ${fname} (${(result.blob.size / 1048576).toFixed(2)} MB)</a>
        `;
        if (result.ext === "webm") $("btnServerConvert").classList.remove("hidden");
        toast("Video export complete!", "ok");
      } catch (err) {
        toast(`Export failed: ${err.message}`, "err");
        $("exportPhaseText").textContent = `Error: ${err.message}`;
      } finally {
        $("btnExportVideo").disabled = false;
        $("btnCancelExport").classList.add("hidden");
      }
    });

    $("btnCancelExport").addEventListener("click", () => window.NexoraExport.cancel());

    $("btnServerConvert").addEventListener("click", async () => {
      if (!lastExportBlob) return;
      toast("Uploading WebM to server ffmpeg converter...");
      const fd = new FormData();
      fd.append("file", lastExportBlob, "video.webm");
      try {
        const res = await apiFetch("/api/convert", { method: "POST", body: fd }, 1);
        if (!res.ok) throw new Error((await res.json()).error || "Server convert failed");
        const mp4Blob = await res.blob();
        const url = URL.createObjectURL(mp4Blob);
        const a = document.createElement("a");
        a.href = url; a.download = "nexora-converted.mp4"; a.click();
        toast("Converted MP4 downloaded!", "ok");
      } catch (err) {
        toast(err.message, "err");
      }
    });

    // Metadata Generator
    $("btnGenMeta").addEventListener("click", () => {
      const title = `${project.title || "Emotional Anime Story"} | ${project.episode || "Part 1"} #shorts`;
      const desc = `${project.hookText || ""}\n\nWatch till the end! ${project.endCard || ""}\n\nMade with Nexora Anime Story Studio.`;
      const tags = `#anime #hinglishstory #animestory #shorts #reels #emotionalstory #nexorastudio`;
      $("outMetaTitle").value = title;
      $("outMetaDesc").value = desc;
      $("outMetaTags").value = tags;
      toast("Metadata generated!", "ok");
    });

    // Thumbnail Modal
    $("btnThumbModal").addEventListener("click", () => {
      $("inpThumbTitle").value = (project.hookText || project.title || "ANIME STORY").slice(0, 32).toUpperCase();
      $("inpThumbSub").value = `${(project.episode || "PART 1").toUpperCase()} • ANIME STORY`;
      $("thumbModal").classList.remove("hidden");
      drawThumbPreview();
    });
    ["selThumbLayout", "selThumbRatio", "inpThumbTitle", "inpThumbSub", "selThumbChar", "selThumbMood"].forEach((id) => {
      $(id).addEventListener("input", drawThumbPreview);
    });
    $("btnDownloadThumb").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = $("thumbCanvas").toDataURL("image/png");
      a.download = `${(project.title || "thumbnail").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
      a.click();
    });

    // Projects Modal
    $("btnProjects").addEventListener("click", async () => {
      const all = await idbGetAll("projects");
      const list = $("projectsList");
      list.innerHTML = all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((p) => `
        <div class="subcard row-gap" style="justify-content:space-between;">
          <div><strong>${p.title || "Untitled"}</strong><div class="hint">${p.format} • ${p.scenes?.length || 0} scenes</div></div>
          <div class="row-gap">
            <button class="btn btn-sm btn-accent" data-open="${p.id}">Open</button>
            <button class="btn btn-sm btn-danger" data-del="${p.id}">✕</button>
          </div>
        </div>
      `).join("") || `<p class="hint">No saved projects yet.</p>`;

      list.querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", async () => {
        const loaded = await idbGet("projects", b.dataset.open);
        if (loaded) { project = loaded; voiceBuffers.clear(); renderAll(); $("projectsModal").classList.add("hidden"); }
      }));
      list.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        await idbDelete("projects", b.dataset.del);
        b.closest(".subcard").remove();
      }));
      $("projectsModal").classList.remove("hidden");
    });

    $("btnNewProject").addEventListener("click", () => {
      project = makeTemplate("love");
      voiceBuffers.clear();
      scheduleAutosave(); renderAll();
      $("projectsModal").classList.add("hidden");
    });

    $("btnExportJson").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${(project.title || "nexora-project").replace(/[^a-z0-9]+/gi, "-")}.json`;
      a.click();
    });

    $("inpImportJson").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        project = JSON.parse(await f.text());
        scheduleAutosave(); renderAll();
        $("projectsModal").classList.add("hidden");
        toast("Project JSON imported!", "ok");
      } catch (_) { toast("Invalid JSON file.", "err"); }
    });

    $("btnShareLink").addEventListener("click", () => {
      const encoded = btoa(unescape(encodeURIComponent(JSON.stringify(project))));
      const url = `${location.origin}${location.pathname}#share=${encoded}`;
      navigator.clipboard.writeText(url);
      toast("Share link copied (contains script & settings; images stay local).", "ok");
    });

    // Modal close buttons
    document.querySelectorAll(".modal-close").forEach((b) => {
      b.addEventListener("click", () => $(b.dataset.close).classList.add("hidden"));
    });

    // Undo / Redo & Desktop Shortcuts
    const doUndo = () => {
      if (!historyUndo.length) return;
      historyRedo.push(JSON.stringify(project));
      project = JSON.parse(historyUndo.pop());
      scheduleAutosave(); renderAll();
    };
    const doRedo = () => {
      if (!historyRedo.length) return;
      historyUndo.push(JSON.stringify(project));
      project = JSON.parse(historyRedo.pop());
      scheduleAutosave(); renderAll();
    };
    $("btnUndo").addEventListener("click", doUndo);
    $("btnRedo").addEventListener("click", doRedo);
    document.addEventListener("keydown", (e) => {
      if (e.target.matches("input, textarea, select")) return;
      if (e.code === "Space") { e.preventDefault(); isPlaying ? stopPreview() : startPreview(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); doUndo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); doRedo(); }
    });
  }

  // ---------------- Boot ----------------
  async function init() {
    await openDB();
    await loadAllImagesFromDB();

    if (location.hash.startsWith("#share=")) {
      try {
        const json = decodeURIComponent(escape(atob(location.hash.slice(7))));
        project = JSON.parse(json);
        toast("Loaded shared project!", "ok");
      } catch (_) {}
    } else {
      const saved = await idbGetAll("projects");
      if (saved.length) {
        saved.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
        project = saved[0];
      } else {
        await idbPut("projects", project);
      }
    }

    bindEvents();
    renderAll();
    wakeServerAndLoadVoices();
  }

  init();
})();
