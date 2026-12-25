/* Family Rewards: a kids' chores and rewards app.
 * This file holds the data, the rules, the PIN, the grown-ups' pages and backups. world.js draws the children's side.
 * Everything is stored on this device. No accounts, no network calls.
 */
(() => {
  'use strict';
  // An old saved page can fetch this newer file while a device is updating. Fetch the new page, once by itself.
  if (typeof createWorlds !== 'function' || typeof SCENES === 'undefined' || typeof createVoices !== 'function') {
    const again = () => Promise.all(['./', './index.html'].map((u) => fetch(u, { cache: 'reload' }))).catch(() => {}).then(() => location.reload());
    let tried = true;
    try { tried = sessionStorage.getItem('updating') === '1'; sessionStorage.setItem('updating', '1'); } catch { /* ask instead */ }
    if (!tried) { again(); return; }
    const b = document.createElement('button');
    b.textContent = 'Tap to finish updating';
    b.style.cssText = 'position:fixed;inset:0;margin:auto;width:280px;height:72px;font:700 20px system-ui;border:0;border-radius:18px;background:#0E7A4F;color:#fff';
    b.onclick = again;
    document.body.append(b);
    return;
  }

  // ---------- constants ----------
  const APP_VERSION = '2.0.0';
  const STORE_KEY = 'familyRewards.v1';
  const LOCK_KEY = 'familyRewards.pinLock';
  const APP_ID = 'family-rewards';
  const BACKUP_FORMAT = 1;
  const PIN_ITERATIONS = 150000;
  const PARENT_IDLE_MS = 3 * 60 * 1000;
  const BACKUP_REMIND_DAYS = 7;
  const DAY_MS = 86400000;
  const MAX_IMPORT_BYTES = 40 * 1024 * 1024; // recordings make backups bigger;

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
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** A picture in a line of text: paper art, or the emoji itself if a grown-up typed their own. */
  const pic = (e) => `<span class="emo">${picture(e)}</span>`;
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
  /** The paper animal closest to the emoji a child had before version 2. */
  function petFor(avatar) {
    const own = Object.keys(PETS).find((p) => PETS[p][1] === avatar);
    return own || PET_FOR[avatar] || 'panda';
  }
  function defaultState() {
    return { version: 1, pin: null, kids: [], tasks: [], rewards: [], ledger: [], claims: [], recovery: null, unseen: [], retry: [], asks: [], treats: [], settings: { lastBackupAt: null, createdAt: Date.now(), sound: false } };
  }

  // Added in 1.3.0, all optional so older saved data and backups still load:
  //   pin.len        how many numbers the PIN has, so the pad can check it as soon as the last one goes in
  //   kid.words      'all' | 'short' | 'none' (kid.pictureMode is still written for older versions of the app)
  //   kid.goalId     the reward this child is saving for
  //   task.word, reward.word   one short word for new readers
  //   task.once      true if the job can be done once a day
  //   unseen         ledger ids of stars the child hasn't watched arrive yet
  //   retry          jobs a grown-up declined, so the child sees a gentle "try again"
  // Added in 2.0.0, all optional too:
  //   kid.world, kid.pet   the paper world and animal the child picked (no world yet: they choose on their next visit)
  //   asks                 rewards a child has asked for, waiting for a grown-up
  //   treats               ledger ids of rewards given since the child last looked, so they can enjoy the moment
  /** Checks and cleans a state object (from storage or a backup). Returns null if it isn't usable. */
  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    for (const key of ['kids', 'tasks', 'rewards', 'ledger', 'claims', 'unseen', 'retry', 'asks', 'treats']) {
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
      goalId: isStr(k.goalId, 40) ? k.goalId : null,
      world: SCENES[k.world] ? k.world : null, pet: PETS[k.pet] ? k.pet : petFor(k.avatar)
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
    s.asks = (raw.asks || []).filter((a) => a && isStr(a.id, 40) && isStr(a.kidId, 40) && isStr(a.rewardId, 40) && isNum(a.ts)).map((a) => ({ id: a.id, kidId: a.kidId, rewardId: a.rewardId, ts: a.ts }));
    s.treats = (raw.treats || []).filter((id) => isStr(id, 40)).slice(-50);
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
  const rewardsFor = (kid) => state.rewards.filter((r) => forKid(r, kid)).sort((a, b) => a.cost - b.cost);
  /** The reward at the end of the child's path: the one they chose, or the next one they can't afford yet, which then stays put. */
  function goalOf(kid) {
    const list = rewardsFor(kid);
    if (!list.length) return null;
    const chosen = list.find((r) => r.id === kid.goalId);
    if (chosen) return chosen;
    const bal = shownBalance(kid.id);
    const next = list.find((r) => r.cost > bal) || list[list.length - 1];
    kid.goalId = next.id;
    save();
    return next;
  }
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
  const view = { screen: 'home', kidId: null, from: null, parentTab: 'today', week: weekStart(Date.now()), adjustKid: null, adjust: { amount: '1', reason: '' } };
  let parentUnlocked = false;
  let idleTimer = null;

  // ---------- rendering ----------
  /** Kids' screens belong to world.js; the first-run page and the grown-ups' pages are drawn here. */
  function render() {
    const app = $('#app');
    const kidsScreen = !!state.pin && !(view.screen === 'parent' && parentUnlocked) && state.kids.length > 0;
    const kid = kidsScreen && view.screen === 'kid' ? kidById(view.kidId) : null;
    document.documentElement.classList.toggle('kids-on', kidsScreen);
    app.classList.toggle('kids', kidsScreen);
    if (kid) { worlds.render(kid); return; }
    if (kidsScreen) { view.screen = 'home'; worlds.leave(); worlds.doors(state.kids); return; }
    worlds.leave();
    // Redrawing replaces every button, so remember which one had the focus and give it back afterwards.
    const keyOf = (el) => [el.dataset.action, el.dataset.id, el.dataset.tab, el.dataset.dir].join('|');
    const focused = document.activeElement && app.contains(document.activeElement) && document.activeElement.closest('[data-action]');
    const focusKey = focused ? keyOf(focused) : null;
    if (!state.pin) app.innerHTML = renderWelcome();
    else if (view.screen === 'parent' && parentUnlocked) app.innerHTML = renderParent();
    else { view.screen = 'home'; app.innerHTML = renderNoKids(); }
    if (focusKey) { const el = [...app.querySelectorAll('[data-action]')].find((x) => keyOf(x) === focusKey); if (el) el.focus({ preventScroll: true }); }
  }

  function renderWelcome() {
    return `<div class="first"><div class="land-box" aria-hidden="true">${worlds.sceneBackdrop('tree')}</div><section class="welcome">
        <span class="mascot" aria-hidden="true">${art('panda')}</span>
        <h1>Family Rewards</h1>
        <p>Jobs and kindness make a little paper world grow. Everything stays on this device.</p>
        <p>First, choose a grown-up PIN, so kids can’t give themselves stars.</p>
        <button class="btn btn-ok btn-wide" data-action="setup">${icon('lock')} Choose a PIN</button>
        <button class="btn btn-wide" data-action="importBackup">${icon('open')} Restore from a backup</button>
      </section></div>`;
  }
  function renderNoKids() {
    return `<div class="first"><div class="land-box" aria-hidden="true">${worlds.sceneBackdrop('tree')}</div><section class="welcome">
        <span class="mascot" aria-hidden="true">${art('panda')}</span><h1>Nobody lives here yet</h1><p>A grown-up can add the children.</p>
        <button class="btn btn-ok btn-wide" data-action="openParent">${icon('lock')} Grown-ups</button></section></div>`;
  }

  // ---------- grown-ups ----------
  const PAGES = {
    today: ['Today', ''], tasks: ['Jobs', 'What the children can do for stars'], rewards: ['Rewards', 'What stars can be swapped for'], kids: ['Children', 'Names, animals and worlds'],
    points: ['Give or take stars', 'For anything that isn’t a job'], history: ['History', 'Every star, week by week'], voices: ['Your voice', 'The children hear you say each name'],
    settings: ['Settings and backup', ''], help: ['How it works', 'A quick guide for grown-ups']
  };
  function renderParent() {
    const id = PAGES[view.parentTab] ? view.parentTab : 'today';
    const from = kidById(view.from);
    const body = { today: renderToday, kids: renderParentKids, tasks: renderParentTasks, rewards: renderParentRewards, points: renderParentPoints, history: renderParentHistory, voices: renderVoices, settings: renderParentSettings, help: renderParentHelp }[id]();
    const sub = id === 'today' ? new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : PAGES[id][1];
    const up = ['today', 'Today'];
    return `<div class="parent-view" data-page="${id}">
        <header class="ghead"><div class="in">
          <div><h1>${PAGES[id][0]}</h1>${sub ? `<p>${sub}</p>` : ''}</div>
          ${id === 'today' ? `<button class="btn btn-sun" data-action="lockParent" data-back="1">${icon('lock')} ${from ? `Back to ${esc(from.name)}` : 'Lock'}</button>` : `<button class="btn btn-sun" data-action="parentTab" data-tab="${up[0]}">${icon('back')} ${up[1]}</button>`}
        </div></header>
        <div class="in pbody">${body}</div>
      </div>`;
  }

  /** One letter: a finished job, or a reward a child would like. */
  function claimRow(c) {
    const kid = kidById(c.kidId), t = taskById(c.taskId);
    if (!kid || !t) return '';
    const day = dayKey(c.ts) === dayKey(Date.now()) ? 'today' : fmtDate(c.ts, { weekday: 'short', day: 'numeric', month: 'short' });
    return `<li class="letter" data-kind="job"><span class="lpic">${picture(t.icon)}</span>
        <div class="lmain"><strong>${esc(t.title)}</strong><small>${esc(kid.name)} · ${starCount(t.points)} · ${day}, ${fmtTime(c.ts)}</small></div>
        <div class="acts"><button class="btn" data-action="reject" data-id="${esc(c.id)}" aria-label="Not yet: ${esc(t.title)}, ${esc(kid.name)}">Not yet</button>
          <button class="btn btn-ok" data-action="approve" data-id="${esc(c.id)}" aria-label="Yes: ${esc(t.title)}, ${esc(kid.name)}">${icon('tick')} Yes</button></div></li>`;
  }
  function askRow(a) {
    const kid = kidById(a.kidId), r = rewardById(a.rewardId);
    if (!kid || !r) return '';
    const left = balance(kid.id) - r.cost;
    return `<li class="letter" data-kind="ask"><span class="lpic">${picture(r.icon)}</span>
        <div class="lmain"><strong>${esc(kid.name)} would like ${esc(r.title)}</strong><small>${left >= 0 ? `Uses ${starCount(r.cost)}, leaving ${left}` : `Needs ${starCount(-left)} more`}</small></div>
        <div class="acts"><button class="btn" data-action="refuse" data-id="${esc(a.id)}" aria-label="Not yet: ${esc(r.title)}, ${esc(kid.name)}">Not yet</button>
          <button class="btn btn-ok" data-action="grant" data-id="${esc(a.id)}" ${left < 0 ? 'disabled' : ''} aria-label="Yes: ${esc(r.title)}, ${esc(kid.name)}">${icon('tick')} Yes</button></div></li>`;
  }

  function renderToday() {
    cleanOrphans();
    const jobs = state.claims.slice().sort((a, b) => a.ts - b.ts), asks = state.asks, n = jobs.length + asks.length;
    const overdue = backupOverdue();
    const kids = state.kids.map((k) => {
      const goal = goalOf(k), bal = balance(k.id), days = streak(k.id);
      const today = new Set(state.ledger.filter((e) => e.kidId === k.id && e.type === 'earn' && dayKey(e.doneAt) === dayKey(Date.now())).map((e) => e.id)).size;
      return `<div class="kidrow"><span class="lpic">${art(k.pet)}</span><div>
          <strong>${esc(k.name)}</strong>${goal ? `<div class="bar" aria-hidden="true"><i style="width:${Math.min(100, (bal / goal.cost) * 100)}%"></i></div>` : ''}
          <small>${goal ? `${bal} of ${starCount(goal.cost)} for ${esc(goal.title)}` : starCount(bal)}</small>
          <small>${today} done today${unseenFor(k.id).length ? ` · ${unseenFor(k.id).length} to open` : ''}${days > 1 ? ` · ${days} days in a row` : ''}</small>
          <button class="btn" data-action="kindStar" data-id="${esc(k.id)}">${icon('star')} A star for kindness</button></div></div>`;
    }).join('');
    const link = (tab, ic, label, extra = '') => `<li><button data-action="parentTab" data-tab="${tab}"><span class="ltab">${icon(ic)}</span><span>${label}${extra ? `<small>${extra}</small>` : ''}</span>${icon('next')}</button></li>`;
    return `${state.kids.length && state.tasks.length ? '' : setupHint()}
      ${overdue ? `<div class="note" data-testid="backup-line"><span>${lastBackupText()}. It’s a good time to save one.</span><button class="btn" data-action="exportBackup">${icon('save')} Save a backup</button></div>` : ''}
      <div class="cols">
        <section><h2>${n ? `${n === 1 ? 'One letter' : `${n} letters`} waiting for you` : 'Letters'}</h2>
          ${n ? `<ul class="letters">${asks.map(askRow).join('')}${jobs.map(claimRow).join('')}</ul>${jobs.length > 1 ? `<button class="btn btn-ok" data-action="approveAll">${icon('tick')} Yes to all ${jobs.length} jobs</button>` : ''}`
    : '<p class="none">Nothing is waiting. When a child taps “I did it”, their letter shows here.</p>'}</section>
        <section><h2>The children</h2>${kids || '<p class="none">No children yet.</p>'}</section>
      </div>
      <section><h2>Everything else</h2><ul class="links">
        ${link('tasks', 'broom', 'Jobs', `${state.tasks.length} set up`)}${link('rewards', 'gift', 'Rewards', `${state.rewards.length} set up`)}
        ${link('kids', 'kids', 'Children', state.kids.map((k) => esc(k.name)).join(', '))}${link('points', 'star', 'Give or take stars')}
        ${link('history', 'week', 'History')}${link('voices', 'mic', 'Your voice', voices.canRecord() ? '' : 'Not available in this browser')}
        ${link('settings', 'gear', 'Settings and backup', lastBackupText())}${link('help', 'book', 'How it works')}</ul></section>`;
  }

  function setupHint() {
    const step = (done, tab, label, text) => `<li class="${done ? 'done' : ''}"><button data-action="parentTab" data-tab="${tab}">${done ? icon('tick') : ''}<span><strong>${label}</strong><small>${text}</small></span></button></li>`;
    return `<section class="hint"><h2>Getting started</h2><ol>${step(state.kids.length, 'kids', 'Add the children', 'Their names stay on this device.')}${step(state.tasks.length, 'tasks', 'Add some jobs', 'Your own, or the starter ideas.')}${step(state.rewards.length, 'rewards', 'Add some rewards', 'Each with a price in stars.')}</ol><p>Then lock and hand over the iPad. Each child picks their own world and animal.</p></section>`;
  }

  const kidScope = (item) => (item.kidIds.length ? item.kidIds.map((id) => kidById(id)).filter(Boolean).map((k) => esc(k.name)).join(' and ') || 'Everyone' : 'Everyone');
  const itemRow = (action, x, title, small, right) => `<li class="item"><button data-action="${action}" data-id="${esc(x.id)}" aria-label="Edit ${esc(title)}"><span class="lpic">${right.pic}</span><span class="lmain"><strong>${esc(title)}</strong><small>${small}</small></span>${right.stars ? `<span class="cost">${right.stars} ${starSvg}</span>` : ''}<span class="edit">${icon('edit')}</span></button></li>`;
  const starSvg = `<svg class="st" viewBox="0 0 40 40" aria-hidden="true">${pieces([star(20, 21, 16, '#FFB81C', { join: 5, ns: 1 })])}</svg>`;

  function renderParentKids() {
    return `<ul class="items">${state.kids.map((k) => itemRow('editKid', k, k.name, `${{ none: 'Pictures only', short: 'One short word', all: 'Pictures and words' }[k.words]} · ${k.world ? { tree: 'Treetop hideout', lagoon: 'Rainbow lagoon' }[k.world] : 'Picks a world on the next visit'}`, { pic: art(k.pet), stars: balance(k.id) || '0' })).join('') || '<li class="none">No children yet.</li>'}</ul>
      <button class="btn btn-ok" data-action="editKid">${icon('plus')} Add a child</button>`;
  }

  function renderParentTasks() {
    const section = (kind, title, add, label) => {
      const list = state.tasks.filter((t) => t.kind === kind);
      return `<section><h2>${title}</h2><ul class="items">${list.map((t) => itemRow('editTask', t, t.title, `${kidScope(t)} · ${t.once ? 'Once a day' : 'Any number of times'}`, { pic: picture(t.icon), stars: t.points })).join('') || '<li class="none">None yet.</li>'}</ul>
        <div class="actions"><button class="btn btn-ok" data-action="editTask" data-kind="${kind}">${icon('plus')} ${label}</button>${add}</div></section>`;
    };
    const many = state.tasks.filter((t) => t.kind === 'chore' && !t.once).length;
    return `${section('chore', 'Jobs', many > 1 ? '<button class="btn" data-action="allOnce">Make all jobs once a day</button>' : '', 'Add a job')}
      ${section('behaviour', 'Kind and helpful', '', 'Add something kind')}
      <button class="btn" data-action="starter" data-what="tasks">Add the starter ideas</button>`;
  }

  function renderParentRewards() {
    const list = state.rewards.slice().sort((a, b) => a.cost - b.cost);
    return `<ul class="items">${list.map((r) => itemRow('editReward', r, r.title, kidScope(r), { pic: picture(r.icon), stars: r.cost })).join('') || '<li class="none">None yet.</li>'}</ul>
      <div class="actions"><button class="btn btn-ok" data-action="editReward">${icon('plus')} Add a reward</button><button class="btn" data-action="starter" data-what="rewards">Add the starter ideas</button></div>
      <p class="muted">Children see these any time. Stars only change hands when you say yes. Nothing here costs real money.</p>`;
  }

  function renderParentPoints() {
    if (!state.kids.length) return setupHint();
    if (!kidById(view.adjustKid)) view.adjustKid = state.kids[0].id;
    const kid = kidById(view.adjustKid);
    return `<div class="chips" role="group" aria-label="Which child">${state.kids.map((k) => `<button class="chip" aria-pressed="${k.id === kid.id}" data-action="adjustKid" data-id="${esc(k.id)}"><span class="cpic">${art(k.pet)}</span> ${esc(k.name)}</button>`).join('')}</div>
      <p class="big-balance">${esc(kid.name)} has <b data-testid="adjust-balance">${balance(kid.id)}</b> ${starSvg}</p>
      <form class="adjust-form" data-form="adjust">
        <label class="field"><span>How many stars</span><span class="stepper"><button type="button" class="btn" data-step="-1" aria-label="Fewer">${icon('minus')}</button>
          <input type="number" name="amount" min="1" max="1000" value="${esc(view.adjust.amount)}" inputmode="numeric"><button type="button" class="btn" data-step="1" aria-label="More">${icon('plus')}</button></span></label>
        <label class="field"><span>What for? (optional)</span><input type="text" name="reason" maxlength="60" value="${esc(view.adjust.reason)}" placeholder="e.g. Helped with the shopping"></label>
        <div class="actions"><button type="submit" class="btn btn-ok" name="dir" value="plus">${icon('plus')} Give stars</button><button type="submit" class="btn btn-no" name="dir" value="minus">${icon('minus')} Take stars off</button></div>
      </form>`;
  }

  /** Bar chart of stars earned in each of the last few weeks, newest on the right. */
  function weeklyChart(kid, weeks, plain = false) {
    const thisWeek = weekStart(Date.now());
    const data = Array.from({ length: weeks }, (_, i) => {
      const from = addDays(thisWeek, -7 * (weeks - 1 - i)), to = addDays(from, 7);
      const earned = state.ledger.filter((e) => e.kidId === kid.id && e.type === 'earn' && e.doneAt >= from && e.doneAt < to);
      return { from, stars: earned.reduce((n, e) => n + e.points, 0), jobs: earned.length, now: from === thisWeek };
    });
    const max = Math.max(1, ...data.map((d) => d.stars));
    return `<div class="wchart" role="img" aria-label="Stars each week for ${esc(kid.name)}: ${data.map((d) => d.stars).join(', ')}">${data.map((d) => `<div class="wcol ${d.now ? 'now' : ''}"><span class="wnum">${d.stars}</span><span class="wtrack"><span class="wfill" style="height:${Math.round((d.stars / max) * 100)}%;background:${esc(kid.color)}"></span></span>${plain ? '' : `<span class="wlab">${d.now ? 'Now' : fmtDate(d.from, { day: 'numeric', month: 'short' })}</span><span class="wjobs">${d.jobs} ${d.jobs === 1 ? 'job' : 'jobs'}</span>`}</div>`).join('')}</div>`;
  }
  /** A child's own week: a star for each day, and how the last weeks went. */
  function weekSheet(kid, card) {
    const start = weekStart(Date.now()), today = dayKey(Date.now()), days = streak(kid.id), all = kid.words === 'all';
    const strip = Array.from({ length: 7 }, (_, i) => {
      const from = addDays(start, i), n = earnedBetween(kid.id, from, addDays(start, i + 1));
      return `<div class="day ${dayKey(from) === today ? 'today' : ''} ${n ? 'has' : ''}"><span>${new Date(from).toLocaleDateString(undefined, { weekday: 'narrow' })}</span>${n ? starSvg : '<i class="gap"></i>'}<b>${n || ''}</b></div>`;
    }).join('');
    const total = earnedBetween(kid.id, start, addDays(start, 7));
    return card(kid, `<div class="week"><h2 class="${all || kid.words === 'short' ? '' : 'sr-only'}">${all ? 'My week' : 'week'}</h2><div class="week-strip" role="img" aria-label="${starCount(total)} this week">${strip}</div>
      ${all ? `<p>${starCount(total)} this week${days > 1 ? `, and ${days} days in a row` : ''}.</p>` : ''}${weeklyChart(kid, 6, !all)}</div>`, { cls: 'wide' });
  }

  function renderParentHistory() {
    const from = view.week, to = addDays(from, 7), isThisWeek = from === weekStart(Date.now());
    const entries = state.ledger.filter((e) => e.ts >= from && e.ts < to).sort((a, b) => b.ts - a.ts);
    const sum = (list) => list.reduce((s, e) => s + e.points, 0);
    const summary = state.kids.map((k) => {
      const mine = entries.filter((e) => e.kidId === k.id), adj = sum(mine.filter((e) => e.type === 'adjust'));
      return `<div class="sumrow"><span class="lpic">${art(k.pet)}</span><strong>${esc(k.name)}</strong><span>Earned <b>${sum(mine.filter((e) => e.type === 'earn'))}</b></span><span>Spent <b>${-sum(mine.filter((e) => e.type === 'redeem'))}</b></span><span>Extra <b>${adj > 0 ? '+' : ''}${adj}</b></span></div>`;
    }).join('');
    let lastDay = '';
    const rows = entries.map((e) => {
      const kid = kidById(e.kidId), dk = dayKey(e.ts), head = dk !== lastDay ? `<li class="dayhead"><h3>${fmtDate(e.ts, { weekday: 'long', day: 'numeric', month: 'short' })}</h3></li>` : '';
      lastDay = dk;
      const type = e.type === 'earn' ? 'Job' : e.type === 'redeem' ? 'Reward' : e.points < 0 ? 'Taken off' : 'Extra';
      return `${head}<li class="hist"><span class="lpic">${e.icon === '➖' ? icon('minus') : picture(e.icon || '⭐')}</span><span class="lmain"><strong>${esc(e.label || type)}</strong><small>${kid ? esc(kid.name) : 'Removed child'} · ${type} · ${fmtTime(e.ts)}</small></span><span class="cost ${e.points < 0 ? 'neg' : ''}">${e.points > 0 ? '+' : '−'}${Math.abs(e.points)}</span><button class="btn" data-action="undo" data-id="${esc(e.id)}" aria-label="Undo ${esc(e.label || type)}">${icon('undo')} Undo</button></li>`;
    }).join('');
    return `<div class="week-nav"><button class="btn" data-action="week" data-dir="-1" aria-label="Previous week">${icon('back')}</button>
        <strong>${isThisWeek ? 'This week,' : 'Week of'} ${fmtDate(from, { day: 'numeric', month: 'short' })} to ${fmtDate(addDays(from, 6), { day: 'numeric', month: 'short' })}</strong>
        <button class="btn" data-action="week" data-dir="1" ${isThisWeek ? 'disabled' : ''} aria-label="Next week">${icon('next')}</button></div>
      <div class="sums">${summary}</div><ul class="histlist">${rows || '<li class="none">Nothing happened this week.</li>'}</ul>
      ${state.kids.length ? `<section><h2>Stars each week</h2><div class="charts">${state.kids.map((k) => `<div><h3>${esc(k.name)}</h3>${weeklyChart(k, 8)}</div>`).join('')}</div></section>` : ''}`;
  }

  // ---------- recording names ----------
  let recording = null; // { id, stop }
  let voiceNote = '';
  function renderVoices() {
    const row = (x) => { const on = recording && recording.id === x.id, has = voices.has(x.id); return `<li class="voice" data-voice="${esc(x.id)}"><span class="lpic">${picture(x.icon)}</span><strong>${esc(x.title)}</strong><div class="acts">${has && !on ? `<button class="btn" data-action="playVoice" data-id="${esc(x.id)}" aria-label="Play ${esc(x.title)}">${icon('play')} Play</button><button class="btn" data-action="dropVoice" data-id="${esc(x.id)}" aria-label="Remove the recording of ${esc(x.title)}">${icon('bin')}</button>` : ''}<button class="btn ${on ? 'btn-no' : ''}" data-action="record" data-id="${esc(x.id)}" ${voices.canRecord() ? '' : 'disabled'} aria-label="${on ? 'Stop' : 'Record'} ${esc(x.title)}">${on ? `${icon('stop')} Stop` : `${icon('mic')} ${has ? 'Again' : 'Record'}`}</button></div></li>`; };
    const list = (title, items) => (items.length ? `<section><h2>${title}</h2><ul class="items">${items.map(row).join('')}</ul></section>` : '');
    return `<p class="note" role="status">${esc(voiceNote || (voices.canRecord() ? 'Press Record, say the name, then press Stop. Recordings stay on this device and go into your backups.' : 'This browser can’t record. Open the app in Safari or Chrome to try it.'))}</p>${list('Jobs', state.tasks)}${list('Rewards', state.rewards.slice().sort((a, b) => a.cost - b.cost))}`;
  }
  async function recordVoice(id) {
    if (recording) { const same = recording.id === id; recording.stop(); if (same) return; await new Promise((r) => setTimeout(r, 250)); }
    let r;
    try { r = await voices.record(); } catch (e) {
      voiceNote = e && e.name === 'NotFoundError' ? 'No microphone was found on this device.' : 'The microphone is blocked. Allow it for this app in your device’s settings, then try again.';
      render();
      return;
    }
    voiceNote = '';
    recording = { id, stop: r.stop };
    render();
    const got = await r.done;
    recording = null;
    if (got) voices.put(id, got.type, got.data);
    if (view.parentTab === 'voices') render();
  }

  function renderParentSettings() {
    return `<section><h2>Backup</h2><p data-testid="settings-last-backup"><strong>${lastBackupText()}</strong></p>
        <p class="muted">Everything lives only on this device. A backup file keeps your children’s worlds, jobs, rewards, history, recordings and PIN safe if the iPad is reset or replaced. Keep it somewhere private, like iCloud Drive.</p>
        <div class="actions"><button class="btn btn-ok" data-action="exportBackup">${icon('save')} Save a backup</button><button class="btn" data-action="importBackup">${icon('open')} Restore a backup</button></div></section>
      <section><h2>Sounds</h2><p class="muted">Soft paper pops in the children’s worlds, and a chime when a reward is reached.</p>
        <button class="btn" data-action="toggleSound" data-testid="sound-toggle" aria-pressed="${state.settings.sound}">${icon(state.settings.sound ? 'sound' : 'mute')} Sounds are ${state.settings.sound ? 'on' : 'off'}</button></section>
      <section><h2>PIN</h2><p class="muted" data-testid="recovery-line">${state.recovery ? `Your recovery question: <strong>${esc(state.recovery.question)}</strong>` : 'No recovery question yet. Without one, a forgotten PIN means erasing the app or restoring a backup.'}</p>
        <div class="actions"><button class="btn" data-action="changePin">${icon('lock')} Change the PIN</button><button class="btn" data-action="editRecovery">${state.recovery ? 'Change the recovery question' : 'Set a recovery question'}</button></div></section>
      <section><h2>Start over</h2><p class="muted">Removes everything from this device, including the PIN. Save a backup first if you might want it back.</p>
        <button class="btn btn-no" data-action="eraseAll">${icon('bin')} Erase everything</button></section>
      <p class="muted">Family Rewards ${APP_VERSION} · ${navigator.serviceWorker && navigator.serviceWorker.controller ? 'Ready to work offline' : 'Works offline after the next launch'}</p>`;
  }

  function renderParentHelp() {
    const sec = (title, body, open) => `<details ${open ? 'open' : ''}><summary>${title}${icon('next')}</summary><div>${body}</div></details>`;
    return `<div class="help">
      ${sec('A child’s world', `<ul><li>Each child picks a world and an animal the first time they open their door. You can change both in <b>Children</b>.</li>
        <li>Jobs hang from the branch or float on the water. A white edge means a job can be done now. If there are more than fit, push the line sideways.</li>
        <li>Every job you say yes to unfolds one new thing that stays. After 12 things the place is full, and the next parcel opens a new one. The arrows walk back to older places.</li>
        <li>The animal walks toward the reward your child is saving for, one step for each star.</li>
        <li>Tapping the star number shows their week.</li></ul>`, true)}
      ${sec('Letters and parcels', `<ul><li><b>I did it</b> turns the job into a letter to you. The number on the lock shows how many are waiting.</li>
        <li><b>Yes</b> turns it into a parcel. Your child opens it, so the stars land while they’re watching.</li>
        <li><b>Not yet</b> gives no stars, and the job shows a yellow arrow for the rest of the day.</li>
        <li>Both can be undone for a few seconds. History can undo a yes later.</li>
        <li>A child who tapped by mistake can tap the letter and take it back. No PIN is needed, because no stars have changed.</li></ul>`)}
      ${sec('Jobs, and kind and helpful things', `<ul><li><b>Once a day</b> shows a tick until tomorrow. <b>Any number of times</b> can be done again straight away.</li>
        <li>Each is worth 1 to 100 stars. Up to 5 show as a row a little one can count.</li>
        <li><b>Who is it for?</b> shows something to only one child.</li><li>Deleting a job keeps the stars and the things that grew from it.</li></ul>`)}
      ${sec('Rewards', `<ul><li>A child taps the reward at the end of the path to choose another one to walk to.</li><li>When they reach it they can tap <b>Yes please</b>, and it comes to you as a letter. The stars are used when you say yes.</li>
        <li>Up to ${25} stars, each plank or stone is one star. For bigger prices each one is worth several, and the number shows how many are left.</li></ul>`)}
      ${sec('Your voice, and words', `<ul><li>In <b>Your voice</b>, record the name of each job and reward. It plays when a child taps it, so they don’t need to read.</li>
        <li><b>Words on their screens</b> can be all words, one short word, or pictures only.</li></ul>`)}
      ${sec('Stars and history', `<ul><li><b>A star for kindness</b> sends a surprise parcel. <b>Give or take stars</b> does any number, with a reason.</li><li>Stars can’t go below zero.</li>
        <li>History runs from Monday to Sunday. Undoing an entry takes its stars back, and the newest thing in the world goes with it.</li><li>Days in a row counts the days your child did something, even if you said yes later.</li></ul>`)}
      ${sec('Backups and a new device', `<ul><li>On an iPad, choose <b>Save to Files</b>. The file has today’s date in its name.</li><li>You’ll see a reminder after 7 days.</li>
        <li>Restoring replaces everything on the device, including the PIN. It always asks first.</li><li>Backups from older versions work too.</li><li>Keep the files private, because they hold your children’s names and your recordings.</li></ul>`)}
      ${sec('PIN and safety', `<ul><li>The PIN is stored only as a scrambled code. After 5 wrong tries the pad pauses, and for longer each time after that.</li>
        <li>These pages lock after 3 minutes without a tap, or when you leave the app. A half-filled form comes back when you unlock, for up to 30 minutes.</li>
        <li>Set a <b>recovery question</b> in Settings. Without one, a lost PIN means restoring a backup or starting fresh.</li></ul>`)}
      ${sec('Installing and updates', `<ul><li>On an iPad, open the link in Safari, tap Share, then <b>Add to Home Screen</b>. Always use that icon, because Safari tabs keep separate data.</li><li>On Android, open the link in Chrome and choose <b>Install app</b>.</li>
        <li>It works without internet once it has been opened. To get a new version, close the app fully and open it again.</li></ul>`)}</div>`;
  }

  function cleanOrphans() {
    const before = state.claims.length + state.asks.length;
    state.claims = state.claims.filter((c) => kidById(c.kidId) && taskById(c.taskId));
    state.asks = state.asks.filter((a) => kidById(a.kidId) && rewardById(a.rewardId));
    if (state.claims.length + state.asks.length !== before) save();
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
  document.addEventListener('click', (e) => { const b = e.target.closest('#app [data-action], #app [data-act]'); if (b) lastTapped = b; }, true);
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
    const out = $('.x, [data-r="0"], [data-m="cancel"]', top) || $('[data-r="1"]', top);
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
    const back = opener.isConnected ? opener : [...document.querySelectorAll('#app [data-action], #app [data-act]')].find((x) => x.dataset.action === d.action && x.dataset.act === d.act && x.dataset.id === d.id);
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

  /** Asks a grown-up a question. `icon` is the name of a line icon. Resolves true for yes, false for no. */
  function confirmDialog({ icon: ic = '', title, text = '', yes = 'Yes', no = 'Cancel', danger = false }) {
    return new Promise((resolve) => {
      const wrap = openModal(`<div class="dialog">${ic ? `<div class="dialog-icon ${danger ? 'danger' : ''}">${icon(ic)}</div>` : ''}<h2>${title}</h2>${text ? `<p>${text}</p>` : ''}
          <div class="actions">${no ? `<button class="btn" data-r="0">${no}</button>` : ''}<button class="btn ${danger ? 'btn-no' : 'btn-ok'}" data-r="1">${yes}</button></div></div>`, { dismissable: false });
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r]');
        if (!b) return;
        wrap.remove();
        resolve(b.dataset.r === '1');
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
          <h2 class="pin-title">${esc(title)}</h2>
          ${subtitle ? `<div class="pin-sub">${esc(subtitle)}</div>` : ''}
          <div class="pin-dots" aria-live="polite"></div>
          <div class="pin-msg" role="alert"></div>
          <div class="pin-grid">${keys.map((k) => `<button class="pin-key ${k === 'ok' ? 'pin-ok' : ''}" data-k="${k}" aria-label="${k === 'back' ? 'Delete' : k === 'ok' ? 'Done' : k}">${k === 'back' ? icon('back') : k === 'ok' ? icon('tick') : k}</button>`).join('')}</div>
          <div class="actions pin-actions">${forgot ? '<button class="btn" data-forgot>Forgot PIN?</button>' : ''}<button class="btn pin-cancel" data-cancel>Cancel</button></div>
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
          <h2>Forgot the PIN?</h2>
          <p class="muted">Answer your recovery question to choose a new PIN.</p>
          <label class="field"><span>${esc(rec.question)}</span>
            <input type="text" name="answer" maxlength="100" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" required></label>
          <div class="form-msg" role="alert"></div>
          <div class="actions"><button type="button" class="btn" data-m="cancel">Cancel</button><button type="submit" class="btn btn-ok">Next</button></div>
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
      const ok = await confirmDialog({ icon: 'lock', title: 'Remove the recovery question?', text: 'A forgotten PIN will then mean erasing the app or restoring a backup.', yes: 'Remove', danger: true });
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
    handler, rec ? '<button type="button" class="btn btn-no" data-m="delete">Remove</button>' : '');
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

  // ---------- sounds ----------
  // Made on the fly with Web Audio, so there are no sound files. Silent until a grown-up turns sounds on.
  let audioCtx = null;
  function note(f, when = 0, len = 0.12, loud = 0.2) {
    if (!state.settings.sound) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      audioCtx = audioCtx || new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime + when, o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      if (len < 0.3) o.frequency.exponentialRampToValueAtTime(f * 1.6, t + len);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(loud, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len * 1.6);
      o.connect(g).connect(audioCtx.destination);
      o.start(t);
      o.stop(t + len * 2);
    } catch (e) { /* sound is a nice-to-have */ }
  }
  const pop = (f) => note(f);
  const chime = (big) => (big ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 783.99, 1046.5]).forEach((f, i) => note(f, 0.02 + i * 0.09, 0.3));

  // ---------- data changes ----------
  const waitingCount = () => state.claims.length + state.asks.length;
  /** ready, sent, done (once a day, finished), more (can be done again) or again (a grown-up said not yet). */
  function jobState(kid, t) {
    if (pendingFor(kid.id).some((c) => c.taskId === t.id)) return 'sent';
    if (doneToday(kid.id, t.id)) return t.once ? 'done' : 'more';
    return retryToday(kid.id, t.id) ? 'again' : 'ready';
  }
  function approveClaim(claimId) {
    const c = state.claims.find((x) => x.id === claimId);
    if (!c) return null;
    const t = taskById(c.taskId);
    state.claims = state.claims.filter((x) => x.id !== claimId);
    if (!t || !kidById(c.kidId)) { save(); return null; }
    const id = uid();
    state.ledger.push({ id, kidId: c.kidId, type: 'earn', points: t.points, ts: Date.now(), doneAt: c.ts, label: t.title, icon: t.icon, refId: t.id });
    state.unseen.push(id);
    clearRetry(c.kidId, c.taskId);
    save();
    return { claim: c, entry: id };
  }
  /** Takes back a yes, as long as the child hasn't opened the parcel yet. */
  function unapprove(list) {
    for (const { claim, entry } of list) {
      if (!state.unseen.includes(entry)) continue;
      state.ledger = state.ledger.filter((e) => e.id !== entry);
      state.unseen = state.unseen.filter((x) => x !== entry);
      putBack(claim);
    }
    save();
    render();
    say('Undone.');
  }
  function putBack(c) {
    if (kidById(c.kidId) && taskById(c.taskId) && !state.claims.some((x) => x.kidId === c.kidId && x.taskId === c.taskId)) state.claims.push(c);
  }
  /** "Not yet": the claim goes, the child sees a gentle "try again" today, and the grown-up can undo it for a few seconds. */
  function rejectClaim(claimId) {
    const c = state.claims.find((x) => x.id === claimId);
    if (!c) return;
    const kid = kidById(c.kidId), t = taskById(c.taskId);
    state.claims = state.claims.filter((x) => x.id !== claimId);
    clearRetry(c.kidId, c.taskId);
    state.retry = state.retry.filter((x) => dayKey(x.ts) === dayKey(Date.now()));
    state.retry.push({ kidId: c.kidId, taskId: c.taskId, ts: Date.now() });
    save();
    if (kid && t) toast(`${kid.name} will see a “try again” sign on ${t.title}.`, '', { label: 'Undo', fn: () => { clearRetry(c.kidId, c.taskId); putBack(c); save(); render(); say('Undone. It’s waiting again.'); } });
  }
  function giveStars(kid, amount, label, iconOf) {
    const id = uid();
    state.ledger.push({ id, kidId: kid.id, type: 'adjust', points: amount, ts: Date.now(), doneAt: Date.now(), label, icon: iconOf, refId: null });
    state.unseen.push(id);
    save();
    return id;
  }

  // ---------- the children's side ----------
  const voices = createVoices();
  const worlds = createWorlds({
    esc, state: () => state, kidById, unseenFor, shownBalance, tasksFor: (kid) => state.tasks.filter((t) => forKid(t, kid)), rewardsFor, goalOf, jobState, doneToday, shortWord, waitingCount,
    askFor: (kidId) => state.asks.find((a) => a.kidId === kidId && rewardById(a.rewardId)),
    treatFor: (kidId) => state.ledger.find((e) => e.kidId === kidId && state.treats.includes(e.id)),
    clearTreat(id) { state.treats = state.treats.filter((x) => x !== id); save(); },
    markSeen(ids) { state.unseen = state.unseen.filter((x) => !ids.includes(x)); save(); },
    claim(kid, t) {
      if (jobState(kid, t) === 'sent' || (t.once && doneToday(kid.id, t.id))) return false;
      state.claims.push({ id: uid(), kidId: kid.id, taskId: t.id, ts: Date.now() });
      clearRetry(kid.id, t.id);
      save();
      return true;
    },
    takeBack(kid, t) { state.claims = state.claims.filter((c) => !(c.kidId === kid.id && c.taskId === t.id)); save(); render(); },
    ask(kid, r) { if (!state.asks.some((a) => a.kidId === kid.id)) state.asks.push({ id: uid(), kidId: kid.id, rewardId: r.id, ts: Date.now() }); save(); render(); },
    unask(kid) { state.asks = state.asks.filter((a) => a.kidId !== kid.id); save(); render(); },
    setGoal(kid, id) { kid.goalId = id; save(); render(); },
    setWorld(kid, world, pet) { kid.world = world; kid.pet = pet; kid.avatar = PETS[pet][1]; save(); },
    openKid(id) { view.screen = 'kid'; view.kidId = id; render(); const k = kidById(id); if (k && k.world) worlds.treat(k); },
    goHome() { view.screen = 'home'; view.kidId = null; render(); },
    openGrown(kidId) { actions.openParent({ from: kidId }); },
    openModal: (html, o) => openModal(html, o), toast: (t) => toast(t), say: (t) => say(t), pop, chime, voices, weekSheet, reducedMotion, render: () => render()
  });

  // ---------- forms ----------
  /** The chosen picture always shows; the grid opens when it's tapped, so it doesn't push everything else down. */
  function iconPicker(name, icons, current, open) {
    const inList = icons.includes(current);
    return `<details class="pick" ${open ? 'open' : ''}><summary><span class="icon-preview" data-preview="${name}">${picture(current || '⭐')}</span><span>Change the picture</span></summary>
      <div class="icon-grid">${icons.map((ic) => `
      <label class="icon-opt"><input type="radio" name="${name}" value="${esc(ic)}" ${inList && ic === current ? 'checked' : ''}><span>${picture(ic)}</span></label>`).join('')}</div>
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
      <label class="chip chip-check"><input type="checkbox" name="kids" value="${esc(k.id)}" ${!item || !item.kidIds.length || item.kidIds.includes(k.id) ? 'checked' : ''}><span class="cpic">${art(k.pet)}</span> ${esc(k.name)}</label>`).join('')}</div></fieldset>`;
  }
  function stepper(name, value, min, max, label) {
    return `<label class="field"><span>${label}</span><span class="stepper">
      <button type="button" class="btn" data-step="-1" aria-label="Less">${icon('minus')}</button>
      <input type="number" name="${name}" min="${min}" max="${max}" value="${value}" inputmode="numeric" required>
      <button type="button" class="btn" data-step="1" aria-label="More">${icon('plus')}</button></span></label>`;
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
        <div class="actions">${extraButtons}<button type="button" class="btn" data-m="cancel">Cancel</button><button type="submit" class="btn btn-ok">Save</button></div>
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
      box.innerHTML = picture(pickIcon(fd, name) || '⭐');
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
    const used = new Set(state.kids.map((k) => k.pet));
    const pet = kid ? kid.pet : Object.keys(PETS).find((p) => !used.has(p)) || 'panda';
    const color = kid ? kid.color : COLORS[state.kids.length % COLORS.length];
    const handler = (fd) => {
      const name = String(fd.get('name') || '').trim().slice(0, 20);
      if (!name) return 'Please add a name.';
      const chosen = PETS[fd.get('pet')] ? fd.get('pet') : pet;
      const data = { name, pet: chosen, avatar: kid && kid.pet === chosen ? kid.avatar : PETS[chosen][1], world: SCENES[fd.get('world')] ? fd.get('world') : null, color: String(fd.get('color') || COLORS[0]), words: ['all', 'short', 'none'].includes(fd.get('words')) ? fd.get('words') : 'all' };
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
      const ok = await confirmDialog({ icon: 'bin', title: `Remove ${esc(kid.name)}?`,
        text: `This also removes their world, stars and history from this device.${alsoGone ? ` The ${alsoGone} set only for ${esc(kid.name)} will be removed too.` : ''}`, yes: 'Remove', danger: true });
      if (!ok) return false;
      state.kids = state.kids.filter((k) => k.id !== kid.id);
      state.ledger = state.ledger.filter((e) => e.kidId !== kid.id);
      state.tasks = state.tasks.filter((t) => !onlyTheirs(t));
      state.rewards = state.rewards.filter((r) => !onlyTheirs(r));
      for (const item of [...state.tasks, ...state.rewards]) item.kidIds = item.kidIds.filter((k) => k !== kid.id);
      state.claims = state.claims.filter((c) => c.kidId !== kid.id && taskById(c.taskId));
      state.retry = state.retry.filter((c) => c.kidId !== kid.id);
      state.asks = state.asks.filter((a) => a.kidId !== kid.id && rewardById(a.rewardId));
      [...tasksGone, ...rewardsGone].forEach((x) => voices.remove(x.id));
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
      <fieldset class="field"><legend>Animal</legend><div class="icon-grid pets-pick">${Object.entries(PETS).map(([p, [label]]) => `<label class="icon-opt"><input type="radio" name="pet" value="${p}" aria-label="${label}" ${p === pet ? 'checked' : ''}><span>${art(p)}</span></label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend>World</legend><div class="seg">${[['', 'They pick next visit'], ['tree', 'Treetop hideout'], ['lagoon', 'Rainbow lagoon']].map(([v, label]) => `<label><input type="radio" name="world" value="${v}" ${v === ((kid && kid.world) || '') ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div></fieldset>`,
    handler, kid ? '<button type="button" class="btn btn-no" data-m="delete">Remove</button>' : '', () => (id && !kidById(id) ? null : editKid(id)));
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
      const ok = await confirmDialog({ icon: 'bin', title: `Delete “${esc(t.title)}”?`, text: 'The stars and things already earned from it stay.', yes: 'Delete', danger: true });
      if (!ok) return false;
      state.tasks = state.tasks.filter((x) => x.id !== t.id);
      state.claims = state.claims.filter((c) => c.taskId !== t.id);
      voices.remove(t.id);
      state.retry = state.retry.filter((c) => c.taskId !== t.id);
      save();
      render();
      return true;
    };
    const once = t ? t.once : k === 'chore';
    return formSheet(t ? (t.kind === 'chore' ? 'Edit job' : 'Edit') : k === 'behaviour' ? 'Add something kind' : 'Add a job', `
      <label class="field"><span>Name</span><input type="text" name="title" maxlength="40" value="${t ? esc(t.title) : ''}" autocomplete="off" required></label>
      ${stepper('points', t ? t.points : 1, 1, 100, 'Stars')}
      ${kidChecks(t)}
      <fieldset class="field"><legend>How often?</legend><div class="seg">
        <label><input type="radio" name="often" value="once" ${once ? 'checked' : ''}><span>Once a day</span></label>
        <label><input type="radio" name="often" value="many" ${once ? '' : 'checked'}><span>Any number of times</span></label></div></fieldset>
      <fieldset class="field"><legend>Picture</legend>${iconPicker('icon', TASK_ICONS, t ? t.icon : TASK_ICONS[0], false)}</fieldset>
      ${wordField(t)}
      <fieldset class="field"><legend>Goes under</legend><div class="seg"><label><input type="radio" name="kind" value="chore" ${k === 'chore' ? 'checked' : ''}><span>Jobs</span></label>
        <label><input type="radio" name="kind" value="behaviour" ${k === 'behaviour' ? 'checked' : ''}><span>Kind and helpful</span></label></div></fieldset>`,
    handler, t ? '<button type="button" class="btn btn-no" data-m="delete">Delete</button>' : '', () => (id && !taskById(id) ? null : editTask(id, kind)));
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
      const ok = await confirmDialog({ icon: 'bin', title: `Delete “${esc(r.title)}”?`, yes: 'Delete', danger: true });
      if (!ok) return false;
      state.rewards = state.rewards.filter((x) => x.id !== r.id);
      state.kids.forEach((k) => { if (k.goalId === r.id) k.goalId = null; });
      state.asks = state.asks.filter((a) => a.rewardId !== r.id);
      voices.remove(r.id);
      save();
      render();
      return true;
    };
    return formSheet(r ? 'Edit reward' : 'Add a reward', `
      <label class="field"><span>Name</span><input type="text" name="title" maxlength="40" value="${r ? esc(r.title) : ''}" autocomplete="off" required></label>
      ${stepper('cost', r ? r.cost : 10, 1, 1000, 'Price in stars')}
      ${kidChecks(r)}
      <fieldset class="field"><legend>Picture</legend>${iconPicker('icon', REWARD_ICONS, r ? r.icon : REWARD_ICONS[0], false)}</fieldset>
      ${wordField(r)}`, handler, r ? '<button type="button" class="btn btn-no" data-m="delete">Delete</button>' : '', () => (id && !rewardById(id) ? null : editReward(id)));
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
    const payload = { app: APP_ID, format: BACKUP_FORMAT, appVersion: APP_VERSION, exportedAt: new Date().toISOString(), data: state, voices: voices.pack() };
    const json = JSON.stringify(payload);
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
    const saved = await confirmDialog({ icon: 'save', title: 'Did the backup file save?', text: `Look for ${esc(name)} in your downloads or files.`, yes: 'Yes, it saved', no: 'Not yet' });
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
    return { data, voices: voices.unpack(obj.voices), exportedAt: Number.isFinite(exportedAt) ? exportedAt : null };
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
    if (file.size > MAX_IMPORT_BYTES) { await confirmDialog({ icon: 'open', title: 'That file is too big to be a backup.', yes: 'OK', no: '' }); return; }
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch (e) { parsed = null; }
    const res = validateBackup(parsed);
    if (res.error) { await confirmDialog({ icon: 'open', title: 'Can’t import this file', text: res.error, yes: 'OK', no: '' }); return; }
    const d = res.data;
    const when = res.exportedAt ? fmtDate(res.exportedAt) + ' ' + fmtTime(res.exportedAt) : 'an unknown date';
    const ok = await confirmDialog({
      icon: 'open',
      title: 'Replace everything on this device?',
      text: `This backup is from ${esc(when)}. It has ${d.kids.length} ${d.kids.length === 1 ? 'child' : 'children'}, ${d.tasks.length} ${d.tasks.length === 1 ? 'job' : 'jobs'}, ${d.rewards.length} ${d.rewards.length === 1 ? 'reward' : 'rewards'}, ${d.ledger.length} history entries${res.voices.length ? ` and ${res.voices.length} ${res.voices.length === 1 ? 'recording' : 'recordings'}` : ''}.<br><br>Everything on this device now will be replaced, and the PIN will change to the one saved in the backup. This can’t be undone.`,
      yes: 'Replace everything',
      no: 'Cancel',
      danger: true
    });
    if (!ok) { toast('Nothing was changed.'); return; }
    d.settings.lastBackupAt = res.exportedAt || Date.now();
    state = d;
    save();
    voices.clear();
    res.voices.forEach((v) => voices.put(v.id, v.type, v.data));
    view.kidId = null;
    view.from = null;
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
    if (recording) recording.stop();
    parentUnlocked = false;
    clearTimeout(idleTimer);
    keepDraft();
    closeAllModals();
    view.screen = 'home';
    view.from = null;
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
        await confirmDialog({ icon: 'open', title: 'Couldn’t save the PIN', text: esc(e.message), yes: 'OK', no: '' });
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
    async openParent({ from = null } = {}) {
      if (!(await askPin('Grown-ups'))) return;
      parentUnlocked = true;
      view.screen = 'parent';
      view.from = from;
      view.parentTab = state.kids.length ? 'today' : 'kids';
      bumpIdle();
      render();
      $('.parent-view').scrollIntoView();
      restoreDraft();
    },
    lockParent(d) {
      const from = d && d.back ? kidById(view.from) : null;
      lockParent();
      document.querySelectorAll('.toast').forEach((x) => x.remove());
      if (!from) return;
      view.screen = 'kid';
      view.kidId = from.id;
      render();
      if (from.world) worlds.treat(from);
    },
    parentTab(d) { if (recording) recording.stop(); voiceNote = ''; view.parentTab = d.tab; if (d.tab === 'history') view.week = weekStart(Date.now()); render(); $('#app').scrollTop = 0; },
    approve(d) {
      const done = approveClaim(d.id);
      if (done) toast(`A parcel is waiting for ${kidById(done.claim.kidId).name}.`, '', { label: 'Undo', fn: () => unapprove([done]) });
      render();
    },
    reject(d) { rejectClaim(d.id); render(); },
    approveAll() {
      const done = state.claims.slice().map((c) => approveClaim(c.id)).filter(Boolean);
      if (done.length) toast(`${done.length} parcels are waiting.`, '', { label: 'Undo', fn: () => unapprove(done) });
      render();
    },
    grant(d) {
      const a = state.asks.find((x) => x.id === d.id), kid = a && kidById(a.kidId), r = a && rewardById(a.rewardId);
      if (!kid || !r || balance(kid.id) < r.cost) return;
      const id = uid(), goal = kid.goalId;
      state.asks = state.asks.filter((x) => x !== a);
      state.ledger.push({ id, kidId: kid.id, type: 'redeem', points: -r.cost, ts: Date.now(), doneAt: Date.now(), label: r.title, icon: r.icon, refId: r.id });
      state.treats.push(id);
      if (kid.goalId === r.id) kid.goalId = null; // they've got it, so the path leads to the next one
      save();
      render();
      toast(`${kid.name} can have ${r.title}. ${balance(kid.id)} left.`, '', { label: 'Undo', fn: () => {
        if (!state.ledger.some((e) => e.id === id)) return;
        state.ledger = state.ledger.filter((e) => e.id !== id);
        state.treats = state.treats.filter((x) => x !== id);
        kid.goalId = goal;
        state.asks.push(a);
        save();
        render();
      } });
    },
    refuse(d) {
      const a = state.asks.find((x) => x.id === d.id), kid = a && kidById(a.kidId);
      if (!kid) return;
      state.asks = state.asks.filter((x) => x !== a);
      save();
      render();
      toast(`${kid.name} keeps their stars.`, '', { label: 'Undo', fn: () => { state.asks.push(a); save(); render(); } });
    },
    kindStar(d) {
      const kid = kidById(d.id), id = giveStars(kid, 1, 'Something kind', '💛');
      render();
      toast(`A surprise parcel is waiting for ${kid.name}.`, '', { label: 'Undo', fn: () => { if (!state.unseen.includes(id)) return; state.ledger = state.ledger.filter((e) => e.id !== id); state.unseen = state.unseen.filter((x) => x !== id); save(); render(); } });
    },
    record(d) { recordVoice(d.id); }, playVoice(d) { voices.play(d.id); }, dropVoice(d) { voices.remove(d.id); render(); },
    async allOnce() {
      const ok = await confirmDialog({ icon: 'broom', title: 'Make every job once a day?', text: 'A finished job then shows “done” until tomorrow. You can change any job back with Edit.', yes: 'Once a day' });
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
      const ok = await confirmDialog({ icon: 'undo', title: 'Undo this entry?', text: `${esc(e.label || 'Entry')} (${e.points > 0 ? '+' : ''}${e.points}) for ${kid ? esc(kid.name) : 'a removed child'} will be removed and their stars updated.`, yes: 'Undo', danger: true });
      if (!ok) return;
      state.ledger = state.ledger.filter((x) => x.id !== e.id);
      state.unseen = state.unseen.filter((x) => x !== e.id);
      state.treats = state.treats.filter((x) => x !== e.id);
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
      const ok = await confirmDialog({ icon: 'open', title: 'Erase everything?', text: 'All children, worlds, jobs, rewards, stars, history, recordings and the PIN will be removed from this device. This can’t be undone.', yes: 'Erase everything', danger: true });
      if (!ok) return;
      if (!(await askPin('Type your PIN to erase'))) return;
      state = defaultState();
      save();
      voices.clear();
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
      const ok = await confirmDialog({ icon: 'minus', title: `Take ${starCount(amount)} off ${esc(kid.name)}?`, text: reason ? esc(reason) : '', yes: 'Take them off', danger: true });
      if (!ok) return;
      state.ledger.push({ id: uid(), kidId: kid.id, type: 'adjust', points: -amount, ts: Date.now(), doneAt: Date.now(), label: reason || 'Stars taken off', icon: '➖', refId: null });
    } else {
      giveStars(kid, amount, reason || 'Extra stars', '🌟');
      toast(`${starCount(amount)} given. A parcel is waiting for ${kid.name}.`);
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
      document.documentElement.classList.add('asleep'); // nothing moves while nobody's looking
      if (parentUnlocked && !choosing) lockParent();
      return;
    }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    if (parentUnlocked && away > PARENT_IDLE_MS) lockParent();
    choosing = false;
    document.documentElement.classList.remove('asleep');
    if (away > 60000) render();
  });
  // Re-render at midnight-ish so finished jobs and "today" stay right if the app is left open.
  setInterval(() => { if (!document.querySelector('.modal') && view.screen !== 'parent' && !worlds.isBusy()) render(); }, 5 * 60000);

  // Stop pinch zoom and double-tap zoom on iOS, which kids trigger by accident.
  document.addEventListener('gesturestart', (e) => e.preventDefault());
  document.addEventListener('contextmenu', (e) => { if (e.target.closest('.kids, .modal.paper')) e.preventDefault(); });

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

  render();
  voices.ready.then(() => { if (view.parentTab === 'voices') render(); });
  window.__familyRewards = { version: APP_VERSION }; // handy for checking the loaded version
})();
