// VOIDFRONT continent: a large battlefield of named facilities joined by a lattice of roads, generated from a seed.
// World units are ground units; the oblique camera squashes y by TILT. "Pixel space" is the pre-rendered ground canvas.
(function () {
  const A = BB.wart, TILT = A.TILT;
  const WW = 4800, WH = 2800, TOP = 90;
  const PW = WW, PH = Math.ceil(TOP + WH * TILT + 50);
  const SX = x => x, SY = y => TOP + y * TILT;
  const depth = () => 1;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRST'.split('');
  const NAMES = ['Kessler Array', 'Tarsis Ridge', 'Helix Spire', 'Obsidian Gate', 'Cinder Works', 'Vanta Station', 'Halcyon Relay', "Rook's Crossing",
    'Meridian Labs', 'Ashfall Quarry', 'Talon Outpost', 'Breaker Yard', 'Sable Point', 'Crucible', 'Ember Fields', 'Lumen Tower', 'Gravewell', 'Nadir Depot', 'Quill Station', 'Harrow Base'];

  const segDist = (px, py, a, b) => {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
    const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2));
    return Math.hypot(px - a.x - t * dx, py - a.y - t * dy);
  };

  // ---------------- generation ----------------
  function continent(nf, seed) {
    const r = A.rng(seed * 7919 + 13);
    const gates = nf === 3
      ? [{ x: 420, y: 520 }, { x: 4380, y: 520 }, { x: 2400, y: 2480 }]
      : [{ x: 300, y: 1400 }, { x: 4500, y: 1400 }];
    const nodes = gates.map((g, f) => ({ x: g.x, y: g.y, gate: f, name: A.F[f].short + ' WARPGATE' }));
    // facilities on a jittered grid, kept away from warpgates
    const cols = 5, rows = 3, x0 = 900, x1 = 3900, y0 = 520, y1 = 2280;
    for (let c = 0; c < cols; c++) for (let w = 0; w < rows; w++) {
      const x = x0 + (x1 - x0) * c / (cols - 1) + (r() - 0.5) * 300 + (w % 2 ? 120 : -120);
      const y = y0 + (y1 - y0) * w / (rows - 1) + (r() - 0.5) * 260;
      if (gates.some(g => Math.hypot(g.x - x, g.y - y) < 750)) continue;
      nodes.push({ x, y, gate: -1 });
    }
    // lattice: relative neighbourhood graph (planar, connected, no long criss-crossing links)
    const links = [];
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y);
      let ok = d < 1500;
      for (let k = 0; ok && k < nodes.length; k++) {
        if (k === i || k === j) continue;
        if (Math.max(Math.hypot(nodes[i].x - nodes[k].x, nodes[i].y - nodes[k].y), Math.hypot(nodes[j].x - nodes[k].x, nodes[j].y - nodes[k].y)) < d * 0.97) ok = false;
      }
      if (ok) links.push([i, j]);
    }
    nodes.forEach(n => n.adj = []);
    for (const [i, j] of links) { nodes[i].adj.push(nodes[j]); nodes[j].adj.push(nodes[i]); }
    // names, letters, structures
    const names = NAMES.slice().sort(() => r() - 0.5);
    let li = 0;
    nodes.forEach((n, i) => {
      n.id = i;
      if (n.gate >= 0) return;
      n.letter = LETTERS[li]; n.name = names[li].toUpperCase(); li++;
      n.buildings = [];
      const linkAngles = n.adj.map(m => Math.atan2(m.y - n.y, m.x - n.x));
      const types = ['bunker', 'tower', 'gen', 'depot', 'bunker'];
      let tries = 0;
      while (n.buildings.length < 4 && tries++ < 60) {
        const a = r() * Math.PI * 2;
        if (linkAngles.some(la => Math.abs(Math.atan2(Math.sin(a - la), Math.cos(a - la))) < 0.55)) continue; // keep the roads open
        if (n.buildings.some(b => Math.abs(Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a))) < 0.9)) continue;
        const d = 175 + r() * 40, type = types[n.buildings.length];
        n.buildings.push({ a, x: n.x + Math.cos(a) * d, y: n.y + Math.sin(a) * d, type, r: type === 'tower' ? 26 : type === 'gen' ? 36 : 44, seed: (r() * 1e6) | 0 });
      }
      n.spawn = { x: n.x + Math.cos(n.buildings[0] ? n.buildings[0].a : 0) * 110, y: n.y + Math.sin(n.buildings[0] ? n.buildings[0].a : 0) * 110 };
    });
    // rock formations away from roads, bases and gates
    const rockList = [];
    let tries = 0;
    while (rockList.length < 70 && tries++ < 3000) {
      const x = 80 + r() * (WW - 160), y = 80 + r() * (WH - 160), rad = 30 + r() * r() * 110;
      if (nodes.some(n => Math.hypot(n.x - x, n.y - y) < (n.gate >= 0 ? 480 : 330) + rad)) continue;
      if (links.some(([i, j]) => segDist(x, y, nodes[i], nodes[j]) < 120 + rad)) continue;
      if (rockList.some(q => Math.hypot(q[0] - x, q[1] - y) < q[2] + rad + 40)) continue;
      rockList.push([x, y, rad]);
    }
    return { nf, seed, WW, WH, PW, PH, nodes, links, gates: nodes.slice(0, nf), facilities: nodes.slice(nf), rocks: makeRocks(rockList, seed), center: { x: WW / 2, y: WH / 2 } };
  }

  function makeRocks(list, seed) {
    const r = A.rng(seed);
    return list.map(([x, y, rad], i) => {
      const n = 7 + (r() * 4 | 0), top = [], h = 12 + rad * 0.3 + r() * 14;
      for (let k = 0; k < n; k++) {
        const a = (k + (r() - 0.5) * 0.5) / n * A.TAU, rr = rad * (0.62 + r() * 0.5);
        top.push([SX(x + Math.cos(a) * rr), SY(y + Math.sin(a) * rr) - h]);
      }
      const cracks = [];
      for (let k = 0; k < 2 + rad / 30; k++) { const cx = SX(x) + (r() - 0.5) * rad, cy = SY(y) - h + (r() - 0.5) * rad * TILT * 0.8; cracks.push([cx, cy, cx + (r() - 0.5) * 24, cy + (r() - 0.5) * 10, cx + (r() - 0.5) * 40, cy + (r() - 0.5) * 14]); }
      const crystals = [];
      if (r() < 0.3) { const m = 2 + (r() * 4 | 0); for (let k = 0; k < m; k++) crystals.push([SX(x) + (r() - 0.5) * rad * 0.9, SY(y) - h + (r() - 0.3) * rad * TILT * 0.6, 0.5 + r() * 0.8, (r() - 0.5) * 0.7]); }
      return { x, y, r: rad, h, top, cracks, crystals, col: ['#4a443d', '#463f39', '#4e4740', '#3f3b37', '#433a35'][i % 5] };
    });
  }

  // ---------------- ground painting ----------------
  function noiseLayer(g, r, cw, ch, palette, alpha) {
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const x = c.getContext('2d');
    for (let i = 0; i < cw; i++) for (let j = 0; j < ch; j++) { x.fillStyle = palette[(r() * palette.length) | 0]; x.fillRect(i, j, 1, 1); }
    g.save(); g.globalAlpha = alpha; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, PW, PH); g.restore();
  }

  function paintGround(cv, C) {
    cv.width = PW; cv.height = PH;
    const g = cv.getContext('2d'), r = A.rng(C.seed * 31 + 7);
    g.fillStyle = '#26231f'; g.fillRect(0, 0, PW, PH);
    // terrain colour at three scales: basalt, ash, rust, pale dust
    noiseLayer(g, r, 34, 13, ['#2b2723', '#201e1c', '#3a2b22', '#3b3833', '#2f2c28', '#252a2e'], 1);
    noiseLayer(g, r, 120, 44, ['#2e2a26', '#1d1b19', '#3d2e24', '#45413b', '#2a2d31'], 0.45);
    noiseLayer(g, r, 480, 175, ['#34302b', '#1f1d1b', '#3a332c', '#2b2825'], 0.25);
    // void fissures: glowing cracks in the crust
    for (let i = 0; i < 7; i++) {
      let x = r() * PW, y = TOP + r() * (PH - TOP), a = r() * Math.PI * 2;
      const pts = [[x, y]];
      for (let k = 0; k < 18; k++) { a += (r() - 0.5) * 0.8; x += Math.cos(a) * 28; y += Math.sin(a) * 28 * TILT; pts.push([x, y]); }
      if (C.nodes.some(n => pts.some(p => Math.hypot(p[0] - SX(n.x), p[1] - SY(n.y)) < 260))) continue;
      g.lineCap = 'round'; g.lineJoin = 'round';
      const path = () => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); };
      path(); g.strokeStyle = 'rgba(8,4,14,0.9)'; g.lineWidth = 9; g.stroke();
      g.save(); g.globalCompositeOperation = 'lighter';
      path(); g.strokeStyle = 'rgba(150,80,255,0.25)'; g.lineWidth = 16; g.stroke();
      path(); g.strokeStyle = 'rgba(200,150,255,0.8)'; g.lineWidth = 2; g.stroke();
      g.restore();
    }
    // roads along the lattice
    for (const [i, j] of C.links) {
      const a = C.nodes[i], b = C.nodes[j];
      const mx = (a.x + b.x) / 2 + (r() - 0.5) * 80, my = (a.y + b.y) / 2 + (r() - 0.5) * 80;
      const path = () => { g.beginPath(); g.moveTo(SX(a.x), SY(a.y)); g.quadraticCurveTo(SX(mx), SY(my), SX(b.x), SY(b.y)); };
      g.lineCap = 'round';
      path(); g.strokeStyle = 'rgba(10,9,8,0.35)'; g.lineWidth = 78; g.stroke();
      path(); g.strokeStyle = '#3a3631'; g.lineWidth = 58; g.stroke();
      path(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 46; g.stroke();
      g.setLineDash([2, 7]); path(); g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 30; g.stroke();
      g.setLineDash([24, 30]); path(); g.strokeStyle = 'rgba(220,190,120,0.18)'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    }
    // grit
    const n = (PW * PH) / 200;
    for (let i = 0; i < n; i++) {
      const x = r() * PW, y = TOP - 20 + r() * (PH - TOP + 20), lt = r() < 0.45;
      g.fillStyle = lt ? `rgba(210,190,165,${0.04 + r() * 0.07})` : `rgba(0,0,0,${0.08 + r() * 0.14})`;
      g.fillRect(x, y, 1 + r() * 2.4, 1 + r() * 1.4);
    }
    // cracks
    for (let i = 0; i < 260; i++) {
      let x = r() * PW, y = TOP + r() * (PH - TOP), a = r() * A.TAU;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5 + (r() * 10 | 0); k++) { a += (r() - 0.5) * 1.2; x += Math.cos(a) * (8 + r() * 16); y += Math.sin(a) * (8 + r() * 16) * TILT; g.lineTo(x, y); }
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1.2; g.stroke();
    }
    const clear = (x, y, d) => !C.nodes.some(nd => Math.hypot(SX(nd.x) - x, SY(nd.y) - y) < d);
    for (let i = 0; i < 140; i++) { const x = r() * PW, y = TOP + 20 + r() * (PH - TOP - 20); if (clear(x, y, 230)) crater(g, x, y, 12 + r() * r() * 70, r); }
    // pebbles
    for (let i = 0; i < 2600; i++) {
      const x = r() * PW, y = TOP + r() * (PH - TOP), s = 1.4 + r() * 4;
      g.fillStyle = 'rgba(0,0,0,0.35)'; A.ell(g, x + 1.5, y + 1, s, s * 0.6); g.fill();
      g.fillStyle = ['#4d4741', '#57514a', '#3e3a36', '#4a3d33'][i % 4]; A.ell(g, x, y, s, s * 0.6); g.fill();
      g.fillStyle = 'rgba(255,240,220,0.16)'; A.ell(g, x - s * 0.3, y - s * 0.2, s * 0.4, s * 0.2); g.fill();
    }
    // battlefield debris: burned hulls, crates, plating, cables
    for (let i = 0; i < 60; i++) {
      const x = r() * PW, y = TOP + 30 + r() * (PH - TOP - 40);
      if (!clear(x, y, 280)) continue;
      const k = r();
      if (k < 0.4) wreck(g, x, y, 0.7 + r() * 0.6, r);
      else if (k < 0.7) crates(g, x, y, r);
      else plating(g, x, y, r);
    }
    // soft edges so the continent sits in space when seen from far away
    const edge = (x0, y0, x1, y1, c0, c1) => { const e = g.createLinearGradient(x0, y0, x1, y1); e.addColorStop(0, c0); e.addColorStop(1, c1); return e; };
    g.fillStyle = edge(0, 0, 0, TOP + 40, 'rgba(5,6,10,1)', 'rgba(5,6,10,0)'); g.fillRect(0, 0, PW, TOP + 40);
    g.fillStyle = edge(0, PH - 70, 0, PH, 'rgba(5,6,10,0)', 'rgba(5,6,10,1)'); g.fillRect(0, PH - 70, PW, 70);
    // bases
    C.nodes.forEach(nd => {
      if (nd.gate >= 0) platform(g, SX(nd.x), SY(nd.y), 260, A.F[nd.gate].color, r, true);
      else platform(g, SX(nd.x), SY(nd.y), 150, '#8b9aa8', r, false);
    });
  }

  function crater(g, x, y, rad, r) {
    const gr = g.createRadialGradient(x, y - rad * 0.1, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(8,7,6,0.7)'); gr.addColorStop(0.7, 'rgba(20,18,16,0.5)'); gr.addColorStop(1, 'rgba(20,18,16,0)');
    g.save(); g.translate(x, y); g.scale(1, TILT); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad, 0, A.TAU); g.fill();
    g.strokeStyle = 'rgba(210,190,170,0.12)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, rad * 0.82, 0.2, Math.PI - 0.2); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, rad * 0.82, Math.PI + 0.2, -0.2); g.stroke();
    g.restore();
  }
  function wreck(g, x, y, s, r) {
    const a = r() * Math.PI;
    g.save(); g.translate(x, y); g.scale(s, s * TILT); g.rotate(a);
    g.fillStyle = 'rgba(0,0,0,0.45)'; A.rr(g, -36, -20, 80, 48, 6); g.fill();
    g.fillStyle = '#26221f'; A.rr(g, -40, -24, 80, 48, 6); g.fill();
    g.fillStyle = '#1a1715'; g.fillRect(-42, -28, 84, 9); g.fillRect(-42, 19, 84, 9);
    g.fillStyle = '#3b2a20'; A.rr(g, -18, -14, 36, 28, 5); g.fill();
    g.strokeStyle = '#4e3626'; g.lineWidth = 3; g.beginPath(); g.moveTo(10, 0); g.lineTo(58, -6); g.stroke();
    for (let i = 0; i < 6; i++) { g.fillStyle = `rgba(120,70,40,${0.2 + r() * 0.3})`; A.ell(g, (r() - 0.5) * 70, (r() - 0.5) * 40, 3 + r() * 6, 2 + r() * 4); g.fill(); }
    g.restore();
    const gr = g.createRadialGradient(x, y, 0, x, y, 70 * s); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.save(); g.translate(x, y); g.scale(1, TILT); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 70 * s, 0, A.TAU); g.fill(); g.restore();
  }
  function crates(g, x, y, r) {
    for (let i = 0; i < 3 + (r() * 4 | 0); i++) {
      const cx = x + (r() - 0.5) * 50, cy = y + (r() - 0.5) * 24, w = 12 + r() * 8, h = 9 + r() * 6;
      g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(cx + 3, cy + 3, w, h * 0.6);
      g.fillStyle = ['#4a4232', '#3c4036', '#4d3a2a'][i % 3]; g.fillRect(cx, cy - h, w, h);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(cx, cy - h, w, 3);
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.strokeRect(cx + 0.5, cy - h + 0.5, w - 1, h - 1);
      g.beginPath(); g.moveTo(cx, cy - h); g.lineTo(cx + w, cy); g.stroke();
    }
  }
  function plating(g, x, y, r) {
    g.save(); g.translate(x, y); g.scale(1, TILT); g.rotate(r() * Math.PI);
    g.fillStyle = '#34383d'; g.fillRect(-30, -20, 60, 40);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.strokeRect(-30, -20, 60, 40); g.beginPath(); g.moveTo(0, -20); g.lineTo(0, 20); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(-28, -18, 26, 4);
    g.strokeStyle = '#191b1e'; g.lineWidth = 4; g.beginPath(); g.moveTo(30, 5); g.bezierCurveTo(60, 20, 70, -20, 100, 0); g.stroke();
    g.restore();
  }

  // octagonal metal plating with seams and lights
  function platform(g, x, y, rad, col, r, base) {
    const oct = k => Array.from({ length: 8 }, (_, i) => { const a = i * A.TAU / 8 + Math.PI / 8; return [x + Math.cos(a) * rad * k, y + Math.sin(a) * rad * k * TILT]; });
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)'; A.poly(g, oct(1.08).map(([a, b]) => [a + 6, b + 8])); g.fill();
    const gr = g.createLinearGradient(0, y - rad * TILT, 0, y + rad * TILT);
    gr.addColorStop(0, '#474d54'); gr.addColorStop(1, '#24282d');
    g.fillStyle = gr; A.poly(g, oct(1)); g.fill();
    g.strokeStyle = '#121417'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; A.poly(g, oct(0.94)); g.stroke();
    g.save(); A.poly(g, oct(1)); g.clip();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
    const step = base ? 46 : 38;
    for (let k = -rad; k <= rad; k += step) { g.beginPath(); g.moveTo(x + k, y - rad); g.lineTo(x + k, y + rad); g.stroke(); }
    for (let k = -rad; k <= rad; k += step) { g.beginPath(); g.moveTo(x - rad, y + k * TILT); g.lineTo(x + rad, y + k * TILT); g.stroke(); }
    for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.1})`; A.ell(g, x + (r() - 0.5) * rad * 2, y + (r() - 0.5) * rad * 2 * TILT, 4 + r() * 18, (4 + r() * 18) * TILT); g.fill(); }
    for (let i = 0; i < 30; i++) { g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(x + (r() - 0.5) * rad * 1.6, y + (r() - 0.5) * rad * 1.6 * TILT, 2, 2); }
    g.restore();
    // hazard stripes ring
    g.save(); A.poly(g, oct(1)); A.poly(g, oct(base ? 0.86 : 0.9)); g.clip('evenodd');
    for (let k = -rad * 2; k < rad * 2; k += 22) { g.fillStyle = base ? 'rgba(230,180,40,0.35)' : 'rgba(230,180,40,0.18)'; A.poly(g, [[x + k, y - rad], [x + k + 10, y - rad], [x + k + 10 + rad, y + rad], [x + k + rad, y + rad]]); g.fill(); }
    g.restore();
    oct(0.97).forEach(([a, b]) => { g.fillStyle = A.rgba(col, 0.9); A.ell(g, a, b, 3, 2); g.fill(); });
    g.restore();
    oct(0.97).forEach(([a, b]) => A.glow(g, a, b, 12, col, 0.55));
  }

  // scorch decal stamped onto the ground canvas when something explodes
  function scorch(cv, x, y, rad, a = 0.6) {
    const g = cv.getContext('2d'), sx = SX(x), sy = SY(y);
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, rad);
    gr.addColorStop(0, `rgba(6,5,4,${a})`); gr.addColorStop(0.6, `rgba(14,12,10,${a * 0.5})`); gr.addColorStop(1, 'rgba(14,12,10,0)');
    g.save(); g.translate(sx, sy); g.scale(1, TILT); g.translate(-sx, -sy);
    g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, rad, 0, A.TAU); g.fill(); g.restore();
  }

  BB.world = { WW, WH, PW, PH, TOP, Y0: TOP, SX, SY, depth, TILT, LETTERS, continent, makeRocks, paintGround, scorch, crater, segDist };
})();
