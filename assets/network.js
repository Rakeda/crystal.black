/* crystal.black — Word Network.
   Reads posts.json, fetches every post, counts its words in the browser, and draws
   each post as an orb of words with arcs between posts that share vocabulary.
   Add a post to posts.json and it shows up here on its own. */
(() => {
  'use strict';

  const cv = document.querySelector('canvas[data-net]');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  const root = document.body.dataset.root || '';
  const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GREEN = [111, 245, 154], WHITE = [214, 226, 220], AMBER = [255, 178, 72], RED = [255, 52, 64];
  const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  const SANS = 'Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  const STOP = new Set(`a about above after again against all almost also although always am among an and another any
    anyone anything are around as at away back be became because become becomes been before being below between both
    but by came can cannot come comes could did do does doing done down during each either else even ever every
    everybody everyone few first for from further get gets give given go goes going got had has have having he her
    here hers herself him himself his how however i if in into is it its itself just know least less let like made
    make makes many may me might more most much must my myself never next nor not now of off often on once one only
    onto or other others our ours ourselves out over own perhaps put rather really said same say says see seem seems
    she should since so some someone something still such take than that the their theirs them themselves then there
    these they thing things this those though through thus to too toward under until up upon us use used very want
    was way we well were what whatever when where whether which while who whom whose why will with within without
    would yet you your yours yourself two three also been than them then
    doesn isn don didn wasn aren couldn wouldn shouldn hasn haven weren won ll ve re
    brandon massie`.split(/\s+/));

  const hash = str => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  const rng = seed => { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pad = (n, l = 3) => String(n).padStart(l, '0');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  /* ── text → word counts ── */
  function analyse(text) {
    const counts = new Map();
    const tokens = text.toLowerCase().replace(/[’']s\b/g, '').match(/[a-z]+/g) || [];
    let total = 0;
    for (const w of tokens) {
      total++;
      if (w.length < 2 || STOP.has(w)) continue;
      counts.set(w, (counts.get(w) || 0) + 1);
    }
    // fold simple plurals into their singular (walls → wall)
    for (const [w, n] of [...counts]) {
      for (const base of [w.endsWith('es') ? w.slice(0, -2) : '', w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : '']) {
        if (base && counts.has(base) && counts.has(w)) { counts.set(base, counts.get(base) + n); counts.delete(w); }
      }
    }
    const words = [...counts].map(([w, n]) => ({ w, n })).sort((a, b) => b.n - a.n || (a.w < b.w ? -1 : 1));
    return { counts, words, total };
  }

  /* ── state ── */
  let posts = [], links = [], W = 0, H = 0, dpr = 1;
  let selected = 0, hoverOrb = -1, hoverWord = null, railWord = null, pinned = null;
  let mouse = null, t0 = null, last = 0;
  const focus = () => hoverWord || railWord || pinned;

  async function load() {
    const manifest = await fetch(root + 'posts.json', { cache: 'no-cache' }).then(r => r.json());
    const byDate = [...manifest].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const loaded = await Promise.all(manifest.map(async p => {
      try {
        const html = await fetch(`${root}posts/${p.slug}/`).then(r => { if (!r.ok) throw 0; return r.text(); });
        const doc = new DOMParser().parseFromString(html, 'text/html');
        const body = doc.querySelector('.prose') || doc.body;
        body.querySelectorAll('.post-end, script, style').forEach(n => n.remove());
        return { ...p, log: byDate.indexOf(p) + 1, ...analyse(body.textContent) };
      } catch (e) { return null; }
    }));
    posts = loaded.filter(Boolean).sort((a, b) => (a.date < b.date ? 1 : -1));

    // links: posts that share vocabulary
    const all = [];
    for (let i = 0; i < posts.length; i++) for (let j = i + 1; j < posts.length; j++) {
      const A = posts[i], B = posts[j], shared = [];
      for (const { w, n } of A.words) {
        const m = B.counts.get(w);
        if (m && n + m >= 3) shared.push({ w, n: Math.min(n, m), sum: n + m });
      }
      if (shared.length < 2) continue;
      shared.sort((a, b) => b.n - a.n || b.sum - a.sum);
      all.push({ a: i, b: j, shared, weight: shared.reduce((s, x) => s + x.n, 0), set: new Set(shared.map(x => x.w)) });
    }
    all.sort((x, y) => y.weight - x.weight);
    links = all.slice(0, Math.max(3, Math.ceil(posts.length * 1.6)));

    // dots: every distinct word of a post becomes a point inside its orb
    const cap = posts.length > 8 ? 220 : 420;
    posts.forEach((p, i) => {
      const r = rng(hash(p.slug));
      const sharedSet = new Set();
      links.forEach(l => { if (l.a === i || l.b === i) l.shared.slice(0, 14).forEach(x => sharedSet.add(x.w)); });
      p.unique = p.words.length;
      p.rot = r() * 6.28;
      p.dots = p.words.slice(0, cap).map((x, k) => ({
        w: x.w, n: x.n, key: k < 10, shared: sharedSet.has(x.w),
        th: r() * 6.283, ph: Math.acos(2 * r() - 1), rho: Math.cbrt(r()) * (k < 10 ? 0.6 : 0.93), tw: r() * 6.28,
      }));
    });
    selected = 0;
  }

  /* ── layout ── */
  function layout() {
    const b = cv.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(1, b.width); H = Math.max(1, b.height);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const n = posts.length;
    if (!n) return;
    const wide = W >= 1100;
    const box = { l: wide ? 200 : 20, r: W - (wide ? 366 : 20), t: wide ? 84 : 96, b: H - (wide ? 44 : 30) };
    const bw = box.r - box.l, bh = box.b - box.t, cx = (box.l + box.r) / 2, cy = (box.t + box.b) / 2;
    const maxU = Math.max(...posts.map(p => p.unique)), minU = Math.min(...posts.map(p => p.unique));
    const base = n === 1 ? Math.min(bw / 2 - (wide ? 70 : 6), bh / 2, 190) : clamp(Math.sqrt((bw * bh) / n) * 0.2, 28, 120);
    posts.forEach((p, i) => {
      p.R = base * (n === 1 || maxU === minU ? 1 : 0.78 + 0.34 * ((p.unique - minU) / (maxU - minU)));
      const a = i * 2.39996 + 0.6, d = Math.sqrt((i + 0.35) / n);
      p.x = cx + Math.cos(a) * d * bw * 0.36; p.y = cy + Math.sin(a) * d * bh * 0.36;
    });
    const gap = clamp(Math.min(bw, bh) * 0.2, 44, 150);
    for (let it = 0; it < 420; it++) {
      const k = 1 - it / 420;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const A = posts[i], B = posts[j];
        let dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.01;
        const want = A.R + B.R + gap;
        if (d < want) { const f = ((want - d) / d) * 0.5; A.x -= dx * f; A.y -= dy * f; B.x += dx * f; B.y += dy * f; }
      }
      for (const l of links) {
        const A = posts[l.a], B = posts[l.b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 0.01;
        const want = A.R + B.R + gap * 1.5;
        if (d > want) { const f = ((d - want) / d) * 0.03 * k; A.x += dx * f; A.y += dy * f; B.x -= dx * f; B.y -= dy * f; }
      }
      for (const p of posts) {
        p.x += (cx - p.x) * 0.012 * k; p.y += (cy - p.y) * 0.012 * k;
        p.x = clamp(p.x, box.l + p.R, Math.max(box.l + p.R, box.r - p.R));
        p.y = clamp(p.y, box.t + p.R, Math.max(box.t + p.R, box.b - p.R));
      }
    }
    if (n > 1) {
      const x0 = Math.min(...posts.map(p => p.x - p.R)), x1 = Math.max(...posts.map(p => p.x + p.R));
      const y0 = Math.min(...posts.map(p => p.y - p.R)), y1 = Math.max(...posts.map(p => p.y + p.R));
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
      const kx = clamp((bw * 0.94) / (x1 - x0), 1, 1.7), ky = clamp((bh * 0.94) / (y1 - y0), 1, 1.7);
      for (const p of posts) {
        p.x = clamp(cx + (p.x - mx) * kx, box.l + p.R, Math.max(box.l + p.R, box.r - p.R));
        p.y = clamp(cy + (p.y - my) * ky, box.t + p.R, Math.max(box.t + p.R, box.b - p.R));
      }
    }
    placeCallouts();
    for (const l of links) {
      const A = posts[l.a], B = posts[l.b], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
      const sign = hash(A.slug + B.slug) % 2 ? 1 : -1;
      const c = [(A.x + B.x) / 2 + (-dy / d) * d * 0.26 * sign, (A.y + B.y) / 2 + (dx / d) * d * 0.26 * sign];
      const edge = (P) => { const ex = c[0] - P.x, ey = c[1] - P.y, e = Math.hypot(ex, ey) || 1; return [P.x + (ex / e) * (P.R + 5), P.y + (ey / e) * (P.R + 5)]; };
      l.p0 = edge(A); l.p1 = edge(B); l.c = c;
    }
    // satellites sit on the side of an orb that faces away from its links
    posts.forEach((p, i) => {
      let vx = 0, vy = 0;
      links.forEach(l => { if (l.a === i || l.b === i) { const o = posts[l.a === i ? l.b : l.a]; const d = Math.hypot(o.x - p.x, o.y - p.y) || 1; vx += (o.x - p.x) / d; vy += (o.y - p.y) / d; } });
      p.sat = vx || vy ? Math.atan2(-vy, -vx) : Math.PI;
    });
  }

  function placeCallouts() {
    const wide = W >= 1100, small = W < 700;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const placed = [];
    const order = posts.map((_, i) => i).sort((a, b) => (a === selected ? -1 : b === selected ? 1 : 0));
    for (const i of order) {
      const p = posts[i];
      p.compact = small && i !== selected && posts.length > 1;
      ctx.font = p.compact ? `10.5px ${MONO}` : `17px ${SANS}`;
      const tw = p.compact ? ctx.measureText(`LOG-${pad(p.log)}`).width : Math.max(ctx.measureText(p.title).width, 150);
      if (p.compact) {
        p.call = { dx: 0, dy: -1, tw, rect: { x: p.x - tw / 2 - 6, y: p.y - p.R - 34, w: tw + 12, h: 18 } };
        placed.push(p.call.rect);
        continue;
      }
      let best = null;
      for (const [dx, dy] of [[1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1]]) {
        let rect;
        if (dx === 0) {
          const tx = clamp(p.x - tw / 2, 12, Math.max(12, W - tw - 12));
          rect = { x: tx - 10, y: p.y - p.R - 62, w: tw + 20, h: 46 };
        } else {
          const kx = p.x + dx * (p.R * 0.68 + 46), ey = p.y + dy * (p.R * 0.74 + 22);
          rect = { x: (dx > 0 ? kx + 18 : kx - 18 - tw) - 10, y: ey - 28, w: tw + 20, h: 46 };
        }
        let cost = dx === 0 ? 0.5 : dy > 0 ? 0.2 : dx < 0 ? 0.1 : 0;
        if (rect.x < 6 || rect.x + rect.w > W - 6 || rect.y < 6 || rect.y + rect.h > H - 6) cost += 100;
        if (wide && rect.x < 190) cost += 20;
        if (wide && rect.x + rect.w > W - 350) cost += 20;
        posts.forEach((q, j) => {
          if (j === i) return;
          const nx = clamp(q.x, rect.x, rect.x + rect.w), ny = clamp(q.y, rect.y, rect.y + rect.h);
          if (Math.hypot(q.x - nx, q.y - ny) < q.R + 16) cost += 10;
        });
        for (const o of placed) if (rect.x < o.x + o.w && rect.x + rect.w > o.x && rect.y < o.y + o.h && rect.y + rect.h > o.y) cost += 10;
        if (!best || cost < best.cost) best = { cost, dx, dy, rect, tw };
      }
      p.call = best; placed.push(best.rect);
    }
  }
  const curve = (l, u) => {
    const v = 1 - u;
    return [v * v * l.p0[0] + 2 * v * u * l.c[0] + u * u * l.p1[0], v * v * l.p0[1] + 2 * v * u * l.c[1] + u * u * l.p1[1]];
  };

  /* ── drawing ── */
  function draw(now) {
    if (t0 === null) t0 = now;
    const t = REDUCE ? 6 : (now - t0) / 1000;
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
    last = now;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const fw = focus();
    const intro = REDUCE ? 1 : clamp(t / 1.6, 0, 1);

    // links
    for (const l of links) {
      const hot = fw && l.set.has(fw);
      const sel = l.a === selected || l.b === selected;
      const col = hot ? GREEN : WHITE;
      const a = (fw ? (hot ? 0.9 : 0.1) : sel ? 0.55 : 0.28) * intro;
      ctx.lineWidth = clamp(0.8 + l.weight / 14, 1, 2.6);
      ctx.strokeStyle = `rgba(${col},${a})`;
      ctx.beginPath(); ctx.moveTo(l.p0[0], l.p0[1]); ctx.quadraticCurveTo(l.c[0], l.c[1], l.p1[0], l.p1[1]); ctx.stroke();
      ctx.fillStyle = `rgba(${col},${a})`;
      for (let k = 1; k < 6; k++) { const p = curve(l, k / 6); ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3); }
      if (!REDUCE) for (let k = 0; k < 2; k++) {
        const u = (t * 0.13 + k / 2 + (hash(l.a + ':' + l.b) % 100) / 100) % 1, p = curve(l, u), q = curve(l, Math.max(0, u - 0.05));
        ctx.strokeStyle = `rgba(${hot ? GREEN : WHITE},${Math.min(1, a * 2.4)})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(p[0], p[1]); ctx.stroke();
      }
      // shared-word markers at both ends
      ctx.font = `10px ${MONO}`;
      ctx.textBaseline = 'middle';
      const near = sel || l.a === hoverOrb || l.b === hoverOrb;
      [[l.p0, 0.14, l.shared[0]], [l.p1, 0.86, l.shared[1]]].forEach(([p, u, s]) => {
        if (!s) return;
        const on = fw === s.w, mc = on ? GREEN : AMBER, q = curve(l, u);
        ctx.strokeStyle = `rgba(${mc},${(fw && !on ? 0.25 : 0.95) * intro})`;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(p[0] - 4, p[1] - 4, 8, 8);
        ctx.fillStyle = `rgba(${mc},${(fw && !on ? 0.2 : 0.8) * intro})`;
        ctx.fillRect(p[0] - 1.5, p[1] - 1.5, 3, 3);
        if (!near && !on) return;
        const left = q[0] < p[0];
        ctx.textAlign = left ? 'right' : 'left';
        ctx.fillStyle = `rgba(${WHITE},${(fw && !on ? 0.2 : 0.75) * intro})`;
        ctx.fillText(s.w.toUpperCase(), q[0] + (left ? -6 : 6), q[1] - 9);
      });
    }

    // orbs
    posts.forEach((p, i) => {
      if (!REDUCE && hoverOrb !== i) p.rot += dt * 0.11;
      const R = p.R, sel = i === selected, hov = i === hoverOrb;
      const linked = fw ? p.counts.has(fw) : true;
      const dim = fw && !linked ? 0.3 : 1;

      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, R * 1.25);
      g.addColorStop(0, `rgba(${sel ? GREEN : WHITE},${(sel ? 0.1 : 0.06) * dim * intro})`);
      g.addColorStop(0.75, `rgba(${WHITE},${0.025 * dim * intro})`);
      g.addColorStop(1, `rgba(${WHITE},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, R * 1.25, 0, 6.283); ctx.fill();

      // word cloud on a slowly turning sphere
      let label = null;
      for (let k = 0; k < p.dots.length; k++) {
        const d = p.dots[k], rr = d.rho * R * 0.94, sp = Math.sin(d.ph);
        const x = p.x + rr * sp * Math.cos(d.th + p.rot), y = p.y + rr * Math.cos(d.ph), z = sp * Math.sin(d.th + p.rot);
        d.x = x; d.y = y; d.z = z;
        const depth = (z + 1) / 2, on = fw === d.w;
        const appear = REDUCE ? 1 : clamp((t - 0.3 - (k / p.dots.length) * 1.4) / 0.5, 0, 1);
        if (appear <= 0) continue;
        const tw = REDUCE ? 1 : 0.8 + 0.2 * Math.sin(t * 1.7 + d.tw);
        const col = on ? GREEN : d.shared ? AMBER : d.key ? GREEN : WHITE;
        let a = (0.22 + 0.78 * depth) * tw * appear * (fw && !on ? 0.3 : 1);
        let s = (0.65 + Math.log2(d.n + 1) * 0.75) * (0.65 + 0.35 * depth);
        if (on) { a = 1; s = Math.max(s * 1.5, 3.4); label = d; }
        ctx.fillStyle = `rgba(${col},${a})`;
        ctx.beginPath(); ctx.arc(x, y, s, 0, 6.283); ctx.fill();
        if ((d.key || on) && s > 1.6) {
          ctx.strokeStyle = `rgba(${col},${a * 0.5})`;
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x, y, s + 3, 0, 6.283); ctx.stroke();
        }
      }

      // shell + tick ring
      const ring = REDUCE ? 1 : clamp((t - i * 0.12) / 1.1, 0, 1);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = `rgba(${WHITE},${(hov || sel ? 0.75 : 0.5) * dim})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, R, -1.2, -1.2 + 6.283 * ring); ctx.stroke();
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = `rgba(${sel ? GREEN : WHITE},${0.95 * dim * ring})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, R, -1.25, -0.2); ctx.stroke();
      ctx.lineWidth = 1;
      const ticks = Math.max(36, Math.round(R * 0.5));
      for (let k = 0; k < ticks * ring; k++) {
        const a = (k / ticks) * 6.283 - 1.2 + (REDUCE ? 0 : t * 0.02), long = k % 6 === 0;
        const r1 = R + 6, r2 = R + (long ? 13 : 9);
        ctx.strokeStyle = `rgba(${WHITE},${(long ? 0.5 : 0.22) * dim})`;
        ctx.beginPath(); ctx.moveTo(p.x + Math.cos(a) * r1, p.y + Math.sin(a) * r1); ctx.lineTo(p.x + Math.cos(a) * r2, p.y + Math.sin(a) * r2); ctx.stroke();
      }

      // keyword satellites on a dotted orbit
      if (W >= 700 && R >= 50 && (sel || posts.length === 1)) {
        const ro = R + 30;
        ctx.setLineDash([1.5, 5]);
        ctx.strokeStyle = `rgba(${WHITE},${0.3 * dim * intro})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, ro, p.sat - 0.75, p.sat + 0.75); ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `10px ${MONO}`; ctx.textBaseline = 'middle';
        p.words.slice(0, 3).forEach((x, k) => {
          const a = p.sat + (k - 1) * 0.42 + (REDUCE ? 0 : Math.sin(t * 0.35 + k * 2 + i) * 0.04);
          const sx = p.x + Math.cos(a) * ro, sy = p.y + Math.sin(a) * ro, on = fw === x.w;
          ctx.strokeStyle = `rgba(${GREEN},${(fw && !on ? 0.25 : 0.95) * intro})`;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
          ctx.fillStyle = `rgba(${on ? GREEN : WHITE},${(fw && !on ? 0.25 : 0.72) * intro})`;
          const lft = Math.cos(a) < 0;
          ctx.textAlign = lft ? 'right' : 'left';
          ctx.fillText(`${x.w.toUpperCase()} ${pad(x.n, 2)}`, sx + (lft ? -10 : 10), sy);
        });
      }

      // callout
      const id = `LOG-${pad(p.log)}`, meta = p.date;
      const cl = p.call, tw2 = cl.tw;
      const ca = (REDUCE ? 1 : clamp((t - 0.9 - i * 0.12) / 0.6, 0, 1)) * dim;
      const tx = cl.rect.x + 10, ty = cl.rect.y + 12;
      ctx.strokeStyle = `rgba(${WHITE},${0.6 * ca})`;
      ctx.lineWidth = 1;
      if (p.compact) {
        ctx.font = `10.5px ${MONO}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = `rgba(${WHITE},${0.7 * ca})`;
        ctx.fillText(id, p.x, cl.rect.y + 9);
      } else if (cl.dx === 0) {
        ctx.beginPath(); ctx.moveTo(tx - 8, ty - 12); ctx.lineTo(tx - 8, ty + 24); ctx.stroke();
      } else {
        const bx = p.x + cl.dx * p.R * 0.68, sy = p.y + cl.dy * p.R * 0.74;
        const ex = bx + cl.dx * 24, ey = sy + cl.dy * 22, kx = ex + cl.dx * 22;
        ctx.beginPath(); ctx.moveTo(bx, sy); ctx.lineTo(ex, ey); ctx.lineTo(kx, ey); ctx.stroke();
        ctx.fillStyle = `rgba(${WHITE},${0.9 * ca})`;
        ctx.fillRect(bx - 2, sy - 2, 4, 4);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(kx + cl.dx * 6, ey - 26); ctx.lineTo(kx + cl.dx * 6, ey + 14); ctx.stroke();
      }
      if (!p.compact) {
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.font = `10.5px ${MONO}`;
      ctx.fillStyle = `rgba(${WHITE},${0.6 * ca})`;
      ctx.fillText(id, tx, ty);
      const iw = ctx.measureText(id).width;
      ctx.fillStyle = `rgba(${sel ? GREEN : AMBER},${ca})`;
      ctx.beginPath(); ctx.arc(tx + iw + 10, ty, 3, 0, 6.283); ctx.fill();
      ctx.fillStyle = `rgba(${sel ? GREEN : WHITE},${(sel ? 0.95 : 0.6) * ca})`;
      ctx.fillText(sel ? 'SELECTED' : meta, tx + iw + 20, ty);
      ctx.font = `17px ${SANS}`;
      ctx.fillStyle = `rgba(${WHITE},${0.96 * ca})`;
      ctx.fillText(p.title, tx, ty + 21);
      }
      p.hit = cl.rect;

      // label for the focused word
      if (label) {
        ctx.font = `10.5px ${MONO}`;
        const text = `${label.w.toUpperCase()} ×${label.n}`, lw = ctx.measureText(text).width + 12;
        const lx = clamp(label.x + 10, 4, W - lw - 4), ly = label.y - 20;
        ctx.fillStyle = 'rgba(7,8,10,0.85)';
        ctx.fillRect(lx, ly, lw, 16);
        ctx.strokeStyle = `rgba(${GREEN},0.7)`;
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, ly + 0.5, lw - 1, 15);
        ctx.fillStyle = `rgb(${GREEN})`;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(text, lx + 6, ly + 8.5);
      }
    });
  }
  const redraw = () => { if (REDUCE) draw(0); };

  /* ── interaction ── */
  function pick(e) {
    const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
    mouse = [x, y];
    let orb = -1, word = null;
    posts.forEach((p, i) => {
      const inOrb = Math.hypot(x - p.x, y - p.y) < p.R + 8;
      const h = p.hit, inLabel = h && x > h.x && x < h.x + h.w && y > h.y && y < h.y + h.h;
      if (inOrb || inLabel) orb = i;
      if (inOrb) {
        let best = 11;
        for (const d of p.dots) {
          if (d.z < -0.25 || d.x === undefined) continue;
          const dd = Math.hypot(x - d.x, y - d.y) - Math.min(4, Math.log2(d.n + 1));
          if (dd < best) { best = dd; word = d.w; }
        }
      }
    });
    return { orb, word };
  }
  cv.addEventListener('pointermove', e => {
    const { orb, word } = pick(e);
    hoverOrb = orb; hoverWord = word;
    cv.style.cursor = orb >= 0 ? 'pointer' : 'default';
    redraw();
  });
  cv.addEventListener('pointerleave', () => { hoverOrb = -1; hoverWord = null; redraw(); });
  cv.addEventListener('click', e => {
    const { orb, word } = pick(e);
    if (orb >= 0) { selected = orb; placeCallouts(); renderDetail(); }
    if (word) setPin(pinned === word ? null : word);
    else if (orb < 0) setPin(null);
    redraw();
  });
  function setPin(w) {
    pinned = w;
    document.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('on', b.dataset.w === w));
    redraw();
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-w]');
    if (b) setPin(pinned === b.dataset.w ? null : b.dataset.w);
    const s = e.target.closest('[data-select]');
    if (s) { selected = +s.dataset.select; placeCallouts(); renderDetail(); redraw(); }
  });
  document.addEventListener('pointerover', e => { const b = e.target.closest('[data-w]'); if (b) { railWord = b.dataset.w; redraw(); } });
  document.addEventListener('pointerout', e => { if (e.target.closest('[data-w]')) { railWord = null; redraw(); } });

  /* ── side panels ── */
  const $ = s => document.querySelector(s);
  function renderStatic() {
    const corpus = new Map();
    let total = 0;
    posts.forEach(p => { total += p.total; p.words.forEach(x => corpus.set(x.w, (corpus.get(x.w) || 0) + x.n)); });
    const top = [...corpus].sort((a, b) => b[1] - a[1]);
    const n = posts.length, set = (k, v) => document.querySelectorAll(`[data-stat="${k}"]`).forEach(el => { el.textContent = v; });
    set('posts', pad(n)); set('posts-n', n); set('posts-label', n === 1 ? 'post' : 'posts');
    set('words', total.toLocaleString('en-US')); set('unique', corpus.size.toLocaleString('en-US'));
    set('links', pad(links.length)); set('links-n', links.length); set('links-label', links.length === 1 ? 'link' : 'links');
    set('latest', posts[0] ? posts[0].date : '—');
    const bars = $('[data-bars]');
    if (bars && top.length) bars.innerHTML = top.slice(0, 26).map(([w, c]) => `<i title="${esc(w)} ×${c}" style="height:${Math.max(8, (c / top[0][1]) * 100)}%"></i>`).join('');
    const cols = ['var(--green)', '#ffb248', 'var(--text)', 'var(--green)', '#ff3440', 'var(--text)'];
    const rail = top.slice(0, 12).map(([w, c], i) => `<li><button type="button" data-w="${esc(w)}"><i style="background:${cols[i % cols.length]}"></i><span>${esc(w)}</span><b>${pad(c, 2)}</b></button></li>`).join('');
    document.querySelectorAll('[data-rail]').forEach(el => { el.innerHTML = rail; });
    const idx = $('[data-index]');
    if (idx) idx.innerHTML = posts.map((p, i) => `<li><a href="${root}posts/${esc(p.slug)}/"><span class="label green">Log ${pad(p.log)}</span><span class="t">${esc(p.title)}</span><span class="label">${esc(p.date)} · ${p.unique} distinct words</span></a></li>`).join('');
  }
  function renderDetail() {
    const el = $('[data-detail]'), p = posts[selected];
    if (!el || !p) return;
    const mine = links.map(l => (l.a === selected ? { o: l.b, l } : l.b === selected ? { o: l.a, l } : null)).filter(Boolean);
    el.innerHTML = `
      <div class="label"><span class="green">Log ${pad(p.log)}</span> · ${esc(p.date)}${p.minutes ? ` · ${p.minutes} min` : ''}</div>
      <h2>${esc(p.title)}</h2>
      <div class="label">Top words</div>
      <div class="kw">${p.words.slice(0, 9).map(x => `<button type="button" data-w="${esc(x.w)}" class="${pinned === x.w ? 'on' : ''}">${esc(x.w)}<b>${x.n}</b></button>`).join('')}</div>
      <div class="label">Linked entries</div>
      ${mine.length
        ? `<ul class="linked">${mine.map(({ o, l }) => `<li><button type="button" data-select="${o}">${esc(posts[o].title)}</button><span>${l.shared.slice(0, 4).map(x => esc(x.w)).join(' · ')}${l.shared.length > 4 ? ` +${l.shared.length - 4}` : ''}</span></li>`).join('')}</ul>`
        : `<p class="none">${posts.length < 2 ? 'No links yet. Arcs appear here once a second post shares words with this one.' : 'This entry shares too few words with the others to link.'}</p>`}
      <a class="chip go" href="${root}posts/${esc(p.slug)}/">Read entry →</a>`;
  }

  /* ── boot ── */
  load().then(() => {
    renderStatic(); renderDetail(); layout();
    document.body.classList.add('net-ready');
    if ('ResizeObserver' in window) new ResizeObserver(() => { layout(); redraw(); }).observe(cv);
    else addEventListener('resize', () => { layout(); redraw(); });
    if (REDUCE) draw(0);
    else {
      const loop = now => { if (!document.hidden) draw(now); requestAnimationFrame(loop); };
      requestAnimationFrame(loop);
    }
  }).catch(() => {
    const el = $('[data-detail]');
    if (el) el.innerHTML = '<p class="none">The word network could not load its posts. It needs to be served over http(s), not opened as a local file.</p>';
  });
})();
