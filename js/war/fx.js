// VOIDFRONT effects: particles (fire, smoke, sparks, debris), tracers, shock rings, orbital beams, screen shake.
(function () {
  const A = BB.wart, W = BB.world, SX = W.SX, SY = W.SY, TILT = W.TILT;
  const MAX = 1800;
  const fx = BB.wfx = { parts: [], tracers: [], rings: [], beams: [], trauma: 0, flashA: 0, flashC: '#ffffff', time: 0, ox: 0, oy: 0, ground: null };
  const R = (a, b) => a + Math.random() * (b - a);

  function add(p) { if (fx.parts.length < MAX) fx.parts.push(p); }
  fx.part = function (type, x, y, z, o = {}) {
    add(Object.assign({ type, x, y, z, vx: 0, vy: 0, vz: 0, life: 1, max: 1, size: 4, col: '#ffffff', grav: 0, drag: 0, rot: 0, vr: 0 }, o, { max: o.life || 1 }));
  };
  fx.shake = v => { fx.trauma = Math.min(1, fx.trauma + v); };
  fx.flash = (a, c = '#ffffff') => { fx.flashA = Math.max(fx.flashA, a); fx.flashC = c; };
  fx.ring = (x, y, r0, r1, life, col, w = 3) => fx.rings.push({ x, y, r0, r1, life, max: life, col, w });
  fx.tracer = (x1, y1, z1, x2, y2, z2, col, w = 2, life = 0.08) => { if (fx.tracers.length < 400) fx.tracers.push({ x1, y1, z1, x2, y2, z2, col, w, life, max: life }); };
  fx.beam = (x, y, w, life, col) => fx.beams.push({ x, y, w, life, max: life, col });

  fx.sparks = function (x, y, z, n, col, speed = 220) {
    for (let i = 0; i < n; i++) { const a = Math.random() * A.TAU; fx.part('spark', x, y, z, { vx: Math.cos(a) * R(0.3, 1) * speed, vy: Math.sin(a) * R(0.3, 1) * speed, vz: R(20, 160), grav: 500, life: R(0.15, 0.4), col }); }
  };
  fx.smoke = function (x, y, z, n, size = 14, dark = 0.5) {
    for (let i = 0; i < n; i++) fx.part('smoke', x + R(-8, 8), y + R(-8, 8), z + R(0, 10), { vx: R(-20, 20), vy: R(-20, 20), vz: R(18, 50), drag: 1.2, life: R(1.2, 2.6), size: size * R(0.7, 1.3), col: dark });
  };
  fx.explode = function (x, y, size = 1, col = '#ff9a3a', o = {}) {
    const s = size;
    fx.part('flash', x, y, 6, { life: 0.18, size: 70 * s, col: '#fff1c8' });
    for (let i = 0; i < 10 * s + 4; i++) { const a = Math.random() * A.TAU, sp = R(30, 150) * s; fx.part('fire', x, y, R(4, 20), { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(20, 90) * s, drag: 3, life: R(0.35, 0.8), size: R(14, 30) * s, col }); }
    fx.smoke(x, y, 8, Math.ceil(7 * s), 16 * s, 0.55);
    for (let i = 0; i < 6 * s + 2; i++) { const a = Math.random() * A.TAU, sp = R(60, 260) * s; fx.part('debris', x, y, 6, { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: R(120, 360) * s, grav: 900, life: R(0.8, 1.6), size: R(2, 5) * Math.min(2, s), col: '#2a2622', vr: R(-12, 12) }); }
    fx.sparks(x, y, 10, Math.ceil(10 * s), '#ffd27a', 300 * s);
    fx.ring(x, y, 6, 70 * s, 0.45, 'rgba(255,220,170,', 4 * Math.min(2, s));
    fx.shake(Math.min(0.6, 0.12 * s));
    if (fx.ground && o.scorch !== false) W.scorch(fx.ground, x, y, 34 * s, 0.55);
  };
  // energy blast for the machine faction's weapons
  fx.zap = function (x, y, size, col) {
    fx.part('flash', x, y, 8, { life: 0.16, size: 50 * size, col });
    fx.sparks(x, y, 10, Math.ceil(12 * size), col, 260 * size);
    fx.ring(x, y, 4, 56 * size, 0.35, A.rgba(col, 1).replace(/[\d.]+\)$/, ''), 3);
    fx.smoke(x, y, 6, Math.ceil(3 * size), 12 * size, 0.35);
    fx.shake(0.08 * size);
    if (fx.ground) W.scorch(fx.ground, x, y, 26 * size, 0.4);
  };
  fx.warp = function (x, y, col) {
    fx.part('pillar', x, y, 0, { life: 0.55, size: 16, col });
    fx.ring(x, y, 4, 40, 0.4, A.rgba(col, 1).replace(/[\d.]+\)$/, ''), 2);
    for (let i = 0; i < 10; i++) fx.part('ember', x + R(-12, 12), y + R(-6, 6), R(0, 40), { vz: R(40, 120), life: R(0.4, 0.9), size: 2, col });
  };

  fx.update = function (dt) {
    fx.time += dt;
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const p = fx.parts[i];
      p.life -= dt; if (p.life <= 0) { fx.parts[i] = fx.parts[fx.parts.length - 1]; fx.parts.pop(); continue; }
      if (p.drag) { const k = Math.max(0, 1 - p.drag * dt); p.vx *= k; p.vy *= k; if (p.type !== 'smoke') p.vz *= k; }
      p.vz -= p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.vr * dt;
      if (p.z < 0) { p.z = 0; if (p.type === 'debris') { p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; } else p.vz = 0; }
    }
    for (let i = fx.tracers.length - 1; i >= 0; i--) if ((fx.tracers[i].life -= dt) <= 0) fx.tracers.splice(i, 1);
    for (let i = fx.rings.length - 1; i >= 0; i--) if ((fx.rings[i].life -= dt) <= 0) fx.rings.splice(i, 1);
    for (let i = fx.beams.length - 1; i >= 0; i--) if ((fx.beams[i].life -= dt) <= 0) fx.beams.splice(i, 1);
    fx.trauma = Math.max(0, fx.trauma - dt * 1.4);
    const sh = fx.trauma * fx.trauma * 16, t = fx.time * 40;
    fx.ox = sh * (Math.sin(t * 1.3) + Math.sin(t * 2.7) * 0.5) * 0.66; fx.oy = sh * (Math.cos(t * 1.7) + Math.sin(t * 3.1) * 0.5) * 0.66;
    fx.flashA = Math.max(0, fx.flashA - dt * 2.5);
  };

  // smoke goes under the bright stuff; everything else is additive light
  fx.drawSmoke = function (g) {
    for (const p of fx.parts) {
      if (p.type !== 'smoke' && p.type !== 'debris') continue;
      const k = p.life / p.max, sx = SX(p.x), sy = SY(p.y) - p.z;
      if (p.type === 'debris') {
        g.save(); g.translate(sx, sy); g.rotate(p.rot); g.fillStyle = p.col; g.fillRect(-p.size, -p.size * 0.6, p.size * 2, p.size * 1.2); g.restore();
        continue;
      }
      const s = p.size * (1 + (1 - k) * 2.2), a = Math.min(1, k * 1.6) * 0.32;
      const c = Math.round(20 + p.col * 40);
      g.fillStyle = `rgba(${c},${c - 2},${c - 4},${a})`; A.ell(g, sx, sy, s, s * 0.85); g.fill();
    }
  };
  fx.drawLight = function (g) {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const t of fx.tracers) {
      const k = t.life / t.max;
      const x1 = SX(t.x1), y1 = SY(t.y1) - t.z1, x2 = SX(t.x2), y2 = SY(t.y2) - t.z2;
      // a short bright slug travelling along the line, plus a faint full streak
      const h = 1 - k, ax = x1 + (x2 - x1) * Math.max(0, h - 0.35), ay = y1 + (y2 - y1) * Math.max(0, h - 0.35), bx = x1 + (x2 - x1) * Math.min(1, h + 0.25), by = y1 + (y2 - y1) * Math.min(1, h + 0.25);
      g.strokeStyle = A.rgba(t.col, 0.18 * k); g.lineWidth = t.w * 2.5; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
      g.strokeStyle = A.rgba(t.col, 0.95); g.lineWidth = t.w; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    }
    for (const p of fx.parts) {
      const k = p.life / p.max, sx = SX(p.x), sy = SY(p.y) - p.z;
      if (p.type === 'spark') {
        g.strokeStyle = A.rgba(p.col, k); g.lineWidth = 1.6; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx - p.vx * 0.03, sy - (p.vy * TILT - p.vz) * 0.03); g.stroke();
      } else if (p.type === 'fire') {
        const col = k > 0.6 ? '#ffd27a' : k > 0.3 ? p.col : '#a8361a';
        A.glow(g, sx, sy, p.size * (0.6 + k * 0.6), col, k);
      } else if (p.type === 'flash') {
        A.glow(g, sx, sy, p.size * (1.4 - k * 0.4), p.col, k);
      } else if (p.type === 'ember') {
        g.fillStyle = A.rgba(p.col, k); g.fillRect(sx - 1, sy - 1, p.size, p.size);
      } else if (p.type === 'pillar') {
        const gr = g.createLinearGradient(0, sy - 220, 0, sy);
        gr.addColorStop(0, A.rgba(p.col, 0)); gr.addColorStop(1, A.rgba(p.col, 0.8 * k));
        g.fillStyle = gr; g.fillRect(sx - p.size * k, sy - 220, p.size * 2 * k, 220);
        A.glow(g, sx, sy - 10, 40, p.col, k);
      }
    }
    for (const r of fx.rings) {
      const k = r.life / r.max, rad = r.r1 + (r.r0 - r.r1) * k * k;
      g.strokeStyle = r.col + (k * 0.9) + ')'; g.lineWidth = r.w * k + 0.5;
      A.ell(g, SX(r.x), SY(r.y), rad, rad * TILT); g.stroke();
    }
    for (const b of fx.beams) {
      const k = b.life / b.max, sx = SX(b.x), sy = SY(b.y), w = b.w * (0.4 + 0.6 * Math.sin(Math.min(1, (1 - k) * 4) * Math.PI / 2)) * Math.min(1, k * 3);
      const gr = g.createLinearGradient(sx - w, 0, sx + w, 0);
      gr.addColorStop(0, A.rgba(b.col, 0)); gr.addColorStop(0.5, A.rgba(b.col, 0.9)); gr.addColorStop(1, A.rgba(b.col, 0));
      g.fillStyle = gr; g.fillRect(sx - w, sy - 1600, w * 2, 1600);
      g.fillStyle = `rgba(255,255,255,${0.9 * k})`; g.fillRect(sx - w * 0.18, sy - 1600, w * 0.36, 1600);
      A.glow(g, sx, sy, w * 3, b.col, k, TILT);
    }
    g.restore();
  };
})();
