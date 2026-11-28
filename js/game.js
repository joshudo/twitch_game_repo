// BLOB BRAWL — core game: blobs, physics, combat, rounds, support effects.
(function () {
  const cfg = BB.cfg, fx = BB.fx, sfx = BB.sfx;
  const W = 1920, H = 1080;
  const PY = 790;              // platform top
  const PLAT_THICK = 70;
  const START_HALF = 700, MIN_HALF = 150;
  const GRAV = 2700;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const sign = v => (v < 0 ? -1 : 1);

  const BOT_NAMES = ['Blobert', 'Squishy', 'Gloop', 'Wobbles', 'Jellybean', 'Mochi', 'Bounce', 'Goober', 'Pudding', 'Splat', 'Noodle', 'Dumpling'];

  function hashHue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
  function pickColor(user, color) {
    if (color && /^#[0-9a-f]{6}$/i.test(color)) {
      // brighten dark twitch colors so they read on the background
      const n = parseInt(color.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
      if (r * 0.299 + g * 0.587 + b * 0.114 > 90) return color;
    }
    return `hsl(${hashHue(user)}, 85%, 62%)`;
  }

  // ---------------- persistent stats ----------------
  const STATS_KEY = 'blobbrawl.stats.v1';
  let stats = {};
  try { stats = JSON.parse(localStorage.getItem(STATS_KEY) || '{}'); } catch (e) { stats = {}; }
  function stat(user, display) { const s = stats[user] = stats[user] || { name: display, wins: 0, kos: 0, games: 0, streak: 0 }; s.name = display; return s; }
  function saveStats() { try { localStorage.setItem(STATS_KEY, JSON.stringify(stats)); } catch (e) {} }

  const G = {
    W, H, PY, PLAT_THICK,
    state: 'lobby', timer: cfg.lobby, round: 0,
    blobs: [], byUser: new Map(), queued: new Set(),
    meteors: [], killfeed: [], banners: [],
    plat: { cx: W / 2, half: START_HALF, crumbleT: 0 },
    hype: 0, hypeEvent: null, hypeCool: new Map(),
    gravityScale: 1, kbScale: 1, wind: 0,
    winner: null, firstKO: false, showdown: false, suddenDeath: false, suddenT: 0,
    now: 0, aliveCount: 0, startCount: 0,
    stats,
    topStats(key = 'wins', n = 5) {
      return Object.entries(stats).filter(([, s]) => s[key] > 0).sort((a, b) => b[1][key] - a[1][key]).slice(0, n).map(([, s]) => s);
    },
  };
  BB.game = G;

  // ---------------- blobs ----------------
  function makeBlob(user, display, color, isBot, sub) {
    const n = G.blobs.length;
    const baseR = clamp(36 - n * 0.12, 20, 36);
    return {
      user, name: display.slice(0, 16), color: pickColor(user, color), isBot: !!isBot, sub: !!sub,
      x: G.plat.cx + rand(-G.plat.half + 60, G.plat.half - 60), y: rand(-200, -40),
      vx: rand(-100, 100), vy: 0, r: baseR, baseR, dmg: 0,
      alive: true, ghost: false, onGround: false, airJumps: 1, airDash: 1, facing: 1,
      sx: 1, sy: 1, attackT: 0, hitList: new Set(), slamming: false, slamQueued: false,
      hitstunT: 0, shieldT: 0, giantT: 0, lastCmdT: -99, cmdT: -99, aiT: rand(0.5, 1.5),
      lastHitBy: null, lastHitT: -99, blinkT: rand(1, 4), kos: 0, koTimes: [], trail: [],
      spawned: false, hurtT: 0, booT: -99, deathT: 0, crown: false,
    };
  }

  function addBlob(user, display, color, isBot, sub) {
    if (G.byUser.has(user)) return G.byUser.get(user);
    if (G.blobs.length >= cfg.maxPlayers) return null;
    const b = makeBlob(user, display, color, isBot, sub);
    G.blobs.push(b); G.byUser.set(user, b);
    return b;
  }
  function removeBlob(b) {
    G.blobs.splice(G.blobs.indexOf(b), 1); G.byUser.delete(b.user);
  }
  const humans = () => G.blobs.filter(b => !b.isBot);

  // filler bots so the arena is never empty (cold-start problem for small streams)
  function syncBots() {
    if (G.state !== 'lobby') return;
    const want = Math.max(0, cfg.fillBots - humans().length);
    let bots = G.blobs.filter(b => b.isBot);
    while (bots.length > want) {
      const b = bots.pop();
      fx.burst(b.x, b.y, 18, { color: b.color, speed: 400, size: 8 }); sfx.pop();
      removeBlob(b);
    }
    let i = 0;
    while (bots.length < want && i++ < 50) {
      const name = BOT_NAMES.find(n => !G.byUser.has('bot:' + n)) || ('Bot' + ((Math.random() * 999) | 0));
      bots.push(addBlob('bot:' + name, name + ' [CPU]', '', true));
    }
  }

  function respawnInLobby(b) {
    b.x = G.plat.cx + rand(-G.plat.half + 80, G.plat.half - 80); b.y = rand(-200, -60);
    b.vx = 0; b.vy = 0; b.dmg = 0; b.spawned = false; b.hitstunT = 0; b.slamming = false;
  }

  // ---------------- commands ----------------
  const CMDS = {
    join: 'join', play: 'join',
    jump: 'jump', up: 'jump', w: 'jump',
    left: 'left', l: 'left', a: 'left',
    right: 'right', r: 'right', d: 'right',
    slam: 'slam', down: 'slam', s: 'slam',
    boo: 'boo',
  };

  G.chat = function (m) {
    // hype meter fills from ANY chat (rate-limited per user)
    const last = G.hypeCool.get(m.user) || -99;
    if (G.now - last > 2) { G.hypeCool.set(m.user, G.now); addHype(1); }

    const words = (m.text || '').trim().toLowerCase().split(/\s+/);
    // first "!command" anywhere (so "Cheer100 !slam" works), else the first word
    const first = words.find(w => w.startsWith('!')) || words[0] || '';
    const word = first.replace(/^!/, '');
    // single letters only count with "!" so normal chat doesn't move blobs
    const cmd = (word.length > 1 || first.startsWith('!')) ? CMDS[word] : null;

    if (m.mod && first === '!bb') return modCommand(words[1]);
    if (!cmd) return;

    let b = G.byUser.get(m.user);
    if (cmd === 'join') {
      if (b) { if (m.sub) b.sub = true; return; }
      if (G.state === 'lobby') join(m);
      else if (!G.queued.has(m.user)) { G.queued.add(m.user); fx.text(W - 260, 210, m.display + ' queued', { size: 26, color: '#ffd23f' }); }
      return;
    }
    if (!b) {
      // typing any action command auto-joins in the lobby: zero friction
      if (G.state === 'lobby') b = join(m); else return;
      if (!b) return;
    }
    act(b, cmd, true);
  };

  function join(m) {
    const b = addBlob(m.user, m.display, m.color, false, m.sub);
    if (!b) return null;
    sfx.join();
    syncBots();
    fx.text(b.x, 120, m.display + ' joined!', { size: 30, color: b.color, life: 1.2 });
    return b;
  }

  function act(b, cmd, human) {
    if (human) {
      if (G.now - b.cmdT < cfg.cmdCooldown && cmd !== 'boo') return;
      b.cmdT = G.now; b.lastCmdT = G.now;
    }
    if (G.state === 'countdown' || G.state === 'victory' && !b.alive) return;
    if (!b.alive) {
      if (cmd === 'boo' || human) boo(b);
      return;
    }
    if (cmd === 'jump') jump(b);
    else if (cmd === 'left') dash(b, -1);
    else if (cmd === 'right') dash(b, 1);
    else if (cmd === 'slam') slam(b);
  }

  function jump(b) {
    const k = b.giantT > 0 ? 0.85 : 1;
    if (b.onGround) { b.vy = -1250 * k; dust(b, 10); }
    else if (b.airJumps > 0) {
      b.airJumps--; b.vy = -1100 * k;
      fx.ring(b.x, b.y + b.r, b.r * 1.6, b.color, 0.3, 6);
    } else return;
    b.onGround = false; b.slamming = false;
    b.sx = 0.65; b.sy = 1.4; sfx.jump();
  }
  function dash(b, dir) {
    if (!b.onGround) { if (b.airDash <= 0) return; b.airDash--; b.vy = Math.min(b.vy, -260); }
    b.facing = dir; b.vx = dir * (b.onGround ? 950 : 1100) * (b.giantT > 0 ? 0.8 : 1);
    b.attackT = 0.3; b.hitList.clear(); b.slamming = false;
    b.sx = 1.45; b.sy = 0.7; sfx.dash();
    fx.burst(b.x - dir * b.r, b.y + b.r * 0.6, 8, { color: '#ffffffaa', speed: 250, angle: dir > 0 ? Math.PI : 0, spread: 1, size: 7, gravity: -100 });
  }
  function slam(b) {
    if (b.slamming) return;
    if (b.onGround) { b.vy = -800; b.onGround = false; b.slamQueued = true; b.sx = 0.7; b.sy = 1.3; sfx.jump(); return; }
    startSlam(b);
  }
  function startSlam(b) {
    b.slamming = true; b.slamQueued = false; b.vy = 2100; b.vx *= 0.25;
    b.attackT = 0.6; b.hitList.clear(); b.sx = 0.7; b.sy = 1.45; sfx.dash();
  }
  function boo(b) {
    if (!b.ghost || G.now - b.booT < 3) return;
    b.booT = G.now;
    let best = null, bd = 1e9;
    for (const o of G.blobs) if (o.alive) { const d = Math.hypot(o.x - b.x, o.y - b.y); if (d < bd) { bd = d; best = o; } }
    fx.text(b.x, b.y - 40, 'BOO!', { size: 34, color: '#c9b8ff' }); sfx.boo();
    if (best && bd < 600) {
      const dir = sign(best.x - b.x);
      best.vx += dir * 280; best.vy -= 120;
      fx.burst(best.x, best.y, 8, { color: '#c9b8ff', speed: 200, size: 6, gravity: -200 });
    }
  }

  function modCommand(arg) {
    if (arg === 'start' && G.state === 'lobby') G.timer = 0.01;
    else if (arg === 'reset') toLobby();
    else if (arg === 'bots') { cfg.fillBots = cfg.fillBots ? 0 : 6; syncBots(); }
  }

  // ---------------- AI (bots + idle humans) ----------------
  function ai(b, dt) {
    if (!b.alive) return;
    const activeHuman = !b.isBot && G.now - b.lastCmdT < 6;
    if (activeHuman) return; // active humans steer themselves; idle ones get a lazy autopilot
    b.aiT -= dt;
    const off = Math.abs(b.x - G.plat.cx) > G.plat.half - 10;
    const below = b.y > PY - 10;
    // recovery is urgent, but humans' autopilot is lazier than typing yourself
    if (off && !b.onGround && (b.vy > 0 || below) && b.aiT < 0.4) {
      const dir = sign(G.plat.cx - b.x);
      if (b.airJumps > 0 && Math.random() < (b.isBot ? 0.9 : 0.6)) jump(b);
      else if (b.airDash > 0 && Math.random() < 0.8) dash(b, dir);
      b.aiT = rand(0.25, 0.5);
      return;
    }
    if (b.aiT > 0) return;
    b.aiT = b.isBot ? rand(0.7, 1.6) : rand(1.4, 2.8);
    if (G.state === 'countdown') return;
    const edge = Math.abs(b.x - G.plat.cx) > G.plat.half - 90;
    if (edge && b.onGround) { dash(b, sign(G.plat.cx - b.x)); return; }
    let near = null, nd = 1e9;
    for (const o of G.blobs) if (o !== b && o.alive) { const d = Math.abs(o.x - b.x) + Math.abs(o.y - b.y) * 0.5; if (d < nd) { nd = d; near = o; } }
    const r = Math.random();
    if (near && nd < 420 && r < 0.55) {
      if (!b.onGround && near.y > b.y + 40 && Math.abs(near.x - b.x) < 80) slam(b);
      else dash(b, sign(near.x - b.x));
    } else if (r < 0.75) jump(b);
    else if (r < 0.85 && b.onGround) slam(b);
  }

  // ---------------- combat ----------------
  function hit(att, tgt, power, ox, oy) {
    if (!tgt.alive || G.state === 'countdown') return;
    if (G.state === 'victory') power *= 0.6;
    const nx = ox ?? att.x, ny = oy ?? att.y;
    if (tgt.shieldT > 0) {
      tgt.shieldT = 0; sfx.shield();
      fx.ring(tgt.x, tgt.y, tgt.r * 2.4, '#7ff9ff', 0.4, 12);
      fx.burst(tgt.x, tgt.y, 24, { color: ['#7ff9ff', '#ffffff'], speed: 600, size: 6 });
      fx.text(tgt.x, tgt.y - tgt.r - 30, 'BLOCKED', { size: 30, color: '#7ff9ff' });
      if (att.x !== undefined && att.vx !== undefined) { att.vx = -sign(tgt.x - nx) * 600; att.vy = -300; }
      return;
    }
    const giantAtt = att.giantT > 0 ? 1.6 : 1, giantTgt = tgt.giantT > 0 ? 2.4 : 1;
    const add = Math.round(6 * power * giantAtt);
    tgt.dmg += add;
    const kb = (260 + tgt.dmg * 11) * power * giantAtt * G.kbScale / giantTgt;
    let dx = tgt.x - nx, dy = tgt.y - ny; const d = Math.hypot(dx, dy) || 1; dx /= d; dy /= d;
    if (Math.abs(dx) < 0.3) dx = 0.3 * (sign(dx) || att.facing || 1);
    tgt.vx = dx * kb; tgt.vy = Math.min(dy * kb, 0) - kb * 0.45 - 220;
    tgt.onGround = false; tgt.slamming = false;
    tgt.hitstunT = 0.25 + kb / 4500; tgt.hurtT = 0.4;
    tgt.airJumps = 2; tgt.airDash = 1;        // always give the victim a chance to recover
    tgt.sx = 1.5; tgt.sy = 0.6;
    if (att.vx !== undefined && att !== tgt) att.vx *= -0.25;
    tgt.lastHitBy = att.user ? att : null; tgt.lastHitT = G.now;

    const big = kb > 1400;
    fx.stop(Math.min(0.14, 0.035 + kb / 14000));
    fx.shake(Math.min(0.7, kb / 3200));
    const cx = (tgt.x + nx) / 2, cy = (tgt.y + ny) / 2;
    fx.burst(cx, cy, big ? 26 : 14, { color: ['#fff', '#ffe066', tgt.color], speed: big ? 900 : 600, size: 7, gravity: 300 });
    fx.burst(cx, cy, big ? 6 : 3, { color: '#fff', speed: 500, size: 14, shape: 'star', gravity: 0, life: 0.4 });
    fx.ring(cx, cy, big ? 120 : 70, '#fff', 0.25, 8);
    fx.text(tgt.x, tgt.y - tgt.r - 20, '+' + add + '%', { size: big ? 46 : 34, color: dmgColor(tgt.dmg) });
    if (big) { fx.flash(0.18); fx.text(cx, cy - 60, ['SMASH!', 'BONK!', 'WHAM!', 'POW!'][(Math.random() * 4) | 0], { size: 60, color: '#ffd23f' }); }
    sfx.hit(big ? 1.4 : 1);
  }

  function dmgColor(d) {
    if (d < 40) return '#ffffff';
    if (d < 80) return '#ffe066';
    if (d < 120) return '#ff9a3c';
    return '#ff3b5c';
  }
  G.dmgColor = dmgColor;

  function dust(b, n) {
    fx.burst(b.x, b.y + b.r, n, { color: '#e8dcc8', speed: 260, size: 9, gravity: -60, spread: Math.PI * 0.8, angle: -Math.PI / 2, life: 0.45, drag: 4 });
  }

  function shockwave(b) {
    const R = b.r * 5;
    fx.ring(b.x, b.y + b.r, R, '#fff', 0.35, 14);
    fx.ring(b.x, b.y + b.r, R * 0.6, b.color, 0.3, 10);
    dust(b, 26); fx.shake(b.giantT > 0 ? 0.6 : 0.35); sfx.slam();
    for (const o of G.blobs) {
      if (o === b || !o.alive) continue;
      const d = Math.hypot(o.x - b.x, (o.y - b.y) * 1.5);
      if (d < R) hit(b, o, 1.25 * (1 - d / R) + 0.5, b.x, b.y + b.r * 2);
    }
  }

  function ko(b) {
    if (!b.alive) return;
    b.alive = false; b.deathT = G.now;
    const ex = clamp(b.x, 30, W - 30), ey = clamp(b.y, 30, H - 30);
    fx.burst(ex, ey, 50, { color: [b.color, '#fff', '#ffd23f'], speed: 1300, size: 11, gravity: 200, life: 1 });
    fx.burst(ex, ey, 10, { color: '#fff', speed: 700, size: 22, shape: 'star', gravity: 0, life: 0.7 });
    fx.ring(ex, ey, 260, b.color, 0.5, 20);
    fx.shake(0.55); fx.flash(0.25, b.color); sfx.ko();

    if (G.state === 'countdown') { b.alive = true; respawnInLobby(b); return; } // no free eliminations before the bell
    if (G.state === 'lobby') { setTimeout(() => { if (G.state === 'lobby' && G.byUser.get(b.user) === b) { b.alive = true; respawnInLobby(b); } }, 1200); return; }

    const killer = b.lastHitBy && G.now - b.lastHitT < 5 ? b.lastHitBy : null;
    if (killer && killer !== b) {
      killer.kos++;
      if (!killer.isBot) stat(killer.user, killer.name).kos++;
      killer.koTimes = killer.koTimes.filter(t => G.now - t < 4); killer.koTimes.push(G.now);
      const c = killer.koTimes.length;
      if (!G.firstKO) { G.firstKO = true; fx.shout('FIRST BONK!', { color: '#ff3b6b', sub: killer.name }); }
      else if (c === 2) fx.shout('DOUBLE BONK!', { color: '#ffd23f', sub: killer.name });
      else if (c === 3) fx.shout('TRIPLE BONK!', { color: '#ff9a3c', sub: killer.name });
      else if (c >= 4) fx.shout('RAMPAGE!!', { color: '#ff3b5c', sub: killer.name });
    }
    G.killfeed.unshift({ killer: killer ? killer.name : null, kc: killer ? killer.color : '', victim: b.name, vc: b.color, t: G.now });
    G.killfeed.length = Math.min(G.killfeed.length, 7);

    if (!b.isBot) {
      // eliminated humans become ghosts: they keep typing (and can be revived by support)
      setTimeout(() => {
        if (G.byUser.get(b.user) !== b || b.alive) return;
        b.ghost = true; b.x = rand(380, W - 380); b.y = rand(330, 600); b.vx = 0; b.vy = 0;
      }, 600);
    }
    checkEnd(b);
  }

  function checkEnd(last) {
    if (G.state !== 'fight') return;
    const alive = G.blobs.filter(b => b.alive);
    G.aliveCount = alive.length;
    if (alive.length === 2 && !G.showdown && G.startCount > 2) { G.showdown = true; fx.shout('FINAL SHOWDOWN', { color: '#ff3b6b', sub: alive[0].name + '  vs  ' + alive[1].name, dur: 1.8 }); }
    if (alive.length <= 1) {
      const w = alive[0] || last;
      fx.slow(1.4, 0.2); fx.flash(0.5);
      G.state = 'ending'; G.timer = 1.6; G.winner = w;
    }
  }

  // ---------------- support (bits / tips / subs) ----------------
  // dollars: dollar-equivalent value; src: label like "500 bits" or "$5.00 tip"
  G.support = function (info, dollars, src) {
    let b = G.byUser.get(info.user);
    const effects = [];
    if (!b && (G.state === 'lobby' || dollars >= cfg.tierRevive)) {
      b = addBlob(info.user, info.display, info.color, false, info.sub);
      if (b && G.state !== 'lobby') {
        b.x = G.plat.cx + rand(-G.plat.half * 0.6, G.plat.half * 0.6); b.y = -80;
        b.shieldT = 4; effects.push('DROPS IN!');
      }
      if (b) syncBots();
    }
    if (b) {
      b.crown = true;
      if (dollars >= cfg.tierRevive) {
        if (!b.alive && G.state !== 'lobby') {
          b.alive = true; b.ghost = false; b.dmg = 0; b.x = G.plat.cx + rand(-G.plat.half * 0.5, G.plat.half * 0.5); b.y = -80; b.vx = 0; b.vy = 0;
          b.shieldT = 4; b.spawned = false; effects.push('REVIVED!');
          fx.shout(b.name, { color: '#7dff8a', sub: 'IS BACK!', size: 110 });
          G.aliveCount = G.blobs.filter(x => x.alive).length;
        } else if (b.alive) {
          b.shieldT = 12; b.dmg = 0; effects.push('SHIELD + HEAL'); sfx.shield();
        }
      } else if (b.alive) { b.shieldT = Math.max(b.shieldT, 5); effects.push('SHIELD'); }
      if (dollars >= cfg.tierMeteor) {
        const n = clamp(3 + Math.floor(dollars - cfg.tierMeteor), 3, 12);
        meteorStrike(b, n); effects.push(n + ' METEORS');
      }
      if (dollars >= cfg.tierGiant && b.alive) { b.giantT = 12; effects.push('GIANT MODE'); }
      if (dollars >= cfg.tierChaos) { armageddon(b); effects.push('ARMAGEDDON'); }
      fx.confetti(b.alive ? b.x : W / 2, b.alive ? b.y : 300, 50 + dollars * 6);
    }
    addHype(Math.ceil(dollars * 8));
    G.banners.push({ name: info.display, color: b ? b.color : '#fff', src, effects, t: 0, dur: 4.5 + Math.min(3, dollars * 0.2), big: dollars >= cfg.tierGiant });
    dollars >= cfg.tierGiant ? sfx.bigCoin() : sfx.coin();
  };

  function meteorStrike(owner, n) {
    const rivals = G.blobs.filter(o => o.alive && o !== owner);
    for (let i = 0; i < n; i++) {
      const t = rivals.length ? rivals[(Math.random() * rivals.length) | 0] : null;
      const x = t ? t.x + rand(-40, 40) : G.plat.cx + rand(-G.plat.half, G.plat.half);
      G.meteors.push({ x, y: -120 - i * 60, vy: 0, warn: 0.9 + i * 0.35, owner, r: 34, trailT: 0 });
    }
  }
  function armageddon(owner) {
    fx.shout('ARMAGEDDON', { color: '#ff3b3b', sub: 'by ' + owner.name, dur: 2, now: true });
    fx.flash(0.8, '#ff3b3b'); fx.shake(1); sfx.boom();
    for (const o of G.blobs) if (o.alive && o !== owner && o.onGround) { o.vy = -rand(900, 1500); o.vx = rand(-500, 500); o.onGround = false; o.dmg += 10; }
    meteorStrike(owner, 14);
  }

  // ---------------- hype meter ----------------
  const HYPE_EVENTS = [
    { id: 'lowgrav', name: 'LOW GRAVITY', color: '#7ff9ff' },
    { id: 'meteors', name: 'METEOR SHOWER', color: '#ff9a3c' },
    { id: 'wind', name: 'HURRICANE', color: '#b8f0ff' },
    { id: 'mega', name: 'MEGA KNOCKBACK', color: '#ff3b6b' },
  ];
  function addHype(n) {
    if (G.hypeEvent || G.state === 'victory') return;
    G.hype = Math.min(cfg.hypeGoal, G.hype + n);
    if (G.hype >= cfg.hypeGoal && (G.state === 'fight' || G.state === 'lobby')) triggerHype();
  }
  G.addHype = addHype;
  function triggerHype() {
    const ev = HYPE_EVENTS[(Math.random() * HYPE_EVENTS.length) | 0];
    G.hypeEvent = { ...ev, t: 10, max: 10 };
    G.hype = 0;
    fx.shout('HYPE!', { color: ev.color, sub: ev.name, dur: 1.6, now: true });
    fx.flash(0.4, ev.color); sfx.hype(); fx.shake(0.4);
    if (ev.id === 'lowgrav') G.gravityScale = 0.4;
    if (ev.id === 'mega') G.kbScale = 1.6;
    if (ev.id === 'meteors') meteorStrike({ user: null, name: 'CHAT' }, 10);
  }
  function endHype() {
    G.hypeEvent = null; G.gravityScale = 1; G.kbScale = 1; G.wind = 0;
  }

  // ---------------- round flow ----------------
  function toLobby() {
    G.state = 'lobby'; G.timer = cfg.lobby; G.winner = null; endHype(); G.meteors = [];
    G.plat.half = START_HALF;
    for (const b of [...G.blobs]) { if (b.isBot) removeBlob(b); }
    for (const b of G.blobs) { b.alive = true; b.ghost = false; b.kos = 0; b.giantT = 0; respawnInLobby(b); }
    for (const u of G.queued) {
      if (!G.byUser.has(u)) addBlob(u, u, '', false);
    }
    G.queued.clear();
    syncBots();
  }
  G.toLobby = toLobby;

  function startCountdown() {
    if (humans().length < cfg.minPlayers) { G.timer = cfg.lobby; return; }
    syncBots();
    G.round++;
    G.state = 'countdown'; G.timer = 3.99;
    G.firstKO = false; G.showdown = false; G.suddenDeath = false; G.killfeed = [];
    endHype(); G.hype = Math.floor(G.hype / 2);
    const list = G.blobs;
    list.forEach((b, i) => {
      b.alive = true; b.ghost = false; b.dmg = 0; b.kos = 0; b.shieldT = 0; b.giantT = 0;
      b.x = G.plat.cx - START_HALF + 80 + (i + 0.5) * ((START_HALF * 2 - 160) / list.length);
      b.y = rand(-260, -60); b.vx = 0; b.vy = 0; b.spawned = false; b.slamming = false;
      if (!b.isBot) stat(b.user, b.name).games++;
    });
    G.startCount = list.length; G.aliveCount = list.length;
    sfx.beep(false);
  }

  function startFight() {
    G.state = 'fight'; G.timer = cfg.roundTime;
    fx.shout('BRAWL!', { color: '#ffd23f', size: 200, dur: 1, now: true });
    fx.shake(0.5); fx.flash(0.3); sfx.beep(true);
  }

  function finishRound() {
    const w = G.winner;
    G.state = 'victory'; G.timer = cfg.victoryTime;
    if (w) {
      w.alive = true; w.ghost = false; w.crown = true;
      if (!w.isBot) {
        const s = stat(w.user, w.name); s.wins++; s.streak = (s.streak || 0) + 1;
      }
      for (const b of G.blobs) if (b !== w && !b.isBot) stat(b.user, b.name).streak = 0;
      saveStats();
      fx.confetti(W * 0.25, H, 120); fx.confetti(W * 0.75, H, 120); fx.confetti(W / 2, H * 0.7, 80);
      sfx.fanfare();
      // winner floats to center stage
      w.vx = 0; w.vy = -900;
    }
  }

  // ---------------- simulation ----------------
  G.update = function (dt) {
    G.now += dt;
    const P = G.plat;

    if (G.hypeEvent) {
      G.hypeEvent.t -= dt;
      if (G.hypeEvent.id === 'wind') G.wind = Math.sin(G.now * 1.1) * 1100;
      if (G.hypeEvent.t <= 0) endHype();
    }

    // state machine
    if (G.state === 'lobby') {
      if (humans().length >= cfg.minPlayers) {
        const prev = Math.ceil(G.timer);
        G.timer -= dt;
        if (Math.ceil(G.timer) !== prev && G.timer <= 5 && G.timer > 0) sfx.beep(false);
        if (G.timer <= 0) startCountdown();
      } else G.timer = cfg.lobby;
    } else if (G.state === 'countdown') {
      const prev = Math.ceil(G.timer);
      G.timer -= dt;
      const c = Math.ceil(G.timer);
      if (c !== prev && c >= 1) { fx.shout(String(c), { color: '#fff', size: 220, dur: 0.9, now: true }); sfx.beep(false); }
      if (G.timer <= 0) startFight();
    } else if (G.state === 'fight') {
      G.timer -= dt;
      const elapsed = cfg.roundTime - G.timer;
      // the arena shrinks — keeps rounds short and forces action
      if (elapsed > 12) {
        const k = clamp((elapsed - 12) / (cfg.roundTime - 12), 0, 1);
        const target = START_HALF - (START_HALF - MIN_HALF) * k;
        if (target < P.half) {
          P.half = target;
          P.crumbleT -= dt;
          if (P.crumbleT <= 0) {
            P.crumbleT = 0.12;
            for (const s of [-1, 1]) fx.burst(P.cx + s * P.half, PY + rand(0, PLAT_THICK), 2, { color: ['#7a6a8a', '#5d4f6e', '#67c96b'], speed: 120, size: 12, gravity: 1400, shape: 'rect', life: 1.4, drag: 0.5 });
            if (Math.random() < 0.15) sfx.crumble();
          }
        }
      }
      if (G.timer <= 0) {
        if (!G.suddenDeath) { G.suddenDeath = true; fx.shout('SUDDEN DEATH', { color: '#ff3b3b', sub: 'meteors incoming', now: true }); G.kbScale = 1.5; }
        G.suddenT -= dt;
        if (G.suddenT <= 0) { G.suddenT = 1.2; meteorStrike({ user: null, name: 'SUDDEN DEATH' }, 1); }
        G.timer = 0;
      }
    } else if (G.state === 'ending') {
      G.timer -= dt;
      if (G.timer <= 0) finishRound();
    } else if (G.state === 'victory') {
      G.timer -= dt;
      if (G.winner && Math.random() < dt * 3) fx.confetti(rand(200, W - 200), H + 20, 20);
      if (G.timer <= 0) toLobby();
    }

    // meteors
    for (const m of G.meteors) {
      if (m.warn > 0) { m.warn -= dt; if (m.warn <= 0) sfx.meteorFall(); continue; }
      m.vy += 3000 * dt; m.y += m.vy * dt;
      m.trailT -= dt;
      if (m.trailT <= 0) { m.trailT = 0.016; fx.burst(m.x, m.y - 20, 2, { color: ['#ff9a3c', '#ffd23f', '#ff3b3b'], speed: 120, size: 14, gravity: -300, life: 0.4 }); }
      let boom = m.y + m.r >= PY && Math.abs(m.x - P.cx) <= P.half;
      if (!boom) for (const o of G.blobs) if (o.alive && o !== m.owner && Math.hypot(o.x - m.x, o.y - m.y) < o.r + m.r) { boom = true; break; }
      if (boom || m.y > H + 100) {
        m.dead = true;
        if (boom) {
          fx.burst(m.x, m.y, 40, { color: ['#ff9a3c', '#ffd23f', '#ff3b3b', '#fff'], speed: 1000, size: 12, life: 0.8 });
          fx.burst(m.x, m.y, 14, { color: '#5d4f6e', speed: 700, size: 12, shape: 'rect', gravity: 1500, life: 1.2 });
          fx.ring(m.x, m.y, 200, '#ffd23f', 0.4, 18); fx.shake(0.5); fx.flash(0.15, '#ff9a3c'); sfx.boom();
          const src = { user: null, x: m.x, y: m.y, facing: 1 }; // pseudo attacker: no recoil on the owner
          for (const o of G.blobs) {
            if (!o.alive || o === m.owner) continue;
            const d = Math.hypot(o.x - m.x, o.y - m.y);
            if (d < 170) {
              const before = o.lastHitBy;
              hit(src, o, 1.5 * (1 - d / 170) + 0.6, m.x, m.y + 30);
              o.lastHitBy = m.owner && m.owner.user ? m.owner : before;
            }
          }
        }
      }
    }
    G.meteors = G.meteors.filter(m => !m.dead);

    // blobs
    const live = G.blobs;
    for (const b of live) {
      // idle squash recovery (springy)
      b.sx += (1 - b.sx) * Math.min(1, dt * 12); b.sy += (1 - b.sy) * Math.min(1, dt * 12);
      b.blinkT -= dt; if (b.blinkT < -0.12) b.blinkT = rand(2, 5);
      b.hurtT -= dt; b.shieldT -= dt; b.giantT -= dt; b.attackT -= dt; b.hitstunT -= dt;
      const targetR = b.baseR * (b.giantT > 0 ? 2.1 : 1);
      b.r += (targetR - b.r) * Math.min(1, dt * 6);

      if (!b.alive) {
        if (b.ghost) { // drift
          b.x += Math.sin(G.now * 0.7 + b.baseR * 7) * 40 * dt; b.y += Math.cos(G.now * 1.3 + b.x * 0.01) * 20 * dt;
        }
        continue;
      }
      if (G.state === 'victory' && b === G.winner) {
        // float up to center stage
        b.x += (W / 2 - b.x) * Math.min(1, dt * 3); b.y += (430 - b.y) * Math.min(1, dt * 3);
        b.vx = 0; b.vy = 0; b.r += (b.baseR * 2.6 - b.r) * Math.min(1, dt * 4);
        continue;
      }

      ai(b, dt);

      if (b.slamQueued && b.vy >= 0) startSlam(b);
      b.vy += GRAV * G.gravityScale * dt * (b.slamming ? 0 : 1);
      b.vx += G.wind * dt * (b.onGround ? 0.4 : 1);
      if (b.onGround) b.vx *= Math.exp(-(b.hitstunT > 0 ? 1.5 : 7) * dt);
      else b.vx *= Math.exp(-0.6 * dt);
      b.x += b.vx * dt; b.y += b.vy * dt;

      // trail for fast blobs
      const spd = Math.hypot(b.vx, b.vy);
      if (spd > 900 || b.attackT > 0) { b.trail.push({ x: b.x, y: b.y, r: b.r }); if (b.trail.length > 8) b.trail.shift(); }
      else if (b.trail.length) b.trail.shift();
      if (b.hitstunT > 0 && spd > 1200 && Math.random() < 0.6) fx.burst(b.x, b.y, 1, { color: '#ffffffcc', speed: 40, size: b.r * 0.5, gravity: 0, life: 0.3 });

      // platform collision
      const over = Math.abs(b.x - P.cx) <= P.half + b.r * 0.2;
      const wasGround = b.onGround;
      b.onGround = false;
      if (over && b.vy >= 0 && b.y + b.r >= PY && b.y + b.r - b.vy * dt - 2 <= PY + 6) {
        b.y = PY - b.r;
        if (!wasGround) land(b);
        b.vy = 0; b.onGround = true; b.airJumps = 2; b.airDash = 1;
      } else if (b.y + b.r > PY + 6 && b.y - b.r < PY + PLAT_THICK && Math.abs(b.x - P.cx) < P.half + b.r) {
        // hit the slab's side: push out
        const s = sign(b.x - P.cx); b.x = P.cx + s * (P.half + b.r); b.vx = s * Math.abs(b.vx) * 0.3;
      }

      // blast zones
      if (b.y > H + 120 || b.x < -160 || b.x > W + 160 || b.y < -700) ko(b);
    }

    // blob vs blob
    for (let i = 0; i < live.length; i++) {
      const a = live[i]; if (!a.alive) continue;
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j]; if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
        if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= rr) continue;
        const ov = rr - d, nx = dx / d, ny = dy / d;
        const ma = a.r * a.r, mb = b.r * b.r, mt = ma + mb;
        a.x -= nx * ov * (mb / mt); a.y -= ny * ov * (mb / mt);
        b.x += nx * ov * (ma / mt); b.y += ny * ov * (ma / mt);
        const aAtk = a.attackT > 0 && !a.hitList.has(b), bAtk = b.attackT > 0 && !b.hitList.has(a);
        if (aAtk) { a.hitList.add(b); hit(a, b, a.slamming ? 1.3 : 1); }
        if (bAtk) { b.hitList.add(a); hit(b, a, b.slamming ? 1.3 : 1); }
        if (!aAtk && !bAtk) { // soft jelly bump
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) { const imp = -rel * 0.6; a.vx -= nx * imp * (mb / mt); b.vx += nx * imp * (ma / mt); }
          a.sx = 1 + Math.abs(ny) * 0.15; b.sx = 1 + Math.abs(ny) * 0.15;
        }
      }
    }

    // banners
    if (G.banners.length) { G.banners[0].t += dt; if (G.banners[0].t > G.banners[0].dur) G.banners.shift(); }
  };

  function land(b) {
    const impact = b.vy;
    if (b.slamming) { b.slamming = false; b.attackT = 0; shockwave(b); b.sx = 1.7; b.sy = 0.45; return; }
    const k = clamp(impact / 2200, 0, 1);
    b.sx = 1 + k * 0.6; b.sy = 1 - k * 0.45;
    if (!b.spawned) { b.spawned = true; dust(b, 14); sfx.pop(); fx.ring(b.x, PY, 60, '#fff', 0.3, 5); }
    else if (impact > 700) { dust(b, 6); sfx.land(); }
    if (impact > 1500) fx.shake(0.12);
  }

  // public hooks for testing/demo
  G.act = act; G.join = join; G.syncBots = syncBots; G.triggerHype = triggerHype; G.modCommand = modCommand;
  syncBots();
})();
