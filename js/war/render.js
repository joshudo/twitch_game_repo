// VOIDFRONT renderer: camera-driven continent view (depth-sorted, culled), lighting, overhead labels and the tactical HUD.
(function () {
  const A = BB.wart, W = BB.world, fx = BB.wfx, G = BB.war, F = A.F, cfg = BB.cfg, cam = BB.cam, TAU = Math.PI * 2;
  const SX = W.SX, SY = W.SY, TILT = W.TILT, FT = A.FT, FU = A.FU;
  const WCOL = ['#ffc46a', '#5fe8ff', '#ff7a5a'];
  const VW = 1920, VH = 1080, US = 1.32; // unit draw scale in pixel space
  const VEH = { tank: 1, air: 1, walker: 1 };
  const SP = BB.sprites;
  const T = BB.t, LANG = BB.lang;   // screen language (js/war/i18n.js)

  const ground = document.createElement('canvas');
  const mini = document.createElement('canvas'); mini.width = 420; mini.height = Math.round(420 * (W.WH * TILT) / W.WW);
  function regen() {
    W.paintGround(ground, G.cont); fx.ground = ground;
    const m = mini.getContext('2d');
    m.drawImage(ground, 0, W.TOP, W.PW, W.WH * TILT, 0, 0, mini.width, mini.height);
    m.fillStyle = 'rgba(0,10,20,0.35)'; m.fillRect(0, 0, mini.width, mini.height);
    for (const r of G.rocks) { m.fillStyle = '#3d3934'; A.ell(m, r.x / W.WW * mini.width, r.y / W.WH * mini.height, r.r / W.WW * mini.width + 1, r.r / W.WH * mini.height + 1); m.fill(); }
  }
  G.onReset = regen; regen();

  const mm = s => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
  const GLYPHS = '#%&/\\<>01ABCDEFXZ=+';
  function decode(s, k, t) {
    const n = Math.floor(s.length * Math.min(1, k));
    let o = s.slice(0, n);
    for (let i = n; i < s.length; i++) o += s[i] === ' ' ? ' ' : GLYPHS[(Math.floor(t * 30) + i * 7) % GLYPHS.length];
    return o;
  }
  const scr = (wx, wy, z = 0) => cam.toScreen(SX(wx), SY(wy) - z);

  // ---------------- world layer (pixel space, under the camera transform) ----------------
  function drawLattice(g) {
    g.save(); g.lineCap = 'round';
    for (const [i, j] of G.cont.links) {
      const a = G.nodes[i], b = G.nodes[j], d = Math.hypot(b.x - a.x, b.y - a.y);
      // stop the line at the edge of each base so it never cuts across the plating
      const ta = (a.gate >= 0 ? 280 : 170) / d, tb = 1 - (b.gate >= 0 ? 280 : 170) / d;
      if (tb <= ta) continue;
      const x1 = SX(a.x + (b.x - a.x) * ta), y1 = SY(a.y + (b.y - a.y) * ta), x2 = SX(a.x + (b.x - a.x) * tb), y2 = SY(a.y + (b.y - a.y) * tb);
      const oa = a.owner, ob = b.owner;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2);
      if (oa >= 0 && oa === ob) { g.strokeStyle = A.rgba(F[oa].color, 0.16); g.lineWidth = 4; g.setLineDash([]); g.stroke(); }
      else if (oa >= 0 || ob >= 0) {
        // a front line: one end held, the other open or enemy
        g.strokeStyle = 'rgba(255,230,180,0.5)'; g.lineWidth = 3; g.setLineDash([16, 14]); g.lineDashOffset = -G.t * 40; g.stroke();
      } else { g.strokeStyle = 'rgba(160,170,180,0.15)'; g.lineWidth = 2; g.setLineDash([6, 10]); g.stroke(); }
    }
    g.setLineDash([]); g.restore();
  }
  function drawPointRings(g) {
    for (const p of G.points) {
      const x = SX(p.x), y = SY(p.y), rx = G.POINT_R, ry = G.POINT_R * TILT;
      const own = p.owner >= 0 ? F[p.owner].color : A.NEUTRAL;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = A.rgba(own, p.owner >= 0 ? 0.07 : 0.03); A.ell(g, x, y, rx, ry); g.fill();
      g.strokeStyle = A.rgba(own, 0.45); g.lineWidth = 2; g.setLineDash([10, 8]); g.lineDashOffset = -G.t * 20; A.ell(g, x, y, rx, ry); g.stroke(); g.setLineDash([]);
      if (p.capF >= 0 && p.prog > 0 && p.prog < 1) { g.strokeStyle = A.rgba(F[p.capF].color, 0.95); g.lineWidth = 5; g.beginPath(); g.ellipse(x, y, rx + 6, ry + 4, 0, -Math.PI / 2, -Math.PI / 2 + p.prog * TAU); g.stroke(); }
      if (p.contested) { g.strokeStyle = `rgba(255,255,255,${0.35 + 0.35 * Math.sin(G.t * 12)})`; g.lineWidth = 3; A.ell(g, x, y, rx + 10, ry + 7); g.stroke(); }
      g.restore();
    }
  }
  function drawStrikeMarks(g) {
    for (const s of G.strikes) {
      if (s.done) continue;
      const k = s.t / s.delay, x = SX(s.x), y = SY(s.y), col = F[s.f].light, rad = s.rad * (1.3 - 0.5 * k);
      g.save(); g.globalCompositeOperation = 'lighter';
      const blink = 0.5 + 0.5 * Math.sin(G.t * (10 + k * 30));
      g.strokeStyle = A.rgba('#ff4040', 0.5 + 0.4 * blink); g.lineWidth = 2.5; A.ell(g, x, y, rad, rad * TILT); g.stroke();
      g.strokeStyle = A.rgba(col, 0.8); g.lineWidth = 2;
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4 + G.t * 2; g.beginPath(); g.ellipse(x, y, rad * 0.7, rad * 0.7 * TILT, 0, a, a + 0.9); g.stroke(); }
      if (s.big) { g.setLineDash([6, 10]); g.strokeStyle = A.rgba('#ff5050', 0.6 * blink); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, y - 900); g.lineTo(x, y); g.stroke(); g.setLineDash([]); }
      g.restore();
    }
    for (const b of G.barrages) { const k = b.t / b.dur, sx = cam.x - VW / cam.z + k * (2 * VW / cam.z); g.fillStyle = 'rgba(0,0,0,0.22)'; A.ell(g, sx, cam.y, 600, 110); g.fill(); }
  }
  function drawCorpses(g, v) {
    const list = G.corpses;
    for (let i = list.length - 1; i >= 0; i--) {
      const c = list[i], age = G.t - c.t;
      if (age > 30 || age < 0) { list.splice(i, 1); continue; }
      const x = SX(c.x), y = SY(c.y);
      if (x < v.x0 || x > v.x1 || y < v.y0 || y > v.y1) continue;
      const alpha = Math.min(1, (30 - age) / 6) * 0.9;
      if (!SP.draw(g, `${c.cls}_${F[c.f].key}`, 'die', Math.min(5, age / 0.5 * 5), c.aim, x, y, US, { alpha }))
        A.unit(g, x, y, US, c.f, c.cls, { aim: c.aim, fall: Math.min(1, age / 0.5), alpha });
    }
  }
  function drawUnit(g, u) {
    const x = SX(u.x), y = SY(u.y);
    if (!u.alive || u.inPod) return;
    // team colour on the ground under every soldier, so a crowd reads amber vs. cyan at stream resolution
    if (u.kind === 'inf') {
      A.glow(g, x, y, 26 * US, F[u.f].color, 0.5, TILT);
      g.fillStyle = A.rgba(F[u.f].color, 0.22); A.ell(g, x, y, 13 * US, 5.5 * US); g.fill();
      g.strokeStyle = A.rgba(F[u.f].color, u.owner ? 0.95 : 0.5); g.lineWidth = u.owner ? 2 : 1.2; A.ell(g, x, y, 15 * US, 6 * US); g.stroke();
    }
    if (u.kind === 'walker') {
      g.strokeStyle = A.rgba(F[u.f].color, 0.8); g.lineWidth = 2; A.ell(g, x, y, 110, 40); g.stroke();
      const key = 'walker_' + F[u.f].key, shooting = u.muzzle > 0.05;
      if (!SP.draw(g, key, shooting ? 'shoot' : 'walk', shooting ? (1 - u.muzzle) * 2 : u.moving ? (u.walk / TAU * 6) % 6 : 0, u.aim, x, y, 1, { flash: u.flash }))
        A.walker(g, x, y, US * 2.2, u.f, { aim: u.aim, walk: u.walk, moving: u.moving, flash: u.flash, muzzle: u.muzzle, t: G.t });
    } else if (u.kind === 'tank') {
      const fk = F[u.f].key, sc = 1;
      // hull and turret are separate sheets so the turret can track targets while the hull drives
      if (SP.has('tank_' + fk) && SP.has('turret_' + fk)) {
        SP.draw(g, 'tank_' + fk, 'move', Math.floor(u.dist / 6) % 4, u.heading, x, y, sc, { flash: u.flash });
        SP.draw(g, 'turret_' + fk, u.muzzle > 0.05 ? 'fire' : 'aim', (1 - u.muzzle) * 2, u.waim, x, y, sc, { flash: u.flash });
      } else A.tank(g, x, y, sc, u.f, { heading: u.heading, aimW: u.waim, flash: u.flash, muzzle: u.muzzle, t: G.t, dist: u.dist });
    } else {
      const o = { aim: u.aim, walk: u.walk, moving: u.moving, flash: u.flash, muzzle: u.muzzle, shield: u.shieldHp > 0 ? Math.min(1, u.shieldHp / 40) : 0, stim: u.stimT > 0 ? 1 : 0, t: G.t };
      const key = `${u.cls}_${F[u.f].key}`, shooting = u.muzzle > 0.05;
      if (SP.draw(g, key, shooting ? 'shoot' : 'walk', shooting ? (1 - u.muzzle) * 3 : u.moving ? (u.walk / TAU * 8) % 8 : 0, u.aim, x, y, US, { flash: u.flash })) A.unitFx(g, x, y, US, u.f, u.cls, o);
      else A.unit(g, x, y, US, u.f, u.cls, o);
    }
  }

  // buildings: 3D-rendered sprite when available (lights in the holder's colour), else the code-drawn fallback
  const ownerColor = b => !b.node ? null : b.node.gate >= 0 ? F[b.node.gate].color : b.node.owner >= 0 ? F[b.node.owner].color : '#9fb0c0';
  function drawStructure(g, b) {
    const x = SX(b.x), y = SY(b.y), col = ownerColor(b);
    if (!SP.drawStructure(g, 'bld_' + b.type, x, y, 1, col, { flip: b.flip && b.type !== 'tower', pulse: 0.8 + 0.2 * Math.sin(G.t * 2 + (b.seed || 0)) })) {
      if (['bunker', 'tower', 'gen', 'depot'].includes(b.type)) A.building(g, b, x, y, col, G.t);
      else { g.fillStyle = b.type === 'ruin' || b.type === 'wreck' ? '#1c1816' : '#3a3f46'; A.ell(g, x, y - 10, b.r * 0.8, b.r * 0.45); g.fill(); }
    }
    // ruins and wrecks keep smouldering
    if ((b.type === 'ruin' || b.type === 'wreck') && Math.random() < 0.05) fx.smoke(b.x + (Math.random() - 0.5) * 40, b.y, 20, 1, 12, 0.25);
    if (b.type === 'wreck' && (b.seed || 0) % 3 === 0) A.glow(g, x, y - 14, 18, '#ff6a1a', 0.35 + 0.25 * Math.sin(G.t * 9 + b.x));
  }
  function drawProp(g, pr) {
    const x = SX(pr.x), y = SY(pr.y);
    if (SP.draw(g, 'prop_' + pr.type, 'base', 0, pr.a, x, y, 1)) return;
    // fallback: simple concrete block / hedgehog
    g.save(); g.translate(x, y);
    if (pr.type === 'trap') { g.strokeStyle = '#5a3424'; g.lineWidth = 4; for (const a of [0.6, -0.6, 1.57]) { g.beginPath(); g.moveTo(-Math.cos(a) * 14, -Math.sin(a) * 14 - 12); g.lineTo(Math.cos(a) * 14, Math.sin(a) * 14 - 12); g.stroke(); } }
    else { const c = Math.cos(pr.a), s2 = Math.sin(pr.a) * TILT; g.fillStyle = pr.type === 'sandbag' ? '#7a6a52' : '#6e6a63'; A.poly(g, [[-c * 50, -s2 * 50 - 30], [c * 50, s2 * 50 - 30], [c * 50, s2 * 50], [-c * 50, -s2 * 50]]); g.fill(); }
    g.restore();
  }
  function drawDecor(g, d) {
    const x = SX(d.x), y = SY(d.y);
    if (!SP.drawStructure(g, 'env_' + d.type, x, y, d.s || 1, null, { flip: d.flip })) return;
    if (d.type === 'barrels') {
      A.glow(g, x, y - 40, 46, '#ff7a20', 0.55 + 0.25 * Math.sin(G.t * 11 + d.x));
      if (Math.random() < 0.15) fx.part('ember', d.x + (Math.random() - 0.5) * 10, d.y, 45, { vz: 40 + Math.random() * 50, vx: 8, life: 1.2, size: 2, col: '#ffb060' });
      if (Math.random() < 0.06) fx.smoke(d.x, d.y, 60, 1, 10, 0.3);
    } else if (d.type === 'plant') A.glow(g, x, y - 50 * (d.s || 1), 60 * (d.s || 1), '#3af0d0', 0.18 + 0.1 * Math.sin(G.t * 1.7 + d.y));
    else if (d.type === 'hulk' && Math.random() < 0.04) fx.smoke(d.x - 150, d.y, 40, 1, 16, 0.3);
  }
  // pools shimmer: slow glint on tar, sickly glow on toxic water
  function drawPools(g, v) {
    for (const p of G.cont.pools) {
      const x = SX(p.x), y = SY(p.y);
      if (x < v.x0 - 200 || x > v.x1 + 200 || y < v.y0 - 200 || y > v.y1 + 200) continue;
      if (p.kind === 'toxic') A.glow(g, x, y, p.r * 1.3, '#7aff3a', 0.16 + 0.06 * Math.sin(G.t * 1.3 + p.seed), TILT);
      else { const k = (G.t * 0.15 + p.seed) % 1; g.save(); g.globalAlpha = 0.18 * Math.sin(k * Math.PI); g.fillStyle = '#ffffff'; A.ell(g, x - p.r * 0.4 + k * p.r * 0.8, y - p.r * 0.15 * TILT, p.r * 0.25, p.r * 0.05); g.fill(); g.restore(); }
      if (p.kind === 'toxic' && Math.random() < 0.02) fx.part('ember', p.x + (Math.random() - 0.5) * p.r, p.y + (Math.random() - 0.5) * p.r * 0.6, 2, { vz: 20, life: 1.5, size: 3, col: '#a0ff60' });
    }
  }
  // drifting cloud shadows over the whole battlefield
  const clouds = document.createElement('canvas'); clouds.width = 640; clouds.height = 360;
  (() => { const c = clouds.getContext('2d'), r = A.rng(77); for (let i = 0; i < 26; i++) { const x = r() * 640, y = r() * 360, R = 40 + r() * 90;
    for (const [dx, dy] of [[0, 0], [640, 0], [-640, 0], [0, 360], [0, -360]]) { const gr = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, R); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = gr; c.fillRect(x + dx - R, y + dy - R, R * 2, R * 2); } } })();
  function drawClouds(g, v) {
    const TW = 3200, TH = 1800, ox = ((G.t * 14) % TW + TW) % TW, oy = ((G.t * 5) % TH + TH) % TH;
    g.save(); g.globalAlpha = 0.32;
    for (let tx = Math.floor((v.x0 - ox) / TW) * TW + ox; tx < v.x1; tx += TW) for (let ty = Math.floor((v.y0 - oy) / TH) * TH + oy; ty < v.y1; ty += TH) g.drawImage(clouds, tx, ty, TW, TH);
    g.restore();
  }
  // wind-blown dust and ash in front of the camera
  const dust = Array.from({ length: 140 }, () => ({ x: Math.random() * VW, y: Math.random() * VH, z: 0.3 + Math.random(), s: Math.random() }));
  let lastDust = performance.now();
  function drawDust(g) {
    const now = performance.now(), dt = Math.min(0.05, (now - lastDust) / 1000); lastDust = now;
    g.save();
    for (const d of dust) {
      d.x += (60 + 40 * Math.sin(G.t * 0.3)) * d.z * dt; d.y += (8 + Math.sin(G.t + d.s * 9) * 10) * d.z * dt;
      if (d.x > VW + 10) { d.x = -10; d.y = Math.random() * VH; } if (d.y > VH + 10) d.y = -10;
      g.fillStyle = d.s < 0.15 ? `rgba(60,58,54,${0.5 * d.z})` : `rgba(210,195,170,${0.16 * d.z})`;
      const sz = d.s < 0.15 ? 2.5 * d.z : 1.4 * d.z; g.fillRect(d.x, d.y, sz * (d.s < 0.15 ? 1 : 3), sz);
    }
    g.restore();
  }
  function drawWorld(g) {
    const v = cam.view(220);
    const sx = Math.max(0, v.x0), sy = Math.max(0, v.y0), sw = Math.min(W.PW, v.x1) - sx, sh = Math.min(W.PH, v.y1) - sy;
    if (sw > 0 && sh > 0) g.drawImage(ground, sx, sy, sw, sh, sx, sy, sw, sh);
    drawLattice(g);
    drawPointRings(g);
    drawStrikeMarks(g);
    drawPools(g, v);
    drawCorpses(g, v);
    const inView = (x, y, m = 0) => x > v.x0 - m && x < v.x1 + m && y > v.y0 - m && y < v.y1 + m;
    const list = [];
    for (const r of G.rocks) if (inView(SX(r.x), SY(r.y), r.r)) list.push([SY(r.y) + r.r * TILT * 0.4, 'rock', r]);
    for (const s of G.side) if (inView(SX(s.hq.x), SY(s.hq.y), 300)) list.push([SY(s.hq.y) + 30, 'hq', s.hq]);
    for (const p of G.points) if (inView(SX(p.x), SY(p.y), 300)) list.push([SY(p.y), 'pylon', p]);
    for (const b of G.cont.structures) if (inView(SX(b.x), SY(b.y), 260)) list.push([SY(b.y) + b.r * TILT * 0.3, 'bld', b]);
    for (const pr of G.cont.props) if (inView(SX(pr.x), SY(pr.y), 80)) list.push([SY(pr.y), 'prop', pr]);
    for (const d of G.cont.decor) if (inView(SX(d.x), SY(d.y), 260)) list.push([SY(d.y), 'decor', d]);
    for (const u of G.units) if (u.kind !== 'air' && inView(SX(u.x), SY(u.y), 80)) list.push([SY(u.y), 'unit', u]);
    for (const p of G.pods) if (inView(SX(p.x), SY(p.y), 80)) list.push([SY(p.y) + 1, 'pod', p]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, kind, o, p] of list) {
      if (kind === 'unit') drawUnit(g, o);
      else if (kind === 'rock') { if (!SP.drawStructure(g, 'env_' + o.variant, SX(o.x), SY(o.y), o.s, null, { flip: o.flip })) A.rock(g, o, G.t); }
      else if (kind === 'decor') drawDecor(g, o);
      else if (kind === 'bld') drawStructure(g, o);
      else if (kind === 'prop') drawProp(g, o);
      else if (kind === 'hq') {
        if (!o.alive) g.globalAlpha = 0.5;
        if (SP.drawStructure(g, 'gate_' + F[o.f].key, SX(o.x), SY(o.y), 1, F[o.f].color, { pulse: 0.75 + 0.25 * Math.sin(G.t * 3) })) {
          for (let i = 0; i < 2; i++) if (o.tflash[i] > 0) A.glow(g, SX(o.x) + A.hqTurrets[i].dx * 0.9, SY(o.y) - 40, 26, '#ffcf6a', o.tflash[i]);
          if (o.flash > 0) { g.save(); g.globalAlpha = o.flash * 0.4; A.glow(g, SX(o.x), SY(o.y) - 80, 160, '#ffffff', 1); g.restore(); }
        } else A.hq(g, SX(o.x), SY(o.y), o.f, { t: G.t, hp: o.hp / o.max, turret: o.turret, tflash: o.tflash, flash: o.flash });
        g.globalAlpha = 1;
        if (o.hp < o.max * 0.5 && Math.random() < 0.3) fx.smoke(o.x + (Math.random() - 0.5) * 160, o.y, 60, 1, 14, 0.3);
      } else if (kind === 'pylon') A.pylon(g, SX(o.x), SY(o.y), { color: o.owner >= 0 ? F[o.owner].color : A.NEUTRAL, letter: o.letter, t: G.t });
      else if (kind === 'pod') A.pod(g, SX(o.x), SY(o.y), o.z, o.f, { open: o.open });
    }
    drawClouds(g, v);
    fx.drawSmoke(g);
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const u of G.units) {
      if (!u.alive) continue;
      if (u.aimT > 0 && u.target) {
        const k = 1 - u.aimT / G.CLS.sniper.aim, x1 = SX(u.x), y1 = SY(u.y) - 16, x2 = SX(u.target.x), y2 = SY(u.target.y) - 14;
        g.strokeStyle = A.rgba(F[u.f].key === 'cobalt' ? '#6af0ff' : '#ff3030', 0.25 + 0.6 * k); g.lineWidth = 1 + k;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); A.glow(g, x2, y2, 8 + 6 * k, '#ff3030', 0.8);
      }
      if (u.healing && u.healTarget) {
        const x1 = SX(u.x), y1 = SY(u.y) - 16, x2 = SX(u.healTarget.x), y2 = SY(u.healTarget.y) - 16;
        g.strokeStyle = 'rgba(80,255,150,0.6)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x1, y1);
        for (let i = 1; i <= 8; i++) { const k = i / 8; g.lineTo(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k + Math.sin(G.t * 20 + i) * 3 * (1 - Math.abs(k - 0.5) * 2)); }
        g.stroke(); A.glow(g, x2, y2, 16, '#40ff90', 0.6);
      }
    }
    for (const s of G.shells) {
      const x = SX(s.x), y = SY(s.y) - s.z;
      if (s.kind === 'grenade') { g.fillStyle = '#202326'; A.ell(g, x, y, 3, 3); g.fill(); A.glow(g, x, y, 8, '#ff6040', 0.6 + 0.4 * Math.sin(G.t * 30)); }
      else { A.glow(g, x, y, 16, WCOL[s.f], 0.9); g.fillStyle = '#fff'; A.ell(g, x, y, 2.5, 2.5); g.fill(); }
    }
    g.restore();
    fx.drawLight(g);
    // aircraft fly above everything on the ground
    for (const u of G.units) {
      if (u.kind !== 'air' || !u.alive || !inView(SX(u.x), SY(u.y), 200)) continue;
      const fk = F[u.f].key, x = SX(u.x), y = SY(u.y), sc = 1;
      if (SP.has('gunship_' + fk) && SP.has('shadow_' + fk)) {
        // banking: squash the sprite across its wings as it rolls into a turn (and its shadow with it)
        const hs = Math.atan2(Math.sin(u.heading) * TILT, Math.cos(u.heading)), sq = 1 - 0.5 * Math.min(0.75, Math.abs(u.bank || 0));
        const banked = (px, py, draw) => { g.save(); g.translate(px, py); g.rotate(hs); g.scale(1, sq); g.rotate(-hs); draw(); g.restore(); };
        banked(x + u.z * 0.25 * sc, y, () => SP.draw(g, 'shadow_' + fk, 'shadow', 0, u.heading, 0, 0, sc));
        banked(x, y - u.z * sc, () => SP.draw(g, 'gunship_' + fk, 'fly', Math.floor(G.t * 4) % 2, u.heading, 0, 0, sc, { flash: u.flash }));
        if (u.muzzle > 0) A.glow(g, x + Math.cos(u.heading) * 52 * sc, y - u.z * sc + Math.sin(u.heading) * 52 * sc * TILT, (26 * u.muzzle + 8) * sc, '#ffcf6a', u.muzzle);
      } else A.gunship(g, x, y, u.z, sc, u.f, { heading: u.heading, flash: u.flash, muzzle: u.muzzle, t: G.t, bank: u.bank });
    }
  }

  // ---------------- overhead labels (screen space, crisp at any zoom) ----------------
  function hpBar(g, x, y, w, frac, segs, hgt = 4) {
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, hgt + 2);
    const col = frac > 0.6 ? '#3cff6a' : frac > 0.3 ? '#ffd23a' : '#ff3b3b';
    g.fillStyle = col; g.fillRect(x - w / 2, y, w * Math.max(0, frac), hgt);
    if (segs) { g.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 1; i < segs; i++) g.fillRect(x - w / 2 + (w * i) / segs - 0.5, y, 1, hgt); }
  }
  const pipCol = { grenade: '#ff9a3a', stim: '#ff4a4a', shield: '#5fe8ff' };
  const onScreen = (x, y, m = 40) => x > -m && x < VW + m && y > -m && y < VH + m;
  function drawLabels(g) {
    const z = cam.z, close = z > 0.72, placed = [];
    // facility names, capture state
    for (const p of G.points) {
      const [x, y] = scr(p.x, p.y, 120);
      if (!onScreen(x, y, 100)) continue;
      const col = p.owner >= 0 ? F[p.owner].color : '#a9b6c0';
      const name = z > 0.5 ? `${p.letter} · ${p.name}` : p.letter;
      const sz = z > 0.5 ? 18 : 16, w = A.textW(g, name, sz, { font: FT, weight: 800, spacing: 1 }) + 24;
      g.fillStyle = 'rgba(6,10,14,0.82)'; g.fillRect(x - w / 2, y - 15, w, 29); placed.push({ x0: x - w / 2, x1: x + w / 2, y0: y - 15, y1: y + 40 });
      g.fillStyle = col; g.fillRect(x - w / 2, y - 15, 4, 29);
      A.text(g, name, x, y, sz, '#eef6ff', { font: FT, weight: 800, spacing: 1 });
      if (p.capF >= 0 && p.prog > 0 && p.prog < 1) { g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x - w / 2, y + 14, w, 5); g.fillStyle = F[p.capF].color; g.fillRect(x - w / 2, y + 14, w * p.prog, 5); }
      if (p.locked) A.text(g, T('link_required'), x, y + 30, 14, '#ff9a7a', { weight: 800, spacing: 1, stroke: 'rgba(0,0,0,0.85)', strokeW: 3 });
      else if (p.contested && z > 0.5) A.text(g, T('contested'), x, y + 30, 14, Math.sin(G.t * 10) > 0 ? '#ffffff' : '#ffd27a', { weight: 800, spacing: 2, stroke: 'rgba(0,0,0,0.85)', strokeW: 3 });
    }
    for (const s of G.side) {
      const [x, y] = scr(s.hq.x, s.hq.y, 210);
      if (!onScreen(x, y, 120)) continue;
      A.text(g, T('warpgate', { f: F[s.f].short }), x, y - 14, 17, F[s.f].light, { font: FT, spacing: 2, stroke: 'rgba(0,0,0,0.8)', strokeW: 3 });
      hpBar(g, x, y, 150, s.hq.hp / s.hq.max, 20, 5);
    }
    if (!close) return;
    const radios = [], names = [];
    for (const u of G.units) {
      if (!u.alive || u.inPod) continue;
      const h = u.kind === 'walker' ? 245 : u.kind === 'tank' ? 150 : u.kind === 'air' ? u.z + 110 : 46 * US;
      const [x, top] = scr(u.x, u.y, h);
      if (!onScreen(x, top)) continue;
      if (u.owner) {
        hpBar(g, x, top, u.kind === 'walker' ? 70 : 34, u.hp / u.maxHp, u.kind === 'walker' ? 10 : 4, u.kind === 'walker' ? 5 : 4);
        if (u.kind === 'inf') { let px = x - 16; for (const k of ['grenade', 'stim', 'shield']) for (let i = 0; i < u.owner.charges[k]; i++) { g.fillStyle = pipCol[k]; g.fillRect(px, top + 7, 4, 4); px += 5; } }
        // name priority: just typed a command > talking or acting > veteran / walker pilot > everyone else
        const beacon = u.beaconAt != null && G.t - u.beaconAt >= 0 && G.t - u.beaconAt < 3.2;
        const act = u.owner.activeT != null && G.t - u.owner.activeT >= 0 && G.t - u.owner.activeT < 10;
        names.push({ u, x, top, beacon, pri: beacon ? 3 : u.radio || u.ack || act ? 2 : u.owner.vet || u.kind === 'walker' ? 1 : 0 });
        if (u.radio) radios.push(u);
      } else if (VEH[u.kind]) hpBar(g, x, top + 4, 50, u.hp / u.maxHp, 8, 3);
      else if (u.hp < u.maxHp) hpBar(g, x, top + 4, 20, u.hp / u.maxHp, 0, 2);
      if (u.ack) {
        const k = 1 - u.ack.t / 1.8, sc = k < 0.15 ? k / 0.15 * 1.3 : 1.3 - Math.min(0.3, (k - 0.15) * 2), a = Math.min(1, u.ack.t * 2);
        g.save(); g.globalAlpha = a; const iy = top - 34 - k * 10;
        g.fillStyle = 'rgba(8,12,16,0.85)'; A.ell(g, x, iy, 13 * sc, 13 * sc); g.fill();
        g.strokeStyle = F[u.f].color; g.lineWidth = 1.5; g.stroke();
        A.icon(g, u.ack.icon, x, iy, 16 * sc, F[u.f].light);
        g.restore();
      }
    }
    // names: place the most important first and drop any that would overlap one already placed,
    // so a melee shows a few readable names instead of a pile of unreadable ones
    const hits = (r) => placed.some(p => r.x0 < p.x1 && r.x1 > p.x0 && r.y0 < p.y1 && r.y1 > p.y0);
    names.sort((a, b) => b.pri - a.pri || a.top - b.top);
    const placeName = n => {
      const u = n.u, size = n.beacon ? 22 : 16, label = u.kind === 'walker' ? '⬢ ' + u.name : u.name;
      const w = A.textW(g, label, size, { weight: 800 });
      let y = n.top - (n.beacon ? 16 : 11);
      const r = { x0: n.x - w / 2 - 12, x1: n.x + w / 2 + 6, y0: y - size * 0.6 - 3, y1: y + size * 0.6 + 3 };
      // a beacon name never gets dropped: if another one is in the way, stack it above
      for (let tries = 0; n.pri >= 3 && tries < 6 && hits(r); tries++) { y -= size + 10; r.y0 -= size + 10; r.y1 -= size + 10; }
      if (n.pri < 3 && hits(r)) return;
      placed.push(r);
      if (n.beacon) {
        // "that's me": a light pillar, an expanding ring and a big name for the player who just typed
        const k = (G.t - u.beaconAt) / 3.2, a = Math.min(1, (1 - k) * 4), [gx, gy] = scr(u.x, u.y);
        g.save(); g.globalAlpha = a; g.globalCompositeOperation = 'lighter';
        const pg = g.createLinearGradient(0, gy - 220, 0, gy); pg.addColorStop(0, A.rgba(F[u.f].color, 0)); pg.addColorStop(1, A.rgba(F[u.f].color, 0.55));
        g.fillStyle = pg; g.fillRect(gx - 9 * cam.z, gy - 220, 18 * cam.z, 220);
        for (let i = 0; i < 2; i++) { const rk = (k * 2.5 + i * 0.5) % 1; g.strokeStyle = A.rgba(F[u.f].light, (1 - rk) * 0.9); g.lineWidth = 3; A.ell(g, gx, gy, (20 + rk * 60) * cam.z, (20 + rk * 60) * cam.z * TILT); g.stroke(); }
        g.restore();
        g.save(); g.globalAlpha = a;
        g.fillStyle = 'rgba(6,10,14,0.85)'; g.fillRect(r.x0 - 4, r.y0 - 3, r.x1 - r.x0 + 10, r.y1 - r.y0 + 6);
        g.fillStyle = F[u.f].color; g.fillRect(r.x0 - 4, r.y0 - 3, 4, r.y1 - r.y0 + 6);
        g.restore();
      }
      A.text(g, label, n.x, y, size, n.beacon ? F[u.f].light : '#f4f8ff', { weight: 800, stroke: 'rgba(0,0,0,0.9)', strokeW: 4 });
      if (u.owner.vet && u.kind === 'inf') A.chevrons(g, n.x - w / 2 - 9, y + 2, u.owner.vet, '#ffd23a');
    };
    const placeRadio = u => {
      const [x, y0] = scr(u.x, u.y, 46 * US); const y = y0 - 40;
      const txt = u.radio.text, w = Math.min(420, A.textW(g, txt, 17, { weight: 600 }) + 24), a = Math.min(1, u.radio.t * 2, (4.5 - u.radio.t) * 6);
      const bx = Math.max(8, Math.min(VW - w - 8, x - w / 2)), r = { x0: bx, x1: bx + w, y0: y - 28, y1: y };
      if (hits(r)) return;
      placed.push(r);
      g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgba(6,10,14,0.88)'; A.rr(g, bx, y - 28, w, 28, 4); g.fill();
      g.strokeStyle = A.rgba(F[u.f].color, 0.7); g.lineWidth = 1.5; g.stroke();
      g.fillStyle = F[u.f].color; g.fillRect(bx, y - 28, 4, 28);
      g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x, y + 8); g.lineTo(x + 6, y); g.fill();
      A.text(g, txt, bx + 13, y - 14, 17, '#e8f2ff', { align: 'left', weight: 600 });
      g.restore();
    };
    // beacons and active players first, then what chat is saying, then the quiet names fill whatever room is left
    for (const n of names) if (n.pri >= 2) placeName(n);
    radios.sort((a, b) => b.radio.t - a.radio.t).slice(0, 6).forEach(placeRadio);
    for (const n of names) if (n.pri < 2) placeName(n);
    for (const s of G.strikes) if (!s.done && s.big) { const [x, y] = scr(s.x, s.y); A.text(g, T('impact', { s: Math.max(0, s.delay - s.t).toFixed(1) }), x, y + s.rad * TILT * cam.z + 22, 20, '#ff7070', { font: FT, glow: '#ff3030', blur: 8 }); }
  }

  // ---------------- HUD ----------------
  const territory = f => G.points.filter(p => p.owner === f).length;
  function factionPanel(g, f, x, y, w) {
    const s = G.side[f], fc = F[f], h = 98;
    A.panel(g, x, y, w, h, { accent: fc.color, skin: f, t: G.t });
    A.emblem(g, x + 50, y + 48, 58, f, { glow: true });
    A.text(g, fc.short, x + 92, y + 28, 22, fc.color, { align: 'left', font: FT, weight: 800, spacing: 2, glow: fc.color, blur: 10 });
    const enlisted = G.units.filter(u => u.f === f && u.owner && u.kind === 'inf').length;
    A.text(g, T('hud_stats', { n: enlisted, b: territory(f), t: G.points.length, k: s.kills }), x + 93, y + 52, 17, '#b4c3d0', { align: 'left', weight: 700, spacing: 1 });
    const ord = s.focus >= 0 ? `${s.order === 'hold' ? T('hold') : T('take')} ${G.points[s.focus].letter} · ${G.points[s.focus].name}` : s.order === 'hold' ? T('hold_line') : T('push_lattice');
    const fresh = G.t - s.orderT < 2.5;
    if (fresh) { const ow = A.textW(g, '▸ ' + ord, 17, { weight: 700, spacing: 1 }); g.fillStyle = A.rgba(fc.color, 0.25 + 0.2 * Math.sin(G.t * 14)); g.fillRect(x + 88, y + 64, ow + 12, 21); }
    A.text(g, '▸ ' + ord, x + 93, y + 76, 17, fresh ? '#ffffff' : fc.light, { align: 'left', weight: 700, spacing: 1 });
    A.text(g, String(s.score), x + w - 18, y + 34, 40, '#ffffff', { align: 'right', font: FT, weight: 800, glow: fc.color, blur: 14 });
    A.text(g, T('of_pts', { n: cfg.scoreLimit }), x + w - 18, y + 68, 14, '#8fa3b2', { align: 'right', weight: 700, spacing: 1 });
    const bx = x + 14, bw = w - 28, by = y + h - 9, k = Math.min(1, s.score / cfg.scoreLimit);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(bx, by, bw, 4);
    g.fillStyle = fc.color; g.fillRect(bx, by, bw * k, 4); A.glow(g, bx + bw * k, by + 2, 14, fc.color, 0.8);
  }
  function timerPanel(g) {
    const w = 440, x = VW / 2 - w / 2, y = 8, h = 108;
    A.panel(g, x, y, w, h, { accent: '#9fd8ff' });
    const label = G.state === 'briefing' ? T('st_briefing') : G.state === 'war' ? T('st_war', { n: G.warNo }) : T('st_debrief');
    A.text(g, label, VW / 2, y + 20, 14, '#8fb4cc', { font: FT, spacing: 4 });
    const hot = G.state === 'war' && G.timer < 30;
    A.text(g, mm(G.timer), VW / 2, y + 52, 40, hot ? '#ff6060' : '#eaf6ff', { font: FT, weight: 800, glow: hot ? '#ff2020' : '#4ab8ff', blur: 12 });
    // territory bar: one segment per facility, grouped by owner
    const bx = x + 24, bw = w - 48, by = y + 80, n = G.points.length, seg = bw / n;
    const order = [];
    for (let f = 0; f < G.nf; f++) for (let i = 0; i < territory(f); i++) order.push(f);
    while (order.length < n) order.splice(Math.ceil(order.length / 2) * 0 + territory(0), 0, -1);
    order.forEach((f, i) => { g.fillStyle = f >= 0 ? F[f].color : '#3a444d'; g.fillRect(bx + i * seg + 1, by, seg - 2, 12); });
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.strokeRect(bx + 0.5, by - 0.5, bw - 1, 13);
    const tw = Math.round(cfg.territoryWin * n);
    for (let f = 0; f < Math.min(2, G.nf); f++) { const mx = f === 0 ? bx + tw * seg : bx + bw - tw * seg; g.fillStyle = '#ffffff'; g.fillRect(mx - 1, by - 3, 2, 18); }
  }
  function locationBanner(g) {
    if (G.state !== 'war' || !cam.label || cam.mode === 'overview') return;
    const txt = cam.battle ? T('battle_for', { p: cam.label }) : cam.label;
    const w = A.textW(g, txt, 19, { font: FT, weight: 800, spacing: 3 }) + 74, x = VW / 2 - w / 2, y = 124;
    g.fillStyle = 'rgba(6,10,14,0.78)'; g.fillRect(x, y, w, 34);
    g.strokeStyle = 'rgba(255,80,80,0.6)'; g.strokeRect(x + 0.5, y + 0.5, w - 1, 33);
    g.fillStyle = Math.sin(G.t * 5) > 0 ? '#ff4040' : '#701818'; A.ell(g, x + 21, y + 17, 6, 6); g.fill();
    A.text(g, txt, x + 38, y + 18, 19, '#ffe0d0', { align: 'left', font: FT, weight: 800, spacing: 3 });
    if (cam.mode === 'manual') A.text(g, T('manual_cam'), VW / 2, y + 50, 13, '#8fb4cc', { font: FT, spacing: 3 });
  }
  function hudTop(g) {
    timerPanel(g);
    if (G.nf === 2) { factionPanel(g, 0, 16, 18, 560); factionPanel(g, 1, VW - 576, 18, 560); }
    else { factionPanel(g, 0, 16, 18, 560); factionPanel(g, 1, VW - 576, 18, 560); factionPanel(g, 2, VW / 2 - 280, VH - 106, 560); }
    locationBanner(g);
  }

  function killFeed(g) {
    let y = 132, shown = 0;
    for (let i = G.feed.length - 1; i >= 0 && shown < 5; i--) {
      const e = G.feed[i], age = G.t - e.t; if (age > 8) continue;
      const a = Math.min(1, (8 - age) * 1.5, age * 6);
      const kw = A.textW(g, e.k, 17), vw = A.textW(g, e.v, 17), w = kw + vw + 70, x = VW - 20 - w;
      g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgba(6,10,14,0.8)'; g.fillRect(x, y, w, 30);
      g.fillStyle = e.kf >= 0 ? F[e.kf].color : '#888'; g.fillRect(x, y, 4, 30);
      A.text(g, e.k, x + 12, y + 15, 17, e.kf >= 0 ? F[e.kf].light : '#ccc', { align: 'left', weight: 700 });
      A.icon(g, { orbital: 'orbital', grenade: 'grenade', pod: 'pod', heavy: 'heavy', sniper: 'sniper', walker: 'walker', turret: 'hold', tank: 'walker', air: 'capital' }[e.w] || 'trooper', x + kw + 35, y + 15, 18, '#c9d4dc');
      A.text(g, e.v, x + kw + 56, y + 15, 17, F[e.vf].light, { align: 'left', weight: 700, alpha: 0.85 });
      g.restore();
      y += 34; shown++;
    }
  }
  function commsLog(g) {
    let y = 140;
    const list = G.comms.filter(c => G.t - c.t < 18).slice(-5);
    if (!list.length) return;
    A.text(g, '◢ ' + T('comms'), 24, y - 14, 14, '#8199aa', { align: 'left', font: FT, spacing: 3 });
    for (const c of list) {
      const a = Math.min(1, (18 - (G.t - c.t)) / 2), col = c.f >= 0 ? F[c.f].color : '#8a96a0';
      g.save(); g.globalAlpha = a;
      const head = `${c.f >= 0 ? F[c.f].tag : 'CIV'} ${c.name}:`, hw = A.textW(g, head, 17);
      g.fillStyle = 'rgba(6,10,14,0.7)'; g.fillRect(16, y - 3, Math.min(600, hw + A.textW(g, c.text, 17, { weight: 600 }) + 28), 28);
      A.text(g, head, 24, y + 11, 17, col, { align: 'left', weight: 700 });
      A.text(g, c.text, 31 + hw, y + 11, 17, '#e2ebf2', { align: 'left', weight: 600 });
      g.restore(); y += 31;
    }
  }

  function minimap(g) {
    const iw = mini.width, ih = mini.height, w = iw + 24, h = ih + 52, x = 16, y = VH - h - 16;
    A.panel(g, x, y, w, h, { accent: '#9fd8ff', cut: 12, title: T('continent'), titleSize: 14 });
    const ix = x + 12, iy = y + 38;
    g.drawImage(mini, ix, iy);
    const P = (wx, wy) => [ix + wx / W.WW * iw, iy + wy / W.WH * ih];
    g.lineWidth = 1.5;
    for (const [i, j] of G.cont.links) {
      const a = G.nodes[i], b = G.nodes[j];
      g.strokeStyle = a.owner >= 0 && a.owner === b.owner ? A.rgba(F[a.owner].color, 0.6) : 'rgba(255,230,180,0.35)';
      g.beginPath(); g.moveTo(...P(a.x, a.y)); g.lineTo(...P(b.x, b.y)); g.stroke();
    }
    // heat glow where the fighting is
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < G.heat.length; i++) if (G.heat[i] > 2) { const [a, b] = P((i % G.HCOLS + 0.5) * G.CELL, (Math.floor(i / G.HCOLS) + 0.5) * G.CELL); A.glow(g, a, b, 10 + Math.min(14, G.heat[i]), '#ff5030', Math.min(0.8, G.heat[i] / 30)); }
    g.restore();
    for (const p of G.points) {
      const [a, b] = P(p.x, p.y), col = p.owner >= 0 ? F[p.owner].color : '#9aa7b1';
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(a - 9, b - 9, 18, 18);
      g.strokeStyle = p.contested && Math.sin(G.t * 12) > 0 ? '#fff' : col; g.lineWidth = 2; g.strokeRect(a - 9, b - 9, 18, 18);
      A.text(g, p.letter, a, b + 1, 13, col, { font: FT, weight: 800 });
    }
    for (const s of G.side) { const [a, b] = P(s.hq.x, s.hq.y); g.fillStyle = F[s.f].color; g.fillRect(a - 9, b - 7, 18, 14); g.strokeStyle = '#000'; g.strokeRect(a - 9, b - 7, 18, 14); }
    for (const u of G.units) {
      if (!u.alive || u.inPod) continue;
      const [a, b] = P(u.x, u.y), sz = VEH[u.kind] ? 4 : u.owner ? 2.5 : 1.6;
      g.fillStyle = u.owner ? F[u.f].light : F[u.f].color; g.fillRect(a - sz / 2, b - sz / 2, sz, sz);
    }
    for (const s of G.strikes) if (!s.done) { const [a, b] = P(s.x, s.y); g.strokeStyle = Math.sin(G.t * 20) > 0 ? '#ff4040' : '#fff'; A.ell(g, a, b, 7, 5); g.stroke(); }
    // camera footprint
    const v = cam.view(), [c0, r0] = P(v.x0, (v.y0 - W.TOP) / TILT), [c1, r1] = P(v.x1, (v.y1 - W.TOP) / TILT);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 1.2;
    g.strokeRect(Math.max(ix, c0), Math.max(iy, r0), Math.min(ix + iw, c1) - Math.max(ix, c0), Math.min(iy + ih, r1) - Math.max(iy, r0));
  }

  // command card: four core commands big enough to read on a phone, a rotating line for the extras, then the paid tiers
  const lastLetter = () => (W.LETTERS[Math.max(0, G.points.length - 1)] || 'o').toLowerCase();
  const L1 = LANG === 'es' ? 'es' : 'en', C = k => BB.cmdIn(L1, k);
  const CORE = [['join', C('join'), LANG === 'both' ? BB.cmdIn('es', 'join') : T('lbl_join')], ['push', C('push'), LANG === 'both' ? BB.cmdIn('es', 'push') : T('lbl_push')],
    ['hold', C('hold'), LANG === 'both' ? BB.cmdIn('es', 'hold') : T('lbl_hold')], ['focus', null, T('lbl_focus')]];
  const row = (L, label, ks, ic) => [L === 'es' ? BB.tes(label) : BB.ten(label), ks.map(k => BB.cmdIn(L, k)), ic];
  const EXTRA = LANG === 'both'
    ? [row('en', 'class', ['heavy', 'medic', 'sniper'], 'heavy'), row('es', 'class', ['heavy', 'medic', 'sniper'], 'heavy'), row('en', 'loadout', ['grenade', 'stim', 'shield'], 'grenade'), row('es', 'loadout', ['grenade', 'stim', 'shield'], 'grenade')]
    : [row(L1, 'class', ['heavy', 'medic', 'sniper'], 'heavy'), row(L1, 'loadout', ['grenade', 'stim', 'shield'], 'grenade')];
  const PAID = [['pod', 'tierPod', T('pod')], ['orbital', 'tierOrbital', T('orbital')], ['walker', 'tierWalker', T('walker')], ['capital', 'tierCapital', T('capital')], ['sub', 'sub', T('veteran')]];
  const money = v => cfg.currency + v;
  function commandCard(g) {
    const w = 476, h = 250, x = VW - w - 16, y = VH - h - 16;
    A.panel(g, x, y, w, h, { accent: '#ffd27a', title: T('type_in_chat'), titleSize: 15 });
    const gx = x + 14, inner = w - 28;
    // row 1: core commands
    let by = y + 40, bw = (inner - 3 * 5) / 4, bh = 66;
    CORE.forEach(([ic, cmd, lbl], i) => {
      const bx = gx + i * (bw + 5);
      g.fillStyle = 'rgba(14,22,30,0.88)'; g.fillRect(bx, by, bw, bh);
      g.strokeStyle = '#4a6578'; g.lineWidth = 1.5; g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      A.icon(g, ic, bx + 18, by + 22, 22, '#9fe0ff');
      const c = cmd || `!a–!${lastLetter()}`, size = Math.min(21, 21 * (bw - 42) / Math.max(1, A.textW(g, c, 21, { weight: 800 })));
      A.text(g, c, bx + 36, by + 23, size, '#ffffff', { align: 'left', weight: 800 });
      const lc = LANG === 'both' && cmd ? '#ffd27a' : '#a9c2d4', ls = Math.min(LANG === 'both' && cmd ? 15 : 13, 13 * (bw - 8) / Math.max(1, A.textW(g, lbl, 13, { weight: 700, spacing: 1 })));
      A.text(g, lbl, bx + bw / 2, by + bh - 14, ls, lc, { weight: 700, spacing: 1 });
    });
    // row 2: class / loadout, alternating every few seconds
    by += bh + 6;
    const ex = EXTRA[Math.floor(performance.now() / 5000) % EXTRA.length], eh = 40;
    g.fillStyle = 'rgba(14,22,30,0.88)'; g.fillRect(gx, by, inner, eh);
    g.strokeStyle = '#4a6578'; g.strokeRect(gx + 0.5, by + 0.5, inner - 1, eh - 1);
    A.icon(g, ex[2], gx + 20, by + eh / 2, 20, '#9fe0ff');
    A.text(g, ex[0], gx + 38, by + eh / 2 + 1, 14, '#a9c2d4', { align: 'left', weight: 800, spacing: 2 });
    const exs = ex[1].join('   '), exw = inner - 52 - A.textW(g, ex[0], 14, { weight: 800, spacing: 2 }) - 20;
    A.text(g, exs, gx + inner - 14, by + eh / 2 + 1, Math.min(20, 20 * exw / Math.max(1, A.textW(g, exs, 20, { weight: 800 }))), '#ffffff', { align: 'right', weight: 800 });
    // row 3: paid support
    by += eh + 6; bw = (inner - 4 * 4) / 5; bh = h - (by - y) - 12;
    PAID.forEach(([ic, key, lbl], i) => {
      const bx = gx + i * (bw + 4);
      g.fillStyle = 'rgba(60,42,10,0.8)'; g.fillRect(bx, by, bw, bh);
      g.strokeStyle = '#a8822e'; g.lineWidth = 1.5; g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      A.icon(g, ic, bx + 17, by + 19, 19, '#ffd27a');
      A.text(g, key === 'sub' ? 'SUB' : money(cfg[key]), bx + bw - 7, by + 19, 19, '#ffe7a8', { align: 'right', font: FT, weight: 800 });
      A.text(g, lbl, bx + bw / 2, by + bh - 13, 13, '#f0cf8a', { weight: 800, spacing: 0.5 });
    });
  }

  function callouts(g) {
    let y = 222;
    for (const c of G.callouts) {
      const inK = Math.min(1, c.t / 0.35), out = Math.min(1, (c.dur - c.t) / 0.4);
      const size = c.big ? 64 : 36, str = decode(c.text, inK, c.t);
      g.save(); g.globalAlpha = out;
      const lw = (Math.min(1400, A.textW(g, c.text, size, { font: FT, weight: 800, spacing: 6 })) / 2 + 40) * Math.min(1, c.t * 4);
      const grd = g.createLinearGradient(VW / 2 - lw - 200, 0, VW / 2 + lw + 200, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.25, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.75, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(VW / 2 - lw - 200, y - size * 0.75, lw * 2 + 400, size * 1.5 + (c.sub ? 26 : 0));
      g.strokeStyle = A.rgba(c.col, 0.7); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(VW / 2 - lw - 120, y - size * 0.75); g.lineTo(VW / 2 + lw + 120, y - size * 0.75); g.stroke();
      const fit = Math.min(size, size * 1500 / Math.max(1, A.textW(g, c.text, size, { font: FT, weight: 800, spacing: 6 })));
      A.text(g, str, VW / 2, y, fit, c.col, { font: FT, weight: 800, spacing: 6, glow: c.col, blur: 18 });
      if (c.sub) A.text(g, c.sub, VW / 2, y + size * 0.62 + 6, 18, '#c9d6e0', { weight: 700, spacing: 3 });
      g.restore();
      y += size * 1.5 + (c.sub ? 34 : 10);
    }
  }
  function banners(g) {
    // during the briefing they stack above the lower-third panel instead of over it
    let y = G.state === 'briefing' ? VH - 16 - 308 - (G.nf === 3 ? 108 : 0) - 12 : G.nf === 3 ? VH - 120 : VH - 24;
    for (const b of G.banners.slice(-3).reverse()) {
      const inK = Math.min(1, b.t * 5), out = Math.min(1, (b.dur - b.t) * 2), fc = F[b.f];
      const w = b.big ? 760 : 640, h = b.big ? 92 : 74, x = VW / 2 - w / 2; y -= h;
      g.save(); g.globalAlpha = out; g.translate(0, (1 - inK) * 40);
      A.panel(g, x, y, w, h, { accent: '#ffd27a', bottomAccent: true, skin: b.f, t: G.t });
      A.emblem(g, x + 46, y + h / 2, 52, b.f, { glow: true });
      const fit = (s, size, o) => Math.min(size, size * (w - 110) / Math.max(1, A.textW(g, s, size, o)));
      const head = `${b.name.toUpperCase()}  ·  ${b.src.toUpperCase()}`;
      A.text(g, head, x + 88, y + 26, fit(head, b.big ? 24 : 20, { font: FT, weight: 800 }), '#ffe7a8', { align: 'left', font: FT, weight: 800, glow: '#ffb020', blur: 10 });
      const line = (b.effects.join('  +  ') || T('support_received')) + (b.queued ? '  ' + T('deploys_later') : '');
      A.text(g, line, x + 88, y + h - 24, fit(line, b.big ? 20 : 17, { weight: 700, spacing: 2 }), fc.light, { align: 'left', weight: 700, spacing: 2 });
      g.restore();
      y -= 10;
    }
  }

  // ---------------- briefing / debrief screens ----------------
  // briefing: a lower third, so the camera can fly over the continent above it while recruits join
  function briefing(g) {
    const x = 476, w = VW - 16 - 476, h = 308, y = VH - 16 - h - (G.nf === 3 ? 108 : 0), cx = x + w / 2;
    const fitT = (s, size, max, o) => Math.min(size, size * max / Math.max(1, A.textW(g, s, size, o)));
    A.panel(g, x, y, w, h, { accent: '#9fd8ff', bottomAccent: true, top: 'rgba(30,38,48,0.985)', bottom: 'rgba(10,13,18,0.985)' });
    A.text(g, T('brief_title', { n: G.warNo }), x + 28, y + 30, 24, '#eaf6ff', { align: 'left', font: FT, weight: 800, spacing: 4, glow: '#4ab8ff', blur: 12 });
    const humansN = [...G.roster.values()].filter(r => r.unit).length, waiting = humansN < cfg.minPlayers;
    A.text(g, waiting ? T('awaiting', { join: BB.cmd('join') }) : T('deploy_in', { t: mm(G.timer) }), x + w - 28, y + 30, 22, waiting ? '#ffd27a' : '#ff8a6a', { align: 'right', font: FT, weight: 800, spacing: 3, alpha: 0.75 + 0.25 * Math.sin(G.t * 4) });
    const cw = (w - 40) / G.nf, top = y + 56, ch = 124;
    for (let f = 0; f < G.nf; f++) {
      const bx = x + 20 + f * cw, fc = F[f];
      A.panel(g, bx + 6, top, cw - 12, ch, { skin: f, t: G.t });
      A.emblem(g, bx + 70, top + ch / 2, 66, f, { glow: true });
      const tx = bx + 136, tw = cw - 160;
      const nm = G.nf >= 3 ? fc.short : fc.name;   // three cards are narrower: the short name leaves room for the join button
      A.text(g, nm, tx, top + 26, fitT(nm, 22, tw * 0.6, { font: FT, weight: 800, spacing: 2 }), fc.color, { align: 'left', font: FT, weight: 800, spacing: 2, glow: fc.color, blur: 10 });
      const list = [...G.roster.values()].filter(r => r.unit && r.f === f).sort((a, b) => b.lastSeen - a.lastSeen);
      A.text(g, T('card_stats', { n: list.length, b: territory(f) }), tx, top + 56, 18, '#eaf6ff', { align: 'left', weight: 800, spacing: 1 });
      const names = list.slice(0, 5).map(r => r.name).join(' · ') + (list.length > 5 ? ` +${list.length - 5}` : '');
      A.text(g, names || T('no_recruits'), tx, top + 88, fitT(names || '-', 17, tw, { weight: 600 }), fc.light, { align: 'left', weight: 600 });
      const jc = `${BB.cmd('join')} ${fc.key}`, js = LANG === 'both' ? (G.nf >= 3 ? 17 : 21) : 24;
      g.fillStyle = 'rgba(0,0,0,0.45)'; const jw = A.textW(g, jc, js, { weight: 800 }) + 28; g.fillRect(bx + cw - 18 - jw, top + 10, jw, 36);
      g.strokeStyle = fc.color; g.strokeRect(bx + cw - 18 - jw + 0.5, top + 10.5, jw - 1, 35);
      A.text(g, jc, bx + cw - 18 - jw / 2, top + 29, js, '#ffffff', { weight: 800 });
    }
    const ly = top + ch + 26, lw = w - 56;
    // bilingual mode: the rules in English and in Spanish, then the support line
    const l1 = LANG === 'both' ? BB.ten('rules', { z: lastLetter() }) : T('rules', { z: lastLetter() });
    A.text(g, l1, cx, ly, fitT(l1, 19, lw, { weight: 700 }), '#dbe6ee', { weight: 700 });
    const sup = { p: money(cfg.tierPod), o: money(cfg.tierOrbital), w: money(cfg.tierWalker), c: money(cfg.tierCapital) };
    if (LANG === 'both') {
      const l1b = BB.tes('rules', { z: lastLetter() });
      A.text(g, l1b, cx, ly + 30, fitT(l1b, 19, lw, { weight: 700 }), '#bfe6ff', { weight: 700 });
      const l2 = BB.ten('support_line', sup);
      A.text(g, l2, cx, ly + 60, fitT(l2, 18, lw, { weight: 700 }), '#ffd27a', { weight: 700 });
    } else {
      const l2 = T('support_line', sup);
      A.text(g, l2, cx, ly + 32, fitT(l2, 19, lw, { weight: 700 }), '#ffd27a', { weight: 700 });
      const l3 = T('win_line', { pct: Math.round(cfg.territoryWin * 100), pts: cfg.scoreLimit });
      A.text(g, l3, cx, ly + 62, fitT(l3, 17, lw, { weight: 600 }), '#98abb9', { weight: 600 });
    }
  }
  function debrief(g) {
    const r = G.result; if (!r) return;
    g.fillStyle = 'rgba(4,6,10,0.55)'; g.fillRect(0, 0, VW, VH);
    const fc = F[r.winner], w = 1100, h = 600, x = VW / 2 - w / 2, y = 200;
    A.panel(g, x, y, w, h, { accent: fc.color, bottomAccent: true, alpha: 0.97, skin: r.winner, t: G.t });
    A.emblem(g, VW / 2, y + 110, 150, r.winner, { glow: true });
    A.text(g, fc.name, VW / 2, y + 220, 44, fc.color, { font: FT, weight: 900, spacing: 6, glow: fc.color, blur: 22 });
    A.text(g, T('victory'), VW / 2, y + 268, 26, '#eaf6ff', { font: FT, weight: 800, spacing: 14 });
    const why = r.reason === 'hq' ? T('why_hq', { f: F[r.fallen].short }) : r.reason === 'score' ? T('why_score') : r.reason === 'territory' ? T('why_territory') : r.reason === 'time' ? T('why_time') : T('why_ceasefire');
    A.text(g, why, VW / 2, y + 302, 16, '#9fb0bf', { weight: 700, spacing: 3 });
    A.text(g, r.scores.map((s, i) => T('score_bases', { f: F[i].short, s, b: r.territory[i] })).join('     '), VW / 2, y + 336, 20, '#eaf6ff', { font: FT, weight: 700, spacing: 2 });
    const cards = [[T('top_gun'), r.mvp, m => T('n_kills', { n: m.war.kills }), 'trooper'], [T('objectives'), r.capper, m => T('n_caps', { n: m.war.caps }), 'focus'], [T('backer'), r.backer, m => T('n_support', { m: money(Math.round(m.war.given * 100) / 100) }), 'sub']];
    const cw = 320, cx0 = VW / 2 - (cw * 3 + 40) / 2;
    cards.forEach(([title, m, line, ic], i) => {
      const cx = cx0 + i * (cw + 20), cy = y + 380;
      A.panel(g, cx, cy, cw, 130, { accent: m ? F[m.f].color : '#56636e', cut: 10, skin: m ? m.f : -1, t: G.t });
      A.icon(g, ic, cx + 34, cy + 40, 28, '#ffd27a');
      A.text(g, title, cx + 62, cy + 34, 15, '#ffd27a', { align: 'left', font: FT, weight: 700, spacing: 3 });
      A.text(g, m ? m.name : '—', cx + cw / 2, cy + 74, 26, m ? F[m.f].light : '#56636e', { weight: 700 });
      A.text(g, m ? line(m) : T('nobody'), cx + cw / 2, cy + 104, 16, '#9fb0bf', { weight: 700, spacing: 2 });
    });
    A.text(g, T('next_brief', { n: Math.ceil(G.timer), join: BB.cmd('join') }), VW / 2, y + h - 28, 18, '#eaf6ff', { font: FT, weight: 700, spacing: 3, alpha: 0.7 + 0.3 * Math.sin(G.t * 4) });
  }

  const bootT = performance.now();
  function status(g) {
    const s = BB.status || {}, note = s.note, nowMs = performance.now();
    if (note && nowMs - note.t < 60000) {
      const txt = 'TWITCH: ' + note.text, w = A.textW(g, txt, 18) + 40;
      g.fillStyle = 'rgba(120,10,20,0.9)'; g.fillRect(VW / 2 - w / 2, VH - 40, w, 30);
      A.text(g, txt, VW / 2, VH - 25, 18, '#fff', { weight: 700 });
      return;
    }
    const bad = /fail|off —|error/.test(String(s.bot) + String(s.se));
    if (nowMs - bootT > 20000 && !bad) return;
    const bot = s.bot === 'live' ? `live as ${cfg.bot_name}` : cfg.bot_token ? s.bot : 'not set up';
    const txt = `chat: ${cfg.channel ? s.twitch : 'no channel'}  ·  tips: ${cfg.se_token ? s.se : 'off'}  ·  bot: ${bot}`;
    A.text(g, txt, VW / 2, G.state === 'briefing' ? 140 : VH - (G.nf === 3 ? 118 : 14), 15, bad ? '#ff7070' : '#7f93a2', { weight: 600, stroke: 'rgba(0,0,0,0.7)', strokeW: 3 });
  }

  // ---------------- frame ----------------
  // deep-space backdrop seen around the continent when the camera pulls all the way out
  const space = document.createElement('canvas'); space.width = VW; space.height = VH;
  (() => {
    const s = space.getContext('2d'), r = A.rng(99), gr = s.createLinearGradient(0, 0, 0, VH);
    gr.addColorStop(0, '#05060a'); gr.addColorStop(0.5, '#0b0a14'); gr.addColorStop(1, '#05060a');
    s.fillStyle = gr; s.fillRect(0, 0, VW, VH);
    for (let i = 0; i < 6; i++) { const x = r() * VW, y = r() * VH; const n = s.createRadialGradient(x, y, 0, x, y, 300 + r() * 300); n.addColorStop(0, A.rgba(['#3a1f6a', '#16304a', '#4a1f2a'][i % 3], 0.35)); n.addColorStop(1, 'rgba(0,0,0,0)'); s.fillStyle = n; s.fillRect(0, 0, VW, VH); }
    for (let i = 0; i < 700; i++) { s.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.7})`; const z = r() < 0.05 ? 2 : 1; s.fillRect(r() * VW, r() * VH, z, z); }
  })();
  BB.wrender = function (g) {
    g.drawImage(space, 0, 0);
    g.save();
    g.translate(VW / 2 + fx.ox, VH / 2 + fx.oy); g.scale(cam.z, cam.z); g.translate(-cam.x, -cam.y);
    drawWorld(g);
    g.restore();
    drawLabels(g);
    for (const b of G.barrages) A.capital(g, -700 + (b.t / b.dur) * (VW + 1400), 210, 0.8, b.f, G.t);
    drawDust(g);
    if (fx.flashA > 0) { g.fillStyle = A.rgba(fx.flashC, fx.flashA * 0.6); g.fillRect(0, 0, VW, VH); }
    A.overlay(g, VW, VH, { vig: 0.5 });
    if (G.state === 'briefing') briefing(g);
    if (G.state === 'debrief') debrief(g);
    hudTop(g);
    if (G.state === 'war') { killFeed(g); commsLog(g); }
    minimap(g); if (G.state !== 'briefing') commandCard(g);
    if (G.state !== 'debrief') callouts(g);
    banners(g);
    status(g);
  };
})();
