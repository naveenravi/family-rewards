/* Grown-ups' own recordings of job and reward names. They stay in this browser's storage, and go into backups. */
function createVoices() {
  const clips = new Map(); // id -> { type, data: ArrayBuffer, audio }
  let db = null;
  const add = (id, type, data) => { clips.set(id, { type, data, audio: new Audio(URL.createObjectURL(new Blob([data], { type }))) }); };
  const store = (mode) => db && db.transaction('voices', mode).objectStore('voices');
  const quietly = (fn) => { try { fn(); } catch (e) { console.warn('Recording not stored', e); } };
  const ready = new Promise((done) => {
    try {
      const req = indexedDB.open('familyRewards', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('voices');
      req.onerror = () => done();
      req.onsuccess = () => {
        db = req.result;
        const st = store('readonly'), keys = st.getAllKeys(), all = st.getAll();
        all.onsuccess = () => { keys.result.forEach((id, i) => { const v = all.result[i]; if (v && v.data) add(id, v.type, v.data); }); done(); };
        all.onerror = () => done();
      };
    } catch (e) { done(); }
  });
  const toB64 = (buf) => { const b = new Uint8Array(buf); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
  const fromB64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)).buffer;
  return {
    ready,
    has: (id) => clips.has(id),
    put(id, type, data) { add(id, type, data); quietly(() => store('readwrite').put({ type, data }, id)); },
    remove(id) { if (clips.delete(id)) quietly(() => store('readwrite').delete(id)); },
    clear() { clips.clear(); quietly(() => store('readwrite').clear()); },
    /** Plays a recording. The button, if given, moves while it plays. Must be called from a tap. */
    play(id, btn) {
      const c = clips.get(id);
      if (!c) return;
      const off = () => btn && btn.classList.remove('on');
      c.audio.currentTime = 0;
      if (btn) btn.classList.add('on');
      c.audio.onended = off;
      const p = c.audio.play();
      if (p) p.catch(off);
    },
    pack: () => [...clips].map(([id, c]) => ({ id, type: c.type, b64: toB64(c.data) })),
    /** Recordings from a backup file, or null if they aren't readable. */
    unpack(list) {
      if (!Array.isArray(list)) return [];
      return list.filter((v) => v && typeof v.id === 'string' && v.id.length <= 40 && /^audio\/[\w.+-]+(;[\w=".,+ -]+)?$/.test(v.type) && typeof v.b64 === 'string')
        .map((v) => { try { return { id: v.id, type: v.type, data: fromB64(v.b64) }; } catch (e) { return null; } }).filter(Boolean);
    },
    canRecord: () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder),
    /** Starts recording. Resolves with { stop, done }: done gives { type, data }, or null if nothing was heard. */
    async record(maxMs = 6000) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 });
      const bits = [];
      const stop = () => { if (rec.state !== 'inactive') rec.stop(); };
      const timer = setTimeout(stop, maxMs);
      const done = new Promise((ok) => {
        rec.ondataavailable = (e) => { if (e.data.size) bits.push(e.data); };
        rec.onstop = async () => { clearTimeout(timer); stream.getTracks().forEach((t) => t.stop()); ok(bits.length ? { type: rec.mimeType || type || 'audio/mp4', data: await new Blob(bits).arrayBuffer() } : null); };
      });
      rec.start();
      return { stop, done };
    }
  };
}
