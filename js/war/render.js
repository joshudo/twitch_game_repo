// VOIDFRONT renderer: battlefield (depth-sorted), lighting, overhead labels and the tactical HUD.
(function () {
  const A = BB.wart, W = BB.world, fx = BB.wfx, G = BB.war, F = A.F, cfg = BB.cfg, TAU = Math.PI * 2;
  const SX = W.SX, SY = W.SY, TILT = W.TILT, FT = A.FT, FU = A.FU;
  const WCOL = ['#ffc46a', '#5fe8ff', '#ff7a5a'];
  const VW = 1920, VH = 1080, US = 1.32; // unit draw scale

  const ground = document.createElement('canvas'); ground.width = VW; ground.height = VH;
  let seed = 1;
  function regen() { W.paintGround(ground, G.layout, G.nf, 900 + seed++); fx.ground = ground; }
  G.onReset = regen; regen();

  const mm = (s, x) => { const v = Math.max(0, Math.ceil(s)); return `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`; };
  const GLYPHS = '#%&/\\<>01ABCDEFXZ=+';
  function decode(s, k, t) {
    const n = Math.floor(s.length * Math.min(1, k));
    let o = s.slice(0, n);
    for (let i = n; i < s.length; i++) o += s[i] === ' ' ? ' ' : GLYPHS[(Math.floor(t * 30) + i * 7) % GLYPHS.length];
    return o;
  }

  // ---------------- world ----------------
  function drawPointRings(g) {
    for (const p of G.points) {
      const x = SX(p.x), y = SY(p.y), rx = G.POINT_R, ry = G.POINT_R * TILT;
      const own = p.owner >= 0 ? F[p.owner].color : A.NEUTRAL;
      g.save();
      g.globalCompositeOperation = 'lighter';
      g.fillStyle = A.rgba(own, p.owner >= 0 ? 0.07 : 0.03); A.ell(g, x, y, rx, ry); g.fill();
      g.strokeStyle = A.rgba(own, 0.45); g.lineWidth = 2; g.setLineDash([10, 8]); g.lineDashOffset = -G.t * 20; A.ell(g, x, y, rx, ry); g.stroke(); g.setLineDash([]);
      if (p.capF >= 0 && p.prog > 0 && p.prog < 1) {
        g.strokeStyle = A.rgba(F[p.capF].color, 0.95); g.lineWidth = 5;
        g.beginPath(); g.ellipse(x, y, rx + 6, ry + 4, 0, -Math.PI / 2, -Math.PI / 2 + p.prog * TAU); g.stroke();
      }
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
      if (s.big) {
        g.setLineDash([6, 10]); g.strokeStyle = A.rgba('#ff5050', 0.6 * blink); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, y); g.stroke(); g.setLineDash([]);
        A.text(g, 'IMPACT ' + Math.max(0, s.delay - s.t).toFixed(1), x, y + rad * TILT + 18, 15, '#ff7070', { font: FT, glow: '#ff3030', blur: 8 });
      }
      g.restore();
    }
    for (const b of G.barrages) { const sx = -700 + (b.t / b.dur) * (VW + 1400); g.fillStyle = 'rgba(0,0,0,0.22)'; A.ell(g, sx + 60, SY(700), 520, 90); g.fill(); }
  }

  function drawUnit(g, u) {
    const x = SX(u.x), y = SY(u.y), s = W.depth(u.y) * US;
    if (!u.alive) {
      if (u.inPod) return;
      const k = Math.min(1, u.deadT / 0.5), fade = u.deadT > 1.6 ? Math.max(0, 1 - (u.deadT - 1.6) / 0.8) : 1;
      if (fade <= 0) return;
      if (u.kind === 'walker') return;
      A.unit(g, x, y, s, u.f, u.cls, { aim: u.aim, fall: k, alpha: fade, flash: 0 });
      return;
    }
    if (u.owner && u.kind === 'inf') { // selection ring under viewers' troopers
      g.strokeStyle = A.rgba(F[u.f].color, 0.75); g.lineWidth = 1.5; A.ell(g, x, y, 15 * s, 6 * s); g.stroke();
    }
    if (u.kind === 'walker') {
      g.strokeStyle = A.rgba(F[u.f].color, 0.8); g.lineWidth = 2; A.ell(g, x, y, 44 * s, 15 * s); g.stroke();
      A.walker(g, x, y, s * 1.05, u.f, { aim: u.aim, walk: u.walk, moving: u.moving, flash: u.flash, muzzle: u.muzzle, t: G.t });
    } else A.unit(g, x, y, s, u.f, u.cls, { aim: u.aim, walk: u.walk, moving: u.moving, flash: u.flash, muzzle: u.muzzle, shield: u.shieldHp > 0 ? Math.min(1, u.shieldHp / 40) : 0, stim: u.stimT > 0 ? 1 : 0, t: G.t });
  }

  function drawWorld(g) {
    g.drawImage(ground, 0, 0);
    drawPointRings(g);
    drawStrikeMarks(g);
    const list = [];
    for (const r of G.rocks) list.push([SY(r.y) + r.r * TILT * 0.4, 'rock', r]);
    for (const s of G.side) list.push([SY(s.hq.y) + 30, 'hq', s.hq]);
    for (const p of G.points) list.push([SY(p.y), 'pylon', p]);
    for (const u of G.units) list.push([SY(u.y), 'unit', u]);
    for (const p of G.pods) list.push([SY(p.y) + 1, 'pod', p]);
    list.sort((a, b) => a[0] - b[0]);
    for (const [, kind, o] of list) {
      if (kind === 'unit') drawUnit(g, o);
      else if (kind === 'rock') A.rock(g, o, G.t);
      else if (kind === 'hq') {
        if (!o.alive) { g.globalAlpha = 0.5; }
        A.hq(g, SX(o.x), SY(o.y), o.f, { t: G.t, hp: o.hp / o.max, turret: o.turret, tflash: o.tflash, flash: o.flash });
        g.globalAlpha = 1;
        if (o.hp < o.max * 0.5 && Math.random() < 0.3) fx.smoke(o.x + (Math.random() - 0.5) * 160, o.y, 60, 1, 14, 0.3);
      } else if (kind === 'pylon') A.pylon(g, SX(o.x), SY(o.y), { color: o.owner >= 0 ? F[o.owner].color : A.NEUTRAL, letter: o.letter, t: G.t });
      else if (kind === 'pod') A.pod(g, SX(o.x), SY(o.y), o.z, o.f, { open: o.open });
    }
    fx.drawSmoke(g);
    // beams: sniper lasers, medic tethers, shells
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const u of G.units) {
      if (!u.alive) continue;
      if (u.aimT > 0 && u.target) {
        const k = 1 - u.aimT / G.CLS.sniper.aim, x1 = SX(u.x), y1 = SY(u.y) - 16, x2 = SX(u.target.x), y2 = SY(u.target.y) - 14;
        g.strokeStyle = A.rgba(F[u.f].key === 'cobalt' ? '#6af0ff' : '#ff3030', 0.25 + 0.6 * k); g.lineWidth = 1 + k;
        g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke();
        A.glow(g, x2, y2, 8 + 6 * k, '#ff3030', 0.8);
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
  }

  // ---------------- overhead labels ----------------
  function hpBar(g, x, y, w, frac, segs, hgt = 4) {
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(x - w / 2 - 1, y - 1, w + 2, hgt + 2);
    const col = frac > 0.6 ? '#3cff6a' : frac > 0.3 ? '#ffd23a' : '#ff3b3b';
    g.fillStyle = col; g.fillRect(x - w / 2, y, w * Math.max(0, frac), hgt);
    if (segs) { g.fillStyle = 'rgba(0,0,0,0.6)'; for (let i = 1; i < segs; i++) g.fillRect(x - w / 2 + (w * i) / segs - 0.5, y, 1, hgt); }
  }
  const pipCol = { grenade: '#ff9a3a', stim: '#ff4a4a', shield: '#5fe8ff' };
  function drawLabels(g) {
    const radios = [];
    for (const u of G.units) {
      if (!u.alive || u.inPod) continue;
      const s = W.depth(u.y) * US, x = SX(u.x), top = SY(u.y) - (u.kind === 'walker' ? 92 : 44) * s;
      if (u.owner) {
        const name = u.kind === 'walker' ? '⬢ ' + u.name : u.name;
        const w = A.textW(g, name, 13, { weight: 700 });
        A.text(g, name, x, top - 8, 13, '#f4f8ff', { weight: 700, stroke: 'rgba(0,0,0,0.85)', strokeW: 3 });
        if (u.owner.vet) A.chevrons(g, x - w / 2 - 8, top - 6, u.owner.vet, '#ffd23a');
        hpBar(g, x, top, u.kind === 'walker' ? 70 : 30, u.hp / u.maxHp, u.kind === 'walker' ? 10 : 4, u.kind === 'walker' ? 5 : 3);
        if (u.kind === 'inf') {
          let px = x - 14;
          for (const k of ['grenade', 'stim', 'shield']) for (let i = 0; i < u.owner.charges[k]; i++) { g.fillStyle = pipCol[k]; g.fillRect(px, top + 6, 3, 3); px += 4; }
        }
        if (u.radio) radios.push(u);
      } else if (u.hp < u.maxHp) hpBar(g, x, top + 4, 20, u.hp / u.maxHp, 0, 2);
      if (u.ack) {
        const k = 1 - u.ack.t / 1.8, sc = k < 0.15 ? k / 0.15 * 1.3 : 1.3 - Math.min(0.3, (k - 0.15) * 2), a = Math.min(1, u.ack.t * 2);
        g.save(); g.globalAlpha = a; const iy = top - 34 - k * 10;
        g.fillStyle = 'rgba(8,12,16,0.85)'; A.ell(g, x, iy, 13 * sc, 13 * sc); g.fill();
        g.strokeStyle = F[u.f].color; g.lineWidth = 1.5; g.stroke();
        A.icon(g, u.ack.icon === 'join' ? 'join' : u.ack.icon, x, iy, 16 * sc, F[u.f].light);
        g.restore();
      }
    }
    radios.sort((a, b) => b.radio.t - a.radio.t).slice(0, 9).forEach(u => {
      const s = W.depth(u.y) * US, x = SX(u.x), y = SY(u.y) - 44 * s - 34;
      const txt = u.radio.text, w = Math.min(320, A.textW(g, txt, 14, { weight: 600 }) + 22), a = Math.min(1, u.radio.t * 2, (4.5 - u.radio.t) * 6);
      g.save(); g.globalAlpha = a;
      const bx = Math.max(8, Math.min(VW - w - 8, x - w / 2));
      g.fillStyle = 'rgba(6,10,14,0.86)'; A.rr(g, bx, y - 24, w, 24, 3); g.fill();
      g.strokeStyle = A.rgba(F[u.f].color, 0.6); g.lineWidth = 1; g.stroke();
      g.fillStyle = F[u.f].color; g.fillRect(bx, y - 24, 3, 24);
      g.beginPath(); g.moveTo(x - 5, y); g.lineTo(x, y + 7); g.lineTo(x + 5, y); g.fill();
      A.text(g, txt, bx + 11, y - 12, 14, '#e8f2ff', { align: 'left', weight: 600 });
      g.restore();
    });
    // HQ labels + hull bars
    for (const s of G.side) {
      const h = s.hq, x = SX(h.x), y = SY(h.y) - 200;
      A.text(g, F[h.f].short + ' COMMAND', x, y - 12, 13, F[h.f].light, { font: FT, spacing: 2, stroke: 'rgba(0,0,0,0.8)', strokeW: 3 });
      hpBar(g, x, y, 150, h.hp / h.max, 20, 5);
    }
  }

  // ---------------- HUD ----------------
  function factionPanel(g, f, x, y, w) {
    const s = G.side[f], fc = F[f], h = 98;
    A.panel(g, x, y, w, h, { accent: fc.color });
    A.emblem(g, x + 50, y + 48, 58, f, { glow: true });
    A.text(g, fc.short, x + 92, y + 28, 22, fc.color, { align: 'left', font: FT, weight: 800, spacing: 2, glow: fc.color, blur: 10 });
    const enlisted = G.units.filter(u => u.f === f && u.owner && u.kind === 'inf').length;
    A.text(g, `${enlisted} ENLISTED · ${s.kills} KILLS`, x + 93, y + 52, 15, '#9fb0bf', { align: 'left', weight: 600, spacing: 1 });
    const ord = s.focus >= 0 ? `${s.order === 'hold' ? 'HOLD' : 'TAKE'} ${W.NATO[G.points[s.focus].letter]}` : s.order === 'hold' ? 'HOLD THE LINE' : 'PUSH FORWARD';
    const fresh = G.t - s.orderT < 2.5;
    if (fresh) { const ow = A.textW(g, '▸ ' + ord, 15, { weight: 700, spacing: 1 }); g.fillStyle = A.rgba(fc.color, 0.25 + 0.2 * Math.sin(G.t * 14)); g.fillRect(x + 88, y + 64, ow + 12, 21); }
    A.text(g, '▸ ' + ord, x + 93, y + 74, 15, fresh ? '#ffffff' : fc.light, { align: 'left', weight: 700, spacing: 1 });
    const votes = s.tally.push + s.tally.hold;
    if (votes) A.text(g, `${s.tally.push}▲ ${s.tally.hold}■`, x + w - 18, y + 74, 13, '#7f8f9c', { align: 'right', weight: 600 });
    A.text(g, String(s.score), x + w - 18, y + 36, 40, '#ffffff', { align: 'right', font: FT, weight: 800, glow: fc.color, blur: 14 });
    // progress toward the score limit
    const bx = x + 14, bw = w - 28, by = y + h - 9, k = Math.min(1, s.score / cfg.scoreLimit);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(bx, by, bw, 4);
    g.fillStyle = fc.color; g.fillRect(bx, by, bw * k, 4); A.glow(g, bx + bw * k, by + 2, 14, fc.color, 0.8);
  }
  function timerPanel(g) {
    const w = 420, x = VW / 2 - w / 2, y = 8, h = 108;
    A.panel(g, x, y, w, h, { accent: '#9fd8ff' });
    const label = G.state === 'briefing' ? 'BRIEFING' : G.state === 'war' ? `WAR ${G.warNo}` : 'DEBRIEF';
    A.text(g, label, VW / 2, y + 20, 14, '#8fb4cc', { font: FT, spacing: 4 });
    const hot = G.state === 'war' && G.timer < 30;
    A.text(g, mm(G.timer), VW / 2, y + 52, 40, hot ? '#ff6060' : '#eaf6ff', { font: FT, weight: 800, glow: hot ? '#ff2020' : '#4ab8ff', blur: 12 });
    const n = G.points.length, cw = 54, gap = 10, sx = VW / 2 - (n * cw + (n - 1) * gap) / 2;
    G.points.forEach((p, i) => {
      const cx = sx + i * (cw + gap), cy = y + 76;
      const own = p.owner >= 0 ? F[p.owner].color : '#56636e';
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(cx, cy, cw, 22);
      if (p.owner >= 0) { g.fillStyle = A.rgba(own, 0.35); g.fillRect(cx, cy, cw, 22); }
      if (p.capF >= 0 && p.prog < 1 && p.prog > 0) { g.fillStyle = A.rgba(F[p.capF].color, 0.75); g.fillRect(cx, cy + 18, cw * p.prog, 4); }
      g.strokeStyle = p.contested && Math.sin(G.t * 12) > 0 ? '#ffffff' : own; g.lineWidth = 1.5; g.strokeRect(cx + 0.5, cy + 0.5, cw - 1, 21);
      A.text(g, p.letter, cx + cw / 2, cy + 11, 15, p.owner >= 0 ? '#ffffff' : '#a9b6c0', { font: FT, weight: 800 });
    });
  }
  function hudTop(g) {
    timerPanel(g);
    if (G.nf === 2) { factionPanel(g, 0, 16, 18, 560); factionPanel(g, 1, VW - 576, 18, 560); }
    else { factionPanel(g, 0, 16, 18, 520); factionPanel(g, 1, VW - 536, 18, 520); factionPanel(g, 2, VW / 2 - 260, VH - 106, 520); }
  }

  function killFeed(g) {
    let y = 132, shown = 0;
    for (let i = G.feed.length - 1; i >= 0 && shown < (G.nf === 3 ? 4 : 6); i--) {
      const e = G.feed[i], age = G.t - e.t; if (age > 8) continue;
      const a = Math.min(1, (8 - age) * 1.5, age * 6);
      const kw = A.textW(g, e.k, 15), vw = A.textW(g, e.v, 15), w = kw + vw + 64, x = VW - 20 - w;
      g.save(); g.globalAlpha = a;
      g.fillStyle = 'rgba(6,10,14,0.78)'; g.fillRect(x, y, w, 26);
      g.fillStyle = e.kf >= 0 ? F[e.kf].color : '#888'; g.fillRect(x, y, 3, 26);
      A.text(g, e.k, x + 12, y + 13, 15, e.kf >= 0 ? F[e.kf].light : '#ccc', { align: 'left', weight: 700 });
      A.icon(g, { orbital: 'orbital', grenade: 'grenade', pod: 'pod', heavy: 'heavy', sniper: 'sniper', walker: 'walker', turret: 'hold' }[e.w] || 'trooper', x + kw + 32, y + 13, 16, '#c9d4dc');
      A.text(g, e.v, x + kw + 52, y + 13, 15, F[e.vf].light, { align: 'left', weight: 700, alpha: 0.85 });
      g.restore();
      y += 30; shown++;
    }
  }
  function commsLog(g) {
    let y = 140;
    const list = G.comms.filter(c => G.t - c.t < 18).slice(-6);
    if (!list.length) return;
    A.text(g, '◢ COMMS', 24, y - 14, 12, '#6f8696', { align: 'left', font: FT, spacing: 3 });
    for (const c of list) {
      const a = Math.min(1, (18 - (G.t - c.t)) / 2);
      const col = c.f >= 0 ? F[c.f].color : '#8a96a0';
      g.save(); g.globalAlpha = a;
      const tag = c.f >= 0 ? F[c.f].tag : 'CIV', head = `${tag} ${c.name}:`;
      const hw = A.textW(g, head, 15);
      g.fillStyle = 'rgba(6,10,14,0.6)'; g.fillRect(16, y - 2, Math.min(560, hw + A.textW(g, c.text, 15, { weight: 500 }) + 26), 24);
      A.text(g, head, 24, y + 10, 15, col, { align: 'left', weight: 700 });
      A.text(g, c.text, 30 + hw, y + 10, 15, '#d7e2ea', { align: 'left', weight: 500 });
      g.restore();
      y += 27;
    }
  }

  function minimap(g) {
    const x = 16, y = VH - 222, w = 330, h = 206;
    A.panel(g, x, y, w, h, { accent: '#9fd8ff', cut: 12 });
    const ix = x + 12, iy = y + 12, iw = w - 24, ih = h - 24;
    g.drawImage(ground, 0, W.Y0, VW, W.WH * TILT, ix, iy, iw, ih);
    g.fillStyle = 'rgba(0,10,20,0.35)'; g.fillRect(ix, iy, iw, ih);
    const P = (wx, wy) => [ix + wx / W.WW * iw, iy + wy / W.WH * ih];
    for (const r of G.rocks) { const [a, b] = P(r.x, r.y); g.fillStyle = '#3d3934'; A.ell(g, a, b, r.r / W.WW * iw, r.r / W.WH * ih); g.fill(); }
    for (const p of G.points) {
      const [a, b] = P(p.x, p.y), col = p.owner >= 0 ? F[p.owner].color : '#9aa7b1';
      g.strokeStyle = col; g.lineWidth = 1.5; g.strokeRect(a - 8, b - 8, 16, 16);
      A.text(g, p.letter, a, b + 1, 11, col, { font: FT, weight: 800 });
    }
    for (const s of G.side) { const [a, b] = P(s.hq.x, s.hq.y); g.fillStyle = F[s.f].color; g.fillRect(a - 9, b - 7, 18, 14); g.strokeStyle = '#000'; g.strokeRect(a - 9, b - 7, 18, 14); }
    for (const u of G.units) {
      if (!u.alive || u.inPod) continue;
      const [a, b] = P(u.x, u.y), sz = u.kind === 'walker' ? 5 : u.owner ? 3 : 2;
      g.fillStyle = u.owner ? F[u.f].light : F[u.f].color; g.fillRect(a - sz / 2, b - sz / 2, sz, sz);
    }
    for (const s of G.strikes) if (!s.done) { const [a, b] = P(s.x, s.y); g.strokeStyle = Math.sin(G.t * 20) > 0 ? '#ff4040' : '#fff'; g.lineWidth = 1.5; A.ell(g, a, b, 8, 6); g.stroke(); }
    g.strokeStyle = 'rgba(160,210,255,0.5)'; g.lineWidth = 1; g.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);
  }

  const CARD = [
    ['join', '!join', 'ENLIST'], ['push', '!push', 'ATTACK'], ['hold', '!hold', 'DEFEND'], ['focus', '!a !b !c', 'FOCUS'], ['grenade', '!grenade', 'LOAD'],
    ['stim', '!stim', 'LOAD'], ['shield', '!shield', 'LOAD'], ['heavy', '!heavy', 'CLASS'], ['medic', '!medic', 'CLASS'], ['sniper', '!sniper', 'CLASS'],
    ['pod', 'tierPod', 'DROP POD'], ['orbital', 'tierOrbital', 'ORBITAL'], ['walker', 'tierWalker', 'WALKER'], ['capital', 'tierCapital', 'CAPITAL'], ['sub', 'sub', 'VETERAN'],
  ];
  const money = v => cfg.currency + v;
  function commandCard(g) {
    const w = 476, h = 238, x = VW - w - 16, y = VH - h - 16;
    A.panel(g, x, y, w, h, { accent: '#ffd27a', title: 'COMMAND CARD · TYPE IN CHAT', titleSize: 13 });
    const bw = 86, bh = 60, gx = x + 14, gy = y + 38;
    CARD.forEach(([ic, cmd, lbl], i) => {
      const bx = gx + (i % 5) * (bw + 4), by = gy + Math.floor(i / 5) * (bh + 4);
      const paid = i >= 10;
      g.fillStyle = paid ? 'rgba(60,42,10,0.75)' : 'rgba(14,22,30,0.85)'; g.fillRect(bx, by, bw, bh);
      g.strokeStyle = paid ? '#a8822e' : '#3c5262'; g.lineWidth = 1.5; g.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.fillRect(bx + 2, by + 2, bw - 4, 14);
      A.icon(g, ic, bx + 20, by + 22, 22, paid ? '#ffd27a' : '#9fe0ff');
      const top = paid ? (cmd === 'sub' ? 'SUB' : money(cfg[cmd])) : cmd;
      A.text(g, top, bx + bw - 6, by + 15, paid ? 15 : 12, paid ? '#ffe7a8' : '#d8ecf8', { align: 'right', font: paid ? FT : FU, weight: 800 });
      A.text(g, lbl, bx + bw / 2, by + bh - 11, 12, paid ? '#e8c47a' : '#88a4b6', { weight: 700, spacing: 1 });
    });
  }

  function callouts(g) {
    let y = 250;
    for (const c of G.callouts) {
      const k = c.t / c.dur, inK = Math.min(1, c.t / 0.35), out = Math.min(1, (c.dur - c.t) / 0.4);
      const size = c.big ? 76 : 44, str = decode(c.text, inK, c.t);
      g.save(); g.globalAlpha = out;
      const lw = (A.textW(g, c.text, size, { font: FT, weight: 800, spacing: 6 }) / 2 + 40) * Math.min(1, c.t * 4);
      const grd = g.createLinearGradient(VW / 2 - lw - 200, 0, VW / 2 + lw + 200, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.25, 'rgba(0,0,0,0.55)'); grd.addColorStop(0.75, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(VW / 2 - lw - 200, y - size * 0.75, lw * 2 + 400, size * 1.5 + (c.sub ? 26 : 0));
      g.strokeStyle = A.rgba(c.col, 0.7); g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(VW / 2 - lw - 120, y - size * 0.75); g.lineTo(VW / 2 + lw + 120, y - size * 0.75); g.stroke();
      A.text(g, str, VW / 2, y, size, c.col, { font: FT, weight: 800, spacing: 6, glow: c.col, blur: 18 });
      if (c.sub) A.text(g, c.sub, VW / 2, y + size * 0.62 + 6, 18, '#c9d6e0', { weight: 700, spacing: 3 });
      g.restore();
      y += size * 1.5 + (c.sub ? 34 : 10);
    }
  }
  function banners(g) {
    // support banners stack upward from the bottom middle, between the minimap and the command card
    let y = G.nf === 3 ? VH - 120 : VH - 24;
    for (const b of G.banners.slice(-3).reverse()) {
      const inK = Math.min(1, b.t * 5), out = Math.min(1, (b.dur - b.t) * 2), fc = F[b.f];
      const w = b.big ? 760 : 640, h = b.big ? 92 : 74, x = VW / 2 - w / 2; y -= h;
      g.save(); g.globalAlpha = out; g.translate(0, (1 - inK) * 40);
      A.panel(g, x, y, w, h, { accent: '#ffd27a', bottomAccent: true, top: 'rgba(44,34,14,0.94)', bottom: 'rgba(16,12,6,0.94)' });
      A.emblem(g, x + 46, y + h / 2, 52, b.f, { glow: true });
      const fit = (s, size, o) => Math.min(size, size * (w - 110) / Math.max(1, A.textW(g, s, size, o)));
      const head = `${b.name.toUpperCase()}  ·  ${b.src.toUpperCase()}`, hs = { font: FT, weight: 800 };
      A.text(g, head, x + 88, y + 26, fit(head, b.big ? 24 : 20, hs), '#ffe7a8', { align: 'left', font: FT, weight: 800, glow: '#ffb020', blur: 10 });
      const line = (b.effects.join('  +  ') || 'SUPPORT RECEIVED') + (b.queued ? '  (deploys when the war starts)' : ''), ls = { weight: 700, spacing: 2 };
      A.text(g, line, x + 88, y + h - 24, fit(line, b.big ? 20 : 17, ls), fc.light, { align: 'left', weight: 700, spacing: 2 });
      g.restore();
      y -= 10;
    }
  }

  // ---------------- briefing / debrief screens ----------------
  function briefing(g) {
    g.fillStyle = 'rgba(4,8,12,0.45)'; g.fillRect(0, 0, VW, VH);
    // holographic grid sweep
    g.save(); g.globalCompositeOperation = 'lighter'; g.strokeStyle = 'rgba(80,180,255,0.06)'; g.lineWidth = 1;
    for (let x = 0; x < VW; x += 64) { g.beginPath(); g.moveTo(x, W.Y0); g.lineTo(x, VH); g.stroke(); }
    for (let y = W.Y0; y < VH; y += 64 * TILT) { g.beginPath(); g.moveTo(0, y); g.lineTo(VW, y); g.stroke(); }
    const sweep = (G.t * 300) % (VW + 400) - 200;
    const sg = g.createLinearGradient(sweep - 120, 0, sweep + 20, 0); sg.addColorStop(0, 'rgba(80,180,255,0)'); sg.addColorStop(1, 'rgba(80,180,255,0.10)');
    g.fillStyle = sg; g.fillRect(sweep - 120, W.Y0, 140, VH);
    g.restore();
    const w = 1180, h = 560, x = VW / 2 - w / 2, y = 190;
    A.panel(g, x, y, w, h, { accent: '#9fd8ff', bottomAccent: true, alpha: 0.95 });
    A.text(g, `WAR ${G.warNo} · OPERATIONAL BRIEFING`, VW / 2, y + 40, 30, '#eaf6ff', { font: FT, weight: 800, spacing: 5, glow: '#4ab8ff', blur: 12 });
    const humansN = [...G.roster.values()].filter(r => r.unit).length;
    const waiting = humansN < cfg.minPlayers;
    A.text(g, waiting ? 'AWAITING RECRUITS — TYPE !join IN CHAT' : `DEPLOYMENT IN ${mm(G.timer)}`, VW / 2, y + 80, 22, waiting ? '#ffd27a' : '#ff8a6a', { font: FT, weight: 700, spacing: 3, alpha: 0.75 + 0.25 * Math.sin(G.t * 4) });
    const cw = (w - 60) / G.nf;
    for (let f = 0; f < G.nf; f++) {
      const cx = x + 30 + f * cw, fc = F[f];
      g.fillStyle = A.rgba(fc.color, 0.06); g.fillRect(cx + 6, y + 108, cw - 12, 300);
      g.strokeStyle = A.rgba(fc.color, 0.4); g.lineWidth = 1; g.strokeRect(cx + 6.5, y + 108.5, cw - 13, 299);
      A.emblem(g, cx + cw / 2, y + 168, 84, f, { glow: true });
      A.text(g, fc.name, cx + cw / 2, y + 232, 22, fc.color, { font: FT, weight: 800, spacing: 2, glow: fc.color, blur: 10 });
      A.text(g, `"${fc.motto}"`, cx + cw / 2, y + 258, 16, '#9fb0bf', { weight: 600 });
      const list = [...G.roster.values()].filter(r => r.unit && r.f === f).sort((a, b) => b.lastSeen - a.lastSeen);
      A.text(g, `${list.length} ENLISTED`, cx + cw / 2, y + 288, 18, '#eaf6ff', { font: FT, weight: 700, spacing: 2 });
      const names = list.slice(0, 6).map(r => r.name).join(' · ') + (list.length > 6 ? ` +${list.length - 6}` : '');
      A.text(g, names || '—', cx + cw / 2, y + 318, 15, fc.light, { weight: 600 });
      A.text(g, `!join ${fc.key}`, cx + cw / 2, y + 370, 22, '#ffffff', { font: FT, weight: 800, stroke: 'rgba(0,0,0,0.6)', strokeW: 4 });
    }
    const ly = y + 446;
    A.text(g, 'ORDERS ARE VOTED BY CHAT  ·  !push  !hold  !a !b !c   ·   LOAD ABILITIES  !grenade  !stim  !shield   ·   CLASS  !heavy  !medic  !sniper', VW / 2, ly, 17, '#c9d6e0', { weight: 700, spacing: 1 });
    A.text(g, `SUPPORT YOUR SIDE:  ${money(cfg.tierPod)} DROP POD   ·   ${money(cfg.tierOrbital)} ORBITAL STRIKE   ·   ${money(cfg.tierWalker)} ASSAULT WALKER   ·   ${money(cfg.tierCapital)} CAPITAL BARRAGE   ·   bits & subs count too`, VW / 2, ly + 34, 17, '#ffd27a', { weight: 700, spacing: 1 });
    A.text(g, 'Your trooper fights on its own. Your orders, class and support decide the war.', VW / 2, ly + 72, 16, '#7f93a2', { weight: 600 });
  }
  function debrief(g) {
    const r = G.result; if (!r) return;
    g.fillStyle = 'rgba(4,6,10,0.55)'; g.fillRect(0, 0, VW, VH);
    const fc = F[r.winner], w = 1100, h = 600, x = VW / 2 - w / 2, y = 200;
    A.panel(g, x, y, w, h, { accent: fc.color, bottomAccent: true, alpha: 0.96 });
    A.emblem(g, VW / 2, y + 110, 150, r.winner, { glow: true });
    A.text(g, `${fc.name}`, VW / 2, y + 220, 44, fc.color, { font: FT, weight: 900, spacing: 6, glow: fc.color, blur: 22 });
    A.text(g, 'VICTORY', VW / 2, y + 268, 26, '#eaf6ff', { font: FT, weight: 800, spacing: 14 });
    const why = r.reason === 'hq' ? `${F[r.fallen].short} HEADQUARTERS DESTROYED` : r.reason === 'score' ? 'SCORE LIMIT REACHED' : r.reason === 'time' ? 'HIGHEST SCORE WHEN TIME EXPIRED' : 'CEASEFIRE';
    A.text(g, why, VW / 2, y + 302, 16, '#9fb0bf', { weight: 700, spacing: 3 });
    A.text(g, r.scores.map((s, i) => `${F[i].short} ${s}`).join('   ·   '), VW / 2, y + 336, 20, '#eaf6ff', { font: FT, weight: 700, spacing: 2 });
    const cards = [['TOP GUN', r.mvp, m => `${m.war.kills} KILLS`, 'trooper'], ['OBJECTIVES', r.capper, m => `${m.war.caps} CAPTURES`, 'focus'], ['WAR BACKER', r.backer, m => `${money(Math.round(m.war.given * 100) / 100)} SUPPORT`, 'sub']];
    const cw = 320, cx0 = VW / 2 - (cw * 3 + 40) / 2;
    cards.forEach(([title, m, line, ic], i) => {
      const cx = cx0 + i * (cw + 20), cy = y + 380;
      A.panel(g, cx, cy, cw, 130, { accent: m ? F[m.f].color : '#56636e', cut: 10 });
      A.icon(g, ic, cx + 34, cy + 40, 28, '#ffd27a');
      A.text(g, title, cx + 62, cy + 34, 15, '#ffd27a', { align: 'left', font: FT, weight: 700, spacing: 3 });
      A.text(g, m ? m.name : '—', cx + cw / 2, cy + 74, 26, m ? F[m.f].light : '#56636e', { weight: 700 });
      A.text(g, m ? line(m) : 'nobody yet', cx + cw / 2, cy + 104, 16, '#9fb0bf', { weight: 700, spacing: 2 });
    });
    A.text(g, `NEXT BRIEFING IN ${Math.ceil(G.timer)}  ·  TYPE !join TO ENLIST`, VW / 2, y + h - 28, 18, '#eaf6ff', { font: FT, weight: 700, spacing: 3, alpha: 0.7 + 0.3 * Math.sin(G.t * 4) });
  }

  // connection status: always visible for the first 20 s, then only problems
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
    A.text(g, txt, VW / 2, VH - (G.nf === 3 ? 118 : 14), 15, bad ? '#ff7070' : '#7f93a2', { weight: 600, stroke: 'rgba(0,0,0,0.7)', strokeW: 3 });
  }

  // ---------------- frame ----------------
  BB.wrender = function (g) {
    g.fillStyle = '#0a0b0d'; g.fillRect(0, 0, VW, VH);
    g.save(); g.translate(fx.ox, fx.oy);
    drawWorld(g);
    drawLabels(g);
    for (const b of G.barrages) A.capital(g, -700 + (b.t / b.dur) * (VW + 1400), 190, 0.8, b.f, G.t);
    g.restore();
    if (fx.flashA > 0) { g.fillStyle = A.rgba(fx.flashC, fx.flashA * 0.6); g.fillRect(0, 0, VW, VH); }
    A.overlay(g, VW, VH, { vig: 0.5 });
    if (G.state === 'briefing') briefing(g);
    if (G.state === 'debrief') debrief(g);
    hudTop(g);
    if (G.state === 'war') { killFeed(g); commsLog(g); }
    minimap(g); commandCard(g);
    if (G.state !== 'debrief') callouts(g);
    banners(g);
    status(g);
  };
})();
