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
    // ---------------- base layouts: every base faces the enemy, like a real defended position ----------------
    // footprint radius of each structure in world units (the game draws 33 px per metre)
    const FOOT = { bunker: 78, tower: 46, gen: 70, depot: 110, turret: 52, bay: 190, ruin: 76, wreck: 66 };
    const structures = [], props = [];
    const angN = a => Math.atan2(Math.sin(a), Math.cos(a));
    const inside = (x, y, m = 70) => x > m && x < WW - m && y > m && y < WH - m;
    const roadClear = (n, x, y, rad) => n.adj.every(m => {
      const la = Math.atan2(m.y - n.y, m.x - n.x), dx = x - n.x, dy = y - n.y;
      const along = dx * Math.cos(la) + dy * Math.sin(la), perp = Math.abs(-dx * Math.sin(la) + dy * Math.cos(la));
      return along < 0 || perp > rad + 75;
    });
    const free = (x, y, rad) => inside(x, y) && structures.every(s => Math.hypot(s.x - x, s.y - y) > s.r + rad + 26) && props.every(p => Math.hypot(p.x - x, p.y - y) > rad + 50);
    // the way this base faces: away from its own side of the map, toward the enemy gates
    function frontOf(n) {
      const own = n.gate >= 0 ? nodes[n.gate] : gates.reduce((b, g, f) => Math.hypot(g.x - n.x, g.y - n.y) < Math.hypot(b.x - n.x, b.y - n.y) ? Object.assign({}, g, { f }) : b, Object.assign({}, gates[0], { f: 0 }));
      let vx = 0, vy = 0;
      gates.forEach((g, f) => { if (Math.hypot(g.x - own.x, g.y - own.y) < 1) return; const d = Math.hypot(g.x - n.x, g.y - n.y) || 1; vx += (g.x - n.x) / d / d; vy += (g.y - n.y) / d / d; });
      if (n.gate >= 0) { vx = WW / 2 - n.x; vy = WH / 2 - n.y; }
      return Math.atan2(vy, vx);
    }
    function place(n, type, a0, spread, d0, d1, extra = {}) {
      for (let k = 0; k < 24; k++) {
        const a = a0 + (r() - 0.5) * 2 * spread, d = d0 + r() * (d1 - d0), rad = FOOT[type];
        const x = n.x + Math.cos(a) * d, y = n.y + Math.sin(a) * d;
        if (!roadClear(n, x, y, rad * 0.8) || !free(x, y, rad)) continue;
        const s = Object.assign({ type, x, y, r: rad, node: n, flip: r() < 0.5, seed: (r() * 1e6) | 0 }, extra);
        structures.push(s); return s;
      }
      return null;
    }
    // broken wall line across the front, with gaps where the roads come in and where it has been blown apart
    function wallLine(n, front, R, half, keep) {
      const step = 105 / R;
      let run = 0;
      for (let t = front - half; t <= front + half; t += step * (0.9 + r() * 0.25)) {
        const x = n.x + Math.cos(t) * R, y = n.y + Math.sin(t) * R;
        if (!roadClear(n, x, y, 40) || !free(x, y, 30)) { run = 0; continue; }
        if (run >= 2) { run = 0; continue; }   // never more than two sections without a gap
        run++;
        if (r() > keep) { if (r() < 0.4) props.push({ type: 'trap', x, y, a: r() * 6, r: 22 }); continue; }
        props.push({ type: r() < 0.22 ? 'sandbag' : 'wall', x, y, a: t + Math.PI / 2 + (r() - 0.5) * 0.25, r: 44 });
      }
    }
    const names = NAMES.slice().sort(() => r() - 0.5);
    let li = 0;
    const maxD = Math.hypot(WW / 2, WH / 2);
    nodes.forEach((n, i) => {
      n.id = i;
      n.front = frontOf(n);
      const F = n.front;
      if (n.gate >= 0) {
        // warpgate compound: turrets and bunkers forward, production and power behind, a wall across the front
        n.buildings = [];
        place(n, 'turret', F + 0.75, 0.15, 300, 340); place(n, 'turret', F - 0.75, 0.15, 300, 340);
        place(n, 'bunker', F + 0.3, 0.2, 400, 450); place(n, 'bunker', F - 0.3, 0.2, 400, 450);
        place(n, 'bay', F + 1.9, 0.3, 330, 400); place(n, 'gen', F - 1.8, 0.3, 300, 360); place(n, 'gen', F - 2.4, 0.3, 330, 400);
        place(n, 'depot', F + 2.6, 0.3, 320, 400); place(n, 'tower', F + 1.3, 0.3, 380, 430);
        for (const s of structures) if (s.node === n) n.buildings.push(s);
        wallLine(n, F, 540, 1.15, 0.85);
        return;
      }
      n.letter = LETTERS[li]; n.name = names[li].toUpperCase(); li++;
      // contested ground in the middle of the map is more likely to be in ruins
      const ruinP = 0.1 + 0.3 * Math.max(0, 1 - Math.hypot(n.x - WW / 2, n.y - WH / 2) / (maxD * 0.6));
      const plan = [['bunker', F + 0.55, 0.35, 245, 320], ['bunker', F - 0.55, 0.35, 245, 320], ['turret', F, 0.6, 230, 290],
                    ['gen', F + Math.PI, 0.8, 215, 280], ['depot', F + Math.PI + (r() < 0.5 ? 0.9 : -0.9), 0.5, 230, 300],
                    ['tower', F + (r() < 0.5 ? 1.7 : -1.7), 0.3, 205, 260]];
      if (r() < 0.35) plan.splice(1, 1);           // not every base got its second bunker built
      if (r() < 0.25) plan.splice(plan.findIndex(p => p[0] === 'turret'), 1);
      for (const [type, a, s, d0, d1] of plan) {
        const ruined = type !== 'tower' && r() < ruinP;
        place(n, ruined ? 'ruin' : type, a, s, d0, d1, ruined ? { was: type } : {});
      }
      n.buildings = structures.filter(s => s.node === n);
      wallLine(n, F, 345 + r() * 30, 0.9 + r() * 0.5, 0.7);
      if (r() < 0.6) { const t = F + Math.PI + (r() - 0.5); props.push({ type: 'sandbag', x: n.x + Math.cos(t) * 190, y: n.y + Math.sin(t) * 190, a: t + Math.PI / 2, r: 44 }); }
      // spawn behind the capture zone, away from the front
      n.spawn = { x: n.x + Math.cos(F + Math.PI) * 110, y: n.y + Math.sin(F + Math.PI) * 110 };
    });
    // ---------------- the land between bases: chokepoints, wrecks, tank traps ----------------
    const rockList = [];
    const rockFree = (x, y, rad) => inside(x, y, 60) && nodes.every(n => Math.hypot(n.x - x, n.y - y) > (n.gate >= 0 ? 560 : 430) + rad) &&
      links.every(([i, j]) => segDist(x, y, nodes[i], nodes[j]) > 95 + rad) && rockList.every(q => Math.hypot(q[0] - x, q[1] - y) > q[2] + rad + 30) &&
      structures.every(s => Math.hypot(s.x - x, s.y - y) > s.r + rad + 30);
    for (const [i, j] of links) {
      const a = nodes[i], b = nodes[j], L = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, px = -uy, py = ux;
      // rock walls squeezing the road into a pass
      if (r() < 0.6) {
        const t = 0.35 + r() * 0.3, cx = a.x + (b.x - a.x) * t, cy = a.y + (b.y - a.y) * t;
        for (const side of [-1, 1]) {
          if (r() < 0.15) continue;
          for (let k = 0; k < 2 + (r() * 2 | 0); k++) {
            const rad = 55 + r() * 55, off = 150 + rad * 0.7 + r() * 50, along = (k - 1) * (rad * 1.3) + (r() - 0.5) * 40;
            const x = cx + px * side * off + ux * along, y = cy + py * side * off + uy * along;
            if (rockFree(x, y, rad)) rockList.push([x, y, rad]);
          }
        }
      }
      // no-man's land: burnt-out tanks beside the road, hedgehog tank traps
      if (r() < 0.45) {
        const t = 0.25 + r() * 0.5, side = r() < 0.5 ? -1 : 1, off = 110 + r() * 90;
        const x = a.x + (b.x - a.x) * t + px * side * off, y = a.y + (b.y - a.y) * t + py * side * off;
        if (rockFree(x, y, FOOT.wreck) && free(x, y, FOOT.wreck)) structures.push({ type: 'wreck', x, y, r: FOOT.wreck, node: null, flip: r() < 0.5 });
      }
      const traps = r() < 0.55 ? 2 + (r() * 4 | 0) : 0, tt = 0.3 + r() * 0.4, ts = r() < 0.5 ? -1 : 1;
      for (let k = 0; k < traps; k++) {
        const off = 95 + k * 38 + r() * 20, along = (r() - 0.5) * 90;
        const x = a.x + (b.x - a.x) * tt + px * ts * off + ux * along, y = a.y + (b.y - a.y) * tt + py * ts * off + uy * along;
        if (rockFree(x, y, 22) && free(x, y, 22)) props.push({ type: 'trap', x, y, a: r() * 6, r: 22 });
      }
    }
    // scattered rock outcrops everywhere else
    let tries = 0;
    while (rockList.length < 85 && tries++ < 4000) {
      const x = 80 + r() * (WW - 160), y = 80 + r() * (WH - 160), rad = 30 + r() * r() * 110;
      if (rockFree(x, y, rad)) rockList.push([x, y, rad]);
    }
    // ---------------- scenery: dead trees, alien growth, pipelines, power lines, wrecks, bones, tar pools ----------------
    const decor = [], pools = [];
    const sceneFree = (x, y, rad) => inside(x, y, 80) && nodes.every(n => Math.hypot(n.x - x, n.y - y) > (n.gate >= 0 ? 520 : 330) + rad * 0.6) &&
      links.every(([i, j]) => segDist(x, y, nodes[i], nodes[j]) > 70 + rad) && rockList.every(q => Math.hypot(q[0] - x, q[1] - y) > q[2] + rad + 10) &&
      structures.every(s => Math.hypot(s.x - x, s.y - y) > s.r + rad + 20) && props.every(p => Math.hypot(p.x - x, p.y - y) > rad + 40) &&
      decor.every(d => Math.hypot(d.x - x, d.y - y) > d.r + rad + 30) && pools.every(p => Math.hypot(p.x - x, p.y - y) > p.r + rad + 30);
    const want = [['hulk', 2, 140], ['bones', 2, 140], ['pylon', 9, 40], ['pipe', 6, 120], ['tree', 26, 30], ['plant', 18, 40], ['barrels', 8, 30], ['small', 22, 30]];
    for (const [type, count, rad] of want) {
      for (let k = 0, tries = 0; k < count && tries < 600; tries++) {
        let x, y;
        if (type === 'barrels' || type === 'pylon') {           // these line the roads
          const [i, j] = links[(r() * links.length) | 0], a = nodes[i], b = nodes[j], t = 0.2 + r() * 0.6, L = Math.hypot(b.x - a.x, b.y - a.y);
          const side = r() < 0.5 ? -1 : 1, off = type === 'pylon' ? 150 + r() * 40 : 100 + r() * 40;
          x = a.x + (b.x - a.x) * t - (b.y - a.y) / L * off * side; y = a.y + (b.y - a.y) * t + (b.x - a.x) / L * off * side;
        } else { x = 80 + r() * (WW - 160); y = 80 + r() * (WH - 160); }
        if (!sceneFree(x, y, rad)) continue;
        decor.push({ type, x, y, r: rad, flip: r() < 0.5, s: type === 'tree' || type === 'plant' ? 0.8 + r() * 0.45 : 1,
          block: type === 'hulk' ? 150 : type === 'pylon' ? 34 : type === 'bones' ? 0 : 0 });
        k++;
      }
    }
    for (let k = 0, tries = 0; k < 9 && tries < 500; tries++) {
      const x = 100 + r() * (WW - 200), y = 100 + r() * (WH - 200), rad = 50 + r() * 60;
      if (!sceneFree(x, y, rad)) continue;
      pools.push({ x, y, r: rad, kind: r() < 0.6 ? 'tar' : 'toxic', seed: (r() * 1e6) | 0 }); k++;
    }
    return { nf, seed, WW, WH, PW, PH, nodes, links, gates: nodes.slice(0, nf), facilities: nodes.slice(nf), structures, props, decor, pools,
      rocks: makeRocks(rockList, seed), center: { x: WW / 2, y: WH / 2 } };
  }

  // visual footprint radius (px) of each sculpted rock sprite at scale 1
  const ROCK_R = { boulder: 76, boulder2: 64, mesa: 132, mesa2: 150, spire: 72, crystal: 66, small: 40 };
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
      if (r() < 0.14) { const m = 2 + (r() * 4 | 0); for (let k = 0; k < m; k++) crystals.push([SX(x) + (r() - 0.5) * rad * 0.9, SY(y) - h + (r() - 0.3) * rad * TILT * 0.6, 0.5 + r() * 0.8, (r() - 0.5) * 0.7]); }
      const variant = rad >= 95 ? (r() < 0.5 ? 'mesa' : 'mesa2') : crystals.length ? 'crystal' : rad >= 58 ? ['boulder', 'boulder2', 'spire'][(r() * 3) | 0] : (r() < 0.6 ? 'small' : 'boulder2');
      const s = Math.max(0.6, Math.min(1.7, rad / ROCK_R[variant]));
      return { x, y, r: rad, h, top, cracks, crystals, variant, s, flip: r() < 0.5, col: ['#4a443d', '#463f39', '#4e4740', '#3f3b37', '#433a35'][i % 5] };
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
    biomes(g, r, C);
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
      // tyre ruts, gravel shoulders, potholes and cracks along the road
      g.lineCap = 'butt';
      path(); g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 34; g.stroke();
      path(); g.strokeStyle = '#38342f'; g.lineWidth = 26; g.stroke();
      path(); g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 12; g.stroke();
      g.setLineDash([24, 30]); path(); g.strokeStyle = 'rgba(220,190,120,0.16)'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
      const q = t => [(1 - t) * (1 - t) * SX(a.x) + 2 * (1 - t) * t * SX(mx) + t * t * SX(b.x), (1 - t) * (1 - t) * SY(a.y) + 2 * (1 - t) * t * SY(my) + t * t * SY(b.y)];
      for (let k = 0; k < 40; k++) {
        const t = r(), [x, y] = q(t), [x2, y2] = q(Math.min(1, t + 0.01)), ang = Math.atan2(y2 - y, x2 - x), side = r() < 0.5 ? -1 : 1;
        const ox = -Math.sin(ang) * side, oy = Math.cos(ang) * side;
        if (k < 26) { g.fillStyle = ['#4a453e', '#2a2723', '#57514a'][k % 3]; g.fillRect(x + ox * (30 + r() * 14), y + oy * (30 + r() * 14) * TILT, 2 + r() * 4, 2 + r() * 3); }
        else if (k < 34) { const pr = 4 + r() * 7; g.fillStyle = 'rgba(10,9,8,0.7)'; A.ell(g, x + ox * r() * 18, y + oy * r() * 12, pr, pr * TILT); g.fill(); g.strokeStyle = 'rgba(200,180,160,0.08)'; g.lineWidth = 1; g.stroke(); }
        else { let cx = x, cy = y; g.beginPath(); g.moveTo(cx, cy); for (let m = 0; m < 4; m++) { cx += (r() - 0.5) * 30; cy += (r() - 0.5) * 14; g.lineTo(cx, cy); } g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1; g.stroke(); }
      }
    }
    // tar pits and toxic pools: dark glossy surfaces with a crusted rim (their glow is drawn live)
    for (const p of C.pools) {
      const x = SX(p.x), y = SY(p.y), rr = p.r;
      g.save(); g.translate(x, y); g.scale(1, TILT);
      const rim = g.createRadialGradient(0, 0, rr * 0.7, 0, 0, rr * 1.35); rim.addColorStop(0, 'rgba(20,18,16,0.8)'); rim.addColorStop(1, 'rgba(20,18,16,0)');
      g.fillStyle = rim; g.beginPath(); g.arc(0, 0, rr * 1.35, 0, A.TAU); g.fill();
      g.beginPath(); for (let k = 0; k <= 24; k++) { const a = k / 24 * A.TAU, d = rr * (0.85 + 0.15 * Math.sin(a * 3 + p.seed) + 0.06 * Math.sin(a * 7)); k ? g.lineTo(Math.cos(a) * d, Math.sin(a) * d) : g.moveTo(Math.cos(a) * d, Math.sin(a) * d); }
      const body = g.createRadialGradient(-rr * 0.3, -rr * 0.3, 0, 0, 0, rr);
      if (p.kind === 'tar') { body.addColorStop(0, '#24262a'); body.addColorStop(1, '#08090a'); } else { body.addColorStop(0, '#2a4a22'); body.addColorStop(1, '#0c1a0a'); }
      g.fillStyle = body; g.fill(); g.strokeStyle = p.kind === 'tar' ? 'rgba(90,80,70,0.5)' : 'rgba(140,200,60,0.35)'; g.lineWidth = 3; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.10)'; A.ell(g, -rr * 0.25, -rr * 0.3, rr * 0.35, rr * 0.12); g.fill();
      g.restore();
    }
    // dead scrub: tufts of dry grass across open ground
    for (let i = 0; i < 1400; i++) {
      const x = r() * PW, y = TOP + r() * (PH - TOP);
      if (C.nodes.some(nd => Math.abs(SX(nd.x) - x) < 200 && Math.abs(SY(nd.y) - y) < 120)) continue;
      const n = 4 + (r() * 6 | 0), col = ['rgba(70,64,48,0.8)', 'rgba(52,48,38,0.8)', 'rgba(90,80,58,0.7)'][i % 3];
      g.strokeStyle = col; g.lineWidth = 1;
      for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (r() - 0.5) * 1.6, l = 3 + r() * 6; g.beginPath(); g.moveTo(x + (r() - 0.5) * 4, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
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
    // scorched earth and rubble around ruins and burnt-out wrecks
    for (const s of C.structures) {
      if (s.type !== 'ruin' && s.type !== 'wreck') continue;
      const x = SX(s.x), y = SY(s.y), rad = s.r * 1.6;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(8,6,5,0.75)'); gr.addColorStop(0.6, 'rgba(16,13,11,0.45)'); gr.addColorStop(1, 'rgba(16,13,11,0)');
      g.save(); g.translate(x, y); g.scale(1, TILT); g.translate(-x, -y); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, A.TAU); g.fill(); g.restore();
      for (let i = 0; i < 40; i++) { const a = r() * A.TAU, d = r() * rad; g.fillStyle = ['#2a2622', '#4a4540', '#1a1614', '#5a5048'][i % 4]; g.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * TILT, 1.5 + r() * 4, 1.5 + r() * 3); }
    }
    // bases
    C.nodes.forEach(nd => {
      if (nd.gate >= 0) platform(g, SX(nd.x), SY(nd.y), 260, A.F[nd.gate].color, r, true);
      else platform(g, SX(nd.x), SY(nd.y), 150, '#8b9aa8', r, false);
    });
  }

  // terrain zones painted under everything: wind-rippled ash dunes, rust sand, cracked salt flats, columnar basalt
  function biomes(g, r, C) {
    for (let i = 0; i < 34; i++) {
      const cx = r() * PW, cy = TOP + r() * (PH - TOP), R = 220 + r() * 420, kind = i % 4;
      const tone = ['#4a4640', '#4a3226', '#6a665e', '#1c1b1a'][kind];
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, R);
      gr.addColorStop(0, A.rgba(tone, kind === 2 ? 0.35 : 0.45)); gr.addColorStop(1, A.rgba(tone, 0));
      g.save(); g.translate(cx, cy); g.scale(1, TILT); g.translate(-cx, -cy); g.fillStyle = gr; g.fillRect(cx - R, cy - R, R * 2, R * 2); g.restore();
      const fade = (x, y) => Math.max(0, 1 - Math.hypot(x - cx, (y - cy) / TILT) / R);
      if (kind <= 1) {                       // ripples: gentle parallel waves
        const ang = r() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
        for (let k = -R; k < R; k += 9 + r() * 5) {
          g.beginPath(); let started = false;
          for (let t = -R; t <= R; t += 14) {
            const lx = t, ly = k + Math.sin(t * 0.02 + k) * 6, x = cx + lx * ca - ly * sa, y = cy + (lx * sa + ly * ca) * TILT, f = fade(x, y);
            if (f <= 0.05) { started = false; continue; }
            started ? g.lineTo(x, y) : (g.moveTo(x, y), started = true);
          }
          g.strokeStyle = kind ? 'rgba(120,80,60,0.16)' : 'rgba(180,170,155,0.10)'; g.lineWidth = 1.5; g.stroke();
          g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1; g.translate(0, 2); g.stroke(); g.translate(0, -2);
        }
      } else {                                // polygon crack networks (salt flat / basalt columns)
        const cell = kind === 2 ? 34 : 24;
        for (let gx = cx - R; gx < cx + R; gx += cell) for (let gy = cy - R * TILT; gy < cy + R * TILT; gy += cell * TILT) {
          const f = fade(gx, gy); if (f < 0.1) continue;
          const x = gx + (r() - 0.5) * cell * 0.5, y = gy + (r() - 0.5) * cell * 0.3;
          g.strokeStyle = kind === 2 ? `rgba(30,28,24,${0.35 * f})` : `rgba(0,0,0,${0.45 * f})`; g.lineWidth = 1;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + cell * (0.8 + r() * 0.4), y + (r() - 0.5) * 6); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y + cell * TILT * (0.8 + r() * 0.4)); g.stroke();
          if (kind === 2 && r() < 0.3) { g.fillStyle = `rgba(220,215,200,${0.06 * f})`; g.fillRect(x + 3, y + 2, cell * 0.6, cell * TILT * 0.5); }
        }
      }
    }
  }
  function crater(g, x, y, rad, r) {
    // ejecta rays thrown out by the impact
    for (let i = 0; i < 9; i++) { const a = r() * A.TAU, l = rad * (1.3 + r() * 0.9); g.strokeStyle = 'rgba(15,13,11,0.22)'; g.lineWidth = 2 + r() * 4; g.beginPath(); g.moveTo(x + Math.cos(a) * rad * 0.8, y + Math.sin(a) * rad * 0.8 * TILT); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l * TILT); g.stroke(); }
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
