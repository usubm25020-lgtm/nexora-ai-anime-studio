(() => {
  const MOODS = ["happy", "shy", "sad", "angry", "surprised", "love"];
  const EMOTIONS = ["neutral", "tender", "whisper", "crying", "angry", "laughing", "surprised"];
  const SFX_LIST = ["none", "impact", "dramatic_hit", "whoosh", "heartbeat", "thunder", "riser", "sword_slash", "door", "footsteps", "phone", "chime", "notification"];
  const AMBIENCE_LIST = ["none", "rain", "waves", "wind", "crickets"];
  const WEATHER_LIST = ["none", "rain", "petals", "snow", "fireflies", "fog"];
  const TRANSITIONS = ["dissolve", "fade", "whip", "impact"];
  const CAMERAS = ["medium", "wide", "closeup", "extreme", "dutch"];
  const VOICE_FILTERS = ["normal", "phone", "thought", "cave"];
  const STYLES = ["thriller", "romantic", "sad", "comedy", "flashback"];

  // 1-CLICK VOICE VARIETY PRESETS
  const VOICE_PRESETS = {
    deep_male:   { label: "Deep Male",     gender: "male",   voiceId: "en-IN-PrabhatNeural", pitch: -14, rate: -6 },
    adult_male:  { label: "Adult Male",    gender: "male",   voiceId: "en-IN-PrabhatNeural", pitch: -2,  rate: 0  },
    young_boy:   { label: "Young Boy",     gender: "male",   voiceId: "en-IN-PrabhatNeural", pitch: 12,  rate: 6  },
    child:       { label: "Child / Kid",   gender: "female", voiceId: "en-IN-NeerjaNeural",  pitch: 22,  rate: 8  },
    sweet_fem:   { label: "Sweet Female",  gender: "female", voiceId: "en-IN-NeerjaNeural",  pitch: 6,   rate: 0  },
    adult_fem:   { label: "Adult Female",  gender: "female", voiceId: "en-IN-NeerjaNeural",  pitch: -3,  rate: -2 },
    narrator:    { label: "Narrator",      gender: "male",   voiceId: "en-IN-PrabhatNeural", pitch: -8,  rate: -4 },
    villain:     { label: "Dark Villain",  gender: "male",   voiceId: "en-IN-PrabhatNeural", pitch: -20, rate: -10 },
  };

  const uid = () => Math.random().toString(36).slice(2, 10);
  const $ = (id) => document.getElementById(id);

  function unlockIOSAudio() {
    try {
      const ctx = window.NexoraAudio.ensureLiveCtx();
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      const silent = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}
  }

  async function shareOrSaveFile(blob, filename, mime, title = "Nexora Studio") {
    try {
      const file = new File([blob], filename, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return true;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return true;
    }
    return false;
  }

  const DB_NAME = "NexoraAnimeStudioDB";
  let db = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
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

  const idbGet = (store, key) => new Promise((res) => {
    const r = db.transaction(store, "readonly").objectStore(store).get(key);
    r.onsuccess = () => res(r.result || null);
    r.onerror = () => res(null);
  });
  const idbPut = (store, val) => new Promise((res, rej) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).put(val);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  const idbGetAll = (store) => new Promise((res) => {
    const r = db.transaction(store, "readonly").objectStore(store).getAll();
    r.onsuccess = () => res(r.result || []);
    r.onerror = () => res([]);
  });
  const idbDelete = (store, key) => new Promise((res) => {
    const tx = db.transaction(store, "readwrite");
    tx.objectStore(store).delete(key);
    tx.oncomplete = () => res();
  });

  function createBlankProject(format = "16:9") {
    return {
      id: uid(),
      updatedAt: Date.now(),
      title: "",
      language: "hinglish",
      format,
      episode: "Episode 1",
      hookText: "",
      endCard: "Next Episode ke liye Subscribe karo!",
      style: "thriller",
      audio: { musicMood: "suspense", musicVol: 26, sfxVol: 90, ambienceVol: 80, reverb: 0, videoSpeed: 1.0, voiceSpeed: 0, voicePitch: 0 },
      visuals: {
        subStyle: "karaoke", captionSize: 100, captionY: format === "16:9" ? 84 : 78,
        keyMode: "white", chromaThreshold: 234, chromaFeather: 24,
        twoCharStage: true, letterbox: true, grain: true, beatCut: false,
      },
      brand: { primary: "#ff4d79", accent: "#ffe066", watermark: "@NexoraStories" },
      characters: [],
      scenes: [{ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: "thriller", lines: [] }],
    };
  }

  function makeTemplate(type, format = "16:9") {
    const p = createBlankProject(format);
    const c1 = uid(), c2 = uid(), s1 = uid();
    p.characters = [
      { id: c1, name: "Riya", preset: "sweet_fem", gender: "female", voiceId: "en-IN-NeerjaNeural", pitch: 6, rate: 0 },
      { id: c2, name: "Arjun", preset: "deep_male", gender: "male", voiceId: "en-IN-PrabhatNeural", pitch: -14, rate: -6 },
    ];
    if (type === "thriller") {
      p.title = "Gufa Ka Aathwa Insaan";
      p.hookText = "Hum 7 nahi... is gufa mein 8 log hain!";
      p.style = "thriller"; p.audio.musicMood = "suspense";
      p.scenes = [{
        id: s1, title: "Dark Haunted Cave", ambience: "wind", weather: "fog", style: "thriller",
        bgPrompt: "cinematic dark anime cave tunnel, glowing blue mist, moody shadows, Makoto Shinkai style, 16:9 widescreen, no characters, no text",
        lines: [
          { id: uid(), characterId: "", text: "Raat ke do baje, saat dost ek purani gufa ke andar phans gaye the.", mood: "surprised", emotion: "neutral", sfx: "thunder", transition: "fade", camera: "wide", voiceFilter: "normal" },
          { id: uid(), characterId: c2, text: "Riya ruko! Apni torch peeche maaro... koi humein dekh raha hai!", mood: "angry", emotion: "angry", sfx: "heartbeat", transition: "dissolve", camera: "closeup", voiceFilter: "normal" },
          { id: uid(), characterId: c1, text: "Arjun... maine abhi gina. Hum saat nahi, is gufa mein aath log hain!", mood: "surprised", emotion: "crying", sfx: "dramatic_hit", transition: "impact", camera: "dutch", voiceFilter: "normal" },
        ],
      }];
    } else if (type === "sad") {
      p.title = "Baarish Ki Aakhiri Train";
      p.hookText = "Us raat usne alvida bhi nahi kaha...";
      p.style = "sad"; p.audio.musicMood = "sad";
      p.scenes = [{
        id: s1, title: "Rainy Railway Station", ambience: "rain", weather: "rain", style: "sad", bgPrompt: "",
        lines: [
          { id: uid(), characterId: "", text: "Raat ke gyarah baje the, aur baarish rukne ka naam nahi le rahi thi.", mood: "sad", emotion: "tender", sfx: "thunder", transition: "fade", camera: "wide", voiceFilter: "normal" },
          { id: uid(), characterId: c1, text: "Arjun, ek baar peeche toh mud kar dekho!", mood: "sad", emotion: "crying", sfx: "heartbeat", transition: "dissolve", camera: "closeup", voiceFilter: "normal" },
          { id: uid(), characterId: c2, text: "Agar main ruk gaya Riya, toh kabhi ja nahi paunga.", mood: "sad", emotion: "whisper", sfx: "none", transition: "dissolve", camera: "extreme", voiceFilter: "normal" },
        ],
      }];
    } else if (type === "comedy") {
      p.title = "Chai Aur Exam Tension";
      p.hookText = "Exam se pehle galat subject padh liya!";
      p.style = "comedy"; p.audio.musicMood = "happy";
      p.scenes = [{
        id: s1, title: "College Canteen", ambience: "none", weather: "petals", style: "comedy", bgPrompt: "",
        lines: [
          { id: uid(), characterId: c2, text: "Bhai aaj Maths ka paper hai na? Maine poori raat formula ratta maara hai!", mood: "happy", emotion: "laughing", sfx: "chime", transition: "fade", camera: "medium", voiceFilter: "normal" },
          { id: uid(), characterId: c1, text: "Arjun... aaj Physics ka exam hai. Date sheet dekhi thi tune?", mood: "surprised", emotion: "surprised", sfx: "impact", transition: "impact", camera: "closeup", voiceFilter: "normal" },
        ],
      }];
    } else {
      p.title = "College Terrace Ki Shaam";
      p.hookText = "3 saal chhupaya, aaj kehna hi padega!";
      p.style = "romantic"; p.audio.musicMood = "romantic";
      p.scenes = [{
        id: s1, title: "Sunset Rooftop", ambience: "wind", weather: "petals", style: "romantic", bgPrompt: "",
        lines: [
          { id: uid(), characterId: "", text: "College ka aakhiri din tha, aur aasmaan gulabi ho chuka tha.", mood: "love", emotion: "tender", sfx: "chime", transition: "fade", camera: "wide", voiceFilter: "normal" },
          { id: uid(), characterId: c2, text: "Riya, main teen saal se tumse ek baat kehna chahta tha.", mood: "shy", emotion: "tender", sfx: "heartbeat", transition: "dissolve", camera: "closeup", voiceFilter: "normal" },
          { id: uid(), characterId: c1, text: "Mujhe laga tum kabhi bologe hi nahi, Arjun.", mood: "love", emotion: "whisper", sfx: "none", transition: "dissolve", camera: "closeup", voiceFilter: "normal" },
        ],
      }];
    }
    return p;
  }

  let project = createBlankProject("16:9");
  let historyUndo = [];
  let historyRedo = [];
  let serverVoices = { elevenlabs: [], edge_tts: [], gtts: [] };
  let assetsMap = new Map();
  let voiceBuffers = new Map();
  let voiceEnvelopes = new Map();
  let voiceWordsMap = new Map();
  let customMusicBuffer = null;
  let lastExportBlob = null;
  let lastExportUrl = null;
  let lastWavUrl = null;

  let isPlaying = false;
  let playStartCtxTime = 0;
  let playOffset = 0;
  let currentTimeSec = 0;
  let rafId = null;

  function toast(msg, type = "") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    $("toastContainer").appendChild(el);
    setTimeout(() => el.remove(), 3800);
  }

  function pushUndo() {
    historyUndo.push(JSON.stringify(project));
    if (historyUndo.length > 25) historyUndo.shift();
    historyRedo = [];
  }

  let saveTimer = null;
  function scheduleAutosave() {
    project.updatedAt = Date.now();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { if (db) idbPut("projects", project).catch(() => {}); }, 350);
  }

  function goToStep(stepName) {
    stopPreview();
    document.querySelectorAll(".step-tab").forEach((b) => b.classList.toggle("active", b.dataset.step === stepName));
    document.querySelectorAll(".step-panel").forEach((p) => p.classList.toggle("active", p.id === `step-${stepName}`));
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (stepName === "images") renderImageSlotsUI();
    if (stepName === "review") { renderTimelineStrip(); updateCanvasSizeAndFrame(); }
    if (stepName === "render") { populatePublishKit(); }
  }

  async function apiFetch(url, opts = {}, retries = 3) {
    for (let i = 0; i <= retries; i++) {
      try { return await fetch(url, opts); }
      catch (err) {
        if (i === retries) throw err;
        showServerBanner("Waking up Render server (30–60s on free tier)...", "warn");
        await new Promise((r) => setTimeout(r, 4000 * (i + 1)));
      }
    }
  }

  function showServerBanner(text, kind = "warn") {
    const b = $("serverBanner");
    b.textContent = text;
    b.className = `banner banner-${kind}`;
    b.classList.remove("hidden");
  }

  async function wakeServerAndLoadVoices() {
    showServerBanner("Connecting to Nexora server...", "warn");
    try {
      const h = await (await apiFetch("/api/health", {}, 4)).json();
      if (h.ok) {
        showServerBanner(h.elevenlabs_enabled ? "Server Online • ElevenLabs + iOS Guaranteed Audio" : "Server Online • Cutout Pro + iOS Guaranteed Audio", "ok");
        setTimeout(() => $("serverBanner").classList.add("hidden"), 3500);
      }
      const vData = await (await apiFetch("/api/voices", {}, 2)).json();
      if (vData.ok) { serverVoices = vData.voices; renderCharactersUI(); }
    } catch (_) {
      showServerBanner("Server waking up. Tap 'Voice Test' in a moment.", "warn");
    }
  }

  // ---------------- FULL SCRIPT SCREENPLAY EDITOR ----------------
  function exportProjectToScreenplay() {
    const out = [];
    if (project.title) out.push(`TITLE: ${project.title}`);
    if (project.hookText) out.push(`HOOK: ${project.hookText}`);
    if (project.endCard) out.push(`ENDCARD: ${project.endCard}`);
    out.push("");

    let lineCount = 0;
    project.scenes.forEach((sc, idx) => {
      const scTags = [];
      if (sc.weather && sc.weather !== "none") scTags.push(`weather: ${sc.weather}`);
      if (sc.ambience && sc.ambience !== "none") scTags.push(`ambience: ${sc.ambience}`);
      if (sc.style && sc.style !== project.style) scTags.push(`style: ${sc.style}`);
      const tagStr = scTags.length ? ` [${scTags.join(" | ")}]` : "";
      out.push(`=== SCENE: ${sc.title || `Scene ${idx + 1}`}${tagStr} ===`);

      sc.lines.forEach((ln) => {
        lineCount++;
        const char = project.characters.find((c) => c.id === ln.characterId);
        const spk = char ? char.name : "Narrator";
        const tags = [];
        if (ln.mood && ln.mood !== "happy") tags.push(ln.mood);
        if (ln.camera && ln.camera !== "medium") tags.push(ln.camera);
        if (ln.sfx && ln.sfx !== "none") tags.push(`sfx: ${ln.sfx}`);
        if (ln.emotion && ln.emotion !== "neutral") tags.push(`tone: ${ln.emotion}`);
        if (ln.voiceFilter && ln.voiceFilter !== "normal") tags.push(`fx: ${ln.voiceFilter}`);
        if (ln.transition && ln.transition !== "dissolve") tags.push(`cut: ${ln.transition}`);
        const lTag = tags.length ? ` [${tags.join(" | ")}]` : "";
        out.push(`${spk}${lTag}: ${ln.text}`);
      });
      out.push("");
    });

    const statsEl = $("lblScreenplayStats");
    if (statsEl) statsEl.textContent = `${project.scenes.length} scenes • ${lineCount} lines`;
    return out.join("\n").trim();
  }

  function renderScreenplayUI(force = false) {
    const box = $("inpScreenplay");
    if (!box) return;
    if (!force && document.activeElement === box) return;
    box.value = exportProjectToScreenplay();
  }

  function applyScreenplayToProject(rawText) {
    const rows = rawText.split("\n").map((l) => l.trim()).filter(Boolean);
    if (!rows.length) return toast("Screenplay box khali ache!", "err");

    pushUndo();

    const charByName = new Map();
    project.characters.forEach((c) => charByName.set(c.name.trim().toLowerCase(), c));

    const oldScenesByTitle = new Map();
    project.scenes.forEach((sc) => {
      const k = (sc.title || "").trim().toLowerCase();
      if (!oldScenesByTitle.has(k)) oldScenesByTitle.set(k, []);
      oldScenesByTitle.get(k).push(sc);
    });

    const oldLinesBySig = new Map();
    project.scenes.forEach((sc) => {
      sc.lines.forEach((ln) => {
        const sig = `${ln.characterId}|${ln.emotion}|${ln.text.trim()}`;
        if (!oldLinesBySig.has(sig)) oldLinesBySig.set(sig, []);
        oldLinesBySig.get(sig).push(ln.id);
      });
    });

    const ensureChar = (name) => {
      const clean = name.trim();
      const key = clean.toLowerCase();
      if (!clean || key === "narrator" || key === "voiceover") return "";
      if (charByName.has(key)) return charByName.get(key).id;
      const presetKey = project.characters.length % 2 === 0 ? "adult_male" : "sweet_fem";
      const pr = VOICE_PRESETS[presetKey];
      const newC = { id: uid(), name: clean, preset: presetKey, gender: pr.gender, voiceId: pr.voiceId, pitch: pr.pitch, rate: pr.rate };
      project.characters.push(newC);
      charByName.set(key, newC);
      return newC.id;
    };

    const newScenes = [];
    let currentScene = null;

    const openScene = (title, rawTags = "") => {
      const cleanTitle = title.trim() || `Scene ${newScenes.length + 1}`;
      const bucket = oldScenesByTitle.get(cleanTitle.toLowerCase());
      const reused = bucket && bucket.length ? bucket.shift() : null;

      let weather = reused ? reused.weather : "none";
      let ambience = reused ? reused.ambience : "none";
      let style = reused ? reused.style : project.style;

      if (rawTags) {
        rawTags.split(/[|,]/).map((t) => t.trim()).filter(Boolean).forEach((tok) => {
          const kv = tok.split(":").map((x) => x.trim().toLowerCase());
          if (kv.length === 2) {
            if (kv[0] === "weather" && WEATHER_LIST.includes(kv[1])) weather = kv[1];
            else if (kv[0] === "ambience" && AMBIENCE_LIST.includes(kv[1])) ambience = kv[1];
            else if (kv[0] === "style" && STYLES.includes(kv[1])) style = kv[1];
          } else {
            const v = kv[0];
            if (WEATHER_LIST.includes(v)) weather = v;
            else if (AMBIENCE_LIST.includes(v)) ambience = v;
            else if (STYLES.includes(v)) style = v;
          }
        });
      }

      const sc = {
        id: reused ? reused.id : uid(),
        title: cleanTitle,
        bgPrompt: reused ? (reused.bgPrompt || "") : "",
        ambience,
        weather,
        style,
        lines: [],
      };
      newScenes.push(sc);
      currentScene = sc;
      return sc;
    };

    rows.forEach((row) => {
      const tM = row.match(/^TITLE\s*:\s*(.+)$/i);
      if (tM) { project.title = tM[1].trim(); return; }
      const hM = row.match(/^HOOK\s*:\s*(.+)$/i);
      if (hM) { project.hookText = hM[1].trim(); return; }
      const eM = row.match(/^END\s*CARD\s*:\s*(.+)$/i);
      if (eM) { project.endCard = eM[1].trim(); return; }

      const scM = row.match(/^=*\s*(?:SCENE|PART)\s*\d*\s*[:\-]\s*([^[\]=]+?)(?:\s*\[([^\]]*)\])?\s*=*$/i);
      if (scM) {
        openScene(scM[1], scM[2] || "");
        return;
      }

      if (!currentScene) openScene("Scene 1");

      const lnM = row.match(/^([^:[(\n]{1,32}?)(?:\s*(?:\[([^\]]*)\]|\(([^)]*)\)))?\s*:\s*(.+)$/);
      let speakerName = "Narrator";
      let rawTags = "";
      let dialogue = row;

      if (lnM) {
        speakerName = lnM[1].trim();
        rawTags = (lnM[2] || lnM[3] || "").trim();
        dialogue = lnM[4].trim();
      }
      if (!dialogue) return;

      let mood = "happy";
      let emotion = "neutral";
      let camera = "medium";
      let sfx = "none";
      let voiceFilter = "normal";
      let transition = "dissolve";

      if (rawTags) {
        rawTags.split(/[|,]/).map((t) => t.trim()).filter(Boolean).forEach((tok) => {
          const kv = tok.split(":").map((x) => x.trim().toLowerCase());
          if (kv.length === 2) {
            const [k, v] = kv;
            if (k === "mood" && MOODS.includes(v)) mood = v;
            else if ((k === "tone" || k === "emotion" || k === "voice") && EMOTIONS.includes(v)) emotion = v;
            else if ((k === "cam" || k === "camera") && CAMERAS.includes(v)) camera = v;
            else if (k === "sfx" && SFX_LIST.includes(v)) sfx = v;
            else if ((k === "fx" || k === "filter") && VOICE_FILTERS.includes(v)) voiceFilter = v;
            else if ((k === "cut" || k === "transition") && TRANSITIONS.includes(v)) transition = v;
          } else {
            const v = kv[0];
            if (MOODS.includes(v)) {
              mood = v;
              if (EMOTIONS.includes(v)) emotion = v;
            } else if (EMOTIONS.includes(v)) emotion = v;
            else if (CAMERAS.includes(v)) camera = v;
            else if (SFX_LIST.includes(v)) sfx = v;
            else if (VOICE_FILTERS.includes(v)) voiceFilter = v;
            else if (TRANSITIONS.includes(v)) transition = v;
          }
        });
      }

      const charId = ensureChar(speakerName);
      const sig = `${charId}|${emotion}|${dialogue}`;
      const idBucket = oldLinesBySig.get(sig);
      const lineId = idBucket && idBucket.length ? idBucket.shift() : uid();

      currentScene.lines.push({
        id: lineId,
        characterId: charId,
        text: dialogue,
        mood,
        emotion,
        sfx,
        transition,
        camera,
        voiceFilter,
      });
    });

    if (!newScenes.length) {
      newScenes.push({ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: project.style, lines: [] });
    }
    project.scenes = newScenes;
    currentTimeSec = 0;
    scheduleAutosave();
    renderAll();
    renderScreenplayUI(true);
    toast("Screenplay applied! Images ar unchanged voices safe ache.", "ok");
  }

  // ---------------- FULL EPISODE / PART-BY-PART PARSER (JSON OR SCRIPT) ----------------
  function importDataObj(data, appendMode = false) {
    const target = appendMode ? project : createBlankProject(data.format || project.format);
    if (!appendMode) {
      voiceBuffers.clear(); voiceEnvelopes.clear(); voiceWordsMap.clear();
      currentTimeSec = 0;
      if (data.title) target.title = String(data.title);
      if (data.format === "16:9" || data.format === "9:16") target.format = data.format;
      if (data.language) target.language = String(data.language).toLowerCase();
      if (data.style) target.style = String(data.style).toLowerCase();
      if (data.hook || data.hookText) target.hookText = String(data.hook || data.hookText);
      if (data.music) target.audio.musicMood = String(data.music).toLowerCase();
      target.scenes = [];
      target.characters = [];
    }
    if (data.endCard) target.endCard = String(data.endCard);

    const charLookup = new Map();
    target.characters.forEach((c) => {
      charLookup.set(c.id.toLowerCase(), c.id);
      charLookup.set(c.name.toLowerCase(), c.id);
    });

    const ensureChar = (raw) => {
      if (!raw) return "";
      const key = String(raw.id || raw.name || raw).toLowerCase();
      if (!key || key === "narrator" || key === "voiceover") return "";
      if (charLookup.has(key)) return charLookup.get(key);
      const isObj = typeof raw === "object";
      const presetKey = (isObj && VOICE_PRESETS[raw.preset]) ? raw.preset : (target.characters.length % 2 === 0 ? "adult_male" : "sweet_fem");
      const pr = VOICE_PRESETS[presetKey];
      const newC = {
        id: (isObj && raw.id) ? String(raw.id) : uid(),
        name: (isObj && raw.name) ? String(raw.name) : String(raw),
        preset: presetKey,
        gender: (isObj && raw.gender) ? String(raw.gender).toLowerCase() : pr.gender,
        voiceId: (isObj && raw.voiceId) ? raw.voiceId : pr.voiceId,
        pitch: (isObj && raw.pitch !== undefined) ? Number(raw.pitch) : pr.pitch,
        rate: (isObj && raw.rate !== undefined) ? Number(raw.rate) : pr.rate,
      };
      target.characters.push(newC);
      charLookup.set(newC.id.toLowerCase(), newC.id);
      charLookup.set(newC.name.toLowerCase(), newC.id);
      return newC.id;
    };

    if (Array.isArray(data.characters)) data.characters.forEach((c) => ensureChar(c));

    const rawScenes = Array.isArray(data.scenes) ? data.scenes : (Array.isArray(data.shots) ? [{ title: `Part ${target.scenes.length + 1}`, shots: data.shots }] : []);
    rawScenes.forEach((sc) => {
      const linesRaw = Array.isArray(sc.shots) ? sc.shots : (Array.isArray(sc.lines) ? sc.lines : []);
      const parsedLines = linesRaw.map((sh) => ({
        id: uid(),
        characterId: ensureChar(sh.speaker || sh.characterId || ""),
        text: String(sh.text || sh.dialogue || "").trim(),
        mood: MOODS.includes(sh.mood) ? sh.mood : "happy",
        emotion: EMOTIONS.includes(sh.emotion) ? sh.emotion : "neutral",
        sfx: SFX_LIST.includes(sh.sfx) ? sh.sfx : "none",
        transition: TRANSITIONS.includes(sh.transition) ? sh.transition : "dissolve",
        camera: CAMERAS.includes(sh.camera) ? sh.camera : "medium",
        voiceFilter: VOICE_FILTERS.includes(sh.voiceFilter) ? sh.voiceFilter : "normal",
      })).filter((l) => l.text);

      target.scenes.push({
        id: sc.id ? `${sc.id}_${appendMode ? target.scenes.length : "0"}` : uid(),
        title: sc.title || `Scene ${target.scenes.length + 1}`,
        bgPrompt: sc.bgPrompt || "",
        ambience: AMBIENCE_LIST.includes(sc.ambience) ? sc.ambience : "none",
        weather: WEATHER_LIST.includes(sc.weather) ? sc.weather : "none",
        style: sc.style || target.style,
        lines: parsedLines,
      });
    });

    if (!target.scenes.length) target.scenes.push({ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: target.style, lines: [] });
    if (!appendMode && !target.title && target.scenes[0]?.lines[0]) {
      target.title = target.scenes[0].lines[0].text.split(/\s+/).slice(0, 6).join(" ");
    }
    project = target;
    scheduleAutosave();
    renderAll();
  }

  function parseAndApplyInput(rawText, appendMode = false) {
    const trimmed = rawText.trim();
    if (!trimmed) return toast("Script / JSON box khali ache!", "err");
    const cleaned = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

    if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
      try {
        const parsed = JSON.parse(cleaned);
        pushUndo();
        importDataObj(Array.isArray(parsed) ? { scenes: [{ title: `Part ${project.scenes.length + 1}`, shots: parsed }] } : parsed, appendMode);
        $("inpScriptPaste").value = "";
        toast(appendMode ? "Next JSON Part jure dewa hoyeche!" : "Full Episode JSON loaded! Niche Screenplay Editor-e review koro.", "ok");
        return;
      } catch (err) {
        return toast(`JSON Error: ${err.message}`, "err");
      }
    }

    const rows = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
    const obj = { scenes: [] };
    const ensureSc = (t) => { const s = { title: t, shots: [] }; obj.scenes.push(s); return s; };

    rows.forEach((row) => {
      const tM = row.match(/^title\s*:\s*(.+)$/i); if (tM) { obj.title = tM[1].trim(); return; }
      const hM = row.match(/^hook\s*:\s*(.+)$/i); if (hM) { obj.hook = hM[1].trim(); return; }
      const eM = row.match(/^end\s*card\s*:\s*(.+)$/i); if (eM) { obj.endCard = eM[1].trim(); return; }
      const sM = row.match(/^(?:scene|part)\s*\d*\s*[:\-]\s*(.+)$/i);
      if (sM) { ensureSc(sM[1].trim()); return; }

      const curSc = obj.scenes.length ? obj.scenes[obj.scenes.length - 1] : ensureSc(appendMode ? `Part ${project.scenes.length + 1}` : "Scene 1");
      const m = row.match(/^([^(:]{1,30})(?:\(([^)]+)\))?\s*:\s*(.+)$/);
      if (m) {
        const emo = (m[2] || "neutral").trim().toLowerCase();
        curSc.shots.push({
          speaker: m[1].trim(),
          mood: MOODS.includes(emo) ? emo : "happy",
          emotion: EMOTIONS.includes(emo) ? emo : "neutral",
          text: m[3].trim(),
        });
      } else {
        curSc.shots.push({ speaker: "narrator", text: row });
      }
    });
    obj.scenes = obj.scenes.filter((s) => s.shots.length > 0);
    pushUndo();
    importDataObj(obj, appendMode);
    $("inpScriptPaste").value = "";
    toast(appendMode ? "Next Part automatically jure dewa hoyeche!" : "Full Episode Script loaded!", "ok");
  }

  function buildTimeline() {
    const shots = [];
    const sceneSpans = [];
    const vSpeed = Number(project.audio.videoSpeed || 1.0);
    let cursor = 0, sideToggle = 0;

    project.scenes.forEach((sc) => {
      const scStart = cursor;
      sc.lines.forEach((ln) => {
        const char = project.characters.find((c) => c.id === ln.characterId);
        const vBuf = voiceBuffers.get(ln.id);
        const wc = Math.max(1, (ln.text || "").trim().split(/\s+/).length);
        const dur = (vBuf ? Math.max(1.1, vBuf.duration + 0.28) : Math.max(2.0, wc * 0.42 + 0.32)) / vSpeed;
        const camSide = char ? (sideToggle++ % 2 === 0 ? "left" : "right") : "center";
        const rawW = voiceWordsMap.get(ln.id);
        const scaledW = rawW ? rawW.map((w) => ({ word: w.word, start: w.start / vSpeed, end: w.end / vSpeed })) : null;

        shots.push({
          id: ln.id, sceneId: sc.id, sceneTitle: sc.title, sceneStyle: sc.style || project.style,
          weather: sc.weather || "none", characterId: ln.characterId,
          speakerName: char ? char.name : "Narrator", text: ln.text,
          mood: ln.mood || "happy", emotion: ln.emotion || "neutral",
          sfx: ln.sfx || "none", transition: ln.transition || "dissolve",
          camera: ln.camera || "medium", voiceFilter: ln.voiceFilter || "normal",
          cameraSide: camSide, start: cursor, duration: dur, end: cursor + dur,
          words: scaledW, isEndCard: false,
        });
        cursor += dur;
      });
      sceneSpans.push({ sceneId: sc.id, ambience: sc.ambience || "none", start: scStart, end: cursor });
    });

    if (project.endCard && project.endCard.trim() && shots.length) {
      shots.push({ id: "end_card", sceneId: "end", sceneTitle: "End Card", text: project.endCard.trim(), start: cursor, duration: 2.8 / vSpeed, end: cursor + 2.8 / vSpeed, isEndCard: true });
      cursor += 2.8 / vSpeed;
    }
    return { shots, sceneSpans, totalDuration: Math.max(1, cursor) };
  }

  async function synthesizeLine(shot, force = false) {
    if (shot.isEndCard || !shot.text.trim()) return null;
    const char = project.characters.find((c) => c.id === shot.characterId);
    const voiceId = char ? char.voiceId : "";
    const gender = char ? char.gender : "narrator";
    const pitch = (char ? Number(char.pitch || 0) : -6) + Number(project.audio.voicePitch || 0);
    const rate = (char ? Number(char.rate || 0) : -3) + Number(project.audio.voiceSpeed || 0);
    const cacheKey = `v3|${project.language}|${voiceId}|${gender}|${shot.emotion}|${pitch}|${rate}|${shot.text.trim()}`;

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
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: shot.text, language: project.language, gender, emotion: shot.emotion, voice_id: voiceId, pitch_offset: pitch, rate_offset: rate }),
    }, 2);
    const data = await res.json();
    if (!data.ok) throw new Error((data.fallback_errors || []).map((e) => `${e.engine}: ${e.error}`).join(" | ") || data.error);

    await idbPut("audioCache", { key: cacheKey, audio_base64: data.audio_base64, words: data.words, engine: data.engine });
    const buf = await window.NexoraAudio.decodeBase64Audio(data.audio_base64);
    voiceBuffers.set(shot.id, buf);
    voiceEnvelopes.set(shot.id, window.NexoraAudio.computeAmplitudeEnvelope(buf, 30));
    voiceWordsMap.set(shot.id, data.words || []);
    return data.engine;
  }

  async function preloadAllVoices(onStep, force = false) {
    const tl = buildTimeline();
    const speakShots = tl.shots.filter((s) => !s.isEndCard && s.text.trim());
    if (!speakShots.length) throw new Error("Kono line nei! Step 2-e script paste koro.");
    let done = 0, lastEngine = "";
    $("voiceStatusPill").textContent = `Voices: 0/${speakShots.length}`;
    for (let i = 0; i < speakShots.length; i += 3) {
      const batch = speakShots.slice(i, i + 3);
      const results = await Promise.all(batch.map((sh) => synthesizeLine(sh, force)));
      lastEngine = results[results.length - 1] || lastEngine;
      done += batch.length;
      $("voiceStatusPill").textContent = `Voices: ${done}/${speakShots.length} (${lastEngine})`;
      if (onStep) onStep(done, speakShots.length, lastEngine);
    }
    renderTimelineStrip();
    updateCanvasSizeAndFrame();
    return lastEngine;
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
        await idbPut("images", { key, dataUrl: reader.result });
        const img = new Image();
        img.onload = () => { assetsMap.set(key, img); window.NexoraRender.clearChromaCache(); resolve(); };
        img.src = reader.result;
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  function sliceAndSave2x2Grid(charId, file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const srcImg = new Image();
        srcImg.onload = async () => {
          const hw = Math.floor(srcImg.naturalWidth / 2);
          const hh = Math.floor(srcImg.naturalHeight / 2);
          const quadrants = [
            { mood: "happy", sx: 0, sy: 0 },
            { mood: "angry", sx: hw, sy: 0 },
            { mood: "sad", sx: 0, sy: hh },
            { mood: "surprised", sx: hw, sy: hh },
          ];
          const c = document.createElement("canvas");
          c.width = hw;
          c.height = hh;
          const ctx = c.getContext("2d");

          for (const q of quadrants) {
            ctx.clearRect(0, 0, hw, hh);
            ctx.drawImage(srcImg, q.sx, q.sy, hw, hh, 0, 0, hw, hh);
            const dataUrl = c.toDataURL("image/png");
            const key = `char_${charId}_${q.mood}`;
            await idbPut("images", { key, dataUrl });
            await new Promise((res) => {
              const partImg = new Image();
              partImg.onload = () => { assetsMap.set(key, partImg); res(); };
              partImg.onerror = () => res();
              partImg.src = dataUrl;
            });
          }
          window.NexoraRender.clearChromaCache();
          resolve();
        };
        srcImg.onerror = () => reject(new Error("Could not load 2x2 grid image."));
        srcImg.src = reader.result;
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }

  async function clearCharacterImages(charId) {
    const allSlots = [...MOODS, "eyes_closed", "mouth_open"];
    for (const sl of allSlots) {
      const key = `char_${charId}_${sl}`;
      await idbDelete("images", key);
      assetsMap.delete(key);
    }
    window.NexoraRender.clearChromaCache();
  }

  function syncAllInputs() {
    $("projectSubtitle").textContent = `${project.title || "Long Episode"} • ${project.format}`;
    $("pickLong").classList.toggle("active", project.format === "16:9");
    $("pickShort").classList.toggle("active", project.format === "9:16");
    $("selLanguage").value = project.language || "hinglish";
    $("selStyle").value = project.style || "thriller";
    $("inpTitle").value = project.title || "";
    $("inpHookText").value = project.hookText || "";
    $("inpEndCard").value = project.endCard || "";
    $("rngVideoSpeed").value = project.audio.videoSpeed ?? 1.0;
    $("lblVideoSpeed").textContent = `${Number(project.audio.videoSpeed ?? 1.0).toFixed(2)}x`;
    $("rngVoiceSpeed").value = project.audio.voiceSpeed ?? 0;
    $("lblVoiceSpeed").textContent = `${project.audio.voiceSpeed ?? 0}%`;
    $("rngVoicePitch").value = project.audio.voicePitch ?? 0;
    $("lblVoicePitch").textContent = `${project.audio.voicePitch ?? 0} Hz`;
    $("selMusicMood").value = project.audio.musicMood || "suspense";
    $("rngMusicVol").value = project.audio.musicVol ?? 26;
    $("lblMusicVol").textContent = `${project.audio.musicVol ?? 26}%`;
    $("rngSfxVol").value = project.audio.sfxVol ?? 90;
    $("lblSfxVol").textContent = `${project.audio.sfxVol ?? 90}%`;
    $("rngAmbVol").value = project.audio.ambienceVol ?? 80;
    $("lblAmbVol").textContent = `${project.audio.ambienceVol ?? 80}%`;
    $("rngReverb").value = project.audio.reverb ?? 0;
    $("lblReverb").textContent = `${project.audio.reverb ?? 0}%`;
    $("selSubStyle").value = project.visuals.subStyle || "karaoke";
    $("rngCapSize").value = project.visuals.captionSize ?? 100;
    $("lblCapSize").textContent = `${project.visuals.captionSize ?? 100}%`;
    $("rngCapY").value = project.visuals.captionY ?? 84;
    $("lblCapY").textContent = `${project.visuals.captionY ?? 84}%`;
    $("selKeyMode").value = project.visuals.keyMode || "white";
    $("rngChroma").value = project.visuals.chromaThreshold ?? 234;
    $("lblChroma").textContent = project.visuals.chromaThreshold ?? 234;
    $("rngFeather").value = project.visuals.chromaFeather ?? 24;
    $("lblFeather").textContent = project.visuals.chromaFeather ?? 24;
    $("inpBrandPrimary").value = project.brand.primary || "#ff4d79";
    $("inpBrandAccent").value = project.brand.accent || "#ffe066";
    $("inpWatermark").value = project.brand.watermark || "";
    $("chkTwoChar").checked = project.visuals.twoCharStage !== false;
    $("chkLetterbox").checked = !!project.visuals.letterbox;
    $("chkGrain").checked = !!project.visuals.grain;
    $("chkBeatCut").checked = !!project.visuals.beatCut;
    $("selExportPreset").value = project.format === "16:9" ? "1280x720" : "720x1280";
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
      g.list.forEach((v) => { html += `<option value="${v.id}" ${v.id === selectedId ? "selected" : ""}>${v.name}</option>`; });
      html += `</optgroup>`;
    });
    return html;
  }

  function renderCharactersUI() {
    const wrap = $("charactersList");
    wrap.innerHTML = project.characters.length ? "" : `<p class="hint">Script paste korle characters automatic ekhane chole ashbe.</p>`;
    project.characters.forEach((ch) => {
      const div = document.createElement("div");
      div.className = "subcard";
      const presetBtns = Object.entries(VOICE_PRESETS).map(([k, p]) =>
        `<button class="btn btn-sm ${ch.preset === k ? "btn-accent" : "btn-ghost"} preset-btn" data-pk="${k}">${p.label}</button>`
      ).join("");

      div.innerHTML = `
        <div class="grid-3">
          <label class="field"><span>Name</span><input type="text" data-k="name" value="${ch.name}" /></label>
          <label class="field"><span>Voice Model</span><select data-k="voiceId">${buildVoiceOptionsHTML(ch.voiceId)}</select></label>
          <label class="field"><span>Pitch (${ch.pitch || 0} Hz) / Speed (${ch.rate || 0}%)</span>
            <div class="row-gap">
              <input type="range" min="-24" max="28" data-k="pitch" value="${ch.pitch || 0}" title="Pitch Hz" />
              <input type="range" min="-25" max="25" data-k="rate" value="${ch.rate || 0}" title="Speed %" />
            </div>
          </label>
        </div>
        <div class="row-gap wrap mt-xs">${presetBtns}</div>
        <div class="row-gap wrap mt-xs" style="justify-content:flex-end;">
          <button class="btn btn-sm btn-outline btn-prev-v">▶ Test ${ch.name} Voice</button>
          <button class="btn btn-sm btn-danger btn-del-char">Delete</button>
        </div>
      `;

      div.querySelectorAll(".preset-btn").forEach((b) => {
        b.addEventListener("click", () => {
          pushUndo();
          const pr = VOICE_PRESETS[b.dataset.pk];
          ch.preset = b.dataset.pk;
          ch.gender = pr.gender;
          ch.voiceId = pr.voiceId;
          ch.pitch = pr.pitch;
          ch.rate = pr.rate;
          voiceBuffers.clear();
          scheduleAutosave();
          renderCharactersUI();
          toast(`${ch.name} → ${pr.label} set!`, "ok");
        });
      });

      div.querySelectorAll("[data-k]").forEach((inp) => {
        inp.addEventListener("change", () => {
          pushUndo();
          ch[inp.dataset.k] = inp.type === "range" ? Number(inp.value) : inp.value;
          voiceBuffers.clear();
          scheduleAutosave();
          renderCharactersUI();
          renderScenesUI();
          renderScreenplayUI();
        });
      });

      div.querySelector(".btn-prev-v").addEventListener("click", async () => {
        unlockIOSAudio();
        toast(`Testing ${ch.name}...`);
        try {
          const fake = { id: "t_" + ch.id, characterId: ch.id, text: `Namaste, main ${ch.name} bol raha hoon.`, emotion: "neutral", isEndCard: false };
          const eng = await synthesizeLine(fake, true);
          const buf = voiceBuffers.get(fake.id);
          if (buf) {
            const ctx = window.NexoraAudio.ensureLiveCtx();
            const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
            toast(`Played via ${eng} (${ch.pitch}Hz)`, "ok");
          }
        } catch (err) { toast(err.message, "err"); }
      });

      div.querySelector(".btn-del-char").addEventListener("click", () => {
        pushUndo(); project.characters = project.characters.filter((c) => c.id !== ch.id); scheduleAutosave(); renderAll();
      });
      wrap.appendChild(div);
    });
  }

  function renderScenesUI() {
    const wrap = $("scenesList");
    wrap.innerHTML = "";
    let totalLines = 0;
    project.scenes.forEach((sc, sIdx) => {
      totalLines += sc.lines.length;
      const box = document.createElement("div");
      box.className = "scene-box";
      box.innerHTML = `
        <div class="card-head">
          <div class="row-gap wrap" style="flex:1">
            <input type="text" class="sc-title" value="${sc.title}" style="max-width:200px; background:#1b2133; color:#fff; border:1px solid #29324b; padding:7px 10px; border-radius:8px;" />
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
      box.querySelector(".sc-title").addEventListener("input", (e) => { sc.title = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
      box.querySelector(".sc-amb").addEventListener("change", (e) => { sc.ambience = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
      box.querySelector(".sc-weather").addEventListener("change", (e) => { sc.weather = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
      box.querySelector(".btn-add-line").addEventListener("click", () => {
        pushUndo();
        sc.lines.push({ id: uid(), characterId: project.characters[0]?.id || "", text: "", mood: "happy", emotion: "neutral", sfx: "none", transition: "dissolve", camera: "medium", voiceFilter: "normal" });
        scheduleAutosave(); renderScenesUI(); renderScreenplayUI();
      });
      box.querySelector(".btn-del-sc").addEventListener("click", () => {
        pushUndo();
        if (project.scenes.length <= 1) sc.lines = []; else project.scenes.splice(sIdx, 1);
        scheduleAutosave(); renderAll();
      });

      const lc = box.querySelector(".lines-container");
      sc.lines.forEach((ln, lIdx) => {
        const card = document.createElement("div");
        card.className = "line-card";
        card.innerHTML = `
          <div class="line-head">
            <div class="row-gap wrap">
              <select class="ln-char" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px 8px; border-radius:7px;">
                <option value="">Narrator</option>
                ${project.characters.map((c) => `<option value="${c.id}" ${ln.characterId === c.id ? "selected" : ""}>${c.name}</option>`).join("")}
              </select>
              <select class="ln-mood" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${MOODS.map((m) => `<option value="${m}" ${ln.mood === m ? "selected" : ""}>Mood: ${m}</option>`).join("")}
              </select>
              <select class="ln-emo" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${EMOTIONS.map((e) => `<option value="${e}" ${ln.emotion === e ? "selected" : ""}>Tone: ${e}</option>`).join("")}
              </select>
              <select class="ln-cam" style="background:#131724; color:#ffe066; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${CAMERAS.map((c) => `<option value="${c}" ${(ln.camera || "medium") === c ? "selected" : ""}>Cam: ${c}</option>`).join("")}
              </select>
              <select class="ln-vfilt" style="background:#131724; color:#7ef7c5; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${VOICE_FILTERS.map((f) => `<option value="${f}" ${(ln.voiceFilter || "normal") === f ? "selected" : ""}>FX: ${f}</option>`).join("")}
              </select>
              <select class="ln-sfx" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${SFX_LIST.map((x) => `<option value="${x}" ${ln.sfx === x ? "selected" : ""}>SFX: ${x}</option>`).join("")}
              </select>
              <select class="ln-tr" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${TRANSITIONS.map((tr) => `<option value="${tr}" ${ln.transition === tr ? "selected" : ""}>Cut: ${tr}</option>`).join("")}
              </select>
            </div>
            <div class="row-gap">
              <button class="icon-btn btn-up">↑</button>
              <button class="icon-btn btn-dn">↓</button>
              <button class="icon-btn btn-del-ln">✕</button>
            </div>
          </div>
          <textarea class="ln-text" rows="2" style="width:100%; background:#131724; color:#fff; border:1px solid #29324b; border-radius:8px; padding:8px; font-size:14px;">${ln.text}</textarea>
        `;
        card.querySelector(".ln-char").addEventListener("change", (e) => { ln.characterId = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-mood").addEventListener("change", (e) => { ln.mood = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-emo").addEventListener("change", (e) => { ln.emotion = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-cam").addEventListener("change", (e) => { ln.camera = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-vfilt").addEventListener("change", (e) => { ln.voiceFilter = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-sfx").addEventListener("change", (e) => { ln.sfx = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-tr").addEventListener("change", (e) => { ln.transition = e.target.value; scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".ln-text").addEventListener("input", (e) => { ln.text = e.target.value; voiceBuffers.delete(ln.id); scheduleAutosave(); renderScreenplayUI(); });
        card.querySelector(".btn-up").addEventListener("click", () => { if (lIdx > 0) { pushUndo(); [sc.lines[lIdx - 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx - 1]]; scheduleAutosave(); renderScenesUI(); renderScreenplayUI(); } });
        card.querySelector(".btn-dn").addEventListener("click", () => { if (lIdx < sc.lines.length - 1) { pushUndo(); [sc.lines[lIdx + 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx + 1]]; scheduleAutosave(); renderScenesUI(); renderScreenplayUI(); } });
        card.querySelector(".btn-del-ln").addEventListener("click", () => { pushUndo(); sc.lines.splice(lIdx, 1); scheduleAutosave(); renderScenesUI(); renderScreenplayUI(); });
        lc.appendChild(card);
      });
      wrap.appendChild(box);
    });
    const estMin = (buildTimeline().totalDuration / 60).toFixed(1);
    $("lblLineSummary").textContent = `${totalLines} lines (~${estMin} min)`;
  }

  function renderImageSlotsUI() {
    const cWrap = $("charImageSlots");
    if (!project.characters.length) {
      cWrap.innerHTML = `<p class="hint">Step 2-e script paste korle character cutout slots ekhane dekhabe.</p>`;
    } else {
      cWrap.innerHTML = `
        <p class="hint">
          <b>Smart 1-Image Mode:</b> Protita character-er jonno shudhu <b>1-ta image</b> upload koro (Auto Mood VFX baki expression handle korbe).
          Side character-er image na dile direct clean <b>Full-Scene background</b> cholbe. Main hero-der jonno 1-click <b>2×2 Grid Auto-Slice</b> use korte paro!
        </p>
        <div class="slot-grid mt-xs"></div>
      `;
      const grid = cWrap.querySelector(".slot-grid");

      project.characters.forEach((ch) => {
        const happyImg = assetsMap.get(`char_${ch.id}_happy`);
        const angryImg = assetsMap.get(`char_${ch.id}_angry`);
        const sadImg = assetsMap.get(`char_${ch.id}_sad`);
        const surpImg = assetsMap.get(`char_${ch.id}_surprised`);
        const previewImg = happyImg || angryImg || sadImg || surpImg;
        const moodCount = [happyImg, angryImg, sadImg, surpImg].filter(Boolean).length;

        const statusLabel = moodCount >= 4
          ? "4-Mood Grid Active"
          : (moodCount >= 1 ? "1-Image + Auto VFX" : "Full-Scene Mode (Optional)");

        const card = document.createElement("div");
        card.className = "slot-card";
        card.innerHTML = `
          <div class="slot-title">${ch.name}</div>
          <div class="hint" style="font-size:10.5px;">${statusLabel}</div>
          <div class="slot-thumb">${previewImg ? `<img src="${previewImg.src}" />` : "No Image (Full-Scene)"}</div>
          <div class="row-gap">
            <label class="btn btn-sm btn-accent" style="flex:1; text-align:center;">
              1 Image
              <input type="file" class="inp-one" accept="image/*" hidden />
            </label>
            <button class="btn btn-sm btn-outline btn-p-one" title="Copy Single Image Prompt">Prompt</button>
          </div>
          <div class="row-gap">
            <label class="btn btn-sm btn-ghost" style="flex:1; text-align:center; border:1px solid #29324b;">
              2×2 Grid
              <input type="file" class="inp-grid" accept="image/*" hidden />
            </label>
            <button class="btn btn-sm btn-ghost btn-p-grid" style="border:1px solid #29324b;" title="Copy 2x2 Grid Prompt">Grid P.</button>
          </div>
          ${previewImg ? `<button class="btn btn-sm btn-danger btn-clear-char">Remove</button>` : ""}
        `;

        card.querySelector(".inp-one").addEventListener("change", async (e) => {
          if (!e.target.files[0]) return;
          await clearCharacterImages(ch.id);
          await saveUploadedImage(`char_${ch.id}_happy`, e.target.files[0]);
          toast(`Saved 1-image portrait for ${ch.name} (Auto Mood VFX ready)!`, "ok");
          renderImageSlotsUI();
        });

        card.querySelector(".btn-p-one").addEventListener("click", () => {
          navigator.clipboard.writeText(`high-detail modern anime character portrait of ${ch.name}, ${ch.gender}, natural calm expressive face, Makoto Shinkai cel-shaded style, waist-up framing, isolated on solid pure white background (#FFFFFF), clean sharp outlines, no text, no shadows on background`);
          toast(`${ch.name} 1-Image Prompt copied!`, "ok");
        });

        card.querySelector(".inp-grid").addEventListener("change", async (e) => {
          if (!e.target.files[0]) return;
          toast(`Slicing 2×2 grid for ${ch.name}...`);
          try {
            await sliceAndSave2x2Grid(ch.id, e.target.files[0]);
            toast(`${ch.name}: 4 moods (happy, angry, sad, surprised) auto-sliced!`, "ok");
            renderImageSlotsUI();
          } catch (err) {
            toast(err.message, "err");
          }
        });

        card.querySelector(".btn-p-grid").addEventListener("click", () => {
          navigator.clipboard.writeText(`exact 2x2 grid character expression sheet of the exact same anime character ${ch.name}, ${ch.gender}, consistent face and outfit, Makoto Shinkai cel-shaded style, waist-up framing, plain solid pure white background (#FFFFFF), no borders, no grid lines, no text. Top-left: happy smiling. Top-right: angry shouting. Bottom-left: sad crying. Bottom-right: surprised shocked.`);
          toast(`${ch.name} 2×2 Grid Prompt copied!`, "ok");
        });

        const clr = card.querySelector(".btn-clear-char");
        if (clr) {
          clr.addEventListener("click", async () => {
            await clearCharacterImages(ch.id);
            toast(`Removed ${ch.name}'s images (Full-Scene Mode active).`);
            renderImageSlotsUI();
          });
        }

        grid.appendChild(card);
      });
    }

    const bWrap = $("sceneBgSlots");
    bWrap.innerHTML = `<div class="slot-grid"></div>`;
    const bGrid = bWrap.querySelector(".slot-grid");
    project.scenes.forEach((sc) => {
      const key = `bg_${sc.id}`;
      const existing = assetsMap.get(key);
      const bgPrompt = sc.bgPrompt || `cinematic anime background art of ${sc.title}, ${sc.style || project.style} atmosphere, Makoto Shinkai detailed lighting, 16:9 widescreen, no text`;
      const card = document.createElement("div");
      card.className = "slot-card";
      card.innerHTML = `
        <div class="slot-title">${sc.title}</div>
        <div class="slot-thumb">${existing ? `<img src="${existing.src}" />` : "Procedural BG"}</div>
        <div class="row-gap">
          <label class="btn btn-sm btn-accent" style="flex:1; text-align:center;">Upload BG<input type="file" accept="image/*" hidden /></label>
          <button class="btn btn-sm btn-outline btn-copy-p">Prompt</button>
        </div>
        ${existing ? `<button class="btn btn-sm btn-ghost btn-clear-img">Remove</button>` : ""}
      `;
      card.querySelector("input[type=file]").addEventListener("change", async (e) => {
        if (!e.target.files[0]) return;
        await saveUploadedImage(key, e.target.files[0]);
        toast(`Saved BG for ${sc.title}`, "ok");
        renderImageSlotsUI();
      });
      card.querySelector(".btn-copy-p").addEventListener("click", () => {
        navigator.clipboard.writeText(bgPrompt);
        toast("Background Prompt copied!", "ok");
      });
      const clr = card.querySelector(".btn-clear-img");
      if (clr) clr.addEventListener("click", async () => { await idbDelete("images", key); assetsMap.delete(key); renderImageSlotsUI(); });
      bGrid.appendChild(card);
    });
  }

  function renderTimelineStrip() {
    const tl = buildTimeline();
    $("lblShotCount").textContent = `${tl.shots.length} shots • ${formatMMSS(tl.totalDuration)}`;
    $("rngTimeline").max = tl.totalDuration.toFixed(2);
    const strip = $("timelineStrip");
    strip.innerHTML = "";
    tl.shots.forEach((sh) => {
      const el = document.createElement("div");
      el.className = "tl-shot" + (currentTimeSec >= sh.start && currentTimeSec < sh.end ? " active" : "");
      el.innerHTML = `<div class="tl-shot-top"><span>${sh.speakerName || "End Card"}</span><span>${sh.duration.toFixed(1)}s</span></div><div class="tl-shot-txt">${sh.text || "(empty)"}</div>`;
      el.addEventListener("click", () => { stopPreview(); currentTimeSec = sh.start + 0.05; updateCanvasSizeAndFrame(); });
      strip.appendChild(el);
    });
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  }

  function updateCanvasSizeAndFrame() {
    const canvas = $("previewCanvas");
    const wantW = project.format === "16:9" ? 1280 : 720;
    const wantH = project.format === "16:9" ? 720 : 1280;
    if (canvas.width !== wantW || canvas.height !== wantH) { canvas.width = wantW; canvas.height = wantH; }
    const tl = buildTimeline();
    window.NexoraRender.renderFrame(canvas.getContext("2d"), canvas.width, canvas.height, currentTimeSec, tl, project, assetsMap, voiceEnvelopes);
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
    unlockIOSAudio();
    const tl = buildTimeline();
    const missing = tl.shots.some((s) => !s.isEndCard && s.text.trim() && !voiceBuffers.has(s.id));
    if (missing) {
      $("previewOverlayStatus").textContent = "Generating voices...";
      $("previewOverlayStatus").classList.remove("hidden");
      try { await preloadAllVoices((d, tot) => { $("previewOverlayStatus").textContent = `Voices ${d}/${tot}...`; }); }
      catch (err) { toast(err.message, "err"); }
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
      if (currentTimeSec >= freshTl.totalDuration) { stopPreview(); currentTimeSec = 0; updateCanvasSizeAndFrame(); return; }
      updateCanvasSizeAndFrame();
      rafId = requestAnimationFrame(loop);
    }
    rafId = requestAnimationFrame(loop);
  }

  function populatePublishKit(afterRender = false) {
    $("selThumbRatio").value = project.format;
    $("selThumbChar").innerHTML = project.characters.map((c) => `<option value="${c.id}">${c.name}</option>`).join("") || `<option value="">Default</option>`;
    $("inpThumbTitle").value = (project.hookText || project.title || "ANIME STORY").trim().split(/\s+/).slice(0, 5).join(" ").toUpperCase();
    $("inpThumbSub").value = `${(project.episode || "EPISODE 1").toUpperCase()} • ANIME STORY`;
    const cleanTitle = project.title || "Emotional Anime Story";
    $("outMetaTitle").value = `${cleanTitle} | ${project.hookText || "Full Hinglish Anime Story"} ${project.format === "9:16" ? "#shorts" : "| Full Episode"}`;
    $("outMetaDesc").value = `${project.hookText || cleanTitle}\n\nWatch till the end! ${project.endCard || ""}\n\nCreated with Nexora Cinema Pro.`;
    $("outMetaTags").value = `#anime #hinglishstory #animestory #${project.style}story ${project.format === "9:16" ? "#shorts #reels" : "#hindianime #youtubeanime #fullepisode"}`;
    if (afterRender) {
      $("publishStatusBadge").textContent = "✅ 100% Render Complete — Ready to Upload!";
      $("publishStatusBadge").style.background = "rgba(46, 229, 157, 0.22)";
      $("publishStatusBadge").style.color = "#7ef7c5";
    }
    drawThumbPreview();
  }

  function drawThumbPreview() {
    const canvas = $("thumbCanvas");
    const ratio = $("selThumbRatio").value;
    canvas.width = ratio === "9:16" ? 1080 : 1280;
    canvas.height = ratio === "9:16" ? 1920 : 720;
    window.NexoraRender.renderThumbnail(canvas, {
      layout: $("selThumbLayout").value, title: $("inpThumbTitle").value,
      sub: $("inpThumbSub").value, charId: $("selThumbChar").value, mood: $("selThumbMood").value,
    }, project, assetsMap);
  }

  function renderAll() {
    syncAllInputs();
    renderScreenplayUI();
    renderCharactersUI();
    renderScenesUI();
    renderImageSlotsUI();
    renderTimelineStrip();
    updateCanvasSizeAndFrame();
  }

  function bindEvents() {
    document.querySelectorAll(".step-tab, .btn-next").forEach((b) => b.addEventListener("click", () => goToStep(b.dataset.step || b.dataset.goto)));

    [$("pickLong"), $("pickShort")].forEach((btn) => {
      btn.addEventListener("click", () => {
        project.format = btn.dataset.fmt;
        project.visuals.captionY = project.format === "16:9" ? 84 : 78;
        scheduleAutosave(); syncAllInputs(); updateCanvasSizeAndFrame();
        toast(`Format set to ${project.format}`, "ok");
      });
    });

    $("btnStartFresh").addEventListener("click", () => {
      project = createBlankProject(project.format);
      voiceBuffers.clear(); voiceEnvelopes.clear(); voiceWordsMap.clear();
      scheduleAutosave(); renderAll(); renderScreenplayUI(true); goToStep("script");
      toast("Fresh blank 16:9 project ready!", "ok");
    });

    $("btnLoadFullScript").addEventListener("click", () => parseAndApplyInput($("inpScriptPaste").value, false));
    $("btnJoinPart").addEventListener("click", () => parseAndApplyInput($("inpScriptPaste").value, true));
    $("btnClearScenes").addEventListener("click", () => {
      pushUndo();
      project.scenes = [{ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: project.style, lines: [] }];
      voiceBuffers.clear(); scheduleAutosave(); renderAll(); renderScreenplayUI(true); toast("All lines cleared.");
    });

    $("btnApplyScreenplay").addEventListener("click", () => applyScreenplayToProject($("inpScreenplay").value));
    $("btnRefreshScreenplay").addEventListener("click", () => {
      renderScreenplayUI(true);
      toast("Screenplay refreshed from current video.", "ok");
    });
    $("btnCopyScreenplay").addEventListener("click", () => {
      navigator.clipboard.writeText($("inpScreenplay").value);
      toast("Full Screenplay copied!", "ok");
    });

    $("btnCopyLongPrompt").addEventListener("click", () => {
      const prompt = `Output ONLY valid JSON (no extra text) for "Nexora Cinema Pro" — a full 5 to 8 minute cinematic Hinglish (Hindi written in Roman English) anime episode.
Write a gripping, emotional, fast-paced story with 5 to 7 distinct scenes and 55 to 75 punchy dialogue/narration lines (each line 5–7 seconds spoken so total runtime is ~5–8 minutes).

Allowed values:
- format: "${project.format}"
- style: "thriller" | "romantic" | "sad" | "comedy" | "flashback"
- music: "suspense" | "cinematic" | "romantic" | "sad" | "happy"
- preset (voice variety): "deep_male" | "adult_male" | "young_boy" | "child" | "sweet_fem" | "adult_fem" | "narrator" | "villain"
- mood: "happy" | "shy" | "sad" | "angry" | "surprised" | "love"
- emotion: "neutral" | "tender" | "whisper" | "crying" | "angry" | "laughing" | "surprised"
- camera: "wide" | "medium" | "closeup" | "extreme" | "dutch"
- voiceFilter: "normal" | "phone" | "thought" | "cave" (use "normal" for 95% of lines so audio stays studio-clean)
- sfx: "none" | "impact" | "dramatic_hit" | "whoosh" | "heartbeat" | "thunder" | "riser" | "sword_slash" | "door" | "footsteps" | "phone" | "chime" | "notification"
- weather: "none" | "rain" | "petals" | "snow" | "fireflies" | "fog"
- ambience: "none" | "rain" | "waves" | "wind" | "crickets"

JSON Schema:
{
  "title": "Catchy Episode Title",
  "format": "${project.format}",
  "language": "${project.language}",
  "style": "thriller",
  "music": "suspense",
  "hook": "6-9 word high-curiosity hook for first 3 seconds",
  "endCard": "Dramatic cliffhanger CTA for next episode",
  "characters": [
    { "id": "arjun", "name": "Arjun", "preset": "deep_male" },
    { "id": "riya", "name": "Riya", "preset": "sweet_fem" },
    { "id": "chotu", "name": "Aarav", "preset": "child" }
  ],
  "scenes": [
    {
      "id": "sc1",
      "title": "Scene Location Name",
      "bgPrompt": "Detailed Makoto Shinkai anime background prompt, 16:9 widescreen, no text",
      "ambience": "wind",
      "weather": "fog",
      "style": "thriller",
      "shots": [
        {
          "speaker": "narrator",
          "text": "Punchy Hinglish line here...",
          "mood": "surprised",
          "emotion": "neutral",
          "camera": "wide",
          "voiceFilter": "normal",
          "sfx": "thunder",
          "transition": "fade"
        }
      ]
    }
  ]
}

MY 5-10 MINUTE STORY IDEA: [Write your story idea here]`;
      navigator.clipboard.writeText(prompt);
      toast("5–10 Min Master AI Prompt copied! Paste in any AI, then paste full JSON here.", "ok");
    });

    document.querySelectorAll(".tpl-btn").forEach((b) => {
      b.addEventListener("click", () => {
        pushUndo(); project = makeTemplate(b.dataset.tpl, project.format);
        voiceBuffers.clear(); scheduleAutosave(); renderAll(); renderScreenplayUI(true);
        toast(`Loaded ${b.dataset.tpl} template!`, "ok");
      });
    });

    $("btnAddChar").addEventListener("click", () => {
      pushUndo();
      project.characters.push({ id: uid(), name: `Char ${project.characters.length + 1}`, preset: "adult_male", gender: "male", voiceId: "en-IN-PrabhatNeural", pitch: -2, rate: 0 });
      scheduleAutosave(); renderAll();
    });
    $("btnAddScene").addEventListener("click", () => {
      pushUndo();
      project.scenes.push({ id: uid(), title: `Scene ${project.scenes.length + 1}`, bgPrompt: "", ambience: "none", weather: "none", style: project.style, lines: [] });
      scheduleAutosave(); renderAll();
    });

    $("btnHookDoctor").addEventListener("click", () => {
      const tl = buildTimeline();
      const hw = (project.hookText || "").trim().split(/\s+/).filter(Boolean).length;
      const items = [
        hw >= 3 && hw <= 10 ? `<div class="doctor-item doctor-ok">• Hook (${hw} words) sharp for first 3 seconds.</div>` : `<div class="doctor-item doctor-warn">• Trim hook to 4–10 words (currently ${hw}).</div>`,
        `<div class="doctor-item doctor-ok">• Estimated runtime: ${formatMMSS(tl.totalDuration)} across ${tl.shots.length} shots.</div>`,
        project.endCard ? `<div class="doctor-item doctor-ok">• End Card / Cliffhanger ready.</div>` : `<div class="doctor-item doctor-err">• Add an End Card for next episode retention.</div>`,
      ];
      $("hookDoctorBox").innerHTML = `<strong>🩺 Hook Doctor</strong>` + items.join("");
      $("hookDoctorBox").classList.remove("hidden");
    });

    $("btnVoiceTest").addEventListener("click", async () => {
      unlockIOSAudio();
      const box = $("voiceTestBox");
      box.innerHTML = "Testing server voice engines...";
      box.classList.remove("hidden");
      try {
        const data = await (await apiFetch("/api/tts/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ language: project.language }) }, 2)).json();
        box.innerHTML = `<strong>🔊 Active Voice Engine: ${data.active_engine || "None"}</strong>` +
          (data.report || []).map((r) => `<div class="doctor-item ${r.ok ? "doctor-ok" : "doctor-warn"}">• <b>${r.engine}</b>: ${r.ok ? `OK (${r.ms}ms)` : r.error}</div>`).join("");
        if (data.sample_audio_base64) {
          const buf = await window.NexoraAudio.decodeBase64Audio(data.sample_audio_base64);
          const ctx = window.NexoraAudio.ensureLiveCtx();
          const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
        }
      } catch (err) { box.innerHTML = `<div class="doctor-err">Voice test failed: ${err.message}</div>`; }
    });

    const bind = (id, fn) => $(id).addEventListener("input", () => { fn($(id)); scheduleAutosave(); });
    bind("selLanguage", (el) => { project.language = el.value; voiceBuffers.clear(); });
    bind("selStyle", (el) => { project.style = el.value; updateCanvasSizeAndFrame(); renderScreenplayUI(); });
    bind("inpTitle", (el) => { project.title = el.value; $("projectSubtitle").textContent = `${project.title || "Long Episode"} • ${project.format}`; renderScreenplayUI(); });
    bind("inpHookText", (el) => { project.hookText = el.value; renderScreenplayUI(); });
    bind("inpEndCard", (el) => { project.endCard = el.value; renderScreenplayUI(); });
    bind("rngVideoSpeed", (el) => { project.audio.videoSpeed = Number(el.value); $("lblVideoSpeed").textContent = `${Number(el.value).toFixed(2)}x`; renderTimelineStrip(); updateCanvasSizeAndFrame(); });
    bind("rngVoiceSpeed", (el) => { project.audio.voiceSpeed = Number(el.value); $("lblVoiceSpeed").textContent = `${el.value}%`; voiceBuffers.clear(); });
    bind("rngVoicePitch", (el) => { project.audio.voicePitch = Number(el.value); $("lblVoicePitch").textContent = `${el.value} Hz`; voiceBuffers.clear(); });
    bind("selMusicMood", (el) => { project.audio.musicMood = el.value; });
    bind("rngMusicVol", (el) => { project.audio.musicVol = Number(el.value); $("lblMusicVol").textContent = `${el.value}%`; });
    bind("rngSfxVol", (el) => { project.audio.sfxVol = Number(el.value); $("lblSfxVol").textContent = `${el.value}%`; });
    bind("rngAmbVol", (el) => { project.audio.ambienceVol = Number(el.value); $("lblAmbVol").textContent = `${el.value}%`; });
    bind("rngReverb", (el) => { project.audio.reverb = Number(el.value); $("lblReverb").textContent = `${el.value}%`; });
    bind("selSubStyle", (el) => { project.visuals.subStyle = el.value; updateCanvasSizeAndFrame(); });
    bind("rngCapSize", (el) => { project.visuals.captionSize = Number(el.value); $("lblCapSize").textContent = `${el.value}%`; updateCanvasSizeAndFrame(); });
    bind("rngCapY", (el) => { project.visuals.captionY = Number(el.value); $("lblCapY").textContent = `${el.value}%`; updateCanvasSizeAndFrame(); });
    bind("selKeyMode", (el) => { project.visuals.keyMode = el.value; window.NexoraRender.clearChromaCache(); updateCanvasSizeAndFrame(); });
    bind("rngChroma", (el) => { project.visuals.chromaThreshold = Number(el.value); $("lblChroma").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bind("rngFeather", (el) => { project.visuals.chromaFeather = Number(el.value); $("lblFeather").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bind("inpBrandPrimary", (el) => { project.brand.primary = el.value; updateCanvasSizeAndFrame(); });
    bind("inpBrandAccent", (el) => { project.brand.accent = el.value; updateCanvasSizeAndFrame(); });
    bind("inpWatermark", (el) => { project.brand.watermark = el.value; updateCanvasSizeAndFrame(); });
    $("chkTwoChar").addEventListener("change", (e) => { project.visuals.twoCharStage = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkLetterbox").addEventListener("change", (e) => { project.visuals.letterbox = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkGrain").addEventListener("change", (e) => { project.visuals.grain = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkBeatCut").addEventListener("change", (e) => { project.visuals.beatCut = e.target.checked; scheduleAutosave(); });

    $("inpCustomMusic").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      unlockIOSAudio();
      try { customMusicBuffer = await window.NexoraAudio.ensureLiveCtx().decodeAudioData(await f.arrayBuffer()); toast("Custom music loaded!", "ok"); }
      catch (_) { toast("Invalid audio file.", "err"); }
    });
    $("btnClearMusic").addEventListener("click", () => { customMusicBuffer = null; $("inpCustomMusic").value = ""; toast("Using procedural music."); });

    $("btnPlayPause").addEventListener("click", () => isPlaying ? stopPreview() : startPreview());
    $("btnStop").addEventListener("click", () => { stopPreview(); currentTimeSec = 0; updateCanvasSizeAndFrame(); });
    $("rngTimeline").addEventListener("input", (e) => { stopPreview(); currentTimeSec = Number(e.target.value); updateCanvasSizeAndFrame(); });
    $("btnPreloadVoices").addEventListener("click", () => {
      unlockIOSAudio();
      preloadAllVoices(null, true).then((eng) => toast(`All voices ready (${eng})!`, "ok")).catch((err) => toast(err.message, "err"));
    });

    $("exportEngineBadge").textContent = window.NexoraExport.isIOS()
      ? "iPhone Guaranteed Audio Mux Ready"
      : (window.NexoraExport.supportsWebCodecs() ? "WebCodecs Fast MP4 Ready" : "Server Audio Mux Ready");

    $("btnExportVideo").addEventListener("click", async () => {
      unlockIOSAudio();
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
        setProg("Synthesizing voices...", 2, "Please wait");
        await preloadAllVoices((d, tot) => setProg(`Voice ${d}/${tot}...`, Math.round((d / tot) * 12), "Fetching TTS"));
        const tl = buildTimeline();
        const opts = { width: w, height: h, fps: 30, mode, timeline: tl, project, assets: assetsMap, voiceBuffers, voiceEnvelopes, customMusicBuffer, onProgress: setProg };
        const result = await window.NexoraExport.exportAuto(opts);

        if (lastExportUrl) URL.revokeObjectURL(lastExportUrl);
        if (lastWavUrl) URL.revokeObjectURL(lastWavUrl);
        lastExportBlob = result.blob;
        lastExportUrl = URL.createObjectURL(result.blob);
        lastWavUrl = result.wavBlob ? URL.createObjectURL(result.wavBlob) : null;

        const baseName = (project.title || "nexora-episode").replace(/[^a-z0-9]+/gi, "-").toLowerCase();
        const fname = `${baseName}.${result.ext}`;
        const mb = (result.blob.size / 1048576).toFixed(2);
        const mime = result.mime || "video/mp4";

        $("exportResultBox").innerHTML = `
          <video src="${lastExportUrl}" controls playsinline style="width:100%; max-height:320px; border-radius:10px; background:#000; margin-bottom:10px; border:1px solid #29324b;"></video>
          <div class="row-gap wrap">
            <button id="btnShareToPhotos" class="btn btn-accent btn-lg">📲 Save to iPhone Photos (Share)</button>
            <a class="btn btn-outline" href="${lastExportUrl}" download="${fname}">⬇ Download ${fname} (${mb} MB)</a>
            ${lastWavUrl ? `<a class="btn btn-sm btn-ghost" href="${lastWavUrl}" download="${baseName}.wav">🔊 Audio Only (.wav)</a>` : ""}
          </div>
          <p class="hint mt-xs">iPhone: <b>Save to iPhone Photos</b> tap kore Share menu theke <b>Save Video</b> select korlei sound soho gallery-te save hobe.</p>
        `;

        $("btnShareToPhotos").addEventListener("click", async () => {
          const shared = await shareOrSaveFile(result.blob, fname, mime, project.title || "Nexora Video");
          if (!shared) toast("Direct share support korche na — pashe-r Download button tap koro.", "err");
        });

        if (result.ext === "webm") $("btnServerConvert").classList.remove("hidden");
        populatePublishKit(true);
        toast("100% Render Complete with Guaranteed AAC Sound!", "ok");
      } catch (err) {
        toast(`Render failed: ${err.message}`, "err");
        $("exportPhaseText").textContent = `Error: ${err.message}`;
      } finally {
        $("btnExportVideo").disabled = false;
        $("btnCancelExport").classList.add("hidden");
      }
    });

    $("btnCancelExport").addEventListener("click", () => window.NexoraExport.cancel());
    $("btnServerConvert").addEventListener("click", async () => {
      if (!lastExportBlob) return;
      const fd = new FormData(); fd.append("file", lastExportBlob, "video.webm");
      try {
        const res = await apiFetch("/api/convert", { method: "POST", body: fd }, 1);
        if (!res.ok) throw new Error("Server convert failed");
        const mp4Blob = await res.blob();
        const shared = await shareOrSaveFile(mp4Blob, "nexora-episode.mp4", "video/mp4", project.title || "Nexora Video");
        if (!shared) {
          const a = document.createElement("a"); a.href = URL.createObjectURL(mp4Blob); a.download = "nexora-episode.mp4"; a.click();
        }
      } catch (err) { toast(err.message, "err"); }
    });

    ["selThumbLayout", "selThumbRatio", "inpThumbTitle", "inpThumbSub", "selThumbChar", "selThumbMood"].forEach((id) => $(id).addEventListener("input", drawThumbPreview));
    $("btnDownloadThumb").addEventListener("click", () => {
      const fname = `${(project.title || "thumbnail").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
      $("thumbCanvas").toBlob(async (blob) => {
        if (!blob) return;
        const shared = await shareOrSaveFile(blob, fname, "image/png", "Nexora Thumbnail");
        if (!shared) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = fname;
          a.click();
        }
      }, "image/png");
    });
    document.querySelectorAll(".copy-btn").forEach((b) => b.addEventListener("click", () => { navigator.clipboard.writeText($(b.dataset.copy).value); toast("Copied!", "ok"); }));

    $("btnProjects").addEventListener("click", async () => {
      const all = await idbGetAll("projects");
      $("projectsList").innerHTML = all.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).map((p) => `
        <div class="subcard row-gap" style="justify-content:space-between;">
          <div><strong>${p.title || "Untitled"}</strong><div class="hint">${p.format} • ${p.scenes?.length || 0} scenes</div></div>
          <div class="row-gap">
            <button class="btn btn-sm btn-accent" data-open="${p.id}">Open</button>
            <button class="btn btn-sm btn-danger" data-del="${p.id}">✕</button>
          </div>
        </div>
      `).join("") || `<p class="hint">No saved projects.</p>`;
      $("projectsList").querySelectorAll("[data-open]").forEach((b) => b.addEventListener("click", async () => {
        const loaded = await idbGet("projects", b.dataset.open);
        if (loaded) { project = loaded; voiceBuffers.clear(); renderAll(); renderScreenplayUI(true); $("projectsModal").classList.add("hidden"); }
      }));
      $("projectsList").querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        await idbDelete("projects", b.dataset.del); b.closest(".subcard").remove();
      }));
      $("projectsModal").classList.remove("hidden");
    });

    $("btnNewProject").addEventListener("click", () => {
      project = createBlankProject("16:9"); voiceBuffers.clear(); scheduleAutosave(); renderAll(); renderScreenplayUI(true);
      $("projectsModal").classList.add("hidden"); goToStep("format");
    });
    $("btnExportJson").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
      a.download = `${(project.title || "nexora-project").replace(/[^a-z0-9]+/gi, "-")}.json`; a.click();
    });
    $("inpImportJson").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { importDataObj(JSON.parse(await f.text()), false); $("projectsModal").classList.add("hidden"); toast("JSON Imported!", "ok"); }
      catch (_) { toast("Invalid JSON file.", "err"); }
    });
    document.querySelectorAll(".modal-close").forEach((b) => b.addEventListener("click", () => $(b.dataset.close).classList.add("hidden")));
    $("btnUndo").addEventListener("click", () => { if (!historyUndo.length) return; historyRedo.push(JSON.stringify(project)); project = JSON.parse(historyUndo.pop()); scheduleAutosave(); renderAll(); renderScreenplayUI(true); });
    $("btnRedo").addEventListener("click", () => { if (!historyRedo.length) return; historyUndo.push(JSON.stringify(project)); project = JSON.parse(historyRedo.pop()); scheduleAutosave(); renderAll(); renderScreenplayUI(true); });
  }

  async function init() {
    await openDB();
    await loadAllImagesFromDB();
    const saved = await idbGetAll("projects");
    if (saved.length) {
      saved.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      project = saved[0];
      project.audio = { musicMood: "suspense", musicVol: 26, sfxVol: 90, ambienceVol: 80, reverb: 0, videoSpeed: 1.0, voiceSpeed: 0, voicePitch: 0, ...(project.audio || {}) };
      project.visuals = { subStyle: "karaoke", captionSize: 100, captionY: 84, keyMode: "white", chromaThreshold: 234, chromaFeather: 24, twoCharStage: true, letterbox: true, grain: true, beatCut: false, ...(project.visuals || {}) };
    } else {
      project = makeTemplate("thriller", "16:9");
      await idbPut("projects", project);
    }
    bindEvents();
    renderAll();
    renderScreenplayUI(true);
    wakeServerAndLoadVoices();
  }

  init();
})();
