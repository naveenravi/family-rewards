/* The two worlds: paper landscapes, and where everything stands in them.
 * Units: a landscape screen is always 800 tall and an upright one 800 wide, so nothing is ever cropped.
 * Positions are fractions of the screen; x is the middle and y is the bottom of each thing. */
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** A layer of paper with a leafy (or wavy) edge, plus the shadow it throws on the layer behind. */
function layer(d, fill, up = true) {
  const k = up ? -1 : 1;
  return `<path d="${d}" fill="#1A0B2E" opacity=".10" transform="translate(0 ${k * 12})"/><path d="${d}" fill="#1A0B2E" opacity=".12" transform="translate(0 ${k * 5})"/><path d="${d}" fill="${fill}"/>`;
}
function leafy(W, H, y, r, seed, fill, { hang = false, wave = 0 } = {}) {
  const R = rng(seed); let x = -40, cy = y, d = `M-40 ${y}`;
  while (x < W + 40) {
    const dx = r * (0.9 + R() * 0.9), ny = y + (R() - 0.5) * r * 0.9 + Math.sin(x / 210 + seed) * wave;
    d += `a${(dx * 0.6).toFixed(0)} ${(dx * 0.6).toFixed(0)} 0 0 ${hang ? 0 : 1} ${dx.toFixed(0)} ${(ny - cy).toFixed(0)}`; x += dx; cy = ny;
  }
  return layer(`${d}V${hang ? -60 : H + 60}H-40z`, fill, !hang);
}
function waves(W, H, y, len, amp, shift, fill) {
  let d = `M${-len + shift} ${y}`;
  for (let x = -len + shift; x < W + len; x += len) d += `q${len / 4} ${-amp} ${len / 2} 0t${len / 2} 0`;
  return layer(`${d}V${H + 60}H${-len}z`, fill);
}
const cloud = (x, y, s, o = 1) => `<g transform="translate(${x} ${y}) scale(${s})" opacity="${o}">${pieces([clump(-90, 20, 180, 46, 5, '#fff')])}</g>`;

/** Each world has a few times of day, so a new place never looks like the last one. */
const TONES = {
  tree: [
    { sky: ['#FFC42E', '#FFE493'], sun: '#FFF3C4', far: '#D6C94F', g: ['#A9C04A', '#58A95A', '#1F8460', '#0F5B4C', '#083F39'], bark: '#6B2E3F', bark2: '#52202F' },
    { sky: ['#4CC3E0', '#C9F2E2'], sun: '#FFF6CF', far: '#9ADBB0', g: ['#8FD07A', '#4DB56A', '#1E8F63', '#10624F', '#08443B'], bark: '#7A3E2A', bark2: '#5E2C1D' },
    { sky: ['#5B2A86', '#F2668B'], sun: '#FFD766', far: '#8C4C9E', g: ['#6E6BB8', '#3E7FA0', '#1D6C7C', '#124C62', '#0B3348'], bark: '#4A1F4A', bark2: '#351436' },
    { sky: ['#FF9A6B', '#FFE3B0'], sun: '#FFF6DC', far: '#F2B25E', g: ['#F0894A', '#D9583F', '#A83250', '#6E1F4C', '#451238'], bark: '#4A2A52', bark2: '#351B3E' },
  ],
  lagoon: [
    { sky: ['#FF86AE', '#FFD9C4'], sun: '#FFF3C4', far: ['#9A7BE0', '#7A5CCB'], w: ['#74E0D8', '#2EC3C6', '#149FB2', '#0C7A92'], sand: '#FFD25E', sand2: '#F2B53C' },
    { sky: ['#3FB6E8', '#D2F5EE'], sun: '#FFF3C4', far: ['#6FC2B4', '#48A395'], w: ['#8BE3F0', '#45BFE3', '#2492CF', '#1B6FB0'], sand: '#FFE08F', sand2: '#F5C45C' },
    { sky: ['#6A3FB5', '#FF9BB8'], sun: '#FFE08A', far: ['#5B3AA0', '#432A82'], w: ['#8F7BE8', '#5E63D6', '#3F4FB8', '#2C3A94'], sand: '#FFB98A', sand2: '#EE9660' },
    { sky: ['#FFC24A', '#FFF0C2'], sun: '#FFFFFF', far: ['#F08A5D', '#D96C4A'], w: ['#7FE0B8', '#3CC79B', '#1FA38A', '#117A78'], sand: '#FFE9B8', sand2: '#EBCB82' },
  ],
};

