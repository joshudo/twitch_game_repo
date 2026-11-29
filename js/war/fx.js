// VOIDFRONT effects: layered explosions (flash → fireball → rolling smoke), textured smoke puffs, burning debris
// with smoke trails, sparks that bounce, dust shock rings, lingering ground fires, plasma arcs, impact hits,
// tracers, shock rings, orbital beams, ground light and screen shake.
(function () {
  const A = BB.wart, W = BB.world, SX = W.SX, SY = W.SY, TILT = W.TILT;
  const MAX = 2600;
  const fx = BB.wfx = { parts: [], tracers: [], rings: [], beams: [], fires: [], arcs: [], trauma: 0, flashA: 0, flashC: '#ffffff', time: 0, ox: 0, oy: 0, ground: null };
  const R = (a, b) => a + Math.random() * (b - a);

  // ---------------- pre-rendered puff sprites (soft, lumpy, with a lit top) ----------------
  const PUFFS = [];
  for (let v = 0; v < 4; v++) {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = A.rng(17 + v * 31);
    for (let i = 0; i < 16; i++) {
      const a = r() * A.TAU, d = r() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 18 + r() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, A.TAU); g.fill();
    }
    PUFFS.push(c);
  }
  // tinted copies are cached per colour (smoke greys and the fire temperature ramp)
  const tintCache = {};
  function puff(v, col) {
    const k = v + col; if (tintCache[k]) return tintCache[k];
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    g.drawImage(PUFFS[v], 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, 128, 128);
    // lit top, shaded bottom
    g.globalCompositeOperation = 'source-atop';
    const sh = g.createLinearGradient(0, 20, 0, 110); sh.addColorStop(0, 'rgba(255,240,220,0.18)'); sh.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = sh; g.fillRect(0, 0, 128, 128);
    return tintCache[k] = c;
  }
  const SMOKE = ['#141210', '#24211e', '#3a3632', '#5a554e', '#7a7368'];
  const FIRE = ['#fff6d8', '#ffe08a', '#ffb040', '#ff7a1a', '#d8401a', '#6a2410'];
  const fireCol = k => FIRE[Math.min(FIRE.length - 1, Math.floor((1 - k) * FIRE.length))];

  function add(p) { if (fx.parts.length < MAX) fx.parts.push(p); else if (p.type !== 'puff' && p.type !== 'smoke') { fx.parts[(Math.random() * fx.parts.length) | 0] = p; } }
  fx.part = function (type, x, y, z, o = {}) {
    add(Object.assign({ type, x, y, z, vx: 0, vy: 0, vz: 0, life: 1, max: 1, size: 4, col: '#ffffff', grav: 0, drag: 0, rot: Math.random() * 6, vr: 0, delay: 0, v: (Math.random() * 4) | 0 }, o, { max: o.life || 1 }));
  };
  fx.shake = v => { fx.trauma = Math.min(1, fx.trauma + v); };
  fx.flash = (a, c = '#ffffff') => { fx.flashA = Math.max(fx.flashA, a); fx.flashC = c; };
  fx.ring = (x, y, r0, r1, life, col, w = 3) => fx.rings.push({ x, y, r0, r1, life, max: life, col, w });
  fx.tracer = (x1, y1, z1, x2, y2, z2, col, w = 2, life = 0.08) => { if (fx.tracers.length < 400) fx.tracers.push({ x1, y1, z1, x2, y2, z2, col, w, life, max: life }); };
  fx.beam = (x, y, w, life, col) => fx.beams.push({ x, y, w, life, max: life, col });
  // light cast on the ground around a blast
  fx.light = (x, y, rad, col, life) => fx.part('glowpool', x, y, 0, { size: rad, col, life });

  fx.sparks = function (x, y, z, n, col, speed = 220) {
    for (let i = 0; i < n; i++) { const a = Math.random() * A.TAU; fx.part('spark', x, y, z, { vx: Math.cos(a) * R(0.3, 1) * speed, vy: Math.sin(a) * R(0.3, 1) * speed, vz: R(40, 220), grav: 700, life: R(0.2, 0.6), col, bounce: true }); }
  };
  // `dark` 0..1 picks the grey (0 = near black)
  fx.smoke = function (x, y, z, n, size = 14, dark = 0.5, o = {}) {
    for (let i = 0; i < n; i++) fx.part('puff', x + R(-8, 8), y + R(-8, 8), z + R(0, 10), Object.assign({ vx: R(-18, 18), vy: R(-18, 18), vz: R(20, 60), drag: 1.1, life: R(1.6, 3.4),
      size: size * R(0.8, 1.3), shade: Math.min(SMOKE.length - 1, Math.max(0, Math.round(dark * (SMOKE.length - 1) + R(-0.6, 0.6)))), vr: R(-0.6, 0.6), grow: 2.4, alpha: 0.75 }, o));
  };
  // a patch of ground that keeps burning for a while
  fx.groundFire = function (x, y, rad, dur) { if (fx.fires.length < 40) fx.fires.push({ x, y, rad, t: dur, max: dur, emit: 0 }); };

  fx.explode = function (x, y, size = 1, col = '#ff9a3a', o = {}) {
    const s = size;
    // 1) blinding core + light on the ground
    fx.part('flash', x, y, 12 * s, { life: 0.14, size: 110 * s, col: '#fff8e8' });
    fx.part('flash', x, y, 8, { life: 0.3, size: 60 * s, col: '#ffd27a' });
    fx.light(x, y, 190 * s, '#ff9a3a', 0.6 + 0.2 * s);
    // 2) fireball: hot puffs bursting outward and rising, cooling from white to deep red
    for (let i = 0; i < 9 * s + 5; i++) { const a = Math.random() * A.TAU, sp = R(40, 170) * s; fx.part('flame', x, y, R(4, 24) * s, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(30, 120) * s, drag: 3.2, life: R(0.4, 0.95), size: R(22, 40) * s, vr: R(-2, 2) }); }
    if (s >= 1) for (let i = 0; i < 5; i++) fx.part('flame', x + R(-10, 10), y + R(-8, 8), 20 * s, { vz: R(90, 170) * s, drag: 1.5, life: R(0.7, 1.1), size: R(30, 46) * s, vr: R(-1, 1) });
    // 3) rolling smoke that takes over as the fire dies (dark, then greying)
    for (let i = 0; i < 6 * s + 3; i++) { const a = Math.random() * A.TAU, sp = R(20, 80) * s; fx.part('puff', x, y, R(10, 30) * s, { delay: R(0.15, 0.4), vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(30, 80) * s, drag: 1.3, life: R(3, 5.5), size: R(20, 34) * s, shade: 1 + ((Math.random() * 3) | 0), vr: R(-0.5, 0.5), grow: 2.4, alpha: 0.85 }); }
    // mushroom stem and cap for the big ones
    if (s >= 1.5) {
      for (let i = 0; i < 6; i++) fx.part('puff', x + R(-12, 12), y + R(-8, 8), 30 + i * 30 * s, { delay: 0.2 + i * 0.05, vz: R(60, 110) * s, drag: 0.8, life: R(3.5, 5), size: R(24, 32) * s, shade: 2, grow: 1.8, alpha: 0.8, vr: R(-0.3, 0.3) });
      for (let i = 0; i < 8; i++) { const a = i / 8 * A.TAU; fx.part('puff', x, y, 200 * s, { delay: 0.5, vx: Math.cos(a) * 60 * s, vy: Math.sin(a) * 40 * s, vz: R(20, 50), drag: 0.9, life: R(3, 4.5), size: R(30, 44) * s, shade: 3, grow: 2.5, alpha: 0.75 }); }
      for (let i = 0; i < 3; i++) setTimeout(() => fx.pop(x + R(-70, 70) * s, y + R(-50, 50) * s, 0.5), 150 + i * 180 + Math.random() * 100);
    }
    // 4) debris chunks that trail smoke, some still burning; sparks that bounce
    for (let i = 0; i < 7 * s + 3; i++) { const a = Math.random() * A.TAU, sp = R(80, 300) * s; fx.part('debris', x, y, 8, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(160, 420) * s, grav: 950, life: R(1.0, 2.2), size: R(2.5, 6) * Math.min(2, s), col: ['#2a2622', '#3a3530', '#4a3a2a'][i % 3], vr: R(-14, 14), burning: Math.random() < 0.4, trail: 0 }); }
    fx.sparks(x, y, 12, Math.ceil(14 * s), '#ffd27a', 340 * s);
    // 5) shock: bright ring, then a dust ring rolling out along the ground
    fx.ring(x, y, 8, 90 * s, 0.35, 'rgba(255,235,200,', 5 * Math.min(2, s));
    fx.ring(x, y, 20, 150 * s, 0.7, 'rgba(160,140,120,', 2);
    for (let i = 0; i < 12 * Math.min(2, s); i++) { const a = i / (12 * Math.min(2, s)) * A.TAU; fx.part('puff', x + Math.cos(a) * 20, y + Math.sin(a) * 20, 4, { vx: Math.cos(a) * 160 * s, vy: Math.sin(a) * 160 * s, vz: 6, drag: 2.6, life: R(1.0, 1.8), size: R(12, 18) * s, shade: 3, grow: 1.8, alpha: 0.45, flat: true }); }
    if (s >= 1.1 && o.fire !== false) fx.groundFire(x, y, 30 * s, R(3, 6) * Math.min(2, s));
    fx.shake(Math.min(0.7, 0.13 * s));
    if (fx.ground && o.scorch !== false) scorchBurst(x, y, 38 * s);
  };
  // small secondary pop
  fx.pop = function (x, y, s) {
    fx.part('flash', x, y, 10, { life: 0.12, size: 50 * s, col: '#ffe9b0' });
    for (let i = 0; i < 5; i++) { const a = Math.random() * A.TAU; fx.part('flame', x, y, 10, { vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, vz: R(40, 90), drag: 3, life: R(0.3, 0.6), size: R(16, 26) * s }); }
    fx.smoke(x, y, 10, 3, 18 * s, 0.5);
    fx.sparks(x, y, 10, 6, '#ffd27a', 200);
  };
  function scorchBurst(x, y, rad) {
    W.scorch(fx.ground, x, y, rad, 0.6);
    const g = fx.ground.getContext('2d'), sx = SX(x), sy = SY(y);
    g.save(); g.strokeStyle = 'rgba(8,6,5,0.35)'; g.lineCap = 'round';
    for (let i = 0; i < 10; i++) { const a = Math.random() * A.TAU, l = rad * R(1.1, 1.9); g.lineWidth = R(2, 5); g.beginPath(); g.moveTo(sx + Math.cos(a) * rad * 0.5, sy + Math.sin(a) * rad * 0.5 * TILT); g.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l * TILT); g.stroke(); }
    g.restore();
  }
  // plasma blast for the machine faction: electric arcs, cyan fire, crackling sparks
  fx.zap = function (x, y, size, col) {
    fx.part('flash', x, y, 10, { life: 0.16, size: 80 * size, col: '#e8ffff' });
    fx.part('flash', x, y, 10, { life: 0.35, size: 55 * size, col });
    fx.light(x, y, 150 * size, col, 0.5);
    for (let i = 0; i < 7 * size + 3; i++) { const a = Math.random() * A.TAU, sp = R(30, 130) * size; fx.part('plasma', x, y, R(4, 20), { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(20, 90), drag: 3.5, life: R(0.3, 0.7), size: R(18, 32) * size, col }); }
    fx.arc(x, y, 14, 70 * size, col, Math.ceil(5 * size) + 2);
    fx.sparks(x, y, 12, Math.ceil(12 * size), col, 280 * size);
    fx.ring(x, y, 4, 70 * size, 0.35, A.rgba(col, 1).replace(/[\d.]+\)$/, ''), 3);
    fx.smoke(x, y, 8, Math.ceil(3 * size), 14 * size, 0.6);
    fx.shake(0.08 * size);
    if (fx.ground) W.scorch(fx.ground, x, y, 28 * size, 0.4);
  };
  // jagged electric arcs from a point
  fx.arc = function (x, y, z, len, col, n = 4, life = 0.22) {
    for (let i = 0; i < n && fx.arcs.length < 120; i++) {
      const a = Math.random() * A.TAU, pts = [[x, y, z]]; let px = x, py = y, pz = z;
      for (let k = 0; k < 6; k++) { const l = len / 6; px += Math.cos(a) * l + R(-12, 12); py += Math.sin(a) * l + R(-12, 12); pz += R(-10, 14); pts.push([px, py, Math.max(0, pz)]); }
      fx.arcs.push({ pts, col, life: R(life * 0.6, life), max: life });
    }
  };
  // a bullet hitting something: puff of dust on a miss, sparks and a spray on a hit
  fx.impact = function (x, y, z, col, hit) {
    if (hit) { fx.part('flash', x, y, z, { life: 0.07, size: 16, col }); fx.sparks(x, y, z, 3, col, 140); }
    else { fx.part('puff', x, y, 2, { vz: R(30, 60), drag: 2, life: R(0.5, 0.9), size: R(5, 8), shade: 3, grow: 1.6, alpha: 0.6, flat: false }); if (Math.random() < 0.4) fx.sparks(x, y, 2, 2, '#d8c8a0', 90); }
  };
  fx.warp = function (x, y, col) {
    fx.part('pillar', x, y, 0, { life: 0.55, size: 16, col });
    fx.ring(x, y, 4, 40, 0.4, A.rgba(col, 1).replace(/[\d.]+\)$/, ''), 2);
    fx.arc(x, y, 30, 40, col, 3, 0.3);
    for (let i = 0; i < 12; i++) fx.part('ember', x + R(-12, 12), y + R(-6, 6), R(0, 40), { vz: R(40, 140), life: R(0.4, 0.9), size: 2, col });
  };
  // orbital strike charge-up: motes spiralling in toward the target
  fx.charge = function (x, y, rad, k, col) {
    if (Math.random() > 0.5 + k) return;
    const a = Math.random() * A.TAU, d = rad * R(0.8, 1.3);
    fx.part('mote', x + Math.cos(a) * d, y + Math.sin(a) * d, R(0, 30), { vx: -Math.cos(a) * d * 1.6, vy: -Math.sin(a) * d * 1.6, vz: R(20, 80), life: 0.6, size: 2 + k * 2, col });
  };

  fx.update = function (dt) {
    fx.time += dt;
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const p = fx.parts[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.life -= dt; if (p.life <= 0) { fx.parts[i] = fx.parts[fx.parts.length - 1]; fx.parts.pop(); continue; }
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; if (p.type !== 'puff') p.vz *= k; else p.vz *= Math.max(0, 1 - 0.4 * dt); }
      p.vz -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.type === 'debris' && p.z > 2) {
        p.trail -= dt;
        if (p.trail <= 0) { p.trail = 0.05; add({ type: 'puff', x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 8, life: 0.7, max: 0.7, size: p.size * 1.6, shade: p.burning ? 1 : 2, grow: 2, alpha: 0.5, drag: 0, grav: 0, rot: 0, vr: 0, delay: 0, v: (Math.random() * 4) | 0 }); }
      }
      if (p.z < 0) {
        p.z = 0;
        if (p.type === 'debris') { p.vz *= -0.3; p.vx *= 0.55; p.vy *= 0.55; p.vr *= 0.5; }
        else if (p.bounce && p.vz < -40) { p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; }
        else p.vz = 0;
      }
    }
    // lingering ground fires: lick upward, smoke, embers
    for (let i = fx.fires.length - 1; i >= 0; i--) {
      const f = fx.fires[i]; f.t -= dt; if (f.t <= 0) { fx.fires.splice(i, 1); continue; }
      f.emit -= dt;
      if (f.emit <= 0) {
        f.emit = 0.06; const k = Math.min(1, f.t / f.max * 2);
        fx.part('flame', f.x + R(-f.rad, f.rad), f.y + R(-f.rad, f.rad) * 0.7, 4, { vz: R(50, 90), life: R(0.4, 0.75), size: R(16, 28) * (0.5 + k * 0.5), drag: 0.5, cool: true, rot: R(0, 6) });
        if (Math.random() < 0.35) fx.part('puff', f.x + R(-f.rad, f.rad) * 0.5, f.y, 30, { vz: R(50, 80), vx: R(10, 25), life: R(3, 4.5), size: R(14, 22), shade: 2, grow: 2.6, alpha: 0.6, drag: 0.3, vr: R(-0.4, 0.4) });
        if (Math.random() < 0.15) fx.part('ember', f.x + R(-f.rad, f.rad), f.y, 10, { vz: R(60, 120), vx: R(-10, 20), life: R(0.8, 1.4), size: 2, col: '#ffb060' });
      }
    }
    for (let i = fx.arcs.length - 1; i >= 0; i--) { const a = fx.arcs[i]; a.life -= dt; if (a.life <= 0) fx.arcs.splice(i, 1); else if (Math.random() < 0.5) for (const p of a.pts.slice(1, -1)) { p[0] += R(-4, 4); p[1] += R(-4, 4); } }
    for (let i = fx.tracers.length - 1; i >= 0; i--) if ((fx.tracers[i].life -= dt) <= 0) fx.tracers.splice(i, 1);
    for (let i = fx.rings.length - 1; i >= 0; i--) if ((fx.rings[i].life -= dt) <= 0) fx.rings.splice(i, 1);
    for (let i = fx.beams.length - 1; i >= 0; i--) if ((fx.beams[i].life -= dt) <= 0) fx.beams.splice(i, 1);
    fx.trauma = Math.max(0, fx.trauma - dt * 1.4);
    const sh = fx.trauma * fx.trauma * 16, t = fx.time * 40;
    fx.ox = sh * (Math.sin(t * 1.3) + Math.sin(t * 2.7) * 0.5) * 0.66; fx.oy = sh * (Math.cos(t * 1.7) + Math.sin(t * 3.1) * 0.5) * 0.66;
    fx.flashA = Math.max(0, fx.flashA - dt * 2.5);
  };

  // smoke and debris (normal blending, under the light layer)
  fx.drawSmoke = function (g) {
    for (const p of fx.parts) {
      if (p.delay > 0) continue;
      const k = p.life / p.max, sx = SX(p.x), sy = SY(p.y) - p.z;
      if (p.type === 'debris') {
        g.save(); g.translate(sx, sy); g.rotate(p.rot); g.fillStyle = p.col; g.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2);
        g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 0.35); g.restore();
        continue;
      }
      if (p.type === 'smoke') {        // legacy calls: map numeric darkness to the puff greys
        p.type = 'puff'; p.shade = Math.max(0, Math.min(4, Math.round((p.col || 0.5) * 4))); p.grow = 2.2; p.alpha = 0.6;
      }
      if (p.type !== 'puff') continue;
      const s = p.size * (1 + (1 - k) * (p.grow || 2)), a = Math.min(1, k * 1.8, (1 - k) * 8 + 0.2) * (p.alpha || 0.7);
      g.save(); g.globalAlpha = a; g.translate(sx, sy); g.rotate(p.rot);
      if (p.flat) g.scale(1, 0.55);
      g.drawImage(puff(p.v, SMOKE[p.shade || 0]), -s, -s, s * 2, s * 2);
      g.restore();
    }
  };
  // everything that emits light (additive)
  fx.drawLight = function (g) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const p of fx.parts) if (p.type === 'glowpool' && p.delay <= 0) { const k = p.life / p.max; A.glow(g, SX(p.x), SY(p.y), p.size * (0.7 + 0.3 * k), p.col, k * k * 0.8, TILT); }
    for (const t of fx.tracers) {
      const k = t.life / t.max;
      const x1 = SX(t.x1), y1 = SY(t.y1) - t.z1, x2 = SX(t.x2), y2 = SY(t.y2) - t.z2;
      const h = 1 - k, ax = x1 + (x2 - x1) * Math.max(0, h - 0.35), ay = y1 + (y2 - y1) * Math.max(0, h - 0.35), bx = x1 + (x2 - x1) * Math.min(1, h + 0.25), by = y1 + (y2 - y1) * Math.min(1, h + 0.25);
      g.strokeStyle = A.rgba(t.col, 0.18 * k); g.lineWidth = t.w * 2.5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = A.rgba(t.col, 0.95); g.lineWidth = t.w; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = Math.max(1, t.w * 0.4); g.beginPath(); g.moveTo((ax + bx) / 2, (ay + by) / 2); g.lineTo(bx, by); g.stroke();
    }
    for (const p of fx.parts) {
      if (p.delay > 0) continue;
      const k = p.life / p.max, sx = SX(p.x), sy = SY(p.y) - p.z;
      if (p.type === 'spark') {
        g.strokeStyle = A.rgba(p.col, k); g.lineWidth = 1.6; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - p.vx * 0.03, sy - (p.vy * TILT - p.vz) * 0.03); g.stroke();
      } else if (p.type === 'flame' || p.type === 'fire') {
        // fire puffs cool from white through orange to dark red; a glow sits behind them
        const col = p.type === 'fire' ? (k > 0.6 ? '#ffd27a' : k > 0.3 ? p.col : '#a8361a') : fireCol(k), s = p.size * (0.55 + (1 - k) * 0.9);
        A.glow(g, sx, sy, s * 1.3, col, k * 0.45);
        g.save(); g.globalAlpha = Math.min(1, k * 1.6) * (p.cool ? 0.55 : 0.8); g.translate(sx, sy - s * 0.3); g.rotate(Math.sin(p.rot) * 0.25); g.scale(0.75, 1.35);
        g.drawImage(puff(p.v, col), -s, -s, s * 2, s * 2); g.restore();
      } else if (p.type === 'plasma') {
        const s = p.size * (0.6 + (1 - k) * 0.7);
        A.glow(g, sx, sy, s * 1.4, p.col, k * 0.7);
        g.save(); g.globalAlpha = k; g.translate(sx, sy); g.rotate(p.rot); g.drawImage(puff(p.v, k > 0.6 ? '#e8ffff' : p.col), -s, -s, s * 2, s * 2); g.restore();
      } else if (p.type === 'flash') {
        A.glow(g, sx, sy, p.size * (1.4 - k * 0.4), p.col, k);
      } else if (p.type === 'ember' || p.type === 'mote') {
        g.fillStyle = A.rgba(p.col, k); g.fillRect(sx - 1, sy - 1, p.size, p.size);
        if (p.type === 'mote') A.glow(g, sx, sy, 8, p.col, k * 0.6);
      } else if (p.type === 'debris' && p.burning) {
        A.glow(g, sx, sy, 10, '#ff7a1a', k);
      } else if (p.type === 'pillar') {
        const gr = g.createLinearGradient(0, sy - 220, 0, sy);
        gr.addColorStop(0, A.rgba(p.col, 0)); gr.addColorStop(1, A.rgba(p.col, 0.8 * k));
        g.fillStyle = gr; g.fillRect(sx - p.size * k, sy - 220, p.size * 2 * k, 220);
        A.glow(g, sx, sy - 10, 40, p.col, k);
      }
    }
    for (const f of fx.fires) A.glow(g, SX(f.x), SY(f.y), f.rad * 2.6, '#ff6a1a', 0.35 * Math.min(1, f.t / f.max * 2) * (0.85 + 0.15 * Math.sin(fx.time * 13 + f.x)), TILT);
    for (const a of fx.arcs) {
      const k = a.life / a.max;
      const path = () => { g.beginPath(); a.pts.forEach(([x, y, z], i) => i ? g.lineTo(SX(x), SY(y) - z) : g.moveTo(SX(x), SY(y) - z)); };
      path(); g.strokeStyle = A.rgba(a.col, 0.35 * k); g.lineWidth = 6; g.stroke();
      path(); g.strokeStyle = `rgba(235,255,255,${0.95 * k})`; g.lineWidth = 1.6; g.stroke();
    }
    for (const r of fx.rings) {
      const k = r.life / r.max, rad = r.r1 + (r.r0 - r.r1) * k * k;
      g.strokeStyle = r.col + (k * 0.9) + ')'; g.lineWidth = r.w * k + 0.5;
      A.ell(g, SX(r.x), SY(r.y), rad, rad * TILT); g.stroke();
    }
    for (const b of fx.beams) {
      const k = b.life / b.max, sx = SX(b.x), sy = SY(b.y), fl = 0.85 + 0.15 * Math.sin(fx.time * 60), w = b.w * fl * (0.4 + 0.6 * Math.sin(Math.min(1, (1 - k) * 4) * Math.PI / 2)) * Math.min(1, k * 3);
      const gr = g.createLinearGradient(sx - w * 1.6, 0, sx + w * 1.6, 0);
      gr.addColorStop(0, A.rgba(b.col, 0)); gr.addColorStop(0.5, A.rgba(b.col, 0.9)); gr.addColorStop(1, A.rgba(b.col, 0));
      g.fillStyle = gr; g.fillRect(sx - w * 1.6, sy - 1600, w * 3.2, 1600);
      g.fillStyle = `rgba(255,255,255,${0.9 * k})`; g.fillRect(sx - w * 0.2, sy - 1600, w * 0.4, 1600);
      // rings of energy sliding down the beam
      for (let i = 0; i < 4; i++) { const yy = sy - ((fx.time * 900 + i * 400) % 1600); g.strokeStyle = A.rgba(b.col, 0.5 * k); g.lineWidth = 2; A.ell(g, sx, yy, w * 1.3, w * 0.4); g.stroke(); }
      A.glow(g, sx, sy, w * 3.5, b.col, k, TILT);
      A.glow(g, sx, sy, w * 1.5, '#ffffff', k, TILT);
    }
    g.restore();
  };
})();
