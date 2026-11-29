// Rendering (isometric): sky, tile arena, depth-sorted blobs, meteors, and HUD.
(function () {
  const G = BB.game, fx = BB.fx, cfg = BB.cfg;
  const W = 1920, H = 1080, T = G.T, N = G.N, proj = G.proj;
  const FONT = '"Lilita One", "Arial Black", sans-serif';
  const INK = '#1a1030';
  const THICK = 34; // tile thickness in screen px

  const stars = Array.from({ length: 140 }, () => ({ x: Math.random() * W, y: Math.random() * 700, r: Math.random() * 2 + 0.5, p: Math.random() * 6 }));
  const hills = [0, 1, 2].map(l => Array.from({ length: 12 }, (_, i) => ({ x: i * 190 - 100, h: 120 + Math.random() * 180 - l * 50 })));
  // floating sky islands for depth
  const islands = Array.from({ length: 5 }, (_, i) => ({ x: 150 + i * 420 + Math.random() * 100, y: 420 + Math.random() * 300, s: 0.4 + Math.random() * 0.4, p: Math.random() * 6 }));

  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }
  function txt(g, s, x, y, size, color = '#fff', align = 'center', stroke = true) {
    g.font = `${size}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; g.lineJoin = 'round';
    if (stroke) { g.lineWidth = Math.max(4, size * 0.18); g.strokeStyle = INK; g.strokeText(s, x, y); }
    g.fillStyle = color; g.fillText(s, x, y);
  }
  BB.txt = txt;
  function mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const r = (pa >> 16) + ((pb >> 16) - (pa >> 16)) * t, gg = ((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t, bl = (pa & 255) + ((pb & 255) - (pa & 255)) * t;
    return `rgb(${r | 0},${gg | 0},${bl | 0})`;
  }

  function background(g) {
    if (cfg.transparent) { g.clearRect(0, 0, W, H); return; }
    const danger = G.state === 'fight' || G.state === 'ending' ? Math.min(1, (1 - G.tileFrac()) * 1.4) : 0;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, mix('#1b0f3b', '#3b0f1f', danger));
    sky.addColorStop(0.55, mix('#4a1d6e', '#8a1d3a', danger));
    sky.addColorStop(1, mix('#ff6b9a', '#ff7b3b', danger));
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (const s of stars) {
      g.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(fx.time * 1.5 + s.p));
      g.fillStyle = '#fff'; g.beginPath(); g.arc(s.x, s.y, s.r, 0, 7); g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = '#ffe9c4'; g.globalAlpha = 0.9; g.beginPath(); g.arc(1640, 200, 80, 0, 7); g.fill();
    g.globalAlpha = 0.15; g.beginPath(); g.arc(1640, 200, 130, 0, 7); g.fill(); g.globalAlpha = 1;
    const cols = ['#3a1a5c', '#2c1349', '#1e0c35'];
    hills.forEach((layer, l) => {
      const off = (fx.time * (6 + l * 10)) % 190;
      g.fillStyle = cols[l]; g.beginPath(); g.moveTo(0, H);
      for (const p of layer) g.lineTo(p.x - off, H - 120 - p.h + l * 60);
      g.lineTo(W + 300, H); g.closePath(); g.fill();
    });
    // tiny floating islands bobbing in the distance
    for (const is of islands) {
      const y = is.y + Math.sin(fx.time * 0.8 + is.p) * 10, s = is.s * 60;
      g.fillStyle = '#2c1349';
      g.beginPath(); g.moveTo(is.x - s, y); g.lineTo(is.x, y - s * 0.5); g.lineTo(is.x + s, y); g.lineTo(is.x, y + s * 0.5); g.fill();
      g.fillStyle = '#1e0c35';
      g.beginPath(); g.moveTo(is.x - s, y); g.lineTo(is.x, y + s * 0.5); g.lineTo(is.x + s, y); g.lineTo(is.x, y + s * 1.6); g.fill();
    }
  }

  // ---------------- tiles ----------------
  function tileDrawn(t) {
    if (!t) return false;
    return t.alive && t.fall === 0 && t.warnT <= 0 && t.wob <= 0.01;
  }
  function drawTile(g, t) {
    if (t.gone) return;
    let z = -t.fall;
    let jx = 0;
    if (t.warnT > 0) { jx = (Math.random() - 0.5) * 5 * Math.min(1, 3 / (t.warnT + 0.5)); z += (Math.random() - 0.5) * 3; }
    if (t.wob > 0) z += Math.sin(fx.time * 40 + t.i + t.j) * t.wob * 6;
    const x0 = t.i * T, y0 = t.j * T, x1 = x0 + T, y1 = y0 + T;
    const a = proj(x0, y0, z), b = proj(x1, y0, z), c = proj(x1, y1, z), d = proj(x0, y1, z);
    a.x += jx; b.x += jx; c.x += jx; d.x += jx;
    const alpha = t.fall > 0 ? Math.max(0, 1 - t.fall / 700) : 1;
    g.globalAlpha = alpha;

    // side faces (only where the neighbour won't cover them)
    const front1 = G.tileCell(t.i, t.j + 1), front2 = G.tileCell(t.i + 1, t.j);
    const moving = t.fall > 0 || t.warnT > 0 || t.wob > 0.01;
    if (moving || !tileDrawn(front1)) { // lower-left face (y = y1)
      g.fillStyle = '#7a5a40';
      g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(c.x, c.y); g.lineTo(c.x, c.y + THICK); g.lineTo(d.x, d.y + THICK); g.closePath(); g.fill();
      g.fillStyle = '#5ab15e'; g.beginPath(); g.moveTo(d.x, d.y); g.lineTo(c.x, c.y); g.lineTo(c.x, c.y + 7); g.lineTo(d.x, d.y + 7); g.fill();
    }
    if (moving || !tileDrawn(front2)) { // lower-right face (x = x1)
      g.fillStyle = '#5e4330';
      g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + THICK); g.lineTo(c.x, c.y + THICK); g.closePath(); g.fill();
      g.fillStyle = '#4c9a50'; g.beginPath(); g.moveTo(c.x, c.y); g.lineTo(b.x, b.y); g.lineTo(b.x, b.y + 7); g.lineTo(c.x, c.y + 7); g.fill();
    }
    // top face
    let top = (t.i + t.j) % 2 ? '#74d877' : '#66c96a';
    if (t.warnT > 0) top = Math.sin(fx.time * (14 + 10 / (t.warnT + 0.3))) > 0 ? '#ff5a5a' : top;
    g.fillStyle = top;
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,60,30,0.25)'; g.lineWidth = 2; g.stroke();
    // little grass tufts / cracks
    if (t.warnT > 0) {
      const m = proj(x0 + T / 2, y0 + T / 2, z);
      g.strokeStyle = INK; g.lineWidth = 3; g.beginPath();
      g.moveTo(m.x - 18, m.y - 4); g.lineTo(m.x - 4, m.y + 2); g.lineTo(m.x + 6, m.y - 6); g.lineTo(m.x + 20, m.y + 3); g.stroke();
    } else if ((t.i * 7 + t.j * 13) % 5 === 0) {
      const m = proj(x0 + T * 0.4, y0 + T * 0.6, z);
      g.fillStyle = '#4fb354';
      g.beginPath(); g.moveTo(m.x - 6, m.y); g.lineTo(m.x - 2, m.y - 10); g.lineTo(m.x + 1, m.y); g.lineTo(m.x + 4, m.y - 8); g.lineTo(m.x + 7, m.y); g.fill();
    }
    g.globalAlpha = 1;
  }

  function arenaShadow(g) {
    if (cfg.transparent) return;
    const c = proj(G.C, G.C, -THICK - 60);
    g.fillStyle = 'rgba(20,5,40,0.35)';
    g.beginPath(); g.ellipse(c.x, c.y + 40, N * T * 0.62, N * T * 0.22, 0, 0, 7); g.fill();
  }

  // ---------------- blobs ----------------
  function blob(g, b) {
    const ghost = !b.alive;
    if (ghost && !b.ghost) return;
    const r = b.r;
    const base = proj(b.x, b.y, b.z);
    // trail
    for (let i = 0; i < b.trail.length; i++) {
      const t = b.trail[i], p = proj(t.x, t.y, t.z + t.r);
      g.globalAlpha = (i / b.trail.length) * 0.35;
      g.fillStyle = b.color; g.beginPath(); g.arc(p.x, p.y, t.r * (0.5 + 0.5 * i / b.trail.length), 0, 7); g.fill();
    }
    g.globalAlpha = ghost ? 0.45 + 0.1 * Math.sin(fx.time * 4 + b.x) : 1;

    // ground shadow on the tile below
    if (!ghost && b.z > -5 && G.tileAt(b.x, b.y)) {
      const k = Math.max(0.25, 1 - b.z / 500), sh = proj(b.x, b.y, 0);
      g.fillStyle = 'rgba(0,0,0,0.28)'; g.beginPath(); g.ellipse(sh.x, sh.y, r * k, r * 0.5 * k, 0, 0, 7); g.fill();
    }

    // screen-space velocity, for leaning and eyes
    const svx = (b.vx - b.vy) * 0.707, svy = (b.vx + b.vy) * 0.35 - b.vz;

    g.save(); g.translate(base.x, base.y - r + r * (1 - b.sy));
    if (!ghost) g.rotate(Math.max(-0.35, Math.min(0.35, svx / 3000)));
    g.scale(b.sx, b.sy);

    if (b.giantT > 0 && !ghost) {
      g.fillStyle = `rgba(255,210,63,${0.25 + 0.15 * Math.sin(fx.time * 12)})`;
      g.beginPath(); g.arc(0, 0, r * 1.25, 0, 7); g.fill();
    }
    BB.face.draw(g, b, r, ghost, svx, svy); // body, face, arms, emotion extras
    g.restore();

    const cy = base.y - r; // body center on screen
    if ((b.sub || b.crown) && !ghost) {
      g.save(); g.translate(base.x, cy - r * b.sy * 1.02 + r * (1 - b.sy)); const c = r * 0.5;
      g.rotate(Math.sin(fx.time * 3 + b.x) * 0.1);
      g.fillStyle = b.crown ? '#ffd23f' : '#c08bff'; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.moveTo(-c, 0); g.lineTo(-c, -c * 0.9); g.lineTo(-c * 0.5, -c * 0.4); g.lineTo(0, -c * 1.1); g.lineTo(c * 0.5, -c * 0.4); g.lineTo(c, -c * 0.9); g.lineTo(c, 0); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    if (b.shieldT > 0 && !ghost) {
      const blinkOut = b.shieldT < 1.5 && Math.sin(fx.time * 30) > 0;
      if (!blinkOut) {
        g.strokeStyle = 'rgba(127,249,255,0.9)'; g.lineWidth = 4; g.fillStyle = 'rgba(127,249,255,0.15)';
        g.beginPath(); g.arc(base.x, cy, r * 1.45 + Math.sin(fx.time * 8) * 3, 0, 7); g.fill(); g.stroke();
      }
    }
    g.globalAlpha = 1;

    const showTag = G.blobs.length < 30 || !b.isBot || b === G.winner;
    const ny = cy - r * 1.25 - (b.sub || b.crown ? r * 0.55 : 0) - 10;
    b._bx = base.x; b._by = showTag ? ny - 16 : cy - r * 1.3; // speech bubble anchor
    if (showTag) {
      const size = b === G.winner && G.state === 'victory' ? 40 : Math.max(16, Math.min(22, r * 0.75));
      g.globalAlpha = ghost ? 0.5 : 1;
      txt(g, b.name, base.x, ny, size, b.isBot ? '#cfc6e6' : '#fff');
      if (!ghost && b.stance && b.stance !== 'balanced') { // stance badge left of the name
        g.font = `${size}px ${FONT}`;
        stanceBadge(g, b.stance, base.x - g.measureText(b.name).width / 2 - 16, ny, size * 0.6);
      }
      if (!ghost && (G.state !== 'lobby' || b.dmg > 0)) txt(g, b.dmg + '%', base.x, base.y + 14, Math.max(16, r * 0.65), G.dmgColor(b.dmg));
      if (!ghost && b.charges) chargePips(g, b, base.x, base.y + 38);
      g.globalAlpha = 1;
    }
    if (b.alive && cy + r < 0) {
      const x = Math.max(30, Math.min(W - 30, base.x));
      g.fillStyle = b.color; g.strokeStyle = INK; g.lineWidth = 3;
      g.beginPath(); g.moveTo(x, 14); g.lineTo(x - 14, 40); g.lineTo(x + 14, 40); g.closePath(); g.fill(); g.stroke();
    }
  }

  const STANCE_UI = { attack: ['#ff5a6e', 'A'], defend: ['#6ab8ff', 'D'], target: ['#ff3b3b', 'T'] };
  function stanceBadge(g, stance, x, y, rad) {
    const [c, l] = STANCE_UI[stance] || ['#fff', '?'];
    g.fillStyle = c; g.strokeStyle = INK; g.lineWidth = 3;
    g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.stroke();
    txt(g, l, x, y + 1, rad * 1.3, '#fff', 'center', false);
  }
  // loaded power moves as little colored pips under the blob
  function chargePips(g, b, x, y) {
    const list = [];
    for (const k of ['dash', 'jump', 'slam']) for (let i = 0; i < b.charges[k]; i++) list.push(k);
    if (!list.length) return;
    const step = 20, x0 = x - (list.length - 1) * step / 2;
    list.forEach((k, i) => {
      const px = x0 + i * step, py = y + Math.sin(fx.time * 5 + i) * 1.5;
      g.fillStyle = G.CHARGE_COLOR[k]; g.strokeStyle = INK; g.lineWidth = 2.5;
      g.beginPath(); g.arc(px, py, 8, 0, 7); g.fill(); g.stroke();
      txt(g, k[0].toUpperCase(), px, py + 1, 11, INK, 'center', false);
    });
  }
  // red crosshair under blobs someone has a grudge against
  function targetMarks(g) {
    for (const b of G.blobs) {
      if (b.stance !== 'target' || !b.target || !b.target.alive) continue;
      const t = b.target, p = proj(t.x, t.y, Math.max(0, t.z));
      const pulse = 1 + Math.sin(fx.time * 8) * 0.1;
      g.strokeStyle = 'rgba(255,59,59,0.85)'; g.lineWidth = 3; g.setLineDash([10, 8]);
      g.beginPath(); g.ellipse(p.x, p.y, t.r * 1.6 * pulse, t.r * 0.8 * pulse, 0, 0, 7); g.stroke();
      g.setLineDash([]);
    }
  }

  function meteorWarn(g, m) {
    const p = proj(m.x, m.y, 0);
    const k = m.warn > 0 ? 1 : Math.max(0.3, Math.min(1, 1 - m.z / 1500));
    const a = 0.4 + 0.4 * Math.sin(fx.time * 25);
    g.strokeStyle = `rgba(255,60,60,${a})`; g.lineWidth = 5;
    g.beginPath(); g.ellipse(p.x, p.y, 60 * k + 10, 30 * k + 5, 0, 0, 7); g.stroke();
    if (m.warn > 0) txt(g, '!', p.x, p.y - 50, 54, '#ff3b3b');
  }
  function meteor(g, m) {
    if (m.warn > 0) return;
    const p = proj(m.x, m.y, m.z);
    g.fillStyle = '#ff9a3c'; g.strokeStyle = INK; g.lineWidth = 5;
    g.beginPath(); g.arc(p.x, p.y, m.r, 0, 7); g.fill(); g.stroke();
    g.fillStyle = '#ffd23f'; g.beginPath(); g.arc(p.x - 8, p.y - 8, m.r * 0.45, 0, 7); g.fill();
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
    logo(g, W / 2, 70, 1.25 + Math.sin(fx.time * 4) * 0.02);
    const pulse = 1 + Math.sin(fx.time * 6) * 0.04;
    g.save(); g.translate(W / 2, 170); g.scale(pulse, pulse);
    txt(g, 'TYPE  !join  IN CHAT', 0, 0, 60, '#ffffff');
    g.restore();
    if (hs >= cfg.minPlayers) txt(g, `Brawl starts in ${Math.ceil(G.timer)}s   •   ${hs} player${hs === 1 ? '' : 's'} in`, W / 2, 238, 36, G.timer <= 5 ? '#ff3b6b' : '#ffd23f');
    else txt(g, 'Waiting for the first player...', W / 2, 238, 34, '#cfc6e6');

    panel(g, 30, 300, 350, 420);
    txt(g, 'CONTROLS', 205, 340, 36, '#ffd23f');
    const rows = [['!attack', 'hunt anyone nearby'], ['!defend', 'hold the middle, tank hits'], ['!target name', 'grudge match!'], ['!dash !jump !slam', 'load power moves'], ['', 'fired at the perfect moment'], ['!boo', 'haunt when you\'re out']];
    rows.forEach(([c, d], i) => { if (c) txt(g, c, 56, 392 + i * 50, 26, '#fff', 'left'); txt(g, d, 56, (c ? 415 : 400) + i * 50, 18, c ? '#cfc6e6' : '#7ff9ff', 'left', false); });
    txt(g, 'No twitch reflexes needed!', 205, 696, 20, '#7dff8a');

    supportPanel(g, W - 380, 300);

    const top = G.topStats('wins', 5);
    if (top.length) {
      panel(g, 30, 736, 350, 56 + top.length * 32, 0.7);
      txt(g, 'CHAMPIONS', 205, 764, 28, '#ffd23f');
      top.forEach((s, i) => {
        txt(g, `${i + 1}. ${s.name}`, 54, 798 + i * 32, 22, i === 0 ? '#ffd23f' : '#fff', 'left');
        txt(g, `${s.wins}W ${s.kos}KO`, 360, 798 + i * 32, 20, '#cfc6e6', 'right');
      });
    }
  }

  function supportPanel(g, x, y) {
    const c = cfg.currency, bpd = cfg.bitsPerDollar;
    const tiers = [
      [cfg.tierRevive, 'Revive / drop in / shield'],
      [cfg.tierMeteor, 'Meteor strike on rivals'],
      [cfg.tierGiant, 'GIANT MODE'],
      [cfg.tierChaos, 'ARMAGEDDON'],
    ];
    panel(g, x, y, 350, 400);
    txt(g, 'POWER UPS', x + 175, y + 40, 36, '#ff6b9a');
    tiers.forEach(([v, d], i) => {
      const yy = y + 100 + i * 66;
      txt(g, `${c}${v}  •  ${v * bpd} bits`, x + 26, yy, 26, '#ffd23f', 'left');
      txt(g, d, x + 26, yy + 26, 19, '#fff', 'left', false);
    });
    txt(g, 'Subs = ' + c + cfg.subValue + ' power + crown', x + 175, y + 375, 19, '#c08bff');
  }

  function fightHud(g) {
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

    panel(g, 30, H - 74, 1100, 54, 0.6);
    txt(g, '!attack  !defend  !target name   load: !dash !jump !slam    out? !boo    revive: ' + cfg.currency + cfg.tierRevive + ' / ' + cfg.tierRevive * cfg.bitsPerDollar + ' bits', 52, H - 47, 24, '#fff', 'left');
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
    const sx = x + ((t * 900) % (w + 400)) - 200;
    g.save(); rr(g, x, 110, w, h, 28); g.clip();
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.moveTo(sx, 110); g.lineTo(sx + 80, 110); g.lineTo(sx - 20, 110 + h); g.lineTo(sx - 100, 110 + h); g.fill();
    g.restore();
    const pop = 1 + Math.max(0, 0.3 - t) * 1.2;
    g.translate(W / 2, 0); g.scale(pop, pop);
    txt(g, b.name, 0, 160, b.big ? 64 : 54, '#fff');
    txt(g, b.src + (b.effects.length ? '  →  ' + b.effects.join(' + ') : ''), 0, 160 + (b.big ? 70 : 58), 30, '#fff8d0');
    g.restore();
  }

  function victoryHud(g) {
    const w = G.winner;
    const t = cfg.victoryTime - G.timer;
    const s = fx.ease.outElastic(Math.min(1, t / 0.8));
    g.save(); g.translate(W / 2, 110); g.scale(s, s);
    txt(g, 'WINNER!', 0, 0, 140, '#ffd23f');
    g.restore();
    if (w) {
      const st = G.stats[w.user];
      txt(g, `${w.kos} KO${w.kos === 1 ? '' : 's'} this round${st && !w.isBot ? `  •  ${st.wins} total wins` : ''}`, W / 2, 900, 36, '#fff');
      if (st && st.streak > 1) txt(g, `🔥 ${st.streak} WIN STREAK`, W / 2, 950, 40, '#ff9a3c');
      txt(g, 'Next brawl soon — type !join', W / 2, 1010, 32, '#7dff8a');
    }
  }
  function godRays(g) {
    const w = G.winner; if (!w) return;
    const p = G.sp(w);
    g.save(); g.translate(p.x, p.y); g.rotate(fx.time * 0.4); g.globalAlpha = 0.18; g.fillStyle = '#ffe9a0';
    for (let i = 0; i < 12; i++) { g.rotate(Math.PI / 6); g.beginPath(); g.moveTo(0, 0); g.lineTo(-60, -1100); g.lineTo(60, -1100); g.fill(); }
    g.restore();
  }

  function status(g) {
    const s = BB.status;
    // Twitch refusals (e.g. the bot isn't allowed to chat) stay visible for a minute
    if (s.note && performance.now() - s.note.t < 60000) {
      g.fillStyle = 'rgba(120,10,30,0.85)'; g.fillRect(0, H - 64, W, 30);
      txt(g, 'Twitch: ' + s.note.text, 12, H - 49, 20, '#fff', 'left', false);
    }
    // for the first 20 s always show connection status, so setup problems are obvious in OBS
    const startup = fx.time < 20;
    if (!startup && cfg.channel && s.twitch === 'live' && (!cfg.se_token || s.se === 'live') && (!cfg.bot_token || s.bot === 'live')) return;
    const parts = [];
    parts.push(cfg.channel ? `chat: ${s.twitch}` : 'no ?channel= set');
    if (cfg.se_token) parts.push(`tips: ${s.se}`);
    parts.push(cfg.bot_token && cfg.bot_name ? `bot: ${s.bot === 'live' ? 'live as ' + cfg.bot_name : s.bot}` : 'bot: not set up (no bot_token / bot_name in this URL)');
    if (cfg.demo) parts.push('DEMO');
    txt(g, parts.join('  |  ') + '   (keys: J join, T tip, B bits, S sub, H hype, Enter start)', 12, H - 14, 20, '#ffffffcc', 'left', false);
  }

  // ---------------- frame ----------------
  BB.render = function (g) {
    g.save();
    background(g);
    g.translate(fx.shakeX, fx.shakeY);
    if (G.state === 'victory') godRays(g);

    // falling blobs behind the arena (holes / back edges) are drawn first
    const front = [], behind = [];
    for (const b of G.blobs) {
      if (!b.alive && !b.ghost) continue;
      if (b.alive && b.z < -10) {
        const i = Math.floor(b.x / T), j = Math.floor(b.y / T);
        (i >= N || j >= N ? front : behind).push(b);
      } else front.push(b);
    }
    for (const b of behind) blob(g, b);
    arenaShadow(g);
    for (const t of G.tileOrder) drawTile(g, t);
    for (const m of G.meteors) meteorWarn(g, m);
    targetMarks(g);
    // depth-sort everything standing on / above the floor
    front.sort((a, b) => (a.ghost - b.ghost) || ((a.x + a.y) - (b.x + b.y)));
    for (const b of front) if (b !== G.winner) blob(g, b);
    if (G.winner && G.state !== 'lobby') blob(g, G.winner);
    for (const m of G.meteors) meteor(g, m);
    fx.drawWorld(g);
    // speech bubbles on top of everything in the world
    BB.face.countBubbles(G.blobs);
    for (const b of front) if (b._bx !== undefined) BB.face.bubble(g, b, b._bx, b._by);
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