const SCENES = {
  tree: {
    order: ['mushrooms', 'birdhouse', 'flag', 'sunflower', 'tent', 'owl', 'beehive', 'telescope', 'kite', 'snail', 'pinwheel', 'balloon'],
    also: ['fairyhouse', 'mailbox', 'windsock', 'tulips', 'cabin', 'parrot', 'tyre', 'drum', 'bird', 'hedgehog', 'strawberries', 'paperplane'],
    wide: {
      a: [0.075, 0.6], b: [0.775, 0.545], sag: 0.1, hut: [0.885, 0.56], gift: [0.05, 0.85],
      rows: [{ x: [0.115, 0.785], y: [0.285, 0.33], to: 0.47 }],
      slots: { sunflower: [0.135, 0.93, 195], mushrooms: [0.225, 0.945, 115], tent: [0.345, 0.94, 195], beehive: [0.465, 0.8, 100, 'hang'], telescope: [0.5, 0.965, 125], flag: [0.625, 0.95, 185], pinwheel: [0.74, 0.96, 130], snail: [0.415, 0.99, 85, 'front'], birdhouse: [0.955, 0.93, 150], owl: [0.965, 0.565, 95], kite: [0.82, 0.215, 88, 'sky'], balloon: [0.075, 0.375, 105, 'sky'] },
    },
    tall: {
      a: [0.09, 0.62], b: [0.7, 0.575], sag: 0.055, hut: [0.835, 0.585], gift: [0.095, 0.785],
      rows: [{ x: [0, 1], y: [0.192, 0.204], to: 0.29 }, { x: [0, 0.62], y: [0.4, 0.41], to: 0.51 }],
      slots: { sunflower: [0.09, 0.95, 200], mushrooms: [0.3, 0.955, 130], tent: [0.27, 0.835, 165], beehive: [0.437, 0.738, 92, 'hang'], telescope: [0.55, 0.955, 150], flag: [0.64, 0.845, 150], pinwheel: [0.76, 0.96, 130], snail: [0.43, 0.985, 90, 'front'], birdhouse: [0.92, 0.94, 150], owl: [0.95, 0.592, 85], kite: [0.93, 0.36, 84, 'sky'], balloon: [0.7, 0.365, 88, 'sky'] },
    },
    /** The landscape. hut = where the reward's house stands, or null for the pictures on the doors. */
    land(W, H, t, L, hut) {
      const c = TONES.tree[t], tall = H > W, y = (f) => f * H, x = (f) => f * W;
      let s = `<defs><linearGradient id="g${t}t" x2="0" y2="1"><stop stop-color="${c.sky[0]}"/><stop offset="1" stop-color="${c.sky[1]}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g${t}t)"/>`;
      s += `<circle cx="${x(0.6)}" cy="${y(tall ? 0.44 : 0.4)}" r="${tall ? 150 : 170}" fill="${c.sun}"/>`;
      const R = rng(41);
      for (let i = 0; i < 9; i++) { const tx = x((i + 0.2 + R() * 0.6) / 9), w = 14 + R() * 20; s += `<path d="M${tx} -10L${tx - 4} ${H}H${tx + w + 6}L${tx + w} -10z" fill="${c.far}" opacity=".75"/>`; }
      s += leafy(W, H, y(tall ? 0.04 : 0.09), 120, 7, c.far, { hang: true, wave: 22 });
      s += leafy(W, H, y(tall ? 0.66 : 0.62), 130, 5, c.g[0], { wave: 26 });
      s += leafy(W, H, y(tall ? 0.735 : 0.735), 110, 11, c.g[1], { wave: 20 });
      // the big tree on the left edge and the branch that the jobs hang from
      const by = tall ? 0.028 * H : 34;
      const branch = (yy, to) => layer(`M-20 ${yy - 14}Q${W * 0.4} ${yy + 26} ${to} ${yy - 6}L${to} ${yy + 8}Q${W * 0.4} ${yy + 48} -20 ${yy + 30}z`, c.bark, false);
      s += leafy(W, H, by + 30, 74, 23, c.g[2], { hang: true, wave: 6 }) + branch(by, W + 20);
      if (tall && hut) s += branch(y(0.284), x(0.6));
      if (hut) {
        const hx = x(hut[0]), hy = y(hut[1]);
        s += layer(`M${hx - 44} ${hy}Q${hx - 30} ${y(0.8)} ${hx - 78} ${H + 20}H${hx + 86}Q${hx + 34} ${y(0.8)} ${hx + 46} ${hy}z`, c.bark) + `<path d="M${hx + 12} ${hy}Q${hx + 6} ${y(0.8)} ${hx + 40} ${H + 20}H${hx + 86}Q${hx + 34} ${y(0.8)} ${hx + 46} ${hy}z" fill="${c.bark2}"/>`;
        s += `<g transform="translate(${hx} ${hy})">${pieces([
          re(-92, -205, 184, 205, 8, '#C8553A'), re(-68, -178, 136, 178, 60, '#3B1530', flat), re(-92, -205, 24, 205, 6, '#E8764F'), re(68, -205, 24, 205, 6, '#E8764F'),
          pc('M-124 -190Q-60 -218 0 -286Q60 -218 124 -190Q112 -168 93 -190Q78 -168 62 -190Q46 -168 31 -190Q16 -168 0 -190Q-16 -168 -31 -190Q-46 -168 -62 -190Q-78 -168 -93 -190Q-112 -168 -124 -190z', '#128C86'), star(0, -226, 17, GOLD, flat),
          re(-138, -8, 276, 26, 8, '#F2A24A'), li('M-96 18L-40 70M96 18L40 70', c.bark2, 13)])}</g>`;
      } else s += layer(`M${x(0.5) - 60} -20Q${x(0.5) - 34} ${y(0.5)} ${x(0.5) - 96} ${H + 20}H${x(0.5) + 100}Q${x(0.5) + 36} ${y(0.5)} ${x(0.5) + 60} -20z`, c.bark)
        // two boughs, so the tree by the door isn't bare
        + layer(`M${x(0.5)} ${y(0.6)}Q${x(0.38)} ${y(0.55)} ${x(tall ? 0.08 : 0.24)} ${y(tall ? 0.555 : 0.535)}L${x(tall ? 0.09 : 0.25)} ${y(tall ? 0.567 : 0.555)}Q${x(0.38)} ${y(0.59)} ${x(0.5)} ${y(0.66)}z`, c.bark) + layer(`M${x(0.5)} ${y(0.55)}Q${x(0.62)} ${y(0.495)} ${x(tall ? 0.93 : 0.8)} ${y(tall ? 0.505 : 0.475)}L${x(tall ? 0.92 : 0.79)} ${y(tall ? 0.517 : 0.495)}Q${x(0.62)} ${y(0.535)} ${x(0.5)} ${y(0.61)}z`, c.bark);
      s += leafy(W, H, y(0.845), 120, 17, c.g[2], { wave: 16 }) + leafy(W, H, y(0.925), 90, 29, c.g[3], { wave: 8 });
      return s;
    },
    front: (W, H, t) => leafy(W, H, H * 0.982, 80, 37, TONES.tree[t].g[4], { wave: 5 }),
    hangFrom: (H, W, y) => (H > W ? (y > 0.3 ? 0.284 * H + 22 : 0.028 * H + 22) : 56),
    /** Seven lanterns under the bridge, one lit for each of the first seven things that grow. */
    strand(W, H, L, n, at) {
      const cols = ['#F0386B', '#FF8A3D', '#FFC42E', '#7ED957', '#25B8C8', '#7A4DE0', '#FF7FA8'];
      return cols.map((c, i) => { const p = at((i + 0.7) / 7.4); return `<g transform="translate(${p.x} ${p.y + 16})">${pieces(i < n ? [li('M0 0v16', INK, 3, flat), ci(0, 33, 17, c), el(0, 33, 7, 16, '#fff', 0, { ...flat }), re(-9, 14, 18, 7, 2, INK, flat)] : [li('M0 0v16', '#0D4A3F', 3, flat), ci(0, 30, 11, '#0D4A3F', flat)])}</g>`; }).join('').replaceAll('fill="#fff"', 'fill="#fff" opacity=".45"');
    },
    /** The bridge: one plank for every star. */
    path(cells, n, at) {
      const a = at(0), b = at(1); let rope = `M${a.x - 70} ${a.y - 8}`;
      for (let i = 0; i <= 20; i++) { const p = at(i / 20); rope += `L${p.x.toFixed(0)} ${p.y.toFixed(0)}`; } rope += `L${b.x + 60} ${b.y}`;
      let s = `<path d="${rope}" fill="none" stroke="#1A0B2E" opacity=".2" stroke-width="9" transform="translate(0 13)"/><path d="${rope}" fill="none" stroke="#8A4B22" stroke-width="9"/>`;
      const gap = Math.hypot(b.x - a.x, b.y - a.y) / cells.length, w = Math.min(46, gap * 0.86);
      cells.forEach((p, i) => { s += `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)}) rotate(${p.a.toFixed(1)})">${pieces([re(-w / 2, -14, w, 32, 5, i < n ? '#F2A24A' : '#C77B3B'), star(0, 2, Math.min(13, w * 0.36), i < n ? '#FFE14D' : '#8A4B22', flat)])}</g>`; });
      return s;
    },
    lift: 10,
  },
  lagoon: {
    order: ['palm', 'shell', 'castle', 'crab', 'flamingo', 'balloon', 'hibiscus', 'dolphin', 'parasol', 'turtle', 'sailboat', 'butterfly'],
    also: ['lighthouse', 'starfish', 'volcano', 'octopus', 'pelican', 'blimp', 'coral', 'whale', 'beachhut', 'sandcastle', 'tugboat', 'seagull'],
    wide: {
      a: [0.07, 0.5], b: [0.765, 0.475], sag: 0.055, hut: [0.88, 0.5], gift: [0.1, 0.72],
      rows: [{ x: [0, 0.8], y: [0.715, 0.735], from: 0.53, to: 0.85 }],
      slots: { palm: [0.965, 0.52, 220, 'back'], shell: [0.3, 0.965, 95], castle: [0.2, 0.42, 130, 'back'], crab: [0.445, 0.975, 115], flamingo: [0.125, 0.965, 165], balloon: [0.6, 0.27, 125, 'sky'], hibiscus: [0.59, 0.975, 125], dolphin: [0.865, 0.72, 125], parasol: [0.93, 0.955, 200], turtle: [0.745, 0.97, 125], sailboat: [0.08, 0.435, 100, 'back'], butterfly: [0.77, 0.19, 75, 'sky'] },
    },
    tall: {
      a: [0.1, 0.475], b: [0.7, 0.45], sag: 0.035, hut: [0.835, 0.465], gift: [0.12, 0.8],
      rows: [{ x: [0, 0.82], y: [0.605, 0.62], from: 0.49, to: 0.685 }, { x: [0, 1], y: [0.765, 0.755], from: 0.645, to: 0.84 }],
      slots: { palm: [0.955, 0.475, 200, 'back'], shell: [0.42, 0.985, 85], castle: [0.17, 0.405, 140, 'back'], crab: [0.555, 0.945, 110], flamingo: [0.18, 0.905, 165], balloon: [0.72, 0.21, 130, 'sky'], hibiscus: [0.345, 0.918, 95], dolphin: [0.9, 0.62, 125], parasol: [0.88, 0.935, 185], turtle: [0.71, 0.985, 110], sailboat: [0.42, 0.408, 85, 'back'], butterfly: [0.15, 0.19, 85, 'sky'] },
    },
    land(W, H, t, L, hut) {
      const c = TONES.lagoon[t], tall = H > W, y = (f) => f * H, x = (f) => f * W, hz = L.a[1] - 0.085;
      let s = `<defs><linearGradient id="g${t}l" x2="0" y2="1"><stop stop-color="${c.sky[0]}"/><stop offset=".5" stop-color="${c.sky[1]}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#g${t}l)"/>`;
      s += `<circle cx="${x(0.42)}" cy="${y(hz)}" r="${tall ? 130 : 120}" fill="${c.sun}"/><g class="strand"></g>`;
      s += cloud(x(0.13), y(tall ? 0.13 : 0.2), 0.8) + cloud(x(0.46), y(0.075), 0.62) + cloud(x(0.87), y(tall ? 0.09 : 0.14), 0.7);
      const isl = (cx, w, h, f) => layer(`M${x(cx) - w} ${y(hz) + 40}Q${x(cx) - w * 0.6} ${y(hz) - h * 0.7} ${x(cx) - w * 0.15} ${y(hz) - h}Q${x(cx) + w * 0.35} ${y(hz) - h * 0.9} ${x(cx) + w * 0.55} ${y(hz) - h * 0.35}Q${x(cx) + w * 0.8} ${y(hz)} ${x(cx) + w} ${y(hz) + 40}z`, f);
      s += isl(0.2, 210, 46, c.far[0]) + isl(0.66, 170, 60, c.far[1]);
      s += waves(W, H, y(hz) + 6, 170, 14, 0, c.w[0]) + waves(W, H, y(L.a[1] + 0.045), 230, 22, 60, c.w[1]);
      if (hut) {
        const hx = x(hut[0]), hy = y(hut[1]);
        s += layer(`M${hx - 190} ${hy + 46}Q${hx - 150} ${hy - 14} ${hx - 60} ${hy - 8}H${hx + 90}Q${W + 10} ${hy - 20} ${W + 80} ${hy + 50}Q${hx} ${hy + 78} ${hx - 190} ${hy + 46}z`, c.sand);
        s += `<g transform="translate(${hx} ${hy})">${pieces([
          re(-92, -190, 184, 190, 8, '#FFF1F6'), pc('M-66 0V-110Q-66 -176 0 -176Q66 -176 66 -110V0z', '#5A2A9C', flat), re(-94, -190, 26, 190, 8, '#FFFFFF'), re(68, -190, 26, 190, 8, '#FFFFFF'),
          pc('M-116 -178Q-116 -206 -86 -208Q-70 -286 0 -300Q70 -286 86 -208Q116 -206 116 -178z', '#7A4DE0'), pc('M-30 -208Q-26 -276 0 -300Q26 -276 30 -208z', '#9C75F2', flat), li('M0 -300v-34', GOLD, 8), pc('M2 -336l38 13l-38 13z', '#F0386B'), re(-120, -196, 240, 20, 9, GOLD), re(-112, -8, 224, 22, 8, '#FFE9F2')])}</g>`;
      }
      s += waves(W, H, y(tall ? 0.665 : 0.645), 260, 24, 150, c.w[2]) + waves(W, H, y(tall ? 0.79 : 0.775), 210, 20, 30, c.w[3]);
      s += layer(`M-20 ${y(0.845)}Q${x(0.14)} ${y(0.815)} ${x(0.32)} ${y(0.875)}T${x(0.68)} ${y(0.89)}T${W + 20} ${y(0.845)}V${H + 20}H-20z`, '#FFF6E0') + layer(`M-20 ${y(0.862)}Q${x(0.14)} ${y(0.835)} ${x(0.32)} ${y(0.893)}T${x(0.68)} ${y(0.907)}T${W + 20} ${y(0.862)}V${H + 20}H-20z`, c.sand);
      const R = rng(9); for (let i = 0; i < 26; i++) s += `<circle cx="${x(R())}" cy="${y(0.93 + R() * 0.07)}" r="${2 + R() * 4}" fill="${c.sand2}"/>`;
      return s;
    },
    front: () => '',
    /** A rainbow that gains a colour with each of the first seven things that grow. */
    strand(W, H, L, n) {
      const cols = ['#F0386B', '#FF8A3D', '#FFC42E', '#5CC46A', '#25B8C8', '#3F6FE0', '#7A4DE0'], tall = H > W;
      const cx = W * (tall ? 0.45 : 0.4), cy = H * (L.a[1] - 0.075), R0 = tall ? Math.min(330, cy - 80) : 292, w = 21; let s = '';
      cols.forEach((c, i) => { const r = R0 - i * w; s += `<path class="band" d="M${cx - r} ${cy}A${r} ${r} 0 0 1 ${cx + r} ${cy}" fill="none" stroke="${i < n ? c : '#fff'}" stroke-width="${w + 0.8}" ${i < n ? '' : `opacity="${0.42 - i * 0.02}"`}/>`; });
      const o = R0 + w / 2;
      return `<path d="M${cx - o} ${cy}A${o} ${o} 0 0 1 ${cx + o} ${cy}" fill="none" stroke="#1A0B2E" stroke-width="7" opacity=".13" transform="translate(2 -1)"/>${s}`;
    },
    path(cells, n, at) {
      const a = at(0), b = at(1), gap = Math.hypot(b.x - a.x, b.y - a.y) / cells.length, w = Math.min(34, gap * 0.45);
      return cells.map((p, i) => `<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">${pieces([el(0, 8, w + 5, 17, '#BFF3EE', 0, flat), el(0, 2, w, 15, i < n ? '#FFFFFF' : '#C9B6F2'), star(0, 1, Math.min(12.5, w * 0.5), i < n ? GOLD : '#9A7BE0', flat)])}</g>`).join('');
    },
    lift: 4,
  },
};
