
import { chromium as pw } from 'playwright';
import fs from 'node:fs';

const BASE = process.env.BASE_URL || 'http://localhost:8080/family-rewards/';
const SHOTS = process.env.SHOTS_DIR || 'test-output';
fs.mkdirSync(SHOTS, { recursive: true });
const results = [];
const check = (name, cond, extra = '') => { results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' :: ' + extra : ''}`); };

const browser = await pw.launch({ headless: true, executablePath: process.env.CHROME_PATH || undefined });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 1, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function pin(p) {
  await page.waitForSelector('.pin-grid');
  const pad = await page.$('.pin');
  for (const d of p) await page.click(`.pin-key[data-k="${d}"]`);
  // A PIN that's already set checks itself after its last number. A new one still needs ✓.
  if (!(await pad.evaluate((el) => !el.isConnected || /Checking|right|Too many/.test(el.textContent)))) await page.click('.pin-key[data-k="ok"]', { timeout: 2000 }).catch(() => {});
  await page.waitForFunction((el) => !el.isConnected || /right|match|Too many/.test(el.querySelector('.pin-msg').textContent), pad);
}
const balanceOnKid = async () => Number(await page.locator('.kid-stats .stat').first().locator('b').innerText());

await page.goto(BASE);
await page.screenshot({ path: `${SHOTS}/01-welcome.png` });
await page.click('[data-action="setup"]');
await pin('1234');
await pin('1234');
await page.waitForSelector('form.sheet');
check('PIN set leads to add-child form', true);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).pin);
check('PIN stored as hash, not plain', stored && stored.hash && !JSON.stringify(stored).includes('1234') && stored.salt.length > 10, JSON.stringify(stored).slice(0, 80));

await page.fill('input[name="name"]', 'Kid A');
await page.click('form.sheet button[type=submit]');
await page.click('[data-action="editKid"]:not([data-id])');
await page.fill('input[name="name"]', 'Kid B');
await page.locator('.seg label', { hasText: 'Pictures only' }).click();
await page.screenshot({ path: `${SHOTS}/02-add-kid.png` });
await page.click('form.sheet button[type=submit]');
check('two kids added', (await page.locator('.pbody .row').count()) === 2);

await page.click('[data-tab="tasks"]');
await page.click('[data-action="starter"][data-what="tasks"]');
check('starter chores added', (await page.locator('.pbody .row').count()) === 10);
await page.click('[data-tab="rewards"]');
await page.click('[data-action="starter"][data-what="rewards"]');
check('starter rewards added', (await page.locator('.pbody .row').count()) === 6);
await page.screenshot({ path: `${SHOTS}/03-parent-rewards.png` });

// minimum button size
const small = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && (b.getBoundingClientRect().height < 59.5 || b.getBoundingClientRect().width < 59.5)).map((b) => b.textContent.trim()));
check('all visible buttons at least 60px (parent)', small.length === 0, small.join(' | '));

await page.click('[data-action="lockParent"]');
check('home shows 2 kid tiles', (await page.locator('.kid-tile').count()) === 2);
await page.waitForFunction(() => [...document.querySelectorAll('.kid-tile img.emo')].every((i) => i.complete));
check('built-in pictures show as 3D pictures', await page.evaluate(() => { const imgs = [...document.querySelectorAll('.kid-tile img.emo, #scene img.emo')]; return imgs.length >= 4 && imgs.every((i) => i.naturalWidth >= 128); }));
// Colourful scene on the kids' screens
const sceneA = await page.$eval('#scene', (el) => el.dataset.scene);
check('home shows a colourful scene', !!sceneA && (await page.evaluate(() => document.documentElement.classList.contains('scene-on'))) && (await page.locator('#scene .scene-item').count()) >= 6, sceneA);
check('scene pictures are moving', (await page.evaluate(() => document.getAnimations().filter((x) => x.playState === 'running' && x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('#scene')).length)) >= 8);
await page.reload();
await page.waitForSelector('.kid-tile');
const sceneB = await page.$eval('#scene', (el) => el.dataset.scene);
check('a different scene after reopening', sceneB && sceneB !== sceneA, `${sceneA} then ${sceneB}`);
await page.click('[data-action="openParent"]');
await pin('1234');
await page.waitForSelector('[data-action="lockParent"]');
check('grown-up mode keeps the calm background', !(await page.evaluate(() => document.documentElement.classList.contains('scene-on'))));
await page.click('[data-action="lockParent"]');
await page.screenshot({ path: `${SHOTS}/04-home.png` });

// Kid claims a chore
await page.locator('.kid-tile').first().click();
await page.screenshot({ path: `${SHOTS}/05-kid.png` });
const smallKid = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.offsetParent && (b.getBoundingClientRect().height < 59.5 || b.getBoundingClientRect().width < 59.5)).map((b) => b.textContent.trim()));
check('all visible buttons at least 60px (kid)', smallKid.length === 0, smallKid.join(' | '));
await page.locator('.task-card', { hasText: 'Make your bed' }).click();
await page.click('.modal [data-r="1"]');
check('pending bar shows after claim', await page.locator('.wait-bar').isVisible());
check('balance still 0 before approval', (await balanceOnKid()) === 0);
await page.waitForTimeout(400);
await page.screenshot({ path: `${SHOTS}/06-claimed.png` });

// A chore tapped by mistake can be taken back while it waits
await page.locator('.task-card', { hasText: 'Brush your teeth' }).click();
await page.click('.modal [data-r="1"]');
check('second claim waiting', (await page.locator('.task-card.is-pending').count()) === 2);
await page.locator('.task-card', { hasText: 'Brush your teeth' }).click();
check('waiting chore offers take back', (await page.locator('.modal [data-r="0"]').innerText()).includes('Take it back'));
await page.click('.modal [data-r="1"]');
check('keep it leaves the claim waiting', (await page.locator('.task-card.is-pending').count()) === 2);
await page.locator('.task-card', { hasText: 'Brush your teeth' }).click();
await page.click('.modal [data-r="0"]');
await page.waitForTimeout(200);
check('take it back removes only that claim', (await page.locator('.task-card.is-pending').count()) === 1 && (await page.locator('.task-card.is-pending', { hasText: 'Make your bed' }).count()) === 1);
check('take it back changes no stars', (await balanceOnKid()) === 0);

// wrong PIN then right PIN
await page.click('[data-action="kidApprove"]');
await pin('9999');
await page.waitForTimeout(400);
check('wrong PIN rejected', (await page.locator('.pin-msg').innerText()).includes('not right'));
await pin('1234');
await page.waitForSelector('.sheet .row');
await page.click('.sheet [data-action="approve"]');
await page.waitForTimeout(1600);
check('balance 2 after approval', (await balanceOnKid()) === 2);
check('streak 1', (await page.locator('.kid-stats .stat').nth(1).locator('b').innerText()) === '1');
await page.waitForFunction(() => document.querySelector('.kid-stats [data-bal]').textContent === '2');
check('celebration shown', (await page.locator('#confetti-root > *').count()) > 0);
await page.screenshot({ path: `${SHOTS}/07-approved.png` });
check('progress bar shown', await page.locator('.goal-fill').isVisible());

// Shop: can't afford Sticker (5)
await page.click('[data-panel="shop"]');
await page.locator('.reward-card', { hasText: 'Sticker' }).click();
check('not enough stars message', (await page.locator('.modal').innerText()).includes('more stars'));
await page.click('.modal [data-r="0"]');

// Parent: bonus 10, take off 1
await page.click('[data-action="home"]');
await page.click('[data-action="openParent"]');
await pin('1234');
await page.click('[data-tab="points"]');
await page.fill('input[name="amount"]', '10');
await page.click('button[value="plus"]');
check('bonus adds 10 -> 12', (await page.locator('[data-testid="adjust-balance"]').innerText()) === '12');
await page.fill('input[name="amount"]', '1');
await page.click('button[value="minus"]');
await page.click('.modal [data-r="1"]');
check('take off 1 -> 11', (await page.locator('[data-testid="adjust-balance"]').innerText()) === '11');
await page.screenshot({ path: `${SHOTS}/08-points.png` });

// Redeem sticker as kid
await page.click('[data-action="lockParent"]');
await page.locator('.kid-tile').first().click();
await page.click('[data-panel="shop"]');
await page.screenshot({ path: `${SHOTS}/09-shop.png` });
await page.locator('.reward-card', { hasText: 'Sticker' }).click();
await page.click('.modal [data-r="1"]'); // grown-up
await pin('1234');
await page.click('.modal [data-r="1"]'); // give reward
await page.waitForTimeout(300);
check('redeem sticker -> 6', (await balanceOnKid()) === 6);

// History
await page.click('[data-action="home"]');
await page.click('[data-action="openParent"]');
await pin('1234');
await page.click('[data-tab="history"]');
check('history has 4 entries', (await page.locator('.row-hist').count()) === 4);
await page.screenshot({ path: `${SHOTS}/10-history.png` });

// Backup line
check('backup line says never', (await page.locator('[data-testid="backup-line"]').innerText()).includes('never'));
await page.click('[data-tab="settings"]');
// Help page
check('settings has help button', (await page.locator('.pbody [data-tab="help"]').count()) === 1);
await page.click('.pbody [data-tab="help"]');
check('help page opens', (await page.locator('.help .help-sec').count()) >= 10);
check('settings tab stays highlighted on help', (await page.locator('.ptab.active[data-tab="settings"]').count()) === 1);
await page.locator('.help-sec summary', { hasText: 'Backups' }).click();
check('help topic opens on tap', await page.locator('.help-sec', { hasText: 'Backups' }).evaluate((d) => d.open));
const smallHelp = await page.evaluate(() => [...document.querySelectorAll('button, summary')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 59.5).map((b) => b.textContent.trim()));
check('help page tap targets at least 60px', smallHelp.length === 0, smallHelp.join(' | '));
await page.screenshot({ path: `${SHOTS}/10b-help.png`, fullPage: true });
await page.locator('.help [data-tab="settings"]').last().click();
check('back to settings from help', (await page.locator('.pbody [data-action="exportBackup"]').count()) === 1);
const [dl0] = await Promise.all([page.waitForEvent('download'), page.click('.pbody [data-action="exportBackup"]')]);
await page.waitForSelector('.modal .dialog');
check('download asks whether the backup saved', (await page.locator('.modal').innerText()).includes('Did the backup file save'));
await page.click('.modal [data-r="0"]');
check('not yet leaves the backup uncounted', (await page.locator('[data-testid="backup-line"]').innerText()).includes('never'));
await dl0.cancel().catch(() => {});
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.pbody [data-action="exportBackup"]')]);
await page.waitForSelector('.modal .dialog');
await page.click('.modal [data-r="1"]');
const fname = dl.suggestedFilename();
check('export filename', /^family-rewards-backup-\d{4}-\d{2}-\d{2}\.json$/.test(fname), fname);
const backupPath = SHOTS + '/' + fname;
await dl.saveAs(backupPath);
const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
check('backup has data', backup.app === 'family-rewards' && backup.data.kids.length === 2 && backup.data.ledger.length === 4);
check('last backup today', (await page.locator('[data-testid="backup-line"]').innerText()).includes('today'));

// Overdue reminder
await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('familyRewards.v1')); s.settings.lastBackupAt = Date.now() - 10 * 86400000; localStorage.setItem('familyRewards.v1', JSON.stringify(s)); });
await page.reload();
await page.click('[data-action="openParent"]');
await pin('1234');
const bl = await page.locator('[data-testid="backup-line"]').innerText();
check('overdue reminder after 10 days', bl.includes('10 days ago') && bl.includes('good time'), bl);
await page.screenshot({ path: `${SHOTS}/11-overdue.png` });

// Import: cancel first, then a bad file, then confirm
await page.click('[data-tab="settings"]');
await page.setInputFiles('#import-file', backupPath);
await page.waitForSelector('.modal .dialog');
check('import asks for confirmation', (await page.locator('.modal').innerText()).includes('Replace everything'));
await page.screenshot({ path: `${SHOTS}/12-import-confirm.png` });
await page.click('.modal [data-r="0"]');
fs.writeFileSync(SHOTS + '/bad.json', '{"hello":1}');
await page.setInputFiles('#import-file', SHOTS + '/bad.json');
await page.waitForSelector('.modal .dialog');
check('bad file rejected', (await page.locator('.modal').innerText()).includes('isn’t a Family Rewards backup'));
await page.click('.modal [data-r="1"]');

// Erase everything then restore from welcome
await page.click('[data-action="eraseAll"]');
await page.click('.modal [data-r="1"]');
await pin('1234');
await page.waitForSelector('.welcome');
check('erase returns to welcome', true);
await page.setInputFiles('#import-file', backupPath);
await page.waitForSelector('.modal .dialog');
await page.click('.modal [data-r="1"]');
await page.waitForSelector('.kid-tile');
check('restore brings back 2 kids', (await page.locator('.kid-tile').count()) === 2);
await page.locator('.kid-tile').first().click();
check('restored balance 6', (await balanceOnKid()) === 6);
await page.click('[data-action="home"]');
await page.click('[data-action="openParent"]');
await pin('1234');
check('restored PIN works', await page.waitForSelector('.parent-view', { timeout: 5000 }).then(() => true).catch(() => false));
// Editing: custom emoji, switching back to the grid, multi-part emoji
await page.click('[data-tab="kids"]');
await page.locator('[data-action="editKid"][data-id]').first().click();
await page.click('.pick summary');
await page.fill('input[name="avatarCustom"]', '🦩');
check('custom emoji shows in preview', (await page.locator('[data-preview="avatar"]').innerText()) === '🦩');
check('custom emoji unticks grid', (await page.locator('input[name="avatar"]:checked').count()) === 0);
check('modal locks page scroll', await page.evaluate(() => document.body.classList.contains('modal-open')));
await page.click('form.sheet button[type=submit]');
check('custom emoji saved on child', (await page.locator('.pbody .row').first().innerText()).includes('🦩'));
check('modal-open cleared after save', !(await page.evaluate(() => document.body.classList.contains('modal-open'))));
await page.locator('[data-action="editKid"][data-id]').first().click();
check('custom emoji shown when editing again', (await page.inputValue('input[name="avatarCustom"]')) === '🦩');
await page.click('.pick summary');
await page.locator('.icon-opt:has(input[value="🐼"])').click();
check('tapping grid clears custom box', (await page.inputValue('input[name="avatarCustom"]')) === '');
check('preview follows grid', (await page.locator('[data-preview="avatar"] img.emo').getAttribute('alt')) === '🐼');
await page.fill('input[name="name"]', 'Kid A2');
await page.click('form.sheet button[type=submit]');
const row1 = await page.locator('.pbody .row').first().evaluate((el) => el.innerText + [...el.querySelectorAll('img.emo')].map((i) => i.alt).join(''));
check('grid pick and name edit saved', row1.includes('🐼') && row1.includes('Kid A2'), row1);
await page.locator('[data-action="editKid"][data-id]').first().click();
await page.click('.pick summary');
await page.fill('input[name="avatarCustom"]', '👨‍👩‍👧 extra');
await page.click('form.sheet button[type=submit]');
const stateAv = await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).kids[0].avatar);
check('multi-part emoji kept whole, extra text dropped', stateAv === '👨‍👩‍👧', stateAv);
await page.click('[data-tab="tasks"]');
await page.locator('[data-action="editTask"][data-id]').first().click();
await page.click('.pick summary');
await page.fill('input[name="iconCustom"]', '🦷');
await page.click('form.sheet button[type=submit]');
check('custom emoji saved on chore', (await page.locator('.pbody .row').first().innerText()).includes('🦷'));
await page.click('[data-tab="kids"]');
await page.locator('[data-action="editKid"][data-id]').first().click();
await page.locator('.color-opt').nth(5).click();
await page.click('.pick summary');
await page.locator('.icon-opt:has(input[value="🐼"])').click();
await page.click('form.sheet button[type=submit]');
check('colour change saved', (await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).kids[0].color)) === '#339af0');
await page.screenshot({ path: `${SHOTS}/16-kids-after-edit.png` });

await page.click('[data-action="lockParent"]');

// Picture mode kid hides words
await page.locator('.kid-tile').nth(1).click();
const lblVisible = await page.locator('.kid-view .lbl').evaluateAll((els) => els.filter((e) => e.offsetParent).length);
check('picture mode hides words', lblVisible === 0, String(lblVisible));
await page.screenshot({ path: `${SHOTS}/13-picture-kid.png` });

// Offline
await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 10000 }).catch(() => {});
const swCtl = await page.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
if (!swCtl) { await page.reload(); await page.waitForTimeout(1000); }
await ctx.setOffline(true);
await page.reload();
check('works offline after reload', await page.locator('.kid-tile').first().isVisible().catch(() => false));
await ctx.setOffline(false);

// Phone
const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const pp = await phone.newPage();
await pp.goto(BASE);
await pp.evaluate((d) => localStorage.setItem('familyRewards.v1', JSON.stringify(d)), backup.data);
await pp.reload();
await pp.screenshot({ path: `${SHOTS}/14-phone-home.png` });
await pp.locator('.kid-tile').first().click();
await pp.screenshot({ path: `${SHOTS}/15-phone-kid.png` });
const overflow = await pp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('no sideways scroll on phone', !overflow);
const pin2 = async (p) => { await pp.waitForSelector('.pin-grid'); for (const d of p) await pp.click(`.pin-key[data-k="${d}"]`); };
await pp.evaluate(() => { const s = JSON.parse(localStorage.getItem('familyRewards.v1')); s.claims = [{ id: 'ph', kidId: s.kids[0].id, taskId: s.tasks[1].id, ts: Date.now() }]; localStorage.setItem('familyRewards.v1', JSON.stringify(s)); });
await pp.reload();
await pp.click('[data-action="openParent"]');
await pin2('1234');
await pp.click('.pin-key[data-k="ok"]', { timeout: 1000 }).catch(() => {});
await pp.waitForSelector('.row-claim');
check('phone approvals leave room for the job name', (await pp.locator('.row-claim .row-main').first().evaluate((e) => e.getBoundingClientRect().width)) >= 96);
check('all seven tabs fit on a phone', await pp.locator('.ptabs').evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
await pp.screenshot({ path: `${SHOTS}/15b-phone-approvals.png` });
await pp.click('[data-action="lockParent"]');
await pp.locator('.kid-tile').first().click();

// Kid's weekly chart on the phone
await pp.click('[data-panel="week"]');
check('kid sees 6 past weeks', (await pp.locator('.kid-body .wchart .wcol').count()) === 6);
await pp.screenshot({ path: `${SHOTS}/17-phone-weeks.png`, fullPage: true });
const overflowWeek = await pp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
check('weekly chart fits on phone', !overflowWeek);

// Grown-ups: weekly chart, sound, reward unlocked, PIN recovery (on the iPad page)
await page.click('[data-action="home"]').catch(() => {});
await page.waitForSelector('[data-action="openParent"]');
await page.click('[data-action="openParent"]');
await pin('1234');
await page.waitForSelector('[data-action="lockParent"]');
await page.click('[data-tab="history"]');
check('history shows a weekly chart per child', (await page.locator('.wgrid .wchart').count()) === 2 && (await page.locator('.wgrid .wchart').first().locator('.wcol').count()) === 8);
const nowStars = await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('familyRewards.v1'));
  const d = new Date(); const day = (d.getDay() + 6) % 7; d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - day);
  return s.ledger.filter((e) => e.kidId === s.kids[0].id && e.type === 'earn' && e.doneAt >= d.getTime()).reduce((n, e) => n + e.points, 0);
});
check('this week bar shows stars earned', (await page.locator('.wgrid .wchart').first().locator('.wcol.now .wnum').innerText()) === String(nowStars), String(nowStars));
await page.screenshot({ path: `${SHOTS}/18-history-chart.png` });
await page.click('[data-tab="settings"]');
check('sound starts off', (await page.locator('[data-testid="sound-toggle"]').innerText()).includes('off'));
await page.click('[data-testid="sound-toggle"]');
check('sound can be turned on', (await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).settings.sound)) === true && (await page.locator('[data-testid="sound-toggle"]').innerText()).includes('on'));

// Reward unlocked: give the first child a reward just out of reach and a chore that reaches it
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('familyRewards.v1'));
  const kid = s.kids[0];
  const bal = s.ledger.filter((e) => e.kidId === kid.id).reduce((n, e) => n + e.points, 0);
  s.rewards.push({ id: 'rw-test', title: 'Test treat', icon: '🍦', cost: bal + 1, kidIds: [] });
  const task = s.tasks.find((t) => t.points >= 1);
  s.claims = [{ id: 'cl-test', kidId: kid.id, taskId: task.id, ts: Date.now() }];
  localStorage.setItem('familyRewards.v1', JSON.stringify(s));
});
await page.reload();
await page.click('[data-action="openParent"]');
await pin('1234');
await page.waitForSelector('[data-action="lockParent"]');
await page.click('[data-tab="approvals"]');
await page.click('.pbody [data-action="approve"]');
check('approving here saves the stars for the child', (await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).unseen.length)) === 1);
await page.click('[data-action="lockParent"]');
await page.locator('.kid-tile').first().click();
const burstAlt = await page.waitForSelector('#confetti-root .burst img.emo', { state: 'attached', timeout: 1500 }).then((h) => h.getAttribute('alt')).catch(() => null);
check('big celebration shows the reward picture', burstAlt === '🍦', String(burstAlt));
await page.waitForSelector('.toast');
check('reward unlocked celebration', (await page.locator('.toast').last().innerText()).includes('can get Test treat'));
await page.click('[data-action="home"]');
await page.click('[data-action="openParent"]');
await pin('1234');
await page.waitForSelector('[data-action="lockParent"]');

// PIN recovery
await page.click('[data-tab="settings"]');
await page.click('[data-action="editRecovery"]');
await page.fill('input[name="question"]', 'Name of the test whale?');
await page.fill('input[name="answer"]', 'Blue Whale');
await page.click('form.sheet button[type=submit]');
await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('familyRewards.v1')); return s.recovery && s.recovery.hash; });
const recStored = await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')).recovery);
check('recovery answer stored as hash only', recStored.question === 'Name of the test whale?' && !JSON.stringify(recStored).toLowerCase().includes('blue'));
await page.waitForSelector('[data-testid="recovery-line"]:has-text("test whale")');
check('settings shows the recovery question', true);
await page.click('[data-action="lockParent"]');
await page.click('[data-action="openParent"]');
await page.waitForSelector('.pin-grid');
check('PIN pad offers Forgot PIN', (await page.locator('[data-forgot]').count()) === 1);
await page.click('[data-forgot]');
await page.fill('input[name="answer"]', 'grey whale');
await page.click('form.sheet button[type=submit]');
await page.waitForFunction(() => /not the answer|Too many/.test(document.querySelector('.form-msg')?.textContent || ''));
check('wrong recovery answer refused', (await page.locator('.form-msg').innerText()).includes('not the answer'));
await page.fill('input[name="answer"]', '  blue   WHALE! ');
await page.click('form.sheet button[type=submit]');
await pin('4321');
await pin('4321');
await page.waitForSelector('[data-action="lockParent"]');
check('recovery lets a grown-up set a new PIN and opens grown-up mode', true);
await page.click('[data-action="lockParent"]');
await page.click('[data-action="openParent"]');
await pin('1234');
await page.waitForTimeout(500);
check('old PIN no longer works', (await page.locator('.pin-msg').innerText()).includes('not right'));
await pin('4321');
await page.waitForSelector('[data-action="lockParent"]');
check('new PIN works', true);

// Removing a child removes chores and rewards that were only for them
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('familyRewards.v1'));
  const a = s.kids[0].id;
  s.kids.push({ id: 'kid-c', name: 'Kid C', avatar: '🐸', color: '#51cf66', pictureMode: false });
  s.tasks.push({ id: 't-only-c', kind: 'chore', title: 'Only C job', icon: '🧹', points: 2, kidIds: ['kid-c'] });
  s.tasks.push({ id: 't-a-c', kind: 'chore', title: 'A and C job', icon: '🧽', points: 1, kidIds: [a, 'kid-c'] });
  s.rewards.push({ id: 'r-only-c', title: 'Only C treat', icon: '🍪', cost: 3, kidIds: ['kid-c'] });
  s.claims.push({ id: 'cl-c', kidId: a, taskId: 't-a-c', ts: Date.now() });
  localStorage.setItem('familyRewards.v1', JSON.stringify(s));
});
await page.reload();
await page.click('[data-action="openParent"]');
await pin('4321');
await page.waitForSelector('[data-action="lockParent"]');
await page.click('[data-tab="kids"]');
await page.locator('[data-action="editKid"][data-id="kid-c"]').click();
await page.click('form.sheet [data-m="delete"]');
await page.waitForSelector('.modal .dialog');
check('remove child warns about their own chores and rewards', (await page.locator('.modal .dialog').innerText()).includes('1 job and 1 reward set only for Kid C'));
await page.click('.modal .dialog [data-r="1"]');
await page.waitForFunction(() => !JSON.parse(localStorage.getItem('familyRewards.v1')).kids.some((k) => k.id === 'kid-c'));
const after = await page.evaluate(() => JSON.parse(localStorage.getItem('familyRewards.v1')));
check('chore and reward only for the removed child are gone', !after.tasks.some((t) => t.id === 't-only-c') && !after.rewards.some((r) => r.id === 'r-only-c'));
check('shared chore stays for the other child', JSON.stringify(after.tasks.find((t) => t.id === 't-a-c').kidIds) === JSON.stringify([after.kids[0].id]) && after.claims.some((c) => c.id === 'cl-c'));
check('no chore or reward became shared with everyone', after.tasks.concat(after.rewards).every((i) => i.kidIds.length > 0 || !['t-only-c', 'r-only-c', 't-a-c'].includes(i.id)));

// Manifest
const man = await (await page.request.get(BASE + 'manifest.webmanifest')).json();
check('manifest ok', man.display === 'standalone' && man.icons.length === 3);

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(results.join('\n'));
await browser.close();
