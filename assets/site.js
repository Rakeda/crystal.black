/* crystal.black — animated wireframes + small page behaviours. No dependencies. */
(() => {
  'use strict';

  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GREEN = [111, 245, 154];
  const WHITE = [214, 226, 220];
  const WARN = [255, 107, 61];
  const RED = [255, 52, 64];

  /* ── deterministic randomness so every post gets its own stable crystal ── */
  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let s = seed >>> 0 || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }

  /* ── geometry ── */
  function buildCrystal(r, hero) {
    const n = hero ? 8 : 5 + Math.floor(r() * 4);
    const rings = hero
      ? [{ y: 0.78, rad: 0.5 }, { y: 0.34, rad: 1.0 }, { y: -0.3, rad: 0.72 }]
      : [{ y: 0.5 + r() * 0.3, rad: 0.4 + r() * 0.25 }, { y: -0.15 + r() * 0.35, rad: 0.85 + r() * 0.2 }];
    if (!hero && r() > 0.45) rings.push({ y: -0.6 - r() * 0.2, rad: 0.4 + r() * 0.25 });
    const top = hero ? 1.12 : rings[0].y + 0.35 + r() * 0.5;
    const bot = hero ? -1.55 : rings[rings.length - 1].y - 0.7 - r() * 0.6;

    const V = [[0, top, 0]];
    const E = [];
    rings.forEach((ring, ri) => {
      const off = (ri % 2) * (Math.PI / n);
      for (let k = 0; k < n; k++) {
        const a = off + (k / n) * Math.PI * 2;
        V.push([Math.cos(a) * ring.rad, ring.y, Math.sin(a) * ring.rad]);
      }
    });
    V.push([0, bot, 0]);
    const idx = (ri, k) => 1 + ri * n + ((k + n) % n);
    const last = V.length - 1;
    for (let k = 0; k < n; k++) E.push([0, idx(0, k)]);
    rings.forEach((_, ri) => {
      for (let k = 0; k < n; k++) {
        E.push([idx(ri, k), idx(ri, k + 1)]);
        if (ri < rings.length - 1) {
          E.push([idx(ri, k), idx(ri + 1, k)]);
          E.push([idx(ri, k), idx(ri + 1, ri % 2 ? k + 1 : k - 1)]);
        }
      }
    });
    for (let k = 0; k < n; k++) E.push([idx(rings.length - 1, k), last]);

    // centre the model vertically
    const mid = (top + bot) / 2;
    V.forEach(v => { v[1] -= mid; });
    const ext = Math.max((top - bot) / 2, 1.05);
    return { V, E, ext };
  }

  /* wall: half-width, half-height, half-depth, brick grid, and how far out arrows travel */
  const WALL = { w: 1.2, h: 0.7, d: 0.13, rows: 5, bw: 0.6, bh: 0.28, reach: 2.05 };
  const GREEN_ROUTES = [
    { x: 0.5, y: 0.3, sx: 1.6, sy: 0.3, d: 1 },    // round the right end
    { x: -0.4, y: -0.2, sx: -1.6, sy: -0.2, d: -1 }, // round the left end
    { x: 0.1, y: 0.1, sx: 0.1, sy: 1.1, d: 1 },    // over the top
    { x: -0.7, y: 0.4, sx: -1.55, sy: 0.4, d: 1 },
    { x: 0.6, y: -0.35, sx: 1.55, sy: -0.35, d: -1 },
    { x: -0.3, y: 0.2, sx: -0.3, sy: 1.05, d: -1 },
  ];
  function buildWall() {
    // segments: [from, to, isOutline]
    const S = [], { w, h, d, rows, bw, bh } = WALL;
    for (const z of [-d, d]) {
      for (let r = 0; r <= rows; r++) S.push([[-w, -h + r * bh, z], [w, -h + r * bh, z], r === 0 || r === rows]);
      for (let r = 0; r < rows; r++) {
        for (let x = -w + (r % 2 ? bw / 2 : 0); x <= w + 0.001; x += bw) {
          const end = Math.abs(Math.abs(x) - w) < 0.001;
          if (end && r % 2) continue;
          S.push([[x, -h + r * bh, z], [x, -h + (r + 1) * bh, z], false]);
        }
      }
      S.push([[-w, -h, z], [-w, h, z], true], [[w, -h, z], [w, h, z], true]);
    }
    for (const x of [-w, w]) for (let r = 0; r <= rows; r++) S.push([[x, -h + r * bh, -d], [x, -h + r * bh, d], r === 0 || r === rows]);
    return S;
  }

  /* pawn: a profile (radius, height) turned around the vertical axis */
  const PAWN = [
    [0.62, -1.0], [0.62, -0.88], [0.5, -0.8], [0.52, -0.7], [0.3, -0.55], [0.2, -0.1], [0.17, 0.2],
    [0.34, 0.27], [0.34, 0.33], [0.16, 0.38], [0.18, 0.42], [0.27, 0.53], [0.3, 0.66], [0.26, 0.81], [0.15, 0.92],
  ];
  const PAWN_HEAD = 0.66; // height of the centre of the head, where reactions land and leave
  const REACTIONS = ['like', 'heart', 'dislike', 'frown'];
  function buildPawn() {
    const n = 12, V = [], E = [];
    PAWN.forEach(([rad, y], ri) => {
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        V.push([Math.cos(a) * rad, y, Math.sin(a) * rad]);
        E.push([ri * n + k, ri * n + ((k + 1) % n)]);
        if (ri) E.push([(ri - 1) * n + k, ri * n + k]);
      }
    });
    V.push([0, 0.96, 0]);
    for (let k = 0; k < n; k++) E.push([(PAWN.length - 1) * n + k, V.length - 1]);
    return { V, E, ext: 1.05 };
  }

  function buildCore(scale) {
    const s = scale;
    const V = [[0, s * 1.5, 0], [s, 0, 0], [0, 0, s], [-s, 0, 0], [0, 0, -s], [0, -s * 1.5, 0]];
    const E = [[0, 1], [0, 2], [0, 3], [0, 4], [5, 1], [5, 2], [5, 3], [5, 4], [1, 2], [2, 3], [3, 4], [4, 1]];
    return { V, E };
  }

  /* ── one animated wireframe per <canvas data-wire> ── */
  class Wire {
    constructor(canvas) {
      this.c = canvas;
      this.ctx = canvas.getContext('2d');
      this.kind = canvas.dataset.wire || 'card';
      this.hero = this.kind === 'hero';
      const r = rng(hash(canvas.dataset.seed || 'crystal.black'));
      this.model = buildCrystal(r, this.hero);
      this.core = buildCore(this.hero ? 0.26 : 0.2);
      this.phase = r() * Math.PI * 2;
      this.speed = (this.hero ? 0.22 : 0.3 + r() * 0.15) * (r() > 0.5 || this.hero ? 1 : -1);
      this.tilt = this.hero ? 0.32 : 0.22 + r() * 0.2;
      this.boost = 0; this.boostTarget = 0;
      this.px = 0; this.py = 0; this.tx = 0; this.ty = 0;
      this.visible = false;
      this.t0 = null;
      this.labels = this.hero ? [
        { v: 3, text: 'FACET 03 // 0.50' },
        { v: 13, text: 'GIRDLE // 1.00' },
        { v: this.model.V.length - 1, text: 'APEX // -1.55' },
      ] : [];
      this.wall = this.kind === 'wall';
      if (this.wall) this.bricks = buildWall();
      this.portrait = this.kind === 'portrait' && !!window.PORTRAIT; // needs assets/portrait.js loaded first
      this.pawn = this.kind === 'pawn';
      if (this.pawn) { this.model = buildPawn(); this.tilt = 0.3; this.speed = 0.3; }
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const b = this.c.getBoundingClientRect();
      this.w = Math.max(1, Math.round(b.width * dpr));
      this.h = Math.max(1, Math.round(b.height * dpr));
      this.dpr = dpr;
      if (this.c.width !== this.w || this.c.height !== this.h) { this.c.width = this.w; this.c.height = this.h; }
    }

    project(v, cy, sy, cx, sx, scale, ox, oy) {
      // rotate Y, then X, then perspective
      const x = v[0] * cy + v[2] * sy;
      const z0 = -v[0] * sy + v[2] * cy;
      const y = v[1] * cx - z0 * sx;
      const z = v[1] * sx + z0 * cx;
      const p = 4.2 / (4.2 + z);
      return [ox + x * scale * p, oy - y * scale * p, z];
    }

    draw(now) {
      if (this.t0 === null) this.t0 = now;
      const t = REDUCE ? 4 : (now - this.t0) / 1000;
      const { ctx, w, h, dpr } = this;
      ctx.clearRect(0, 0, w, h);
      this.dt = Math.min(0.05, this.last ? (now - this.last) / 1000 : 0);
      this.last = now;
      if (this.wall) { this.drawWall(t); return; }
      if (this.portrait) { this.drawPortrait(t); return; }

      this.boost += (this.boostTarget - this.boost) * 0.08;
      this.px += (this.tx - this.px) * 0.06;
      this.py += (this.ty - this.py) * 0.06;
      this.spin = (this.spin || 0) + (REDUCE ? 0 : this.speed * (1 + this.boost * 2.2) * this.dt);

      const ay = this.phase + this.spin + this.px * 0.5;
      const ax = this.tilt + Math.sin(t * 0.4) * 0.05 + this.py * 0.3;
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const scale = this.hero
        ? Math.min(w / 4.3, h / (this.model.ext * 3.1))
        : this.pawn
          ? Math.min(w / 3.7, h / (this.model.ext * 2.6)) // leave room either side for the reactions
          : Math.min(w / 2.5, h / (this.model.ext * 2.35));
      const ox = w / 2, oy = h / 2 + (this.hero ? -h * 0.03 : 0);

      if (this.hero) this.drawFloor(t, cy, sy, cx, sx, scale, ox, oy);
      if (this.hero) this.drawOrbits(t, cx, sx, scale, ox, oy);

      // core glow
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, scale * 0.9);
      const ga = 0.16 + this.boost * 0.12 + Math.sin(t * 1.8) * 0.03;
      g.addColorStop(0, `rgba(${GREEN},${ga})`);
      g.addColorStop(1, `rgba(${GREEN},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // outer shell
      const P = this.model.V.map(v => this.project(v, cy, sy, cx, sx, scale, ox, oy));
      const ext = this.model.ext;
      const scanY = REDUCE ? 99 : ext * 1.4 - ((t * 0.55) % 1) * ext * 2.8 * 1.6;
      ctx.lineCap = 'round';
      ctx.lineWidth = dpr;
      const E = this.model.E;
      for (let i = 0; i < E.length; i++) {
        const a = P[E[i][0]], b = P[E[i][1]];
        const reveal = REDUCE ? 1 : Math.min(1, Math.max(0, (t - 0.15 - i * (1.6 / E.length)) / 0.5));
        if (reveal <= 0) continue;
        const z = (a[2] + b[2]) / 2;
        const depth = Math.min(1, Math.max(0, (1.1 - z) / 2.2)); // 1 = near
        const my = (this.model.V[E[i][0]][1] + this.model.V[E[i][1]][1]) / 2;
        const scan = Math.exp(-((my - scanY) ** 2) / 0.03);
        const mix = Math.min(1, scan + this.boost * 0.35);
        const col = WHITE.map((c, k) => Math.round(c + (GREEN[k] - c) * mix));
        const alpha = (0.1 + depth * 0.62) * (0.75 + mix * 0.6);
        ctx.strokeStyle = `rgba(${col},${Math.min(1, alpha)})`;
        ctx.beginPath();
        ctx.moveTo(a[0], a[1]);
        ctx.lineTo(a[0] + (b[0] - a[0]) * reveal, a[1] + (b[1] - a[1]) * reveal);
        ctx.stroke();
      }

      // vertices
      const vr = REDUCE ? 1 : Math.min(1, Math.max(0, (t - 1.2) / 0.8));
      for (let i = 0; i < P.length; i++) {
        const depth = Math.min(1, Math.max(0, (1.1 - P[i][2]) / 2.2));
        ctx.fillStyle = `rgba(${GREEN},${(0.15 + depth * 0.85) * vr * (this.pawn ? 0.55 : 1)})`;
        const s = (1 + depth * (this.pawn ? 0.6 : 1.3)) * dpr;
        ctx.fillRect(P[i][0] - s / 2, P[i][1] - s / 2, s, s);
      }

      if (this.pawn) { this.drawReactions(t, v => this.project(v, cy, sy, cx, sx, scale, ox, oy), scale, vr); return; }

      // inner core: counter-rotating, glowing
      const ay2 = -ay * 1.7, c2 = Math.cos(ay2), s2 = Math.sin(ay2);
      const C = this.core.V.map(v => this.project(v, c2, s2, cx, sx, scale, ox, oy));
      ctx.save();
      ctx.shadowColor = `rgba(${GREEN},0.9)`;
      ctx.shadowBlur = (10 + this.boost * 10) * dpr;
      ctx.lineWidth = 1.25 * dpr;
      ctx.strokeStyle = `rgba(${GREEN},${0.85 * vr})`;
      ctx.fillStyle = `rgba(${GREEN},${0.07 * vr})`;
      ctx.beginPath();
      for (const [i, j] of this.core.E) { ctx.moveTo(C[i][0], C[i][1]); ctx.lineTo(C[j][0], C[j][1]); }
      ctx.stroke();
      ctx.beginPath();
      [1, 2, 3, 4].forEach((i, k) => (k ? ctx.lineTo(C[i][0], C[i][1]) : ctx.moveTo(C[i][0], C[i][1])));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (this.hero && w / dpr > 420) this.drawLabels(P, t);
    }

    /* ── the portrait: a relief mesh of the author (assets/portrait.js), swinging side to side ── */
    drawPortrait(t) {
      const { ctx, w, h, dpr } = this, M = window.PORTRAIT, n = M.n;
      this.boost += (this.boostTarget - this.boost) * 0.08;
      this.px += (this.tx - this.px) * 0.06;
      this.py += (this.ty - this.py) * 0.06;
      this.spin = (this.spin || 0) + (REDUCE ? 0 : 0.32 * this.dt);
      const ay = Math.sin(this.spin + 0.45) * 0.4 + this.px * 0.3;
      const ax = Math.sin(t * 0.4) * 0.02 + this.py * 0.12;
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const scale = Math.min(w / 1.75, h / 2.12);
      const ox = w / 2, oy = h - scale * 1.0; // stands on the bottom edge

      const g = ctx.createRadialGradient(ox, oy - scale * 0.35, 0, ox, oy - scale * 0.35, scale * 1.15);
      g.addColorStop(0, `rgba(${GREEN},${0.13 + this.boost * 0.06})`);
      g.addColorStop(1, `rgba(${GREEN},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // project every vertex once
      const X = this.X || (this.X = new Float32Array(n)), Y = this.Y || (this.Y = new Float32Array(n)), Z = this.Z || (this.Z = new Float32Array(n));
      for (let i = 0; i < n; i++) {
        const p = this.project([M.v[0][i] / 1000, M.v[1][i] / 1000, -M.v[2][i] / 1000], cy, sy, cx, sx, scale, ox, oy);
        X[i] = p[0]; Y[i] = p[1]; Z[i] = p[2];
      }
      // a scan line travels down the figure; edges appear top to bottom on load
      const scanY = REDUCE ? 9 : 1.3 - ((t * 0.3) % 1) * 3.4;
      const shown = i => (REDUCE ? 1 : Math.min(1, Math.max(0, (t - 0.2 - (1 - M.v[1][i] / 1000) * 0.8) / 0.5)));
      const B = 8, e = M.e, bucket = this.bk || (this.bk = new Uint8Array(e.length / 2));
      for (let k = 0; k < e.length; k += 2) {
        const a = e[k], b = e[k + 1];
        const my = (M.v[1][a] + M.v[1][b]) / 2000;
        const scan = Math.exp(-((my - scanY) ** 2) / 0.012);
        const depth = Math.min(1, Math.max(0, 0.55 - (Z[a] + Z[b]) * 0.9));
        const al = (Math.min(M.f[a], M.f[b]) / 99) * shown(a) * (0.1 + ((M.l[a] + M.l[b]) / 198) * 0.34 + depth * 0.16 + this.boost * 0.06);
        // buckets 1..B are white at rising alpha, B+1..2B the same in green where the scan passes
        bucket[k / 2] = al < 0.02 ? 0 : Math.min(B, Math.ceil(al * B * 1.6)) + (scan > 0.35 ? B : 0);
      }
      ctx.lineCap = 'round';
      ctx.lineWidth = dpr;
      for (let q = 1; q <= B * 2; q++) {
        const green = q > B, al = ((green ? q - B : q) / (B * 1.6)) * (green ? 1.7 : 1);
        ctx.strokeStyle = `rgba(${green ? GREEN : WHITE},${Math.min(1, al)})`;
        ctx.beginPath();
        for (let k = 0; k < e.length; k += 2) {
          if (bucket[k / 2] !== q) continue;
          ctx.moveTo(X[e[k]], Y[e[k]]); ctx.lineTo(X[e[k + 1]], Y[e[k + 1]]);
        }
        ctx.stroke();
      }
      // vertices
      for (let i = 0; i < n; i++) {
        const al = (M.f[i] / 99) * shown(i) * 0.5;
        if (al < 0.03) continue;
        ctx.fillStyle = `rgba(${GREEN},${al})`;
        ctx.fillRect(X[i] - dpr * 0.75, Y[i] - dpr * 0.75, dpr * 1.5, dpr * 1.5);
      }
      // outline, eyes, brows and mouth in green
      ctx.save();
      ctx.shadowColor = `rgba(${GREEN},0.9)`;
      ctx.shadowBlur = (7 + this.boost * 6) * dpr;
      ctx.lineWidth = 1.4 * dpr;
      const o = M.o;
      for (let pass = 0; pass < 3; pass++) {
        // three alpha steps so the outline fades with the figure
        ctx.strokeStyle = `rgba(${GREEN},${[0.25, 0.55, 0.9][pass]})`;
        ctx.beginPath();
        for (let k = 0; k < o.length; k += 2) {
          const a = o[k], b = o[k + 1], al = (Math.min(M.f[a], M.f[b]) / 99) * shown(a);
          if (al < 0.05 || Math.min(2, Math.floor(al * 3)) !== pass) continue;
          ctx.moveTo(X[a], Y[a]); ctx.lineTo(X[b], Y[b]);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    /* ── the pawn: likes, hearts, dislikes and frowns arrive at its head and leave from it ── */
    drawReactions(t, P, scale, fade) {
      const { ctx, dpr } = this;
      const T = 4.4, SLOTS = 8;
      const ease = q => q * q * (3 - 2 * q);
      const glyph = (kind, x, y, s, col, alpha) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(s, kind === 'dislike' ? -s : s);
        ctx.lineWidth = (1.5 * dpr) / s;
        ctx.strokeStyle = `rgba(${col},${alpha})`;
        ctx.fillStyle = `rgba(${col},${alpha * 0.12})`;
        ctx.beginPath();
        if (kind === 'heart') {
          ctx.moveTo(0, 0.85);
          ctx.bezierCurveTo(-1.45, -0.1, -0.65, -1.15, 0, -0.4);
          ctx.bezierCurveTo(0.65, -1.15, 1.45, -0.1, 0, 0.85);
        } else if (kind === 'frown') {
          ctx.arc(0, 0, 0.92, 0, Math.PI * 2);
          ctx.moveTo(0.4, 0.5);
          ctx.arc(0, 0.72, 0.46, -0.5, Math.PI + 0.5, true); // mouth, corners down
        } else {
          // thumb (flipped for a dislike): cuff, then the fist with the thumb raised
          ctx.rect(-0.95, -0.05, 0.42, 0.95);
          ctx.moveTo(-0.3, 0.9); ctx.lineTo(-0.3, -0.05); ctx.lineTo(0.1, -0.95); ctx.lineTo(0.4, -0.8);
          ctx.lineTo(0.3, -0.2); ctx.lineTo(0.85, -0.2); ctx.lineTo(0.95, 0.05); ctx.lineTo(0.7, 0.9);
          ctx.closePath();
        }
        ctx.fill();
        ctx.stroke();
        if (kind === 'frown') {
          ctx.fillStyle = `rgba(${col},${alpha})`;
          ctx.beginPath(); ctx.arc(-0.33, -0.22, 0.1, 0, 6.3); ctx.arc(0.33, -0.22, 0.1, 0, 6.3); ctx.fill();
        }
        ctx.restore();
      };

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const head = P([0, PAWN_HEAD, 0]);
      for (let k = 0; k < SLOTS; k++) {
        const tt = t + (k * T) / SLOTS + 0.7, cyc = Math.floor(tt / T), q = (tt % T) / T;
        const r = rng(hash('react' + k + ':' + cyc));
        const kind = REACTIONS[(k + cyc) % 4], incoming = k % 2 === 0; // even slots receive, odd slots give
        const col = kind === 'like' || kind === 'heart' ? GREEN : RED;
        const a = r() * Math.PI * 2, R = 1.3 + r() * 0.25;
        const far = [Math.cos(a) * R, -0.55 + r() * 1.5, Math.sin(a) * R];
        const near = [Math.cos(a) * 0.3, PAWN_HEAD + (far[1] - PAWN_HEAD) * 0.15, Math.sin(a) * 0.3];
        const at = u => {
          const e = ease(Math.min(1, Math.max(0, incoming ? 1 - u : u))); // 0 = at the head, 1 = far out
          return P(near.map((n, i) => n + (far[i] - n) * e));
        };
        const p = at(q), e = ease(incoming ? 1 - q : q);
        const depth = Math.min(1, Math.max(0, (1.9 - p[2]) / 3.8));
        const alpha = Math.min(1, q / 0.12, (1 - q) / 0.12) * (0.4 + depth * 0.6) * fade;
        const size = scale * (0.07 + 0.08 * e) * Math.sqrt(4.2 / (4.2 + p[2]));
        ctx.shadowColor = `rgba(${col},0.85)`;
        ctx.shadowBlur = 8 * dpr;

        // trail back along the path it has travelled
        const tail = at(q - 0.17);
        if (Math.hypot(p[0] - tail[0], p[1] - tail[1]) > size * 1.4) {
          const ang = Math.atan2(tail[1] - p[1], tail[0] - p[0]);
          const s0 = [p[0] + Math.cos(ang) * size * 1.3, p[1] + Math.sin(ang) * size * 1.3];
          const g = ctx.createLinearGradient(s0[0], s0[1], tail[0], tail[1]);
          g.addColorStop(0, `rgba(${col},${alpha * 0.7})`);
          g.addColorStop(1, `rgba(${col},0)`);
          ctx.strokeStyle = g;
          ctx.lineWidth = 1.2 * dpr;
          ctx.beginPath(); ctx.moveTo(s0[0], s0[1]); ctx.lineTo(tail[0], tail[1]); ctx.stroke();
        }
        glyph(kind, p[0], p[1], size, col, alpha);

        // the head rings as a reaction lands on it or leaves it
        const u = incoming ? (q - 0.88) / 0.12 : q / 0.14;
        if (u > 0 && u < 1) {
          ctx.strokeStyle = `rgba(${col},${(1 - u) * 0.8 * fade})`;
          ctx.lineWidth = 1.4 * dpr;
          ctx.beginPath(); ctx.arc(head[0], head[1], scale * (0.32 + u * 0.3), 0, Math.PI * 2); ctx.stroke();
        }
      }
      ctx.restore();
    }

    /* ── the wall: green arrows route around it, red arrows hit it and die ── */
    drawWall(t) {
      const { ctx, w, h, dpr } = this;
      this.boost += (this.boostTarget - this.boost) * 0.08;
      this.px += (this.tx - this.px) * 0.06;
      this.py += (this.ty - this.py) * 0.06;
      this.spin = (this.spin || 0) + (REDUCE ? 0 : 0.26 * (1 + this.boost * 0.8) * this.dt);

      const ay = Math.sin(this.spin * 1.0 + 0.6) * 0.8 + this.px * 0.4;
      const ax = 0.2 + Math.sin(t * 0.4) * 0.03 + this.py * 0.2;
      const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
      const scale = Math.min(w / 4.6, h / 2.9);
      const ox = w / 2, oy = h / 2;
      const P = v => this.project(v, cy, sy, cx, sx, scale, ox, oy);
      const near = z => Math.min(1, Math.max(0, (2 - z) / 4)); // 1 = close to the viewer
      const line = (a, b) => { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); };

      // soft glow behind the wall
      const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, scale * 1.5);
      g.addColorStop(0, `rgba(${GREEN},${0.1 + this.boost * 0.06})`);
      g.addColorStop(1, `rgba(${GREEN},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // brickwork
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = dpr;
      for (const z of [WALL.d, -WALL.d]) {
        const c = [[-WALL.w, -WALL.h], [WALL.w, -WALL.h], [WALL.w, WALL.h], [-WALL.w, WALL.h]].map(([x, y]) => P([x, y, z]));
        ctx.beginPath();
        c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
        ctx.closePath();
        ctx.fillStyle = `rgba(${WHITE},${0.035 * (REDUCE ? 1 : Math.min(1, t / 1.5))})`;
        ctx.fill();
      }
      const B = this.bricks;
      for (let i = 0; i < B.length; i++) {
        const reveal = REDUCE ? 1 : Math.min(1, Math.max(0, (t - 0.15 - i * (1.5 / B.length)) / 0.45));
        if (reveal <= 0) continue;
        const a = P(B[i][0]), b = P(B[i][1]);
        const d = near((a[2] + b[2]) / 2);
        ctx.lineWidth = (B[i][2] ? 1.7 : 1) * dpr;
        ctx.strokeStyle = `rgba(${WHITE},${B[i][2] ? 0.35 + d * 0.6 : 0.05 + d * 0.14})`;
        line(a, [a[0] + (b[0] - a[0]) * reveal, a[1] + (b[1] - a[1]) * reveal]);
      }

      const fade = REDUCE ? 1 : Math.min(1, Math.max(0, (t - 1.4) / 0.8));
      const head = (p, q, col, alpha, size = 7) => {
        // arrowhead at p, pointing away from q
        const ang = Math.atan2(p[1] - q[1], p[0] - q[0]), L = size * dpr;
        ctx.strokeStyle = `rgba(${col},${alpha})`;
        ctx.beginPath();
        ctx.moveTo(p[0] - Math.cos(ang - 0.45) * L, p[1] - Math.sin(ang - 0.45) * L);
        ctx.lineTo(p[0], p[1]);
        ctx.lineTo(p[0] - Math.cos(ang + 0.45) * L, p[1] - Math.sin(ang + 0.45) * L);
        ctx.stroke();
      };

      // green: find another way round (left, right, or over the top)
      ctx.save();
      ctx.shadowColor = `rgba(${GREEN},0.8)`;
      ctx.shadowBlur = 8 * dpr;
      ctx.lineWidth = 1.4 * dpr;
      for (let k = 0; k < GREEN_ROUTES.length; k++) {
        const r = GREEN_ROUTES[k];
        const u = ((t * (0.2 + this.boost * 0.08) + k / GREEN_ROUTES.length) % 1) * 1.25 - 0.1;
        const at = q => {
          const bump = Math.exp(-(((q - 0.5) / 0.2) ** 2));
          return [r.x + (r.sx - r.x) * bump, r.y + (r.sy - r.y) * bump, r.d * (-WALL.reach + 2 * WALL.reach * q)];
        };
        const edge = Math.min(1, Math.min(u + 0.1, 1.15 - u) / 0.15);
        if (edge <= 0) continue;
        const N = 12, len = 0.2;
        let prev = P(at(u - len));
        for (let i = 1; i <= N; i++) {
          const p = P(at(u - len + (len * i) / N));
          ctx.strokeStyle = `rgba(${GREEN},${(i / N) * (0.35 + near(p[2]) * 0.65) * edge * fade})`;
          line(prev, p);
          if (i === N) head(p, prev, GREEN, (0.4 + near(p[2]) * 0.6) * edge * fade);
          prev = p;
        }
      }
      ctx.restore();

      // red: fly straight in, hit a brick, break apart
      const T = 3.2, FLY = 1.3, DIE = 1.2, SHOTS = 5;
      ctx.save();
      ctx.shadowColor = `rgba(${RED},0.9)`;
      ctx.shadowBlur = 10 * dpr;
      ctx.lineWidth = 2.2 * dpr;
      for (let k = 0; k < SHOTS; k++) {
        const tt = t + k * (T / SHOTS) + 0.4;
        const local = tt % T, r = rng(hash('hit' + k + ':' + Math.floor(tt / T)));
        const side = 1;
        const hx = (r() * 2 - 1) * (WALL.w - 0.15), hy = (r() * 2 - 1) * (WALL.h - 0.12);
        const face = -side * WALL.d;
        if (local < FLY) {
          const q = (local / FLY) ** 1.6;
          const z = -side * (WALL.reach - (WALL.reach - WALL.d) * q);
          const tail = -side * Math.min(WALL.reach, Math.abs(z) + 0.85);
          const a = P([hx, hy, tail]), b = P([hx, hy, z]);
          const al = Math.min(1, local / 0.2) * fade;
          const grad = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
          grad.addColorStop(0, `rgba(${RED},0)`);
          grad.addColorStop(1, `rgba(${RED},${al})`);
          ctx.strokeStyle = grad;
          line(a, b);
          head(b, a, RED, al, 10);
        } else if (local < FLY + DIE) {
          const q = (local - FLY) / DIE, out = 1 - q;
          const al = out * fade;
          // the brick that took the hit flashes
          const row = Math.min(WALL.rows - 1, Math.floor((hy + WALL.h) / WALL.bh));
          const off = row % 2 ? WALL.bw / 2 : 0;
          const x0 = Math.max(-WALL.w, Math.floor((hx + WALL.w - off) / WALL.bw) * WALL.bw + off - WALL.w);
          const x1 = Math.min(WALL.w, x0 + WALL.bw), y0 = -WALL.h + row * WALL.bh, y1 = y0 + WALL.bh;
          const c = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => P([x, y, face]));
          ctx.beginPath();
          c.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
          ctx.closePath();
          ctx.fillStyle = `rgba(${RED},${0.45 * out * out * fade})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${RED},${al})`;
          ctx.stroke();
          // crumpling shaft: what is left of the arrow buckles and shortens
          const rem = Math.max(0, 1 - q * 3.2) * 0.5;
          if (rem > 0) {
            const mid = P([hx + 0.07, hy - 0.05 * q, face - side * rem * 0.5]);
            const end = P([hx - 0.03, hy - 0.12 * q, face - side * rem]);
            const hit = P([hx, hy, face]);
            ctx.strokeStyle = `rgba(${RED},${al})`;
            ctx.beginPath(); ctx.moveTo(hit[0], hit[1]); ctx.lineTo(mid[0], mid[1]); ctx.lineTo(end[0], end[1]); ctx.stroke();
          }
          // shards bounce back off the face and fall
          for (let j = 0; j < 7; j++) {
            const vx = (r() - 0.5) * 1.5, vy = r() * 0.9 + 0.1, vz = -side * (0.35 + r() * 0.9), rot = r() * 6.28, sp = (r() - 0.5) * 9;
            const s = q * DIE;
            const pos = [hx + vx * s, hy + vy * s - 1.7 * s * s, face + vz * s];
            const p = P(pos), L = (5 - 3 * q) * dpr, an = rot + sp * s;
            ctx.strokeStyle = `rgba(${RED},${al * (0.5 + near(p[2]) * 0.5)})`;
            line([p[0] - Math.cos(an) * L, p[1] - Math.sin(an) * L], [p[0] + Math.cos(an) * L, p[1] + Math.sin(an) * L]);
          }
          // impact cross
          const hit = P([hx, hy, face]), R = (4 + q * 16) * dpr;
          ctx.strokeStyle = `rgba(${RED},${al * out})`;
          line([hit[0] - R, hit[1]], [hit[0] + R, hit[1]]);
          line([hit[0], hit[1] - R], [hit[0], hit[1] + R]);
        }
      }
      ctx.restore();
    }

    drawFloor(t, cy, sy, cx, sx, scale, ox, oy) {
      const { ctx, dpr } = this;
      const y = -this.model.ext - 0.12, R = 3.2, step = 0.4;
      const slide = REDUCE ? 0 : (t * 0.12) % step;
      ctx.lineWidth = dpr;
      const seg = (x1, z1, x2, z2) => {
        const N = 10;
        for (let i = 0; i < N; i++) {
          const u1 = i / N, u2 = (i + 1) / N;
          const a = [x1 + (x2 - x1) * u1, y, z1 + (z2 - z1) * u1];
          const b = [x1 + (x2 - x1) * u2, y, z1 + (z2 - z1) * u2];
          const d = Math.hypot((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) / R;
          if (d >= 1) continue;
          const pa = this.project(a, cy, sy, cx, sx, scale, ox, oy);
          const pb = this.project(b, cy, sy, cx, sx, scale, ox, oy);
          ctx.strokeStyle = `rgba(${GREEN},${0.2 * (1 - d) ** 1.6})`;
          ctx.beginPath(); ctx.moveTo(pa[0], pa[1]); ctx.lineTo(pb[0], pb[1]); ctx.stroke();
        }
      };
      for (let k = -R; k <= R + 0.001; k += step) {
        seg(k + slide, -R, k + slide, R);
        seg(-R, k, R, k);
      }
    }

    drawOrbits(t, cx, sx, scale, ox, oy) {
      const { ctx, dpr } = this;
      const rings = [{ r: 1.55, tilt: 0.25, sp: 0.35, col: WHITE }, { r: 1.85, tilt: -0.5, sp: -0.22, col: WARN }];
      rings.forEach((o, n) => {
        const ct = Math.cos(o.tilt), st = Math.sin(o.tilt);
        const pt = a => {
          const x = Math.cos(a) * o.r, z = Math.sin(a) * o.r;
          return this.project([x * ct, x * st, z], 1, 0, cx, sx, scale, ox, oy);
        };
        ctx.lineWidth = dpr;
        ctx.setLineDash([2 * dpr, 7 * dpr]);
        ctx.strokeStyle = `rgba(${WHITE},0.22)`;
        ctx.beginPath();
        for (let i = 0; i <= 96; i++) { const p = pt((i / 96) * Math.PI * 2); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
        ctx.setLineDash([]);
        // travelling arc + marker
        const a0 = t * o.sp + n * 2;
        ctx.strokeStyle = `rgba(${o.col},0.8)`;
        ctx.beginPath();
        for (let i = 0; i <= 14; i++) { const p = pt(a0 - (i / 14) * 0.5 * Math.sign(o.sp)); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); }
        ctx.stroke();
        const m = pt(a0), s = 3 * dpr;
        ctx.fillStyle = `rgb(${o.col})`;
        ctx.fillRect(m[0] - s / 2, m[1] - s / 2, s, s);
      });
    }

    drawLabels(P, t) {
      const { ctx, dpr, w } = this;
      const a = REDUCE ? 1 : Math.min(1, Math.max(0, (t - 2) / 0.8));
      if (a <= 0) return;
      ctx.font = `${10 * dpr}px ui-monospace, Menlo, Consolas, monospace`;
      ctx.textBaseline = 'middle';
      this.labels.forEach((l, i) => {
        const p = P[l.v];
        const right = i % 2 === 0;
        const ex = right ? Math.min(w - 150 * dpr, p[0] + 70 * dpr) : Math.max(150 * dpr, p[0] - 70 * dpr);
        const ey = p[1] - (i === 2 ? -18 : 26) * dpr;
        ctx.strokeStyle = `rgba(${WHITE},${0.4 * a})`;
        ctx.lineWidth = dpr;
        ctx.beginPath();
        ctx.moveTo(p[0], p[1]); ctx.lineTo(ex, ey); ctx.lineTo(ex + (right ? 14 : -14) * dpr, ey);
        ctx.stroke();
        ctx.strokeStyle = `rgba(${GREEN},${a})`;
        ctx.strokeRect(p[0] - 4 * dpr, p[1] - 4 * dpr, 8 * dpr, 8 * dpr);
        ctx.fillStyle = `rgba(${WHITE},${0.75 * a})`;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.fillText(l.text, ex + (right ? 20 : -20) * dpr, ey);
      });
    }
  }

  /* ── home page: build the post cards from posts.json (the static card in the HTML is the fallback) ── */
  const escHtml = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const CUSTOM_WIRES = ['wall', 'pawn']; // posts.json "wire" values with their own drawing; anything else is a crystal
  const pad3 = n => String(n).padStart(3, '0');
  function renderPosts(list, posts) {
    const byDate = [...posts].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const newest = [...byDate].reverse();
    list.innerHTML = newest.map((p, i) => {
      const slug = escHtml(p.slug), n = pad3(byDate.indexOf(p) + 1);
      return `
    <a class="card panel${i ? '' : ' rise d2'}" href="posts/${slug}/" data-wire-host>
      <div class="card-body">
        <div class="card-meta">
          <span class="label green">Log ${n}</span>
          <span class="label">${escHtml(p.date)}</span>
          ${p.minutes ? `<span class="label">${escHtml(p.minutes)} min read</span>` : ''}
          ${p.kind ? `<span class="label">${escHtml(p.kind)}</span>` : ''}
        </div>
        <h2>${escHtml(p.title)}</h2>
        <p>${escHtml(p.excerpt || '')}</p>
        <div class="card-foot">
          <span class="label">Status: <span class="green">published</span></span>
          <span class="label go">Read entry →</span>
        </div>
      </div>
      <div class="card-wire" aria-hidden="true">
        <span class="label tag tl">Obj // ${escHtml(p.tag || p.slug)}</span>
        <canvas data-wire="${CUSTOM_WIRES.includes(p.wire) ? p.wire : 'card'}" data-seed="${slug}"></canvas>
        <span class="label tag br green">Tracking</span>
      </div>
    </a>`;
    }).join('') + `
    <div class="empty-slot">
      <span class="label">Log ${pad3(posts.length + 1)}</span>
      <span class="label">Awaiting transmission<span class="green"> _</span></span>
    </div>`;
    const count = document.querySelector('[data-count]'), lastEl = document.querySelector('[data-last]');
    if (count) count.textContent = pad3(posts.length);
    if (lastEl && newest[0]) lastEl.textContent = newest[0].date;
  }

  /* ── boot ── */
  function bootWires() {
  const wires = [...document.querySelectorAll('canvas[data-wire]')].map(c => new Wire(c));

  if (wires.length) {
    const byCanvas = new Map(wires.map(w => [w.c, w]));
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(es => es.forEach(e => { const w = byCanvas.get(e.target); w.resize(); if (REDUCE) w.draw(0); }));
      wires.forEach(w => ro.observe(w.c));
    } else {
      addEventListener('resize', () => wires.forEach(w => w.resize()));
    }
    const io = new IntersectionObserver(es => es.forEach(e => { byCanvas.get(e.target).visible = e.isIntersecting; }));
    wires.forEach(w => io.observe(w.c));

    wires.forEach(w => {
      const host = w.c.closest('[data-wire-host]') || w.c.parentElement;
      host.addEventListener('pointerenter', () => { w.boostTarget = 1; });
      host.addEventListener('pointerleave', () => { w.boostTarget = 0; w.tx = 0; w.ty = 0; });
      host.addEventListener('pointermove', e => {
        const b = host.getBoundingClientRect();
        w.tx = ((e.clientX - b.left) / b.width - 0.5) * 2;
        w.ty = ((e.clientY - b.top) / b.height - 0.5) * 2;
      });
    });

    if (REDUCE) {
      wires.forEach(w => w.draw(0));
    } else {
      const loop = now => {
        if (!document.hidden) for (const w of wires) if (w.visible) w.draw(now);
        requestAnimationFrame(loop);
      };
      requestAnimationFrame(loop);
    }
  }
  }
  const postList = document.querySelector('[data-posts]');
  if (postList) {
    fetch('posts.json', { cache: 'no-cache' })
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(posts => { if (Array.isArray(posts) && posts.length) renderPosts(postList, posts); })
      .catch(() => {})
      .then(bootWires);
  } else {
    bootWires();
  }

  /* ── faded technical backdrop: pulses running along the page grid and blinking markers ── */
  const bg = document.querySelector('canvas[data-bg]');
  if (bg) {
    const ctx = bg.getContext('2d'), G = 56, R = Math.random;
    let W = 0, H = 0, pulses = [], marks = [], last = 0;
    const newPulse = scatter => {
      const horiz = R() < 0.55, span = horiz ? W : H, dir = R() < 0.5 ? 1 : -1, len = 70 + R() * 150;
      return {
        horiz, dir, len,
        line: Math.floor(R() * ((horiz ? H : W) / G + 1)) * G,
        pos: scatter ? R() * span : dir > 0 ? -len : span + len,
        v: 35 + R() * 80,
        col: R() < 0.12 ? RED : GREEN,
      };
    };
    const newMark = () => ({
      x: Math.floor(R() * (W / G + 1)) * G, y: Math.floor(R() * (H / G + 1)) * G,
      phase: R() * 6.28, period: 5 + R() * 6, label: R() < 0.4,
    });
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      bg.width = Math.round(W * dpr); bg.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.max(6, Math.min(22, Math.round((W * H) / 70000)));
      pulses = Array.from({ length: n }, () => newPulse(true));
      marks = Array.from({ length: n }, newMark);
    };
    const draw = now => {
      const t = now / 1000, dt = Math.min(0.05, last ? t - last : 0);
      last = t;
      ctx.clearRect(0, 0, W, H);
      ctx.lineWidth = 1;

      // pulses along grid lines
      for (let i = 0; i < pulses.length; i++) {
        const p = pulses[i];
        p.pos += p.v * p.dir * dt;
        const span = p.horiz ? W : H;
        if (p.pos < -p.len - 10 || p.pos > span + p.len + 10) { pulses[i] = newPulse(false); continue; }
        const tail = p.pos - p.len * p.dir;
        const [x0, y0, x1, y1] = p.horiz ? [tail, p.line, p.pos, p.line] : [p.line, tail, p.line, p.pos];
        const g = ctx.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, `rgba(${p.col},0)`);
        g.addColorStop(1, `rgba(${p.col},0.55)`);
        ctx.strokeStyle = g;
        ctx.beginPath(); ctx.moveTo(x0, y0 + 0.5); ctx.lineTo(x1, y1 + 0.5); ctx.stroke();
        ctx.fillStyle = `rgba(${p.col},0.8)`;
        ctx.fillRect(x1 - 1.5, y1 - 1, 3, 3);
      }

      // markers at grid intersections
      ctx.font = '9px ui-monospace, Menlo, Consolas, monospace';
      ctx.textBaseline = 'top';
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        const s = Math.sin((t * 6.28) / m.period + m.phase);
        if (s <= 0) { if (!m.hid) { m.hid = true; } continue; }
        if (m.hid) { Object.assign(m, newMark(), { phase: -(t * 6.28) / m.period, period: m.period, hid: false }); }
        const a = s * s * 0.5;
        ctx.strokeStyle = `rgba(${WHITE},${a})`;
        ctx.beginPath();
        ctx.moveTo(m.x - 5, m.y + 0.5); ctx.lineTo(m.x + 6, m.y + 0.5);
        ctx.moveTo(m.x + 0.5, m.y - 5); ctx.lineTo(m.x + 0.5, m.y + 6);
        ctx.stroke();
        if (m.label) {
          ctx.fillStyle = `rgba(${WHITE},${a * 0.8})`;
          ctx.fillText(`x:${String(m.x).padStart(4, '0')} y:${String(m.y).padStart(4, '0')}`, m.x + 8, m.y + 6);
        }
      }
    };
    size();
    addEventListener('resize', () => { size(); if (REDUCE) draw(2000); });
    if (REDUCE) draw(2000);
    else {
      const loop = now => { if (!document.hidden) draw(now); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
  }

  /* ── header: the three pills are drawn on a filtered layer so they fuse and part like droplets ── */
  const dock = document.querySelector('[data-dock]');
  if (dock) {
    const parts = [...dock.querySelectorAll('.drop')];
    const layer = document.createElement('div');
    layer.className = 'dock-goo';
    layer.setAttribute('aria-hidden', 'true');
    layer.innerHTML = '<svg><filter id="goo" x="-10%" y="-60%" width="120%" height="220%" color-interpolation-filters="sRGB">' +
      '<feGaussianBlur in="SourceGraphic" stdDeviation="7"/><feColorMatrix values="1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 22 -10"/></filter></svg>';
    // one blob per pill, plus a smaller one for each side pill that lags behind and gets pulled in
    const blobs = [];
    parts.forEach(el => {
      const side = el.dataset.drop;
      for (const tail of side === 'c' ? [false] : [false, true]) {
        const b = document.createElement('span');
        b.className = 'blob' + (tail ? ' tail' : '');
        b.dataset.drop = side;
        layer.appendChild(b);
        blobs.push({ b, el, tail });
      }
    });
    dock.prepend(layer);
    dock.classList.add('goo');
    const place = () => {
      const box = el => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
      for (const { b, el, tail } of blobs) {
        const r = box(el), s = tail ? Math.min(r.h * 0.62, r.w) : 0;
        b.style.display = r.w ? '' : 'none';
        Object.assign(b.style, tail
          ? { left: r.x + (r.w - s) / 2 + 'px', top: r.y + (r.h - s) / 2 + 'px', width: s + 'px', height: s + 'px' }
          : { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
      }
      // how far each side pill travels to touch the nav
      const at = k => parts.find(p => p.dataset.drop === k), l = at('l'), c = at('c'), r = at('r');
      if (l && c) dock.style.setProperty('--dl', c.offsetLeft - l.offsetLeft - l.offsetWidth + 10 + 'px');
      if (r && c) dock.style.setProperty('--dr', c.offsetLeft + c.offsetWidth - r.offsetLeft - 10 + 'px');
    };
    place();
    addEventListener('resize', place);
    if ('ResizeObserver' in window) { const ro = new ResizeObserver(place); parts.forEach(p => ro.observe(p)); }
    let merged = false;
    const onScroll = () => {
      const next = merged ? scrollY > 6 : scrollY > 28;
      if (next === merged) return;
      merged = next;
      dock.classList.toggle('merged', merged);
      dock.classList.toggle('split', !merged);
    };
    addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ── UTC clock chip ── */
  const clock = document.querySelector('[data-clock]');
  if (clock) {
    const tick = () => { clock.textContent = new Date().toISOString().slice(11, 19) + ' UTC'; };
    tick(); setInterval(tick, 1000);
  }

  /* ── post page: reading progress + active section ── */
  const bar = document.querySelector('.progress');
  const prose = document.querySelector('.prose');
  if (bar && prose) {
    const links = [...document.querySelectorAll('.toc a')];
    const heads = links.map(a => document.getElementById(a.getAttribute('href').slice(1)));
    const pct = document.querySelector('[data-pct]');
    let queued = false;
    const update = () => {
      queued = false;
      const b = prose.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -b.top / Math.max(1, b.height - innerHeight * 0.6)));
      bar.style.transform = `scaleX(${p})`;
      if (pct) pct.textContent = String(Math.round(p * 100)).padStart(3, '0') + '%';
      let on = -1;
      heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top < 140) on = i; });
      links.forEach((a, i) => a.classList.toggle('on', i === on));
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update);
    update();
  }
})();
