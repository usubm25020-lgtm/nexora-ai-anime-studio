(() => {
  const MOODS = ["happy", "shy", "sad", "angry", "surprised", "love"];
  const EMOTIONS = ["neutral", "tender", "whisper", "crying", "angry", "laughing", "surprised"];
  const ACTIONS = ["idle", "talk", "walk", "run", "point", "cry", "angry", "shy", "shock", "fight", "sit", "phone", "hug"];
  const HAIR_STYLES = ["spiky", "long", "bob", "ponytail", "messy", "slick"];
  const OUTFITS = ["jacket", "hoodie", "school", "suit", "kurta", "saree", "casual"];
  const ACCESSORIES = ["none", "glasses", "scarf", "headband", "aura"];
  const SFX_LIST = ["none", "heartbeat", "impact", "whoosh", "door", "footsteps", "phone", "chime", "thunder", "riser"];
  const AMBIENCE_LIST = ["none", "rain", "waves", "wind", "crickets"];
  const WEATHER_LIST = ["none", "rain", "petals", "snow", "fireflies"];
  const TRANSITIONS = ["dissolve", "fade", "whip", "match", "impact"];
  const CAMERAS = ["medium", "wide", "closeup", "extreme", "dutch"];
  const CAM_MOTIONS = ["orbit_25d", "dolly_in", "zoom_in", "zoom_out", "pan_left", "pan_right", "shake", "static"];
  const VOICE_FILTERS = ["normal", "cave", "phone", "thought"];

  const uid = () => Math.random().toString(36).slice(2, 10);
  const $ = (id) => document.getElementById(id);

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

  function createBlankProject(format = "9:16") {
    return {
      id: uid(),
      updatedAt: Date.now(),
      title: "",
      language: "hinglish",
      format,
      episode: "Part 1",
      hookText: "",
      endCard: "Part 2 ke liye Follow karo!",
      style: "thriller",
      audio: { musicMood: "suspense", musicVol: 32, sfxVol: 85, ambienceVol: 100, reverb: 15, videoSpeed: 1.0, voiceSpeed: 0, voicePitch: 0 },
      visuals: { subStyle: "karaoke", captionSize: 100, captionY: format === "16:9" ? 84 : 78, chromaThreshold: 235, chromaFeather: 22, letterbox: true, grain: true, beatCut: false },
      brand: { primary: "#ff4d79", accent: "#ffe066", watermark: "@NexoraStories" },
      characters: [],
      scenes: [{ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: "thriller", lines: [] }],
    };
  }

  function makeTemplate(type, format = "9:16") {
    if (type === "thriller") {
      return importStoryJSON({
        title: "Gufa Ka Aathwa Insaan",
        format,
        language: "hinglish",
        style: "thriller",
        music: "suspense",
        hook: "Hum 7 nahi... is gufa mein 8 log hain!",
        endCard: "Woh aathwa kaun tha? Part 2 Tomorrow!",
        characters: [
          { id: "arjun", name: "Arjun", gender: "male", hairStyle: "spiky", outfit: "jacket", hairColor: "#141824", outfitColor: "#e63946", eyeColor: "#00d4ff", accessory: "scarf" },
          { id: "riya", name: "Riya", gender: "female", hairStyle: "long", outfit: "hoodie", hairColor: "#24172b", outfitColor: "#7c5cff", eyeColor: "#ff4d79", accessory: "none" },
        ],
        scenes: [
          {
            id: "cave_1",
            title: "Dark Haunted Cave",
            bgPrompt: "cinematic dark anime cave interior, glowing cyan crystal mist, rocky tunnel, eerie shadows, Makoto Shinkai style, no characters, no text",
            ambience: "wind",
            weather: "fireflies",
            style: "thriller",
            shots: [
              {
                speaker: "narrator",
                text: "Raat ke do baje, saat dost ek band gufa ke andar phans gaye the.",
                emotion: "whisper",
                voiceFilter: "cave",
                sfx: "thunder",
                camera: "wide",
                cameraMotion: "dolly_in",
                transition: "fade",
                actors: [
                  { id: "arjun", x: 0.35, z: 0.96, facing: "right", mood: "surprised", action: "walk", toX: 0.42 },
                  { id: "riya", x: 0.68, z: 0.92, facing: "left", mood: "sad", action: "idle" },
                ],
                props: [{ type: "lamp", x: 0.52, y: 0.88, z: 0.94, scale: 1.0, glow: true }],
              },
              {
                speaker: "arjun",
                text: "Riya ruko! Apni torch peeche maaro... koi humein dekh raha hai!",
                emotion: "angry",
                voiceFilter: "cave",
                sfx: "heartbeat",
                camera: "closeup",
                cameraMotion: "orbit_25d",
                transition: "dissolve",
                actors: [
                  { id: "arjun", x: 0.44, z: 1.08, facing: "right", mood: "angry", action: "point" },
                  { id: "riya", x: 0.74, z: 0.92, facing: "left", mood: "surprised", action: "shock" },
                ],
                props: [{ type: "ghost", x: 0.85, y: 0.72, z: 0.78, scale: 0.9, glow: true }],
              },
              {
                speaker: "riya",
                text: "Arjun... maine abhi gina. Hum saat nahi, is gufa mein aath log hain!",
                emotion: "crying",
                voiceFilter: "cave",
                sfx: "impact",
                camera: "dutch",
                cameraMotion: "shake",
                transition: "impact",
                actors: [
                  { id: "arjun", x: 0.30, z: 0.90, facing: "right", mood: "surprised", action: "shock" },
                  { id: "riya", x: 0.58, z: 1.12, facing: "left", mood: "surprised", action: "cry" },
                ],
                props: [{ type: "ghost", x: 0.16, y: 0.78, z: 0.84, scale: 1.1, glow: true }],
              },
            ],
          },
        ],
      }, false, true);
    }

    return importStoryJSON({
      title: type === "sad" ? "Baarish Ki Aakhiri Train" : type === "comedy" ? "Chai Aur Exam Tension" : "College Terrace Ki Shaam",
      format,
      language: "hinglish",
      style: type === "sad" ? "sad" : type === "comedy" ? "comedy" : "romantic",
      music: type === "sad" ? "sad" : type === "comedy" ? "happy" : "romantic",
      hook: type === "sad" ? "Us raat usne alvida bhi nahi kaha..." : type === "comedy" ? "Exam se pehle galat subject padh liya!" : "3 saal chhupaya, aaj kehna hi padega!",
      endCard: "Part 2 ke liye Follow karo!",
      characters: [
        { id: "meera", name: "Meera", gender: "female", hairStyle: "long", outfit: "school", hairColor: "#1b1e34", outfitColor: "#ff4d79", eyeColor: "#4f8cff" },
        { id: "aarav", name: "Aarav", gender: "male", hairStyle: "messy", outfit: "jacket", hairColor: "#2c221e", outfitColor: "#3867d6", eyeColor: "#20bf6b" },
      ],
      scenes: [{
        id: "sc_1",
        title: type === "sad" ? "Rainy Railway Station" : type === "comedy" ? "College Canteen" : "Sunset College Rooftop",
        ambience: type === "sad" ? "rain" : "wind",
        weather: type === "sad" ? "rain" : "petals",
        style: type === "sad" ? "sad" : type === "comedy" ? "comedy" : "romantic",
        shots: [
          {
            speaker: "aarav",
            text: type === "sad" ? "Agar main ruk gaya Meera, toh kabhi ja nahi paunga." : type === "comedy" ? "Bhai aaj Maths ka paper hai na? Maine poori raat formula ratta maara!" : "Meera, main teen saal se tumse ek baat kehna chahta tha.",
            emotion: type === "sad" ? "whisper" : type === "comedy" ? "laughing" : "tender",
            sfx: "heartbeat",
            camera: "medium",
            cameraMotion: "dolly_in",
            actors: [
              { id: "aarav", x: 0.36, z: 1.04, facing: "right", mood: type === "sad" ? "sad" : "shy", action: "talk" },
              { id: "meera", x: 0.66, z: 0.96, facing: "left", mood: type === "sad" ? "sad" : "love", action: "idle" },
            ],
            props: type === "sad" ? [{ type: "umbrella", x: 0.66, y: 0.85, z: 1.02, scale: 1.1, color: "#4f8cff" }] : [],
          },
          {
            speaker: "meera",
            text: type === "sad" ? "Aarav, ek baar peeche toh mud kar dekho!" : type === "comedy" ? "Aarav... aaj Physics ka exam hai! Date sheet dekhi thi?" : "Mujhe laga tum kabhi bologe hi nahi, Aarav.",
            emotion: type === "sad" ? "crying" : type === "comedy" ? "surprised" : "whisper",
            sfx: type === "comedy" ? "impact" : "chime",
            camera: "closeup",
            cameraMotion: "orbit_25d",
            actors: [
              { id: "aarav", x: 0.32, z: 0.92, facing: "right", mood: type === "comedy" ? "surprised" : "love", action: type === "comedy" ? "shock" : "idle" },
              { id: "meera", x: 0.60, z: 1.08, facing: "left", mood: type === "sad" ? "sad" : type === "comedy" ? "angry" : "love", action: type === "sad" ? "cry" : "talk" },
            ],
            props: [],
          },
        ],
      }],
    }, false, true);
  }

  let project = createBlankProject("9:16");
  let historyUndo = [];
  let historyRedo = [];
  let serverVoices = { elevenlabs: [], edge_tts: [], gtts: [] };
  let assetsMap = new Map();
  let voiceBuffers = new Map();
  let voiceEnvelopes = new Map();
  let voiceWordsMap = new Map();
  let customMusicBuffer = null;
  let lastExportBlob = null;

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
    saveTimer = setTimeout(() => { if (db) idbPut("projects", project).catch(() => {}); }, 300);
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
        showServerBanner(h.elevenlabs_enabled ? "Server Online • ElevenLabs + Free Neural TTS" : "Server Online • 2.5D Rig + Free TTS Ready", "ok");
        setTimeout(() => $("serverBanner").classList.add("hidden"), 3500);
      }
      const vData = await (await apiFetch("/api/voices", {}, 2)).json();
      if (vData.ok) { serverVoices = vData.voices; renderCharactersUI(); }
    } catch (_) {
      showServerBanner("Server waking up. Tap 'Voice Test' in a few seconds.", "warn");
    }
  }

  // ---------------- MASTER JSON IMPORTER & PART-BY-PART MERGER ----------------
  function importStoryJSON(data, appendMode = false, returnOnly = false) {
    const target = returnOnly ? createBlankProject(data.format || project.format) : (appendMode ? project : createBlankProject(data.format || project.format));
    if (!appendMode && !returnOnly) {
      voiceBuffers.clear();
      voiceEnvelopes.clear();
      voiceWordsMap.clear();
      currentTimeSec = 0;
    }

    if (!appendMode) {
      if (data.title) target.title = String(data.title);
      if (data.format === "9:16" || data.format === "16:9") target.format = data.format;
      if (data.language) target.language = String(data.language).toLowerCase();
      if (data.style) target.style = String(data.style).toLowerCase();
      if (data.hook || data.hookText) target.hookText = String(data.hook || data.hookText);
      if (data.episode) target.episode = String(data.episode);
      if (data.music) target.audio.musicMood = String(data.music).toLowerCase();
      target.scenes = [];
      target.characters = [];
    }
    if (data.endCard) target.endCard = String(data.endCard);

    const palette = ["#ff4d79", "#3867d6", "#20bf6b", "#f7b731", "#8854d0", "#00b4d8"];

    // Merge characters without duplicating
    const charIdLookup = new Map();
    target.characters.forEach((c) => {
      charIdLookup.set(c.id.toLowerCase(), c.id);
      charIdLookup.set(c.name.toLowerCase(), c.id);
    });

    const ensureChar = (raw) => {
      if (!raw) return "";
      const key = String(raw.id || raw.name || raw).toLowerCase();
      if (key === "narrator" || key === "voiceover" || key === "") return "";
      if (charIdLookup.has(key)) return charIdLookup.get(key);
      const idx = target.characters.length;
      const isObj = typeof raw === "object";
      const gender = (isObj && raw.gender) ? String(raw.gender).toLowerCase() : (idx % 2 === 0 ? "female" : "male");
      const newC = {
        id: (isObj && raw.id) ? String(raw.id) : uid(),
        name: (isObj && raw.name) ? String(raw.name) : String(raw),
        gender,
        voiceId: (isObj && raw.voiceId) ? raw.voiceId : "",
        pitch: isObj && raw.pitch !== undefined ? Number(raw.pitch) : 0,
        rate: isObj && raw.rate !== undefined ? Number(raw.rate) : 0,
        hairStyle: (isObj && raw.hairStyle) || (gender === "female" ? "long" : "spiky"),
        outfit: (isObj && raw.outfit) || (gender === "female" ? "hoodie" : "jacket"),
        accessory: (isObj && raw.accessory) || "none",
        hairColor: (isObj && raw.hairColor) || "#1c1f33",
        outfitColor: (isObj && raw.outfitColor) || palette[idx % palette.length],
        accentColor: (isObj && raw.accentColor) || "#ffe066",
        pantsColor: (isObj && raw.pantsColor) || "#1e2438",
        eyeColor: (isObj && raw.eyeColor) || "#4f8cff",
        skinColor: (isObj && raw.skinColor) || "#fde0cf",
      };
      target.characters.push(newC);
      charIdLookup.set(newC.id.toLowerCase(), newC.id);
      charIdLookup.set(newC.name.toLowerCase(), newC.id);
      return newC.id;
    };

    if (Array.isArray(data.characters)) {
      data.characters.forEach((c) => ensureChar(c));
    }

    // Parse scenes & shots (unlimited)
    const rawScenes = Array.isArray(data.scenes) ? data.scenes : (Array.isArray(data.shots) ? [{ title: `Part ${target.scenes.length + 1}`, shots: data.shots }] : []);
    rawScenes.forEach((sc, idx) => {
      const linesRaw = Array.isArray(sc.shots) ? sc.shots : (Array.isArray(sc.lines) ? sc.lines : []);
      const parsedLines = linesRaw.map((sh) => {
        const spkId = ensureChar(sh.speaker || sh.characterId || "");
        const actors = Array.isArray(sh.actors)
          ? sh.actors.map((ac) => ({
              id: ensureChar(ac.id || ac.name || ""),
              x: ac.x !== undefined ? Number(ac.x) : 0.5,
              toX: ac.toX !== undefined ? Number(ac.toX) : undefined,
              z: ac.z !== undefined ? Number(ac.z) : 1.0,
              facing: ac.facing || "right",
              mood: MOODS.includes(ac.mood) ? ac.mood : (sh.mood || "happy"),
              action: ACTIONS.includes(ac.action) ? ac.action : "idle",
            })).filter((a) => a.id)
          : undefined;

        return {
          id: uid(),
          characterId: spkId,
          text: String(sh.text || sh.dialogue || "").trim(),
          mood: MOODS.includes(sh.mood) ? sh.mood : "happy",
          emotion: EMOTIONS.includes(sh.emotion) ? sh.emotion : "neutral",
          action: ACTIONS.includes(sh.action) ? sh.action : "talk",
          sfx: SFX_LIST.includes(sh.sfx) ? sh.sfx : "none",
          transition: TRANSITIONS.includes(sh.transition) ? sh.transition : "dissolve",
          camera: CAMERAS.includes(sh.camera) ? sh.camera : "medium",
          cameraMotion: CAM_MOTIONS.includes(sh.cameraMotion) ? sh.cameraMotion : "orbit_25d",
          voiceFilter: VOICE_FILTERS.includes(sh.voiceFilter) ? sh.voiceFilter : "normal",
          actors,
          props: Array.isArray(sh.props) ? sh.props : [],
        };
      });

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

    if (!target.scenes.length) {
      target.scenes.push({ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: target.style, lines: [] });
    }
    if (returnOnly) return target;
    project = target;
    scheduleAutosave();
    renderAll();
    return target;
  }

  function parseAndApplyInput(rawText, appendMode = false) {
    const trimmed = rawText.trim();
    if (!trimmed) return toast("JSON ba Script box khali ache!", "err");

    // Strip markdown ```json fences if user copied straight from an AI
    const cleaned = trimmed.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();

    if (cleaned.startsWith("{") || cleaned.startsWith("[")) {
      try {
        const parsed = JSON.parse(cleaned);
        pushUndo();
        const obj = Array.isArray(parsed) ? { scenes: [{ title: `Part ${project.scenes.length + 1}`, shots: parsed }] } : parsed;
        importStoryJSON(obj, appendMode, false);
        $("inpScriptPaste").value = "";
        toast(appendMode ? "JSON Part jure dewa hoyeche! (Characters + Props + 2.5D Ready)" : "JSON Video Build Complete! Title, Characters, Props sob auto-loaded.", "ok");
        return;
      } catch (err) {
        return toast(`JSON Syntax Error: ${err.message}`, "err");
      }
    }

    // Fallback: plain Hinglish dialogue script parser
    const rows = trimmed.split("\n").map((l) => l.trim()).filter(Boolean);
    const jsonObj = { scenes: [{ title: appendMode ? `Part ${project.scenes.length + 1}` : "Scene 1", shots: [] }] };
    rows.forEach((row) => {
      const titleM = row.match(/^title\s*:\s*(.+)$/i);
      if (titleM) { jsonObj.title = titleM[1].trim(); return; }
      const hookM = row.match(/^hook\s*:\s*(.+)$/i);
      if (hookM) { jsonObj.hook = hookM[1].trim(); return; }
      const sceneM = row.match(/^(?:scene|part)\s*\d*\s*[:\-]\s*(.+)$/i);
      if (sceneM) { jsonObj.scenes.push({ title: sceneM[1].trim(), shots: [] }); return; }
      const curSc = jsonObj.scenes[jsonObj.scenes.length - 1];
      const m = row.match(/^([^(:]{1,28})(?:\(([^)]+)\))?\s*:\s*(.+)$/);
      if (m) {
        const emo = (m[2] || "neutral").trim().toLowerCase();
        curSc.shots.push({ speaker: m[1].trim(), mood: MOODS.includes(emo) ? emo : "happy", emotion: EMOTIONS.includes(emo) ? emo : "neutral", text: m[3].trim() });
      } else {
        curSc.shots.push({ speaker: "narrator", text: row });
      }
    });
    jsonObj.scenes = jsonObj.scenes.filter((s) => s.shots.length > 0);
    pushUndo();
    importStoryJSON(jsonObj, appendMode, false);
    $("inpScriptPaste").value = "";
    toast(appendMode ? "Next Part added!" : "Script loaded with 2.5D Anime Characters!", "ok");
  }

  function buildTimeline() {
    const shots = [];
    const sceneSpans = [];
    const vSpeed = Number(project.audio.videoSpeed || 1.0);
    let cursor = 0;
    let sideToggle = 0;

    project.scenes.forEach((sc) => {
      const scStart = cursor;
      sc.lines.forEach((ln) => {
        const char = project.characters.find((c) => c.id === ln.characterId);
        const vBuf = voiceBuffers.get(ln.id);
        const wordCount = Math.max(1, (ln.text || "").trim().split(/\s+/).length);
        const rawDur = vBuf ? Math.max(1.1, vBuf.duration + 0.30) : Math.max(2.0, wordCount * 0.42 + 0.35);
        const dur = rawDur / vSpeed;
        const camSide = char ? (sideToggle++ % 2 === 0 ? "left" : "right") : "center";
        const rawWords = voiceWordsMap.get(ln.id);
        const scaledWords = rawWords ? rawWords.map((w) => ({ word: w.word, start: w.start / vSpeed, end: w.end / vSpeed })) : null;

        shots.push({
          id: ln.id, sceneId: sc.id, sceneTitle: sc.title, sceneStyle: sc.style || project.style,
          weather: sc.weather || "none", characterId: ln.characterId,
          speakerName: char ? char.name : "Narrator", text: ln.text,
          mood: ln.mood || "happy", emotion: ln.emotion || "neutral",
          sfx: ln.sfx || "none", transition: ln.transition || "dissolve",
          camera: ln.camera || "medium", cameraMotion: ln.cameraMotion || "orbit_25d",
          voiceFilter: ln.voiceFilter || "normal",
          actors: ln.actors, props: ln.props || [],
          cameraSide: camSide, start: cursor, duration: dur, end: cursor + dur,
          words: scaledWords, isEndCard: false,
        });
        cursor += dur;
      });
      sceneSpans.push({ sceneId: sc.id, ambience: sc.ambience || "none", start: scStart, end: cursor });
    });

    if (project.endCard && project.endCard.trim() && shots.length) {
      shots.push({
        id: "end_card", sceneId: "end", sceneTitle: "End Card", text: project.endCard.trim(),
        start: cursor, duration: 2.5 / vSpeed, end: cursor + 2.5 / vSpeed, isEndCard: true,
      });
      cursor += 2.5 / vSpeed;
    }
    return { shots, sceneSpans, totalDuration: Math.max(1, cursor) };
  }

  async function synthesizeLine(shot, force = false) {
    if (shot.isEndCard || !shot.text.trim()) return null;
    const char = project.characters.find((c) => c.id === shot.characterId);
    const voiceId = char ? char.voiceId : "";
    const gender = char ? char.gender : "narrator";
    const pitch = (char ? Number(char.pitch || 0) : -2) + Number(project.audio.voicePitch || 0);
    const rate = (char ? Number(char.rate || 0) : -2) + Number(project.audio.voiceSpeed || 0);
    const cacheKey = `v2|${project.language}|${voiceId}|${gender}|${shot.emotion}|${pitch}|${rate}|${shot.text.trim()}`;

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
    if (!speakShots.length) throw new Error("Kono shot nei! Step 2-e JSON ba Script paste koro.");
    let done = 0, lastEngine = "";
    $("voiceStatusPill").textContent = `Voices: 0/${speakShots.length}`;
    for (const sh of speakShots) {
      lastEngine = await synthesizeLine(sh, force);
      done++;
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

  function syncAllInputs() {
    $("projectSubtitle").textContent = `${project.title || "New Story"} • ${project.format}`;
    $("pickShort").classList.toggle("active", project.format === "9:16");
    $("pickLong").classList.toggle("active", project.format === "16:9");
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
    $("rngMusicVol").value = project.audio.musicVol ?? 32;
    $("lblMusicVol").textContent = `${project.audio.musicVol ?? 32}%`;
    $("rngSfxVol").value = project.audio.sfxVol ?? 85;
    $("lblSfxVol").textContent = `${project.audio.sfxVol ?? 85}%`;
    $("rngAmbVol").value = project.audio.ambienceVol ?? 100;
    $("lblAmbVol").textContent = `${project.audio.ambienceVol ?? 100}%`;
    $("rngReverb").value = project.audio.reverb ?? 15;
    $("lblReverb").textContent = `${project.audio.reverb ?? 15}%`;
    $("selSubStyle").value = project.visuals.subStyle || "karaoke";
    $("rngCapSize").value = project.visuals.captionSize ?? 100;
    $("lblCapSize").textContent = `${project.visuals.captionSize ?? 100}%`;
    $("rngCapY").value = project.visuals.captionY ?? 78;
    $("lblCapY").textContent = `${project.visuals.captionY ?? 78}%`;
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
    wrap.innerHTML = project.characters.length ? "" : `<p class="hint">JSON ba Script paste korle full-body anime characters ekhane chole ashbe.</p>`;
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
          <label class="field"><span>Hair Style</span>
            <select data-k="hairStyle">${HAIR_STYLES.map((h) => `<option value="${h}" ${(ch.hairStyle || "spiky") === h ? "selected" : ""}>${h}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Outfit</span>
            <select data-k="outfit">${OUTFITS.map((o) => `<option value="${o}" ${(ch.outfit || "jacket") === o ? "selected" : ""}>${o}</option>`).join("")}</select>
          </label>
          <label class="field"><span>Accessory</span>
            <select data-k="accessory">${ACCESSORIES.map((a) => `<option value="${a}" ${(ch.accessory || "none") === a ? "selected" : ""}>${a}</option>`).join("")}</select>
          </label>
        </div>
        <div class="row-gap wrap mt-xs" style="justify-content:space-between;">
          <div class="row-gap">
            <label class="field"><span>Hair</span><input type="color" data-k="hairColor" value="${ch.hairColor || "#1c1f33"}" style="width:44px;height:32px;" /></label>
            <label class="field"><span>Outfit</span><input type="color" data-k="outfitColor" value="${ch.outfitColor || "#ff4d79"}" style="width:44px;height:32px;" /></label>
            <label class="field"><span>Eyes</span><input type="color" data-k="eyeColor" value="${ch.eyeColor || "#4f8cff"}" style="width:44px;height:32px;" /></label>
          </div>
          <button class="btn btn-sm btn-danger btn-del-char">Delete</button>
        </div>
      `;
      div.querySelectorAll("[data-k]").forEach((inp) => {
        inp.addEventListener("change", () => {
          pushUndo();
          ch[inp.dataset.k] = inp.type === "range" ? Number(inp.value) : inp.value;
          scheduleAutosave(); renderScenesUI(); updateCanvasSizeAndFrame();
        });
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
            <button class="btn btn-sm btn-accent btn-add-line">+ Shot</button>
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
        sc.lines.push({ id: uid(), characterId: project.characters[0]?.id || "", text: "", mood: "happy", emotion: "neutral", sfx: "none", transition: "dissolve", camera: "medium", cameraMotion: "orbit_25d", voiceFilter: "normal", props: [] });
        scheduleAutosave(); renderScenesUI();
      });
      box.querySelector(".btn-del-sc").addEventListener("click", () => {
        if (project.scenes.length <= 1) sc.lines = []; else project.scenes.splice(sIdx, 1);
        scheduleAutosave(); renderAll();
      });

      const lc = box.querySelector(".lines-container");
      sc.lines.forEach((ln, lIdx) => {
        const actorInfo = ln.actors && ln.actors.length ? `<span class="badge">${ln.actors.length} Actors</span>` : "";
        const propInfo = ln.props && ln.props.length ? `<span class="badge">${ln.props.length} Props</span>` : "";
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
                ${EMOTIONS.map((e) => `<option value="${e}" ${ln.emotion === e ? "selected" : ""}>Voice: ${e}</option>`).join("")}
              </select>
              <select class="ln-cam" style="background:#131724; color:#ffe066; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${CAMERAS.map((c) => `<option value="${c}" ${(ln.camera || "medium") === c ? "selected" : ""}>Cam: ${c}</option>`).join("")}
              </select>
              <select class="ln-cmot" style="background:#131724; color:#00e5ff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${CAM_MOTIONS.map((m) => `<option value="${m}" ${(ln.cameraMotion || "orbit_25d") === m ? "selected" : ""}>Move: ${m}</option>`).join("")}
              </select>
              <select class="ln-vfilt" style="background:#131724; color:#7ef7c5; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${VOICE_FILTERS.map((f) => `<option value="${f}" ${(ln.voiceFilter || "normal") === f ? "selected" : ""}>Filter: ${f}</option>`).join("")}
              </select>
              <select class="ln-sfx" style="background:#131724; color:#fff; border:1px solid #29324b; padding:5px; border-radius:7px;">
                ${SFX_LIST.map((x) => `<option value="${x}" ${ln.sfx === x ? "selected" : ""}>SFX: ${x}</option>`).join("")}
              </select>
              ${actorInfo} ${propInfo}
            </div>
            <div class="row-gap">
              <button class="icon-btn btn-up">↑</button>
              <button class="icon-btn btn-dn">↓</button>
              <button class="icon-btn btn-del-ln">✕</button>
            </div>
          </div>
          <textarea class="ln-text" rows="2" style="width:100%; background:#131724; color:#fff; border:1px solid #29324b; border-radius:8px; padding:8px; font-size:14px;">${ln.text}</textarea>
        `;
        card.querySelector(".ln-char").addEventListener("change", (e) => { ln.characterId = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-mood").addEventListener("change", (e) => { ln.mood = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-emo").addEventListener("change", (e) => { ln.emotion = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-cam").addEventListener("change", (e) => { ln.camera = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-cmot").addEventListener("change", (e) => { ln.cameraMotion = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-vfilt").addEventListener("change", (e) => { ln.voiceFilter = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-sfx").addEventListener("change", (e) => { ln.sfx = e.target.value; scheduleAutosave(); });
        card.querySelector(".ln-text").addEventListener("input", (e) => { ln.text = e.target.value; voiceBuffers.delete(ln.id); scheduleAutosave(); });
        card.querySelector(".btn-up").addEventListener("click", () => { if (lIdx > 0) { [sc.lines[lIdx - 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx - 1]]; scheduleAutosave(); renderScenesUI(); } });
        card.querySelector(".btn-dn").addEventListener("click", () => { if (lIdx < sc.lines.length - 1) { [sc.lines[lIdx + 1], sc.lines[lIdx]] = [sc.lines[lIdx], sc.lines[lIdx + 1]]; scheduleAutosave(); renderScenesUI(); } });
        card.querySelector(".btn-del-ln").addEventListener("click", () => { sc.lines.splice(lIdx, 1); scheduleAutosave(); renderScenesUI(); });
        lc.appendChild(card);
      });
      wrap.appendChild(box);
    });
    $("lblLineSummary").textContent = `${totalLines} shots`;
  }

  function renderImageSlotsUI() {
    const bWrap = $("sceneBgSlots");
    bWrap.innerHTML = `<div class="slot-grid"></div>`;
    const bGrid = bWrap.querySelector(".slot-grid");
    project.scenes.forEach((sc) => {
      const key = `bg_${sc.id}`;
      const existing = assetsMap.get(key);
      const promptTxt = sc.bgPrompt || `cinematic anime background art of ${sc.title}, ${sc.style || project.style} lighting, Makoto Shinkai aesthetic, atmospheric depth, no people, no characters, no text, ${project.format}`;
      const card = document.createElement("div");
      card.className = "slot-card";
      card.innerHTML = `
        <div class="slot-title">${sc.title}</div>
        <div class="slot-thumb">${existing ? `<img src="${existing.src}" />` : "Procedural Anime BG"}</div>
        <div class="row-gap">
          <label class="btn btn-sm btn-accent" style="flex:1; text-align:center;">Upload BG<input type="file" accept="image/*" hidden /></label>
          <button class="btn btn-sm btn-outline btn-copy-p">Copy Prompt</button>
        </div>
        ${existing ? `<button class="btn btn-sm btn-ghost btn-clear-img">Remove</button>` : ""}
      `;
      card.querySelector("input[type=file]").addEventListener("change", async (e) => {
        if (!e.target.files[0]) return;
        await saveUploadedImage(key, e.target.files[0]);
        toast(`Background saved for ${sc.title}`, "ok");
        renderImageSlotsUI();
      });
      card.querySelector(".btn-copy-p").addEventListener("click", () => {
        navigator.clipboard.writeText(promptTxt);
        toast("Background Prompt copied! Paste in any AI Image Generator.", "ok");
      });
      const clr = card.querySelector(".btn-clear-img");
      if (clr) clr.addEventListener("click", async () => { await idbDelete("images", key); assetsMap.delete(key); renderImageSlotsUI(); });
      bGrid.appendChild(card);
    });

    const cWrap = $("charImageSlots");
    cWrap.innerHTML = project.characters.length
      ? `<p class="hint">Built-in Full-Body 2.5D Anime Rig automatic cholche. Sudhu custom photo use korte chaile niche upload koro.</p>`
      : "";
    project.characters.forEach((ch) => {
      const key = `char_${ch.id}_happy`;
      const existing = assetsMap.get(key);
      const row = document.createElement("div");
      row.className = "subcard row-gap";
      row.style.justifyContent = "space-between";
      row.innerHTML = `
        <div><strong>${ch.name}</strong> <span class="hint">(${existing ? "Custom Photo Active" : "Built-in Full-Body 2.5D Rig Active"})</span></div>
        <div class="row-gap">
          <label class="btn btn-sm btn-outline">Optional Photo<input type="file" accept="image/*" hidden /></label>
          ${existing ? `<button class="btn btn-sm btn-danger btn-clr">Use 2.5D Rig</button>` : ""}
        </div>
      `;
      row.querySelector("input[type=file]").addEventListener("change", async (e) => {
        if (!e.target.files[0]) return;
        await saveUploadedImage(key, e.target.files[0]);
        renderImageSlotsUI();
      });
      const clr = row.querySelector(".btn-clr");
      if (clr) clr.addEventListener("click", async () => { await idbDelete("images", key); assetsMap.delete(key); renderImageSlotsUI(); });
      cWrap.appendChild(row);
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
    const tl = buildTimeline();
    const missing = tl.shots.some((s) => !s.isEndCard && s.text.trim() && !voiceBuffers.has(s.id));
    if (missing) {
      $("previewOverlayStatus").textContent = "Generating voices...";
      $("previewOverlayStatus").classList.remove("hidden");
      try { await preloadAllVoices(); } catch (err) { toast(err.message, "err"); }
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
    $("inpThumbSub").value = `${(project.episode || "PART 1").toUpperCase()} • ANIME STORY`;
    const cleanTitle = project.title || "Emotional Anime Story";
    $("outMetaTitle").value = `${cleanTitle} | ${project.hookText || "Must Watch"} ${project.format === "9:16" ? "#shorts" : "| Full Anime Story"}`;
    $("outMetaDesc").value = `${project.hookText || cleanTitle}\n\n${project.endCard || "Part 2 ke liye Follow karo!"}\n\nCreated with Nexora 2.5D Anime Studio.`;
    $("outMetaTags").value = `#anime #hinglishstory #animestory #${project.style}story ${project.format === "9:16" ? "#shorts #reels" : "#youtubeanime"} #nexorastudio`;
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
    renderCharactersUI();
    renderScenesUI();
    renderImageSlotsUI();
    renderTimelineStrip();
    updateCanvasSizeAndFrame();
  }

  function bindEvents() {
    document.querySelectorAll(".step-tab, .btn-next").forEach((b) => {
      b.addEventListener("click", () => goToStep(b.dataset.step || b.dataset.goto));
    });

    [$("pickShort"), $("pickLong")].forEach((btn) => {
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
      scheduleAutosave(); renderAll(); goToStep("script");
      toast("Fresh blank project ready!", "ok");
    });

    $("btnLoadFullScript").addEventListener("click", () => parseAndApplyInput($("inpScriptPaste").value, false));
    $("btnJoinPart").addEventListener("click", () => parseAndApplyInput($("inpScriptPaste").value, true));
    $("btnClearScenes").addEventListener("click", () => {
      pushUndo();
      project.scenes = [{ id: uid(), title: "Scene 1", bgPrompt: "", ambience: "none", weather: "none", style: project.style, lines: [] }];
      voiceBuffers.clear(); scheduleAutosave(); renderAll(); toast("All scenes cleared.");
    });

    // MASTER JSON PROMPT GENERATOR FOR ANY AI
    $("btnCopyMasterJsonPrompt").addEventListener("click", () => {
      const prompt = `Output ONLY valid JSON (no explanation) for "Nexora 2.5D Anime Studio" in Hinglish (Hindi in Roman English letters).
Write a dramatic, cinematic anime story based on my idea below. Use multi-character staging, props, 2.5D camera motion, and voice filters.

Allowed values:
- format: "${project.format}"
- style: "romantic" | "sad" | "thriller" | "comedy" | "flashback"
- music: "romantic" | "sad" | "suspense" | "happy" | "none"
- hairStyle: "spiky" | "long" | "bob" | "ponytail" | "messy" | "slick"
- outfit: "jacket" | "hoodie" | "school" | "suit" | "kurta" | "saree" | "casual"
- accessory: "none" | "glasses" | "scarf" | "headband" | "aura"
- mood: "happy" | "shy" | "sad" | "angry" | "surprised" | "love"
- emotion: "neutral" | "tender" | "whisper" | "crying" | "angry" | "laughing" | "surprised"
- action: "idle" | "talk" | "walk" | "run" | "point" | "cry" | "angry" | "shy" | "shock" | "fight" | "sit" | "phone" | "hug"
- camera: "wide" | "medium" | "closeup" | "extreme" | "dutch"
- cameraMotion: "orbit_25d" | "dolly_in" | "zoom_in" | "zoom_out" | "pan_left" | "pan_right" | "shake" | "static"
- voiceFilter: "normal" | "cave" | "phone" | "thought"
- sfx: "none" | "heartbeat" | "impact" | "whoosh" | "door" | "footsteps" | "phone" | "chime" | "thunder" | "riser"
- prop type: "car" | "lamp" | "campfire" | "sword" | "umbrella" | "chair" | "table" | "tree" | "moon" | "ghost" | "door" | "phone" | "letter" | "bag"

JSON Structure:
{
  "title": "Short Catchy Title",
  "format": "${project.format}",
  "language": "${project.language}",
  "style": "thriller",
  "music": "suspense",
  "hook": "5-8 word curiosity hook",
  "endCard": "Cliffhanger Part 2 CTA",
  "characters": [
    { "id": "arjun", "name": "Arjun", "gender": "male", "hairStyle": "spiky", "outfit": "jacket", "hairColor": "#141824", "outfitColor": "#e63946", "eyeColor": "#00d4ff", "accessory": "scarf" }
  ],
  "scenes": [
    {
      "id": "sc1",
      "title": "Scene Location",
      "bgPrompt": "Detailed Makoto Shinkai anime background prompt with no characters",
      "ambience": "wind",
      "weather": "rain",
      "style": "thriller",
      "shots": [
        {
          "speaker": "arjun",
          "text": "Short punchy Hinglish dialogue (5-7s)",
          "emotion": "whisper",
          "voiceFilter": "cave",
          "sfx": "heartbeat",
          "camera": "closeup",
          "cameraMotion": "dolly_in",
          "transition": "fade",
          "actors": [
            { "id": "arjun", "x": 0.38, "toX": 0.44, "z": 1.05, "facing": "right", "mood": "angry", "action": "point" }
          ],
          "props": [
            { "type": "lamp", "x": 0.72, "y": 0.88, "z": 0.92, "scale": 1.0, "glow": true }
          ]
        }
      ]
    }
  ]
}

MY STORY IDEA: [Write your idea here]`;
      navigator.clipboard.writeText(prompt);
      toast("Master JSON Prompt copied! Jekono AI-te paste kore JSON banau.", "ok");
    });

    document.querySelectorAll(".tpl-btn").forEach((b) => {
      b.addEventListener("click", () => {
        pushUndo(); project = makeTemplate(b.dataset.tpl, project.format);
        voiceBuffers.clear(); scheduleAutosave(); renderAll();
        toast(`Loaded 2.5D ${b.dataset.tpl} demo!`, "ok");
      });
    });

    $("btnAddChar").addEventListener("click", () => {
      project.characters.push({ id: uid(), name: `Hero ${project.characters.length + 1}`, gender: "male", voiceId: "", pitch: 0, rate: 0, hairStyle: "spiky", outfit: "jacket", accessory: "none", hairColor: "#1c1f33", outfitColor: "#7c5cff", eyeColor: "#00d4ff", skinColor: "#fde0cf" });
      scheduleAutosave(); renderAll();
    });
    $("btnAddScene").addEventListener("click", () => {
      project.scenes.push({ id: uid(), title: `Scene ${project.scenes.length + 1}`, bgPrompt: "", ambience: "none", weather: "none", style: project.style, lines: [] });
      scheduleAutosave(); renderAll();
    });

    $("btnHookDoctor").addEventListener("click", () => {
      const tl = buildTimeline();
      const hw = (project.hookText || "").trim().split(/\s+/).filter(Boolean).length;
      const items = [
        hw >= 3 && hw <= 10 ? `<div class="doctor-item doctor-ok">• Hook (${hw} words) sharp & fast for first 3 seconds.</div>` : `<div class="doctor-item doctor-warn">• Keep hook 4–10 words (currently ${hw}).</div>`,
        `<div class="doctor-item doctor-ok">• Runtime: ~${Math.round(tl.totalDuration)}s across ${tl.shots.length} animated 2.5D shots.</div>`,
        project.endCard ? `<div class="doctor-item doctor-ok">• Cliffhanger / Part 2 End Card ready.</div>` : `<div class="doctor-item doctor-err">• Add an End Card for Part 2 retention.</div>`,
      ];
      $("hookDoctorBox").innerHTML = `<strong>🩺 Hook Doctor</strong>` + items.join("");
      $("hookDoctorBox").classList.remove("hidden");
    });

    $("btnVoiceTest").addEventListener("click", async () => {
      const box = $("voiceTestBox");
      box.innerHTML = "Testing server voice engines...";
      box.classList.remove("hidden");
      try {
        const data = await (await apiFetch("/api/tts/test", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: project.language }),
        }, 2)).json();
        box.innerHTML = `<strong>🔊 Active Voice Engine: ${data.active_engine || "None"}</strong>` +
          (data.report || []).map((r) => `<div class="doctor-item ${r.ok ? "doctor-ok" : "doctor-warn"}">• <b>${r.engine}</b>: ${r.ok ? `OK (${r.ms}ms)` : r.error}</div>`).join("");
        if (data.sample_audio_base64) {
          const buf = await window.NexoraAudio.decodeBase64Audio(data.sample_audio_base64);
          const ctx = window.NexoraAudio.ensureLiveCtx();
          const src = ctx.createBufferSource(); src.buffer = buf; src.connect(ctx.destination); src.start();
        }
      } catch (err) {
        box.innerHTML = `<div class="doctor-err">Voice test failed: ${err.message}</div>`;
      }
    });

    const bind = (id, fn) => $(id).addEventListener("input", () => { fn($(id)); scheduleAutosave(); });
    bind("selLanguage", (el) => { project.language = el.value; voiceBuffers.clear(); });
    bind("selStyle", (el) => { project.style = el.value; updateCanvasSizeAndFrame(); });
    bind("inpTitle", (el) => { project.title = el.value; $("projectSubtitle").textContent = `${project.title || "New Story"} • ${project.format}`; });
    bind("inpHookText", (el) => { project.hookText = el.value; });
    bind("inpEndCard", (el) => { project.endCard = el.value; });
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
    bind("rngChroma", (el) => { project.visuals.chromaThreshold = Number(el.value); $("lblChroma").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bind("rngFeather", (el) => { project.visuals.chromaFeather = Number(el.value); $("lblFeather").textContent = el.value; window.NexoraRender.clearChromaCache(); });
    bind("inpBrandPrimary", (el) => { project.brand.primary = el.value; updateCanvasSizeAndFrame(); });
    bind("inpBrandAccent", (el) => { project.brand.accent = el.value; updateCanvasSizeAndFrame(); });
    bind("inpWatermark", (el) => { project.brand.watermark = el.value; updateCanvasSizeAndFrame(); });
    $("chkLetterbox").addEventListener("change", (e) => { project.visuals.letterbox = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkGrain").addEventListener("change", (e) => { project.visuals.grain = e.target.checked; scheduleAutosave(); updateCanvasSizeAndFrame(); });
    $("chkBeatCut").addEventListener("change", (e) => { project.visuals.beatCut = e.target.checked; scheduleAutosave(); });

    $("inpCustomMusic").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { customMusicBuffer = await window.NexoraAudio.ensureLiveCtx().decodeAudioData(await f.arrayBuffer()); toast("Custom music loaded!", "ok"); }
      catch (_) { toast("Invalid audio file.", "err"); }
    });
    $("btnClearMusic").addEventListener("click", () => { customMusicBuffer = null; $("inpCustomMusic").value = ""; toast("Using procedural music."); });

    $("btnPlayPause").addEventListener("click", () => isPlaying ? stopPreview() : startPreview());
    $("btnStop").addEventListener("click", () => { stopPreview(); currentTimeSec = 0; updateCanvasSizeAndFrame(); });
    $("rngTimeline").addEventListener("input", (e) => { stopPreview(); currentTimeSec = Number(e.target.value); updateCanvasSizeAndFrame(); });
    $("btnPreloadVoices").addEventListener("click", () => preloadAllVoices(null, true).then((eng) => toast(`Voices updated (${eng})!`, "ok")).catch((err) => toast(err.message, "err")));

    $("exportEngineBadge").textContent = window.NexoraExport.supportsWebCodecs() ? "WebCodecs Fast MP4 Ready" : "MediaRecorder Fallback";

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
        setProg("Synthesizing voices...", 2, "Please wait");
        await preloadAllVoices((d, tot) => setProg(`Voice ${d}/${tot}...`, Math.round((d / tot) * 10), "Fetching TTS"));
        const tl = buildTimeline();
        const opts = { width: w, height: h, fps: 30, timeline: tl, project, assets: assetsMap, voiceBuffers, voiceEnvelopes, customMusicBuffer, onProgress: setProg };
        const result = (mode === "webcodecs" && window.NexoraExport.supportsWebCodecs())
          ? await window.NexoraExport.exportWebCodecsMP4(opts)
          : await window.NexoraExport.exportMediaRecorderFallback(opts);

        lastExportBlob = result.blob;
        const url = URL.createObjectURL(result.blob);
        const fname = `${(project.title || "nexora-25d").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.${result.ext}`;
        $("exportResultBox").innerHTML = `<a class="btn btn-accent btn-lg" href="${url}" download="${fname}">⬇ Download ${fname} (${(result.blob.size / 1048576).toFixed(2)} MB)</a>`;
        if (result.ext === "webm") $("btnServerConvert").classList.remove("hidden");
        populatePublishKit(true);
        $("publishKitCard").scrollIntoView({ behavior: "smooth" });
        toast("100% Render Complete! Thumbnail & Tags niche ready ache.", "ok");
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
        const a = document.createElement("a"); a.href = URL.createObjectURL(await res.blob()); a.download = "nexora-story.mp4"; a.click();
      } catch (err) { toast(err.message, "err"); }
    });

    ["selThumbLayout", "selThumbRatio", "inpThumbTitle", "inpThumbSub", "selThumbChar", "selThumbMood"].forEach((id) => $(id).addEventListener("input", drawThumbPreview));
    $("btnDownloadThumb").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = $("thumbCanvas").toDataURL("image/png");
      a.download = `${(project.title || "thumbnail").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
      a.click();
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
        if (loaded) { project = loaded; voiceBuffers.clear(); renderAll(); $("projectsModal").classList.add("hidden"); }
      }));
      $("projectsList").querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", async () => {
        await idbDelete("projects", b.dataset.del); b.closest(".subcard").remove();
      }));
      $("projectsModal").classList.remove("hidden");
    });

    $("btnNewProject").addEventListener("click", () => {
      project = createBlankProject("9:16"); voiceBuffers.clear(); scheduleAutosave(); renderAll();
      $("projectsModal").classList.add("hidden"); goToStep("format");
    });
    $("btnExportJson").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }));
      a.download = `${(project.title || "nexora-project").replace(/[^a-z0-9]+/gi, "-")}.json`; a.click();
    });
    $("inpImportJson").addEventListener("change", async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { importStoryJSON(JSON.parse(await f.text()), false, false); $("projectsModal").classList.add("hidden"); toast("JSON Imported!", "ok"); }
      catch (_) { toast("Invalid JSON file.", "err"); }
    });
    document.querySelectorAll(".modal-close").forEach((b) => b.addEventListener("click", () => $(b.dataset.close).classList.add("hidden")));
    $("btnUndo").addEventListener("click", () => { if (!historyUndo.length) return; historyRedo.push(JSON.stringify(project)); project = JSON.parse(historyUndo.pop()); scheduleAutosave(); renderAll(); });
    $("btnRedo").addEventListener("click", () => { if (!historyRedo.length) return; historyUndo.push(JSON.stringify(project)); project = JSON.parse(historyRedo.pop()); scheduleAutosave(); renderAll(); });
  }

  async function init() {
    await openDB();
    await loadAllImagesFromDB();
    const saved = await idbGetAll("projects");
    if (saved.length) {
      saved.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      project = saved[0];
      project.audio = { musicMood: "suspense", musicVol: 32, sfxVol: 85, ambienceVol: 100, reverb: 15, videoSpeed: 1.0, voiceSpeed: 0, voicePitch: 0, ...(project.audio || {}) };
      project.visuals = { subStyle: "karaoke", captionSize: 100, captionY: 78, chromaThreshold: 235, chromaFeather: 22, letterbox: true, grain: true, beatCut: false, ...(project.visuals || {}) };
    } else {
      project = makeTemplate("thriller", "9:16");
      await idbPut("projects", project);
    }
    bindEvents();
    renderAll();
    wakeServerAndLoadVoices();
  }

  init();
})();
