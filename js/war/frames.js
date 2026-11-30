// VOIDFRONT faction-skinned UI frames. Each faction's consoles are built from its own materials:
// Helios brass plate with a sun crown, Cobalt holographic glass with circuit traces, Ashen welded scrap iron.
// The static chrome is drawn once per size into a cached canvas; a few live touches (glow, scan, embers) are added each frame.
(function () {
  const A = BB.wart, { poly, ell, text, rgba, FT } = A, TAU = Math.PI * 2;
  const PAD = 26, cache = new Map();
  const seeded = s => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };

  // ---------------- Helios Directorate: brass and gunmetal, sun crown, hazard corners ----------------
  function helios(g, w, h, o) {
    const c = 16, tw = Math.min(w * 0.34, 190), tx0 = (w - tw) / 2, th = 9;
    const shape = () => poly(g, [[c, 0], [tx0, 0], [tx0 + th, -th], [tx0 + tw - th, -th], [tx0 + tw, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
    shape();
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, o.top || 'rgba(46,36,22,0.96)'); bg.addColorStop(1, o.bottom || 'rgba(16,12,7,0.96)');
    g.fillStyle = bg; g.fill();
    // brushed metal
    g.save(); shape(); g.clip();
    const r = seeded(w * 31 + h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,220,160,${(0.012 + r() * 0.03).toFixed(3)})`; g.fillRect(0, y, w, 1); }
    // hazard stripes in the lower corners
    for (const sx of [0, w]) {
      g.save(); g.beginPath(); const d = sx ? -1 : 1; g.moveTo(sx, h - 30); g.lineTo(sx + d * 30, h); g.lineTo(sx, h); g.closePath(); g.clip();
      for (let k = -40; k < 40; k += 8) { g.beginPath(); g.moveTo(sx + d * k, h); g.lineTo(sx + d * (k + 30), h - 30); g.lineWidth = 4; g.strokeStyle = 'rgba(255,166,48,0.55)'; g.stroke(); }
      g.restore();
    }
    g.restore();
    shape(); g.lineJoin = 'miter';
    g.lineWidth = 5; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#a87a30'; g.stroke();
    poly(g, [[c + 3, 5], [w - c - 3, 5], [w - 5, c + 3], [w - 5, h - c - 3], [w - c - 3, h - 5], [c + 3, h - 5], [5, h - c - 3], [5, c + 3]]);
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,214,150,0.14)'; g.stroke();
    // crown tab: polished brass with an engraved sunrise
    poly(g, [[tx0 + 2, 0], [tx0 + th + 1, -th + 1], [tx0 + tw - th - 1, -th + 1], [tx0 + tw - 2, 0]]);
    const bb = g.createLinearGradient(0, -th, 0, 2); bb.addColorStop(0, '#f2c56a'); bb.addColorStop(0.5, '#b98232'); bb.addColorStop(1, '#6a4818');
    g.fillStyle = bb; g.fill();
    g.save(); g.translate(w / 2, 1);
    g.strokeStyle = 'rgba(60,36,8,0.8)'; g.lineWidth = 1.2;
    for (let i = -5; i <= 5; i++) { const a = -Math.PI / 2 + i * 0.26; g.beginPath(); g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5); g.lineTo(Math.cos(a) * (i % 2 ? 9 : 13), Math.sin(a) * (i % 2 ? 9 : 13)); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 4, Math.PI, 0); g.fillStyle = '#ffe2a6'; g.fill();
    g.restore();
    // brass rails along the top edge either side of the crown
    for (const [x0, x1] of [[c + 2, tx0 - 2], [tx0 + tw + 2, w - c - 2]]) {
      const rg = g.createLinearGradient(0, 0, 0, 4); rg.addColorStop(0, '#e0aa50'); rg.addColorStop(1, '#5a3c14');
      g.fillStyle = rg; g.fillRect(x0, 0, Math.max(0, x1 - x0), 3);
    }
    if (o.bottomAccent) { g.fillStyle = '#ffa630'; g.fillRect(c + 4, h - 2, w - 2 * c - 8, 2); }
    // hex bolts
    for (const [bx, by] of [[11, 11], [w - 11, 11], [11, h - 11], [w - 11, h - 11]]) {
      poly(g, Array.from({ length: 6 }, (_, i) => [bx + Math.cos(i * TAU / 6) * 3.6, by + Math.sin(i * TAU / 6) * 3.6]));
      g.fillStyle = '#b8873a'; g.fill(); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#3a2810'; ell(g, bx, by, 1.3, 1.3); g.fill();
    }
    return { titleCol: '#ffbf5a', line: 'rgba(255,166,48,0.28)', x: c + 10 };
  }

  // ---------------- Cobalt Synod: holographic glass, hex lattice, circuit traces ----------------
  function cobalt(g, w, h, o) {
    const C = 22, s = 5;
    const shape = () => poly(g, [[C, 0], [w - s, 0], [w, s], [w, h - C], [w - C, h], [s, h], [0, h - s], [0, C]]);
    shape();
    const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, o.top || 'rgba(8,30,46,0.93)'); bg.addColorStop(1, o.bottom || 'rgba(2,9,16,0.95)');
    g.fillStyle = bg; g.fill();
    g.save(); shape(); g.clip();
    // hex lattice fading toward the bottom
    const R = 10, hx = R * 1.5, hy = R * Math.sqrt(3);
    for (let i = -1; i * hx < w + R; i++) for (let j = -1; j * hy < h + R; j++) {
      const cx = i * hx, cy = j * hy + (i % 2 ? hy / 2 : 0), a = 0.07 * (1 - cy / h * 0.8);
      poly(g, Array.from({ length: 6 }, (_, k) => [cx + Math.cos(k * TAU / 6) * R * 0.92, cy + Math.sin(k * TAU / 6) * R * 0.92]));
      g.strokeStyle = `rgba(47,212,255,${a.toFixed(3)})`; g.lineWidth = 1; g.stroke();
    }
    for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(140,235,255,0.022)'; g.fillRect(0, y, w, 1); }
    // glass sheen
    const sh = g.createLinearGradient(0, 0, 0, h * 0.5); sh.addColorStop(0, 'rgba(184,244,255,0.08)'); sh.addColorStop(1, 'rgba(184,244,255,0)');
    g.fillStyle = sh; g.fillRect(0, 0, w, h * 0.5);
    g.restore();
    shape(); g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.stroke();
    g.save(); g.shadowColor = '#2fd4ff'; g.shadowBlur = 8; shape(); g.lineWidth = 1.4; g.strokeStyle = 'rgba(47,212,255,0.7)'; g.stroke(); g.restore();
    // bright corner brackets on the square corners, a parallel rail on the cut ones
    g.strokeStyle = '#b8f4ff'; g.lineWidth = 2.2; g.lineCap = 'square';
    const L = 16;
    g.beginPath(); g.moveTo(w - s - L, 3); g.lineTo(w - 3, 3); g.lineTo(w - 3, s + L); g.stroke();
    g.beginPath(); g.moveTo(3, h - s - L); g.lineTo(3, h - 3); g.lineTo(s + L, h - 3); g.stroke();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(184,244,255,0.6)';
    g.beginPath(); g.moveTo(5, C + 5); g.lineTo(C + 5, 5); g.stroke();
    g.beginPath(); g.moveTo(w - 5, h - C - 5); g.lineTo(w - C - 5, h - 5); g.stroke();
    // circuit traces along the bottom
    g.strokeStyle = 'rgba(47,212,255,0.45)'; g.lineWidth = 1.2;
    const by = h - 7, x0 = w * 0.18, x1 = w * 0.62;
    g.beginPath(); g.moveTo(x0, by - 5); g.lineTo(x0 + 6, by); g.lineTo(x1, by); g.lineTo(x1 + 6, by + 5); g.stroke();
    for (const nx of [x0, x0 + (x1 - x0) * 0.4, x1 + 6]) { g.fillStyle = '#2fd4ff'; ell(g, nx, nx === x0 ? by - 5 : nx > x1 ? by + 5 : by, 2, 2); g.fill(); }
    // tick ladder on the right edge
    for (let y = s + L + 8; y < h - C - 6; y += 6) { g.fillStyle = 'rgba(47,212,255,0.35)'; g.fillRect(w - 8, y, 4, 1.5); }
    // top accent: a thin bright line on the long top edge
    g.save(); g.shadowColor = '#2fd4ff'; g.shadowBlur = 10; g.fillStyle = '#7fe6ff'; g.fillRect(C + 6, 0, w - C - s - 12, 2); g.restore();
    if (o.bottomAccent) { g.fillStyle = '#2fd4ff'; g.fillRect(s + 22, h - 2, w - C - s - 30, 2); }
    return { titleCol: '#7fe6ff', line: 'rgba(47,212,255,0.25)', x: C + 8 };
  }

  // ---------------- Ashen Reavers: welded scrap iron, torn edges, embers ----------------
  function ashen(g, w, h, o) {
    const r = seeded(w * 17 + h * 3 + 5), pts = [];
    // a torn outline: teeth along the top, ragged cuts on the corners
    pts.push([0, 14], [10, 4], [18, 0]);
    for (let x = 30; x < w - 30; x += 22 + r() * 30) { pts.push([x, 0]); if (r() < 0.45) { pts.push([x + 4, -5 - r() * 4], [x + 9, 0]); } else if (r() < 0.4) pts.push([x + 6, 3 + r() * 2], [x + 12, 0]); }
    pts.push([w - 22, 0], [w - 8, -7], [w, 10], [w, h - 18], [w - 6, h - 9], [w - 16, h]);
    for (let x = w - 34; x > 30; x -= 26 + r() * 40) { pts.push([x, h]); if (r() < 0.35) pts.push([x - 5, h - 4], [x - 10, h]); }
    pts.push([14, h], [0, h - 12]);
    const shape = () => poly(g, pts);
    shape();
    const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, o.top || 'rgba(44,24,17,0.96)'); bg.addColorStop(1, o.bottom || 'rgba(14,8,6,0.97)');
    g.fillStyle = bg; g.fill();
    g.save(); shape(); g.clip();
    // rust blooms and scratches
    for (let i = 0; i < w * h / 2600; i++) {
      const x = r() * w, y = r() * h, rr = 10 + r() * 40, gr = g.createRadialGradient(x, y, 0, x, y, rr);
      gr.addColorStop(0, `rgba(150,62,28,${(0.08 + r() * 0.1).toFixed(3)})`); gr.addColorStop(1, 'rgba(150,62,28,0)');
      g.fillStyle = gr; g.fillRect(x - rr, y - rr, rr * 2, rr * 2);
    }
    for (let i = 0; i < w / 14; i++) { const x = r() * w, y = r() * h, a = (r() - 0.5) * 0.6, l = 8 + r() * 30; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.strokeStyle = 'rgba(255,190,160,0.06)'; g.lineWidth = 1; g.stroke(); }
    // welded plate seams
    for (let x = 90 + r() * 80; x < w - 60; x += 120 + r() * 120) {
      const tilt = (r() - 0.5) * 10;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + tilt, h); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2; g.stroke();
      for (let y = 6; y < h; y += 5) { g.fillStyle = 'rgba(255,140,90,0.13)'; ell(g, x + tilt * y / h + 2, y, 2, 1.4); g.fill(); }
    }
    g.restore();
    shape(); g.lineJoin = 'bevel';
    g.lineWidth = 5; g.strokeStyle = '#140a07'; g.stroke();
    g.lineWidth = 2; g.strokeStyle = '#5a3020'; g.stroke();
    // ember-hot top edge, broken where the metal is torn
    g.save(); g.shadowColor = '#ff4b4b'; g.shadowBlur = 10; g.fillStyle = '#ff5a3a';
    for (let x = 24; x < w - 28;) { const seg = 30 + r() * 90; g.fillRect(x, 1, Math.min(seg, w - 28 - x), 2); x += seg + 8 + r() * 20; }
    if (o.bottomAccent) for (let x = 24; x < w - 28;) { const seg = 40 + r() * 100; g.fillRect(x, h - 3, Math.min(seg, w - 28 - x), 2); x += seg + 10 + r() * 20; }
    g.restore();
    // heavy bolts
    for (const [bx, by] of [[12, 13], [w - 13, 14], [13, h - 12], [w - 14, h - 13]]) {
      g.fillStyle = '#1a0e0a'; ell(g, bx, by, 4.5, 4.5); g.fill();
      g.fillStyle = '#4a2a1e'; ell(g, bx - 0.6, by - 0.6, 3.4, 3.4); g.fill();
      g.strokeStyle = 'rgba(255,110,80,0.35)'; g.lineWidth = 1; g.beginPath(); g.arc(bx, by, 3.4, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
    }
    return { titleCol: '#ff7a5a', line: 'rgba(255,75,75,0.25)', x: 24 };
  }

  const SKINS = [helios, cobalt, ashen];
  function chrome(f, w, h, o) {
    const key = [f, w | 0, h | 0, o.title || '', o.titleSize || 0, !!o.bottomAccent, o.top || '', o.bottom || ''].join('|');
    let c = cache.get(key);
    if (c) return c;
    c = document.createElement('canvas'); c.width = Math.ceil(w) + PAD * 2; c.height = Math.ceil(h) + PAD * 2;
    const g = c.getContext('2d'); g.translate(PAD, PAD);
    const m = SKINS[f](g, w, h, o);
    if (o.title) {
      text(g, o.title, m.x, 16, o.titleSize || 15, m.titleCol, { align: 'left', font: FT, weight: 700, spacing: 2 });
      g.strokeStyle = m.line; g.lineWidth = 1; g.beginPath(); g.moveTo(10, 29); g.lineTo(w - 10, 29); g.stroke();
    }
    if (cache.size > 120) cache.clear();
    cache.set(key, c);
    return c;
  }

  // live touches on top of the cached chrome
  function live(g, f, x, y, w, h, t) {
    if (f === 0) {
      A.glow(g, x + w / 2, y - 3, 46, '#ffb040', 0.28 + 0.14 * Math.sin(t * 2.2));
    } else if (f === 1) {
      const k = (t * 0.25) % 1.4 - 0.2, sx = x + 22 + k * (w - 30);
      if (k > 0 && k < 1) { const gr = g.createLinearGradient(sx - 60, 0, sx + 60, 0); gr.addColorStop(0, 'rgba(184,244,255,0)'); gr.addColorStop(0.5, 'rgba(220,250,255,0.9)'); gr.addColorStop(1, 'rgba(184,244,255,0)'); g.fillStyle = gr; g.fillRect(sx - 60, y, 120, 2); }
      if (Math.sin(t * 3 + w) > 0.2) { g.fillStyle = '#b8f4ff'; ell(g, x + w * 0.18, y + h - 12, 2.2, 2.2); g.fill(); }
    } else {
      for (let i = 0; i < 3; i++) { const ex = x + 30 + ((i * 0.37 + Math.floor(t * 1.3 + i) * 0.618) % 1) * (w - 60), fl = Math.max(0, Math.sin(t * 9 + i * 2)); A.glow(g, ex, y + 1, 14, '#ff5a2a', 0.5 * fl); }
    }
  }

  BB.wframes = {
    draw(g, f, x, y, w, h, o = {}) {
      const c = chrome(f, w, h, o);
      g.save(); g.globalAlpha *= o.alpha != null ? o.alpha : 1;
      g.drawImage(c, x - PAD, y - PAD);
      if (o.live !== false) live(g, f, x, y, w, h, o.t != null ? o.t : performance.now() / 1000);
      g.restore();
    },
  };
})();
