// VOIDFRONT tableaux: a battle scene that fills any rectangle, used by the brand kit and the OBS scenes.
(function () {
  const A = BB.wart, W = BB.world, F = A.F, TAU = Math.PI * 2;
  let groundCache = null;
  function groundCanvas() {
    if (groundCache) return groundCache;
    const c = document.createElement('canvas'), C = W.continent(2, 42);
    W.paintGround(c, C);
    const mid = C.facilities.slice().sort((a, b) => Math.hypot(a.x - C.center.x, a.y - C.center.y) - Math.hypot(b.x - C.center.x, b.y - C.center.y))[0];
    c.focus = { x: W.SX(mid.x), y: W.SY(mid.y) };
    return groundCache = c;
  }
  const CLS = ['trooper', 'trooper', 'heavy', 'trooper', 'sniper', 'medic', 'trooper', 'heavy'];

  // o: { t, mode: 'battle' | 'march' | 'calm' | 'victory', factions: [a, b], count, zoom, seed, winner }
  function tableau(g, w, h, o = {}) {
    const t = o.t || 0, mode = o.mode || 'battle', fs = o.factions || [0, 1];
    const s = Math.max(w / 1920, h / 1080) * 1.5 * (o.zoom || 1);
    const src = groundCanvas(), sw = w / s, sh = h / s, sx = src.focus.x - sw / 2, sy = src.focus.y + 40 - sh / 2;
    g.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
    const r = A.rng(o.seed || 7), us = s * 1.25;
    // central objective beacon
    A.pylon(g, w / 2, h * 0.6, { color: o.winner != null ? F[o.winner].color : A.NEUTRAL, letter: o.letter || 'B', t });
    // two (or three) squads facing each other
    const units = [];
    fs.forEach((f, i) => {
      const n = o.count || 7, side = fs.length === 1 ? 0 : i === 0 ? -1 : 1;
      for (let k = 0; k < n; k++) {
        let x = w / 2 + side * w * (0.2 + r() * 0.2), y = h * (0.5 + r() * 0.42);
        if (mode === 'calm') { x = w / 2 + side * w * (0.18 + (k % 4) * 0.06); y = h * (0.55 + Math.floor(k / 4) * 0.15 + (k % 2) * 0.03); }
        const ph = r() * TAU;
        if (mode === 'march') x = ((x - side * ((t * 30 + ph * 10) % (w * 0.2))) + w) % w;
        units.push({ f, x, y, side, cls: CLS[(k + i * 3) % CLS.length], ph, k });
      }
    });
    units.sort((a, b) => a.y - b.y);
    const shots = [];
    for (const u of units) {
      const enemies = units.filter(e => e.f !== u.f);
      const tgt = enemies.length ? enemies[(u.k * 3 + 1) % enemies.length] : null;
      let aim = u.side < 0 ? 0 : Math.PI, moving = mode === 'march', muzzle = 0;
      if (mode === 'victory') aim = u.f === o.winner ? (u.side < 0 ? -0.7 : Math.PI + 0.7) : aim;
      else if (tgt && mode === 'battle') {
        aim = Math.atan2(tgt.y - u.y, tgt.x - u.x);
        const cyc = (t * 1.3 + u.ph) % 1;
        if (cyc < 0.12) { muzzle = 1 - cyc / 0.12; shots.push([u, tgt, muzzle]); }
      }
      A.unit(g, u.x, u.y + (mode === 'calm' ? Math.sin(t * 2 + u.ph) * 0.6 : 0), us, u.f, u.cls, { aim, walk: t * 8 + u.ph, moving, muzzle, t, shield: u.k === 2 && mode === 'battle' ? 0.8 : 0 });
    }
    // tracers + impacts
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const [u, e, k] of shots) {
      const x1 = u.x + Math.cos(Math.atan2(e.y - u.y, e.x - u.x)) * 20 * us, y1 = u.y - 16 * us, x2 = e.x, y2 = e.y - 14 * us;
      g.strokeStyle = A.rgba(['#ffc46a', '#5fe8ff', '#ff7a5a'][u.f], 0.85 * k); g.lineWidth = 2 * us;
      g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 + (x2 - x1) * (1.1 - k), y1 + (y2 - y1) * (1.1 - k)); g.stroke();
      A.glow(g, x2, y2, 10 * us, '#ffd27a', k * 0.6);
    }
    if (mode === 'battle') {
      for (let i = 0; i < 2; i++) {
        const ex = w * (0.42 + i * 0.18), ey = h * (0.62 + i * 0.12), p = 0.5 + 0.5 * Math.sin(t * 2.3 + i * 2);
        A.glow(g, ex, ey, 90 * us * (0.7 + 0.3 * p), '#ff8a2a', 0.5 + 0.3 * p);
        A.glow(g, ex, ey, 30 * us, '#fff1c8', 0.4 * p);
      }
    }
    if (mode === 'victory') for (let i = 0; i < 24; i++) { const k = ((t * 0.3 + i * 0.137) % 1), x = w * ((i * 0.618) % 1), y = h * (1 - k); A.glow(g, x, y, 8 * us, F[o.winner || 0].color, 1 - k); }
    g.restore();
    if (mode === 'battle') for (let i = 0; i < 5; i++) { const x = w * (0.35 + i * 0.07), y = h * (0.5 + (i % 2) * 0.1) - ((t * 20 + i * 40) % 120); g.fillStyle = `rgba(40,38,36,${0.25 - ((t * 20 + i * 40) % 120) / 600})`; A.ell(g, x, y, 40 * us, 32 * us); g.fill(); }
    // haze + vignette
    const hz = g.createLinearGradient(0, 0, 0, h * 0.5); hz.addColorStop(0, 'rgba(14,16,22,0.85)'); hz.addColorStop(1, 'rgba(14,16,22,0)');
    g.fillStyle = hz; g.fillRect(0, 0, w, h * 0.5);
    A.overlay(g, w, h, { vig: 0.65, scan: o.scan !== false });
  }

  // a trooper portrait: head at (cx, headY), head height ≈ size
  function bust(g, cx, headY, size, fi, o = {}) {
    const s = size / 12;
    A.unit(g, cx, headY + 27 * s, s, fi, o.cls || 'trooper', { aim: o.aim != null ? o.aim : 0.15, pal: o.pal, t: o.t || 0, muzzle: o.muzzle || 0 });
  }
  // the command AI (bot account): front-facing helmet with a scanning visor. s = head height in px
  function aiHead(g, cx, cy, s, t = 0) {
    const k = s / 130;
    g.save(); g.translate(cx, cy); g.scale(k, k);
    A.glow(g, 0, -10, 190, A.VOID, 0.45);
    g.lineJoin = 'round';
    // shoulders + collar
    let gr = g.createLinearGradient(0, 70, 0, 260); gr.addColorStop(0, '#3a3550'); gr.addColorStop(1, '#141220');
    g.fillStyle = gr; A.poly(g, [[-170, 170], [-86, 84], [86, 84], [170, 170], [186, 300], [-186, 300]]); g.fill();
    g.strokeStyle = '#07080a'; g.lineWidth = 6; g.stroke();
    g.strokeStyle = A.VOID; g.lineWidth = 4; g.shadowColor = A.VOID; g.shadowBlur = 14;
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * 100, 100); g.lineTo(sd * 156, 168); g.lineTo(sd * 166, 260); g.stroke(); }
    g.shadowBlur = 0;
    g.fillStyle = '#25222f'; A.rr(g, -34, 46, 68, 56, 8); g.fill();
    for (let i = 0; i < 4; i++) { g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(-30, 54 + i * 12, 60, 4); }
    // ear modules
    for (const sd of [-1, 1]) {
      g.fillStyle = '#2a2638'; A.rr(g, sd > 0 ? 60 : -82, -34, 22, 56, 6); g.fill(); g.strokeStyle = '#07080a'; g.lineWidth = 4; g.stroke();
      g.fillStyle = A.VOIDL; g.fillRect(sd > 0 ? 66 : -76, -24, 10, 6); A.glow(g, sd * 71, -21, 18, A.VOID, 0.9);
    }
    // head
    gr = g.createLinearGradient(-60, -80, 60, 70); gr.addColorStop(0, '#77729a'); gr.addColorStop(0.5, '#4a4560'); gr.addColorStop(1, '#1d1a2b');
    g.fillStyle = gr; A.poly(g, [[-50, -74], [50, -74], [66, -26], [58, 34], [26, 66], [-26, 66], [-58, 34], [-66, -26]]);
    g.fill(); g.strokeStyle = '#07080a'; g.lineWidth = 6; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.14)'; A.poly(g, [[-46, -70], [10, -70], [-8, -40], [-58, -28]]); g.fill();
    // crest
    g.fillStyle = '#2a2638'; A.poly(g, [[-12, -74], [12, -74], [7, -104], [-7, -104]]); g.fill(); g.stroke();
    g.fillStyle = A.VOIDL; g.fillRect(-3, -100, 6, 20); A.glow(g, 0, -90, 22, A.VOID, 0.9);
    // visor with a scanning light
    g.fillStyle = '#0b0914'; A.rr(g, -56, -28, 112, 32, 12); g.fill(); g.stroke();
    const vg = g.createLinearGradient(-50, 0, 50, 0); vg.addColorStop(0, A.rgba(A.VOID, 0.4)); vg.addColorStop(0.5, A.rgba(A.VOIDL, 0.9)); vg.addColorStop(1, A.rgba(A.VOID, 0.4));
    g.fillStyle = vg; A.rr(g, -50, -22, 100, 20, 8); g.fill();
    const sx = Math.sin(t * 1.6) * 36;
    g.fillStyle = '#ffffff'; A.rr(g, sx - 12, -20, 24, 16, 6); g.fill(); A.glow(g, sx, -12, 46, A.VOID, 1);
    // cheek vents + chin light
    g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 3;
    for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(sd * 22, 20 + i * 10); g.lineTo(sd * 44, 14 + i * 10); g.stroke(); }
    g.fillStyle = A.VOIDL; g.fillRect(-10, 48, 20, 5); A.glow(g, 0, 50, 16, A.VOID, 0.8);
    g.restore();
  }
  const AI_PAL ={ key: 'cobalt', color: A.VOID, light: A.VOIDL, armor: '#4a4560', armorD: '#1d1a2b', metal: '#2a2638' };

  // HUD-style corner brackets around a rectangle
  function brackets(g, x, y, w, h, col, len = 40, lw = 3) {
    g.save(); g.strokeStyle = col; g.lineWidth = lw; g.shadowColor = col; g.shadowBlur = 10;
    for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
      g.beginPath(); g.moveTo(cx + dx * len, cy); g.lineTo(cx, cy); g.lineTo(cx, cy + dy * len); g.stroke();
    }
    g.restore();
  }

  BB.wscene = { tableau, bust, aiHead, brackets, AI_PAL, groundCanvas };
})();
