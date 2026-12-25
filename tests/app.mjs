/* Drives the real app in a browser, the way a family uses it. Starts its own little web server.
 *   npm install --no-save playwright && npx playwright install chromium && node tests/app.mjs
 * CHROMIUM=/path/to/chrome uses another browser. Name parts to run only those: node tests/app.mjs day voices
 * OLD=/path/to/an/older/copy also checks moving a family's data from that version, and back again. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = await import('playwright').catch(() => import(process.env.PLAYWRIGHT || 'playwright-core'));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { css: 'text/css', js: 'text/javascript', html: 'text/html; charset=utf-8', png: 'image/png', woff2: 'font/woff2', webp: 'image/webp', webmanifest: 'application/manifest+json' };
const serve = (dir) => new Promise((ok) => {
  const s = http.createServer((q, r) => {
    const u = decodeURIComponent(q.url.split('?')[0]).replace(/^\/family-rewards/, ''), f = path.join(dir, u === '/' || !u ? 'index.html' : u);
    if (!f.startsWith(dir) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] || 'text/plain' });
    r.end(fs.readFileSync(f));
  }).listen(0, () => ok(s));
});
const KEY = 'familyRewards.v1';
const results = [];
const servers = [];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

async function open({ dir = root, state = null, view = [1180, 820], calm = true, sw = false, ctx = null } = {}) {
  const s = await serve(dir);
  servers.push(s);
  const c = ctx || await browser.newContext({ viewport: { width: view[0], height: view[1] }, hasTouch: true, reducedMotion: calm ? 'reduce' : 'no-preference', serviceWorkers: sw ? 'allow' : 'block', acceptDownloads: true, permissions: ['microphone'] });
  const p = await c.newPage(), errors = [], url = `http://localhost:${s.address().port}/family-rewards/`;
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(e.message));
  if (state) await p.addInitScript(([k, v]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, [KEY, JSON.stringify(state)]);
  await p.goto(url);
  const a = {
    p, c, url, errors, server: s,
    st: () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY),
    tap: (q) => p.locator(q).first().click(),
    has: (q) => p.locator(q).count().then((n) => n > 0),
    text: (q) => p.locator(q).first().innerText(),
    pin: async (n = '1234', ok = false) => { await p.waitForSelector('.pin-grid'); for (const d of n) await p.locator(`.pin-key[data-k="${d}"]`).click(); if (ok) await p.locator('.pin-key[data-k="ok"]').click(); await p.waitForTimeout(350); },
    job: async (title) => { const id = (await a.st()).tasks.find((t) => t.title === title).id; return `.job[data-id="${id}"]`; },
    door: (name) => p.locator('.door', { hasText: name }).first().click(),
    did: async (title) => { await a.tap(await a.job(title)); await a.tap('.modal [data-r="did"]'); await p.waitForTimeout(80); },
    grown: async () => { await a.tap('[data-act="lock"]'); await a.pin(); await p.waitForSelector('.parent-view'); },
    page: async (id) => { if (!(await a.has('[data-page="today"]'))) await a.tap('.ghead [data-tab="today"]'); await a.tap(`.links [data-tab="${id}"]`); },
    back: () => a.tap('.ghead [data-action="lockParent"]'),
    wait: (ms) => p.waitForTimeout(ms)
  };
  return a;
}
/** Two children with the starter ideas, set up by tapping through the app. */
async function family(o) {
  const a = await open(o);
  await a.tap('[data-action="setup"]');
  await a.pin('1234', true);
  await a.pin('1234', true);
  await a.p.fill('input[name="name"]', 'Milo');
  await a.tap('form.sheet [type="submit"]');
  await a.tap('[data-action="editKid"]:not([data-id])');
  await a.p.fill('input[name="name"]', 'Pippa');
  await a.tap('label:has(> input[name="words"][value="none"])');
  await a.tap('label:has(> input[value="unicorn"])');
  await a.tap('label:has(> input[value="lagoon"])');
  await a.tap('form.sheet [type="submit"]');
  await a.page('tasks');
  await a.tap('[data-what="tasks"]');
  await a.page('rewards');
  await a.tap('[data-what="rewards"]');
  await a.tap('.ghead [data-tab="today"]');
  return a;
}

