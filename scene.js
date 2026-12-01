// ---------- Sunflower field scene ----------
// A tiny pixel-art world. The canvas is drawn at low resolution and scaled
// up with crisp pixels. The light follows the real sun over Tuzla, the
// sunflowers sway in the wind, and a calico cat lives at the edge of the field.
(() => {
  const hero = document.querySelector('.hero');
  const canvas = hero ? hero.querySelector('.scene') : null;
  if (!canvas) return;

  const ctx = canvas.getContext('2d');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TUZLA = { lat: 44.538, lon: 18.676 };
  const MODE_ALTITUDE = { day: 38, dusk: -1.5, night: -18 };
  let mode = 'live';

  // ----- Small helpers -----
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  // 4x4 ordered dither, the classic pixel-art way to blend two colours
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16);
  const bayer = (x, y) => BAYER[(x & 3) + ((y & 3) << 2)];

  function seeded(seed) {
    return () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Height of the sun above the horizon, in degrees, for a place and moment
  function sunAltitude(time, lat, lon) {
    const rad = Math.PI / 180;
    const d = time / 86400000 - 10957.5; // days since 1 Jan 2000, noon
    const g = (357.529 + 0.98560028 * d) * rad;
    const q = 280.459 + 0.98564736 * d;
    const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
    const e = (23.439 - 0.00000036 * d) * rad;
    const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
    const dec = Math.asin(Math.sin(e) * Math.sin(l));
    const hourAngle = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * rad - ra;
    const alt = Math.asin(
      Math.sin(lat * rad) * Math.sin(dec) + Math.cos(lat * rad) * Math.cos(dec) * Math.cos(hourAngle)
    );
    return alt / rad;
  }

  // ----- Colours: each set is [night, dusk, day] -----
  const set = (night, dusk, day) => [hex(night), hex(dusk), hex(day)];
  const SKY = [
    set('#070d22', '#34417f', '#4aa3ec'),
    set('#0e1838', '#a8648c', '#86c4f2'),
    set('#1c2a50', '#ffb07a', '#d6eeff'),
  ];
  const CLOUD = [
    set('#38425f', '#ffe3d2', '#ffffff'),
    set('#2a3350', '#f0b2a6', '#edf4fb'),
    set('#1e2640', '#b4879e', '#c9d9ea'),
  ];
  // Land colours are painted in daylight and multiplied by this tint
  const TINT = [[0.24, 0.29, 0.46], [1, 0.8, 0.7], [1, 1, 1]];
  const LAND = {
    farHill: '#a8cdb0', farHillTop: '#bcdcc0', nearHill: '#7fb565', nearHillTop: '#93c474',
    field1: '#86ba58', field2: '#68a33f', field3: '#4f8b31',
    speck: '#3f7527', speckLight: '#a3cf6c',
  };
  const FLOWER = {
    y: '#ffd43b', Y: '#f4a91c', y2: '#ffe788', b: '#7b4a1f', B: '#4d2b10', b2: '#94612e', stem: '#4c8a2c', leaf: '#69a93b',
  };
  const GRASS = ['#3d7a25', '#4f8f2f', '#64a63b', '#7fbd4b', '#9ad35f'];
  const COLORS = {
    k: '#2b1d17', w: '#f7ecdc', s: '#e3cfb6', o: '#e08238', O: '#b35e26', b: '#7d5a48', B: '#5e4235',
    p: '#f2a3a3', g: '#2f5c9e', m: '#fff4dc', M: '#f1dfbd', a: '#ff8fb1',
    // Pink cat-face bowl
    r: '#c9627a', q: '#f6a5b8', Q: '#ffd0dc', x: '#fffaf4',
    // Butterfly with pale, see-through fairy wings
    e: '#5f86bd', i: '#dcefff', v: '#3d3550',
  };

  const light = { alt: 0, toDusk: 0, toDay: 0, night: 0, day: 0, tint: [1, 1, 1] };
  const byLight = (s) => mix(mix(s[0], s[1], light.toDusk), s[2], light.toDay);

  // Daylight colour -> colour in the current light. `lift` keeps the cat
  // and her cup a little brighter than the field, so she never gets lost.
  const litCache = new Map();
  function lit(h, lift = 0) {
    const key = h + lift;
    let c = litCache.get(key);
    if (!c) {
      const t = mix(light.tint, [1, 1, 1], lift);
      c = css(hex(h).map((v, i) => v * t[i]));
      litCache.set(key, c);
    }
    return c;
  }

  // ----- Sprites ('.' is see-through, other letters are COLORS keys) -----
  const WINGS_OPEN = ['ee...ee', 'eieveie', 'eiiviie', '.eivie.', '..e.e..'];
  const WINGS_SHUT = ['.e...e.', '.eivie.', '..eve..', '...v...', '.......'];
  const BANG = ['k', 'k', 'k', '.', 'k'];
  const ZED = ['wwwww', '...w.', '..w..', '.w...', 'wwwww'];
  const HEART = ['aa.aa', 'aaaaa', '.aaa.', '..a..'];
  function sprite(rows, x, y, flip = false, swap = null, lift = 0.6) {
    const w = rows[0].length;
    for (let j = 0; j < rows.length; j++) {
      for (let i = 0; i < w; i++) {
        const ch = (swap && swap[i + ',' + j]) || rows[j][i];
        if (ch === '.') continue;
        ctx.fillStyle = lit(COLORS[ch], lift);
        ctx.fillRect(x + (flip ? w - 1 - i : i), y + j, 1, 1);
      }
    }
  }

  // ----- The world: sizes, layout and cached layers -----
  // The cat and butterfly move in scene units (W x H; baseY is the ground
  // line she lies on). The canvas is FINE times bigger, and the scenery
  // (sky, field, sunflowers, grass) is painted at that finer detail, in
  // canvas pixels (CW x CH).
  const FINE = 2;
  let W = 0, H = 0, PX = 4, horizon = 0, baseY = 0, homeX = 0;
  let CW = 0, CH = 0, HZ = 0, GROUND = 0;
  let stars = [], clouds = [], field = [], frontIndex = 0, specks = [], fireflies = [], pollen = [];
  let farHills = [], nearHills = [];
  const skyLayer = document.createElement('canvas');
  const landLayer = document.createElement('canvas');
  const heads = new Map();
  let paintedAt = null;
  // Sunflowers squished flat where she naps: [x from her middle, y, size, stem angle], in canvas pixels
  // Flowers smaller than this, and grass this far back, are painted once into the field layer
  const BAKED = 3.2, BAKED_GRASS = 0.3;
  const SQUISHED = [[-22, 1, 11, -2.8], [-7, 3, 10, -1.9], [11, 3, 12, 1.4], [27, 0, 9, 0.3]];

  function build() {
    const r = seeded(20261126);
    stars = Array.from({ length: Math.round(W / 3) }, () => ({
      x: Math.floor(r() * CW), y: Math.floor(r() * HZ * 0.85), p: r() * 6.28, s: 0.4 + r() * 1.6, big: r() < 0.12,
    }));

    clouds = Array.from({ length: Math.max(3, Math.round(W / 70)) }, () => makeCloud(r));

    const a = r() * 6, b = r() * 6;
    farHills = Array.from({ length: CW }, (_, x) =>
      Math.round(HZ - FINE * (9 + 5 * Math.sin((x / FINE) * 0.019 + a) + 3 * Math.sin((x / FINE) * 0.051 + b))));
    nearHills = Array.from({ length: CW }, (_, x) =>
      Math.round(HZ - FINE * (3 + 3 * Math.sin((x / FINE) * 0.033 + b) + 1.5 * Math.sin((x / FINE) * 0.11 + a))));

    specks = Array.from({ length: Math.round((CW * (CH - HZ)) / 30) }, () => ({
      x: Math.floor(r() * CW), y: HZ + Math.floor(r() * (CH - HZ)), light: r() < 0.3,
    }));

    // Sunflowers and grass in one list, sorted from the back of the field to
    // the front. A flower's y is its head; its stem runs down from there, and
    // the front rows' heads hang off the bottom of the screen.
    field = [];
    for (let d = 0.01; d < 1.06; ) {
      const R = 1 + 21 * Math.pow(d, 1.3);
      const y = Math.round(HZ + (CH - HZ + R * 0.5) * d);
      const gap = Math.max(5, R * 2.3);
      for (let x = r() * gap; x < CW + gap; x += gap * (0.78 + r() * 0.45)) {
        field.push({
          kind: 'flower', x: Math.round(x), y, d, R: R * (0.85 + r() * 0.3),
          stem: Math.round(8 + 70 * d), p: r() * 6.28, leaf: r() < 0.5 ? -1 : 1,
        });
      }
      d += Math.max(0.008, (R * 1.15) / (CH - HZ));
    }
    for (let i = 0; i < CW * 1.2; i++) {
      const d = Math.pow(r(), 0.6) * 1.04;
      field.push({
        kind: 'grass', x: Math.round(r() * CW), y: Math.round(HZ + (CH - HZ) * d + 1), d,
        len: 2 + 26 * d * (0.5 + r() * 0.8), p: r() * 6.28, tone: Math.floor(r() * GRASS.length),
      });
    }
    // Short, flattened grass where she naps
    for (let i = 0; i < 110; i++) {
      field.push({
        kind: 'grass', x: Math.round((homeX + 16 + (r() - 0.5) * 46) * FINE), y: Math.round(GROUND - r() * 14), d: 0.7,
        len: 3 + r() * 5, p: r() * 6.28, tone: 1 + Math.floor(r() * (GRASS.length - 1)),
      });
    }
    field.sort((p, q) => p.y - q.y);
    frontIndex = field.findIndex((it) => it.y > GROUND);
    if (frontIndex < 0) frontIndex = field.length;

    // Fireflies: a little cloud of them around the cat, the rest over the field and sky
    fireflies = Array.from({ length: 30 }, (_, i) => {
      const near = i < 11;
      return {
        x: near ? (homeX + 14) + (r() - 0.5) * 60 : r() * W,
        y: near ? baseY - 6 - r() * 22 : horizon - 45 + r() * (H - horizon + 30),
        ax: 3 + r() * 7, ay: 2 + r() * 4, s1: 0.2 + r() * 0.45, s2: 0.6 + r() * 1.3, p: r() * 6.28,
      };
    });
    pollen = Array.from({ length: 16 }, () => ({ x: r() * W, y: horizon - 30 + r() * (H - horizon + 10), s: 0.5 + r(), p: r() * 6.28 }));
  }

  // A cloud is a row of round puffs on a flat bottom, tallest in the middle
  function makeCloud(r) {
    const w = Math.round((24 + r() * 30) * FINE);
    const h = Math.round((9 + r() * 6) * FINE);
    const n = 3 + Math.floor(r() * 3);
    const base = h - 1;
    const puffs = Array.from({ length: n }, (_, i) => {
      const middle = 1 - Math.abs(i / (n - 1) - 0.5) * 1.3;
      return { x: w * (0.14 + (0.72 * i) / (n - 1)) + (r() - 0.5) * 6, r: h * (0.42 + 0.55 * middle) * (0.85 + r() * 0.3) };
    });
    const pixels = [];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let edge = -1;
        for (const p of puffs) edge = Math.max(edge, p.r - Math.hypot(x - p.x, (y - base) * 1.1));
        if (edge + (bayer(x, y) - 0.5) * 1.6 <= 0) continue;
        const shade = y / h + (bayer(x, y) - 0.5) * 0.15;
        pixels.push([x, y, shade < 0.55 ? 0 : shade < 0.82 ? 1 : 2]);
      }
    }
    const layer = document.createElement('canvas');
    layer.width = w;
    layer.height = h;
    return { x: r() * CW, y: Math.round((4 + r() * horizon * 0.42) * FINE), w, sp: 0.6 + r() * 0.7, pixels, layer };
  }

  // A sunflower head of radius R: a dithered brown seed disc inside a ring
  // of pointed petals, shaded darker underneath. `flat` squashes it for the
  // ones lying on the ground.
  function headSprite(R, flat = false) {
    R = Math.round(R * 2) / 2;
    const key = R + (flat ? 'f' : '');
    let c = heads.get(key);
    if (c) return c;
    const size = Math.ceil(R * 2) + 2;
    c = document.createElement('canvas');
    c.width = size;
    c.height = flat ? Math.ceil(size * 0.45) + 2 : size;
    const hc = c.getContext('2d');
    const cx = size / 2, cy = c.height / 2, core = R * 0.42;
    for (let y = 0; y < c.height; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x + 0.5 - cx, dy = (y + 0.5 - cy) / (flat ? 0.45 : 1);
        const rho = Math.hypot(dx, dy);
        const edge = core + (R - core) * (0.55 + 0.45 * Math.abs(Math.cos(Math.atan2(dy, dx) * 6)));
        let col = null;
        if (R < 2.5) col = rho <= R ? FLOWER.y : null;
        else if (rho <= core) col = rho > core - 1 || bayer(x, y) > 0.62 ? FLOWER.B : bayer(x + 2, y + 1) < 0.14 ? FLOWER.b2 : FLOWER.b;
        else if (rho <= edge) col = rho > edge - 1 || dy > core * 0.35 ? FLOWER.Y : rho < core + 1.5 ? FLOWER.y2 : FLOWER.y;
        if (!col) continue;
        hc.fillStyle = lit(col);
        hc.fillRect(x, y, 1, 1);
      }
    }
    heads.set(key, c);
    return c;
  }

  // Repaint the layers that only change when the light changes
  function paint() {
    litCache.clear();
    heads.clear();
    paintBowl();

    // Sky: a three-stop gradient, posterised with dithering for the pixel look
    const sctx = skyLayer.getContext('2d');
    const sky = sctx.createImageData(CW, HZ);
    const top = byLight(SKY[0]), mid = byLight(SKY[1]), low = byLight(SKY[2]);
    for (let y = 0; y < HZ; y++) {
      const t = y / Math.max(1, HZ - 1);
      const c = t < 0.55 ? mix(top, mid, t / 0.55) : mix(mid, low, (t - 0.55) / 0.45);
      for (let x = 0; x < CW; x++) {
        const d = bayer(x, y);
        const i = (y * CW + x) * 4;
        sky.data[i] = Math.floor(c[0] / 7 + d) * 7;
        sky.data[i + 1] = Math.floor(c[1] / 7 + d) * 7;
        sky.data[i + 2] = Math.floor(c[2] / 7 + d) * 7;
        sky.data[i + 3] = 255;
      }
    }
    sctx.putImageData(sky, 0, 0);

    // Clouds
    const tones = CLOUD.map(byLight);
    for (const cloud of clouds) {
      const cctx = cloud.layer.getContext('2d');
      cctx.clearRect(0, 0, cloud.w, cloud.layer.height);
      for (const [x, y, s] of cloud.pixels) {
        cctx.fillStyle = css(tones[s]);
        cctx.fillRect(x, y, 1, 1);
      }
    }

    // Hills and the field behind the flowers
    const lctx = landLayer.getContext('2d');
    const land = lctx.createImageData(CW, CH);
    const tint = (h) => hex(h).map((v, i) => v * light.tint[i]);
    const L = Object.fromEntries(Object.entries(LAND).map(([k, v]) => [k, tint(v)]));
    const put = (x, y, c) => {
      if (x < 0 || y < 0 || x >= CW || y >= CH) return;
      const i = (y * CW + x) * 4;
      land.data[i] = c[0];
      land.data[i + 1] = c[1];
      land.data[i + 2] = c[2];
      land.data[i + 3] = 255;
    };
    for (let x = 0; x < CW; x++) {
      for (let y = farHills[x]; y < HZ; y++) put(x, y, y - farHills[x] < FINE ? L.farHillTop : L.farHill);
      for (let y = nearHills[x]; y < HZ; y++) put(x, y, y - nearHills[x] < FINE ? L.nearHillTop : L.nearHill);
    }
    const bands = [L.field1, L.field2, L.field3];
    for (let y = HZ; y < CH; y++) {
      const v = ((y - HZ) / (CH - HZ)) * 2;
      for (let x = 0; x < CW; x++) {
        const band = Math.floor(v);
        put(x, y, bands[Math.min(2, band + (v - band > bayer(x, y) ? 1 : 0))]);
      }
    }
    for (const s of specks) put(s.x, s.y, s.light ? L.speckLight : L.speck);
    // The farthest sunflowers are just yellow dots, baked into the field
    const farYellow = tint(FLOWER.y);
    for (const it of field) {
      if (it.kind === 'flower' && it.R < 2) {
        put(it.x, it.y, farYellow);
        if (it.R > 1.5) put(it.x + 1, it.y, farYellow);
      }
    }
    lctx.putImageData(land, 0, 0);

    // Small far-off flowers and grass barely move, so they're painted once
    // here instead of every frame
    lctx.fillStyle = lit(FLOWER.stem);
    for (const it of field) {
      if (it.kind === 'flower' && it.R >= 2 && it.R < BAKED) {
        lctx.fillRect(it.x, it.y, 1, it.stem);
        const head = headSprite(it.R);
        lctx.drawImage(head, Math.round(it.x - head.width / 2), Math.round(it.y - head.height / 2));
      }
    }
    for (const it of field) {
      if (it.kind === 'grass' && it.d < BAKED_GRASS) {
        lctx.fillStyle = lit(GRASS[it.tone]);
        lctx.fillRect(it.x, Math.round(it.y - it.len), 1, Math.round(it.len));
      }
    }
  }

  // Her bowl of warm milk, painted at canvas detail: pink on top, a white
  // cat face underneath, a rim of milk and a thin rose outline
  const bowlLayer = document.createElement('canvas');
  function paintBowl() {
    const w = 28, h = 18, cx = 14;
    bowlLayer.width = w;
    bowlLayer.height = h;
    const b = bowlLayer.getContext('2d');
    const pick = (x, y) => {
      const dx = x + 0.5 - cx, ry = y + 0.5;
      if (ry < 4.5) return (dx / 12.5) ** 2 + ((ry - 3) / 2.2) ** 2 <= 1 ? ((dx / 10.6) ** 2 + ((ry - 3.2) / 1.4) ** 2 <= 1 ? (ry < 3 ? 'm' : 'M') : 'Q') : null;
      const half = 12.5 * Math.sqrt(Math.max(0, 1 - ((ry - 3) / 14.5) ** 2));
      if (Math.abs(dx) > half) return null;
      const ear = (ex) => ry > 7.5 - (2.6 - Math.abs(dx - ex)) * 1.2 && Math.abs(dx - ex) < 2.6;
      return ry < 8.5 && !ear(-6) && !ear(6) ? 'q' : 'x';
    };
    const shape = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) shape.push(pick(x, y));
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? null : shape[y * w + x]);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let c = at(x, y);
        if (!c && (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1))) c = 'r';
        if (!c) continue;
        b.fillStyle = lit(COLORS[c], 0.6);
        b.fillRect(x, y, 1, 1);
      }
    }
    // the cat face: eyes, little mouth, pink cheeks
    b.fillStyle = lit(COLORS.r, 0.6);
    for (const [x, y, ww, hh] of [[9, 11, 2, 2], [17, 11, 2, 2], [13, 14, 1, 1], [14, 13, 1, 1], [15, 14, 1, 1]]) b.fillRect(x, y, ww, hh);
    b.fillStyle = lit(COLORS.q, 0.6);
    b.fillRect(6, 13, 2, 1);
    b.fillRect(20, 13, 2, 1);
  }

  // ----- Light -----
  let alt = null;
  let heroLight = -1;
  const targetAltitude = () =>
    mode === 'live' ? sunAltitude(Date.now(), TUZLA.lat, TUZLA.lon) : MODE_ALTITUDE[mode];

  function updateLight(dt, snap) {
    const target = targetAltitude();
    alt = alt === null || snap ? target : alt + (target - alt) * (1 - Math.exp(-dt * 2.4));
    light.alt = alt;
    light.toDusk = smooth(-12, -2, alt);
    light.toDay = smooth(0, 12, alt);
    light.night = 1 - smooth(-9, -3, alt);
    light.day = smooth(4, 14, alt);
    light.tint = mix(mix(TINT[0], TINT[1], light.toDusk), TINT[2], light.toDay);
    if (W && (paintedAt === null || Math.abs(paintedAt - alt) > 0.12)) {
      paint();
      paintedAt = alt;
    }

    // The name and intro line sit on the sky: dark ink by day, cream at night
    const v = smooth(-2, 8, alt);
    if (Math.abs(v - heroLight) > 0.01) {
      heroLight = v;
      const s = hero.style;
      s.setProperty('--hero-ink', css(mix([246, 240, 222], [45, 41, 32], v)));
      s.setProperty('--hero-muted', css(mix([218, 211, 190], [58, 52, 38], v)));
      s.setProperty('--hero-accent', css(mix([255, 214, 92], [107, 74, 5], v)));
      s.setProperty('--hero-mark', css(mix([255, 214, 92], [247, 221, 124], v), 0.35 + 0.65 * v));
      s.setProperty('--hero-shadow', `rgba(0, 0, 0, ${(0.35 * (1 - v)).toFixed(2)})`);
    }

    // Once the sun is well down, the rest of the page goes dark too
    const sky = alt < -3 ? 'night' : 'day';
    if (document.documentElement.dataset.sky !== sky) document.documentElement.dataset.sky = sky;
  }

  // ----- Drawing the parts of the scene -----
  const wind = (t) => 0.55 + 0.25 * Math.sin(t * 0.21) + 0.2 * Math.sin(t * 0.53 + 1.3) + 0.12 * Math.sin(t * 1.7 + 0.4);

  function disc(cx, cy, r, color, alpha, ring = 0) {
    ctx.fillStyle = css(color, alpha);
    for (let y = -Math.ceil(r); y <= r; y++) {
      for (let x = -Math.ceil(r); x <= r; x++) {
        const d = Math.hypot(x, y);
        if (d > r || d < ring) continue;
        if (ring && bayer(cx + x, cy + y) > 0.5) continue;
        ctx.fillRect(cx + x, cy + y, 1, 1);
      }
    }
  }

  // Stars, moon and sun, in canvas pixels
  function drawSkyLights(t) {
    if (light.night > 0.01) {
      for (const s of stars) {
        const a = light.night * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.s + s.p)));
        ctx.fillStyle = `rgba(255, 251, 232, ${a})`;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (s.big && a > 0.75) {
          ctx.fillStyle = `rgba(255, 251, 232, ${a * 0.35})`;
          ctx.fillRect(s.x - 1, s.y, 3, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 3);
        }
      }
      const mx = Math.round(CW * 0.8), my = Math.round(HZ * 0.3), F = FINE;
      disc(mx, my, 9 * F, [243, 238, 214], 0.18 * light.night, 6 * F);
      disc(mx, my, 5 * F, [243, 238, 214], light.night);
      ctx.fillStyle = `rgba(206, 197, 168, ${light.night})`;
      ctx.fillRect(mx - 4, my - 2, 3, 3);
      ctx.fillRect(mx + 3, my + 3, 2, 2);
      ctx.fillRect(mx + 2, my - 6, 2, 1);
    }
    if (light.alt > -5) {
      const x = Math.round(CW * 0.84);
      const y = Math.round(HZ - 6 - (clamp(light.alt, -5, 45) / 45) * HZ * 0.8);
      disc(x, y, 10 * FINE, mix([255, 176, 112], [255, 240, 160], light.toDay), 0.45, 6.5 * FINE);
      disc(x, y, 5.5 * FINE, mix([255, 157, 77], [255, 246, 196], light.toDay), 1);
    }
  }

  function drawClouds(dt, w) {
    for (const c of clouds) {
      c.x += dt * (1 + w * 2.6) * c.sp * FINE;
      if (c.x > CW + 2) c.x = -c.w - 2;
      ctx.drawImage(c.layer, Math.round(c.x), c.y);
    }
  }

  // A thin line from (x, y) going down `len` rows, curving by `bend` at the
  // top. Drawn as a few tall runs instead of pixel by pixel.
  function stalk(x, y, len, bend, width) {
    let from = 0, cur = Math.round(bend);
    for (let j = 1; j <= len; j++) {
      const dx = j < len ? Math.round(bend * (1 - j / len) ** 2) : null;
      if (dx !== cur) {
        ctx.fillRect(x + cur, y + from, width, j - from);
        from = j;
        cur = dx;
      }
    }
  }

  // Draws field items [from, to) in canvas pixels. In front of the cat and
  // her bowl, flowers sink down and lean aside and grass is flattened, so
  // she always stays in view.
  function drawField(t, w, from, to) {
    const sway = 0.25 + w * 0.75;
    const droop = Math.round(light.night * 2);
    const stem = lit(FLOWER.stem), leaf = lit(FLOWER.leaf), blades = GRASS.map((g) => lit(g));
    const zones = [[(cat.x - 2) * FINE, (cat.x + 26) * FINE], [(homeX + 23) * FINE, (homeX + 38) * FINE]];
    const middle = (cat.x + 12) * FINE;
    for (let i = from; i < to; i++) {
      const it = field[i];
      let push = 0;
      if (it.y > GROUND - 4) {
        const gap = Math.min(...zones.map(([a, b]) => (it.x < a ? a - it.x : it.x > b ? it.x - b : 0)));
        push = 1 - smooth(0, 16, gap);
      }
      if (it.kind === 'grass') {
        if (it.d < BAKED_GRASS) continue;
        const len = Math.round(it.len * (1 - 0.7 * push));
        if (len < 1) continue;
        const lean = (Math.sin(t * 1.7 - it.x * 0.02 + it.p) * 0.6 + w * 0.6) * len * 0.2;
        ctx.fillStyle = blades[it.tone];
        stalk(it.x, it.y - len, len, lean, 1);
        continue;
      }
      if (it.R < BAKED) continue; // painted once into the field layer
      // The sine travels across the field, so the wind looks like waves
      const bend = (Math.sin(t * 1.8 - it.x * 0.06 + it.p * 0.3) * sway + w * 0.7) * (0.6 + it.d * 5)
        + Math.sign(it.x - middle) * push * 6;
      const sink = push * Math.max(0, GROUND + 3 - (it.y - it.R));
      const hy = Math.round(it.y + sink) + droop;
      ctx.fillStyle = stem;
      stalk(it.x, hy, it.stem, bend, it.R > 9 ? 2 : 1);
      if (it.R > 5) {
        // a leaf partway down the stem
        const j = it.stem * 0.4, L = Math.round(it.R * 0.9);
        const lx = it.x + Math.round(bend * 0.36), ly = Math.round(hy + j);
        ctx.fillStyle = leaf;
        for (let k = 0; k < L; k++) {
          const wdt = Math.max(1, Math.round(Math.sin(((k + 0.5) / L) * Math.PI) * it.R * 0.32));
          ctx.fillRect(lx + it.leaf * (k + 1), Math.round(ly - k * 0.45 - wdt / 2), 1, wdt);
        }
      }
      const head = headSprite(it.R);
      ctx.drawImage(head, Math.round(it.x + bend - head.width / 2), Math.round(hy - head.height / 2));
    }
  }

  // The sunflowers she's squished flat, lying on the ground where she naps
  function drawSquished() {
    const cx = (homeX + 12) * FINE;
    ctx.fillStyle = lit(FLOWER.stem);
    for (const [dx, dy, R, a] of SQUISHED) {
      const x = cx + dx, y = GROUND + dy;
      for (let k = 0; k < R * 2.2; k++) ctx.fillRect(Math.round(x + Math.cos(a) * k), Math.round(y + Math.sin(a) * k * 0.3), 1, 1);
    }
    for (const [dx, dy, R] of SQUISHED) {
      const head = headSprite(R, true);
      ctx.drawImage(head, Math.round(cx + dx - head.width / 2), Math.round(GROUND + dy - head.height / 2));
    }
  }

  function drawPollen(t, dt, w) {
    if (light.day < 0.05) return;
    ctx.fillStyle = `rgba(255, 242, 168, ${0.8 * light.day})`;
    for (const p of pollen) {
      p.x += dt * (5 + w * 16) * p.s;
      if (p.x > W + 1) p.x = -1;
      ctx.fillRect(Math.round(p.x), Math.round(p.y + Math.sin(t * 1.6 + p.p) * 3), 1, 1);
    }
  }

  function drawFireflies(t) {
    // When the Morse secret is solved, the fireflies gather into a heart
    // above the cat (even in daylight), then drift back home
    const gather = party > 0 ? smooth(0, 1.5, Math.min(PARTY - party, party)) : 0;
    const shown = Math.max(light.night, gather);
    if (shown < 0.02) return;
    const hx = (cat.x + 12), hy = (baseY - 26);
    fireflies.forEach((f, i) => {
      let x = f.x + Math.sin(t * f.s1 + f.p) * f.ax;
      let y = f.y + Math.cos(t * f.s1 * 1.3 + f.p) * f.ay;
      let glow = Math.max(0, Math.sin(t * f.s2 + f.p * 2));
      if (gather > 0) {
        const a = (i / fireflies.length) * Math.PI * 2;
        const px = 16 * Math.sin(a) ** 3;
        const py = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        x += (hx + px * 1.1 - x) * gather;
        y += (hy + py * 1.1 - y) * gather;
        glow += (0.8 + 0.2 * Math.sin(t * 3 + i) - glow) * gather;
      }
      x = Math.round(x);
      y = Math.round(y);
      const a = shown * (0.2 + 0.8 * glow * glow);
      // Yellow glow at night; pink in daylight, so the heart shows on the sunflowers
      const pink = light.day * gather;
      ctx.fillStyle = css(mix([255, 244, 160], [255, 96, 150], pink), a);
      ctx.fillRect(x, y, 1, 1);
      if (glow > 0.6) {
        ctx.fillStyle = css(mix([214, 242, 107], [255, 170, 200], pink), a * (0.45 + 0.4 * pink));
        ctx.fillRect(x - 1, y, 1, 1);
        ctx.fillRect(x + 1, y, 1, 1);
        ctx.fillRect(x, y - 1, 1, 1);
        ctx.fillRect(x, y + 1, 1, 1);
      }
    });
  }

  // The firefly beside the cat that blinks MEOW in Morse code
  function drawMessenger(t) {
    if (light.night < 0.3 || party > 0) return;
    const x = Math.round((homeX + 30) + Math.sin(t * 0.5) * 4);
    const y = Math.round((baseY - 22) + Math.cos(t * 0.7) * 3);
    const a = light.night;
    if (!morseOn(t)) {
      ctx.fillStyle = `rgba(255, 236, 150, ${0.15 * a})`;
      ctx.fillRect(x, y, 1, 1);
      return;
    }
    ctx.fillStyle = `rgba(255, 214, 92, ${0.35 * a})`;
    ctx.fillRect(x - 2, y - 1, 5, 3);
    ctx.fillRect(x - 1, y - 2, 3, 5);
    ctx.fillStyle = `rgba(255, 250, 200, ${a})`;
    ctx.fillRect(x - 1, y, 3, 1);
    ctx.fillRect(x, y - 1, 1, 3);
  }

  // ----- The cat, her milk and the butterfly -----
  const cat = { x: 0, dir: 1, state: 'rest', t: 0, step: 0, hop: 0, cool: 0, blink: 0, nextBlink: 2, moving: false, happy: 0 };
  let fly = null;
  let nextVisit = 7;
  let zeds = [];
  let zedTimer = 0;
  let hearts = [];
  let heartTimer = 0;
  // Morse code secret state (see the secret section further down)
  const PARTY = 9;
  let party = 0;
  let marks = [];

  function setCat(state) {
    cat.state = state;
    cat.t = 0;
  }

  function moveCat(target, speed, dt, stepRate) {
    const dx = target - cat.x;
    if (Math.abs(dx) < 0.5) {
      cat.x = target;
      return true;
    }
    cat.dir = Math.sign(dx);
    cat.x += cat.dir * Math.min(Math.abs(dx), speed * dt);
    cat.step += dt * stepRate;
    cat.moving = true;
    return false;
  }

  function updateCat(dt) {
    cat.t += dt;
    cat.cool -= dt;
    cat.moving = false;
    cat.hop = Math.max(0, cat.hop - dt);
    cat.nextBlink -= dt;
    if (cat.nextBlink < 0) {
      cat.blink = 0.15;
      cat.nextBlink = 2.5 + Math.random() * 4;
    }
    cat.blink -= dt;

    const sleepy = light.night > 0.55;
    switch (cat.state) {
      case 'rest':
        if (sleepy && cat.happy <= 0) setCat('sleep');
        break;
      case 'sleep':
        if (light.night < 0.4 || cat.happy > 0) setCat('rest');
        break;
      case 'stand':
        if (fly) cat.dir = Math.sign(fly.x - (cat.x + 11)) || cat.dir;
        if (cat.t > 0.6) setCat(fly ? 'chase' : 'return');
        break;
      case 'chase': {
        if (!fly) {
          setCat('return');
          break;
        }
        // Always face the butterfly (turning round if it flies over her back),
        // run forwards until her nose is just behind it, then pounce
        const offset = fly.x - (cat.x + 11);
        if (Math.abs(offset) > 3) cat.dir = Math.sign(offset);
        const target = clamp(cat.dir > 0 ? fly.x - 24 : fly.x + 2, 1, W - 23);
        if ((target - cat.x) * cat.dir > 0) moveCat(target, 34, dt, 15);
        const gap = cat.dir > 0 ? fly.x - (cat.x + 21) : cat.x - fly.x;
        if (gap > -3 && gap < 8 && fly.y > baseY - 30 && cat.cool <= 0 && cat.hop <= 0) {
          cat.hop = 0.45;
          cat.cool = 1.8;
        }
        break;
      }
      case 'return':
        if (moveCat(homeX, 17, dt, 9)) {
          cat.dir = 1;
          setCat(sleepy ? 'sleep' : 'rest');
        }
        break;
    }

    if (cat.state === 'sleep') {
      zedTimer -= dt;
      if (zedTimer <= 0) {
        zeds.push({ x: cat.x + 19, y: baseY - 15, t: 0 });
        zedTimer = 1.8;
      }
    }
    zeds = zeds.filter((z) => (z.t += dt) < 2.6);

    // A happy cat (secret solved) sends little hearts up
    cat.happy = Math.max(0, cat.happy - dt);
    if (cat.happy > 0) {
      heartTimer -= dt;
      if (heartTimer <= 0) {
        hearts.push({ x: cat.x + 17 + Math.random() * 4, y: baseY - 15, t: 0 });
        heartTimer = 0.7;
      }
    }
    hearts = hearts.filter((h) => (h.t += dt) < 2.2);
    marks = marks.filter((m) => (m.t += dt) < 1.6);
  }

  function updateFly(dt) {
    if (!fly) {
      if (light.day > 0.7 && cat.state === 'rest') {
        nextVisit -= dt;
        if (nextVisit <= 0) {
          const fromLeft = Math.random() < 0.5;
          fly = { x: fromLeft ? -4 : W + 4, y: baseY - 34, tx: 0, ty: 0, t: 0, timer: 0, phase: 'arrive' };
        }
      }
      return;
    }

    fly.t += dt;
    const headX = cat.x + 19, headY = baseY - 17;
    const near = (r) => Math.hypot(fly.tx - fly.x, fly.ty - fly.y) < r;
    const wander = () => {
      let x;
      do x = 6 + Math.random() * (W - 14);
      while (Math.abs(x - (cat.x + 11)) < 30 && W > 90);
      fly.tx = x;
      fly.ty = baseY - 16 - Math.random() * 16;
    };
    const leave = () => {
      fly.phase = 'leave';
      fly.tx = fly.x + (Math.random() < 0.5 ? -40 : 40);
      fly.ty = -14;
    };

    if (light.day < 0.5 && fly.phase !== 'leave') leave();
    if (fly.phase === 'arrive') {
      fly.tx = headX;
      fly.ty = headY - 4;
      if (near(3)) {
        fly.phase = 'tease';
        fly.timer = 2.4;
        setCat('alert');
      }
    } else if (fly.phase === 'tease') {
      fly.tx = headX + Math.sin(fly.t * 2.2) * 4;
      fly.ty = headY - 5 + Math.cos(fly.t * 3.1) * 2;
      fly.timer -= dt;
      if (fly.timer <= 0) {
        fly.phase = 'flee';
        fly.timer = 8 + Math.random() * 4;
        wander();
        setCat('stand');
      }
    } else if (fly.phase === 'flee') {
      if (near(3)) wander();
      fly.timer -= dt;
      if (fly.timer <= 0) leave();
    } else if (fly.y < -6) {
      fly = null;
      nextVisit = 35 + Math.random() * 30;
      if (cat.state !== 'rest' && cat.state !== 'sleep') setCat('return');
      return;
    }

    const speed = { arrive: 26, tease: 14, flee: 27, leave: 24 }[fly.phase];
    const dx = fly.tx - fly.x, dy = fly.ty - fly.y;
    const dist = Math.hypot(dx, dy) || 1;
    const stepLen = Math.min(dist, speed * dt);
    fly.x += (dx / dist) * stepLen;
    fly.y += (dy / dist) * stepLen + Math.sin(fly.t * 8) * 0.35;
  }

  // ----- Painting the cat -----
  // She's drawn at FINE times the scene's detail. Each frame her pose is
  // painted from simple shapes (ellipses for body and head, rounded sticks
  // for legs, a chain of dots for the tail) into a grid of colour letters,
  // then given a thin outline. x points the way she faces; (0, 0) is the
  // ground under her middle.
  const GRID_W = 80, GRID_H = 56, GX = 40, GY = 52;
  const grid = new Array(GRID_W * GRID_H).fill('.');
  const inGrid = (x, y) => x + GX >= 0 && x + GX < GRID_W && y + GY >= 0 && y + GY < GRID_H;
  const at = (x, y) => (inGrid(x, y) ? grid[x + GX + (y + GY) * GRID_W] : '.');
  const plot = (x, y, c) => {
    if (inGrid(x, y)) grid[x + GX + (y + GY) * GRID_W] = c;
  };

  // Fill an ellipse. `color` is a letter or (x, y) => letter. With `over`,
  // it only paints on top of fur that's already there (for patches).
  function blob(cx, cy, rx, ry, color, over = false) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy > 1 || (over && at(x, y) === '.')) continue;
        plot(x, y, typeof color === 'function' ? color(x, y) : color);
      }
    }
  }

  // A rounded stick from (x1, y1) to (x2, y2); `color` gets 0 at the top, 1 at the paw
  function limb(x1, y1, x2, y2, r, color) {
    const len2 = (x2 - x1) ** 2 + (y2 - y1) ** 2 || 1;
    for (let y = Math.floor(Math.min(y1, y2) - r); y <= Math.ceil(Math.max(y1, y2) + r); y++) {
      for (let x = Math.floor(Math.min(x1, x2) - r); x <= Math.ceil(Math.max(x1, x2) + r); x++) {
        const px = x + 0.5, py = y + 0.5;
        const t = clamp(((px - x1) * (x2 - x1) + (py - y1) * (y2 - y1)) / len2, 0, 1);
        if (Math.hypot(px - x1 - t * (x2 - x1), py - y1 - t * (y2 - y1)) <= r) plot(x, y, color(t));
      }
    }
  }

  function triangle(ax, ay, bx, by, cx, cy, color) {
    const side = (x1, y1, x2, y2, x, y) => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    for (let y = Math.floor(Math.min(ay, by, cy)); y <= Math.ceil(Math.max(ay, by, cy)); y++) {
      for (let x = Math.floor(Math.min(ax, bx, cx)); x <= Math.ceil(Math.max(ax, bx, cx)); x++) {
        const px = x + 0.5, py = y + 0.5;
        const s1 = side(ax, ay, bx, by, px, py), s2 = side(bx, by, cx, cy, px, py), s3 = side(cx, cy, ax, ay, px, py);
        if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) plot(x, y, color);
      }
    }
  }

  // A banded calico tail: a chain of dots that curls and sways
  function tail(x, y, start, bend, sway, t, count) {
    let a = start;
    for (let i = 0; i < count; i++) {
      a += bend + Math.sin(t * 2.1 - i * 0.45) * sway * (i / count);
      x += Math.cos(a) * 1.5;
      y += Math.sin(a) * 1.5;
      blob(x, y, 1.9, 1.9, i >= count - 2 ? 'b' : Math.floor(i / 2) % 2 ? 'O' : 'o');
    }
  }

  function eye(x, y, closed) {
    if (closed) {
      plot(x, y + 1, 'k');
      plot(x + 1, y + 1, 'k');
      return;
    }
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) plot(x + dx, y + dy, 'g');
    plot(x + 1, y, 'x'); // a little shine
  }

  // Standing or walking, side view. `phase` turns the legs, `stride` is how far they swing.
  function paintStanding(t, phase, stride, blink) {
    const legLength = 11;
    const by = -(legLength + 6) - Math.abs(Math.sin(phase)) * stride * 0.15;
    const paw = (hx, offset) => [
      hx + Math.sin(phase + offset) * stride,
      -Math.max(0, Math.cos(phase + offset)) * stride * 0.55,
    ];
    // Diagonal pairs move together: far back + near front, far front + near back
    const leg = (hx, offset, top, bottom) => {
      const [px, py] = paw(hx, offset);
      limb(hx, by + 2, px, py - 2, 2.2, (s) => (s > 0.8 ? bottom : top));
    };
    leg(-8, Math.PI, 'O', 's');
    leg(6, 0, 's', 's');
    tail(-12, by - 3, Math.PI + 1.25, 0.07, 0.45, t, 12);
    blob(0, by, 12, 7, 'w');
    blob(-6, by - 2.5, 7.5, 5, 'o', true);
    blob(2.5, by - 5, 4.5, 2.5, 'b', true);
    blob(0, by + 4.5, 9.5, 2.4, 's', true);
    leg(-5, 0, 'o', 'w');
    leg(9, Math.PI, 'w', 'w');

    const hx = 12, hy = by - 7;
    triangle(hx - 6, hy - 4, hx - 1, hy - 6, hx - 5, hy - 11, 'b');
    triangle(hx, hy - 5, hx + 6, hy - 4, hx + 4, hy - 11, 'o');
    triangle(hx + 1.5, hy - 5, hx + 4.5, hy - 4.5, hx + 3.6, hy - 8.5, 'p');
    blob(hx, hy, 7, 6.3, (x, y) => (y < hy - 1 && x < hx + 4 ? 'o' : 'w'));
    blob(hx - 4, hy - 3, 3, 3.2, 'b', true);
    eye(hx + 2, hy - 1, blink);
    plot(hx + 6, hy + 1, 'p');
  }

  // Lying down like a loaf, head up and facing you, front paws stretched out
  function paintLying(t, blink, alert) {
    tail(-15, -3, Math.PI, 0.16, 0.9, t, 11);
    blob(-1, -6.5, 15, 6.5, 'w');
    blob(-8, -8.5, 7.5, 5, 'o', true);
    blob(0, -11.5, 4.5, 2.2, 'b', true);
    blob(-11, -4, 4.5, 3.5, 'o', true);
    blob(-2, -1.4, 13, 1.6, 's', true);
    blob(13, -1.8, 4, 1.9, 'w');
    blob(18, -1.8, 3.6, 1.9, 'w');
    plot(15, -2, 's');
    plot(15, -1, 's');

    const hx = 12, hy = alert ? -15 : -14;
    triangle(hx - 7, hy - 2, hx - 2, hy - 5.5, hx - 6, hy - 11, 'o');
    triangle(hx - 5.6, hy - 4, hx - 3, hy - 5.2, hx - 5.2, hy - 8.4, 'p');
    triangle(hx + 2, hy - 5.5, hx + 7, hy - 2, hx + 6, hy - 11, 'b');
    blob(hx, hy, 7.5, 6.5, (x, y) => (y < hy - 2 ? 'o' : 'w'));
    blob(hx + 4.5, hy - 3.5, 3.5, 3, 'b', true);
    eye(hx - 4, hy - 1, blink);
    eye(hx + 2, hy - 1, blink);
    plot(hx - 1, hy + 2, 'p');
    plot(hx, hy + 2, 'p');
    plot(hx - 2, hy + 3, 's');
    plot(hx + 1, hy + 3, 's');
  }

  // Asleep: curled into a ball, head tucked in, striped tail wrapped round the front
  function paintCurled(t) {
    const breath = Math.sin(t * 1.4) * 0.5;
    blob(-1, -9, 16, 9 + breath, 'w');
    blob(-9, -11, 8, 6, 'o', true);
    blob(-1, -16 - breath, 5, 2.6, 'b', true);
    blob(-13, -5, 4, 3.5, 'o', true);
    blob(-2, -6, 13, 2.2, 's', true);
    for (let x = -13; x <= 8; x++) {
      blob(x, -2.6, 0.8, 2.3, x > 4 ? 's' : Math.floor((x + 13) / 3) % 2 ? 'O' : 'o');
    }

    const hx = 9, hy = -9;
    triangle(hx + 1, hy - 5, hx + 7, hy - 3, hx + 6, hy - 10, 'o');
    triangle(hx + 2.6, hy - 4.6, hx + 5.6, hy - 3.6, hx + 5.2, hy - 7.4, 'p');
    triangle(hx - 5, hy - 4, hx - 1, hy - 6, hx - 4, hy - 10, 'b');
    blob(hx, hy, 7, 6.2, (x, y) => (y < hy - 1 ? 'o' : 'w'));
    for (let x = hx - 3; x <= hx + 1; x += 2) {
      if (at(x, hy - 4) === 'o') plot(x, hy - 4, 'b');
      if (at(x, hy - 3) === 'o') plot(x, hy - 3, 'b');
    }
    plot(hx - 1, hy + 1, 'k');
    plot(hx, hy + 2, 'k');
    plot(hx + 1, hy + 2, 'k');
    plot(hx + 2, hy + 1, 'k');
    plot(hx + 5, hy + 2, 'p');
  }

  // A thin dark line all the way round her
  function outline() {
    const edges = [];
    for (let y = -GY; y < GRID_H - GY; y++) {
      for (let x = -GX; x < GRID_W - GX; x++) {
        if (at(x, y) !== '.') continue;
        if (at(x + 1, y) !== '.' || at(x - 1, y) !== '.' || at(x, y + 1) !== '.' || at(x, y - 1) !== '.') edges.push([x, y]);
      }
    }
    for (const [x, y] of edges) plot(x, y, 'k');
  }

  function drawCat(t) {
    grid.fill('.');
    const lying = cat.state === 'rest' || cat.state === 'alert' || cat.state === 'sleep';
    if (cat.state === 'sleep') paintCurled(t);
    else if (lying) paintLying(t, cat.blink > 0, cat.state === 'alert');
    else {
      const running = cat.state === 'chase';
      paintStanding(t, cat.step * 0.9, cat.moving ? (running ? 4.5 : 3) : 0, cat.blink > 0);
    }
    outline();

    // Draw the grid at full detail, one colour at a time
    const ox = Math.round((cat.x + 12) * FINE);
    const ground = (baseY + 1) * FINE;
    const hop = cat.hop > 0 ? Math.round(Math.sin(Math.PI * (cat.hop / 0.45)) * 7 * FINE) : 0;
    const flip = !lying && cat.dir < 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(ox - 16, ground - 1, 32, 2);
    const byColor = {};
    grid.forEach((c, i) => {
      if (c !== '.') (byColor[c] ||= []).push(i);
    });
    for (const c in byColor) {
      ctx.fillStyle = lit(COLORS[c], 0.6);
      for (const i of byColor[c]) {
        const x = (i % GRID_W) - GX, y = Math.floor(i / GRID_W) - GY;
        ctx.fillRect(ox + (flip ? -x - 1 : x), ground + y - hop, 1, 1);
      }
    }
    ctx.restore();
    if (cat.state === 'alert') sprite(BANG, Math.round(cat.x) + 18, baseY - 19);
  }

  // Drawn in canvas pixels, like the scenery
  function drawBowl(t) {
    const bx = (homeX + 24) * FINE, by = GROUND - bowlLayer.height;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    ctx.fillRect(bx + 6, GROUND, 16, 2);
    ctx.drawImage(bowlLayer, bx, by);
    // A wisp of steam from the warm milk, and a little heart bobbing above
    for (let k = 0; k < 3; k++) {
      const rise = (t * 7 + k * 4.5) % 14;
      const sx = bx + 8 + k * 5 + Math.round(Math.sin(t * 2 + k + rise * 0.35) * 1.5);
      ctx.fillStyle = `rgba(255, 255, 255, ${0.55 * (1 - rise / 14)})`;
      ctx.fillRect(sx, Math.round(by - 1 - rise), 1, 2);
    }
    ctx.fillStyle = lit(COLORS.a, 0.8);
    const hy = by - 11 + Math.round(Math.sin(t * 1.6) * 2), hx = bx + 11;
    for (const [x, y, w] of [[0, 0, 2], [3, 0, 2], [-1, 1, 7], [0, 2, 5], [1, 3, 3], [2, 4, 1]]) ctx.fillRect(hx + x, hy + y, w, 1);
  }

  function drawFlyAndFloaters() {
    if (fly) {
      const open = Math.sin(fly.t * 22) > 0;
      ctx.globalAlpha = 0.9; // the wings are a little see-through
      sprite(open ? WINGS_OPEN : WINGS_SHUT, Math.round(fly.x) - 3, Math.round(fly.y) - 2, false, null, 0.7);
      ctx.globalAlpha = 1;
    }
    for (const z of zeds) {
      ctx.globalAlpha = Math.min(1, (2.6 - z.t) / 1.2) * 0.9;
      sprite(ZED, Math.round(z.x + z.t * 2 + Math.sin(z.t * 3)), Math.round(z.y - z.t * 5), false, null, 0.7);
      ctx.globalAlpha = 1;
    }
    for (const h of hearts) {
      ctx.globalAlpha = Math.min(1, (2.2 - h.t) / 0.8);
      sprite(HEART, Math.round(h.x + Math.sin(h.t * 4) * 1.5), Math.round(h.y - h.t * 7), false, null, 0.8);
      ctx.globalAlpha = 1;
    }
    // The dots and dashes a visitor taps, floating up above the cat
    for (const m of marks) {
      ctx.fillStyle = `rgba(255, 246, 214, ${1 - m.t / 1.6})`;
      ctx.fillRect(Math.round(m.x), Math.round(baseY - 19 - m.t * 6), m.sym === '.' ? 1 : 3, 1);
    }
  }

  // ----- One frame -----
  function render(t, dt, snap = false) {
    updateLight(dt, snap);
    const w = wind(t);
    // Scenery is painted in canvas pixels; the bowl, butterfly and fireflies in scene pixels
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(skyLayer, 0, 0);
    drawSkyLights(t);
    drawClouds(dt, w);
    ctx.drawImage(landLayer, 0, 0);
    updateCat(dt);
    updateFly(dt);
    // The cat and her bowl sit between the field behind and in front of her
    drawField(t, w, 0, frontIndex);
    drawSquished();
    drawBowl(t);
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    drawCat(t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawField(t, w, frontIndex, field.length);
    ctx.setTransform(FINE, 0, 0, FINE, 0, 0);
    drawPollen(t, dt, w);
    drawFlyAndFloaters();
    party = Math.max(0, party - dt);
    drawFireflies(t);
    drawMessenger(t);
  }

  // ----- Size, start and stop -----
  let clock = 0;
  function resize() {
    const box = hero.getBoundingClientRect();
    PX = clamp(Math.round(box.height / 220), 2, 6);
    W = Math.ceil(box.width / PX);
    H = Math.ceil(box.height / PX);
    CW = W * FINE;
    CH = H * FINE;
    canvas.width = skyLayer.width = landLayer.width = CW;
    canvas.height = landLayer.height = CH;
    canvas.style.width = W * PX + 'px';
    canvas.style.height = H * PX + 'px';
    horizon = Math.round(H * 0.6);
    HZ = horizon * FINE;
    skyLayer.height = HZ;
    baseY = Math.round(horizon + (H - horizon) * 0.68);
    GROUND = (baseY + 1) * FINE;
    homeX = Math.round(W / 2 - 16);
    cat.x = cat.state === 'rest' || cat.state === 'sleep' || cat.state === 'alert' ? homeX : clamp(cat.x, 1, W - 23);
    zeds = [];
    hearts = [];
    marks = [];
    build();
    paintedAt = null;
    render(clock, 0);
  }

  let frame = 0, last = 0, onScreen = true;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.1, (now - last) / 1000);
    if (dt < 1 / 32) return; // about 30 frames a second is plenty for pixel art
    last = now;
    clock += dt;
    render(clock, dt);
  }
  function start() {
    if (frame || reduceMotion || !onScreen || document.hidden) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  // ----- Live clock and the Live / Day / Dusk / Night menu -----
  const control = hero.querySelector('.sky-control');
  if (control) {
    const button = control.querySelector('.sky-button');
    const menu = control.querySelector('.sky-menu');
    const timeText = control.querySelector('.sky-time');
    const modeText = control.querySelector('.sky-mode');
    const choices = [...menu.querySelectorAll('[data-mode]')];
    const tuzlaTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Sarajevo', hour: '2-digit', minute: '2-digit' });

    const showMode = () => {
      modeText.textContent = mode[0].toUpperCase() + mode.slice(1);
      control.classList.toggle('is-live', mode === 'live');
      for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.mode === mode));
    };
    const showTime = () => {
      timeText.textContent = tuzlaTime.format(new Date());
    };
    const openMenu = (open) => {
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
    };

    try {
      const saved = localStorage.getItem('sky-mode');
      if (saved === 'live' || saved in MODE_ALTITUDE) mode = saved;
    } catch {
      // No saved choice (private window or blocked storage): stay on Live
    }
    showMode();
    showTime();
    setInterval(showTime, 1000);

    button.addEventListener('click', () => openMenu(menu.hidden));
    menu.addEventListener('click', (event) => {
      const choice = event.target.closest('[data-mode]');
      if (!choice) return;
      mode = choice.dataset.mode;
      try {
        localStorage.setItem('sky-mode', mode);
      } catch {
        // The choice just won't be remembered next time
      }
      showMode();
      openMenu(false);
      button.focus();
      if (reduceMotion) render(clock, 0, true);
    });
    document.addEventListener('click', (event) => {
      if (!control.contains(event.target)) openMenu(false);
    });
    control.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        openMenu(false);
        button.focus();
      }
    });
  }

  // ----- Morse code secret -----
  // At night the firefly beside the cat blinks MEOW in Morse code. Answer
  // her in Morse (tap the cat: a quick tap is a dot, a longer press is a
  // dash, or type . and -) and every firefly gathers into a heart.
  const MORSE = { M: '--', E: '.', O: '---', W: '.--' };
  const SECRET_WORD = 'MEOW';
  const ANSWER = [...SECRET_WORD].map((letter) => MORSE[letter]).join('');
  const UNIT = 0.3; // seconds in one Morse "dot"
  // The blink pattern as [light on?, length in units]: 1 for a dot, 3 for a
  // dash, 1 between signals, 3 between letters, a long rest before repeating
  const BLINKS = [];
  [...SECRET_WORD].forEach((letter, li) => {
    [...MORSE[letter]].forEach((signal, si, all) => {
      BLINKS.push([true, signal === '.' ? 1 : 3]);
      BLINKS.push([false, si < all.length - 1 ? 1 : li < SECRET_WORD.length - 1 ? 3 : 10]);
    });
  });
  const BLINK_UNITS = BLINKS.reduce((sum, [, length]) => sum + length, 0);

  function morseOn(t) {
    let u = (t / UNIT) % BLINK_UNITS;
    for (const [on, length] of BLINKS) {
      if (u < length) return on;
      u -= length;
    }
    return false;
  }

  const toast = hero.querySelector('.secret-toast');
  let taps = '', lastTap = 0, pressedAt = 0;

  function overCat(event) {
    const box = canvas.getBoundingClientRect();
    const x = (event.clientX - box.left) / PX;
    const y = (event.clientY - box.top) / PX;
    return x > cat.x - 3 && x < cat.x + 27 && y > baseY - 16 && y < baseY + 3;
  }

  function answer(signal) {
    const now = performance.now();
    if (now - lastTap > 2500) taps = '';
    lastTap = now;
    taps = (taps + signal).slice(-ANSWER.length);
    marks.push({ sym: signal, x: cat.x + 2 + (taps.length - 1) * 2.5, t: 0 });
    if (taps === ANSWER) celebrate();
    if (reduceMotion) render(clock, 0);
  }

  function celebrate() {
    taps = '';
    party = PARTY;
    cat.happy = PARTY;
    if (!toast) return;
    toast.textContent = 'You speak firefly. She says meow back ♥';
    toast.classList.add('is-shown');
    setTimeout(() => toast.classList.remove('is-shown'), 6000);
  }

  hero.addEventListener('pointerdown', (event) => {
    if (event.target.closest('a, button') || !overCat(event)) return;
    pressedAt = performance.now();
  });
  hero.addEventListener('pointerup', () => {
    if (!pressedAt) return;
    answer(performance.now() - pressedAt < 220 ? '.' : '-');
    pressedAt = 0;
  });
  hero.addEventListener('pointercancel', () => {
    pressedAt = 0;
  });
  hero.addEventListener('pointermove', (event) => {
    hero.style.cursor = !event.target.closest('a, button') && overCat(event) ? 'pointer' : '';
  });
  document.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return;
    if (event.key === '.' || event.key === '-') answer(event.key);
  });

  // The only clue, for anyone curious enough to open the browser console
  console.log('%c✦ Psst. The fireflies are talking.', 'font: italic 16px Georgia, serif; color: #e5a50a;');
  console.log(
    '%cWatch the one beside the cat at night. She answers to taps.\n.-.. .. ... - . -.',
    'font: 12px monospace; color: #8a7a4a;'
  );

  updateLight(0, true);
  if (light.night > 0.55) cat.state = 'sleep';
  new ResizeObserver(resize).observe(hero);
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    onScreen ? start() : stop();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  // With reduced motion the scene stays still, and only the light updates
  if (reduceMotion) setInterval(() => render(clock, 0), 60000);
  start();
})();
