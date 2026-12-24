/* Family Rewards: a kids' chores and rewards app.
 * Everything is stored on this device in localStorage. No accounts, no network calls.
 */
(() => {
  'use strict';

  // ---------- constants ----------
  const APP_VERSION = '1.3.0';
  const STORE_KEY = 'familyRewards.v1';
  const LOCK_KEY = 'familyRewards.pinLock';
  const APP_ID = 'family-rewards';
  const BACKUP_FORMAT = 1;
  const PIN_ITERATIONS = 150000;
  const PARENT_IDLE_MS = 3 * 60 * 1000;
  const BACKUP_REMIND_DAYS = 7;
  const DAY_MS = 86400000;
  const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

  const AVATARS = ['🦁', '🐯', '🐼', '🐨', '🦊', '🐸', '🐵', '🦄', '🐶', '🐱', '🐰', '🐻', '🐧', '🦖', '🐙', '🦋', '🐝', '🐢', '🐬', '🚀'];
  const COLORS = ['#ff6b6b', '#ff922b', '#fcc419', '#51cf66', '#20c997', '#339af0', '#5c7cfa', '#cc5de8', '#f06595'];
  const TASK_ICONS = ['🛏️', '🪥', '🧸', '🧺', '🍽️', '🧹', '🗑️', '👕', '👟', '🎒', '📚', '✏️', '🎹', '🚿', '🛁', '🥦', '🍎', '🥛', '💧', '🐕', '🪴', '🧼', '😴', '🌅', '🤝', '💛', '👂', '🙏', '🧩', '🚗', '🧽', '😊'];
  const REWARD_ICONS = ['⭐', '🍦', '🍪', '🧁', '🍭', '📖', '📺', '🎮', '🛝', '🏊', '🎨', '🧸', '🎁', '🎈', '🍕', '🎬', '🚲', '⚽', '🌳', '🦖', '🎪', '⏰', '🌙', '🏆'];

  // [title, icon, stars, one short word for new readers]
  const STARTER = {
    chore: [['Make your bed', '🛏️', 2, 'bed'], ['Brush your teeth', '🪥', 1, 'teeth'], ['Tidy your toys', '🧸', 2, 'toys'], ['Clothes in the basket', '🧺', 1, 'basket'], ['Help set the table', '🍽️', 2, 'table'], ['Read a book', '📚', 3, 'book']],
    behaviour: [['Kind to others', '🤝', 2, 'kind'], ['Good listening', '👂', 1, 'listen'], ['Tried a new food', '🥦', 2, 'food'], ['Said please and thank you', '🙏', 1, 'please']],
    reward: [['Sticker', '⭐', 5, 'sticker'], ['Extra bedtime story', '📖', 10, 'story'], ['15 minutes of screen time', '📺', 15, 'TV'], ['Trip to the park', '🛝', 20, 'park'], ['Ice cream', '🍦', 25, 'ice cream'], ['Small toy', '🎁', 50, 'toy']]
  };
  const STARTER_WORDS = Object.fromEntries(Object.values(STARTER).flat().map(([title, , , word]) => [title, word]));

  // ---------- small helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const pad = (n) => String(n).padStart(2, '0');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));
  // 3D pictures (Microsoft Fluent Emoji, MIT licence) for the app's built-in emoji. Anything else, such as an emoji a
  // grown-up typed themselves, is shown as the device's own emoji.
  const PICS = new Set('1f305 1f308 1f319 1f31f 1f333 1f334 1f338 1f33a 1f33b 1f33f 1f34c 1f34e 1f355 1f366 1f36a 1f36d 1f37d 1f380 1f381 1f388 1f389 1f392 1f3a8 1f3aa 1f3ac 1f3ae 1f3b9 1f3c6 1f3ca 1f404 1f411 1f412 1f414 1f415 1f418 1f419 1f41a 1f41d 1f41f 1f420 1f422 1f426 1f427 1f428 1f42c 1f42f 1f430 1f431 1f433 1f435 1f436 1f437 1f438 1f43b 1f43c 1f442 1f455 1f45f 1f47d 1f496 1f49b 1f4a7 1f4d6 1f4da 1f4fa 1f5d1 1f60a 1f634 1f64f 1f680 1f697 1f69c 1f6b2 1f6bf 1f6c1 1f6cf 1f6dd 1f91d 1f95b 1f966 1f980 1f981 1f984 1f98a 1f98b 1f996 1f99c 1f9c1 1f9e9 1f9f8 1f9f9 1f9fa 1f9fc 1f9fd 1fa81 1fa90 1faa5 1fab4 1fae7 23f0 2600 2601 2604 26bd 270f 2728 2b50'.split(' '));
  const picKey = (e) => [...String(e || '').replace(/\uFE0F/g, '')].map((c) => c.codePointAt(0).toString(16)).join('-');
  const pic = (e) => (PICS.has(picKey(e)) ? `<img class="emo" src="pics/${picKey(e)}.webp" alt="${esc(e)}" draggable="false">` : esc(e));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const starCount = (n) => `${n} star${n === 1 ? '' : 's'}`;
  /** One short word for a job or reward: the grown-up's own, the starter list's, or the whole name. */
  const shortWord = (item) => item.word || STARTER_WORDS[item.title] || item.title;
  const isStr = (v, max = 200) => typeof v === 'string' && v.length <= max;
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const reducedMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function weekStart(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // weeks start on Monday
    return d.getTime();
  }
  function addDays(ts, n) {
    const d = new Date(ts);
    d.setDate(d.getDate() + n);
    return d.getTime();
  }
  const fmtDate = (ts, opts) => new Date(ts).toLocaleDateString(undefined, opts || { day: 'numeric', month: 'short', year: 'numeric' });
  const fmtTime = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  function bytesToB64(bytes) {
    let s = '';
    bytes.forEach((b) => { s += String.fromCharCode(b); });
    return btoa(s);
  }
  function b64ToBytes(b64) {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  // ---------- state ----------
  function defaultState() {
    return { version: 1, pin: null, kids: [], tasks: [], rewards: [], ledger: [], claims: [], recovery: null, unseen: [], retry: [], settings: { lastBackupAt: null, createdAt: Date.now(), sound: false } };
  }

  // Added in 1.3.0, all optional so older saved data and backups still load:
  //   pin.len        how many numbers the PIN has, so the pad can check it as soon as the last one goes in
  //   kid.words      'all' | 'short' | 'none' (kid.pictureMode is still written for older versions of the app)
  //   kid.goalId     the reward this child is saving for
  //   task.word, reward.word   one short word for new readers
  //   task.once      true if the job can be done once a day
  //   unseen         ledger ids of stars the child hasn't watched arrive yet
  //   retry          jobs a grown-up declined, so the child sees a gentle "try again"
  /** Checks and cleans a state object (from storage or a backup). Returns null if it isn't usable. */
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    for (const key of ['kids', 'tasks', 'rewards', 'ledger', 'claims', 'unseen', 'retry']) {
      if (raw[key] !== undefined && !Array.isArray(raw[key])) return null;
    }
    const s = defaultState();
    const pin = raw.pin;
    if (pin !== null && pin !== undefined) {
      if (!pin || !isStr(pin.salt, 100) || !isStr(pin.hash, 100) || !isNum(pin.iterations) || pin.iterations < 1000) return null;
      s.pin = { algo: 'PBKDF2-SHA256', iterations: pin.iterations, salt: pin.salt, hash: pin.hash };
      if ([4, 5, 6].includes(pin.len)) s.pin.len = pin.len;
    }
    const okWord = (w) => (isStr(w, 20) ? w.trim() : '');
    const okKidIds = (ids) => Array.isArray(ids) ? ids.filter((x) => isStr(x, 40)) : [];
    s.kids = (raw.kids || []).filter((k) => k && isStr(k.id, 40) && isStr(k.name, 40)).map((k) => ({
      id: k.id, name: k.name, avatar: isStr(k.avatar, 16) && k.avatar ? k.avatar : '⭐',
      color: isStr(k.color, 20) && /^#[0-9a-f]{3,8}$/i.test(k.color) ? k.color : COLORS[0],
      words: ['all', 'short', 'none'].includes(k.words) ? k.words : k.pictureMode ? 'none' : 'all',
      goalId: isStr(k.goalId, 40) ? k.goalId : null
    })).map((k) => ({ ...k, pictureMode: k.words === 'none' }));
    s.tasks = (raw.tasks || []).filter((t) => t && isStr(t.id, 40) && isStr(t.title, 80) && isNum(t.points)).map((t) => ({
      id: t.id, kind: t.kind === 'behaviour' ? 'behaviour' : 'chore', title: t.title,
      icon: isStr(t.icon, 16) && t.icon ? t.icon : '⭐', points: clampInt(t.points, 1, 1000), kidIds: okKidIds(t.kidIds), word: okWord(t.word), once: t.once === true
    }));
    s.rewards = (raw.rewards || []).filter((r) => r && isStr(r.id, 40) && isStr(r.title, 80) && isNum(r.cost)).map((r) => ({
      id: r.id, title: r.title, icon: isStr(r.icon, 16) && r.icon ? r.icon : '🎁', cost: clampInt(r.cost, 1, 100000), kidIds: okKidIds(r.kidIds), word: okWord(r.word)
    }));
    const types = ['earn', 'adjust', 'redeem'];
    s.ledger = (raw.ledger || []).filter((e) => e && isStr(e.id, 40) && isStr(e.kidId, 40) && types.includes(e.type) && isNum(e.points) && isNum(e.ts)).map((e) => ({
      id: e.id, kidId: e.kidId, type: e.type, points: Math.round(e.points), ts: e.ts,
      doneAt: isNum(e.doneAt) ? e.doneAt : e.ts, label: isStr(e.label, 120) ? e.label : '', icon: isStr(e.icon, 16) ? e.icon : '',
      refId: isStr(e.refId, 40) ? e.refId : null
    }));
    s.claims = (raw.claims || []).filter((c) => c && isStr(c.id, 40) && isStr(c.kidId, 40) && isStr(c.taskId, 40) && isNum(c.ts)).map((c) => ({ id: c.id, kidId: c.kidId, taskId: c.taskId, ts: c.ts }));
    s.unseen = (raw.unseen || []).filter((id) => isStr(id, 40)).slice(-500);
    s.retry = (raw.retry || []).filter((c) => c && isStr(c.kidId, 40) && isStr(c.taskId, 40) && isNum(c.ts)).map((c) => ({ kidId: c.kidId, taskId: c.taskId, ts: c.ts }));
    const st = raw.settings || {};
    s.settings.lastBackupAt = isNum(st.lastBackupAt) ? st.lastBackupAt : null;
    s.settings.createdAt = isNum(st.createdAt) ? st.createdAt : Date.now();
    s.settings.sound = st.sound === true;
    const rec = raw.recovery;
    if (rec && isStr(rec.question, 200) && rec.question.trim() && isStr(rec.salt, 100) && isStr(rec.hash, 100) && isNum(rec.iterations) && rec.iterations >= 1000) {
      s.recovery = { question: rec.question, algo: 'PBKDF2-SHA256', iterations: rec.iterations, salt: rec.salt, hash: rec.hash };
    }
    return s;
  }

  function loadState() {
    let raw = null;
    try {
      raw = localStorage.getItem(STORE_KEY);
      if (!raw) return defaultState();
      const s = normalizeState(JSON.parse(raw));
      if (s) return s;
    } catch (e) {
      console.error('Could not read saved data', e);
    }
    // Keep the unreadable data aside rather than overwriting it.
    try { if (raw) localStorage.setItem(STORE_KEY + '.unreadable', raw); } catch (e) { /* ignore */ }
    return defaultState();
  }

  let state = loadState();

  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (e) {
      console.error(e);
      toast('Couldn’t save. The device storage may be full.', 'warn');
    }
  }

  // ---------- PIN (PBKDF2-SHA256 with a random salt, via Web Crypto) ----------
  async function hashPin(pin, saltB64, iterations) {
    if (!window.crypto || !crypto.subtle) throw new Error('Secure storage needs the app to be opened over https.');
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations, hash: 'SHA-256' }, key, 256);
    return bytesToB64(new Uint8Array(bits));
  }
  async function makePinRecord(pin) {
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    return { algo: 'PBKDF2-SHA256', iterations: PIN_ITERATIONS, salt, hash: await hashPin(pin, salt, PIN_ITERATIONS), len: pin.length };
  }
  async function matchesRecord(secret, rec) {
    if (!rec) return false;
    const h = await hashPin(secret, rec.salt, rec.iterations);
    let diff = h.length ^ rec.hash.length;
    for (let i = 0; i < Math.min(h.length, rec.hash.length); i++) diff |= h.charCodeAt(i) ^ rec.hash.charCodeAt(i);
    return diff === 0;
  }
  const checkPin = (pin) => matchesRecord(pin, state.pin);
  // Recovery answers are compared loosely: case, accents, punctuation and extra spaces don't matter.
  const normAnswer = (a) => String(a || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  // Wrong PINs and wrong recovery answers share one lockout, so guessing either is slowed down the same way.
  function noteFailure() {
    const lock = getLock();
    const fails = (lock.fails || 0) + 1;
    const until = fails >= 5 ? Date.now() + Math.min(5 * 60000, 30000 * 2 ** (fails - 5)) : 0;
    setLock({ fails, until });
    return until;
  }
  function getLock() {
    try { return JSON.parse(localStorage.getItem(LOCK_KEY)) || { fails: 0, until: 0 }; } catch (e) { return { fails: 0, until: 0 }; }
  }
  function setLock(l) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } }
  function lockMessage(until) { return `Too many tries. Wait ${Math.ceil((until - Date.now()) / 1000)} seconds.`; }

  // ---------- derived data ----------
  const kidById = (id) => state.kids.find((k) => k.id === id);
  const taskById = (id) => state.tasks.find((t) => t.id === id);
  const rewardById = (id) => state.rewards.find((r) => r.id === id);
  const forKid = (item, kid) => !item.kidIds.length || item.kidIds.includes(kid.id);
  const balance = (kidId) => state.ledger.reduce((sum, e) => (e.kidId === kidId ? sum + e.points : sum), 0);
  const pendingFor = (kidId) => state.claims.filter((c) => c.kidId === kidId);

  function streak(kidId) {
    const days = new Set(state.ledger.filter((e) => e.kidId === kidId && e.type === 'earn').map((e) => dayKey(e.doneAt)));
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // today still counts until it ends
    let n = 0;
    while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function earnedBetween(kidId, from, to) {
    return state.ledger.filter((e) => e.kidId === kidId && e.type === 'earn' && e.doneAt >= from && e.doneAt < to).reduce((s, e) => s + e.points, 0);
  }
  /** The reward on the child's progress bar: the one they chose, or else the next one they can't afford yet. */
  function nextReward(kid) {
    const bal = shownBalance(kid.id);
    const list = state.rewards.filter((r) => forKid(r, kid)).sort((a, b) => a.cost - b.cost);
    if (!list.length) return null;
    const chosen = list.find((r) => r.id === kid.goalId);
    if (chosen) return { reward: chosen, have: bal, ready: bal >= chosen.cost, chosen: true };
    const next = list.find((r) => r.cost > bal);
    return next ? { reward: next, have: bal, ready: false } : { reward: list[list.length - 1], have: bal, ready: true };
  }
  const readyCount = (kid) => state.rewards.filter((r) => forKid(r, kid) && shownBalance(kid.id) >= r.cost).length;
  /** How many times this child has had this job approved today, by the day they did it. */
  function doneToday(kidId, taskId) {
    const today = dayKey(Date.now());
    return state.ledger.filter((e) => e.type === 'earn' && e.kidId === kidId && e.refId === taskId && dayKey(e.doneAt) === today).length;
  }
  const retryToday = (kidId, taskId) => state.retry.some((c) => c.kidId === kidId && c.taskId === taskId && dayKey(c.ts) === dayKey(Date.now()));
  const clearRetry = (kidId, taskId) => { state.retry = state.retry.filter((c) => !(c.kidId === kidId && c.taskId === taskId)); };
  /** Stars approved since the child last looked, so they can watch them arrive. */
  const unseenFor = (kidId) => state.ledger.filter((e) => e.kidId === kidId && state.unseen.includes(e.id));
  const unseenStars = (kidId) => unseenFor(kidId).reduce((n, e) => n + e.points, 0);
  const shownBalance = (kidId) => Math.max(0, balance(kidId) - unseenStars(kidId));

  function daysSinceBackup() {
    const t = state.settings.lastBackupAt;
    return t ? Math.floor((Date.now() - t) / DAY_MS) : null;
  }
  function lastBackupText() {
    const d = daysSinceBackup();
    if (d === null) return 'Last backup: never';
    if (d === 0) return 'Last backup: today';
    return `Last backup: ${d} day${d === 1 ? '' : 's'} ago`;
  }
  function backupOverdue() {
    const hasData = state.kids.length > 0 || state.ledger.length > 0;
    const d = daysSinceBackup();
    return hasData && (d === null || d > BACKUP_REMIND_DAYS);
  }

  // ---------- view state ----------
  const view = { screen: 'home', kidId: null, kidPanel: 'tasks', parentTab: 'approvals', week: weekStart(Date.now()), adjustKid: null, adjust: { amount: '1', reason: '' } };
  let parentUnlocked = false;
  let idleTimer = null;

  // ---------- rendering ----------
  function starsHtml(n) {
    if (n >= 1 && n <= 5) return `<span class="stars" role="img" aria-label="${starCount(n)}">${'⭐'.repeat(n)}</span>`;
    return `<span class="stars" role="img" aria-label="${starCount(n)}">⭐<b>${n}</b></span>`;
  }
  /** Words on the kids' screens: the full label, and one short word for children who are starting to read. */
  const lbl = (full, word) => `<span class="lbl">${full}</span>${word ? `<span class="word">${word}</span>` : ''}`;
  const kidClass = (kid) => (kid.words === 'none' ? 'pictures' : kid.words === 'short' ? 'pictures first-words' : '');
  /** How close a child is to a reward, in pictures: a bar, and an empty star for each one still to earn. */
  function starProgress(have, cost) {
    const need = Math.max(0, cost - have);
    return `<div class="sp" role="img" aria-label="${have} of ${starCount(cost)}">
        <div class="sp-line"><b>⭐ ${have}</b><span class="mini-bar"><span style="width:${Math.min(100, Math.round((have / cost) * 100))}%"></span></span><b>${cost}</b></div>
        ${need && need <= 10 ? `<div class="sp-need">${'<i class="star-gap"></i>'.repeat(need)}</div>` : ''}</div>`;
  }

  function progressHtml(kid) {
    const nr = nextReward(kid);
    if (!nr) return '';
    const pct = nr.ready ? 100 : Math.max(0, Math.min(100, Math.round((nr.have / nr.reward.cost) * 100)));
    const need = Math.max(0, nr.reward.cost - nr.have);
    return `
      <section class="goal ${nr.ready ? 'goal-full' : ''}" aria-label="Progress to ${esc(nr.reward.title)}">
        <div class="goal-bar"><div class="goal-fill" style="width:${pct}%"></div><span class="goal-text">⭐ <span data-bal>${nr.have}</span> / ${nr.reward.cost}</span></div>
        <div class="goal-reward"><span class="goal-icon">${pic(nr.reward.icon)}</span>
          ${lbl(nr.ready ? 'You can have it!' : `${need} more`, nr.ready ? 'yes!' : '')}</div>
      </section>`;
  }


  // ---------- background scenes (a new one each time the app is opened) ----------
  // Each item: [picture, x %, y %, size px, travel, move, seconds]
  //   travel (the whole picture moves): '' stays put, 'left' / 'right' glides across, 'up' floats up, 'fly' crosses
  //   diagonally upwards, 'shoot' streaks down from the top right now and then.
  //   move (the picture itself): bob, wobble, spin, sway, hop, twinkle, scuttle, flap.
  // Pictures that travel left face left on iPad and Android (fish, birds, the tractor), so they swim and drive forwards.
  const SCENES = [
    { id: 'sky', bg: 'linear-gradient(180deg, #4fc3ff 0%, #9fe0ff 55%, #e6f8ff 100%)',
      items: [['☀️', 4, 5, 110, '', 'spin', 60], ['☁️', 0, 4, 120, 'right', 'bob', 70], ['☁️', 0, 18, 80, 'right', 'bob', 50], ['☁️', 0, 66, 110, 'right', 'bob', 85],
        ['🐦', 0, 30, 52, 'left', 'flap', 24], ['🐦', 0, 50, 40, 'left', 'flap', 31], ['🎈', 88, 0, 64, 'up', 'wobble', 19], ['🎈', 8, 0, 52, 'up', 'wobble', 26],
        ['🎈', 55, 0, 44, 'up', 'wobble', 23], ['🪁', 6, 78, 76, '', 'sway', 5]] },
    { id: 'sea', bg: 'linear-gradient(180deg, #4dd0e1 0%, #1e9bd7 55%, #1565c0 100%)',
      items: [['🐠', 0, 10, 70, 'left', 'wobble', 26], ['🐟', 0, 36, 58, 'left', 'wobble', 19], ['🐳', 0, 76, 100, 'left', 'bob', 48], ['🐢', 0, 58, 72, 'left', 'bob', 40],
        ['🐙', 3, 46, 84, '', 'sway', 4], ['🐚', 8, 88, 56, '', 'bob', 7], ['🦀', 46, 88, 60, '', 'scuttle', 5],
        ['🫧', 12, 0, 30, 'up', 'wobble', 12], ['🫧', 34, 0, 22, 'up', 'wobble', 9], ['🫧', 62, 0, 40, 'up', 'wobble', 15], ['🫧', 90, 0, 28, 'up', 'wobble', 11]] },
    { id: 'space', bg: 'radial-gradient(circle, rgba(255,255,255,0.8) 1.2px, transparent 1.6px) 0 0 / 90px 90px, radial-gradient(circle, rgba(255,255,255,0.5) 1px, transparent 1.4px) 45px 30px / 130px 110px, radial-gradient(circle at 20% 15%, #6a4fd6 0%, transparent 45%), linear-gradient(180deg, #2a1d6e 0%, #141a4a 60%, #0c1233 100%)',
      items: [['🪐', 4, 8, 96, '', 'spin', 40], ['🌙', 86, 6, 84, '', 'bob', 7], ['👽', 8, 84, 66, '', 'hop', 4], ['🚀', 0, 0, 72, 'fly', 'bob', 18], ['☄️', 0, 0, 64, 'shoot', '', 11],
        ['⭐', 50, 6, 36, '', 'twinkle', 3], ['✨', 92, 34, 46, '', 'twinkle', 2.6], ['⭐', 30, 58, 30, '', 'twinkle', 3.4], ['🌟', 62, 84, 52, '', 'twinkle', 2.8],
        ['✨', 40, 28, 34, '', 'twinkle', 3.1], ['⭐', 76, 50, 28, '', 'twinkle', 2.3], ['✨', 18, 30, 30, '', 'twinkle', 3.7]] },
    { id: 'jungle', bg: 'linear-gradient(180deg, #a8e66f 0%, #5cc35f 55%, #2e9b57 100%)',
      items: [['🌴', 2, 6, 110, '', 'sway', 6], ['🦜', 0, 16, 60, 'left', 'flap', 22], ['🐒', 90, 40, 80, '', 'hop', 3.5], ['🌺', 4, 50, 62, '', 'sway', 4.5],
        ['🦁', 82, 80, 86, '', 'bob', 6], ['🐘', 6, 80, 90, '', 'bob', 8], ['🍌', 50, 88, 56, '', 'wobble', 4], ['🌿', 64, 62, 60, '', 'sway', 5],
        ['🦋', 0, 34, 40, 'right', 'flap', 30], ['🦋', 0, 70, 34, 'left', 'flap', 36]] },
    { id: 'rainbow', bg: 'linear-gradient(160deg, #ffd1e8 0%, #fff1a8 35%, #c8f5c8 65%, #bfe6ff 100%)',
      items: [['🌈', 3, 6, 110, '', 'bob', 6], ['🦄', 84, 8, 86, '', 'hop', 3.2], ['🌸', 4, 52, 60, '', 'spin', 20], ['🍭', 84, 78, 72, '', 'wobble', 4],
        ['🎀', 50, 88, 56, '', 'sway', 4], ['💖', 20, 0, 34, 'up', 'wobble', 16], ['💖', 66, 0, 28, 'up', 'wobble', 21],
        ['✨', 46, 10, 40, '', 'twinkle', 2.8], ['⭐', 92, 42, 46, '', 'twinkle', 3.3], ['🌟', 10, 84, 54, '', 'twinkle', 2.5], ['✨', 70, 56, 34, '', 'twinkle', 3.6]] },
    { id: 'farm', bg: 'linear-gradient(180deg, #8fd6ff 0%, #cfefff 45%, #a6e07a 46%, #6fc24f 100%)',
      items: [['☀️', 86, 4, 96, '', 'spin', 60], ['☁️', 0, 8, 80, 'right', 'bob', 60], ['☁️', 0, 24, 60, 'right', 'bob', 75], ['🐔', 4, 12, 64, '', 'hop', 2.8],
        ['🌻', 90, 44, 70, '', 'sway', 5], ['🐄', 4, 60, 90, '', 'bob', 7], ['🚜', 0, 76, 84, 'left', 'scuttle', 42], ['🐑', 40, 84, 70, '', 'hop', 3.6],
        ['🐷', 10, 88, 64, '', 'wobble', 4], ['🦋', 0, 40, 36, 'right', 'flap', 28], ['🐝', 0, 54, 30, 'left', 'flap', 20]] },
  ];

  // Drawn landscapes behind each scene: plain vector shapes, a few KB in all, drawn once per open.
  const GROUND = (paths) => `<svg class="land land-ground" viewBox="0 0 1000 300" preserveAspectRatio="none" aria-hidden="true">${paths}</svg>`;
  const LANDS = {
    sky: GROUND(`<path d="M0 170 C150 90 320 110 470 160 C620 210 780 120 1000 140 V300 H0Z" fill="#b8ea9a"/>
      <path d="M0 220 C180 150 360 170 520 215 C680 260 840 180 1000 200 V300 H0Z" fill="#7fd16a"/>
      <path d="M0 265 C220 225 430 240 620 262 C780 280 900 250 1000 255 V300 H0Z" fill="#5bbf55"/>`),
    sea: `<svg class="land land-top" viewBox="0 0 1000 400" preserveAspectRatio="none" aria-hidden="true">
        <polygon points="80,0 190,0 330,400 140,400" fill="#fff" opacity="0.10"/><polygon points="420,0 500,0 640,400 470,400" fill="#fff" opacity="0.08"/>
        <polygon points="720,0 830,0 960,400 760,400" fill="#fff" opacity="0.10"/></svg>` +
      GROUND(`<path d="M0 200 C160 170 300 215 470 195 C650 175 820 220 1000 190 V300 H0Z" fill="#f3d9a0"/>
        <path d="M0 250 C200 225 380 262 560 245 C740 228 880 258 1000 248 V300 H0Z" fill="#e8c27c"/>`) +
      `<svg class="land weed weed-l" viewBox="0 0 80 220" aria-hidden="true"><path d="M40 220 C10 170 70 130 35 80 C10 45 50 20 40 0" stroke="#2fa36b" stroke-width="14" fill="none" stroke-linecap="round"/>
        <path d="M58 220 C75 180 45 150 64 110" stroke="#3cc07e" stroke-width="10" fill="none" stroke-linecap="round"/></svg>
      <svg class="land weed weed-r" viewBox="0 0 80 220" aria-hidden="true"><path d="M40 220 C70 175 12 140 42 92 C64 58 28 30 44 6" stroke="#2fa36b" stroke-width="14" fill="none" stroke-linecap="round"/>
        <path d="M20 220 C8 185 34 160 18 125" stroke="#3cc07e" stroke-width="10" fill="none" stroke-linecap="round"/></svg>`,
    space: GROUND(`<ellipse cx="500" cy="330" rx="760" ry="170" fill="#8e7cc3"/><ellipse cx="500" cy="340" rx="740" ry="150" fill="#a493d8"/>
      <ellipse cx="260" cy="230" rx="60" ry="14" fill="#8573bd"/><ellipse cx="640" cy="250" rx="90" ry="18" fill="#8573bd"/><ellipse cx="840" cy="225" rx="40" ry="10" fill="#8573bd"/>`),
    jungle: `<svg class="land land-top" viewBox="0 0 1000 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 H1000 V40 C900 70 820 30 720 55 C600 85 520 35 400 60 C280 85 180 40 0 70Z" fill="#2e8b4e" opacity="0.85"/>
        <path d="M150 50 C160 110 130 150 150 200" stroke="#2e7d43" stroke-width="6" fill="none"/><path d="M820 45 C810 100 845 130 828 180" stroke="#2e7d43" stroke-width="6" fill="none"/></svg>` +
      GROUND(`<path d="M0 190 C60 150 120 160 170 185 C230 140 300 150 350 180 C420 135 500 150 560 182 C630 140 700 150 760 185 C830 140 920 150 1000 175 V300 H0Z" fill="#3fae5c"/>
        <path d="M0 250 C120 215 260 230 400 250 C560 272 760 225 1000 245 V300 H0Z" fill="#2c8f49"/>`),
    rainbow: `<svg class="land land-arc" viewBox="0 0 400 200" aria-hidden="true">
        <g fill="none" stroke-width="16" opacity="0.35"><path d="M20 200 A180 180 0 0 1 380 200" stroke="#ff6b6b"/><path d="M36 200 A164 164 0 0 1 364 200" stroke="#ffa94d"/>
        <path d="M52 200 A148 148 0 0 1 348 200" stroke="#ffd43b"/><path d="M68 200 A132 132 0 0 1 332 200" stroke="#69db7c"/><path d="M84 200 A116 116 0 0 1 316 200" stroke="#4dabf7"/><path d="M100 200 A100 100 0 0 1 300 200" stroke="#b197fc"/></g></svg>` +
      GROUND(`<path d="M0 220 C50 170 120 175 160 210 C200 160 280 165 320 205 C370 160 450 165 490 208 C540 165 620 168 660 210 C710 160 790 168 830 205 C880 165 950 170 1000 200 V300 H0Z" fill="#fff" opacity="0.85"/>
        <path d="M0 262 C120 240 260 250 400 262 C560 276 760 245 1000 258 V300 H0Z" fill="#ffd6ec"/>`),
    farm: `<svg class="land barn" viewBox="0 0 160 130" aria-hidden="true"><polygon points="10,55 80,8 150,55" fill="#a83232"/><rect x="18" y="52" width="124" height="78" fill="#d64545"/>
        <rect x="58" y="78" width="44" height="52" fill="#fff4e0"/><path d="M58 78 L102 130 M102 78 L58 130" stroke="#d64545" stroke-width="6"/><rect x="66" y="34" width="28" height="18" fill="#fff4e0"/></svg>` +
      GROUND(`<path d="M0 140 C200 110 400 125 600 140 C780 152 900 130 1000 135 V300 H0Z" fill="#8fd16b"/>
        <g stroke="#a0703c" stroke-width="7"><path d="M0 172 H1000"/><path d="M0 196 H1000"/></g>
        <g fill="#b98146">${Array.from({ length: 21 }, (_, i) => `<rect x="${i * 50 - 4}" y="158" width="9" height="52"/>`).join('')}</g>
        <path d="M0 230 C220 212 470 228 700 236 C840 241 930 230 1000 232 V300 H0Z" fill="#5fb944"/>`),
  };
  const SCENE_KEY = 'familyRewards.scene';
  let sceneShownAt = 0;
  function pickScene() {
    let last = null;
    try { last = localStorage.getItem(SCENE_KEY); } catch (e) { /* private mode */ }
    const options = SCENES.filter((sc) => sc.id !== last);
    const scene = options[Math.floor(Math.random() * options.length)];
    try { localStorage.setItem(SCENE_KEY, scene.id); } catch (e) { /* ignore */ }
    const el = $('#scene');
    if (!el) return;
    el.dataset.scene = scene.id;
    el.style.background = scene.bg;
    el.innerHTML = (LANDS[scene.id] || '') + scene.items.map(([icon, x, y, size, travel, move, secs], i) => {
      // A little randomness so the same scene never looks quite the same twice.
      const dur = (secs * (0.85 + Math.random() * 0.3)).toFixed(1);
      // Travellers start part-way along their path, so the screen is never empty at the start.
      const lag = travel ? (-Math.random() * dur).toFixed(1) : (-Math.random() * 4).toFixed(1);
      const rest = Math.round(12 + Math.random() * 70); // where a traveller sits still if the device asks for less motion
      const style = `left:${x}%;top:${y}%;font-size:${size}px;--dur:${dur}s;--lag:${lag}s;--pop:${(i * 0.05).toFixed(2)}s;--rest:${rest}%`;
      return `<span class="scene-item${travel ? ` go-${travel}` : ''}" style="${style}"><span class="si${move ? ` mv-${move}` : ''}">${pic(icon)}</span></span>`;
    }).join('');
    sceneShownAt = Date.now();
  }

  function render() {
    const app = $('#app');
    // Redrawing replaces every button, so remember which one had the focus and give it back afterwards.
    const keyOf = (el) => [el.dataset.action, el.dataset.id, el.dataset.tab, el.dataset.panel, el.dataset.dir].join('|');
    const focused = document.activeElement && app.contains(document.activeElement) && document.activeElement.closest('[data-action]');
    const focusKey = focused ? keyOf(focused) : null;
    document.body.className = `screen-${view.screen}` + ($('#modal-root').children.length ? ' modal-open' : '');
    if (!state.pin) {
      app.innerHTML = renderWelcome();
    } else if (view.screen === 'parent' && parentUnlocked) {
      app.innerHTML = renderParent();
    } else if (view.screen === 'kid' && kidById(view.kidId)) {
      app.innerHTML = renderKid(kidById(view.kidId));
    } else {
      view.screen = 'home';
      document.body.className = 'screen-home' + ($('#modal-root').children.length ? ' modal-open' : '');
      app.innerHTML = renderHome();
    }
    if (focusKey) { const el = [...app.querySelectorAll('[data-action]')].find((x) => keyOf(x) === focusKey); if (el) el.focus({ preventScroll: true }); }
    // Kids' screens get the colourful scene; grown-up mode and setup keep the calm background.
    document.documentElement.classList.toggle('scene-on', !!state.pin && (view.screen === 'home' || view.screen === 'kid'));
  }

  function renderWelcome() {
    return `
      <section class="welcome">
        <div class="welcome-icon">⭐</div>
        <h1>Family Rewards</h1>
        <p>Jobs, kindness and rewards. Everything stays on this device.</p>
        <p>First, choose a grown-up PIN. Kids won’t be able to change stars without it.</p>
        <div class="actions" style="justify-content:center">
          <button class="btn btn-primary btn-big" data-action="setup">🔒 Choose a PIN</button>
        </div>
        <p class="muted small">Moving to a new device?</p>
        <button class="btn btn-soft" data-action="importBackup">📂 Restore from a backup</button>
      </section>`;
  }

  function renderHome() {
    const kids = state.kids.map((k) => {
      const p = pendingFor(k.id).length;
      const s = streak(k.id);
      const fresh = unseenStars(k.id);
      return `
        <button class="kid-tile" style="--kid:${esc(k.color)}" data-action="openKid" data-id="${esc(k.id)}" aria-label="${esc(k.name)}, ${starCount(shownBalance(k.id))}${fresh > 0 ? `, ${fresh} new` : ''}${p ? `, ${p} waiting` : ''}">
          <span class="kid-avatar">${pic(k.avatar)}</span>
          <span class="kid-name">${esc(k.name)}</span>
          <span class="kid-meta"><span class="pill">⭐ ${shownBalance(k.id)}</span>${fresh > 0 ? `<span class="pill pill-new">🎁 +${fresh}</span>` : ''}${s ? `<span class="pill">🔥 ${s}</span>` : ''}${p ? `<span class="pill pill-wait">⏳ ${p}</span>` : ''}</span>
        </button>`;
    }).join('');
    return `
      <header class="topbar">
        <div class="brand">⭐ Family Rewards</div>
        <button class="btn btn-soft" data-action="openParent" aria-label="Grown-ups">🔒 Grown-ups</button>
      </header>
      ${state.kids.length ? `<section class="kid-picker">${kids}</section>` : `
        <section class="empty"><div class="empty-icon">👋</div><p>Ask a grown-up to add the kids.</p>
        <button class="btn btn-primary" data-action="openParent">🔒 Grown-ups</button></section>`}`;
  }

  function renderKid(kid) {
    const pending = pendingFor(kid.id);
    let body = '';
    if (view.kidPanel === 'shop') body = renderShop(kid);
    else if (view.kidPanel === 'week') body = renderKidWeek(kid);
    else body = renderTaskGrid(kid);
    const s = streak(kid.id);
    const ready = readyCount(kid);
    return `
      <div class="kid-view ${kidClass(kid)}" style="--kid:${esc(kid.color)}">
        <header class="topbar kid-top">
          <button class="btn btn-icon" data-action="home" aria-label="Home">🏠</button>
          <div class="kid-id"><span class="kid-avatar-sm">${pic(kid.avatar)}</span><span class="kid-name-sm">${lbl(esc(kid.name), esc(kid.name))}</span></div>
          ${progressHtml(kid)}
          <div class="kid-stats">
            <span class="stat" role="img" aria-label="${starCount(shownBalance(kid.id))}">⭐ <b data-bal>${shownBalance(kid.id)}</b></span>
            <span class="stat ${s ? '' : 'stat-dim'}" role="img" aria-label="${s} ${s === 1 ? 'day' : 'days'} in a row">🔥 <b>${s}</b></span>
          </div>
        </header>
        <nav class="kid-tabs" role="tablist">
          ${kidTab('tasks', '🧹', 'Jobs', 'jobs')}${kidTab('shop', '🎁', 'Rewards', 'rewards', ready)}${kidTab('week', '📅', 'My week', 'week')}
        </nav>
        <section class="kid-body">${body}</section>
        ${pending.length ? `
          <div class="wait-bar">
            <span class="wait-text">⏳ ${pending.map((c) => pic(taskById(c.taskId)?.icon || '⭐')).join(' ')}<span class="lbl"> waiting for a grown-up</span></span>
            <button class="btn btn-primary" data-action="kidApprove" aria-label="Grown-up check">🔒 <span class="lbl">Grown-up</span><span class="pic-only">✓</span></button>
          </div>` : ''}
      </div>`;
  }
  function kidTab(id, icon, label, word, ready = 0) {
    return `<button class="kid-tab ${view.kidPanel === id ? 'active' : ''}" role="tab" aria-selected="${view.kidPanel === id}" data-action="kidPanel" data-panel="${id}" aria-label="${label}${ready ? `, ${ready} ready` : ''}">${icon} ${lbl(label, word)}${ready ? `<span class="ready">${ready}<span class="lbl"> ready</span></span>` : ''}</button>`;
  }

  function renderTaskGrid(kid) {
    const tasks = state.tasks.filter((t) => forKid(t, kid));
    if (!tasks.length) return `<div class="empty"><div class="empty-icon">🧹</div><p class="lbl">No jobs yet. Ask a grown-up to add some.</p></div>`;
    const pendingIds = new Set(pendingFor(kid.id).map((c) => c.taskId));
    const card = (t) => {
      const waiting = pendingIds.has(t.id);
      const done = doneToday(kid.id, t.id);
      const again = !waiting && !done && retryToday(kid.id, t.id);
      const mark = waiting ? ['is-pending', '<span class="badge">⏳</span>', 'waiting for a grown-up']
        : done ? ['is-done', `<span class="badge done-mark">✓${done > 1 ? `<small>${done}</small>` : ''}</span>`, 'done today']
          : again ? ['is-again', '<span class="badge">🔁</span>', 'try again'] : ['', '', ''];
      return `
      <button class="card task-card ${mark[0]}" data-action="claim" data-id="${esc(t.id)}" aria-label="${esc(t.title)}, ${starCount(t.points)}${mark[2] ? `, ${mark[2]}` : ''}">
        <span class="card-icon">${pic(t.icon)}</span>
        <span class="card-title">${lbl(esc(t.title), esc(shortWord(t)))}</span>
        ${starsHtml(t.points)}
        ${mark[1]}
      </button>`;
    };
    const group = (kind, icon, label) => {
      const list = tasks.filter((t) => t.kind === kind);
      if (!list.length) return '';
      // The first group sits right under the Jobs tab, so it doesn't need to say "Jobs" again.
      const title = kind === 'chore' ? `<h2 class="sr-only">${label}</h2>` : `<h2 class="group-title">${icon} ${lbl(label, 'kind')}</h2>`;
      return `${title}<div class="grid">${list.map(card).join('')}</div>`;
    };
    return group('chore', '🧹', 'Jobs') + group('behaviour', '💛', 'Kind and helpful');
  }

  function renderShop(kid) {
    const bal = balance(kid.id);
    const list = state.rewards.filter((r) => forKid(r, kid)).sort((a, b) => a.cost - b.cost);
    if (!list.length) return `<div class="empty"><div class="empty-icon">🎁</div><p class="lbl">No rewards yet. Ask a grown-up to add some.</p></div>`;
    return `<div class="grid">${list.map((r) => {
      const can = bal >= r.cost;
      const pct = Math.min(100, Math.round((bal / r.cost) * 100));
      return `
        <button class="card reward-card ${can ? 'can' : 'cant'}" data-action="reward" data-id="${esc(r.id)}" aria-label="${esc(r.title)}, ${starCount(r.cost)}${can ? ', ready' : ''}${r.id === kid.goalId ? ', saving for this' : ''}">
          <span class="card-icon">${pic(r.icon)}</span>
          <span class="card-title">${lbl(esc(r.title), esc(shortWord(r)))}</span>
          <span class="price">⭐ ${r.cost}</span>
          ${can ? '' : `<span class="mini-bar"><span style="width:${pct}%"></span></span>`}
          ${r.id === kid.goalId ? '<span class="badge">🎯</span>' : ''}
        </button>`;
    }).join('')}</div>`;
  }


  /** Bar chart of stars earned in each of the last few weeks, newest on the right. */
  function weeklyChart(kid, weeks) {
    const thisWeek = weekStart(Date.now());
    const data = Array.from({ length: weeks }, (_, i) => {
      const from = addDays(thisWeek, -7 * (weeks - 1 - i));
      const to = addDays(from, 7);
      const earned = state.ledger.filter((e) => e.kidId === kid.id && e.type === 'earn' && e.doneAt >= from && e.doneAt < to);
      return { from, stars: earned.reduce((n, e) => n + e.points, 0), jobs: earned.length, now: from === thisWeek };
    });
    const max = Math.max(1, ...data.map((d) => d.stars));
    return `<div class="wchart" style="--kid:${esc(kid.color)}" role="img" aria-label="Stars each week for ${esc(kid.name)}">${data.map((d) => `
      <div class="wcol ${d.now ? 'now' : ''}">
        <span class="wnum">${d.stars}</span>
        <span class="wtrack"><span class="wfill" style="height:${Math.round((d.stars / max) * 100)}%"></span></span>
        <span class="wlab">${d.now ? 'Now' : fmtDate(d.from, { day: 'numeric', month: 'short' })}</span>
        <span class="wjobs lbl">${d.jobs} ${d.jobs === 1 ? 'job' : 'jobs'}</span>
      </div>`).join('')}</div>`;
  }

  function renderKidWeek(kid) {
    const start = weekStart(Date.now());
    const today = dayKey(Date.now());
    const days = Array.from({ length: 7 }, (_, i) => {
      const from = addDays(start, i);
      const to = addDays(start, i + 1);
      const n = earnedBetween(kid.id, from, to);
      const letter = new Date(from).toLocaleDateString(undefined, { weekday: 'narrow' });
      return `<div class="day ${dayKey(from) === today ? 'today' : ''} ${n ? 'has' : ''}"><span class="day-letter">${letter}</span><span class="day-star">${n ? '⭐' : '·'}</span><b>${n || ''}</b></div>`;
    }).join('');
    const total = earnedBetween(kid.id, start, addDays(start, 7));
    return `<div class="week-strip">${days}</div>
      <p class="week-total">⭐ ${total}<span class="lbl"> ${total === 1 ? 'star' : 'stars'} this week</span></p>
      <p class="week-total">🔥 ${streak(kid.id)}<span class="lbl"> ${streak(kid.id) === 1 ? 'day' : 'days'} in a row</span></p>
      <h2 class="group-title">📊<span class="lbl"> Past weeks</span></h2>
      ${weeklyChart(kid, 6)}`;
  }

  // ---------- parent mode ----------
  const PARENT_TABS = [
    ['approvals', '✅', 'Approvals'], ['kids', '🧒', 'Kids'], ['tasks', '🧹', 'Jobs'], ['rewards', '🎁', 'Rewards'],
    ['points', '⭐', 'Stars'], ['history', '📅', 'History'], ['settings', '⚙️', 'Settings']
  ];

  function renderParent() {
    const waiting = state.claims.length;
    const tabs = PARENT_TABS.map(([id, icon, label]) =>
      `<button class="ptab ${view.parentTab === id || (id === 'settings' && view.parentTab === 'help') ? 'active' : ''}" data-action="parentTab" data-tab="${id}"${view.parentTab === id ? ' aria-current="page"' : ''}><span class="ptab-icon">${icon}</span><span>${label}</span>${id === 'approvals' && waiting ? `<span class="count">${waiting}</span>` : ''}</button>`).join('');
    let body = '';
    switch (view.parentTab) {
      case 'kids': body = renderParentKids(); break;
      case 'tasks': body = renderParentTasks(); break;
      case 'rewards': body = renderParentRewards(); break;
      case 'points': body = renderParentPoints(); break;
      case 'history': body = renderParentHistory(); break;
      case 'settings': body = renderParentSettings(); break;
      case 'help': body = renderParentHelp(); break;
      default: body = renderParentApprovals();
    }
    const overdue = backupOverdue();
    return `
      <div class="parent-view">
        <header class="topbar parent-top">
          <div class="brand">🔓 Grown-ups</div>
          <button class="btn btn-soft" data-action="lockParent">🔒 Lock</button>
        </header>
        <div class="backup-line ${overdue ? 'overdue' : ''}" data-testid="backup-line">
          <span>💾 ${lastBackupText()}${overdue ? ' · It’s a good time to save a backup.' : ''}</span>
          ${overdue ? '<button class="btn btn-small" data-action="exportBackup">Export backup</button>' : ''}
        </div>
        <nav class="ptabs">${tabs}</nav>
        <section class="pbody">${body}</section>
      </div>`;
  }

  function claimRow(c) {
    const kid = kidById(c.kidId);
    const t = taskById(c.taskId);
    if (!kid || !t) return '';
    return `
      <div class="row row-claim">
        <span class="row-icon">${pic(kid.avatar)}</span><span class="row-icon">${pic(t.icon)}</span>
        <span class="row-main"><b>${esc(t.title)}</b><small>${esc(kid.name)} · ${fmtDate(c.ts, { weekday: 'short', day: 'numeric', month: 'short' })} ${fmtTime(c.ts)}</small></span>
        <span class="row-pts">+${t.points}</span>
        <span class="row-acts">
          <button class="btn btn-soft btn-decline" data-action="reject" data-id="${esc(c.id)}" aria-label="Not yet: ${esc(t.title)}">Not yet</button>
          <button class="btn btn-ok" data-action="approve" data-id="${esc(c.id)}" aria-label="Approve ${esc(t.title)}">✓ Approve</button></span>
      </div>`;
  }

  function renderParentApprovals() {
    cleanOrphanClaims();
    if (!state.kids.length) return setupHint();
    if (!state.claims.length) return `<div class="empty"><div class="empty-icon">🎉</div><p>Nothing waiting for approval.</p></div>`;
    return `<div class="list">${state.claims.slice().sort((a, b) => a.ts - b.ts).map(claimRow).join('')}</div>
      <div class="actions"><button class="btn btn-primary" data-action="approveAll">✓ Approve all (${state.claims.length})</button></div>`;
  }

  function setupHint() {
    return `<div class="hint"><h3>Getting started</h3>
      <ol><li>Add each child on the <b>Kids</b> tab. Their names stay on this device.</li>
      <li>Add jobs, and kind and helpful things, on the <b>Jobs</b> tab, or use the starter ideas.</li>
      <li>Add rewards with star prices on the <b>Rewards</b> tab.</li>
      <li>Tap <b>Lock</b> and hand the iPad over.</li></ol></div>`;
  }

  function kidScope(item) {
    if (!item.kidIds.length) return 'Everyone';
    return item.kidIds.map((id) => kidById(id)).filter(Boolean).map((k) => pic(k.avatar) + ' ' + esc(k.name)).join(', ') || 'Everyone';
  }

  function renderParentKids() {
    const rows = state.kids.map((k) => `
      <div class="row" style="--kid:${esc(k.color)}">
        <span class="row-icon kid-dot">${pic(k.avatar)}</span>
        <span class="row-main"><b>${esc(k.name)}</b><small>⭐ ${balance(k.id)} · ${{ none: 'Pictures only', short: 'Pictures and one short word', all: 'Pictures and words' }[k.words]}</small></span>
        <button class="btn btn-soft" data-action="editKid" data-id="${esc(k.id)}" aria-label="Edit ${esc(k.name)}">Edit</button>
      </div>`).join('');
    return `${state.kids.length ? '' : setupHint()}
      <div class="list">${rows}</div>
      <div class="actions"><button class="btn btn-primary" data-action="editKid">➕ Add a child</button></div>`;
  }

  function renderParentTasks() {
    const section = (kind, title) => {
      const list = state.tasks.filter((t) => t.kind === kind);
      return `<h3 class="ph">${title}</h3><div class="list">${list.map((t) => `
        <div class="row"><span class="row-icon">${pic(t.icon)}</span>
          <span class="row-main"><b>${esc(t.title)}</b><small>${kidScope(t)} · ${t.once ? 'Once a day' : 'Any number of times'}</small></span>
          <span class="row-pts">⭐ ${t.points}</span>
          <button class="btn btn-soft" data-action="editTask" data-id="${esc(t.id)}" aria-label="Edit ${esc(t.title)}">Edit</button></div>`).join('') || '<p class="muted">None yet.</p>'}</div>`;
    };
    const many = state.tasks.filter((t) => t.kind === 'chore' && !t.once).length;
    return `${section('chore', '🧹 Jobs')}
      <div class="actions"><button class="btn btn-primary" data-action="editTask" data-kind="chore">➕ Add a job</button>
      ${many > 1 ? `<button class="btn btn-soft" data-action="allOnce">Make all jobs once a day</button>` : ''}</div>
      ${section('behaviour', '💛 Kind and helpful')}
      <div class="actions"><button class="btn btn-primary" data-action="editTask" data-kind="behaviour">➕ Add something kind</button></div>
      <div class="actions"><button class="btn btn-soft" data-action="starter" data-what="tasks">✨ Add starter ideas</button></div>`;
  }

  function renderParentRewards() {
    const list = state.rewards.slice().sort((a, b) => a.cost - b.cost);
    return `<h3 class="ph">🎁 Rewards shop</h3>
      <p class="muted">Kids can look at rewards any time. Swapping stars for a reward always needs your PIN. Nothing here costs real money.</p>
      <div class="list">${list.map((r) => `
        <div class="row"><span class="row-icon">${pic(r.icon)}</span>
          <span class="row-main"><b>${esc(r.title)}</b><small>${kidScope(r)}</small></span>
          <span class="row-pts">⭐ ${r.cost}</span>
          <button class="btn btn-soft" data-action="editReward" data-id="${esc(r.id)}" aria-label="Edit ${esc(r.title)}">Edit</button></div>`).join('') || '<p class="muted">None yet.</p>'}</div>
      <div class="actions"><button class="btn btn-primary" data-action="editReward">➕ Add reward</button>
      <button class="btn btn-soft" data-action="starter" data-what="rewards">✨ Add starter ideas</button></div>`;
  }

  function renderParentPoints() {
    if (!state.kids.length) return setupHint();
    if (!kidById(view.adjustKid)) view.adjustKid = state.kids[0].id;
    const kid = kidById(view.adjustKid);
    const picker = state.kids.map((k) => `
      <button class="chip ${k.id === kid.id ? 'active' : ''}" style="--kid:${esc(k.color)}" data-action="adjustKid" data-id="${esc(k.id)}">${pic(k.avatar)} ${esc(k.name)}</button>`).join('');
    return `<h3 class="ph">⭐ Add or take off stars</h3>
      <div class="chips">${picker}</div>
      <p class="big-balance">${pic(kid.avatar)} ⭐ <b data-testid="adjust-balance">${balance(kid.id)}</b></p>
      <form class="adjust-form" data-form="adjust">
        <label class="field"><span>How many stars</span>
          <span class="stepper"><button type="button" class="btn btn-soft" data-step="-1" aria-label="Less">−</button>
          <input type="number" name="amount" min="1" max="1000" value="${esc(view.adjust.amount)}" inputmode="numeric">
          <button type="button" class="btn btn-soft" data-step="1" aria-label="More">+</button></span></label>
        <label class="field"><span>Reason (optional)</span><input type="text" name="reason" maxlength="60" value="${esc(view.adjust.reason)}" placeholder="e.g. Helped with the shopping"></label>
        <div class="actions">
          <button type="submit" class="btn btn-no" name="dir" value="minus">➖ Take off</button>
          <button type="submit" class="btn btn-ok" name="dir" value="plus">➕ Add bonus</button>
        </div>
      </form>`;
  }

  function renderParentHistory() {
    const from = view.week;
    const to = addDays(from, 7);
    const entries = state.ledger.filter((e) => e.ts >= from && e.ts < to).sort((a, b) => b.ts - a.ts);
    const isThisWeek = from === weekStart(Date.now());
    const summary = state.kids.map((k) => {
      const mine = entries.filter((e) => e.kidId === k.id);
      const earned = mine.filter((e) => e.type === 'earn').reduce((s, e) => s + e.points, 0);
      const spent = -mine.filter((e) => e.type === 'redeem').reduce((s, e) => s + e.points, 0);
      const adj = mine.filter((e) => e.type === 'adjust').reduce((s, e) => s + e.points, 0);
      return `<div class="sum-card" style="--kid:${esc(k.color)}"><div class="sum-head">${pic(k.avatar)} ${esc(k.name)}</div>
        <div class="sum-nums"><span>Earned <b>+${earned}</b></span><span>Spent <b>−${spent}</b></span><span>Adjusted <b>${adj > 0 ? '+' : ''}${adj}</b></span></div></div>`;
    }).join('');
    let lastDay = '';
    const rows = entries.map((e) => {
      const kid = kidById(e.kidId);
      const dk = dayKey(e.ts);
      const head = dk !== lastDay ? `<h4 class="day-head">${fmtDate(e.ts, { weekday: 'long', day: 'numeric', month: 'short' })}</h4>` : '';
      lastDay = dk;
      const typeLabel = e.type === 'earn' ? 'Approved' : e.type === 'redeem' ? 'Reward' : (e.points < 0 ? 'Taken off' : 'Bonus');
      return `${head}<div class="row row-hist">
        <span class="row-icon">${kid ? pic(kid.avatar) : '❔'}</span><span class="row-icon">${pic(e.icon || '⭐')}</span>
        <span class="row-main"><b>${esc(e.label || typeLabel)}</b><small>${typeLabel} · ${kid ? esc(kid.name) : 'Removed child'} · ${fmtTime(e.ts)}</small></span>
        <span class="row-pts ${e.points < 0 ? 'neg' : ''}">${e.points > 0 ? '+' : ''}${e.points}</span>
        <button class="btn btn-soft btn-small" data-action="undo" data-id="${esc(e.id)}" aria-label="Undo ${esc(e.label || typeLabel)}">↩︎ Undo</button></div>`;
    }).join('');
    return `<div class="week-nav">
        <button class="btn btn-soft" data-action="week" data-dir="-1" aria-label="Previous week">◀</button>
        <span class="week-label">${isThisWeek ? 'This week' : 'Week of'} · ${fmtDate(from, { day: 'numeric', month: 'short' })} to ${fmtDate(addDays(from, 6), { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        <button class="btn btn-soft" data-action="week" data-dir="1" ${isThisWeek ? 'disabled' : ''} aria-label="Next week">▶</button>
      </div>
      <div class="sum-grid">${summary}</div>
      ${state.kids.length ? `<h3 class="ph">📊 Stars each week</h3><div class="wgrid">${state.kids.map((k) => `<div class="sum-card wcard" style="--kid:${esc(k.color)}"><div class="sum-head">${pic(k.avatar)} ${esc(k.name)}</div>${weeklyChart(k, 8)}</div>`).join('')}</div>` : ''}
      <h3 class="ph">📝 What happened</h3>
      <div class="list">${rows || '<p class="muted">Nothing happened this week.</p>'}</div>`;
  }

  function renderParentSettings() {
    return `<h3 class="ph">📖 Help</h3>
      <div class="actions"><button class="btn btn-primary" data-action="parentTab" data-tab="help">📖 How to use Family Rewards</button></div>
      <h3 class="ph">💾 Backup</h3>
      <p data-testid="settings-last-backup"><b>${lastBackupText()}</b></p>
      <p class="muted">Everything lives only on this device. A backup file keeps your kids, jobs, rewards, history and PIN safe if the iPad is reset or replaced. Keep it somewhere private, like iCloud Drive or Google Drive.</p>
      <div class="actions">
        <button class="btn btn-primary" data-action="exportBackup">💾 Export backup</button>
        <button class="btn btn-soft" data-action="importBackup">📂 Import backup</button>
      </div>
      <h3 class="ph">🔔 Celebration sound</h3>
      <p class="muted">A short chime when a child’s new stars arrive, or a reward is unlocked.</p>
      <div class="actions"><button class="btn ${state.settings.sound ? 'btn-primary' : 'btn-soft'}" data-action="toggleSound" data-testid="sound-toggle" aria-pressed="${state.settings.sound}">${state.settings.sound ? '🔔 Sound is on' : '🔕 Sound is off'}</button></div>
      <h3 class="ph">🔒 PIN</h3>
      <div class="actions"><button class="btn btn-soft" data-action="changePin">Change PIN</button></div>
      <p class="muted" data-testid="recovery-line">${state.recovery ? `Recovery question: <b>${esc(state.recovery.question)}</b>` : 'No recovery question yet. Without one, a forgotten PIN means erasing the app or restoring a backup.'}</p>
      <div class="actions"><button class="btn btn-soft" data-action="editRecovery">🔑 ${state.recovery ? 'Change recovery question' : 'Set a recovery question'}</button></div>
      <h3 class="ph">🧹 Erase</h3>
      <p class="muted">Removes everything from this device, including the PIN. Export a backup first if you might want it back.</p>
      <div class="actions"><button class="btn btn-danger" data-action="eraseAll">Erase everything</button></div>
      <p class="muted small">Family Rewards ${APP_VERSION} · ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'Ready to work offline' : 'Offline mode starts after the next launch'}</p>`;
  }


  function renderParentHelp() {
    const sec = (icon, title, body, open = false) => `<details class="help-sec" ${open ? 'open' : ''}><summary><span class="help-icon">${icon}</span>${title}</summary><div class="help-body">${body}</div></details>`;
    return `<div class="help">
      <div class="help-top">
        <button class="btn btn-soft" data-action="parentTab" data-tab="settings">◀ Settings</button>
        <h3 class="ph">📖 How to use Family Rewards</h3>
      </div>
      <p class="muted">A quick guide for grown-ups. Tap a topic to open it.</p>
      ${sec('🚀', 'Quick start', `<ol>
        <li>On <b>Kids</b>, add each child with a picture and colour.</li>
        <li>On <b>Jobs</b>, add jobs, and kind and helpful things, with stars, or tap <b>Add starter ideas</b>.</li>
        <li>On <b>Rewards</b>, add rewards with a star price.</li>
        <li>Tap <b>Lock</b>, then hand over the iPad. Kids tap their own picture to start.</li></ol>`, true)}
      ${sec('🧒', 'Kids, and how many words they see', `<ul>
        <li>Each child gets a name, a picture and a colour. Their name stays on this device.</li>
        <li><b>Words on their screens</b> has three settings. <b>Pictures only</b> is for a child who can’t read yet. <b>One short word</b> adds a big, simple word under each picture for a child who is starting to read. You can set the word yourself when you edit a job or reward.</li>
        <li>For a picture that isn’t in the grid, type any emoji in the box under it. Tapping a picture in the grid clears the box, and the big preview shows what will be saved.</li>
        <li>Removing a child also removes their stars and history, and any jobs or rewards set only for them.</li></ul>`)}
      ${sec('🧹', 'Jobs, and kind and helpful things', `<ul>
        <li><b>Jobs</b> are things like making the bed. <b>Kind and helpful</b> is for things like sharing or good listening.</li>
        <li><b>How often?</b> sets whether something can be done once a day or any number of times. New jobs start as once a day. Jobs from before version 1.3 stay at any number of times until you change them, one by one or with <b>Make all jobs once a day</b>.</li>
        <li>Each one is worth 1 to 100 stars. Small numbers (1 to 5) show as rows of stars, which is easier for little ones to count.</li>
        <li>Use <b>Who is it for?</b> to show an item to only one child, for example harder jobs for an older child.</li>
        <li>Deleting a job keeps any stars already earned from it.</li></ul>`)}
      ${sec('✅', 'Claiming and approving', `<ul>
        <li>A child taps a job and then 👍 to say they did it. It shows ⏳ until a grown-up checks it.</li>
        <li>Approve from the child’s screen with the 🔒 button at the bottom, or from the <b>Approvals</b> tab. Both need the PIN.</li>
        <li><b>Approve</b> gives the stars. The child sees them arrive, with confetti, the next time they open their screen, or straight away if you approve on their screen.</li>
        <li><b>Not yet</b> gives no stars, and the child sees a small 🔁 on that job for the rest of the day. Tapped it by mistake? <b>Undo</b> shows for a few seconds.</li>
        <li>An approved job shows a green ✓ until the end of the day.</li>
        <li>When new stars mean a child can now afford a reward, they get a bigger celebration with that reward’s picture.</li>
        <li>Turn on <b>Celebration sound</b> in Settings for a short chime too. It follows the iPad’s volume and silent switch.</li>
        <li>A child can have only one claim waiting for each job.</li>
        <li>Tapped a job by mistake? While it still shows ⏳, the child can tap it again and choose ↩️ to take it back. No PIN is needed, because no stars change.</li></ul>`)}
      ${sec('🎁', 'Rewards shop', `<ul>
        <li>Kids can look at the rewards any time. The number on the Rewards tab is how many they can have now, and those have a gold edge.</li>
        <li>To save for something, a child taps a reward they can’t afford yet and then 🎯. The bar at the top follows that reward until they get it.</li>
        <li>When they have enough stars, they tap the reward, then a grown-up enters the PIN and confirms. The stars are taken off.</li>
        <li>Nothing in the app costs real money, and kids can’t swap stars without the PIN.</li></ul>`)}
      ${sec('⭐', 'Adding or taking off stars', `<ul>
        <li>On <b>Stars</b>, pick a child, choose how many stars and add a reason if you like.</li>
        <li><b>Add bonus</b> gives extra stars. <b>Take off</b> removes stars and asks you to confirm.</li>
        <li>Stars can’t go below zero. Taking off stars is only possible in grown-up mode.</li></ul>`)}
      ${sec('🔥', 'Streaks and the week', `<ul>
        <li>The 🔥 number is how many days in a row the child has had at least one thing approved. It goes by the day they claimed it, so approving later in the evening still counts.</li>
        <li>A streak stays alive until the end of today, so a child doesn’t lose it first thing in the morning.</li>
        <li>The 📅 tab on a child’s screen shows the stars they earned each day this week.</li></ul>`)}
      ${sec('📅', 'History and undo', `<ul>
        <li><b>History</b> shows each week from Monday to Sunday: what each child earned, spent and had adjusted, and every entry.</li>
        <li><b>Stars each week</b> at the top of History is a bar chart of the last 8 weeks for each child, with how many jobs were approved. Kids see their last 6 weeks under 📅 on their own screen.</li>
        <li>Use ◀ and ▶ to see earlier weeks.</li>
        <li><b>Undo</b> removes one entry and updates that child’s stars. Use it if something was approved by mistake.</li></ul>`)}
      ${sec('💾', 'Backups and moving to a new device', `<ul>
        <li>Everything is saved only on this device. A backup is a single file with all kids, jobs, rewards, history and the PIN.</li>
        <li><b>Export backup</b> in Settings. On iPad, choose <b>Save to Files</b> (for example to iCloud Drive). The file is named with today’s date.</li>
        <li>The top of grown-up mode shows when you last backed up, and reminds you after 7 days. Where the file downloads instead of using the Share menu, the app asks whether it saved and only counts it if you say yes.</li>
        <li><b>Import backup</b> replaces everything on this device with the file, including the PIN. It always asks first.</li>
        <li>On a new device, open the app and tap <b>Restore from a backup</b> on the first screen.</li>
        <li>Keep backup files private, because they include the kids’ names.</li></ul>`)}
      ${sec('🔒', 'PIN and safety', `<ul>
        <li>The PIN protects grown-up mode, approvals, rewards and taking off stars. It’s stored only as a scrambled code (a hash), never as the number itself.</li>
        <li>After 5 wrong tries the PIN pad pauses for 30 seconds, and longer after more wrong tries.</li>
        <li>Grown-up mode locks by itself after 3 minutes without a tap, or when you leave the app. If a form was open, it comes back when you unlock, for up to 30 minutes.</li>
        <li>The pad checks your PIN as soon as the last number is in.</li>
        <li>To change the PIN, use <b>Change PIN</b> in Settings.</li>
        <li>Set a <b>recovery question</b> in Settings. If the PIN is forgotten, tap <b>Forgot PIN?</b> on the PIN pad, answer it and choose a new PIN. Pick a question the kids can’t answer. Wrong answers count as wrong PIN tries.</li>
        <li>There’s no PIN reset, so kids can’t get around it. Write the PIN down somewhere the kids won’t find it. A backup brings back the PIN it was saved with.</li>
        <li>With no recovery question, a lost PIN means starting fresh: remove the app from the home screen and add it again from the browser.</li></ul>`)}
      ${sec('📲', 'Installing, offline and updates', `<ul>
        <li>On iPad, open the link in Safari, tap Share, then <b>Add to Home Screen</b>. Always use the home-screen icon, because Safari tabs keep separate data.</li>
        <li>On Android, open the link in Chrome and choose <b>Install app</b> or <b>Add to Home screen</b>.</li>
        <li>The app works without internet once it has been opened.</li>
        <li>To get a new version, close the app fully and open it again. The version number is at the bottom of Settings.</li></ul>`)}
      <div class="actions"><button class="btn btn-soft" data-action="parentTab" data-tab="settings">◀ Back to Settings</button></div>
    </div>`;
  }

  function cleanOrphanClaims() {
    const before = state.claims.length;
    state.claims = state.claims.filter((c) => kidById(c.kidId) && taskById(c.taskId));
    if (state.claims.length !== before) save();
  }

  // ---------- modals ----------
  function openModal(html, { dismissable = true, cls = '' } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true" tabindex="-1">${html}</div>`;
    const box = wrap.firstElementChild;
    // The dialog is named after its own title, even when pictures-only mode hides the words.
    const title = $('h2, .pin-title', box);
    if (title) { title.id = title.id || 'dlg-' + uid(); box.setAttribute('aria-labelledby', title.id); }
    if (!$('#modal-root').children.length) opener = document.activeElement && document.activeElement !== document.body ? document.activeElement : lastTapped;
    $('#modal-root').appendChild(wrap);
    document.body.classList.add('modal-open');
    syncModals();
    box.focus({ preventScroll: true });
    if (dismissable) wrap.addEventListener('click', (e) => { if (e.target === wrap) wrap.remove(); });
    return wrap;
  }
  // Only the top dialog can be reached by touch, keyboard or screen reader. When the last one closes, the focus goes back
  // to the button that opened it (or its redrawn copy).
  let opener = null;
  let lastTapped = null; // iPads don't focus a button when it's tapped, so remember it here
  document.addEventListener('click', (e) => { const b = e.target.closest('#app [data-action]'); if (b) lastTapped = b; }, true);
  function syncModals() {
    const open = [...$('#modal-root').children];
    $('#app').inert = open.length > 0;
    open.forEach((m, i) => { m.inert = i < open.length - 1; });
    return open;
  }
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const top = $('#modal-root').lastElementChild;
    if (!top || $('.pin', top)) return; // the PIN pad has its own keys
    const out = $('[data-r="0"], [data-m="cancel"], [data-m="close"]', top) || $('[data-r="1"]', top);
    if (out) out.click();
  });
  const closeAllModals = () => { $('#modal-root').innerHTML = ''; };
  // Unlock page scrolling once the last modal is gone, however it was closed.
  new MutationObserver((changes) => {
    const open = syncModals();
    document.body.classList.toggle('modal-open', open.length > 0);
    if (!changes.some((c) => c.removedNodes.length)) return;
    if (open.length) { open[open.length - 1].firstElementChild.focus({ preventScroll: true }); return; }
    if (!opener) return;
    const d = opener.dataset || {};
    const back = opener.isConnected ? opener : [...document.querySelectorAll('#app [data-action]')].find((x) => x.dataset.action === d.action && x.dataset.id === d.id);
    opener = null;
    if (back && back.focus && back !== document.body) back.focus({ preventScroll: true });
  }).observe(document.getElementById('modal-root'), { childList: true });
  // Size modals to the part of the screen above the on-screen keyboard (iPad Safari doesn't do this itself).
  function fitViewport() {
    const vv = window.visualViewport;
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    document.documentElement.style.setProperty('--vvh', h + 'px');
    document.documentElement.style.setProperty('--vvt', top + 'px');
    // When the keyboard opens, keep the box being typed in visible.
    const el = document.activeElement;
    if (el && el.closest && el.closest('.modal') && el.matches('input[type=text], input[type=number]')) {
      clearTimeout(fitViewport.t);
      fitViewport.t = setTimeout(() => el.scrollIntoView({ block: 'center' }), 50);
    }
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', fitViewport);
    window.visualViewport.addEventListener('scroll', fitViewport);
  }
  window.addEventListener('resize', fitViewport);
  fitViewport();

  /** Asks a question. `visual` always shows, even in pictures-only mode, so put anything a child needs to see there.
   *  Resolves true for yes, false for no, or 'extra' for the optional third button. */
  function confirmDialog({ icon = '❓', title, word = '', text = '', visual = '', yes = 'Yes', no = 'Cancel', extra = '', yesLabel = '', noLabel = '', danger = false, cls = '' }) {
    return new Promise((resolve) => {
      const wrap = openModal(`
        <div class="dialog ${cls}">
          <div class="dialog-icon">${icon}</div>
          ${title ? `<h2 class="lbl">${title}</h2>` : ''}${word ? `<p class="word dialog-word">${word}</p>` : ''}
          ${visual ? `<div class="dialog-visual">${visual}</div>` : ''}
          ${text ? `<p class="lbl">${text}</p>` : ''}
          <div class="actions">
            ${no ? `<button class="btn btn-soft" data-r="0"${noLabel ? ` aria-label="${noLabel}"` : ''}>${no}</button>` : ''}
            ${extra ? `<button class="btn btn-soft" data-r="extra">${extra}</button>` : ''}
            <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-r="1"${yesLabel ? ` aria-label="${yesLabel}"` : ''}>${yes}</button>
          </div>
        </div>`, { dismissable: false });
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r]');
        if (!b) return;
        wrap.remove();
        resolve(b.dataset.r === 'extra' ? 'extra' : b.dataset.r === '1');
      });
    });
  }

  /** Number pad. verify(pin) returns true to accept or an error string. Resolves with the PIN or null.
   *  With `len`, the PIN is checked as soon as that many numbers are in, so nobody has to tap ✓. */
  const FORGOT = Symbol('forgot');
  function pinPad({ title, subtitle = '', verify, forgot = false, len = 0 }) {
    return new Promise((resolve) => {
      let pin = '';
      let busy = false;
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'back', '0', 'ok'];
      const wrap = openModal(`
        <div class="pin">
          <div class="pin-title">🔒 ${esc(title)}</div>
          ${subtitle ? `<div class="pin-sub">${esc(subtitle)}</div>` : ''}
          <div class="pin-dots" aria-live="polite"></div>
          <div class="pin-msg" role="alert"></div>
          <div class="pin-grid">${keys.map((k) => `<button class="pin-key ${k === 'ok' ? 'pin-ok' : ''}" data-k="${k}" aria-label="${k === 'back' ? 'Delete' : k === 'ok' ? 'Done' : k}">${k === 'back' ? '⌫' : k === 'ok' ? '✓' : k}</button>`).join('')}</div>
          <div class="actions pin-actions">${forgot ? '<button class="btn btn-soft" data-forgot>Forgot PIN?</button>' : ''}<button class="btn btn-soft pin-cancel" data-cancel>Cancel</button></div>
        </div>`, { dismissable: false, cls: 'modal-pin' });
      const dots = $('.pin-dots', wrap);
      const msg = $('.pin-msg', wrap);
      const draw = () => {
        const slots = Math.max(len || 4, pin.length);
        dots.innerHTML = Array.from({ length: slots }, (_, i) => `<span class="dot ${i < pin.length ? 'on' : ''}"></span>`).join('');
      };
      const shake = () => { const p = $('.pin', wrap); p.classList.remove('shake'); void p.offsetWidth; p.classList.add('shake'); };
      const done = (val) => { document.removeEventListener('keydown', onKey); wrap.remove(); resolve(val); };
      async function submit() {
        if (pin.length < 4) { msg.textContent = 'Use 4 to 6 numbers.'; shake(); return; }
        busy = true;
        msg.textContent = 'Checking…';
        let r;
        try { r = await verify(pin); } catch (e) { r = e.message || 'Something went wrong.'; }
        busy = false;
        if (r === true) return done(pin);
        msg.textContent = r || 'That’s not right. Try again.';
        pin = '';
        draw();
        shake();
      }
      function press(k) {
        if (busy) return;
        if (k === 'ok') { submit(); return; }
        if (k === 'back') pin = pin.slice(0, -1);
        else if (pin.length < 6) pin += k;
        msg.textContent = '';
        draw();
        if (len && k !== 'back' && pin.length === len) submit();
      }
      const onKey = (e) => {
        if (/^[0-9]$/.test(e.key)) press(e.key);
        else if (e.key === 'Backspace') press('back');
        else if (e.key === 'Enter') { e.preventDefault(); press('ok'); }
        else if (e.key === 'Escape' && !busy) done(null);
      };
      document.addEventListener('keydown', onKey);
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-k]');
        if (b) press(b.dataset.k);
        else if (e.target.closest('[data-cancel]') && !busy) done(null);
        else if (e.target.closest('[data-forgot]') && !busy) done(FORGOT);
      });
      draw();
    });
  }

  async function askPin(title = 'Grown-up PIN') {
    const r = await pinPad({
      title,
      forgot: !!state.recovery,
      len: state.pin.len || 0,
      verify: async (pin) => {
        const lock = getLock();
        if (lock.until > Date.now()) return lockMessage(lock.until);
        if (await checkPin(pin)) {
          setLock({ fails: 0, until: 0 });
          if (!state.pin.len) { state.pin.len = pin.length; save(); } // PINs set before 1.3.0 didn't note their length
          return true;
        }
        const until = noteFailure();
        return until ? lockMessage(until) : 'That’s not right. Try again.';
      }
    });
    if (r === FORGOT) return resetPinWithRecovery();
    return r !== null;
  }

  /** Forgotten PIN: answer the grown-ups' recovery question, then choose a new PIN. Resolves true once a new PIN is set. */
  function resetPinWithRecovery() {
    return new Promise((resolve) => {
      const rec = state.recovery;
      if (!rec) { resolve(false); return; }
      const wrap = openModal(`<form class="sheet" novalidate>
          <h2>🔑 Forgot the PIN?</h2>
          <p class="muted">Answer your recovery question to choose a new PIN.</p>
          <label class="field"><span>${esc(rec.question)}</span>
            <input type="text" name="answer" maxlength="100" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" required></label>
          <div class="form-msg" role="alert"></div>
          <div class="actions"><button type="button" class="btn btn-soft" data-m="cancel">Cancel</button><button type="submit" class="btn btn-primary">Next</button></div>
        </form>`, { dismissable: false });
      const form = $('form', wrap);
      const msg = $('.form-msg', wrap);
      let busy = false;
      wrap.addEventListener('click', (e) => { if (e.target.closest('[data-m="cancel"]') && !busy) { wrap.remove(); resolve(false); } });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (busy) return;
        const lock = getLock();
        if (lock.until > Date.now()) { msg.textContent = lockMessage(lock.until); return; }
        const answer = normAnswer(new FormData(form).get('answer'));
        if (!answer) { msg.textContent = 'Please type the answer.'; return; }
        busy = true;
        msg.textContent = 'Checking…';
        let ok = false;
        try { ok = await matchesRecord(answer, rec); } catch (err) { msg.textContent = err.message; busy = false; return; }
        busy = false;
        if (!ok) {
          const until = noteFailure();
          msg.textContent = until ? lockMessage(until) : 'That’s not the answer. Try again.';
          return;
        }
        setLock({ fails: 0, until: 0 });
        wrap.remove();
        const pin = await newPinFlow('Choose a new PIN');
        if (pin === null) { toast('PIN not changed.'); resolve(false); return; }
        state.pin = await makePinRecord(pin);
        save();
        toast('New PIN saved.');
        resolve(true);
      });
    });
  }

  function editRecovery() {
    const rec = state.recovery;
    const examples = ['What was the name of our first pet?', 'What street did we live on in 2015?', 'Where did we go on our honeymoon?', 'What was my first car?'];
    const handler = (fd) => {
      const question = String(fd.get('question') || '').trim().slice(0, 120);
      const answer = normAnswer(fd.get('answer'));
      if (!question) return 'Please write a question.';
      if (answer.length < 3) return 'Please use an answer of at least 3 letters or numbers.';
      (async () => {
        try {
          const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
          state.recovery = { question, algo: 'PBKDF2-SHA256', iterations: PIN_ITERATIONS, salt, hash: await hashPin(answer, salt, PIN_ITERATIONS) };
          save();
          render();
          toast('Recovery question saved.');
        } catch (err) { toast(err.message, 'warn'); }
      })();
      return true;
    };
    handler.onDelete = async () => {
      const ok = await confirmDialog({ icon: '🔑', title: 'Remove the recovery question?', text: 'A forgotten PIN will then mean erasing the app or restoring a backup.', yes: 'Remove', danger: true });
      if (!ok) return false;
      state.recovery = null;
      save();
      render();
      return true;
    };
    formSheet(rec ? 'Change recovery question' : 'Set a recovery question', `
      <p class="muted">If the PIN is forgotten, answering this lets a grown-up choose a new one. Pick something the kids can’t answer. Capitals, spaces and punctuation in the answer don’t matter.</p>
      <label class="field"><span>Question</span><input type="text" name="question" maxlength="120" list="recovery-examples" value="${rec ? esc(rec.question) : ''}" autocomplete="off" required>
        <datalist id="recovery-examples">${examples.map((q) => `<option value="${esc(q)}">`).join('')}</datalist></label>
      <label class="field"><span>${rec ? 'New answer' : 'Answer'}</span><input type="text" name="answer" maxlength="100" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" required></label>`,
    handler, rec ? '<button type="button" class="btn btn-danger" data-m="delete">Remove</button>' : '');
  }

  async function newPinFlow(title = 'Choose a PIN') {
    const first = await pinPad({ title, subtitle: '4 to 6 numbers. Kids shouldn’t know it.', verify: async () => true });
    if (first === null) return null;
    return pinPad({ title: 'Type the same PIN again', verify: async (p) => (p === first ? true : 'Those didn’t match. Try again, or Cancel to start over.') });
  }

  /** A short message at the bottom. `act` adds a button, such as Undo, and keeps the message up for longer. */
  function toast(text, kind = '', act = null) {
    document.querySelectorAll('.toast').forEach((x) => x.remove());
    const t = document.createElement('div');
    t.className = `toast ${kind}`;
    const words = document.createElement('span');
    words.textContent = text;
    t.appendChild(words);
    if (act) {
      t.classList.add('has-btn');
      const b = document.createElement('button');
      b.className = 'toast-btn';
      b.textContent = act.label;
      b.addEventListener('click', () => { t.remove(); act.fn(); });
      t.appendChild(b);
    }
    document.body.appendChild(t);
    say(text);
    setTimeout(() => t.classList.add('show'), 10);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, act ? 8000 : 2600);
  }
  // Screen readers hear short messages from here, rather than the whole screen each time it's redrawn.
  const live = document.createElement('div');
  live.className = 'sr-only';
  live.setAttribute('role', 'status');
  document.body.appendChild(live);
  function say(text) { live.textContent = ''; setTimeout(() => { live.textContent = text; }, 50); }

  // ---------- celebration ----------
  // A short chime made on the fly with Web Audio (no sound files). Only plays when a grown-up turns it on in Settings.
  let audioCtx = null;
  function chime(big = false) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const notes = big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 783.99, 1046.5];
      const t0 = audioCtx.currentTime + 0.02;
      notes.forEach((f, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        const t = t0 + i * 0.09;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
        o.connect(g).connect(audioCtx.destination);
        o.start(t);
        o.stop(t + 0.5);
      });
    } catch (e) { /* sound is a nice-to-have */ }
  }

  function celebrate(big = false, icon = '🎉') {
    if (state.settings.sound) chime(big);
    const root = $('#confetti-root');
    const burst = document.createElement('div');
    burst.className = 'burst';
    burst.innerHTML = pic(icon);
    root.appendChild(burst);
    setTimeout(() => burst.remove(), 1600);
    if (reducedMotion()) return;
    const colors = ['#ff6b6b', '#ffd43b', '#51cf66', '#339af0', '#cc5de8', '#ff922b'];
    const n = big ? 90 : 45;
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      const star = i % 6 === 0;
      p.className = star ? 'confetti confetti-star' : 'confetti';
      if (star) p.innerHTML = pic('⭐');
      else p.style.background = colors[i % colors.length];
      p.style.left = Math.random() * 100 + 'vw';
      p.style.animationDuration = 1.6 + Math.random() * 1.4 + 's';
      p.style.animationDelay = Math.random() * 0.3 + 's';
      p.style.setProperty('--drift', (Math.random() * 40 - 20) + 'vw');
      p.style.setProperty('--spin', (Math.random() * 720 - 360) + 'deg');
      root.appendChild(p);
      setTimeout(() => p.remove(), 3400);
    }
  }

  /** A claimed job flies down to the waiting bar. No confetti: the stars haven't arrived yet. */
  function flySent(icon) {
    if (reducedMotion()) return;
    const el = document.createElement('div');
    el.className = 'sent';
    el.innerHTML = pic(icon);
    $('#confetti-root').appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  /** The child watches newly approved stars arrive: confetti, and the number counts up. */
  function landStars(kidId) {
    const kid = kidById(kidId);
    if (!kid || view.screen !== 'kid' || view.kidId !== kidId) return;
    const fresh = unseenFor(kidId);
    if (!fresh.length) return;
    const from = shownBalance(kidId);
    const barFrom = $('.goal-fill') ? $('.goal-fill').style.width : null;
    state.unseen = state.unseen.filter((id) => !fresh.some((e) => e.id === id));
    save();
    render();
    const to = balance(kidId);
    if (to <= from) return;
    const unlocked = state.rewards.filter((r) => forKid(r, kid) && r.cost > from && r.cost <= to).sort((a, b) => a.cost - b.cost);
    const best = unlocked.find((r) => r.id === kid.goalId) || unlocked[unlocked.length - 1];
    celebrate(!!best || to - from >= 5, best ? best.icon : '⭐');
    if (best && !$('.toast-btn')) toast(kid.words === 'none' ? `🎉 ${best.title}!` : `🎉 You can get ${best.title} now!`);
    else say(`${starCount(to - from)} arrived`);
    if (reducedMotion()) return;
    const nums = [...document.querySelectorAll('.kid-top [data-bal]')];
    const fill = $('.goal-fill');
    if (fill && barFrom) { const end = fill.style.width; fill.style.width = barFrom; void fill.offsetWidth; fill.style.width = end; }
    const steps = Math.min(to - from, 20);
    nums.forEach((n) => { n.textContent = from; });
    for (let i = 1; i <= steps; i++) {
      setTimeout(() => nums.forEach((n) => { n.textContent = Math.round(from + ((to - from) * i) / steps); }), 300 + i * (900 / steps));
    }
  }

  // ---------- data changes ----------
  function approveClaim(claimId) {
    const c = state.claims.find((x) => x.id === claimId);
    if (!c) return false;
    const t = taskById(c.taskId);
    state.claims = state.claims.filter((x) => x.id !== claimId);
    if (!t || !kidById(c.kidId)) { save(); return false; }
    const id = uid();
    state.ledger.push({ id, kidId: c.kidId, type: 'earn', points: t.points, ts: Date.now(), doneAt: c.ts, label: t.title, icon: t.icon, refId: t.id });
    state.unseen.push(id);
    clearRetry(c.kidId, c.taskId);
    save();
    return true;
  }
  /** "Not yet": the claim goes, the child sees a gentle "try again" today, and the grown-up can undo it for a few seconds. */
  function rejectClaim(claimId) {
    const c = state.claims.find((x) => x.id === claimId);
    if (!c) return;
    const kid = kidById(c.kidId);
    const t = taskById(c.taskId);
    state.claims = state.claims.filter((x) => x.id !== claimId);
    clearRetry(c.kidId, c.taskId);
    state.retry = state.retry.filter((x) => dayKey(x.ts) === dayKey(Date.now()));
    state.retry.push({ kidId: c.kidId, taskId: c.taskId, ts: Date.now() });
    save();
    if (!kid || !t) return;
    toast(`Not yet: ${t.title}, ${kid.name}`, '', { label: 'Undo', fn: () => {
      clearRetry(c.kidId, c.taskId);
      if (kidById(c.kidId) && taskById(c.taskId) && !state.claims.some((x) => x.kidId === c.kidId && x.taskId === c.taskId)) state.claims.push(c);
      save();
      render();
      if (redrawSheet) redrawSheet();
      say('Undone. It’s waiting again.');
    } });
  }
  let redrawSheet = null; // redraws the approval sheet while it's open

  async function kidApprovalSheet(kid) {
    const ok = await askPin('Grown-up check');
    if (!ok) return;
    const close = () => { redrawSheet = null; wrap.remove(); render(); landStars(kid.id); };
    const draw = () => {
      const list = pendingFor(kid.id);
      if (!list.length) { close(); return; }
      $('.sheet-body', wrap).innerHTML = list.map(claimRow).join('');
    };
    const wrap = openModal(`<div class="sheet"><h2>${pic(kid.avatar)} ${esc(kid.name)}: check jobs</h2><div class="sheet-body list"></div>
      <div class="actions"><button class="btn btn-soft" data-m="close">Done</button><button class="btn btn-primary" data-m="all">✓ Approve all</button></div></div>`, { dismissable: false });
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action],[data-m]');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.m === 'close') { close(); return; }
      if (b.dataset.m === 'all') { pendingFor(kid.id).forEach((c) => approveClaim(c.id)); close(); return; }
      if (b.dataset.action === 'approve') approveClaim(b.dataset.id);
      if (b.dataset.action === 'reject') rejectClaim(b.dataset.id);
      render();
      draw();
    });
    redrawSheet = draw;
    draw();
  }

  async function claimTask(taskId) {
    const kid = kidById(view.kidId);
    const t = taskById(taskId);
    if (!kid || !t) return;
    const cls = kidClass(kid);
    const word = esc(shortWord(t));
    const waiting = pendingFor(kid.id).find((c) => c.taskId === taskId);
    if (waiting) {
      // Kids can take back a claim they tapped by mistake, as long as a grown-up hasn't checked it yet.
      const keep = await confirmDialog({ icon: `${pic(t.icon)}⏳`, title: 'Waiting for a grown-up', word, text: 'Tapped it by mistake? You can take it back.',
        yes: `⏳ ${lbl('Keep it', 'keep')}`, no: `↩️ ${lbl('Take it back', 'undo')}`, yesLabel: 'Keep it', noLabel: 'Take it back', cls });
      if (!keep && state.claims.some((c) => c.id === waiting.id)) {
        state.claims = state.claims.filter((c) => c.id !== waiting.id);
        save();
        render();
        toast('↩️');
      }
      return;
    }
    if (t.once && doneToday(kid.id, t.id)) {
      await confirmDialog({ icon: `${pic(t.icon)}<span class="done-mark done-big">✓</span>`, title: 'Done for today!', word, visual: starsHtml(t.points), text: 'You can do it again tomorrow.',
        yes: `🌟 ${lbl('Great', 'great')}`, no: '', yesLabel: 'Great', cls });
      return;
    }
    const yes = await confirmDialog({ icon: pic(t.icon), title: `Did you do “${esc(t.title)}”?`, word, visual: starsHtml(t.points), yes: `👍 ${lbl('Yes!', 'yes')}`, no: '✖️', yesLabel: 'Yes', noLabel: 'No', cls });
    if (!yes) return;
    state.claims.push({ id: uid(), kidId: kid.id, taskId: t.id, ts: Date.now() });
    clearRetry(kid.id, t.id);
    save();
    render();
    flySent(t.icon);
    say('Sent. Waiting for a grown-up.');
  }

  async function rewardTap(rewardId) {
    const kid = kidById(view.kidId);
    const r = rewardById(rewardId);
    if (!kid || !r) return;
    const cls = kidClass(kid);
    const word = esc(shortWord(r));
    const bal = balance(kid.id);
    if (bal < r.cost) {
      const need = r.cost - bal;
      const mine = kid.goalId === r.id;
      const pick = await confirmDialog({ icon: pic(r.icon), title: esc(r.title), word, visual: starProgress(bal, r.cost), text: `${need} more ${need === 1 ? 'star' : 'stars'} to go!${mine ? ' You’re saving for this.' : ''}`,
        yes: `🧹 ${lbl('See jobs', 'jobs')}`, no: '✖️', extra: mine ? '' : `🎯 ${lbl('Save for this', 'save')}`, yesLabel: 'See jobs', noLabel: 'Close', cls });
      if (pick === 'extra') { kid.goalId = r.id; save(); render(); say(`Saving for ${r.title}`); }
      else if (pick) { view.kidPanel = 'tasks'; render(); window.scrollTo(0, 0); }
      return;
    }
    const want = await confirmDialog({ icon: pic(r.icon), title: `${esc(r.title)} for ⭐ ${r.cost}?`, word, visual: `<span class="price-tag">⭐ ${r.cost}</span>`, text: 'Ask a grown-up to unlock it.', yes: `🔒 ${lbl('Grown-up')}`, no: '✖️', yesLabel: 'Ask a grown-up', noLabel: 'Close', cls });
    if (!want) return;
    if (!(await askPin('Unlock a reward'))) return;
    const sure = await confirmDialog({ icon: pic(r.icon), title: `Swap ⭐ ${r.cost} for ${esc(r.title)}?`, text: `${esc(kid.name)} will have ⭐ ${bal - r.cost} left.`, yes: '✓ Give reward', no: 'Not now' });
    if (!sure) return;
    if (balance(kid.id) < r.cost) return;
    state.ledger.push({ id: uid(), kidId: kid.id, type: 'redeem', points: -r.cost, ts: Date.now(), doneAt: Date.now(), label: r.title, icon: r.icon, refId: r.id });
    if (kid.goalId === r.id) kid.goalId = null; // they've got it, so the bar goes back to the next one
    save();
    render();
    celebrate(true, r.icon);
  }

  // ---------- forms ----------
  /** The chosen picture always shows; the grid opens when it's tapped, so it doesn't push everything else down. */
  function iconPicker(name, icons, current, open) {
    const inList = icons.includes(current);
    return `<details class="pick" ${open ? 'open' : ''}><summary><span class="icon-preview" data-preview="${name}">${pic(current || '⭐')}</span><span>Change the picture</span></summary>
      <div class="icon-grid">${icons.map((ic) => `
      <label class="icon-opt"><input type="radio" name="${name}" value="${esc(ic)}" ${inList && ic === current ? 'checked' : ''}><span>${pic(ic)}</span></label>`).join('')}</div>
      <label class="field"><span>Or type your own emoji</span>
        <input type="text" name="${name}Custom" data-custom-for="${name}" maxlength="40" value="${!inList && current ? esc(current) : ''}"
          autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" placeholder="Tap here, then 😀 or 🌐 on the keyboard">
        <small class="muted">Only the first emoji is used. Tapping a picture above clears this box.</small></label></details>`;
  }
  function wordField(item) {
    return `<label class="field"><span>One short word (optional)</span><input type="text" name="word" maxlength="12" value="${item ? esc(item.word || STARTER_WORDS[item.title] || '') : ''}" autocomplete="off" autocapitalize="off" placeholder="e.g. teeth">
      <small class="muted">Shown in big letters to a child whose words are set to “One short word”.</small></label>`;
  }
  function kidChecks(item) {
    if (!state.kids.length) return '';
    return `<fieldset class="field"><legend>Who is it for?</legend><div class="chips">${state.kids.map((k) => `
      <label class="chip chip-check"><input type="checkbox" name="kids" value="${esc(k.id)}" ${!item || !item.kidIds.length || item.kidIds.includes(k.id) ? 'checked' : ''}> ${pic(k.avatar)} ${esc(k.name)}</label>`).join('')}</div></fieldset>`;
  }
  function stepper(name, value, min, max, label) {
    return `<label class="field"><span>${label}</span><span class="stepper">
      <button type="button" class="btn btn-soft" data-step="-1" aria-label="Less">−</button>
      <input type="number" name="${name}" min="${min}" max="${max}" value="${value}" inputmode="numeric" required>
      <button type="button" class="btn btn-soft" data-step="1" aria-label="More">+</button></span></label>`;
  }

  // A form that's open when grown-up mode locks is kept (in memory only) and comes back after the PIN.
  let openForm = null; // { form, reopen, dirty }
  let draft = null; // { reopen, values, tab, at }
  const DRAFT_MS = 30 * 60 * 1000;
  function keepDraft() {
    if (openForm && openForm.dirty && openForm.reopen && openForm.form.isConnected) {
      draft = { reopen: openForm.reopen, values: [...new FormData(openForm.form).entries()], tab: view.parentTab, at: Date.now() };
    }
    openForm = null;
  }
  function restoreDraft() {
    const d = draft;
    draft = null;
    if (!d || Date.now() - d.at > DRAFT_MS) return;
    view.parentTab = d.tab;
    render();
    const wrap = d.reopen();
    const form = wrap && $('form', wrap);
    if (!form) return;
    form.querySelectorAll('input').forEach((el) => {
      const mine = d.values.filter(([n]) => n === el.name).map(([, v]) => v);
      if (el.type === 'radio' || el.type === 'checkbox') el.checked = mine.includes(el.value);
      else if (mine.length) el.value = mine[0];
    });
    form.dispatchEvent(new Event('restored'));
    openForm.dirty = true;
    $('.form-msg', wrap).innerHTML = '<span class="form-note">Here’s what you were typing. Tap Save to keep it.</span>';
  }

  /** Opens a form in a sheet. onSubmit(formData, submitter) returns true to close. `reopen` opens the same form again after a lock. */
  function formSheet(title, inner, onSubmit, extraButtons = '', reopen = null) {
    const wrap = openModal(`<form class="sheet" novalidate>
        <h2>${title}</h2>${inner}
        <div class="form-msg" role="alert"></div>
        <div class="actions">${extraButtons}<button type="button" class="btn btn-soft" data-m="cancel">Cancel</button><button type="submit" class="btn btn-primary">Save</button></div>
      </form>`, { dismissable: false });
    const form = $('form', wrap);
    const mine = { form, reopen, dirty: false };
    openForm = mine;
    ['input', 'change'].forEach((t) => form.addEventListener(t, () => { mine.dirty = true; }));
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-m],[data-step]');
      if (!b) return;
      if (b.dataset.step) {
        const input = $('input[type=number]', b.parentElement);
        input.value = clampInt(Number(input.value) + Number(b.dataset.step), Number(input.min), Number(input.max));
        mine.dirty = true;
        return;
      }
      if (b.dataset.m === 'cancel') wrap.remove();
      if (b.dataset.m === 'delete' && onSubmit.onDelete) {
        if (await onSubmit.onDelete()) wrap.remove();
      }
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const res = onSubmit(new FormData(form));
      if (res === true) wrap.remove();
      else if (typeof res === 'string') $('.form-msg', wrap).textContent = res;
    });
    // The picture grid and the "type your own" box work as one choice: whichever was touched last wins.
    const updatePreview = (name) => {
      const box = $(`[data-preview="${name}"]`, form);
      if (!box) return;
      const fd = new FormData(form);
      box.innerHTML = pic(pickIcon(fd, name) || '⭐');
    };
    form.addEventListener('restored', () => form.querySelectorAll('[data-preview]').forEach((b) => updatePreview(b.dataset.preview)));
    form.addEventListener('change', (e) => {
      const t = e.target;
      if (t.type === 'radio' && $(`[data-custom-for="${t.name}"]`, form)) {
        $(`[data-custom-for="${t.name}"]`, form).value = '';
        updatePreview(t.name);
      }
    });
    form.addEventListener('input', (e) => {
      const name = e.target.dataset && e.target.dataset.customFor;
      if (!name) return;
      if (firstGrapheme(e.target.value)) form.querySelectorAll(`input[type=radio][name="${name}"]`).forEach((r) => { r.checked = false; });
      updatePreview(name);
    });
    form.addEventListener('focusin', (e) => {
      if (e.target.matches('input[type=text], input[type=number]')) setTimeout(() => e.target.scrollIntoView({ block: 'center' }), 350);
    });
    return wrap;
  }
  /** First visible character (grapheme), so emoji made of several code points stay whole. */
  function firstGrapheme(str) {
    const s = String(str || '').trim();
    if (!s) return '';
    if (window.Intl && Intl.Segmenter) {
      const it = new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)[Symbol.iterator]().next();
      if (!it.done) return it.value.segment.slice(0, 16);
    }
    return Array.from(s).slice(0, 1).join('');
  }
  const pickIcon = (fd, name) => firstGrapheme(fd.get(name + 'Custom')) || String(fd.get(name) || '').slice(0, 16);
  const pickKids = (fd) => {
    const ids = fd.getAll('kids').map(String);
    return ids.length === state.kids.length ? [] : ids;
  };

  function editKid(id) {
    const kid = id ? kidById(id) : null;
    const usedAvatars = new Set(state.kids.map((k) => k.avatar));
    const avatar = kid ? kid.avatar : AVATARS.find((a) => !usedAvatars.has(a)) || AVATARS[0];
    const color = kid ? kid.color : COLORS[state.kids.length % COLORS.length];
    const handler = (fd) => {
      const name = String(fd.get('name') || '').trim().slice(0, 20);
      if (!name) return 'Please add a name.';
      const data = { name, avatar: pickIcon(fd, 'avatar') || '⭐', color: String(fd.get('color') || COLORS[0]), words: ['all', 'short', 'none'].includes(fd.get('words')) ? fd.get('words') : 'all' };
      data.pictureMode = data.words === 'none'; // older versions of the app only know this one
      if (kid) Object.assign(kid, data);
      else state.kids.push({ id: uid(), goalId: null, ...data });
      save();
      render();
      return true;
    };
    handler.onDelete = async () => {
      // Jobs and rewards set only for this child would otherwise end up with no child picked, which means "everyone".
      const onlyTheirs = (item) => item.kidIds.length > 0 && item.kidIds.every((k) => k === kid.id);
      const tasksGone = state.tasks.filter(onlyTheirs);
      const rewardsGone = state.rewards.filter(onlyTheirs);
      const alsoGone = [tasksGone.length && `${tasksGone.length} ${tasksGone.length === 1 ? 'job' : 'jobs'}`, rewardsGone.length && `${rewardsGone.length} ${rewardsGone.length === 1 ? 'reward' : 'rewards'}`].filter(Boolean).join(' and ');
      const ok = await confirmDialog({ icon: '🗑️', title: `Remove ${esc(kid.name)}?`,
        text: `This also removes their stars and history from this device.${alsoGone ? ` The ${alsoGone} set only for ${esc(kid.name)} will be removed too.` : ''}`, yes: 'Remove', danger: true });
      if (!ok) return false;
      state.kids = state.kids.filter((k) => k.id !== kid.id);
      state.ledger = state.ledger.filter((e) => e.kidId !== kid.id);
      state.tasks = state.tasks.filter((t) => !onlyTheirs(t));
      state.rewards = state.rewards.filter((r) => !onlyTheirs(r));
      for (const item of [...state.tasks, ...state.rewards]) item.kidIds = item.kidIds.filter((k) => k !== kid.id);
      state.claims = state.claims.filter((c) => c.kidId !== kid.id && taskById(c.taskId));
      state.retry = state.retry.filter((c) => c.kidId !== kid.id);
      save();
      render();
      return true;
    };
    const words = kid ? kid.words : 'all';
    return formSheet(kid ? 'Edit child' : 'Add a child', `
      <label class="field"><span>Name or nickname</span><input type="text" name="name" maxlength="20" value="${kid ? esc(kid.name) : ''}" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done" required></label>
      <fieldset class="field"><legend>Words on their screens</legend><div class="seg">
        ${[['all', 'Pictures and words'], ['short', 'One short word'], ['none', 'Pictures only']].map(([v, text]) => `<label><input type="radio" name="words" value="${v}" ${v === words ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div>
        <small class="muted">One short word suits a child who is starting to read.</small></fieldset>
      <fieldset class="field"><legend>Colour</legend><div class="color-grid">${COLORS.map((c, i) => `
        <label class="color-opt"><input type="radio" name="color" value="${c}" aria-label="Colour ${i + 1}" ${c === color ? 'checked' : ''}><span style="background:${c}"></span></label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend>Picture</legend>${iconPicker('avatar', AVATARS, avatar, !kid)}</fieldset>`,
    handler, kid ? '<button type="button" class="btn btn-danger" data-m="delete">Remove</button>' : '', () => (id && !kidById(id) ? null : editKid(id)));
  }

  function editTask(id, kind) {
    const t = id ? taskById(id) : null;
    const k = t ? t.kind : kind || 'chore';
    const handler = (fd) => {
      const title = String(fd.get('title') || '').trim().slice(0, 40);
      if (!title) return 'Please add a name.';
      const data = { kind: fd.get('kind') === 'behaviour' ? 'behaviour' : 'chore', title, icon: pickIcon(fd, 'icon') || '⭐', points: clampInt(fd.get('points'), 1, 100), kidIds: pickKids(fd),
        word: String(fd.get('word') || '').trim().slice(0, 12), once: fd.get('often') === 'once' };
      if (state.kids.length && fd.getAll('kids').length === 0) return 'Pick at least one child.';
      if (t) Object.assign(t, data);
      else state.tasks.push({ id: uid(), ...data });
      save();
      render();
      return true;
    };
    handler.onDelete = async () => {
      const ok = await confirmDialog({ icon: '🗑️', title: `Delete “${esc(t.title)}”?`, text: 'Stars already earned stay in the history.', yes: 'Delete', danger: true });
      if (!ok) return false;
      state.tasks = state.tasks.filter((x) => x.id !== t.id);
      state.claims = state.claims.filter((c) => c.taskId !== t.id);
      state.retry = state.retry.filter((c) => c.taskId !== t.id);
      save();
      render();
      return true;
    };
    const once = t ? t.once : k === 'chore';
    return formSheet(t ? 'Edit' : k === 'behaviour' ? 'Add something kind' : 'Add a job', `
      <label class="field"><span>Name</span><input type="text" name="title" maxlength="40" value="${t ? esc(t.title) : ''}" autocomplete="off" required></label>
      ${stepper('points', t ? t.points : 1, 1, 100, 'Stars')}
      ${kidChecks(t)}
      <fieldset class="field"><legend>How often?</legend><div class="seg">
        <label><input type="radio" name="often" value="once" ${once ? 'checked' : ''}><span>Once a day</span></label>
        <label><input type="radio" name="often" value="many" ${once ? '' : 'checked'}><span>Any number of times</span></label></div></fieldset>
      <fieldset class="field"><legend>Picture</legend>${iconPicker('icon', TASK_ICONS, t ? t.icon : TASK_ICONS[0], false)}</fieldset>
      ${wordField(t)}
      <fieldset class="field"><legend>Goes under</legend><div class="seg"><label><input type="radio" name="kind" value="chore" ${k === 'chore' ? 'checked' : ''}><span>🧹 Jobs</span></label>
        <label><input type="radio" name="kind" value="behaviour" ${k === 'behaviour' ? 'checked' : ''}><span>💛 Kind and helpful</span></label></div></fieldset>`,
    handler, t ? '<button type="button" class="btn btn-danger" data-m="delete">Delete</button>' : '', () => (id && !taskById(id) ? null : editTask(id, kind)));
  }

  function editReward(id) {
    const r = id ? rewardById(id) : null;
    const handler = (fd) => {
      const title = String(fd.get('title') || '').trim().slice(0, 40);
      if (!title) return 'Please add a name.';
      if (state.kids.length && fd.getAll('kids').length === 0) return 'Pick at least one child.';
      const data = { title, icon: pickIcon(fd, 'icon') || '🎁', cost: clampInt(fd.get('cost'), 1, 1000), kidIds: pickKids(fd), word: String(fd.get('word') || '').trim().slice(0, 12) };
      if (r) Object.assign(r, data);
      else state.rewards.push({ id: uid(), ...data });
      save();
      render();
      return true;
    };
    handler.onDelete = async () => {
      const ok = await confirmDialog({ icon: '🗑️', title: `Delete “${esc(r.title)}”?`, yes: 'Delete', danger: true });
      if (!ok) return false;
      state.rewards = state.rewards.filter((x) => x.id !== r.id);
      state.kids.forEach((k) => { if (k.goalId === r.id) k.goalId = null; });
      save();
      render();
      return true;
    };
    return formSheet(r ? 'Edit reward' : 'Add a reward', `
      <label class="field"><span>Name</span><input type="text" name="title" maxlength="40" value="${r ? esc(r.title) : ''}" autocomplete="off" required></label>
      ${stepper('cost', r ? r.cost : 10, 1, 1000, 'Price in stars')}
      ${kidChecks(r)}
      <fieldset class="field"><legend>Picture</legend>${iconPicker('icon', REWARD_ICONS, r ? r.icon : REWARD_ICONS[0], false)}</fieldset>
      ${wordField(r)}`, handler, r ? '<button type="button" class="btn btn-danger" data-m="delete">Delete</button>' : '', () => (id && !rewardById(id) ? null : editReward(id)));
  }

  async function addStarter(what) {
    const kinds = what === 'rewards' ? ['reward'] : ['chore', 'behaviour'];
    let added = 0;
    for (const kind of kinds) {
      for (const [title, icon, pts, word] of STARTER[kind]) {
        if (kind === 'reward') {
          if (state.rewards.some((r) => r.title === title)) continue;
          state.rewards.push({ id: uid(), title, icon, cost: pts, kidIds: [], word });
        } else {
          if (state.tasks.some((t) => t.title === title)) continue;
          state.tasks.push({ id: uid(), kind, title, icon, points: pts, kidIds: [], word, once: kind === 'chore' });
        }
        added++;
      }
    }
    save();
    render();
    toast(added ? `Added ${added} ideas. Edit or delete any of them.` : 'The starter ideas are already here.');
  }

  // ---------- backup ----------
  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  async function exportBackup() {
    const name = `family-rewards-backup-${dayKey(Date.now())}.json`;
    const payload = { app: APP_ID, format: BACKUP_FORMAT, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data: state };
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const marked = () => {
      state.settings.lastBackupAt = Date.now();
      save();
      render();
    };
    // On iPad the share sheet ("Save to Files") is the reliable way to save a file from a home-screen app.
    if (isIOS() && navigator.canShare) {
      try {
        const file = new File([blob], name, { type: 'application/json' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] });
          marked();
          toast('Backup saved.');
          return;
        }
      } catch (e) {
        if (e && e.name === 'AbortError') { toast('Backup cancelled.'); return; }
        console.warn('Share failed, falling back to download', e);
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
    // A browser download can be blocked, cancelled or still waiting for a "Save" tap, and the app can't see which.
    // So only count the backup once a grown-up says the file was saved.
    const saved = await confirmDialog({ icon: '💾', title: 'Did the backup file save?', text: `Look for ${esc(name)} in your downloads or files.`, yes: 'Yes, it saved', no: 'Not yet' });
    if (saved) { marked(); toast('Backup saved.'); } else toast('Backup not counted. Try Export backup again.');
  }

  function validateBackup(obj) {
    if (!obj || typeof obj !== 'object') return { error: 'This file isn’t a Family Rewards backup.' };
    if (obj.app !== APP_ID || !obj.data) return { error: 'This file isn’t a Family Rewards backup.' };
    if (obj.format !== BACKUP_FORMAT) return { error: 'This backup was made by a different version of the app and can’t be read.' };
    const data = normalizeState(obj.data);
    if (!data) return { error: 'This backup file is damaged and can’t be restored.' };
    if (!data.pin) return { error: 'This backup has no PIN in it, so it can’t be restored.' };
    const exportedAt = Date.parse(obj.exportedAt);
    return { data, exportedAt: Number.isFinite(exportedAt) ? exportedAt : null };
  }

  // The file chooser lives outside #app, so a redraw while someone is choosing a file can't lose their choice.
  const fileInput = document.createElement('input');
  Object.assign(fileInput, { type: 'file', id: 'import-file', accept: '.json,application/json', hidden: true });
  document.body.appendChild(fileInput);
  let choosing = false; // Android hides the page while its file chooser is open, which mustn't count as leaving the app
  fileInput.addEventListener('change', () => { choosing = false; importFile(fileInput.files && fileInput.files[0]); });
  fileInput.addEventListener('cancel', () => { choosing = false; });
  document.addEventListener('pointerdown', () => { choosing = false; }, { passive: true }); // a tap on the page means the chooser has gone

  async function importFile(file) {
    if (!file) return;
    // If grown-up mode locked meanwhile, a grown-up has to unlock it before anything is replaced.
    if (state.pin && !parentUnlocked && !(await askPin('Grown-up PIN to restore'))) { toast('Nothing was changed.'); return; }
    if (file.size > MAX_IMPORT_BYTES) { await confirmDialog({ icon: '⚠️', title: 'That file is too big to be a backup.', yes: 'OK', no: '' }); return; }
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch (e) { parsed = null; }
    const res = validateBackup(parsed);
    if (res.error) { await confirmDialog({ icon: '⚠️', title: 'Can’t import this file', text: res.error, yes: 'OK', no: '' }); return; }
    const d = res.data;
    const when = res.exportedAt ? fmtDate(res.exportedAt) + ' ' + fmtTime(res.exportedAt) : 'an unknown date';
    const ok = await confirmDialog({
      icon: '📂',
      title: 'Replace everything on this device?',
      text: `This backup is from ${esc(when)}. It has ${d.kids.length} ${d.kids.length === 1 ? 'child' : 'children'}, ${d.tasks.length} ${d.tasks.length === 1 ? 'job' : 'jobs'}, ${d.rewards.length} rewards and ${d.ledger.length} history entries.<br><br>Everything on this device now will be replaced, and the PIN will change to the one saved in the backup. This can’t be undone.`,
      yes: 'Replace everything',
      no: 'Cancel',
      danger: true
    });
    if (!ok) { toast('Nothing was changed.'); return; }
    d.settings.lastBackupAt = res.exportedAt || Date.now();
    state = d;
    save();
    view.kidId = null;
    render();
    toast('Backup restored.');
  }

  // ---------- parent session ----------
  function bumpIdle() {
    if (!parentUnlocked) return;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { lockParent(); toast(draft ? 'Grown-up mode locked. Your changes are kept for 30 minutes.' : 'Grown-up mode locked.'); }, PARENT_IDLE_MS);
  }
  function lockParent() {
    parentUnlocked = false;
    clearTimeout(idleTimer);
    keepDraft();
    redrawSheet = null;
    closeAllModals();
    view.screen = 'home';
    render();
  }

  // ---------- actions ----------
  const actions = {
    async setup() {
      const pin = await newPinFlow();
      if (pin === null) return;
      try {
        state.pin = await makePinRecord(pin);
      } catch (e) {
        await confirmDialog({ icon: '⚠️', title: 'Couldn’t save the PIN', text: esc(e.message), yes: 'OK', no: '' });
        return;
      }
      save();
      parentUnlocked = true;
      view.screen = 'parent';
      view.parentTab = 'kids';
      bumpIdle();
      render();
      editKid();
    },
    home() { view.screen = 'home'; view.kidId = null; render(); },
    openKid(d) { view.screen = 'kid'; view.kidId = d.id; view.kidPanel = 'tasks'; render(); window.scrollTo(0, 0); landStars(d.id); },
    kidPanel(d) { view.kidPanel = d.panel; render(); },
    claim(d) { claimTask(d.id); },
    reward(d) { rewardTap(d.id); },
    kidApprove() { const k = kidById(view.kidId); if (k) kidApprovalSheet(k); },
    async openParent() {
      if (!(await askPin('Grown-up PIN'))) return;
      parentUnlocked = true;
      view.screen = 'parent';
      view.parentTab = state.kids.length ? 'approvals' : 'kids';
      bumpIdle();
      render();
      restoreDraft();
    },
    lockParent() { lockParent(); },
    parentTab(d) { view.parentTab = d.tab; if (d.tab === 'history') view.week = weekStart(Date.now()); render(); window.scrollTo(0, 0); },
    approve(d) {
      const c = state.claims.find((x) => x.id === d.id);
      if (c && approveClaim(d.id)) toast(`Approved. ${kidById(c.kidId).name} will see the stars arrive.`);
      render();
    },
    reject(d) { rejectClaim(d.id); render(); },
    approveAll() {
      const n = state.claims.slice().filter((c) => approveClaim(c.id)).length;
      if (n) toast(`${n} approved. The stars arrive when each child opens their screen.`);
      render();
    },
    async allOnce() {
      const ok = await confirmDialog({ icon: '🧹', title: 'Make every job once a day?', text: 'A finished job then shows “done” until tomorrow. You can change any job back with Edit.', yes: 'Once a day' });
      if (!ok) return;
      state.tasks.forEach((t) => { if (t.kind === 'chore') t.once = true; });
      save();
      render();
    },
    editKid(d) { editKid(d.id); },
    editTask(d) { editTask(d.id, d.kind); },
    editReward(d) { editReward(d.id); },
    starter(d) { addStarter(d.what); },
    adjustKid(d) { view.adjustKid = d.id; render(); },
    week(d) {
      const next = addDays(view.week, Number(d.dir) * 7);
      view.week = weekStart(Math.min(next, Date.now()) + 3600000); // stay aligned to Monday across clock changes
      render();
    },
    async undo(d) {
      const e = state.ledger.find((x) => x.id === d.id);
      if (!e) return;
      const kid = kidById(e.kidId);
      const ok = await confirmDialog({ icon: '↩︎', title: 'Undo this entry?', text: `${esc(e.label || 'Entry')} (${e.points > 0 ? '+' : ''}${e.points}) for ${kid ? esc(kid.name) : 'a removed child'} will be removed and their stars updated.`, yes: 'Undo', danger: true });
      if (!ok) return;
      state.ledger = state.ledger.filter((x) => x.id !== e.id);
      state.unseen = state.unseen.filter((x) => x !== e.id);
      save();
      render();
    },
    exportBackup() { exportBackup(); },
    importBackup() {
      fileInput.value = '';
      choosing = true;
      fileInput.click();
    },
    toggleSound() {
      state.settings.sound = !state.settings.sound;
      save();
      render();
      if (state.settings.sound) chime(false);
    },
    editRecovery() { editRecovery(); },
    async changePin() {
      const ok = await askPin('Current PIN');
      if (!ok) return;
      const pin = await newPinFlow('New PIN');
      if (pin === null) { toast('PIN not changed.'); return; }
      state.pin = await makePinRecord(pin);
      save();
      toast('PIN changed.');
    },
    async eraseAll() {
      const ok = await confirmDialog({ icon: '⚠️', title: 'Erase everything?', text: 'All kids, jobs, rewards, stars, history and the PIN will be removed from this device. This can’t be undone.', yes: 'Erase everything', danger: true });
      if (!ok) return;
      if (!(await askPin('Type your PIN to erase'))) return;
      state = defaultState();
      save();
      parentUnlocked = false;
      view.screen = 'home';
      render();
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.closest('.modal')) return; // modals handle their own buttons
    const fn = actions[el.dataset.action];
    if (fn) { e.preventDefault(); fn({ ...el.dataset }); }
  });

  // Steppers and the adjust form live in the main page in parent mode.
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-step]');
    if (!b || b.closest('.modal')) return;
    const input = $('input[type=number]', b.parentElement);
    input.value = clampInt(Number(input.value) + Number(b.dataset.step), Number(input.min), Number(input.max));
    view.adjust.amount = input.value;
  });
  // Keep a half-filled "add or take off stars" form through a redraw or a lock.
  document.addEventListener('input', (e) => {
    if (e.target.form && e.target.form.dataset.form === 'adjust') view.adjust[e.target.name] = e.target.value;
  });

  document.addEventListener('submit', async (e) => {
    const form = e.target;
    if (form.dataset.form !== 'adjust') return;
    e.preventDefault();
    const kid = kidById(view.adjustKid);
    if (!kid) return;
    const fd = new FormData(form);
    const dir = e.submitter ? e.submitter.value : 'plus';
    let amount = clampInt(fd.get('amount'), 1, 1000);
    const reason = String(fd.get('reason') || '').trim().slice(0, 60);
    if (dir === 'minus') {
      const bal = balance(kid.id);
      if (bal <= 0) { toast(`${kid.name} has no stars to take off.`, 'warn'); return; }
      amount = Math.min(amount, bal);
      const ok = await confirmDialog({ icon: '➖', title: `Take ⭐ ${amount} off ${esc(kid.name)}?`, text: reason ? esc(reason) : '', yes: 'Take off', danger: true });
      if (!ok) return;
      state.ledger.push({ id: uid(), kidId: kid.id, type: 'adjust', points: -amount, ts: Date.now(), doneAt: Date.now(), label: reason || 'Stars taken off', icon: '➖', refId: null });
    } else {
      const id = uid();
      state.ledger.push({ id, kidId: kid.id, type: 'adjust', points: amount, ts: Date.now(), doneAt: Date.now(), label: reason || 'Bonus stars', icon: '🌟', refId: null });
      state.unseen.push(id);
      toast(`Added ${starCount(amount)}. ${kid.name} will see them arrive.`);
    }
    view.adjust = { amount: '1', reason: '' };
    save();
    render();
  });

  ['pointerdown', 'keydown', 'input'].forEach((t) => document.addEventListener(t, bumpIdle, { passive: true }));
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      if (parentUnlocked && !choosing) lockParent();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (parentUnlocked && away > PARENT_IDLE_MS) lockParent();
    choosing = false;
    if (away > 60000) {
      // On iPad a home-screen app is usually resumed, not reloaded, so count a return after a minute away as a new open.
      pickScene();
    }
  });
  // Re-render at midnight-ish so streaks and "today" stay right if the app is left open.
  setInterval(() => { if (!document.querySelector('.modal') && view.screen !== 'parent') render(); }, 5 * 60000);

  // Stop pinch zoom and double-tap zoom on iOS, which kids trigger by accident.
  document.addEventListener('gesturestart', (e) => e.preventDefault());

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller;
      let reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        // A new version was installed: reload once so it's used, unless someone is mid-edit.
        if (!hadController || reloaded || $('#modal-root').children.length || parentUnlocked) return;
        reloaded = true;
        location.reload();
      });
      navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker not registered', err));
    });
  }

  pickScene();
  render();
  window.__familyRewards = { version: APP_VERSION }; // handy for checking the loaded version
})();