const PARTS = {
  async day(check) {
    const a = await family();
    let s = await a.st();
    check('two children, 10 jobs and 6 rewards', s.kids.length === 2 && s.tasks.length === 10 && s.rewards.length === 6);
    check('jobs start as once a day, kind things don’t', s.tasks.every((t) => t.once === (t.kind === 'chore')));
    check('the PIN is only kept scrambled', s.pin.hash && s.pin.len === 4 && !JSON.stringify(s).includes('1234'));
    await a.back();
    check('locking shows a door for each child', await a.p.locator('.door').count() === 2);
    await a.door('Milo');
    check('first visit: choose a world', await a.has('[data-act="world"]'));
    await a.tap('[data-world="tree"]');
    await a.tap('[data-pet="lion"]');
    s = await a.st();
    check('world and animal are kept, and older versions see the emoji', s.kids[0].world === 'tree' && s.kids[0].pet === 'lion' && s.kids[0].avatar === '🦁');
    check('nothing has grown yet', await a.p.locator('.thing').count() === 0);
    await a.did('Make your bed');
    const bed = await a.job('Make your bed');
    check('a finished job becomes a letter', await a.has(`${bed}.sent`) && (await a.st()).claims.length === 1 && await a.text('.lock .count') === '1');
    await a.tap(bed);
    await a.tap('.modal [data-r="back"]');
    check('a letter can be taken back without the PIN', (await a.st()).claims.length === 0 && await a.has(`${bed}.ready`));
    await a.did('Make your bed');
    await a.did('Read a book');
    await a.grown();
    check('both letters are on Today', await a.p.locator('.letter').count() === 2);
    await a.tap('.letter [data-action="reject"]');
    check('not yet gives no stars', (await a.st()).ledger.length === 0 && (await a.st()).retry.length === 1);
    await a.tap('.toast-btn');
    check('not yet can be undone', (await a.st()).claims.length === 2 && (await a.st()).retry.length === 0);
    await a.tap('[data-action="approveAll"]');
    check('yes to all makes two parcels', (await a.st()).unseen.length === 2 && (await a.st()).claims.length === 0);
    await a.tap('.toast-btn');
    check('yes to all can be undone', (await a.st()).unseen.length === 0 && (await a.st()).claims.length === 2 && (await a.st()).ledger.length === 0);
    await a.tap('[data-action="approveAll"]');
    await a.back();
    check('back to the same child', await a.has('.stage.tree') && await a.p.locator('.job.parcel').count() === 2);
    check('stars wait inside the parcels', await a.text('.purse b') === '0');
    await a.tap(bed);
    await a.wait(300);
    check('opening one: stars land and one thing grows', await a.text('.purse b') === '2' && await a.has('[data-thing="mushrooms"]') && await a.p.locator('.thing').count() === 1);
    check('the job shows as done today', await a.has(`${bed}.done`));
    await a.tap(bed);
    check('and can’t be done twice', !(await a.has('.modal [data-r="did"]')));
    await a.p.keyboard.press('Escape');
    await a.tap(await a.job('Read a book'));
    await a.wait(300);
    check('reaching the first reward', await a.text('.togo') === 'Ready!' && await a.text('.purse b') === '5');
    await a.tap('[data-act="goal"]');
    await a.tap('.modal [data-r="ask"]');
    check('asking for it sends a letter, and takes no stars', (await a.st()).asks.length === 1 && await a.text('.purse b') === '5');
    await a.grown();
    check('the grown-up sees what it costs', (await a.text('.letter')).includes('Milo would like Sticker') && (await a.text('.letter')).includes('leaving 0'));
    await a.tap('[data-action="grant"]');
    s = await a.st();
    check('yes uses the stars', s.ledger.some((e) => e.type === 'redeem' && e.points === -5) && s.asks.length === 0 && s.treats.length === 1);
    await a.tap('[data-action="kindStar"]');
    await a.back();
    check('the child gets to enjoy it', (await a.text('.modal')).includes('Sticker!'));
    await a.tap('.modal [data-r="ok"]');
    check('a kind star waits beside the path', await a.has('.gift') && (await a.st()).treats.length === 0);
    await a.tap('.gift');
    await a.wait(300);
    check('and grows something too', await a.p.locator('.thing').count() === 3 && await a.text('.purse b') === '1');
    await a.tap('[data-act="goal"]');
    await a.tap(`.pick[aria-label^="Small toy"]`);
    check('choosing another reward to walk to', (await a.text('.togo')).startsWith('49 more') && (await a.st()).rewards.find((r) => r.id === (s.kids[0].goalId, 0)) === undefined);
    await a.did('Good listening');
    await a.grown(); await a.tap('.letter [data-action="approve"]'); await a.back();
    await a.tap(await a.job('Good listening')); await a.wait(300);
    check('an any-number job can be done again', await a.has(`${await a.job('Good listening')}.ready .badge.tick`));
    await a.tap('[data-act="week"]');
    check('my week adds up', (await a.text('.week')).includes('6 stars this week'), await a.text('.week'));
    await a.p.keyboard.press('Escape');
    await a.tap('[data-act="doors"]');
    await a.door('Pippa');
    check('a child whose world a grown-up chose goes straight in', await a.has('.stage.lagoon'));
    check('pictures only: no words on jobs, but stars and spoken labels', !(await a.has('.job .word')) && await a.has('.job .stars svg') && (await a.p.locator('.job').first().getAttribute('aria-label')).includes('Make your bed'));
    await a.tap('.job');
    check('pictures only: the card is named for screen readers', (await a.p.locator('.modal h2').textContent()) === 'Make your bed' && !(await a.text('.modal .big')).trim());
    check('no errors', !a.errors.length, a.errors.join());
  },

  async grownups(check) {
    const a = await family();
    await a.page('tasks');
    await a.tap('[data-action="editTask"][data-id]');
    await a.p.fill('input[name="title"]', 'Make the big bed');
    await a.tap('details.pick summary');
    await a.tap('.icon-opt:has(input[value="🐕"])');
    const hide = (h) => a.p.evaluate((v) => { Object.defineProperty(document, 'visibilityState', { value: v ? 'hidden' : 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await hide(true); await hide(false);
    check('leaving the app locks it', !(await a.has('.parent-view')) && !(await a.has('.modal')));
    await a.grown();
    check('the half-typed form comes back', await a.p.inputValue('input[name="title"]') === 'Make the big bed');
    await a.tap('form.sheet [type="submit"]');
    let s = await a.st();
    check('and saves', s.tasks[0].title === 'Make the big bed' && s.tasks[0].icon === '🐕');
    await a.tap('[data-action="editTask"][data-kind="chore"]');
    await a.p.fill('input[name="title"]', 'Water <b>the</b> cactus');
    await a.tap('details.pick summary');
    await a.p.fill('input[name="iconCustom"]', '🌵🌵');
    await a.p.locator('input[name="kids"]').first().uncheck({ force: true });
    await a.tap('form.sheet [type="submit"]');
    s = await a.st();
    check('own emoji, own child, and odd names stay plain text', s.tasks.at(-1).icon === '🌵' && s.tasks.at(-1).kidIds.length === 1 && (await a.text('.items')).includes('Water <b>the</b> cactus'));
    await a.page('points');
    await a.p.fill('input[name="amount"]', '30');
    await a.p.fill('input[name="reason"]', 'Helped with shopping');
    await a.tap('button[value="plus"]');
    check('giving stars', await a.text('[data-testid="adjust-balance"]') === '30' && (await a.st()).unseen.length === 1);
    await a.p.fill('input[name="amount"]', '100');
    await a.tap('button[value="minus"]');
    await a.tap('.dialog [data-r="1"]');
    check('stars can’t go below zero', await a.text('[data-testid="adjust-balance"]') === '0');
    await a.page('history');
    check('history shows both', await a.p.locator('.hist').count() === 2);
    await a.tap('.hist [data-action="undo"]');
    await a.tap('.dialog [data-r="1"]');
    check('undo from history', (await a.st()).ledger.length === 1);
    await a.tap('[data-action="week"][data-dir="-1"]');
    check('an empty week says so', (await a.text('.histlist')).includes('Nothing happened'));
    await a.page('rewards');
    await a.tap('[data-action="editReward"][data-id]');
    await a.tap('form.sheet [data-m="delete"]');
    await a.tap('.dialog [data-r="1"]');
    check('deleting a reward', (await a.st()).rewards.length === 5);
    await a.page('kids');
    await a.p.locator('[data-action="editKid"][data-id]').nth(1).click();
    await a.tap('form.sheet [data-m="delete"]');
    check('removing a child warns about their own jobs', (await a.text('.dialog')).includes('1 job'));
    await a.tap('.dialog [data-r="1"]');
    s = await a.st();
    check('and takes them too', s.kids.length === 1 && !s.tasks.some((t) => t.icon === '🌵'));
    await a.page('settings');
    await a.tap('[data-action="editRecovery"]');
    await a.p.fill('input[name="question"]', 'First pet?');
    await a.p.fill('input[name="answer"]', 'Señor Fluff');
    await a.tap('form.sheet [type="submit"]');
    await a.p.waitForFunction((k) => JSON.parse(localStorage.getItem(k)).recovery, KEY);
    await a.page('help');
    check('help opens', await a.p.locator('.help details').count() === 9);
    await a.tap('.ghead .btn'); await a.back();
    await a.tap('[data-act="lock"]');
    await a.pin('9999');
    check('a wrong PIN is refused', (await a.text('.pin-msg')).includes('not right') && !(await a.has('.parent-view')));
    await a.tap('[data-forgot]');
    await a.p.fill('input[name="answer"]', 'senor fluff');
    await a.tap('form.sheet [type="submit"]');
    await a.pin('5678', true); await a.pin('5678', true);
    await a.p.waitForSelector('.parent-view');
    await a.back(); await a.tap('[data-act="lock"]');
    for (let i = 0; i < 5; i++) await a.pin('0000');
    check('five wrong tries make it wait', /Wait \d+ seconds/.test(await a.text('.pin-msg')));
    check('no errors', !a.errors.length, a.errors.join());
  },

  async voices(check) {
    const a = await family();
    await a.page('voices');
    const row = `[data-voice="${(await a.st()).tasks[0].id}"]`;
    await a.tap(`${row} [data-action="record"]`);
    await a.wait(900);
    check('shows that it’s recording', (await a.text(`${row} [data-action="record"]`)).includes('Stop'));
    await a.tap(`${row} [data-action="record"]`);
    await a.p.waitForSelector(`${row} [data-action="playVoice"]`);
    await a.p.reload();
    await a.wait(300);
    await a.grown(); await a.page('settings');
    const dl = a.p.waitForEvent('download');
    await a.tap('[data-action="exportBackup"]');
    const file = await (await dl).path(), saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    check('the backup asks before it counts', (await a.text('.dialog')).includes('Did the backup file save'));
    await a.tap('.dialog [data-r="1"]');
    check('the recording survives a restart and is in the backup', saved.voices.length === 1 && saved.voices[0].b64.length > 200 && saved.data.kids.length === 2);
    const b = await open();
    const restore = async (x, f) => { const ch = x.p.waitForEvent('filechooser'); await x.tap('[data-action="importBackup"]'); await (await ch).setFiles(f); await x.p.waitForSelector('.dialog'); };
    fs.writeFileSync('/tmp/not-a-backup.json', '{"app":"other"}');
    await restore(b, '/tmp/not-a-backup.json');
    check('another file is refused', (await b.text('.dialog')).includes('isn’t a Family Rewards backup'));
    await b.tap('.dialog [data-r="1"]');
    await restore(b, file);
    check('restoring says what’s inside', (await b.text('.dialog')).includes('2 children, 10 jobs, 6 rewards, 0 history entries and 1 recording'), await b.text('.dialog'));
    await b.tap('.dialog [data-r="1"]');
    check('everything is back on a new device', await b.p.locator('.door').count() === 2);
    await b.door('Pippa');
    await b.tap('.job');
    check('and the child hears the recording', await b.has('.modal .hear.on'));
    await b.p.keyboard.press('Escape');
    check('no errors', !a.errors.length && !b.errors.length, [...a.errors, ...b.errors].join());
  },

  async growing(check) {
    const a = await family();
    let s = await a.st();
    a.c.close();
    const now = Date.now(), kid = s.kids[0];
    Object.assign(kid, { world: 'tree', pet: 'dino' });
    s.ledger = Array.from({ length: 26 }, (_, i) => ({ id: `e${i}`, kidId: kid.id, type: 'earn', points: i === 25 ? 40 : 1, ts: now - (26 - i) * 3600000, doneAt: now - (26 - i) * 3600000, label: 'x', icon: '⭐', refId: null }));
    s.unseen = ['e24', 'e25'];
    kid.goalId = s.rewards.find((r) => r.cost === 50).id;
    const b = await open({ state: s, calm: false });
    await b.door('Milo');
    check('24 old jobs fill two places', await b.p.locator('.thing').count() === 12 && !(await b.has('.newer')) && await b.has('.older'));
    check('several surprises wait together', await b.text('.gift .count') === '2');
    await b.tap('.gift');
    await b.p.waitForFunction(() => document.querySelector('.purse b')?.textContent === '25', null, { timeout: 9000 });
    await b.wait(900);
    check('a full place: the next parcel opens a new one', await b.p.locator('.thing').count() === 1 && await b.has('.older'));
    await b.tap('.gift');
    await b.p.waitForFunction(() => document.querySelector('.goal.won'), null, { timeout: 12000 });
    check('a big gift walks all the way, a 50 star reward included', await b.text('.purse b') === '65' && await b.p.locator('.cells > g').count() === 20);
    await b.wait(1500);
    await b.tap('.older'); await b.wait(1100);
    check('walking back: the old place is whole, with no jobs', await b.p.locator('.stage').count() === 1 && await b.p.locator('.thing').count() === 12 && !(await b.has('.job')));
    await b.tap('.older'); await b.wait(1100);
    check('back to the very first', !(await b.has('.older')) && await b.has('[data-thing="tent"]'));
    await b.tap('.newer'); await b.wait(1100); await b.tap('.newer'); await b.wait(1100);
    check('and home again', await b.has('.job') && !(await b.has('.newer')));
    await b.tap('.pet');
    // leaving halfway through a parcel loses nothing
    s = await b.st();
    s.unseen = ['e25'];
    const c = await open({ state: s, calm: false });
    await c.door('Milo');
    await c.tap('.gift'); await c.wait(200);
    await c.tap('[data-act="doors"]'); await c.wait(1500);
    await c.door('Milo');
    check('leaving halfway keeps the stars', await c.text('.purse b') === '65' && !(await c.has('.gift')));
    check('no errors', !b.errors.length && !c.errors.length, [...b.errors, ...c.errors].join());
  },

  async layout(check) {
    const a = await family();
    const s = await a.st();
    a.c.close();
    Object.assign(s.kids[0], { world: 'tree' });
    s.kids.push({ ...s.kids[0], id: 'k3', name: 'Bartholomew-James', world: 'lagoon', pet: 'penguin' });
    s.tasks[0].title = 'Put every single toy back in the big box';
    s.unseen = ['z']; s.ledger = [{ id: 'z', kidId: s.kids[0].id, type: 'adjust', points: 3, ts: Date.now(), doneAt: Date.now(), label: '', icon: '💛', refId: null }];
    await Promise.all([[1180, 820], [820, 1180], [1024, 768], [390, 780], [360, 640], [844, 390], [1366, 1024]].map(async (view) => {
      const b = await open({ state: s, view }), bad = [];
      const look = async (where) => { bad.push(...await b.p.evaluate((w) => {
        const out = [], W = innerWidth, H = innerHeight, box = (e) => e.getBoundingClientRect();
        if (document.documentElement.scrollWidth > W || document.querySelector('#app').scrollWidth > W + 1) out.push(`${w}: wider than the screen`);
        const vis = [...document.querySelectorAll('button')].filter((e) => { const r = box(e); return !e.closest('.line') && r.width && !e.closest('[inert]'); });
        for (const e of vis) { const r = box(e), n = e.getAttribute('aria-label') || e.textContent.trim().slice(0, 20); if (Math.min(r.width, r.height) < 43) out.push(`${w}: ${n} is ${Math.round(r.width)}x${Math.round(r.height)}`); if (document.querySelector('.stage, .doors') && !document.querySelector('.modal') && (r.left < -2 || r.right > W + 2 || r.top < -2 || r.bottom > H + 2)) out.push(`${w}: ${n} is off the screen`); }
        for (const j of document.querySelectorAll('.job')) if (box(j).width < 43) out.push(`${w}: small job`);
        const m = document.querySelector('.modal'); if (m && (box(m).right > W || box(m).left < 0 || box(m).bottom > H + 1)) out.push(`${w}: card doesn’t fit`);
        return out;
      }, where)); };
      await look('doors');
      for (const n of ['Milo', 'Bartholomew-James']) {
        await b.door(n); await look(n);
        await b.p.locator('.job.ready').first().click(); await look('job card'); await b.p.keyboard.press('Escape');
        await b.tap('[data-act="goal"]'); await look('rewards'); await b.p.keyboard.press('Escape');
        await b.tap('[data-act="week"]'); await look('week'); await b.p.keyboard.press('Escape');
        await b.tap('[data-act="doors"]');
      }
      await b.grown(); await look('today');
      for (const t of ['tasks', 'rewards', 'kids', 'points', 'history', 'voices', 'settings', 'help']) { await b.page(t); await look(t); }
      await b.page('kids'); await b.tap('[data-action="editKid"]'); await look('child form');
      check(`everything fits at ${view.join(' x ')}`, !bad.length && !b.errors.length, [...new Set([...bad, ...b.errors])].slice(0, 6).join(' | '));
      await b.c.close();
    }));
  },

  async offline(check) {
    const a = await open({ sw: true });
    await a.p.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then((r) => r.active && r.active.state === 'activated'));
    await a.wait(500);
    await a.p.reload(); await a.wait(300);
    a.server.close(); a.server.closeAllConnections();
    await a.p.reload();
    check('works with no connection', (await a.text('h1')) === 'Family Rewards');
    check('the lettering is there too', await a.p.evaluate(async () => { await document.fonts.load('800 20px Grandstander'); return document.fonts.check('800 20px Grandstander'); }));
    check('no errors', !a.errors.length, a.errors.join());
  },

  /** Someone's installed app is updated under them, on the same address, even when it gets half old and half new files. */
  async update(check) {
    if (!process.env.OLD) { console.log('SKIP update (set OLD)'); return; }
    for (const old of process.env.OLD.split(':')) for (const halfway of [false, true]) {
      const tag = path.basename(old) + (halfway ? ', slow connection' : ''), dir = fs.mkdtempSync('/tmp/live-');
      const put = (from) => { for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f), { recursive: true }); for (const f of fs.readdirSync(from)) if (!f.startsWith('.')) fs.cpSync(path.join(from, f), path.join(dir, f), { recursive: true }); };
      put(old);
      const now = Date.now(), state = { version: 1, pin: { algo: 'PBKDF2-SHA256', iterations: 150000, salt: 'cmV3YXJkcy1wcmV2aWV3IQ==', hash: 'm8MTGlW7nOTwV6v9zZ7M6HYWRsAE33zgnxkAaoJNryI=', len: 4 }, kids: [{ id: 'k', name: 'Milo', avatar: '🦖', color: '#fcc419', words: 'all', goalId: null }], tasks: [{ id: 't', kind: 'chore', title: 'Make your bed', icon: '🛏️', points: 2, kidIds: [], once: true }], rewards: [{ id: 'r', title: 'Sticker', icon: '⭐', cost: 5, kidIds: [] }], ledger: [{ id: 'e', kidId: 'k', type: 'earn', points: 9, ts: now - 864e5, doneAt: now - 864e5, label: 'x', icon: '⭐', refId: 't' }], claims: [], recovery: null, settings: { createdAt: now } };
      const a = await open({ dir, state, sw: true });
      await a.p.evaluate(() => navigator.serviceWorker.ready); await a.wait(800); await a.p.reload(); await a.wait(500);
      if (halfway) fs.copyFileSync(path.join(root, 'app.js'), path.join(dir, 'app.js')); else put(root);
      const until = async (f, arg) => { for (let i = 0; i < 40; i++) { if (await a.p.evaluate(f, arg).catch(() => false)) return true; await a.wait(200); } return false; };
      const isNew = () => window.__familyRewards?.version.startsWith('2.') && !!document.querySelector('.door');
      await a.p.reload().catch(() => {});
      if (halfway) { check(`${tag}: never a blank screen`, await until(() => document.body.innerText.includes('Tap to finish'))); put(root); await a.tap('button').catch(() => {}); }
      check(`${tag}: turns into the new version by itself`, await until(isNew));
      await a.wait(1500); await until(isNew);
      const s = await a.st();
      check(`${tag}: stars, jobs and rewards are still there`, s.kids[0].name === 'Milo' && s.ledger[0].points === 9 && s.tasks.length === 1 && s.rewards.length === 1);
      const t0 = Date.now(), cleared = await until(async () => { const k = await caches.keys(); return k.length === 1 && k[0].includes('v2.'); });
      check(`${tag}: the old saved files are cleared`, cleared);
      if (process.env.TIMES) console.log(tag, 'cleared after', Date.now() - t0, 'ms');
      await a.p.context().setOffline(true); await a.p.reload().catch(() => {});
      check(`${tag}: and it then opens offline`, await until(isNew));
      await a.c.close();
      fs.rmSync(dir, { recursive: true });
    }
  },

  /** A family that has been using an older version opens this one, and could still go back. */
  async older(check) {
    if (!process.env.OLD) { console.log('SKIP older version (set OLD)'); return; }
    for (const dir of process.env.OLD.split(':')) {
      const o = await open({ dir }), tag = path.basename(dir);
      const tap = o.tap, btn = (t) => o.p.locator('.card', { hasText: t }).first().click();
      await tap('[data-action="setup"]'); await o.pin('1234', true); await o.pin('1234', true);
      await o.p.fill('input[name="name"]', 'Milo'); await tap('form.sheet [type="submit"]');
      await tap('[data-tab="tasks"]'); await tap('[data-what="tasks"]'); await tap('[data-tab="rewards"]'); await tap('[data-what="rewards"]');
      await tap('[data-action="lockParent"]'); await tap('.kid-tile');
      for (const t of ['Make your bed', 'Read a book', 'Brush your teeth']) { await btn(t); await tap('.dialog [data-r="1"]'); await o.wait(100); }
      await tap('[data-action="kidApprove"]');
      await o.p.waitForSelector('.pin-grid'); for (const d of '1234') await o.p.locator(`.pin-key[data-k="${d}"]`).click();
      if (await o.has('.pin-grid')) await o.p.locator('.pin-key[data-k="ok"]').click({ timeout: 800 }).catch(() => {});
      await o.p.waitForSelector('.sheet .row');
      await tap('.sheet [data-action="approve"]'); await o.wait(100); await tap('.sheet [data-action="approve"]'); await o.wait(1600);
      const was = await o.st();
      const n = await open({ state: was });
      const s = await n.st();
      check(`${tag}: nobody’s data is lost`, s.kids.length === 1 && s.ledger.length === 2 && s.claims.length === 1 && s.tasks.length === 10);
      await n.door('Milo');
      check(`${tag}: the child picks a world on their first visit`, await n.has('[data-act="world"]'));
      await n.tap('[data-world="lagoon"]'); await n.tap('[data-pet="bunny"]');
      check(`${tag}: stars, the waiting job and what they’ve already done are all there`, await n.has('.job.sent') && await n.text('.purse b') === '5' && await n.p.locator('.thing').count() === 2 || await n.has('.job.sent') && s.unseen.length === 2 && await n.p.locator('.parcel').count() === 2, JSON.stringify([await n.text('.purse b'), await n.p.locator('.thing').count(), await n.has('.job.sent'), s.unseen]));
      await n.tap('[data-act="lock"]'); await n.pin();
      if (await n.has('.pin-grid')) await n.tap('.pin-key[data-k="ok"]');
      await n.p.waitForSelector('.parent-view');
      check(`${tag}: the old PIN works`, (await n.st()).pin.hash === was.pin.hash);
      await n.tap('.letter [data-action="approve"]'); await n.tap('[data-action="kindStar"]'); await n.back();
      const back = await open({ dir, state: await n.st() });
      await back.tap('.kid-tile'); await back.wait(1500);
      check(`${tag}: going back still works`, /[67]/.test(await back.text('.kid-top')) && !back.errors.length, back.errors.join());
      const file = '/tmp/old-backup-' + tag + '.json';
      fs.writeFileSync(file, JSON.stringify({ app: 'family-rewards', format: 1, appVersion: 'old', exportedAt: new Date().toISOString(), data: was }, null, 2));
      const f = await open(), ch = f.p.waitForEvent('filechooser');
      await f.tap('[data-action="importBackup"]'); await (await ch).setFiles(file); await f.tap('.dialog [data-r="1"]');
      check(`${tag}: its backup file restores here`, await f.has('.door') && (await f.st()).ledger.length === 2);
      check(`${tag}: no errors`, !n.errors.length && !f.errors.length, [...n.errors, ...f.errors].join());
    }
  }
};

const want = process.argv.slice(2);
await Promise.all(Object.entries(PARTS).filter(([n]) => !want.length || want.includes(n)).map(async ([name, run]) => {
  const check = (what, ok, extra = '') => results.push([!!ok, `${name}: ${what}`, extra]);
  try { await run(check); } catch (e) { check('finished', false, e.message.split('\n').slice(0, 3).join(' ')); }
}));
results.sort((a, b) => a[0] - b[0]).forEach(([ok, n, x]) => console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${!ok && x ? ` :: ${x}` : ''}`));
const bad = results.filter((r) => !r[0]).length;
console.log(`${results.length - bad} of ${results.length} passed`);
await browser.close();
servers.forEach((s) => s.close());
process.exit(bad ? 1 : 0);
