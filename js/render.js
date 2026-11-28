// Rendering: world (background, platform, blobs, meteors) and HUD.
(function () {
  const G = BB.game, fx = BB.fx, cfg = BB.cfg;
  const W = 1920, H = 1080, PY = G.PY;
  const FONT = '"Lilita One", "Arial Black", sans-serif';
  const INK = '#1a1030';

  // pre-generated background stars + hills
  const stars = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * 700, r: Math.random() * 2 + 0.5, p: Math.random() * 6 }));
  const hills = [0, 1, 2].map(l => Array.from({ length: 12 }, (_, i) => ({ x: i * 190 - 100, h: 120 + Math.random() * 180 - l * 50 })));

  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function txt(g, s, x, y, size, color = '#fff', align = 'center', stroke = true) {
    g.font = `${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (stroke) { g.lineWidth = Math.max(4, size * 0.18); g.strokeStyle = INK; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y);
  }
  BB.txt = txt;

  function background(g) {
    if (cfg.transparent) { g.clearRect(0, 0, W, H); return; }
    const sky = g.createLinearGradient(0, 0, 0, H);
    const danger = G.state === 'fight' ? Math.min(1, Math.max(0, 1 - G.plat.half / 700) * 1.3) : 0;
    sky.addColorStop(0, mix('#1b0f3b', '#3b0f1f', danger));
    sky.addColorStop(0.55, mix('#4a1d6e', '#8a1d3a', danger));
    sky.addColorStop(1, mix('#ff6b9a', '#ff7b3b', danger));
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const s of stars) {
      g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(fx.time * 1.5 + s.p));
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    // big moon
    g.fillStyle = '#ffe9c4'; g.globalAlpha = 0.9; g.beginPath(); g.arc(1560, 220, 90, 0, 7); g.fill();
    g.globalAlpha = 0.15; g.beginPath(); g.arc(1560, 220, 140, 0, 7); g.fill(); g.globalAlpha = 1;
    // parallax hills
    const cols = ['#3a1a5c', '#2c1349', '#1e0c35'];
    hills.forEach((layer, l) => {
      const off = (fx.time * (6 + l * 10)) % 190;
      g.fillStyle = cols[l]; g.beginPath(); g.moveTo(0, H);
      for (const p of layer) g.lineTo(p.x - off, H - 120 - p.h + l * 60);
      g.lineTo(W + 300, H); g.closePath(); g.fill();
    });
  }
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = (pa >> 16) + ((pb >> 16) - (pa >> 16)) * t, gg = ((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t, bl = (pa & 255) + ((pb & 255) - (pa & 255)) * t;
    return `rgb(${r | 0},${gg | 0},${bl | 0})`;
  }

  function platform(g) {
    const P = G.plat, x0 = P.cx - P.half, w = P.half * 2, T = G.PLAT_THICK;
    // glow under
    g.fillStyle = 'rgba(255,120,200,0.18)'; rr(g, x0 - 20, PY + T - 10, w + 40, 40, 20); g.fill();
    // stone body
    g.fillStyle = '#5d4f6e'; rr(g, x0, PY, w, T, 18); g.fill();
    g.fillStyle = '#4a3e59'; rr(g, x0, PY + T * 0.5, w, T * 0.5, 14); g.fill();
    // bricks
    g.strokeStyle = '#3e3349'; g.lineWidth = 4;
    for (let x = x0 + 60; x < x0 + w - 20; x += 120) { g.beginPath(); g.moveTo(x, PY + 22); g.lineTo(x, PY + T - 8); g.stroke(); }
    // grass top with wobble
    g.fillStyle = '#67c96b'; rr(g, x0 - 6, PY - 8, w + 12, 24, 12); g.fill();
    g.fillStyle = '#8be38d'; rr(g, x0 + 4, PY - 6, w - 8, 8, 4); g.fill();
    g.fillStyle = '#67c96b';
    for (let x = x0 + 14; x < x0 + w - 10; x += 34) {
      const h = 10 + Math.sin(x * 0.3 + fx.time * 3) * 3;
      g.beginPath(); g.moveTo(x, PY + 14); g.lineTo(x + 8, PY + 14 + h); g.lineTo(x + 16, PY + 14); g.fill();
    }
    // danger stripes at the edges while shrinking
    if (G.state === 'fight' && P.half < 690) {
      const a = 0.4 + 0.4 * Math.sin(fx.time * 10);
      g.fillStyle = `rgba(255,60,80,${a})`;
      g.fillRect(x0, PY - 8, 14, T + 8); g.fillRect(x0 + w - 14, PY - 8, 14, T + 8);
    }
  }

  function blob(g, b) {
    const ghost = !b.alive;
    if (ghost && !b.ghost) return;
    const r = b.r;
    // trail
    for (let i = 0; i < b.trail.length; i++) {
      const t = b.trail[i]; g.globalAlpha = (i / b.trail.length) * 0.35;
      g.fillStyle = b.color; g.beginPath(); g.arc(t.x, t.y, t.r * (0.5 + 0.5 * i / b.trail.length), 0, 7); g.fill();
    }
    g.globalAlpha = ghost ? 0.45 + 0.1 * Math.sin(fx.time * 4 + b.x) : 1;

    // shadow on platform
    if (!ghost && Math.abs(b.x - G.plat.cx) < G.plat.half && b.y < PY) {
      const k = Math.max(0.2, 1 - (PY - b.y) / 600);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(b.x, PY + 2, r * k, r * 0.25 * k, 0, 0, 7); g.fill();
    }

    g.save(); g.translate(b.x, b.y + (ghost ? 0 : r * (1 - b.sy)));
    // lean into velocity
    if (!ghost) g.rotate(Math.max(-0.35, Math.min(0.35, b.vx / 4000)));
    g.scale(b.sx, b.sy);

    // giant aura
    if (b.giantT > 0 && !ghost) {
      g.fillStyle = `rgba(255,210,63,${0.25 + 0.15 * Math.sin(fx.time * 12)})`;
      g.beginPath(); g.arc(0, 0, r * 1.25, 0, 7); g.fill();
    }
    // body
    const hurt = b.hurtT > 0;
    g.fillStyle = hurt && Math.sin(fx.time * 60) > 0 ? '#ffffff' : b.color;
    g.strokeStyle = INK; g.lineWidth = Math.max(3, r * 0.14);
    g.beginPath();
    if (ghost) { // ghost tail
      g.arc(0, 0, r, Math.PI, 0); for (let i = 0; i <= 4; i++) g.lineTo(r - i * r / 2, r + (i % 2 ? -r * 0.25 : r * 0.15));
      g.closePath();
    } else g.arc(0, 0, r, 0, 7);
    g.fill(); g.stroke();
    // shine
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(-r * 0.35, -r * 0.4, r * 0.28, r * 0.18, -0.6, 0, 7); g.fill();
    // belly darker
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.ellipse(0, r * 0.45, r * 0.7, r * 0.35, 0, 0, Math.PI); g.fill();

    // face
    const look = Math.max(-1, Math.min(1, b.vx / 700)), lookY = Math.max(-1, Math.min(1, b.vy / 900));
    const ex = r * 0.32, ey = -r * 0.12, er = r * 0.24;
    const blink = b.blinkT < 0;
    for (const s of [-1, 1]) {
      const x = s * ex + look * r * 0.12;
      if (ghost || (hurt && b.hitstunT > 0)) { // X eyes
        g.strokeStyle = INK; g.lineWidth = r * 0.09;
        g.beginPath(); g.moveTo(x - er * 0.6, ey - er * 0.6); g.lineTo(x + er * 0.6, ey + er * 0.6); g.moveTo(x + er * 0.6, ey - er * 0.6); g.lineTo(x - er * 0.6, ey + er * 0.6); g.stroke();
      } else if (blink) {
        g.strokeStyle = INK; g.lineWidth = r * 0.08; g.beginPath(); g.moveTo(x - er, ey); g.lineTo(x + er, ey); g.stroke();
      } else {
        g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, ey, er, er * 1.15, 0, 0, 7); g.fill();
        g.fillStyle = INK; g.beginPath(); g.arc(x + look * er * 0.45, ey + lookY * er * 0.4, er * 0.55, 0, 7); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(x + look * er * 0.45 - er * 0.2, ey + lookY * er * 0.4 - er * 0.2, er * 0.18, 0, 7); g.fill();
      }
      // angry brows while attacking
      if (b.attackT > 0 && !ghost) {
        g.strokeStyle = INK; g.lineWidth = r * 0.1;
        g.beginPath(); g.moveTo(x - er * s, ey - er * 1.5); g.lineTo(x + er * s, ey - er * 1.0); g.stroke();
      }
    }
    // mouth
    g.fillStyle = INK; g.strokeStyle = INK; g.lineWidth = r * 0.08;
    const my = r * 0.35 + lookY * r * 0.05, mx = look * r * 0.1;
    if (hurt || ghost) { g.beginPath(); g.ellipse(mx, my, r * 0.13, r * 0.17, 0, 0, 7); g.fill(); }
    else if (b.attackT > 0) { g.beginPath(); g.arc(mx, my - r * 0.05, r * 0.22, 0, Math.PI); g.fill(); }
    else { g.beginPath(); g.arc(mx, my - r * 0.1, r * 0.14, 0.2, Math.PI - 0.2); g.stroke(); }
    // cheeks
    if (!ghost) { g.fillStyle = 'rgba(255,120,160,0.5)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.58, r * 0.18, r * 0.12, r * 0.07, 0, 0, 7); g.fill(); } }
    g.restore();

    // crown (subs & supporters)
    if ((b.sub || b.crown) && !ghost) {
      g.save(); g.translate(b.x, b.y - r * b.sy * 1.02 + r * (1 - b.sy)); const c = r * 0.5;
      g.rotate(Math.sin(fx.time * 3 + b.x) * 0.1);
      g.fillStyle = b.crown ? '#ffd23f' : '#c08bff'; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-c, 0); g.lineTo(-c, -c * 0.9); g.lineTo(-c * 0.5, -c * 0.4); g.lineTo(0, -c * 1.1); g.lineTo(c * 0.5, -c * 0.4); g.lineTo(c, -c * 0.9); g.lineTo(c, 0); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    // shield bubble
    if (b.shieldT > 0 && !ghost) {
      const blinkOut = b.shieldT < 1.5 && Math.sin(fx.time * 30) > 0;
      if (!blinkOut) {
        g.strokeStyle = 'rgba(127,249,255,0.9)'; g.lineWidth = 4; g.fillStyle = 'rgba(127,249,255,0.15)';
        g.beginPath(); g.arc(b.x, b.y, r * 1.45 + Math.sin(fx.time * 8) * 3, 0, 7); g.fill(); g.stroke();
      }
    }
    g.globalAlpha = 1;

    // name tag + damage
    const big = G.blobs.length < 30 || !b.isBot || b === G.winner;
    if (big) {
      const ny = b.y - r * 1.25 - (b.sub || b.crown ? r * 0.55 : 0) - 14;
      const size = b === G.winner && G.state === 'victory' ? 40 : Math.max(16, Math.min(22, r * 0.65));
      g.globalAlpha = ghost ? 0.5 : 1;
      txt(g, b.name, b.x, ny, size, b.isBot ? '#cfc6e6' : '#fff');
      if (!ghost && G.state !== 'lobby' || b.dmg > 0) txt(g, b.dmg + '%', b.x, b.y + r + 20, Math.max(16, r * 0.6), G.dmgColor(b.dmg));
      g.globalAlpha = 1;
    }
    // offscreen indicator
    if (b.alive && b.y < -20) {
      const x = Math.max(30, Math.min(W - 30, b.x));
      g.fillStyle = b.color; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, 14); g.lineTo(x - 14, 40); g.lineTo(x + 14, 40); g.closePath(); g.fill(); g.stroke();
    }
  }

  function meteor(g, m) {
    if (m.warn > 0) {
      const a = 0.4 + 0.4 * Math.sin(fx.time * 25);
      g.strokeStyle = `rgba(255,60,60,${a})`; g.lineWidth = 6;
      g.beginPath(); g.ellipse(m.x, PY, 70, 18, 0, 0, 7); g.stroke();
      txt(g, '!', m.x, PY - 60, 60, '#ff3b3b');
      return;
    }
    g.fillStyle = '#ff9a3c'; g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.arc(m.x, m.y, m.r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(m.x - 8, m.y - 8, m.r * 0.45, 0, 7); g.fill();
  }

  // ---------------- HUD ----------------
  function panel(g, x, y, w, h, alpha = 0.78) {
    g.fillStyle = `rgba(26,16,48,${alpha})`; rr(g, x, y, w, h, 22); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.15)'; g.lineWidth = 3; g.stroke();
  }

  function logo(g, x, y, s = 1) {
    g.save(); g.translate(x, y); g.scale(s, s); g.rotate(-0.03 + Math.sin(fx.time * 2) * 0.015);
    txt(g, 'BLOB', -95, 0, 72, '#ff6b9a'); txt(g, 'BRAWL', 120, 6, 72, '#ffd23f');
    g.restore();
  }

  function lobbyHud(g) {
    const hs = G.blobs.filter(b => !b.isBot).length;
    logo(g, W / 2, 80, 1.3 + Math.sin(fx.time * 4) * 0.02);
    // the big call to action
    const pulse = 1 + Math.sin(fx.time * 6) * 0.04;
    g.save(); g.translate(W / 2, 190); g.scale(pulse, pulse);
    txt(g, 'TYPE  !join  IN CHAT', 0, 0, 64, '#ffffff');
    g.restore();
    if (hs >= cfg.minPlayers) txt(g, `Brawl starts in ${Math.ceil(G.timer)}s`, W / 2, 262, 40, G.timer <= 5 ? '#ff3b6b' : '#ffd23f');
    else txt(g, cfg.minPlayers - hs > 1 ? `Waiting for ${cfg.minPlayers - hs} more players...` : 'Waiting for the first player...', W / 2, 262, 36, '#cfc6e6');
    txt(g, `${hs} player${hs === 1 ? '' : 's'} in`, W / 2, 312, 30, '#7dff8a');

    // commands panel
    panel(g, 40, 360, 400, 330);
    txt(g, 'CONTROLS', 240, 400, 38, '#ffd23f');
    const rows = [['!jump', 'jump / double jump'], ['!left  !right', 'dash attack'], ['!slam', 'ground pound'], ['!boo', 'haunt (when out)']];
    rows.forEach(([c, d], i) => { txt(g, c, 70, 460 + i * 56, 32, '#fff', 'left'); txt(g, d, 70, 486 + i * 56, 20, '#cfc6e6', 'left', false); });
    txt(g, 'Knock rivals off the edge!', 240, 670, 22, '#7dff8a');

    // support panel
    supportPanel(g, W - 440, 360);

    // leaderboard
    const top = G.topStats('wins', 5);
    if (top.length) {
      panel(g, W / 2 - 230, 840, 460, 60 + top.length * 34, 0.7);
      txt(g, 'CHAMPIONS', W / 2, 870, 30, '#ffd23f');
      top.forEach((s, i) => {
        txt(g, `${['👑', '2', '3', '4', '5'][i]}  ${s.name}`, W / 2 - 200, 906 + i * 34, 24, i === 0 ? '#ffd23f' : '#fff', 'left');
        txt(g, `${s.wins} W  ${s.kos} KO`, W / 2 + 200, 906 + i * 34, 22, '#cfc6e6', 'right');
      });
    }
  }

  function supportPanel(g, x, y, compact) {
    const c = cfg.currency, bpd = cfg.bitsPerDollar;
    const tiers = [
      [cfg.tierRevive, 'Revive / drop in / shield'],
      [cfg.tierMeteor, 'Meteor strike on rivals'],
      [cfg.tierGiant, 'GIANT MODE'],
      [cfg.tierChaos, 'ARMAGEDDON'],
    ];
    panel(g, x, y, 400, 330);
    txt(g, 'POWER UPS', x + 200, y + 40, 38, '#ff6b9a');
    tiers.forEach(([v, d], i) => {
      const yy = y + 100 + i * 56;
      txt(g, `${c}${v}  •  ${v * bpd} bits`, x + 30, yy, 26, '#ffd23f', 'left');
      txt(g, d, x + 30, yy + 25, 20, '#fff', 'left', false);
    });
    txt(g, 'Subs = ' + c + cfg.subValue + ' power + crown', x + 200, y + 310, 20, '#c08bff');
  }

  function fightHud(g) {
    // top bar: alive + timer
    panel(g, W / 2 - 220, 18, 440, 84, 0.7);
    const alive = G.blobs.filter(b => b.alive).length;
    txt(g, `${alive}`, W / 2 - 120, 60, 58, '#7dff8a');
    txt(g, 'ALIVE', W / 2 - 120, 92, 18, '#cfc6e6', 'center', false);
    if (G.suddenDeath) txt(g, 'SUDDEN DEATH', W / 2 + 80, 60, 34, Math.sin(fx.time * 10) > 0 ? '#ff3b3b' : '#ffd23f');
    else {
      const t = Math.ceil(G.timer);
      txt(g, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, W / 2 + 80, 60, 54, t <= 10 ? '#ff3b6b' : '#fff');
    }
    logo(g, 170, 60, 0.6);

    // killfeed
    G.killfeed.forEach((k, i) => {
      const age = G.now - k.t; if (age > 8) return;
      const a = Math.min(1, (8 - age)), slide = Math.max(0, 1 - age * 6) * 200;
      g.globalAlpha = a;
      const y = 150 + i * 44, x = W - 30 + slide;
      g.font = `24px ${FONT}`;
      const vw = g.measureText(k.victim).width, mid = k.killer ? '  BONKED  ' : '  fell off';
      const mw = g.measureText(mid).width, kw = k.killer ? g.measureText(k.killer).width : 0;
      panel(g, x - vw - mw - kw - 24, y - 20, vw + mw + kw + 24, 40, 0.6);
      txt(g, k.victim, x - 12, y, 24, k.vc, 'right');
      txt(g, mid, x - 12 - vw, y, 22, '#ff6b9a', 'right', false);
      if (k.killer) txt(g, k.killer, x - 12 - vw - mw, y, 24, k.kc, 'right');
      g.globalAlpha = 1;
    });

    // bottom command strip
    panel(g, 30, H - 74, 1100, 54, 0.6);
    txt(g, '!jump   !left   !right   !slam      out? !boo      revive: ' + cfg.currency + cfg.tierRevive + ' / ' + cfg.tierRevive * cfg.bitsPerDollar + ' bits', 56, H - 47, 26, '#fff', 'left');
    if (G.queued.size) txt(g, `${G.queued.size} queued for next round`, W - 30, H - 120, 24, '#ffd23f', 'right');
  }

  function hypeBar(g) {
    const x = W - 560, y = H - 74, w = 530, h = 54;
    panel(g, x, y, w, h, 0.6);
    if (G.hypeEvent) {
      const k = G.hypeEvent.t / G.hypeEvent.max;
      g.fillStyle = G.hypeEvent.color; rr(g, x + 8, y + 8, (w - 16) * k, h - 16, 14); g.fill();
      txt(g, G.hypeEvent.name + '!', x + w / 2, y + h / 2, 30, '#fff');
    } else {
      const k = G.hype / cfg.hypeGoal;
      const grd = g.createLinearGradient(x, 0, x + w, 0); grd.addColorStop(0, '#ff6b9a'); grd.addColorStop(1, '#ffd23f');
      g.fillStyle = grd; rr(g, x + 8, y + 8, Math.max(20, (w - 16) * k), h - 16, 14); g.fill();
      if (k > 0.8) { g.globalAlpha = 0.3 + 0.3 * Math.sin(fx.time * 14); g.fillStyle = '#fff'; rr(g, x + 8, y + 8, (w - 16) * k, h - 16, 14); g.fill(); g.globalAlpha = 1; }
      txt(g, 'HYPE  —  chat to fill!', x + w / 2, y + h / 2, 26, '#fff');
    }
  }

  function banners(g) {
    const b = G.banners[0]; if (!b) return;
    const t = b.t, inT = 0.45, outT = 0.35;
    let y = 130;
    if (t < inT) y = -150 + (130 + 150) * fx.ease.outBack(t / inT);
    else if (t > b.dur - outT) y = 130 - 300 * fx.ease.inCubic((t - (b.dur - outT)) / outT);
    const w = b.big ? 900 : 760, h = b.big ? 170 : 140, x = W / 2 - w / 2;
    g.save();
    g.translate(0, y - 130);
    const grd = g.createLinearGradient(x, 0, x + w, 0);
    grd.addColorStop(0, '#ff3b6b'); grd.addColorStop(0.5, '#b46bff'); grd.addColorStop(1, '#ffd23f');
    g.fillStyle = grd; rr(g, x, 110, w, h, 28); g.fill();
    g.strokeStyle = INK; g.lineWidth = 6; g.stroke();
    // shine sweep
    const sx = x + ((t * 900) % (w + 400)) - 200;
    g.save(); rr(g, x, 110, w, h, 28); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.moveTo(sx, 110); g.lineTo(sx + 80, 110); g.lineTo(sx - 20, 110 + h); g.lineTo(sx - 100, 110 + h); g.fill();
    g.restore();
    const pop = 1 + Math.max(0, 0.3 - t) * 1.2;
    g.translate(W / 2, 0);
    g.scale(pop, pop);
    txt(g, b.name, 0, 160, b.big ? 64 : 54, '#fff');
    txt(g, b.src + (b.effects.length ? '  →  ' + b.effects.join(' + ') : ''), 0, 160 + (b.big ? 70 : 58), 30, '#fff8d0');
    g.restore();
  }

  function victoryHud(g) {
    const w = G.winner;
    const t = cfg.victoryTime - G.timer;
    const s = fx.ease.outElastic(Math.min(1, t / 0.8));
    g.save(); g.translate(W / 2, 200); g.scale(s, s);
    txt(g, 'WINNER!', 0, 0, 150, '#ffd23f');
    g.restore();
    if (w) {
      // god rays behind winner
      g.save(); g.translate(W / 2, 430); g.rotate(fx.time * 0.4); g.globalAlpha = 0.18; g.fillStyle = '#ffe9a0';
      for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(-60, -900); g.lineTo(60, -900); g.fill(); }
      g.restore();
      const st = G.stats[w.user];
      txt(g, `${w.kos} KO${w.kos === 1 ? '' : 's'} this round${st && !w.isBot ? `  •  ${st.wins} total wins` : ''}`, W / 2, 600, 36, '#fff');
      if (st && st.streak > 1) txt(g, `🔥 ${st.streak} WIN STREAK`, W / 2, 650, 40, '#ff9a3c');
      txt(g, 'Next brawl soon — type !join', W / 2, 720, 32, '#7dff8a');
    }
  }

  function status(g) {
    const s = BB.status;
    if (cfg.channel && s.twitch === 'live' && (!cfg.se_token || s.se === 'live')) return;
    const parts = [];
    parts.push(cfg.channel ? `chat: ${s.twitch}` : 'no ?channel= set');
    if (cfg.se_token) parts.push(`tips: ${s.se}`);
    if (cfg.demo) parts.push('DEMO');
    g.font = `16px ${FONT}`; txt(g, parts.join('  |  ') + '   (keys: J join, T tip, B bits, S sub, H hype, Enter start)', 12, H - 10, 16, '#ffffffaa', 'left', false);
  }

  BB.render = function (g) {
    g.save();
    background(g);
    g.translate(fx.shakeX, fx.shakeY);
    platform(g);
    for (const b of G.blobs) if (!b.alive) blob(g, b);
    for (const b of G.blobs) if (b.alive && b !== G.winner) blob(g, b);
    if (G.winner) blob(g, G.winner);
    for (const m of G.meteors) meteor(g, m);
    fx.drawWorld(g);
    g.restore();

    if (G.state === 'lobby') lobbyHud(g);
    else if (G.state === 'victory') victoryHud(g);
    else fightHud(g);
    if (G.state !== 'victory') hypeBar(g);
    banners(g);
    fx.drawScreen(g);
    status(g);
  };
})();
