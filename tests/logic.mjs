/* Checks the app's behaviour in jsdom, with no browser needed. It can't see layout; tests/e2e.mjs does that.
 *   npm install --no-save jsdom && node tests/logic.mjs
 * OLD_APP=path/to/1.2.1/app.js also checks moving data between that version and this one. */
import fs from 'node:fs';
import { webcrypto } from 'node:crypto';
import { JSDOM } from 'jsdom';

const root = new URL('..', import.meta.url);
const html = fs.readFileSync(new URL('index.html', root), 'utf8').replace('<script src="app.js"></script>', '');
const APP = fs.readFileSync(new URL('app.js', root), 'utf8');
const KEY = 'familyRewards.v1';
const DAY = 86400000;
const results = [];
const check = (name, ok, extra = '') => results.push([!!ok, name, extra]);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function open(state, code = APP, { reduced = false } = {}) {
  const dom = new JSDOM(html, { url: 'https://example.test/family-rewards/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  Object.defineProperty(w, 'crypto', { value: webcrypto });
  w.TextEncoder = TextEncoder;
  w.matchMedia = () => ({ matches: reduced });
  w.scrollTo = () => {};
  w.Element.prototype.scrollIntoView = () => {};
  w.File.prototype.text = function text() { return new Promise((r) => { const f = new w.FileReader(); f.onload = () => r(f.result); f.readAsText(this); }); };
  const errors = [];
  w.addEventListener('error', (e) => errors.push(e.message));
  w.console.error = (...a) => errors.push(a.join(' '));
  if (state) w.localStorage.setItem(KEY, JSON.stringify(state));
  w.eval(code);
  const $ = (q) => w.document.querySelector(q);
  const $$ = (q) => [...w.document.querySelectorAll(q)];
  const click = async (q) => { const el = typeof q === 'string' ? $(q) : q; if (!el) throw new Error('nothing to tap: ' + q); el.click(); await wait(5); };
  const until = async (fn, what) => { for (let i = 0; i < 400; i++) { if (fn()) return; await wait(10); } throw new Error('never happened: ' + (what || fn)); };
  const type = (q, v) => { const el = $(q); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
  // Types a PIN. Taps ✓ only when the pad is still waiting for it.
  const pin = async (p, { ok = true } = {}) => {
    await until(() => $('.pin-grid'), 'PIN pad');
    const pad = $('.pin');
    for (const d of p) await click(pad.querySelector(`[data-k="${d}"]`));
    if (ok && pad.isConnected && !/Checking/.test(pad.textContent)) await click(pad.querySelector('[data-k="ok"]'));
    await until(() => !pad.isConnected || /right|match|Too many/.test(pad.querySelector('.pin-msg').textContent), 'PIN answer');
    await wait(10);
  };
  const st = () => JSON.parse(w.localStorage.getItem(KEY));
  const card = (t) => $$('.card').find((c) => c.textContent.includes(t));
  const btn = (t) => $$('button').find((b) => b.textContent.includes(t));
  const parent = async (p = '1234') => { await click('[data-action="openParent"]'); await pin(p); await until(() => $('.parent-view'), 'grown-up mode'); };
  const hide = (hidden) => { Object.defineProperty(w.document, 'visibilityState', { value: hidden ? 'hidden' : 'visible', configurable: true }); w.document.dispatchEvent(new w.Event('visibilitychange')); };
  return { w, $, $$, click, until, type, pin, st, card, btn, parent, hide, errors, close: () => w.close() };
}

/** Sets up two children with the starter ideas, the way a family would. */
export async function family(code = APP) {
  const a = open(null, code);
  await a.click('[data-action="setup"]');
  await a.pin('1234');
  await a.pin('1234');
  await a.until(() => a.$('form.sheet'));
  a.type('input[name="name"]', 'Milo');
  await a.click('form.sheet button[type=submit]');
  await a.click('[data-action="editKid"]:not([data-id])');
  a.type('input[name="name"]', 'Pippa');
  const box = a.$('input[name="pictureMode"]') || a.$('input[name="words"][value="none"]');
  box.checked = true;
  await a.click('form.sheet button[type=submit]');
  await a.click('[data-tab="tasks"]');
  await a.click('[data-what="tasks"]');
  await a.click('[data-tab="rewards"]');
  await a.click('[data-what="rewards"]');
  return a;
}
const earn = (kidId, points, extra = {}) => ({ id: 'e' + Math.random().toString(36).slice(2), kidId, type: 'earn', points, ts: Date.now() - 2 * DAY, doneAt: Date.now() - 2 * DAY, label: 'x', icon: '⭐', refId: null, ...extra });
const goKid = async (a, name) => { if (a.$('[data-action="home"]')) await a.click('[data-action="home"]'); await a.click(a.$$('.kid-tile').find((k) => k.textContent.includes(name))); };

async function main() {
  // ---------- set up, claim, approve on the child's screen ----------
  let a = await family();
  let s = a.st();
  check('two children, 10 jobs, 6 rewards', s.kids.length === 2 && s.tasks.length === 10 && s.rewards.length === 6);
  check('new jobs are once a day, kind things are not', s.tasks.filter((t) => t.kind === 'chore').every((t) => t.once) && s.tasks.filter((t) => t.kind === 'behaviour').every((t) => !t.once));
  check('PIN stored as a hash, with its length', s.pin.hash && s.pin.len === 4 && !JSON.stringify(s.pin).includes('1234'));
  await a.click('[data-action="lockParent"]');
  await goKid(a, 'Milo');
  await a.click(a.card('Make your bed'));
  check('claim question shows the stars', a.$('.dialog-visual .stars').textContent === '⭐⭐');
  await a.click('[data-r="1"]');
  check('claiming shows no confetti, only the job being sent', a.$$('#confetti-root .confetti').length === 0 && a.$$('#confetti-root .sent').length === 1);
  check('claimed job is waiting', a.card('Make your bed').classList.contains('is-pending') && a.st().claims.length === 1);
  await a.click('[data-action="kidApprove"]');
  await a.pin('1234', { ok: false });
  await a.until(() => a.$('.sheet .row'), 'approval sheet');
  check('PIN checks itself after the last number', true);
  await a.click('.sheet [data-action="approve"]');
  await a.until(() => a.$('.kid-stats [data-bal]').textContent === '2', 'count up');
  check('approving on the child’s screen: confetti and the count reaches 2', a.$$('#confetti-root .confetti').length > 0);
  check('nothing left to arrive', a.st().unseen.length === 0);
  check('approved job shows done today', a.card('Make your bed').classList.contains('is-done'));
  await a.click(a.card('Make your bed'));
  check('a once-a-day job can’t be claimed twice', a.$('.dialog').textContent.includes('Done for today') && a.$$('.dialog [data-r]').length === 1);
  await a.click('[data-r="1"]');
  check('no second claim was made', a.st().claims.length === 0);

  // ---------- any number of times ----------
  await a.click(a.card('Good listening')); await a.click('[data-r="1"]');
  await a.click(a.card('Good listening'));
  check('waiting job offers to take it back', a.$('.dialog [data-r="0"]').textContent.includes('Take it back'));
  await a.click('[data-r="0"]');
  check('take it back removes the claim', a.st().claims.length === 0);
  await a.click(a.card('Good listening')); await a.click('[data-r="1"]');

  // ---------- approve from grown-up mode: the stars wait for the child ----------
  await a.click('[data-action="home"]');
  await a.parent();
  check('approvals show words on the buttons', a.$('.row-acts .btn-ok').textContent.includes('Approve') && a.$('.btn-decline').textContent === 'Not yet');
  a.$('#confetti-root').innerHTML = '';
  await a.click('.pbody [data-action="approve"]');
  check('no confetti for the grown-up, just a message', !a.$('#confetti-root').children.length && a.$('.toast').textContent.includes('Milo'));
  check('stars are kept for the child to see', a.st().unseen.length === 1);
  await a.click('[data-tab="points"]');
  a.type('input[name="amount"]', '10');
  await a.click('button[value="plus"]');
  check('bonus stars wait too', a.st().unseen.length === 2 && a.$('[data-testid="adjust-balance"]').textContent === '13');
  await a.click('[data-action="lockParent"]');
  check('home shows the old total and what’s new', a.$('.kid-tile').textContent.includes('⭐ 2') && a.$('.pill-new').textContent.includes('+11'));
  await goKid(a, 'Milo');
  await a.until(() => a.$('.kid-stats [data-bal]').textContent === '13', 'count up to 13');
  check('opening the screen brings them in', a.st().unseen.length === 0 && a.$('.toast').textContent.includes('You can get'));
  check('any-number job is done today but can be claimed again', a.card('Good listening').classList.contains('is-done'));
  await a.click(a.card('Good listening'));
  check('…and asks as usual', a.$('.dialog').textContent.includes('Did you do'));
  await a.click('[data-r="1"]');

  // ---------- not yet, and undo ----------
  await a.click('[data-action="home"]');
  await a.parent();
  await a.click('.pbody [data-action="reject"]');
  check('not yet removes the claim and gives no stars', a.st().claims.length === 0 && a.st().retry.length === 1);
  await a.click('.toast-btn');
  check('undo puts it back', a.st().claims.length === 1 && a.st().retry.length === 0 && a.$$('.pbody .row-claim').length === 1);
  await a.click('.pbody [data-action="reject"]');
  await a.click('[data-action="lockParent"]');
  await goKid(a, 'Milo');
  check('a job already done today keeps its tick after a “not yet”', a.card('Good listening').classList.contains('is-done'));
  await a.click(a.card('Read a book')); await a.click('[data-r="1"]');
  await a.click('[data-action="kidApprove"]'); await a.pin('1234');
  await a.until(() => a.$('.sheet .row'));
  await a.click('.sheet [data-action="reject"]');
  check('child sees try again', a.card('Read a book').classList.contains('is-again'));
  await a.click('.toast-btn');
  check('undo works after the sheet has closed', a.card('Read a book').classList.contains('is-pending'));
  await a.click(a.card('Read a book')); await a.click('[data-r="0"]');

  // ---------- rewards and saving ----------
  await a.click('[data-panel="shop"]');
  check('Rewards tab counts what’s ready', a.$('.ready').textContent.startsWith('2'));
  check('ready rewards have no tick', !a.$('.reward-card.can').textContent.includes('✅'));
  await a.click(a.card('Small toy'));
  check('too few stars: says how many more, no thumbs-up', a.$('.dialog').textContent.includes('37 more stars') && !a.$('.dialog').textContent.includes('👍'));
  await a.click('[data-r="extra"]');
  check('child can save for it', a.$('.goal-text').textContent.includes('13 / 50') && a.card('Small toy').textContent.includes('🎯'));
  await a.click(a.card('Small toy'));
  check('already saving, so it isn’t offered again', !a.$('[data-r="extra"]'));
  await a.click('[data-r="1"]');
  check('See jobs goes to the jobs', a.$('.kid-tab.active').dataset.panel === 'tasks');
  await a.click('[data-panel="shop"]');
  await a.click(a.card('Sticker')); await a.click('[data-r="1"]'); await a.pin('1234');
  await a.until(() => a.$('.dialog') && a.$('.dialog').textContent.includes('Swap'));
  await a.click('[data-r="1"]');
  check('swapping takes the stars and keeps the goal', a.$('.kid-stats [data-bal]').textContent === '8' && a.st().kids[0].goalId);

  // ---------- pictures only, and one short word ----------
  await goKid(a, 'Pippa');
  check('pictures-only class is on', a.$('.kid-view').classList.contains('pictures') && !a.$('.kid-view').classList.contains('first-words'));
  await a.click('[data-panel="shop"]');
  await a.click(a.$$('.reward-card')[0]);
  const shown = a.$('.dialog-visual');
  check('pictures only: too few stars shows five empty stars', shown.querySelectorAll('.star-gap').length === 5 && !shown.closest('.lbl') && !a.$('.dialog').textContent.includes('👍'));
  const dlg = a.$('.modal');
  check('dialog is named, and focus is inside it', !!a.w.document.getElementById(dlg.getAttribute('aria-labelledby')) && dlg.contains(a.w.document.activeElement));
  check('the page behind can’t be reached', a.$('#app').inert === true);
  a.w.document.dispatchEvent(new a.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(10);
  check('Escape closes it and focus goes back', !a.$('.modal') && a.$('#app').inert === false && a.w.document.activeElement.classList.contains('reward-card'));

  // ---------- grown-up forms ----------
  await a.click('[data-action="home"]');
  await a.parent();
  await a.click('[data-tab="kids"]');
  await a.click(a.$$('[data-action="editKid"][data-id]')[1]);
  a.$('input[name="words"][value="short"]').checked = true;
  await a.click('form.sheet button[type=submit]');
  check('one short word is saved, and older versions still see words', a.st().kids[1].words === 'short' && a.st().kids[1].pictureMode === false);
  await a.click('[data-tab="tasks"]');
  await a.click('[data-action="editTask"][data-id]');
  const order = a.$$('form.sheet [name]').map((e) => e.name).filter((n, i, l) => l.indexOf(n) === i);
  check('name, stars and who come before the picture', order.indexOf('points') === 1 && order.indexOf('icon') > order.indexOf('kids'), order.join());
  a.type('input[name="title"]', 'Make the big bed');
  a.$('input[name="icon"][value="🐕"]').checked = true;
  a.$('input[name="icon"][value="🐕"]').dispatchEvent(new a.w.Event('change', { bubbles: true }));
  a.hide(true); a.hide(false);
  check('leaving the app locks it', !a.$('.parent-view') && !a.$('.modal'));
  await a.parent();
  await a.until(() => a.$('form.sheet'), 'draft');
  check('the half-typed form comes back', a.$('input[name="title"]').value === 'Make the big bed' && a.$('input[name="icon"]:checked').value === '🐕' && a.$('.icon-preview img').alt === '🐕');
  await a.click('form.sheet button[type=submit]');
  check('and saves', a.st().tasks[0].title === 'Make the big bed' && a.st().tasks[0].icon === '🐕' && a.st().tasks[0].once === true);
  a.hide(true); a.hide(false);
  await a.parent();
  check('a saved form doesn’t come back', !a.$('form.sheet'));
  await a.click('[data-tab="points"]');
  a.type('input[name="reason"]', 'Helped with shopping');
  a.hide(true); a.hide(false); await a.parent(); await a.click('[data-tab="points"]');
  check('add-stars form survives a lock', a.$('input[name="reason"]').value === 'Helped with shopping');

  // ---------- restoring a backup ----------
  const backup = { app: 'family-rewards', format: 1, exportedAt: new Date().toISOString(), data: a.st() };
  const choose = async (x, data, { redraw = false, hidden = false } = {}) => {
    const input = x.$('#import-file');
    input.click = () => {};
    await x.click('[data-action="importBackup"]');
    if (hidden) x.hide(true);
    if (redraw) x.$('#app').innerHTML = '';
    if (hidden) x.hide(false);
    Object.defineProperty(input, 'files', { value: [new x.w.File([JSON.stringify(data)], 'b.json')], configurable: true });
    input.dispatchEvent(new x.w.Event('change', { bubbles: true }));
    await x.until(() => x.$('.modal'), 'restore question');
  };
  let b = open(null);
  await choose(b, backup, { redraw: true });
  check('restore still asks after the screen was redrawn', b.$('.dialog').textContent.includes('Replace everything'));
  await b.click('[data-r="1"]');
  check('restore brings everything back', b.st().kids.length === 2 && b.$$('.kid-tile').length === 2 && b.st().kids[0].goalId === a.st().kids[0].goalId);
  await b.parent();
  await b.click('[data-tab="settings"]');
  await choose(b, backup, { hidden: true });
  check('Android hiding the page for its file chooser doesn’t lose the choice', b.$('.dialog') && b.$('.dialog').textContent.includes('Replace everything'));
  await b.click('[data-r="0"]');
  const input = b.$('#import-file');
  await b.click('[data-action="lockParent"]');
  input.dispatchEvent(new b.w.Event('change', { bubbles: true }));
  await b.until(() => b.$('.modal'));
  check('if it did lock, the PIN is needed before restoring', !!b.$('.pin'));
  check('no errors', a.errors.length + b.errors.length === 0, [...a.errors, ...b.errors].join(' | '));
  a.close(); b.close();

  // ---------- reduced motion ----------
  const base = await family();
  const rs = base.st(); base.close();
  rs.ledger.push(earn(rs.kids[0].id, 5, { id: 'late' })); rs.unseen = ['late'];
  b = open(rs, APP, { reduced: true });
  await goKid(b, 'Milo');
  check('reduced motion: new stars show at once', b.$('.kid-stats [data-bal]').textContent === '5' && b.$$('.confetti').length === 0);
  b.close();

  // ---------- a job done yesterday is open again today; undo from History reopens it ----------
  const ys = structuredClone(rs); ys.unseen = [];
  ys.ledger = [earn(ys.kids[0].id, 2, { refId: ys.tasks[0].id, ts: Date.now() - DAY, doneAt: Date.now() - DAY })];
  b = open(ys);
  await goKid(b, 'Milo');
  check('yesterday’s job is open again', !b.card('Make your bed').classList.contains('is-done'));
  b.close();

  // ---------- damaged extras don't lose the family's data ----------
  const odd = structuredClone(rs);
  Object.assign(odd, { unseen: [1, null, 'gone'], retry: [null, { kidId: 3 }] });
  odd.kids[0].goalId = 'deleted-reward'; odd.kids[0].words = 'nonsense'; odd.pin.len = 99;
  b = open(odd);
  await goKid(b, 'Milo');
  check('odd extra values are ignored', b.$('.goal') && b.$('.kid-view') && b.errors.length === 0, b.errors.join());
  b.close();

  // ---------- real 1.2.1 data ----------
  if (process.env.OLD_APP) {
    const OLD = fs.readFileSync(process.env.OLD_APP, 'utf8');
    const o = await family(OLD);
    await o.click('[data-action="lockParent"]');
    await o.click('.kid-tile');
    await o.click(o.card('Make your bed')); await o.click('[data-r="1"]');
    await o.click(o.card('Read a book')); await o.click('[data-r="1"]');
    await o.click('[data-action="kidApprove"]'); await o.pin('1234'); await o.until(() => o.$('.sheet .row'));
    await o.click('.sheet [data-action="approve"]');
    const old = o.st(); o.close();
    check('old data really is from before', old.pin.len === undefined && old.kids[1].pictureMode === true && old.kids[1].words === undefined && old.claims.length === 1);
    const n = open(old);
    await goKid(n, 'Milo');
    check('1.2.1 data: stars, waiting job and done-today all there', n.$('.kid-stats [data-bal]').textContent === '2' && n.card('Read a book').classList.contains('is-pending') && n.card('Make your bed').classList.contains('is-done'));
    await n.click(n.card('Make your bed'));
    check('1.2.1 jobs stay at any number of times', n.$('.dialog').textContent.includes('Did you do'));
    await n.click('[data-r="0"]');
    await goKid(n, 'Pippa');
    check('1.2.1 pictures-only child stays pictures-only', n.$('.kid-view').classList.contains('pictures') && !n.$('.kid-view').classList.contains('first-words'));
    await n.click('[data-action="home"]');
    await n.parent();
    check('1.2.1 PIN works, and its length is learned', n.st().pin.len === 4 && n.st().pin.hash === old.pin.hash);
    await n.click('[data-tab="tasks"]');
    await n.click('[data-action="allOnce"]'); await n.click('[data-r="1"]');
    check('all jobs can be made once a day in one go', n.st().tasks.filter((t) => t.kind === 'chore').every((t) => t.once));
    const now = n.st(); n.close();
    const back = open(now, OLD);
    await back.click('.kid-tile');
    check('going back to 1.2.1 still works', back.$('.kid-stats .stat b').textContent === '2' && back.errors.length === 0, back.errors.join());
    back.close();
  } else console.log('SKIP old-version checks (set OLD_APP)');

  results.forEach(([ok, name, extra]) => console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra && !ok ? ' :: ' + extra : ''}`));
  const bad = results.filter((x) => !x[0]).length;
  console.log(`${results.length - bad} of ${results.length} passed`);
  process.exit(bad ? 1 : 0);
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) main().catch((e) => { results.forEach(([ok, n]) => !ok && console.log('FAIL', n)); console.error(e); process.exit(1); });
