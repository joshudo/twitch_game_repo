// Shared art helpers for brand assets and OBS scenes (reuses the game's face/body drawing).
(function () {
  const fx = BB.fx, TAU = Math.PI * 2;
  const INK = '#1a1030';
  const FONT = '"Lilita One", "Arial Black", sans-serif';
  const PAL = { pink: '#ff6b9a', gold: '#ffd23f', mint: '#7dff8a', sky: '#6ab8ff', purple: '#b46bff', orange: '#ff9a3c', red: '#ff5a6e', teal: '#3bceac' };

  // deterministic RNG so exported images are identical every time
  function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

  function txt(g, s, x, y, size, color = '#fff', align = 'center', stroke = true, sw) {
    g.font = `${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (stroke) { g.lineWidth = sw || Math.max(4, size * 0.18); g.strokeStyle = INK; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y);
  }
  // chunky title with drop shadow
  function title(g, s, x, y, size, color, align = 'center') {
    g.font = `${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    g.lineWidth = size * 0.22; g.strokeStyle = INK; g.strokeText(s, x, y + size * 0.06);
    g.fillStyle = INK; g.fillText(s, x, y + size * 0.1);
    g.fillStyle = color; g.fillText(s, x, y);
  }
  function logo(g, x, y, size = 72, align = 'center') {
    g.font = `${size}px ${FONT}`;
    const w1 = g.measureText('BLOB ').width, w2 = g.measureText('BRAWL').width, total = w1 + w2;
    const x0 = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    g.save(); g.translate(x0, y); g.rotate(-0.04);
    title(g, 'BLOB', 0, 0, size, PAL.pink, 'left');
    title(g, 'BRAWL', w1, size * 0.08, size, PAL.gold, 'left');
    g.restore();
  }

  function sky(g, w, h, seed = 1, warm = 0) {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#1b0f3b'); grd.addColorStop(0.55, warm ? '#6a1d5e' : '#4a1d6e'); grd.addColorStop(1, '#ff6b9a');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const r = rng(seed);
    for (let i = 0; i < (w * h) / 9000; i++) {
      g.globalAlpha = 0.3 + r() * 0.7; g.fillStyle = '#fff';
      g.beginPath(); g.arc(r() * w, r() * h * 0.7, r() * 2 + 0.5, 0, TAU); g.fill();
    }
    g.globalAlpha = 1;
  }
  function hills(g, w, h, seed = 2) {
    const r = rng(seed), cols = ['#3a1a5c', '#2c1349', '#1e0c35'];
    cols.forEach((c, l) => {
      g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
      for (let x = -100; x < w + 200; x += 160) g.lineTo(x, h - h * 0.12 - r() * h * 0.18 + l * h * 0.06);
      g.lineTo(w, h); g.closePath(); g.fill();
    });
  }

  // a chunk of the iso tile arena; cx,cy = top corner of the diamond, n tiles per side, t = tile screen width/2
  function tiles(g, cx, cy, n, t, thick = 26, holes = []) {
    const P = (i, j) => ({ x: cx + (i - j) * t, y: cy + (i + j) * t * 0.5 });
    const hole = (i, j) => holes.some(([a, b]) => a === i && b === j);
    for (let s = 0; s < n * 2; s++) for (let i = 0; i < n; i++) {
      const j = s - i; if (j < 0 || j >= n || hole(i, j)) continue;
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      if (j === n - 1 || hole(i, j + 1)) { g.fillStyle = '#7a5a40'; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(c.x, c.y); g.lineTo(c.x, c.y + thick); g.lineTo(d.x, d.y + thick); g.fill(); g.fillStyle = '#5ab15e'; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(c.x, c.y); g.lineTo(c.x, c.y + 6); g.lineTo(d.x, d.y + 6); g.fill(); }
      if (i === n - 1 || hole(i + 1, j)) { g.fillStyle = '#5e4330'; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + thick); g.lineTo(c.x, c.y + thick); g.fill(); g.fillStyle = '#4c9a50'; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + 6); g.lineTo(c.x, c.y + 6); g.fill(); }
      g.fillStyle = (i + j) % 2 ? '#74d877' : '#66c96a';
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
      g.strokeStyle = 'rgba(30,60,30,0.25)'; g.lineWidth = 2; g.stroke();
    }
    return P;
  }

  // draw a game blob. opts: emo, ghost, crown ('gold'|'purple'|color), referee, look:[x,y], time, shadow, jelly
  let uid = 0;
  function blob(g, x, y, r, color, opts = {}) {
    const ghost = !!opts.ghost;
    const b = { user: opts.key || ('art' + (uid++)), color, blinkT: 9, hurtT: 0, onGround: true, facing: opts.facing || 1, giantT: 0, x: 0, alive: !ghost, ghost };
    BB.face.init(b);
    const f = b.face;
    f.emo = opts.emo || 'happy'; f.jelly = opts.jelly || 0; f.popT = opts.emo === 'shock' ? 0.3 : 0;
    const [lx, ly] = opts.look || [0, 0];
    f.lookX = lx; f.lookY = ly; f.glance = lx;
    if (opts.time !== undefined) fx.time = opts.time;
    if (opts.shadow !== false && !ghost) {
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(x, y + r * 1.02, r * 0.95, r * 0.28, 0, 0, TAU); g.fill();
    }
    g.save(); g.translate(x, y);
    if (opts.tilt) g.rotate(opts.tilt);
    if (opts.sx) { g.translate(0, r * (1 - opts.sy)); g.scale(opts.sx, opts.sy); } // squash & stretch, feet planted
    BB.face.draw(g, b, r, ghost, lx * 600, ly * 800);
    if (opts.referee) referee(g, r);
    g.restore();
    if (opts.crown) crown(g, x, y - r * 1.0, r * 0.55, opts.crown === true ? 'gold' : opts.crown, opts.crownTilt || 0.12);
  }

  // referee outfit: striped shirt over the belly, whistle on a cord, little cap
  function referee(g, r) {
    g.save();
    g.beginPath(); g.arc(0, 0, r * 0.97, 0, TAU); g.clip();
    const top = r * 0.56;
    g.fillStyle = '#ffffff'; g.fillRect(-r, top, r * 2, r);
    g.fillStyle = INK;
    for (let x = -r; x < r; x += r * 0.3) g.fillRect(x, top, r * 0.15, r);
    g.strokeStyle = INK; g.lineWidth = r * 0.07; g.beginPath(); g.moveTo(-r, top); g.lineTo(r, top); g.stroke();
    g.restore();
    // collar V
    g.fillStyle = INK; g.beginPath(); g.moveTo(-r * 0.2, top); g.lineTo(0, top + r * 0.16); g.lineTo(r * 0.2, top); g.fill();
    // whistle cord + whistle
    g.strokeStyle = '#ff3b6b'; g.lineWidth = r * 0.05; // lanyard hangs from the collar
    g.beginPath(); g.moveTo(-r * 0.32, top); g.quadraticCurveTo(-r * 0.3, top + r * 0.18, -r * 0.05, top + r * 0.2); g.stroke();
    g.beginPath(); g.moveTo(r * 0.32, top); g.quadraticCurveTo(r * 0.32, top + r * 0.12, r * 0.2, top + r * 0.16); g.stroke();
    g.fillStyle = '#ffd23f'; g.strokeStyle = INK; g.lineWidth = r * 0.045;
    g.beginPath(); g.roundRect(-r * 0.08, top + r * 0.12, r * 0.34, r * 0.18, r * 0.06); g.fill(); g.stroke();
    g.beginPath(); g.arc(r * 0.02, top + r * 0.21, r * 0.045, 0, TAU); g.fillStyle = INK; g.fill();
    // cap
    g.fillStyle = INK;
    g.beginPath(); g.ellipse(0, -r * 0.86, r * 0.62, r * 0.3, 0, Math.PI, 0); g.fill();
    g.beginPath(); g.ellipse(r * 0.4, -r * 0.82, r * 0.42, r * 0.1, 0.12, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, -r * 1.06, r * 0.07, 0, TAU); g.fill();
  }

  const CROWNS = { gold: ['#ffd23f', '#ff9a3c'], purple: ['#c08bff', '#8a4dff'], silver: ['#e6e9f5', '#9aa3c4'], bronze: ['#e0a56b', '#a8693a'], green: ['#7dff8a', '#3bb04a'], rainbow: null };
  function crown(g, x, y, c, kind = 'gold', tilt = 0.12) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    const pal = CROWNS[kind] || [kind, kind];
    let fill;
    if (kind === 'rainbow') { fill = g.createLinearGradient(-c, 0, c, 0); ['#ff3b6b', '#ffd23f', '#7dff8a', '#6ab8ff', '#b46bff'].forEach((col, i) => fill.addColorStop(i / 4, col)); }
    else { fill = g.createLinearGradient(0, -c, 0, 0); fill.addColorStop(0, pal[0]); fill.addColorStop(1, pal[1]); }
    g.fillStyle = fill; g.strokeStyle = INK; g.lineWidth = Math.max(2, c * 0.14); g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-c, 0); g.lineTo(-c, -c * 0.9); g.lineTo(-c * 0.5, -c * 0.4); g.lineTo(0, -c * 1.15); g.lineTo(c * 0.5, -c * 0.4); g.lineTo(c, -c * 0.9); g.lineTo(c, 0); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffffff'; g.globalAlpha = 0.85;
    for (const [px, py] of [[-c, -c * 0.9], [0, -c * 1.15], [c, -c * 0.9]]) { g.beginPath(); g.arc(px, py, c * 0.12, 0, TAU); g.fill(); }
    g.globalAlpha = 1; g.restore();
  }

  function bubble(g, x, y, text, size = 26, shout = true, tilt = -0.05) {
    g.save(); g.translate(x, y); g.rotate(tilt);
    g.font = `${size}px ${FONT}`;
    const w = g.measureText(text).width + size * 1.2, h = size * 1.7;
    g.fillStyle = shout ? '#fff3a8' : '#ffffff'; g.strokeStyle = INK; g.lineWidth = Math.max(3, size * 0.14); g.lineJoin = 'round';
    g.beginPath();
    if (shout) {
      const n = 20;
      for (let i = 0; i <= n; i++) { const a = (i / n) * TAU, k = i % 2 ? 1 : 1.17; const px = Math.cos(a) * w / 2 * k, py = Math.sin(a) * h / 2 * k; i ? g.lineTo(px, py) : g.moveTo(px, py); }
    } else { g.roundRect(-w / 2, -h / 2, w, h, h * 0.4); g.moveTo(-8, h / 2); g.lineTo(0, h / 2 + 14); g.lineTo(8, h / 2); }
    g.fill(); g.stroke();
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 2);
    g.restore();
  }

  function burst(g, x, y, r, seed = 3, colors = ['#ffd23f', '#ff9a3c', '#fff']) {
    const rr = rng(seed);
    for (let i = 0; i < 14; i++) {
      const a = rr() * TAU, d = r * (0.62 + rr() * 0.4); // ring of stars around the subject
      g.fillStyle = colors[i % colors.length];
      fx.drawStar(g, x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.06 + rr() * 0.1), rr() * 3);
    }
  }
  function confetti(g, w, h, n, seed = 9) {
    const r = rng(seed), cols = ['#ff3b6b', '#ffd23f', '#3bceac', '#4d9fff', '#b46bff', '#fff'];
    for (let i = 0; i < n; i++) {
      g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 6);
      g.fillStyle = cols[i % cols.length]; g.fillRect(-6, -3, 12, 6); g.restore();
    }
  }

  BB.art = { INK, FONT, PAL, rng, txt, title, logo, sky, hills, tiles, blob, crown, referee, bubble, burst, confetti };
})();
