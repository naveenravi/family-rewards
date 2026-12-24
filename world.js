/* The children's side: the doors, each child's growing paper world, and everything that moves in it.
 * app.js owns the data and the rules; this file only draws them and calls back when something is tapped. */
function createWorlds(app) {
  const { esc } = app;
  const $ = (q, r = document) => r.querySelector(q);
  const $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const root = $('#app');
  const FULL = 12;
  const SMOOTH = 25; // up to this price, every plank or stone on the path is one star
  let stage = null;
  let busy = false;

  // ---------- small pieces ----------
  const starSvg = (fill = GOLD, cls = 'st') => `<svg class="${cls}" viewBox="0 0 40 40" aria-hidden="true">${pieces([star(20, 21, 16, fill, { join: 5, ns: 1 })])}</svg>`;
  const starRow = (n, cls) => (n <= 5 ? starSvg(GOLD, cls).repeat(n) : `${starSvg(GOLD, cls)}<b>${n}</b>`);
  const stars = (n) => `${n} star${n === 1 ? '' : 's'}`;
  /** What a child sees in words: everything, one short word, or nothing. */
  const words = (kid, full, short = '') => (kid.words === 'all' ? full : kid.words === 'short' ? short : '');
  const petName = (kid) => PETS[kid.pet][0].toLowerCase();
  const calm = () => app.reducedMotion();

  // Paper grain, made once.
  const grain = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const x = c.getContext && c.getContext('2d');
    if (!x) return 'none';
    const d = x.createImageData(160, 160);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() < 0.5 ? 0 : 255; d.data[i + 3] = Math.random() * 20; }
    x.putImageData(d, 0, 0);
    return `url(${c.toDataURL()})`;
  })();
  const GRAIN = `<div class="grain" style="background-image:${grain}"></div>`;

  // ---------- measuring ----------
  function size(w = innerWidth, h = innerHeight) { const tall = h > w * 1.08, s = tall ? w / 800 : h / 800; return { tall, s, W: w / s, H: h / s }; }
  /** Long phones and wide screens have room to spare, squarish ones don't. */
  const grow = (z) => (z.tall ? Math.min(1.22, Math.max(0.92, z.H / 1150)) : Math.min(1.1, Math.max(0.84, z.W / 1180)));
  const layoutOf = (scene, tall) => scene[tall ? 'tall' : 'wide'];
  function pathOf(L, z) {
    const [ax, ay] = L.a, [bx, by] = L.b, A = [ax * z.W, ay * z.H], B = [bx * z.W, by * z.H], C = [(A[0] + B[0]) / 2, Math.max(A[1], B[1]) + L.sag * z.H * 1.4];
    return (t) => {
      const u = 1 - t;
      return { x: u * u * A[0] + 2 * u * t * C[0] + t * t * B[0], y: u * u * A[1] + 2 * u * t * C[1] + t * t * B[1], a: (Math.atan2(u * (C[1] - A[1]) + t * (B[1] - C[1]), u * (C[0] - A[0]) + t * (B[0] - C[0])) * 180) / Math.PI };
    };
  }
  const put = (z, x, y, w) => `left:${((x - w / 2) * z.s).toFixed(1)}px;top:${((y - w * 0.93) * z.s).toFixed(1)}px;width:${(w * z.s).toFixed(1)}px`;
  const layerSvg = (z, cls, body) => `<svg class="${cls}" viewBox="0 0 ${z.W.toFixed(1)} ${z.H.toFixed(1)}" aria-hidden="true">${body}</svg>`;

  // ---------- what has grown ----------
  /** Everything a child has seen arrive, in order. Each one is a thing in their world. */
  const grownCount = (kid) => { const { ledger, unseen } = app.state(); return ledger.filter((e) => e.kidId === kid.id && e.points > 0 && !unseen.includes(e.id)).length; };
  const placeNow = (kid) => { const n = grownCount(kid); return { place: n ? Math.floor((n - 1) / FULL) : 0, things: n ? ((n - 1) % FULL) + 1 : 0 }; };
  const thingAt = (scene, place, i) => (place % 2 ? scene.also : scene.order)[i];
  /** Parcels waiting to be opened: one at a time on each job, and the rest beside the path. */
  function parcels(kid, tasks) {
    const byJob = new Map(), gifts = [];
    for (const e of app.unseenFor(kid.id)) {
      if (e.points <= 0) continue;
      if (e.refId && !byJob.has(e.refId) && tasks.some((t) => t.id === e.refId)) byJob.set(e.refId, e);
      else gifts.push(e);
    }
    return { byJob, gifts };
  }

  // ---------- building a world ----------
  const thingHtml = (name, slot, z, g) => { const [x, y, w, kind = ''] = slot; return `<span class="sp thing ${kind} ${name}" data-thing="${name}" style="${put(z, x * z.W, y * z.H, w * g)}"><i>${art(name)}</i></span>`; };
  const TOPS = { bed: 58, teeth: 12, toys: 24, basket: 40, table: 32, book: 40, dog: 30, letter: 48, parcel: 16, heart: 40, hands: 48, ear: 20, thanks: 38, broccoli: 26, shoes: 52, piano: 38, car: 40, soap: 20, sponge: 22, bath: 32, sleep: 38 };

  function buildStage(kid, at) {
    const scene = SCENES[kid.world], z = size(), L = layoutOf(scene, z.tall), g = grow(z), cur = placeNow(kid), place = at ?? cur.place, now = place === cur.place, tone = place % TONES[kid.world].length;
    const el = document.createElement('div');
    el.className = `stage ${kid.world} ${now ? '' : 'older-place'}`;
    el.style.setProperty('--s', z.s * g);
    el.style.setProperty('--kid', kid.color);
    const goal = now ? app.goalOf(kid) : null, cost = goal ? goal.cost : 0;
    const n = goal ? (cost <= SMOOTH ? cost : 20) : 14;
    const pathAt = pathOf(L, z), cells = Array.from({ length: n }, (_, i) => pathAt((i + 0.5) / n));
    Object.assign(el, { at: `${innerWidth}x${innerHeight}`, kid, z, L, g, scene, cells, pathAt, now, place, last: cur.place, cost, goal });
    const names = Array.from({ length: now ? cur.things : FULL }, (_, i) => i);
    el.innerHTML = layerSvg(z, 'land', scene.land(z.W, z.H, tone, L, L.hut))
      + names.map((i) => thingHtml(thingAt(scene, place, i), L.slots[scene.order[i]], z, g)).join('')
      + layerSvg(z, 'pathway', `<g class="cells"></g>${kid.world === 'tree' ? '<g class="strand"></g>' : ''}`)
      + '<div class="live"></div>'
      + layerSvg(z, 'fg', scene.front(z.W, z.H, tone)) + GRAIN;
    drawStrand(el, now ? Math.min(7, cur.things) : 7);
    drawLive(el);
    return el;
  }
  const litCells = (el, bal) => (el.now ? (el.cost ? Math.min(el.cells.length, Math.floor((bal * el.cells.length) / el.cost)) : Math.min(el.cells.length, bal)) : el.cells.length);
  const drawPath = (el, n) => { $('.cells', el).innerHTML = el.scene.path(el.cells, n, el.pathAt); };
  const drawStrand = (el, n) => { const s = $('.strand', el); if (s) s.innerHTML = el.scene.strand(el.z.W, el.z.H, el.L, n, el.pathAt); };
  function drawTogo(el, bal) {
    const t = $('.togo', el);
    if (!t) return;
    if (!el.goal) t.innerHTML = `${bal} ${starSvg()}`;
    else if (bal >= el.cost) t.innerHTML = words(el.kid, 'Ready!', 'yes!') || icon('tick');
    else t.innerHTML = `${el.cost - bal}${el.kid.words === 'all' ? ' more' : ''} ${starSvg()}`;
    $('.purse b', el).textContent = bal;
  }

  /** Everything that can change while the scenery stays: jobs, the reward, the animal and the buttons. */
  function drawLive(el) {
    const { kid, z, L, g, now, goal, cost } = el, live = $('.live', el), bal = app.shownBalance(kid.id), [hx, hy] = [L.hut[0] * z.W, L.hut[1] * z.H];
    const lines = $$('.line', el).map((l) => l.scrollLeft);
    let h = '';
    if (now) {
      const won = goal && bal >= cost, asked = goal && app.askFor(kid.id), others = goal && !won ? app.rewardsFor(kid).filter((r) => r.cost <= bal).length : 0;
      if (goal) h += `<button class="sp goal ${won && !asked ? 'won' : ''}" data-act="goal" style="${put(z, hx, hy - 4, 158)}" aria-label="${esc(goal.title)}, ${asked ? 'waiting for a grown-up' : won ? 'ready' : `${stars(cost - bal)} to go`}${others ? `. ${others} other${others === 1 ? '' : 's'} ready now` : ''}"><i>${asked ? art('letter', { outline: 14 }) + `<span class="badge">${picture(goal.icon, { outline: 26 })}</span>` : picture(goal.icon)}</i>${others ? `<span class="others">${icon('gift')}<b>${others}</b></span>` : ''}</button>`;
      h += `<div class="togo" aria-hidden="true" style="left:${hx * z.s}px;top:${(hy + 30) * z.s}px"></div>`;
      h += jobLines(el);
      const gifts = parcels(kid, app.tasksFor(kid)).gifts;
      if (gifts.length) h += `<button class="sp job gift parcel" data-act="gift" style="${put(z, L.gift[0] * z.W, L.gift[1] * z.H, 120 * g)}" aria-label="${gifts.length === 1 ? 'A surprise parcel' : `${gifts.length} surprise parcels`}. Open it"><span class="hangs"><span class="obj">${art('parcel', { outline: 16 })}${gifts.length > 1 ? `<span class="count">${gifts.length}</span>` : ''}</span></span></button>`;
      const lit = litCells(el, bal), p = lit ? el.cells[lit - 1] : { x: Math.max(el.cells[0].x - 34, 90 * el.g), y: el.cells[0].y };
      h += petHtml(el, p);
      drawPath(el, lit);
    } else {
      h += `<div class="sp goal" style="${put(z, hx, hy - 4, 150)}"><i>${art('trophy')}</i></div>` + petHtml(el, el.cells[Math.floor(el.cells.length * 0.55)]);
      if (kid.world === 'tree') h += bunting(el);
      drawPath(el, el.cells.length);
    }
    const waiting = app.waitingCount();
    h += `<button class="round home" data-act="doors" aria-label="Back to the doors">${icon('home')}</button>`
      + `<button class="purse" data-act="week" aria-label="${stars(bal)}. See my week">${starSvg()}<b>${bal}</b></button>`
      + `<button class="round lock quiet" data-act="lock" aria-label="Grown-ups${waiting ? `, ${waiting} waiting` : ''}">${icon('lock')}${waiting ? `<span class="count">${waiting}</span>` : ''}</button>`;
    if (el.place > 0) h += `<button class="round older" data-act="older" aria-label="Walk back to an older place">${icon('back')}</button>`;
    if (el.place < el.last) h += `<button class="round newer" data-act="newer" aria-label="Walk on to the newer place">${icon('next')}</button>`;
    live.innerHTML = h;
    if (now) drawTogo(el, bal);
    $$('.line.more', el).forEach((l) => l.addEventListener('scroll', () => { l.classList.toggle('start', l.scrollLeft < 8); l.classList.toggle('end', l.scrollLeft > l.scrollWidth - l.clientWidth - 8); }, { passive: true }));
    $$('.line', el).forEach((l, i) => { if (lines[i]) l.scrollLeft = lines[i]; });
  }
  const petHtml = (el, p) => `<button class="sp pet" data-act="pet" style="${put(el.z, p.x, p.y + el.scene.lift, 168 * el.g)}" aria-label="${esc(el.kid.name)}’s ${petName(el.kid)}"><i>${art(el.kid.pet)}</i></button>`;
  /** An older place has no jobs left to hang, so its branch gets flags. */
  function bunting({ z }) {
    const cols = ['#F0386B', GOLD, '#25B8C8', '#7A4DE0', '#FF8A3D'], x0 = z.W * 0.16, x1 = z.W * (z.tall ? 0.84 : 0.72), y = 74, n = z.tall ? 9 : 13, at = (t) => [x0 + (x1 - x0) * t, y + Math.sin(t * Math.PI) * 60];
    const flags = Array.from({ length: n }, (_, i) => { const [x, yy] = at((i + 0.5) / n); return pc(`M${x - 21} ${yy - 3}h42l-21 46z`, cols[i % 5]); });
    return `<svg class="bunting" viewBox="0 0 ${z.W} ${z.H}" aria-hidden="true">${pieces([li(`M${x0} ${y}${Array.from({ length: 16 }, (_, i) => `L${at((i + 1) / 16).map((v) => v.toFixed(0)).join(' ')}`).join('')}`, INK, 4, flat), ...flags])}</svg>`;
  }

  // ---------- jobs ----------
  /** Jobs hang on a branch or float on the water, in one or two lines. A line with a lot on it can be pushed along. */
  function jobLines(el) {
    const { kid, z, L, g } = el, all = app.tasksFor(kid), chores = all.filter((t) => t.kind === 'chore'), kind = all.filter((t) => t.kind !== 'chore');
    let groups = [[...chores, ...kind]];
    if (L.rows.length > 1) groups = kind.length && chores.length ? [chores, kind] : all.length > 3 ? [all.slice(0, Math.ceil(all.length / 2)), all.slice(Math.ceil(all.length / 2))] : [all];
    const { byJob } = parcels(kid, all);
    return groups.map((list, r) => {
      if (!list.length) return '';
      const row = L.rows[r], tree = kid.world === 'tree', top = tree ? SCENES.tree.hangFrom(z.H, z.W, row.y[0]) : row.from * z.H, left = row.x[0] * z.W * z.s, width = (row.x[1] - row.x[0]) * z.W * z.s;
      const w = 132 * g, least = Math.max((kid.words === 'all' ? 160 : 145) * g * z.s, kid.words === 'all' ? 112 : 92);
      const clash = (Math.min(...row.y) * z.H - w * 0.93) * z.s < 78 && row.x[0] * z.W * z.s < 70, pad = clash ? 66 : 8, room = width - pad;
      let pitch = room / list.length;
      const over = pitch < least;
      if (over) pitch = room / Math.max(1.5, Math.floor((room / least) * 1.08 + 0.5) - 0.5); // the next one always peeks in
      const items = list.map((t, i) => jobHtml(el, t, byJob.get(t.id), { x: pad + (i + 0.5) * pitch, y: row.y[i % 2] * z.H - top, w, pitch, i })).join('');
      return `<div class="line ${over ? 'more start' : ''}" style="left:${left.toFixed(1)}px;width:${width.toFixed(1)}px;top:${(top * z.s).toFixed(1)}px;height:${((row.to * z.H - top) * z.s).toFixed(1)}px"><div class="run" style="width:${(pad + pitch * list.length).toFixed(1)}px">${items}</div></div>`;
    }).join('');
  }
  function jobHtml(el, t, parcel, { x, y, w, pitch, i }) {
    const { kid, z } = el, st = parcel ? 'parcel' : app.jobState(kid, t), done = app.doneToday(kid.id, t.id), tree = kid.world === 'tree';
    const paper = paperOf(t.icon), top = TOPS[st === 'sent' ? 'letter' : st === 'parcel' ? 'parcel' : paper] ?? 20, inset = ((top + 14) / 228) * w, box = y - w * 0.93, drop = Math.max(0, box + inset);
    const says = { ready: stars(t.points), more: `${stars(t.points)}, done ${done === 1 ? 'once' : `${done} times`} today`, again: `try again, ${stars(t.points)}`, sent: 'waiting for a grown-up', parcel: 'a parcel to open', done: 'done today' }[st];
    const face = st === 'sent' ? art('letter', { outline: 14 }) + `<span class="badge">${picture(t.icon, { outline: 26 })}</span>` : st === 'parcel' ? art('parcel', { outline: 16 }) : picture(t.icon, { outline: st === 'done' ? 0 : 17 });
    const mark = st === 'done' || st === 'more' ? `<span class="badge tick ${st === 'more' ? 'little' : ''}">${done > 1 ? `<b>${done}</b>` : icon('tick')}</span>` : st === 'again' ? `<span class="badge again">${icon('undo')}</span>` : '';
    const hold = tree ? `<span class="string" style="height:${(drop * z.s).toFixed(1)}px;top:${((inset - drop) * z.s).toFixed(1)}px"></span>` : `<svg class="pad" viewBox="0 0 200 60">${pieces([el0(100, 34, 96, 22, '#0E6E5A'), el0(100, 28, 92, 20, '#2EB872')])}</svg>`;
    const say = words(kid, esc(t.title), esc(app.shortWord(t))), open = ['ready', 'again', 'more'].includes(st);
    return `<button class="sp job ${st === 'again' || st === 'more' ? 'ready' : st}" data-act="job" data-id="${esc(t.id)}" style="left:${(x - (w * z.s) / 2).toFixed(1)}px;top:${(box * z.s).toFixed(1)}px;width:${(w * z.s).toFixed(1)}px;--pivot:${((inset - drop) * z.s).toFixed(0)}px;--d:${(-(i % 5) * 0.9).toFixed(1)}s" aria-label="${esc(t.title)}, ${says}"><span class="hangs"><span class="obj">${hold}${face}${mark}</span>${open ? `<span class="tag" style="max-width:${(pitch - 6).toFixed(0)}px">${say ? `<span class="word ${say.length > 13 ? 'long' : ''}">${say}</span>` : ''}<span class="stars">${starRow(t.points)}</span></span>` : ''}</span></button>`;
  }
  const el0 = (x, y, a, b, f) => el(x, y, a, b, f, 0, flat);

  // ---------- showing screens ----------
  function show(kid, at, slide = 0) {
    if (!kid.world || !SCENES[kid.world]) return choose(kid);
    const old = stage && stage.isConnected ? stage : null, next = buildStage(kid, at);
    stage = next;
    if (old && slide && !calm()) {
      root.append(next);
      busy = true;
      const o = { duration: 900, easing: 'cubic-bezier(.65,0,.25,1)' };
      old.animate([{ transform: 'none' }, { transform: `translateX(${-slide * 100}%)` }], o);
      return next.animate([{ transform: `translateX(${slide * 100}%)` }, { transform: 'none' }], o).finished.catch(() => {}).then(() => { old.remove(); busy = false; });
    }
    root.replaceChildren(next);
    busy = false;
    showWaiting(next);
    return Promise.resolve();
  }
  /** Lines with more jobs than fit start at the first parcel, or slide a little to show there's more. */
  function showWaiting(el) {
    $$('.line.more', el).forEach((l) => {
      const p = $('.parcel', l);
      if (p) l.scrollLeft = Math.max(0, p.offsetLeft - l.clientWidth / 2 + p.offsetWidth / 2);
      else if (!calm()) move($('.run', l), [{ transform: 'translateX(70px)' }, { transform: 'none' }], { duration: 900 });
    });
  }
  /** Called after the data changes. Leaves the scenery alone, and never interrupts something that's moving. */
  function refresh() {
    if (busy || !stage || !stage.isConnected) return;
    const kid = app.kidById(stage.kid.id), cur = kid && placeNow(kid), goal = kid && app.goalOf(kid);
    if (!kid) return;
    if (kid.world !== stage.kid.world || cur.place !== stage.last || $$('.thing', stage).length !== (stage.now ? cur.things : FULL) || (stage.now && (goal && goal.id) !== (stage.goal && stage.goal.id)) || (stage.now && goal && goal.cost !== stage.cost)) { show(kid, Math.min(stage.place, cur.place)); return; }
    Object.assign(stage, { kid, goal });
    const f = document.activeElement && stage.contains(document.activeElement) ? document.activeElement.dataset : null;
    drawLive(stage);
    if (f && f.act) { const back = $$(`[data-act="${f.act}"]`, stage).find((b) => b.dataset.id === f.id); if (back) back.focus({ preventScroll: true }); }
  }
  /** Draws the child's world, or just brings it up to date if it's already on the screen. */
  function render(kid) {
    const here = stage && stage.isConnected && stage.kid.id === kid.id;
    if (here && stage.at === `${innerWidth}x${innerHeight}` && kid.world) { refresh(); return; }
    show(kid, here && !stage.now ? stage.place : undefined);
  }

  /** A still picture of a world, for the doors and the choosing screen. */
  function scenePicture(world, w, h, tone = 0, lit = 0) {
    const z = size(w, h), scene = SCENES[world], L = layoutOf(scene, z.tall), box = document.createElement('div');
    box.innerHTML = layerSvg(z, 'land', scene.land(z.W, z.H, tone, L, null));
    const st = $('.strand', box);
    if (st) st.innerHTML = scene.strand(z.W, z.H, L, lit);
    $('svg', box).setAttribute('preserveAspectRatio', 'xMidYMid slice');
    return box.innerHTML;
  }
  function doors(kids) {
    stage = null;
    busy = false;
    const n = kids.length, W = innerWidth, H = innerHeight;
    // the grid that gives each door the most even shape
    let cols = 1, best = Infinity;
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), off = Math.abs(Math.log((W / c) / (H / r) / 0.85)) + (c * r - n) * 0.25; if (off < best) { best = off; cols = c; } }
    const rows = Math.ceil(n / cols), w = W / cols, h = H / rows, waiting = app.waitingCount();
    const door = (k, i) => {
      const cur = placeNow(k), world = k.world || (i % 2 ? 'lagoon' : 'tree'), fresh = app.unseenFor(k.id).some((e) => e.points > 0) || app.treatFor(k.id);
      const wide = i === n - 1 && cols * rows > n ? cols * rows - n + 1 : 1;
      return `<button class="door" style="--kid:${esc(k.color)};grid-column:span ${wide}" data-act="enter" data-id="${esc(k.id)}" aria-label="${esc(k.name)}’s world, ${stars(app.shownBalance(k.id))}${fresh ? ', something to open' : ''}">${scenePicture(world, w * wide, h, cur.place % TONES[world].length, Math.min(7, cur.things))}<span class="who"><i>${art(k.pet)}</i>${fresh ? `<span class="waits">${art('parcel', { outline: 16 })}</span>` : ''}<span class="name">${esc(k.name)}</span></span></button>`;
    };
    root.innerHTML = `<div class="doors" style="grid-template-columns:repeat(${cols},minmax(0,1fr));grid-template-rows:repeat(${rows},minmax(0,1fr));--who:${Math.min(w * 0.62, h * 0.52).toFixed(0)}px"><h1 class="sr-only">Who is playing?</h1>${kids.map(door).join('')}</div>${GRAIN}<button class="round lock quiet" data-act="lock" aria-label="Grown-ups${waiting ? `, ${waiting} waiting` : ''}">${icon('lock')}${waiting ? `<span class="count">${waiting}</span>` : ''}</button>`;
  }

  /** The first visit: the child picks a world, then an animal. No reading needed. */
  function choose(kid) {
    stage = null;
    const tall = innerHeight > innerWidth * 1.08, w = tall ? innerWidth : innerWidth / 2, h = tall ? innerHeight / 2 : innerHeight;
    root.innerHTML = `<div class="doors choose" style="grid-template-columns:repeat(${tall ? 1 : 2},minmax(0,1fr));grid-template-rows:repeat(${tall ? 2 : 1},minmax(0,1fr));--who:${Math.min(w * 0.42, h * 0.4).toFixed(0)}px"><h1 class="ask ${kid.words === 'none' ? 'sr-only' : ''}">${words(kid, `${esc(kid.name)}, choose your world`, 'choose') || 'Choose a world'}</h1>
      ${[['tree', 'Treetop hideout'], ['lagoon', 'Rainbow lagoon']].map(([v, t]) => `<button class="door" data-act="world" data-world="${v}" aria-label="${t}">${scenePicture(v, w, h, 0, 7)}<span class="cluster">${SCENES[v].order.slice(0, 9).filter((x) => !['beehive', 'birdhouse', 'balloon'].includes(x)).slice(0, 5).map((x) => art(x)).join('')}</span></button>`).join('')}</div>${GRAIN}<button class="round home" data-act="doors" aria-label="Back to the doors">${icon('home')}</button>`;
    root.firstElementChild.dataset.kid = kid.id;
  }
  function choosePet(kid, world) {
    root.innerHTML = `<div class="pets"><div class="land-box">${scenePicture(world, innerWidth, innerHeight, 0, 7)}</div><h1 class="ask ${kid.words === 'none' ? 'sr-only' : ''}">${words(kid, 'Who lives here with you?', 'who?') || 'Choose an animal'}</h1><div class="petgrid">${Object.entries(PETS).map(([p, [t]]) => `<button data-act="choosepet" data-pet="${p}" data-world="${world}" aria-label="${t}">${art(p)}</button>`).join('')}</div></div>${GRAIN}<button class="round home" data-act="rechoose" aria-label="Back to the worlds">${icon('back')}</button>`;
    root.firstElementChild.dataset.kid = kid.id;
  }

  // ---------- movement ----------
  const wait = (ms) => new Promise((r) => setTimeout(r, calm() ? 0 : ms));
  const move = (node, frames, o) => (calm() || !node || !node.animate ? Promise.resolve() : node.animate(frames, { easing: 'cubic-bezier(.16,1,.3,1)', ...o }).finished.catch(() => {}));
  const boxOf = (n) => { const r = n.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; };
  async function fly(html, a, b, wa, wb, ms) {
    if (calm() || !stage) return;
    const f = document.createElement('span');
    f.className = 'fly';
    f.innerHTML = html;
    f.style.cssText = `left:${a.x - wa / 2}px;top:${a.y - wa / 2}px;width:${wa}px`;
    stage.append(f);
    const lift = Math.min(a.y, b.y) - Math.abs(b.x - a.x) * 0.22 - 60, F = [];
    for (let i = 0; i <= 14; i++) { const t = i / 14, u = 1 - t, x = a.x * u + b.x * t, y = u * u * a.y + 2 * u * t * lift + t * t * b.y; F.push({ transform: `translate(${x - a.x}px,${y - a.y}px) scale(${1 + (wb / wa - 1) * t}) rotate(${Math.sin(t * Math.PI) * 14}deg)` }); }
    await move(f, F, { duration: ms, easing: 'cubic-bezier(.45,.05,.4,1)' });
    f.remove();
  }
  function scraps(at, n = 14, spread = 1, host = stage) {
    if (calm() || !host) return;
    const cols = ['#F0386B', '#FFC42E', '#25B8C8', '#7A4DE0', '#FF8A3D', '#fff'];
    for (let i = 0; i < n; i++) {
      const b = document.createElement('span'), a = (-0.12 - 0.76 * Math.random()) * Math.PI, d = (60 + Math.random() * 110) * spread, w = 8 + Math.random() * 9, x = Math.cos(a) * d, y = Math.sin(a) * d;
      b.className = 'bit';
      b.style.cssText = `left:${at.x}px;top:${at.y}px;width:${w}px;height:${w * 0.7}px;background:${cols[i % 6]}`;
      host.append(b);
      move(b, [{ transform: 'none', opacity: 1 }, { transform: `translate(${x}px,${y}px) rotate(${200 * Math.random()}deg)`, opacity: 1, offset: 0.35, easing: 'ease-in' }, { transform: `translate(${x * 1.3}px,${y + 190 * spread}px) rotate(${500 * Math.random()}deg)`, opacity: 0 }], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.1,.8,.4,1)' }).then(() => b.remove());
    }
  }
  const POP = [{ transform: 'perspective(700px) rotateX(-92deg)' }, { transform: 'perspective(700px) rotateX(16deg)', offset: 0.45 }, { transform: 'perspective(700px) rotateX(-8deg)', offset: 0.7 }, { transform: 'perspective(700px) rotateX(0deg)' }];
  const DROP = [{ transform: 'translateY(-60%) scale(.4)', opacity: 0 }, { transform: 'translateY(6%) scale(1.06)', opacity: 1, offset: 0.55 }, { transform: 'none' }];
  async function hopTo(x, y, w) {
    const pet = $('.pet', stage), z = stage.z, l = (x - w / 2) * z.s, t = (y - w * 0.93) * z.s, dx = parseFloat(pet.style.left) - l, dy = parseFloat(pet.style.top) - t;
    pet.style.left = `${l}px`;
    pet.style.top = `${t}px`;
    pet.classList.add('hop');
    await move(pet, [{ transform: `translate(${dx}px,${dy}px) scale(1.06,.9)` }, { transform: `translate(${dx / 2}px,${dy / 2 - 46 * z.s}px) scale(.95,1.06)`, offset: 0.5 }, { transform: 'scale(1.07,.9)', offset: 0.86 }, { transform: 'none' }], { duration: 380, easing: 'ease-in-out' });
    pet.classList.remove('hop');
  }

  /** The heart of it: a parcel opens, something new unfolds in the world, and the animal walks on.
   *  The data is saved first, so leaving halfway through never loses anything. */
  async function openParcel(kid, entry, btn) {
    if (busy) return;
    const from0 = app.shownBalance(kid.id), was = placeNow(kid);
    app.markSeen([entry.id]);
    const to0 = app.shownBalance(kid.id), cur = placeNow(kid);
    busy = true;
    if (cur.place !== was.place && was.things) {
      // the last place is full, so walk on to a new one first
      await walkToNew(kid, cur.place, from0);
      btn = null;
    }
    const me = stage, z = me.z, i = cur.things - 1, name = thingAt(me.scene, cur.place, i), slot = me.L.slots[me.scene.order[i]], w = slot[2] * me.g * z.s;
    const still = () => stage === me && me.isConnected;
    const land = { x: slot[0] * z.W * z.s, y: (slot[1] * z.H - slot[2] * me.g * 0.5) * z.s };
    const from = btn ? boxOf(btn) : { x: innerWidth / 2, y: innerHeight / 2, w: 120 * z.s };
    app.pop(300);
    if (btn) { await move($('.obj', btn), [{ transform: 'none' }, { transform: 'scale(1.18,.78)' }, { transform: 'scale(.86,1.2)' }], { duration: 300, easing: 'ease-in-out' }); btn.style.visibility = 'hidden'; }
    if (!still()) { busy = false; return; }
    scraps(from, 16, z.s * 1.5);
    app.pop(520);
    await fly(art(name), from, land, from.w * 0.8, w * 0.8, 760);
    if (!still()) { busy = false; return; }
    if (!$(`[data-thing="${name}"]`, me)) $('.pathway', me).insertAdjacentHTML('beforebegin', thingHtml(name, slot, z, me.g));
    app.pop(640);
    setTimeout(() => still() && scraps({ x: land.x, y: slot[1] * z.H * z.s - 6 }, 10, z.s), 160);
    await move($(`[data-thing="${name}"] > i`, me), ['sky', 'hang'].includes(slot[3]) ? DROP : POP, { duration: 760, easing: 'ease-out' });
    if (cur.things <= 7) { drawStrand(me, cur.things); app.pop(880); await move($('.strand', me), [{ opacity: 0.4 }, { opacity: 1 }], { duration: 350 }); }
    const gain = to0 - from0, steps = Math.min(Math.max(gain, 0), 6);
    for (let s = 1; s <= steps && still(); s++) {
      const bal = Math.round(from0 + (gain * s) / steps), a = litCells(me, Math.round(from0 + (gain * (s - 1)) / steps)), b = litCells(me, bal), c = me.cells[Math.max(0, b - 1)];
      await fly(starSvg(), from, { x: c.x * z.s, y: c.y * z.s }, 54 * z.s, 30 * z.s, 480);
      if (!still()) break;
      drawPath(me, b);
      drawTogo(me, bal);
      app.pop(700 + s * 90);
      if (b > a) await hopTo(c.x, c.y + me.scene.lift, 168 * me.g);
    }
    if (still()) {
      if (me.goal && from0 < me.cost && to0 >= me.cost) {
        $('.goal', me).classList.add('won');
        scraps(boxOf($('.goal', me)), 30, z.s * 1.8);
        app.chime(true);
        app.say(`${kid.name} can have ${me.goal.title}`);
        await wait(500);
      } else app.say(`${stars(gain)} arrived. Something new grew.`);
      if (cur.things === FULL) {
        $$('.thing > i', me).forEach((t, k) => move(t, [{ transform: 'none' }, { transform: 'translateY(-9%)' }, { transform: 'none' }], { duration: 420, delay: k * 70 }));
        app.chime(true);
        await wait(1200);
      }
    }
    busy = false;
    if (still()) refresh();
  }
  /** Slides to a new, still empty place, with the animal where it was before the parcel. */
  async function walkToNew(kid, place, bal) {
    await show(kid, place, 1);
    busy = true;
    const first = $('.thing', stage), lit = litCells(stage, bal), p = lit ? stage.cells[lit - 1] : { x: Math.max(stage.cells[0].x - 34, 90 * stage.g), y: stage.cells[0].y }, w = 168 * stage.g, pet = $('.pet', stage);
    if (first) first.remove();
    drawStrand(stage, 0);
    drawPath(stage, lit);
    drawTogo(stage, bal);
    pet.style.left = `${(p.x - w / 2) * stage.z.s}px`;
    pet.style.top = `${(p.y + stage.scene.lift - w * 0.93) * stage.z.s}px`;
    const t = words(kid, 'A new place to grow!', 'new!');
    if (t) app.toast(t);
    await wait(400);
  }

  // ---------- sheets a child sees ----------
  /** Opens a paper card. Resolves with the tapped button's data-r, or null when closed. */
  function card(kid, html, { cls = '' } = {}) {
    return new Promise((done) => {
      const wrap = app.openModal(`<button class="x" data-r="" aria-label="Close">${icon('close')}</button>${html}`, { cls: `paper ${cls}` });
      wrap.style.setProperty('--kid', kid.color);
      let over = false;
      const end = (v) => { if (over) return; over = true; seen.disconnect(); wrap.remove(); done(v); };
      const seen = new MutationObserver(() => { if (!wrap.isConnected) { over = true; seen.disconnect(); done(null); } });
      seen.observe(wrap.parentElement, { childList: true });
      wrap.addEventListener('click', (e) => {
        const b = e.target.closest('[data-r],[data-hear]');
        if (!b) return;
        if (b.dataset.hear) { app.voices.play(b.dataset.hear, b); return; }
        end(b.dataset.r || null);
      });
    });
  }
  const jobCard = (pic, body) => `<div class="jobcard"><div class="pic">${pic}</div><div class="say">${body}</div></div>`;
  const title = (kid, full, short) => { const t = words(kid, full, short); return t ? `<h2>${t}</h2>` : `<h2 class="sr-only">${full}</h2>`; };
  const big = (kid, r, ic, full, short, soft) => { const t = words(kid, full, short); return `<button class="big ${soft ? 'soft' : ''}" data-r="${r}" aria-label="${full}">${icon(ic)}${t ? ` ${t}` : ''}</button>`; };
  const hear = (id) => (app.voices.has(id) ? `<button class="hear" data-hear="${esc(id)}" aria-label="Hear it">${icon('sound')}</button>` : '');

  async function jobTap(kid, t, btn) {
    const parcel = parcels(kid, app.tasksFor(kid)).byJob.get(t.id);
    if (parcel) { openParcel(kid, parcel, btn); return; }
    app.pop(380);
    const st = app.jobState(kid, t), name = esc(t.title), short = esc(app.shortWord(t));
    const say = () => app.voices.play(t.id, $('.modal .hear'));
    if (st === 'sent') {
      const p = card(kid, jobCard(art('letter', { outline: 14 }) + `<span class="badge">${picture(t.icon, { outline: 26 })}</span>`, `${title(kid, 'Your letter is with a grown-up', 'sent')}${big(kid, 'back', 'undo', 'Take it back', 'undo', true)}`));
      if (await p === 'back') app.takeBack(kid, t);
      return;
    }
    if (st === 'done') { const p = card(kid, jobCard(`${picture(t.icon, { outline: 14 })}<span class="badge tick">${icon('tick')}</span>`, `${title(kid, 'Done today', 'done')}<div class="row" role="img" aria-label="${stars(t.points)}">${starRow(t.points)}</div>${hear(t.id)}`)); say(); await p; return; }
    const p = card(kid, jobCard(picture(t.icon, { outline: 14 }), `${title(kid, name, short)}<div class="row" role="img" aria-label="${stars(t.points)}">${starRow(t.points)}</div>${hear(t.id)}${big(kid, 'did', 'tick', 'I did it', 'I did it')}`));
    say();
    if (await p !== 'did') return;
    if (!app.claim(kid, t)) return;
    const sel = `.job[data-id="${CSS.escape(t.id)}"]`, host = stage;
    busy = true;
    await move($(`${sel} .obj`, host), [{ transform: 'perspective(600px) rotateY(0)' }, { transform: 'perspective(600px) rotateY(90deg)' }], { duration: 200, easing: 'ease-in' });
    busy = false;
    if (stage !== host) return;
    refresh();
    app.pop(600);
    app.say('Sent. Waiting for a grown-up.');
    move($(`${sel} .obj`, host), [{ transform: 'perspective(600px) rotateY(-90deg)' }, { transform: 'perspective(600px) rotateY(14deg)', offset: 0.6 }, { transform: 'none' }], { duration: 420 });
    move($('.lock', host), [{ transform: 'none' }, { transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 420 });
  }

  async function goalTap(kid) {
    const goal = app.goalOf(kid), ask = app.askFor(kid.id), pic = goal && picture(goal.icon, { outline: 14 });
    app.pop(380);
    if (!goal) return;
    if (ask) { if (await card(kid, jobCard(art('letter', { outline: 14 }) + `<span class="badge">${picture(goal.icon, { outline: 26 })}</span>`, `${title(kid, 'Your letter is with a grown-up', 'sent')}${big(kid, 'back', 'undo', 'Take it back', 'undo', true)}`)) === 'back') app.unask(kid); return; }
    if (app.shownBalance(kid.id) >= goal.cost) {
      const p = card(kid, jobCard(pic, `${title(kid, esc(goal.title), esc(app.shortWord(goal)))}<div class="row" role="img" aria-label="${stars(goal.cost)}">${starSvg()}<b>${goal.cost}</b></div>${hear(goal.id)}${big(kid, 'ask', 'tick', 'Yes please', 'yes')}${big(kid, 'shelf', 'gift', 'Keep saving', 'more', true)}`));
      app.voices.play(goal.id, $('.modal .hear'));
      const r = await p;
      if (r === 'ask') { app.ask(kid, goal); app.pop(600); app.say('Sent. Waiting for a grown-up.'); } else if (r === 'shelf') shelf(kid);
      return;
    }
    shelf(kid);
  }
  /** All the rewards. The child taps the one they want to walk to. */
  async function shelf(kid) {
    const bal = app.shownBalance(kid.id), goal = app.goalOf(kid), list = app.rewardsFor(kid);
    const tile = (r) => { const w = words(kid, esc(r.title), esc(app.shortWord(r))), ok = bal >= r.cost; return `<li><button class="pick ${ok ? 'ok' : ''}" data-r="${esc(r.id)}" aria-pressed="${goal.id === r.id}" aria-label="${esc(r.title)}, ${stars(r.cost)}${ok ? ', ready' : ''}">${picture(r.icon, { outline: 14 })}${w ? `<span>${w}</span>` : ''}<b>${r.cost} ${starSvg('#E8730C')}</b><span class="bar" aria-hidden="true"><i style="width:${Math.min(100, (bal / r.cost) * 100)}%"></i></span></button></li>`; };
    const id = await card(kid, `<div class="shelf"><h2 class="${words(kid, 'x', '') ? '' : 'sr-only'}">Where shall we walk to?</h2><ul>${list.map(tile).join('')}</ul></div>`, { cls: 'wide' });
    if (!id) return;
    app.voices.play(id);
    app.setGoal(kid, id);
    app.pop(560);
  }
  /** A grown-up said yes to a reward: show it, once. */
  async function treat(kid) {
    const e = app.treatFor(kid.id);
    if (!e || busy) return;
    app.clearTreat(e.id);
    const p = card(kid, jobCard(picture(e.icon || '🎁', { outline: 14 }), `${title(kid, `${esc(e.label)}!`, 'yes!')}${words(kid, '<p>It’s yours. Enjoy it!</p>')}${big(kid, 'ok', 'tick', 'Hooray', 'yay')}`), { cls: 'party' });
    app.chime(true);
    const box = $('.modal .pic');
    if (box) for (const d of [0, 350, 800]) setTimeout(() => { if (box.isConnected) scraps(boxOf(box), 24, 2, $('#confetti-root')); }, d);
    await p;
  }

  // ---------- taps ----------
  const kidHere = () => app.kidById(stage ? stage.kid.id : (root.firstElementChild && root.firstElementChild.dataset.kid));
  const ACT = {
    enter: (d) => app.openKid(d.id), doors: () => app.goHome(), lock: () => app.openGrown(stage && stage.kid.id),
    older: () => show(stage.kid, stage.place - 1, -1), newer: () => show(stage.kid, stage.place + 1, 1),
    job: (d, b) => { const k = kidHere(), t = app.tasksFor(k).find((x) => x.id === d.id); if (t) jobTap(k, t, b); },
    gift: (d, b) => { const k = kidHere(), g = parcels(k, app.tasksFor(k)).gifts[0]; if (g) openParcel(k, g, b); },
    goal: () => goalTap(kidHere()),
    week: () => app.weekSheet(kidHere(), card),
    pet: (d, b) => { app.pop(460); setTimeout(() => app.pop(610), 100); move($('i', b), [{ transform: 'none' }, { transform: 'scale(1.08,.88)' }, { transform: 'translateY(-16%) rotate(-5deg)' }, { transform: 'translateY(-16%) rotate(5deg)' }, { transform: 'scale(1.06,.92)' }, { transform: 'none' }], { duration: 700, easing: 'ease-in-out' }); },
    world: (d) => { app.pop(520); choosePet(kidHere(), d.world); }, rechoose: () => choose(kidHere()),
    choosepet: (d) => { const k = kidHere(); app.pop(640); app.setWorld(k, d.world, d.pet); show(k); treat(k); }
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) {
      const a = b.dataset.act;
      if (busy && stage && !['doors', 'lock', 'pet'].includes(a)) return;
      if (busy && a !== 'pet') busy = false;
      ACT[a](b.dataset, b);
      return;
    }
    const t = e.target.closest('[data-thing]');
    if (t) { app.pop(340 + Math.random() * 300); move($('i', t), [{ transform: 'none' }, { transform: 'rotate(-7deg) scale(1.05,.96)' }, { transform: 'rotate(6deg)' }, { transform: 'rotate(-3deg)' }, { transform: 'none' }], { duration: 620, easing: 'ease-in-out' }); }
  });
  let timer, last = `${innerWidth}x${innerHeight}`;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(() => { const n = `${innerWidth}x${innerHeight}`; if (n === last) return; last = n; if (root.classList.contains('kids')) { busy = false; app.render(); } }, 160); });

  return { render, doors, treat, leave() { stage = null; busy = false; }, rechoose: choose, isBusy: () => busy, sceneBackdrop: (w) => scenePicture(w, innerWidth, innerHeight, 0, 7) };
}
