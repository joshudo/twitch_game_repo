// BLOB BRAWL — core game (isometric): blobs in a 3D world on a crumbling tile arena.
// World: x,y on the floor plane (0..SIZE), z = height (0 = tile top). Gravity pulls -z.
(function () {
  const cfg = BB.cfg, fx = BB.fx, sfx = BB.sfx;
  const W = 1920, H = 1080;
  const N = 12, T = 70, SIZE = N * T, C = SIZE / 2;    // 12x12 tiles
  const CX = 960, CY = 640, K = Math.SQRT1_2;          // iso projection
  const GRAV = 2500;
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  // classic 2:1 isometric: rotate floor 45°, squash vertically by half, z goes straight up
  function proj(x, y, z = 0) { return { x: CX + (x - y) * K, y: CY + (x + y - SIZE) * K * 0.5 - z }; }

  const BOT_NAMES = ['Blobert', 'Squishy', 'Gloop', 'Wobbles', 'Jellybean', 'Mochi', 'Bounce', 'Goober', 'Pudding', 'Splat', 'Noodle', 'Dumpling'];

  function hashHue(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; }
  function pickColor(user, color) {
    if (color && /^#[0-9a-f]{6}$/i.test(color)) {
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

  // ---------------- tiles ----------------
  const tiles = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++)
    tiles.push({ i, j, alive: true, warnT: 0, fall: 0, fallV: 0, gone: false, ring: Math.min(i, j, N - 1 - i, N - 1 - j), wob: 0 });
  const tileOrder = [...tiles].sort((a, b) => (a.i + a.j) - (b.i + b.j)); // back-to-front
  function tileCell(i, j) { return i < 0 || j < 0 || i >= N || j >= N ? null : tiles[i * N + j]; }
  function tileAt(x, y) { const t = tileCell(Math.floor(x / T), Math.floor(y / T)); return t && t.alive ? t : null; }
  function breakTile(t, warn) {
    if (!t || !t.alive || t.warnT > 0) return;
    if (warn > 0) t.warnT = warn; else dropTile(t);
  }
  function dropTile(t) {
    t.alive = false; t.warnT = 0; t.fall = 0; t.fallV = rand(0, 200); t.gone = false;
    const p = proj((t.i + 0.5) * T, (t.j + 0.5) * T, 0);
    fx.burst(p.x, p.y, 6, { color: ['#6fd26f', '#6b4f3a', '#57402f'], speed: 260, size: 10, gravity: 1400, shape: 'rect', life: 1, drag: 0.5 });
    sfx.crumble();
  }
  function restoreTiles() { for (const t of tiles) { t.alive = true; t.warnT = 0; t.fall = 0; t.gone = false; t.wob = 0.3; } }
  function randomTileSpot() {
    const live = tiles.filter(t => t.alive && t.warnT <= 0);
    const t = live.length ? live[(Math.random() * live.length) | 0] : tiles[(C / T | 0) * N + (C / T | 0)];
    return { x: (t.i + rand(0.25, 0.75)) * T, y: (t.j + rand(0.25, 0.75)) * T };
  }

  const G = {
    W, H, N, T, SIZE, C, proj, tiles, tileOrder, tileAt, tileCell,
    state: 'lobby', timer: cfg.lobby, round: 0,
    blobs: [], byUser: new Map(), queued: new Set(),
    meteors: [], killfeed: [], banners: [],
    hype: 0, hypeEvent: null, hypeCool: new Map(),
    gravityScale: 1, kbScale: 1, windX: 0, windY: 0,
    winner: null, firstKO: false, showdown: false, suddenDeath: false, suddenT: 0, nextRing: 0, regenT: 0,
    now: 0, startCount: 0,
    stats,
    tileFrac() { return tiles.filter(t => t.alive).length / tiles.length; },
    topStats(key = 'wins', n = 5) {
      return Object.entries(stats).filter(([, s]) => s[key] > 0).sort((a, b) => b[1][key] - a[1][key]).slice(0, n).map(([, s]) => s);
    },
  };
  BB.game = G;

  // screen position of a blob's center
  const sp = b => proj(b.x, b.y, b.z + b.r);
  G.sp = sp;

  // ---------------- blobs ----------------
  function makeBlob(user, display, color, isBot, sub) {
    const n = G.blobs.length;
    const baseR = clamp(44 - n * 0.25, 20, 44); // big enough to read faces on stream, shrinks for crowds
    const s = randomTileSpot();
    return {
      user, name: display.slice(0, 16), color: pickColor(user, color), isBot: !!isBot, sub: !!sub,
      x: s.x, y: s.y, z: rand(500, 900), vx: 0, vy: 0, vz: 0, r: baseR, baseR, dmg: 0,
      alive: true, ghost: false, onGround: false, airJumps: 2, airDash: 1, facing: 1,
      sx: 1, sy: 1, attackT: 0, hitList: new Set(), slamming: false, slamQueued: false,
      hitstunT: 0, shieldT: 0, giantT: 0, lastCmdT: -99, cmdT: -99, aiT: rand(0.5, 1.5),
      lastHitBy: null, lastHitT: -99, blinkT: rand(1, 4), kos: 0, koTimes: [], trail: [],
      spawned: false, hurtT: 0, booT: -99, deathT: 0, crown: false,
      stance: 'balanced', target: null, charges: { dash: 0, jump: 0, slam: 0 }, recT: 0, powerDash: false, powerSlam: false,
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
    for (const o of G.blobs) if (o.target === b) { o.target = null; o.stance = 'attack'; } // no grudges against blobs that left
  }
  const humans = () => G.blobs.filter(b => !b.isBot);

  function syncBots() {
    if (G.state !== 'lobby') return;
    const want = Math.max(0, cfg.fillBots - humans().length);
    const bots = G.blobs.filter(b => b.isBot);
    while (bots.length > want) {
      const b = bots.pop(), p = sp(b);
      fx.burst(p.x, p.y, 18, { color: b.color, speed: 400, size: 8 }); sfx.pop();
      removeBlob(b);
    }
    let i = 0;
    while (bots.length < want && i++ < 50) {
      const name = BOT_NAMES.find(n => !G.byUser.has('bot:' + n)) || ('Bot' + ((Math.random() * 999) | 0));
      bots.push(addBlob('bot:' + name, name + ' [CPU]', '', true));
    }
  }
  function spawnDrop(b, z = rand(500, 900)) {
    const s = randomTileSpot();
    b.x = s.x; b.y = s.y; b.z = z; b.vx = 0; b.vy = 0; b.vz = 0;
    b.dmg = 0; b.spawned = false; b.hitstunT = 0; b.slamming = false; b.onGround = false; b.trail.length = 0;
  }

  // ---------------- commands ----------------
  // Twitch viewers see the stream 2–10 s late, so nothing here needs split-second timing:
  //  • STANCES (!attack / !defend / !target name) set a persistent intent the blob's brain follows.
  //  • POWER MOVES (!dash / !jump / !slam) are loaded as charges; the blob spends each one at the
  //    best moment (power dash when a rival is close, super-jump when it's falling, power slam on a crowd).
  const CMDS = {
    join: 'join', play: 'join',
    attack: 'attack', aggro: 'attack', fight: 'attack', a: 'attack',
    defend: 'defend', def: 'defend', safe: 'defend', turtle: 'defend',
    target: 'target', hunt: 'target', grudge: 'target', t: 'target',
    dash: 'dash', d: 'dash', charge: 'dash', left: 'dash', right: 'dash', up: 'dash', down: 'dash',
    jump: 'jump', j: 'jump', hop: 'jump',
    slam: 'slam', s: 'slam',
    boo: 'boo',
  };
  const MAX_CHARGE = 3;
  const LATE_JOIN = 6; // seconds into a fight that a delayed "!join" still gets you in

  function lateWindow() {
    return G.state === 'countdown' || (G.state === 'fight' && cfg.roundTime - G.timer < LATE_JOIN);
  }

  G.chat = function (m) {
    const last = G.hypeCool.get(m.user) || -99;
    if (G.now - last > 2) { G.hypeCool.set(m.user, G.now); addHype(1); }

    const words = (m.text || '').trim().toLowerCase().split(/\s+/);
    const idx = Math.max(0, words.findIndex(w => w.startsWith('!')));
    const first = words[idx] || '';
    const word = first.replace(/^!/, '');
    const cmd = (word.length > 1 || first.startsWith('!')) ? CMDS[word] : null;
    const arg = (words[idx + 1] || '').replace(/^@/, '');

    if (m.mod && first === '!bb') return modCommand(words[idx + 1]);
    let b = G.byUser.get(m.user);
    if (!cmd) { if (b && (b.alive || b.ghost) && !first.startsWith('!')) BB.face.chat(b, m.text, m.id); return; } // blobs speak their owner's chat
    if (cmd === 'join') {
      if (b) { if (m.sub) b.sub = true; return; }
      if (G.state === 'lobby' || lateWindow()) join(m);
      else if (!G.queued.has(m.user)) { G.queued.add(m.user); fx.text(W - 260, 210, m.display + ' queued', { size: 26, color: '#ffd23f' }); }
      return;
    }
    if (!b) {
      // any command joins you in the lobby (or the late-entry window): zero friction
      if (G.state === 'lobby' || lateWindow()) b = join(m); else return;
      if (!b) return;
    }
    act(b, cmd, true, arg);
  };

  function join(m) {
    const b = addBlob(m.user, m.display, m.color, false, m.sub);
    if (!b) return null;
    sfx.join(); syncBots();
    if (G.state !== 'lobby') {
      // late entry: drop in with a short shield, counts for this round
      spawnDrop(b, 700); b.shieldT = 3; b.charges.jump = 1; G.startCount++;
      if (G.state === 'fight') fx.text(W / 2, 170, m.display + ' — LATE ENTRY!', { size: 36, color: '#7dff8a', life: 1.6 });
    }
    BB.face.react(b, 'ecstatic', 1.2); BB.face.say(b, 'join', 0.8);
    BB.events.emit('g:join', { name: b.name, late: G.state !== 'lobby', bot: b.isBot });
    const p = proj(b.x, b.y, 0);
    fx.text(p.x, 140, m.display + ' joined!', { size: 30, color: b.color, life: 1.2 });
    return b;
  }

  function act(b, cmd, human, arg) {
    if (human) {
      if (G.now - b.cmdT < cfg.cmdCooldown && cmd !== 'boo') return;
      b.cmdT = G.now; b.lastCmdT = G.now;
    }
    if (G.state === 'victory' && !b.alive) return;
    if (!b.alive) { boo(b); return; }
    if (cmd === 'attack' || cmd === 'defend') setStance(b, cmd);
    else if (cmd === 'target') setTarget(b, arg);
    else if (cmd === 'dash' || cmd === 'jump' || cmd === 'slam') addCharge(b, cmd);
  }

  const CHARGE_COLOR = { dash: '#ff9a3c', jump: '#7ff9ff', slam: '#c08bff' };
  G.CHARGE_COLOR = CHARGE_COLOR;
  function addCharge(b, k) {
    const p = sp(b);
    if (b.charges[k] >= MAX_CHARGE) { fx.text(p.x, p.y - b.r - 50, k.toUpperCase() + ' FULL', { size: 22, color: '#cfc6e6', life: 0.6 }); return; }
    b.charges[k]++;
    fx.text(p.x, p.y - b.r - 50, '+' + k.toUpperCase(), { size: 28, color: CHARGE_COLOR[k], life: 0.8 });
    fx.burst(p.x, p.y, 8, { color: CHARGE_COLOR[k], speed: 260, size: 6, gravity: -300, life: 0.5 });
    sfx.pop(); b.sx = 1.2; b.sy = 0.85;
    BB.face.react(b, 'determined', 0.5);
  }
  function setStance(b, s) {
    if (b.stance === s) return;
    b.stance = s; b.target = null;
    const p = sp(b);
    fx.text(p.x, p.y - b.r - 50, s === 'attack' ? 'ATTACK MODE' : 'DEFENSE MODE', { size: 30, color: s === 'attack' ? '#ff5a6e' : '#6ab8ff', life: 1 });
    fx.ring(p.x, p.y + b.r, b.r * 2.2, s === 'attack' ? '#ff5a6e' : '#6ab8ff', 0.4, 8, true);
    BB.face.react(b, s === 'attack' ? 'angry' : 'smug', 1);
    BB.face.sayText(b, s === 'attack' ? pick(['ATTACK MODE!', "Let's rumble!", 'Who wants some?!']) : pick(['Safety first.', 'Turtle time.', 'Not today!']));
  }
  function setTarget(b, name) {
    if (!name) return;
    const t = G.byUser.get(name) || G.byUser.get('bot:' + name) || G.blobs.find(o => o.name.toLowerCase().startsWith(name));
    if (!t || t === b || !t.alive) return;
    b.stance = 'target'; b.target = t;
    BB.events.emit('g:grudge', { from: b.name, to: t.name, toBot: t.isBot });
    BB.face.react(b, 'angry', 1.5); BB.face.react(t, 'scared', 1.5, { pop: true });
    BB.face.sayText(b, pick([`Coming for you, ${t.name}!`, `${t.name}! You're MINE!`, `Hey ${t.name}... BONK time.`]), true);
    const p = sp(t);
    fx.ring(p.x, p.y, t.r * 2.5, '#ff3b3b', 0.5, 10);
  }
  const pick = a => a[(Math.random() * a.length) | 0];

  function jump(b) {
    const k = b.giantT > 0 ? 0.85 : 1;
    const p = proj(b.x, b.y, b.z);
    if (b.onGround) { b.vz = 950 * k; dust(b, 10); }
    else if (b.airJumps > 0 && b.z > -170) {
      b.airJumps--; b.vz = 840 * k;
      fx.ring(p.x, p.y, b.r * 1.8, b.color, 0.3, 6, true);
    } else return false;
    b.onGround = false; b.slamming = false;
    b.sx = 0.65; b.sy = 1.4; sfx.jump();
    return true;
  }
  // loaded !jump charge: a rescue rocket back to solid ground
  function superJump(b) {
    const s = safestSpot(b), dx = s.x - b.x, dy = s.y - b.y, d = Math.hypot(dx, dy) || 1;
    const sp2 = Math.min(1000, 300 + d * 1.1);
    b.vx = dx / d * sp2; b.vy = dy / d * sp2; b.vz = 1250;
    b.onGround = false; b.slamming = false; b.airDash = 1; b.hitstunT = 0;
    b.sx = 0.55; b.sy = 1.6; sfx.jump(); sfx.shield();
    const p = sp(b);
    fx.ring(p.x, p.y, b.r * 3, CHARGE_COLOR.jump, 0.45, 12, true);
    fx.burst(p.x, p.y, 24, { color: [CHARGE_COLOR.jump, '#fff'], speed: 700, size: 8, gravity: 600 });
    fx.text(p.x, p.y - b.r - 40, 'SAVED!', { size: 46, color: CHARGE_COLOR.jump, life: 1.1 });
    BB.face.react(b, 'ecstatic', 1.3); BB.face.sayText(b, pick(['NOT TODAY!', 'Thanks, chat!', 'Nice try!', 'WHEEE!']), true);
  }
  function dash(b, dx, dy, power = false) {
    if (!b.onGround) { if (b.airDash <= 0) return; b.airDash--; b.vz = Math.max(b.vz, 260); }
    const spd = (b.onGround ? 780 : 880) * (b.giantT > 0 ? 0.8 : 1) * (power ? 1.35 : 1);
    b.vx = dx * spd; b.vy = dy * spd;
    const sdx = dx - dy; if (Math.abs(sdx) > 0.1) b.facing = Math.sign(sdx);
    b.attackT = power ? 0.4 : 0.3; b.powerDash = power; b.hitList.clear(); b.slamming = false;
    b.sx = 1.45; b.sy = 0.7; sfx.dash(); BB.face.say(b, 'dash', power ? 0.5 : 0.06);
    const p = proj(b.x, b.y, b.z + b.r * 0.4);
    fx.burst(p.x, p.y, power ? 22 : 8, { color: power ? [CHARGE_COLOR.dash, '#fff'] : '#ffffffaa', speed: power ? 500 : 250, angle: Math.atan2(-(dx + dy) * 0.5, -(dx - dy)), spread: 1, size: 7, gravity: -100 });
    if (power) { fx.shake(0.15); fx.text(p.x, p.y - b.r - 30, 'POWER DASH!', { size: 32, color: CHARGE_COLOR.dash, life: 0.8 }); }
  }
  function dashToward(b, tx, ty, power) {
    const dx = tx - b.x, dy = ty - b.y, d = Math.hypot(dx, dy) || 1;
    dash(b, dx / d, dy / d, power);
  }
  function nearestRival(b, maxD = 1e9) {
    let best = null, bd = maxD;
    for (const o of G.blobs) if (o !== b && o.alive) { const d = Math.hypot(o.x - b.x, o.y - b.y) + Math.abs(o.z - b.z) * 0.5; if (d < bd) { bd = d; best = o; } }
    return best;
  }
  function rivalsNear(b, R) {
    let n = 0;
    for (const o of G.blobs) if (o !== b && o.alive && Math.abs(o.z - b.z) < 80 && Math.hypot(o.x - b.x, o.y - b.y) < R) n++;
    return n;
  }
  function unsafe(b) { // over the void, on a cracking tile, or about to step off
    const t = tileAt(b.x, b.y);
    if (!t || t.warnT > 0) return true;
    for (const [ox, oy] of [[45, 0], [-45, 0], [0, 45], [0, -45]]) if (!tileAt(b.x + ox, b.y + oy)) return true;
    return false;
  }
  function safestSpot(b) {
    // nearest solid, non-warned tile center, biased toward the middle
    let best = null, bd = 1e9;
    for (const t of tiles) {
      if (!t.alive || t.warnT > 0) continue;
      const x = (t.i + 0.5) * T, y = (t.j + 0.5) * T;
      const d = Math.hypot(x - b.x, y - b.y) + Math.hypot(x - C, y - C) * 0.35;
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best || { x: C, y: C };
  }
  function slam(b, power = false) {
    if (b.slamming) return;
    b.powerSlam = power;
    if (b.onGround) { b.vz = power ? 900 : 620; b.onGround = false; b.slamQueued = true; b.sx = 0.7; b.sy = 1.3; sfx.jump(); return; }
    startSlam(b);
  }
  function startSlam(b) {
    b.slamming = true; b.slamQueued = false; b.vz = -2000; b.vx *= 0.25; b.vy *= 0.25;
    b.attackT = 0.6; b.hitList.clear(); b.sx = 0.7; b.sy = 1.45; sfx.dash();
    BB.face.say(b, 'slam', b.powerSlam ? 0.8 : 0.2, b.powerSlam);
  }
  function boo(b) {
    if (!b.ghost || G.now - b.booT < 3) return;
    b.booT = G.now;
    const best = nearestRival(b, 500);
    const p = sp(b);
    fx.text(p.x, p.y - 40, 'BOO!', { size: 34, color: '#c9b8ff' }); sfx.boo();
    if (best) {
      const dx = best.x - b.x, dy = best.y - b.y, d = Math.hypot(dx, dy) || 1;
      best.vx += dx / d * 260; best.vy += dy / d * 260; best.vz += 150;
      const q = sp(best); fx.burst(q.x, q.y, 8, { color: '#c9b8ff', speed: 200, size: 6, gravity: -200 });
    }
  }

  function modCommand(arg) {
    if (arg === 'start' && G.state === 'lobby') G.timer = 0.01;
    else if (arg === 'reset') toLobby();
    else if (arg === 'bots') { cfg.fillBots = cfg.fillBots ? 0 : 6; syncBots(); }
  }

  // ---------------- brains ----------------
  // Every blob is driven by this brain. Viewers steer it with stances and feed it power-move charges,
  // so their input matters without needing frame-perfect timing over a delayed stream.
  const STANCE = {
    balanced: { every: [0.7, 1.5], seek: 380, aggro: 0.55 },
    attack:   { every: [0.45, 0.95], seek: 700, aggro: 0.85 },
    target:   { every: [0.45, 0.9], seek: 9999, aggro: 0.9 },
    defend:   { every: [0.8, 1.5], seek: 220, aggro: 0.7 },
  };
  function ai(b, dt) {
    if (!b.alive) return;
    b.aiT -= dt; b.recT -= dt;
    const ch = b.charges;
    if (b.target && !b.target.alive) { b.target = null; b.stance = 'attack'; }

    // 1) recovery is automatic; a loaded !jump charge is the guaranteed rescue
    const overVoid = !tileAt(b.x, b.y);
    if (overVoid && !b.onGround && (b.vz < 0 || b.z < 0)) {
      if (b.recT > 0) return;
      b.recT = 0.16;
      const skill = b.isBot ? 0.55 : 0.7;
      const s = safestSpot(b);
      // the rescue charge only fires once normal recovery has run out (keeps SAVED! special)
      const spent = (b.airJumps <= 0 && b.airDash <= 0) || b.z < -140;
      if (ch.jump > 0 && spent && b.z > -330) { ch.jump--; superJump(b); return; }
      if (b.airDash > 0 && Math.random() < skill) dashToward(b, s.x, s.y);
      else if (b.airJumps > 0 && Math.random() < skill) jump(b);
      return;
    }
    if (G.state === 'countdown') return;

    // 2) dodge incoming meteors (defenders always, others sometimes)
    if (b.onGround && G.now - (b.dodgeT || 0) > 1) {
      for (const m of G.meteors) {
        if (Math.hypot(m.x - b.x, m.y - b.y) > 150) continue;
        b.dodgeT = G.now;
        if (b.stance === 'defend' || Math.random() < 0.35) {
          const s = safestSpot({ x: b.x * 2 - m.x, y: b.y * 2 - m.y });
          dashToward(b, s.x, s.y);
          return;
        }
        break;
      }
    }

    // 3) spend loaded power moves at the right moment
    if (b.onGround && ch.slam > 0 && rivalsNear(b, 190) >= 1) { ch.slam--; slam(b, true); return; }
    if (b.onGround && ch.dash > 0 && b.attackT <= 0) {
      const r = b.stance === 'target' && b.target ? b.target : nearestRival(b, 330);
      if (r && Math.hypot(r.x - b.x, r.y - b.y) < 330) { ch.dash--; dashToward(b, r.x, r.y, true); return; }
    }

    if (b.aiT > 0) return;
    const S = STANCE[b.stance] || STANCE.balanced;
    b.aiT = rand(S.every[0], S.every[1]) * (b.isBot ? 1.15 : 1);
    if (b.onGround && unsafe(b)) { const s = safestSpot(b); dashToward(b, s.x, s.y); return; }

    if (b.stance === 'defend' && b.onGround) {
      // hold the middle; only counter-attack what comes close
      if (Math.hypot(b.x - C, b.y - C) > SIZE * 0.2 && Math.random() < 0.7) { dashToward(b, C + rand(-60, 60), C + rand(-60, 60)); return; }
    }
    const tgt = b.stance === 'target' && b.target ? b.target : nearestRival(b, S.seek);
    const r = Math.random();
    if (tgt && r < S.aggro) {
      if (!b.onGround && b.z > tgt.z + 60 && Math.hypot(tgt.x - b.x, tgt.y - b.y) < 90) slam(b);
      else dashToward(b, tgt.x, tgt.y);
    } else if (r < 0.8) jump(b);
    else if (b.onGround && b.stance !== 'defend') slam(b);
  }

  // ---------------- combat ----------------
  // att: attacker blob (or pseudo {x,y,z}); ox,oy: impact origin on the floor
  function hit(att, tgt, power, ox, oy) {
    if (!tgt.alive || G.state === 'countdown') return;
    if (G.state === 'victory') power *= 0.6;
    ox = ox ?? att.x; oy = oy ?? att.y;
    const tp = sp(tgt);
    if (tgt.shieldT > 0) {
      tgt.shieldT = 0; sfx.shield();
      fx.ring(tp.x, tp.y, tgt.r * 2.4, '#7ff9ff', 0.4, 12);
      fx.burst(tp.x, tp.y, 24, { color: ['#7ff9ff', '#ffffff'], speed: 600, size: 6 });
      fx.text(tp.x, tp.y - tgt.r - 30, 'BLOCKED', { size: 30, color: '#7ff9ff' });
      BB.face.react(tgt, 'smug', 1.2);
      if (att.user) BB.face.react(att, 'shock', 0.6);
      if (att.vx !== undefined) { const dx = att.x - tgt.x, dy = att.y - tgt.y, d = Math.hypot(dx, dy) || 1; att.vx = dx / d * 500; att.vy = dy / d * 500; att.vz = 300; }
      return;
    }
    // power moves + stances: attackers hit harder, defenders shrug hits off but deal less
    if (att.powerDash && att.attackT > 0) power *= 1.5;
    if (att.stance === 'defend') power *= 0.85;
    const stanceTaken = tgt.stance === 'defend' ? 0.8 : tgt.stance === 'attack' || tgt.stance === 'target' ? 1.1 : 1;
    const giantAtt = att.giantT > 0 ? 1.6 : 1, giantTgt = tgt.giantT > 0 ? 2.4 : 1;
    const add = Math.round(6 * power * giantAtt);
    tgt.dmg += add;
    const kb = (200 + tgt.dmg * 8.5) * power * giantAtt * G.kbScale * stanceTaken / giantTgt;
    let dx = tgt.x - ox, dy = tgt.y - oy, d = Math.hypot(dx, dy);
    if (d < 1) { const a = rand(0, 6.28); dx = Math.cos(a); dy = Math.sin(a); d = 1; }
    tgt.vx = dx / d * kb; tgt.vy = dy / d * kb; tgt.vz = kb * 0.42 + 260;
    tgt.onGround = false; tgt.slamming = false;
    tgt.hitstunT = 0.25 + kb / 4500; tgt.hurtT = 0.4;
    tgt.airJumps = 2; tgt.airDash = 1;
    tgt.sx = 1.5; tgt.sy = 0.6;
    if (att.vx !== undefined && att !== tgt) { att.vx *= -0.25; att.vy *= -0.25; }
    tgt.lastHitBy = att.user ? att : null; tgt.lastHitT = G.now;

    const big = kb > 1100;
    // cartoon takes: eyes pop, body jiggles, someone yells
    BB.face.react(tgt, big ? 'shock' : 'hurt', big ? 0.7 : 0.35, { jelly: big ? 0.7 : 0.4, pop: big });
    BB.face.say(tgt, big ? 'bighit' : 'hit', big ? 0.6 : 0.2);
    if (att.user) BB.face.react(att, big ? 'smug' : 'determined', big ? 1 : 0.4);
    fx.stop(Math.min(0.14, 0.035 + kb / 11000));
    fx.shake(Math.min(0.7, kb / 2600));
    const op = proj(ox, oy, tgt.z + tgt.r);
    const cx = (tp.x + op.x) / 2, cy = (tp.y + op.y) / 2;
    fx.burst(cx, cy, big ? 26 : 14, { color: ['#fff', '#ffe066', tgt.color], speed: big ? 900 : 600, size: 7, gravity: 300 });
    fx.burst(cx, cy, big ? 6 : 3, { color: '#fff', speed: 500, size: 14, shape: 'star', gravity: 0, life: 0.4 });
    fx.ring(cx, cy, big ? 120 : 70, '#fff', 0.25, 8);
    fx.text(tp.x, tp.y - tgt.r - 20, '+' + add + '%', { size: big ? 46 : 34, color: dmgColor(tgt.dmg) });
    if (big) { fx.flash(0.18); fx.text(cx, cy - 60, ['SMASH!', 'BONK!', 'WHAM!', 'POW!'][(Math.random() * 4) | 0], { size: 60, color: '#ffd23f' }); }
    sfx.hit(big ? 1.4 : 1);
  }

  function dmgColor(d) { return d < 40 ? '#ffffff' : d < 80 ? '#ffe066' : d < 120 ? '#ff9a3c' : '#ff3b5c'; }
  G.dmgColor = dmgColor;

  function dust(b, n) {
    const p = proj(b.x, b.y, b.z);
    fx.burst(p.x, p.y, n, { color: '#e8dcc8', speed: 260, size: 9, gravity: -60, spread: Math.PI * 0.8, angle: -Math.PI / 2, life: 0.45, drag: 4 });
  }

  function shockwave(b) {
    const pw = b.powerSlam; b.powerSlam = false;
    const R = b.r * (pw ? 8 : 5.5), p = proj(b.x, b.y, b.z);
    if (pw) { fx.text(p.x, p.y - 80, 'POWER SLAM!', { size: 44, color: G.CHARGE_COLOR.slam, life: 0.9 }); fx.flash(0.15, G.CHARGE_COLOR.slam); }
    fx.ring(p.x, p.y, R * K * 1.4, '#fff', 0.35, 14, true);
    fx.ring(p.x, p.y, R * K * 0.9, b.color, 0.3, 10, true);
    dust(b, 26); fx.shake(b.giantT > 0 ? 0.6 : 0.35); sfx.slam();
    for (const o of G.blobs) {
      if (o === b || !o.alive || Math.abs(o.z - b.z) > 120) continue;
      const d = Math.hypot(o.x - b.x, o.y - b.y);
      if (d < R) hit(b, o, (1.25 * (1 - d / R) + 0.5) * (pw ? 1.35 : 1), b.x, b.y);
    }
    // giant slams crack the floor
    if (b.giantT > 0) breakTile(tileAt(b.x + rand(-T, T), b.y + rand(-T, T)), 1.2);
  }

  function ko(b) {
    if (!b.alive) return;
    b.alive = false; b.deathT = G.now;
    const p = sp(b);
    b.trail.length = 0;
    const ex = clamp(p.x, 30, W - 30), ey = clamp(p.y, 30, H - 30);
    fx.burst(ex, ey, 50, { color: [b.color, '#fff', '#ffd23f'], speed: 1300, size: 11, gravity: 200, life: 1 });
    fx.burst(ex, ey, 10, { color: '#fff', speed: 700, size: 22, shape: 'star', gravity: 0, life: 0.7 });
    fx.ring(ex, ey, 260, b.color, 0.5, 20);
    fx.shake(0.55); fx.flash(0.25, b.color); sfx.ko();

    if (G.state === 'countdown') { b.alive = true; spawnDrop(b); return; }
    if (G.state === 'lobby') { setTimeout(() => { if (G.state === 'lobby' && G.byUser.get(b.user) === b) { b.alive = true; spawnDrop(b); } }, 1200); return; }

    const killer = b.lastHitBy && G.now - b.lastHitT < 5 ? b.lastHitBy : null;
    // the crowd reacts: nearby blobs laugh or gasp
    for (const o of G.blobs) {
      if (!o.alive || o === killer || Math.hypot(o.x - b.x, o.y - b.y) > 380 || Math.random() > 0.45) continue;
      if (Math.random() < 0.6) { BB.face.react(o, 'laugh', 1.3); BB.face.say(o, 'laugh', 0.35); }
      else BB.face.react(o, 'shock', 0.7, { pop: true });
    }
    if (killer && killer !== b) {
      BB.face.react(killer, 'smug', 2.2); BB.face.say(killer, 'smug', 0.75, true);
      killer.kos++;
      if (!killer.isBot) stat(killer.user, killer.name).kos++;
      killer.koTimes = killer.koTimes.filter(t => G.now - t < 4); killer.koTimes.push(G.now);
      const c = killer.koTimes.length;
      if (!G.firstKO) { G.firstKO = true; fx.shout('FIRST BONK!', { color: '#ff3b6b', sub: killer.name }); }
      else if (c === 2) fx.shout('DOUBLE BONK!', { color: '#ffd23f', sub: killer.name });
      else if (c === 3) fx.shout('TRIPLE BONK!', { color: '#ff9a3c', sub: killer.name });
      else if (c >= 4) fx.shout('RAMPAGE!!', { color: '#ff3b5c', sub: killer.name });
    }
    BB.events.emit('g:out', { name: b.name, bot: b.isBot });
    G.killfeed.unshift({ killer: killer ? killer.name : null, kc: killer ? killer.color : '', victim: b.name, vc: b.color, t: G.now });
    G.killfeed.length = Math.min(G.killfeed.length, 7);

    if (!b.isBot) {
      setTimeout(() => {
        if (G.byUser.get(b.user) !== b || b.alive) return;
        // ghosts haunt the void ring around the arena, out of the fight's way
        const a = rand(0, Math.PI * 2), rr = SIZE * rand(0.78, 0.9);
        b.ghost = true; b.x = C + Math.cos(a) * rr; b.y = C + Math.sin(a) * rr; b.z = rand(40, 160); b.vx = b.vy = b.vz = 0;
      }, 600);
    }
    checkEnd(b);
  }

  function checkEnd(last) {
    if (G.state !== 'fight') return;
    const alive = G.blobs.filter(b => b.alive);
    if (alive.length === 2 && !G.showdown && G.startCount > 2) {
      G.showdown = true; fx.shout('FINAL SHOWDOWN', { color: '#ff3b6b', sub: alive[0].name + '  vs  ' + alive[1].name, dur: 1.8 });
      for (const a of alive) { BB.face.react(a, 'determined', 2); BB.face.say(a, 'showdown', 1, true); }
    }
    if (alive.length <= 1) {
      fx.slow(1.4, 0.2); fx.flash(0.5);
      G.state = 'ending'; G.timer = 1.6; G.winner = alive[0] || last;
    }
  }

  // ---------------- support (bits / tips / subs) ----------------
  G.support = function (info, dollars, src) {
    let b = G.byUser.get(info.user);
    const effects = [];
    if (!b && (G.state === 'lobby' || dollars >= cfg.tierRevive)) {
      b = addBlob(info.user, info.display, info.color, false, info.sub);
      if (b && G.state !== 'lobby') { spawnDrop(b, 700); b.shieldT = 4; effects.push('DROPS IN!'); }
      if (b) syncBots();
    }
    if (b) {
      b.crown = true;
      if (dollars >= cfg.tierRevive) {
        if (!b.alive && G.state !== 'lobby') {
          b.alive = true; b.ghost = false; spawnDrop(b, 700);
          b.shieldT = 4; effects.push('REVIVED!');
          fx.shout(b.name, { color: '#7dff8a', sub: 'IS BACK!', size: 110 });
          BB.face.react(b, 'love', 2.5); BB.face.say(b, 'revive', 1, true);
        } else if (b.alive) { b.shieldT = 12; b.dmg = 0; effects.push('SHIELD + HEAL'); sfx.shield(); BB.face.react(b, 'love', 2); }
      } else if (b.alive) { b.shieldT = Math.max(b.shieldT, 5); effects.push('SHIELD'); }
      if (dollars >= cfg.tierMeteor) {
        const n = clamp(3 + Math.floor(dollars - cfg.tierMeteor), 3, 12);
        meteorStrike(b, n); effects.push(n + ' METEORS');
      }
      if (dollars >= cfg.tierGiant && b.alive) { b.giantT = 12; effects.push('GIANT MODE'); BB.face.react(b, 'ecstatic', 2); BB.face.say(b, 'giant', 1, true); }
      // rivals panic when a donor powers up
      if (dollars >= cfg.tierMeteor) for (const o of G.blobs) if (o.alive && o !== b && Math.random() < 0.5) BB.face.react(o, 'scared', 1.5);
      if (dollars >= cfg.tierChaos) { armageddon(b); effects.push('ARMAGEDDON'); }
      const p = b.alive ? sp(b) : { x: W / 2, y: 300 };
      fx.confetti(p.x, p.y, 50 + dollars * 6);
    }
    addHype(Math.ceil(dollars * 8));
    BB.events.emit('g:support', { name: info.display, src, effects, dollars });
    G.banners.push({ name: info.display, color: b ? b.color : '#fff', src, effects, t: 0, dur: 4.5 + Math.min(3, dollars * 0.2), big: dollars >= cfg.tierGiant });
    dollars >= cfg.tierGiant ? sfx.bigCoin() : sfx.coin();
  };

  function meteorStrike(owner, n) {
    const rivals = G.blobs.filter(o => o.alive && o !== owner);
    for (let i = 0; i < n; i++) {
      const t = rivals.length ? rivals[(Math.random() * rivals.length) | 0] : null;
      const s = t ? { x: t.x + rand(-30, 30), y: t.y + rand(-30, 30) } : randomTileSpot();
      G.meteors.push({ x: s.x, y: s.y, z: 1500, vz: 0, warn: 0.9 + i * 0.35, owner, r: 30, trailT: 0 });
    }
  }
  function armageddon(owner) {
    fx.shout('ARMAGEDDON', { color: '#ff3b3b', sub: 'by ' + owner.name, dur: 2, now: true });
    fx.flash(0.8, '#ff3b3b'); fx.shake(1); sfx.boom();
    for (const o of G.blobs) if (o.alive && o !== owner && o.onGround) { o.vz = rand(700, 1100); o.vx = rand(-350, 350); o.vy = rand(-350, 350); o.onGround = false; o.dmg += 10; }
    for (const t of tiles) if (t.alive) t.wob = 1;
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
  function endHype() { G.hypeEvent = null; G.gravityScale = 1; G.kbScale = 1; G.windX = G.windY = 0; }

  // ---------------- round flow ----------------
  function toLobby() {
    G.state = 'lobby'; G.timer = cfg.lobby; G.winner = null; endHype(); G.meteors = [];
    restoreTiles();
    for (const b of [...G.blobs]) if (b.isBot) removeBlob(b);
    for (const b of G.blobs) { b.alive = true; b.ghost = false; b.kos = 0; b.giantT = 0; b.r = b.baseR; spawnDrop(b); }
    for (const u of G.queued) if (!G.byUser.has(u)) addBlob(u, u, '', false);
    G.queued.clear();
    syncBots();
  }
  G.toLobby = toLobby;

  function startCountdown() {
    if (humans().length < cfg.minPlayers) { G.timer = cfg.lobby; return; }
    syncBots();
    G.round++;
    G.state = 'countdown'; G.timer = 3.99;
    G.firstKO = false; G.showdown = false; G.suddenDeath = false; G.killfeed = []; G.nextRing = 0; G.meteors = [];
    endHype(); G.hype = Math.floor(G.hype / 2);
    restoreTiles();
    // spread everyone on a ring around the center
    const list = G.blobs, n = list.length;
    list.forEach((b, i) => {
      const a = (i / n) * Math.PI * 2, rr = n > 1 ? Math.min(SIZE * 0.36, 60 + n * 6) : 0;
      b.alive = true; b.ghost = false; b.dmg = 0; b.kos = 0; b.shieldT = 0; b.giantT = 0;
      // fresh round: humans start with one rescue jump so everyone sees what charges do
      b.charges = { dash: 0, jump: b.isBot ? 0 : 1, slam: 0 }; b.target = null; if (b.stance === 'target') b.stance = 'attack';
      b.x = C + Math.cos(a) * rr; b.y = C + Math.sin(a) * rr; b.z = rand(400, 800);
      b.vx = b.vy = b.vz = 0; b.spawned = false; b.slamming = false; b.onGround = false; b.trail.length = 0;
      if (!b.isBot) stat(b.user, b.name).games++;
    });
    G.startCount = n;
    sfx.beep(false);
  }

  function startFight() {
    G.state = 'fight'; G.timer = cfg.roundTime;
    fx.shout('BRAWL!', { color: '#ffd23f', size: 200, dur: 1, now: true });
    fx.shake(0.5); fx.flash(0.3); sfx.beep(true);
    const pool = [...G.blobs].sort(() => Math.random() - 0.5).slice(0, 3);
    for (const b of pool) BB.face.say(b, 'brawl', 1, true);
    BB.events.emit('g:fight', { round: G.round, count: G.blobs.length });
  }

  function finishRound() {
    const w = G.winner;
    G.state = 'victory'; G.timer = cfg.victoryTime;
    if (w) {
      w.alive = true; w.ghost = false; w.crown = true;
      if (!w.isBot) { const s = stat(w.user, w.name); s.wins++; s.streak = (s.streak || 0) + 1; }
      for (const b of G.blobs) if (b !== w && !b.isBot) stat(b.user, b.name).streak = 0;
      saveStats();
      fx.confetti(W * 0.25, H, 120); fx.confetti(W * 0.75, H, 120); fx.confetti(W / 2, H * 0.7, 80);
      sfx.fanfare();
      BB.face.say(w, 'win', 1, true);
    }
    const topKo = [...G.blobs].sort((a, b) => b.kos - a.kos)[0];
    BB.events.emit('g:win', { winner: w, round: G.round, stats: w && !w.isBot ? stats[w.user] : null, topKo });
  }

  // ---------------- simulation ----------------
  G.update = function (dt) {
    G.now += dt;

    if (G.hypeEvent) {
      G.hypeEvent.t -= dt;
      if (G.hypeEvent.id === 'wind') { const a = G.now * 0.6; G.windX = Math.cos(a) * 900; G.windY = Math.sin(a) * 900; }
      if (G.hypeEvent.t <= 0) endHype();
    }

    if (G.state === 'lobby') {
      // the lobby floor heals itself
      G.regenT -= dt;
      if (G.regenT <= 0) { G.regenT = 3; for (const t of tiles) if (!t.alive && t.gone) { t.alive = true; t.gone = false; t.fall = 0; t.wob = 0.5; } }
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
      // the arena crumbles from the outside in, one ring at a time (4 rings, center 4x4 survives)
      const ringAt = k => 12 + k * (cfg.roundTime - 12) / 4.5;
      if (G.nextRing < 4 && elapsed >= ringAt(G.nextRing)) {
        const k = G.nextRing++;
        for (const t of tiles) if (t.ring === k) breakTile(t, 2.2 + rand(0, 1.4));
        fx.shout('THE ARENA CRUMBLES', { color: '#ff9a3c', dur: 1.2, size: 90 });
        for (const b of G.blobs) if (b.alive && Math.random() < 0.5) { BB.face.react(b, 'scared', 1.2, { pop: true }); BB.face.say(b, 'crumble', 0.25); }
        fx.shake(0.3);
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

    // tiles: warning shake → fall
    for (const t of tiles) {
      t.wob = Math.max(0, t.wob - dt * 2);
      if (t.warnT > 0) { t.warnT -= dt; if (t.warnT <= 0) dropTile(t); }
      else if (!t.alive && !t.gone) { t.fallV += 1800 * dt; t.fall += t.fallV * dt; if (t.fall > 900) t.gone = true; }
    }

    // meteors
    for (const m of G.meteors) {
      if (m.warn > 0) { m.warn -= dt; if (m.warn <= 0) sfx.meteorFall(); continue; }
      m.vz -= 3200 * dt; m.z += m.vz * dt;
      m.trailT -= dt;
      const p = proj(m.x, m.y, m.z);
      if (m.trailT <= 0) { m.trailT = 0.016; fx.burst(p.x, p.y - 20, 2, { color: ['#ff9a3c', '#ffd23f', '#ff3b3b'], speed: 120, size: 14, gravity: -300, life: 0.4 }); }
      let boom = m.z <= 0 && m.z > -60 && tileAt(m.x, m.y);
      if (!boom) for (const o of G.blobs) if (o.alive && o !== m.owner && Math.hypot(o.x - m.x, o.y - m.y, o.z + o.r - m.z) < o.r + m.r) { boom = true; break; }
      if (boom || m.z < -600) {
        m.dead = true;
        if (!boom) continue;
        fx.burst(p.x, p.y, 40, { color: ['#ff9a3c', '#ffd23f', '#ff3b3b', '#fff'], speed: 1000, size: 12, life: 0.8 });
        fx.burst(p.x, p.y, 14, { color: '#5d4f6e', speed: 700, size: 12, shape: 'rect', gravity: 1500, life: 1.2 });
        fx.ring(p.x, p.y, 200, '#ffd23f', 0.4, 18, true); fx.shake(0.5); fx.flash(0.15, '#ff9a3c'); sfx.boom();
        // meteors punch holes in the arena
        if (m.z <= 10 && Math.random() < 0.7) breakTile(tileAt(m.x, m.y), 0);
        const src = { user: null, x: m.x, y: m.y, z: m.z };
        for (const o of G.blobs) {
          if (!o.alive || o === m.owner) continue;
          const d = Math.hypot(o.x - m.x, o.y - m.y);
          if (d < 160 && Math.abs(o.z - m.z) < 220) {
            const before = o.lastHitBy;
            hit(src, o, 1.5 * (1 - d / 160) + 0.6, m.x, m.y);
            o.lastHitBy = m.owner && m.owner.user ? m.owner : before;
          }
        }
      }
    }
    G.meteors = G.meteors.filter(m => !m.dead);

    // blobs
    const live = G.blobs;
    for (const b of live) {
      b.sx += (1 - b.sx) * Math.min(1, dt * 12); b.sy += (1 - b.sy) * Math.min(1, dt * 12);
      b.blinkT -= dt; if (b.blinkT < -0.12) b.blinkT = rand(2, 5);
      b.hurtT -= dt; b.shieldT -= dt; b.giantT -= dt; b.attackT -= dt; b.hitstunT -= dt;
      if (b.attackT <= 0) b.powerDash = false;
      const targetR = b.baseR * (b.giantT > 0 ? 2.1 : 1);
      b.r += (targetR - b.r) * Math.min(1, dt * 6);
      BB.face.update(b, dt);
      if (b.ghost && Math.random() < dt * 0.04) BB.face.say(b, 'ghost', 1);

      if (!b.alive) {
        if (b.ghost) { b.x += Math.sin(G.now * 0.7 + b.baseR * 7) * 30 * dt; b.y += Math.cos(G.now * 0.9 + b.x * 0.01) * 30 * dt; b.z += Math.sin(G.now * 2 + b.x) * 20 * dt; }
        continue;
      }
      if (G.state === 'victory' && b === G.winner) {
        b.x += (C - b.x) * Math.min(1, dt * 3); b.y += (C - b.y) * Math.min(1, dt * 3); b.z += (200 - b.z) * Math.min(1, dt * 3);
        b.vx = b.vy = b.vz = 0; b.r += (b.baseR * 2.6 - b.r) * Math.min(1, dt * 4);
        continue;
      }

      ai(b, dt);

      if (b.slamQueued && b.vz <= 0) startSlam(b);
      if (!b.slamming) b.vz -= GRAV * G.gravityScale * dt;
      const wk = b.onGround ? 0.4 : 1;
      b.vx += G.windX * dt * wk; b.vy += G.windY * dt * wk;
      const fr = Math.exp(-(b.onGround ? (b.hitstunT > 0 ? 1.5 : 6.5) : 0.6) * dt);
      b.vx *= fr; b.vy *= fr;
      const px = b.x, py = b.y;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;

      // trail
      const spd = Math.hypot(b.vx, b.vy, b.vz);
      if (spd > 800 || b.attackT > 0) { b.trail.push({ x: b.x, y: b.y, z: b.z, r: b.r }); if (b.trail.length > 8) b.trail.shift(); }
      else if (b.trail.length) b.trail.shift();
      if (b.hitstunT > 0 && spd > 1000 && Math.random() < 0.6) { const p = sp(b); fx.burst(p.x, p.y, 1, { color: '#ffffffcc', speed: 40, size: b.r * 0.5, gravity: 0, life: 0.3 }); }

      // below floor level, tiles are solid walls (no clipping back up through the side)
      if (b.z < -20 && tileAt(b.x, b.y)) { b.x = px; b.y = py; b.vx *= -0.3; b.vy *= -0.3; }

      const wasGround = b.onGround;
      b.onGround = false;
      if (b.vz <= 0 && b.z <= 0 && b.z > -30 && tileAt(b.x, b.y)) {
        b.z = 0;
        if (!wasGround) land(b);
        b.vz = 0; b.onGround = true; b.airJumps = 2; b.airDash = 1;
      }

      // blast zones: fell into the void, or launched off-screen
      if (b.z < -480 || b.z > 1700 || Math.hypot(b.x - C, b.y - C) > 1500) ko(b);
    }

    // blob vs blob
    for (let i = 0; i < live.length; i++) {
      const a = live[i]; if (!a.alive) continue;
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j]; if (!b.alive) continue;
        const rr = a.r + b.r, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
        if (dx > rr || dx < -rr || dy > rr || dy < -rr || dz > rr * 1.2 || dz < -rr * 1.2) continue;
        const d = Math.hypot(dx, dy) || 0.01;
        if (d >= rr) continue;
        const ov = rr - d, nx = dx / d, ny = dy / d;
        const ma = a.r * a.r, mb = b.r * b.r, mt = ma + mb;
        a.x -= nx * ov * (mb / mt); a.y -= ny * ov * (mb / mt);
        b.x += nx * ov * (ma / mt); b.y += ny * ov * (ma / mt);
        const aAtk = a.attackT > 0 && !a.hitList.has(b), bAtk = b.attackT > 0 && !b.hitList.has(a);
        if (aAtk) { a.hitList.add(b); hit(a, b, a.slamming ? 1.3 : 1); }
        if (bAtk) { b.hitList.add(a); hit(b, a, b.slamming ? 1.3 : 1); }
        if (!aAtk && !bAtk) {
          const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rel < 0) {
            const imp = -rel * 0.6;
            a.vx -= nx * imp * (mb / mt); a.vy -= ny * imp * (mb / mt);
            b.vx += nx * imp * (ma / mt); b.vy += ny * imp * (ma / mt);
          }
          a.sx = 1.12; b.sx = 1.12;
        }
      }
    }

    if (G.banners.length) { G.banners[0].t += dt; if (G.banners[0].t > G.banners[0].dur) G.banners.shift(); }
  };

  function land(b) {
    const impact = -b.vz;
    if (b.slamming) { b.slamming = false; b.attackT = 0; shockwave(b); b.sx = 1.7; b.sy = 0.45; return; }
    const k = clamp(impact / 1800, 0, 1);
    b.sx = 1 + k * 0.6; b.sy = 1 - k * 0.45;
    if (b.face) b.face.jelly = Math.max(b.face.jelly, k * 0.5);
    const p = proj(b.x, b.y, 0);
    if (!b.spawned) { b.spawned = true; dust(b, 14); sfx.pop(); fx.ring(p.x, p.y, 60, '#fff', 0.3, 5, true); }
    else if (impact > 600) { dust(b, 6); sfx.land(); }
    if (impact > 1300) { fx.shake(0.12); const t = tileAt(b.x, b.y); if (t) t.wob = Math.max(t.wob, 0.6); }
  }

  G.act = act; G.join = join; G.syncBots = syncBots; G.triggerHype = triggerHype; G.modCommand = modCommand;
  syncBots();
})();
