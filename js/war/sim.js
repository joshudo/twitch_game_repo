// VOIDFRONT simulation: factions, troopers with AI brains, capture points, HQs, chat orders and paid support.
// Chat never steers a trooper directly (stream delay makes that feel bad). Viewers pick a side and a class,
// vote on their faction's orders, and load abilities their trooper fires at the right moment.
(function () {
  const cfg = BB.cfg, A = BB.wart, W = BB.world, fx = BB.wfx, F = A.F, TAU = Math.PI * 2;
  const NF = cfg.factions, L = W.layout(NF);
  const sfx = new Proxy({}, { get: (_, k) => (...a) => BB.wsfx && BB.wsfx[k] && BB.wsfx[k](...a) });
  const now = () => performance.now() / 1000;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const R = (a, b) => a + Math.random() * (b - a);

  const CLS = {
    trooper: { hp: 100, speed: 74, range: 250, sight: 340, dmg: 9, burst: 3, gap: 0.09, cd: 0.8, acc: 0.72, r: 11 },
    heavy:   { hp: 190, speed: 52, range: 240, sight: 330, dmg: 34, splash: 62, cd: 1.6, acc: 0.8, r: 14, rocket: 1 },
    medic:   { hp: 90,  speed: 82, range: 190, sight: 300, dmg: 5, burst: 2, gap: 0.12, cd: 0.7, acc: 0.65, r: 11, heal: 24 },
    sniper:  { hp: 75,  speed: 64, range: 470, sight: 540, dmg: 78, cd: 2.8, acc: 0.88, r: 10, aim: 0.7 },
    walker:  { hp: 1500, speed: 40, range: 330, sight: 420, dmg: 46, splash: 78, cd: 1.15, acc: 0.85, r: 28, rocket: 1, mg: { dmg: 7, cd: 0.11, range: 260 } },
  };
  const CLASS_ALIAS = { trooper: 'trooper', rifle: 'trooper', rifleman: 'trooper', soldier: 'trooper', heavy: 'heavy', rocket: 'heavy', rockets: 'heavy', tank: 'heavy', medic: 'medic', heal: 'medic', healer: 'medic', doc: 'medic', sniper: 'sniper', snipe: 'sniper', marksman: 'sniper' };
  const ORDER_ALIAS = { push: 'push', attack: 'push', advance: 'push', charge: 'push', assault: 'push', hold: 'hold', defend: 'hold', def: 'hold', fortify: 'hold', dig: 'hold' };
  const ABIL_ALIAS = { grenade: 'grenade', nade: 'grenade', frag: 'grenade', g: 'grenade', stim: 'stim', adrenaline: 'stim', rage: 'stim', shield: 'shield', sh: 'shield', barrier: 'shield', bubble: 'shield' };
  const WEAPON_COL = ['#ffc46a', '#5fe8ff', '#ff7a5a'];
  const HQ_HP = 6000, HQ_R = 120, POINT_R = 115, CAP_RATE = 0.17, SCORE_TICK = 1.5, RESPAWN = 5, VOTE_WINDOW = 45;

  // ---------------- state ----------------
  const G = BB.war = {
    state: 'briefing', timer: cfg.briefing, warNo: 1, t: 0, nf: NF, layout: L, CLS, POINT_R, HQ_R,
    rocks: W.makeRocks(L.rocks, 11),
    units: [], pods: [], strikes: [], shells: [], barrages: [], queue: [],
    side: [], points: [], roster: new Map(), stats: loadStats(),
    feed: [], comms: [], callouts: [], banners: [], result: null, onReset: null,
  };
  for (let f = 0; f < NF; f++) G.side.push({ f, orderT: -99, score: 0, order: 'push', focus: -1, votes: new Map(), fvotes: new Map(), tally: { push: 0, hold: 0 }, ftally: [], kills: 0,
    hq: { f, x: L.hqs[f].x, y: L.hqs[f].y, hp: HQ_HP, max: HQ_HP, turret: [Math.PI, 0], tcd: [0, 0], tflash: [0, 0], flash: 0, threatT: 0, alarmT: -99, alive: true } });
  L.points.forEach((p, i) => G.points.push({ i, x: p.x, y: p.y, letter: W.LETTERS[i], owner: -1, capF: -1, prog: 0, contested: false, counts: [] }));

  // ---------------- stats (persist across streams) ----------------
  function loadStats() { try { return JSON.parse(localStorage.getItem('voidfront.stats.v1')) || {}; } catch (e) { return {}; } }
  function saveStats() { try { localStorage.setItem('voidfront.stats.v1', JSON.stringify(G.stats)); } catch (e) {} }
  function stat(r) { return G.stats[r.user] || (G.stats[r.user] = { name: r.name, wars: 0, wins: 0, kills: 0, deaths: 0, caps: 0, given: 0 }); }
  G.topStats = (key, n) => Object.values(G.stats).filter(s => s[key] > 0).sort((a, b) => b[key] - a[key] || b.kills - a.kills).slice(0, n);

  // ---------------- units ----------------
  let uid = 1, csn = 10;
  function makeUnit(f, cls, owner, kind = 'inf') {
    const c = CLS[cls];
    const u = { id: uid++, f, cls, kind, owner, name: owner ? owner.name : `${F[f].cs}-${(csn++ % 89) + 10}`,
      x: L.hqs[f].x, y: L.hqs[f].y, vx: 0, vy: 0, hp: c.hp, maxHp: c.hp, r: c.r, alive: false, inPod: false,
      respawnT: 0, deadT: 0, aim: L.hqs[f].x < 960 ? 0 : Math.PI, walk: Math.random() * 6, moving: false,
      cd: Math.random(), burst: 0, burstT: 0, mgcd: 0, gcd: 0, target: null, hqTarget: null, healTarget: null, goal: null,
      thinkT: Math.random() * 0.3, flash: 0, muzzle: 0, stimT: 0, shieldHp: 0, shieldT: 0, aimT: 0, life: 0,
      hash: Math.random(), side: Math.random() < 0.5 ? -1 : 1, streak: 0, radio: null, ack: null, stepT: 0 };
    if (owner && owner.vet) { u.maxHp = Math.round(u.maxHp * (1 + 0.1 * owner.vet)); u.hp = u.maxHp; }
    if (kind === 'escort') u.life = 150;
    if (kind === 'walker') u.life = 70;
    G.units.push(u);
    return u;
  }
  function setClass(u, cls) {
    const c = CLS[cls], ratio = u.hp / u.maxHp;
    u.cls = cls; u.r = c.r; u.maxHp = Math.round(c.hp * (u.owner && u.owner.vet ? 1 + 0.1 * u.owner.vet : 1)); u.hp = Math.max(1, u.maxHp * ratio);
  }
  // spawn ring in front of the HQ, facing the middle of the map
  function hqSpot(f, spread = 1) {
    const h = L.hqs[f], a0 = Math.atan2(820 - h.y, 960 - h.x), a = a0 + R(-1.1, 1.1) * spread, d = R(150, 230);
    return { x: clamp(h.x + Math.cos(a) * d, 30, W.WW - 30), y: clamp(h.y + Math.sin(a) * d, 30, W.WH - 30) };
  }
  function spawn(u, warp = true) {
    const p = hqSpot(u.f);
    u.x = p.x; u.y = p.y; u.vx = u.vy = 0; u.alive = true; u.hp = u.maxHp; u.deadT = 0; u.target = null; u.stimT = 0; u.shieldHp = 0; u.streak = 0;
    u.aim = Math.atan2((820 - u.y) * W.TILT, 960 - u.x);
    if (warp) { fx.warp(u.x, u.y, F[u.f].color); sfx.warp(); }
  }
  // briefing formation: neat rows in front of each HQ
  function formUp() {
    for (let f = 0; f < NF; f++) {
      const list = G.units.filter(u => u.f === f && u.kind === 'inf');
      const h = L.hqs[f], a0 = Math.atan2(820 - h.y, 960 - h.x), cos = Math.cos(a0), sin = Math.sin(a0);
      list.sort((a, b) => (b.owner ? 1 : 0) - (a.owner ? 1 : 0));
      list.forEach((u, i) => {
        const row = Math.floor(i / 8), col = i % 8 - 3.5, fwd = 170 + row * 34, side = col * 30;
        u.x = clamp(h.x + cos * fwd - sin * side, 30, W.WW - 30); u.y = clamp(h.y + sin * fwd + cos * side, 30, W.WH - 30);
        u.alive = true; u.hp = u.maxHp; u.vx = u.vy = 0; u.moving = false; u.aim = Math.atan2(sin * W.TILT, cos); u.target = null;
      });
    }
  }

  // ---------------- roster ----------------
  const humans = f => G.units.filter(u => u.owner && u.kind === 'inf' && u.f === f).length;
  function parseFaction(word) {
    if (!word) return -1;
    word = String(word).toLowerCase().replace(/[^a-z0-9]/g, '');
    for (let f = 0; f < NF; f++) if (F[f].aliases.includes(word)) return f;
    return -1;
  }
  function smallest() {
    let best = 0, bn = 1e9;
    for (let f = 0; f < NF; f++) { const n = humans(f) + G.side[f].score / 1000; if (n < bn || (n === bn && Math.random() < 0.5)) { bn = n; best = f; } }
    return best;
  }
  function rebalance() {
    let top = cfg.fillBots;
    for (let f = 0; f < NF; f++) top = Math.max(top, humans(f));
    top = Math.min(top, 60);
    for (let f = 0; f < NF; f++) {
      const bots = G.units.filter(u => u.f === f && !u.owner && u.kind === 'inf');
      let total = humans(f) + bots.length;
      while (total < top) {
        const u = makeUnit(f, ['trooper', 'trooper', 'trooper', 'heavy', 'medic', 'sniper'][(Math.random() * 6) | 0], null);
        if (G.state === 'war') spawn(u, true); else { const p = hqSpot(f); u.x = p.x; u.y = p.y; u.alive = true; }
        total++;
      }
      bots.sort((a, b) => (a.alive ? 1 : 0) - (b.alive ? 1 : 0));
      while (total > top && bots.length) { const b = bots.shift(); G.units.splice(G.units.indexOf(b), 1); total--; }
    }
  }
  function enlist(info, want = -1) {
    let r = G.roster.get(info.user);
    if (r) {
      r.lastSeen = now();
      if (want >= 0 && want !== r.f && G.state !== 'war') {
        r.f = want; if (r.unit) { r.unit.f = want; if (G.state === 'briefing') formUp(); }
        rebalance(); BB.events.emit('w:join', { name: r.name, f: want, switched: true });
        ack(r, 'join');
      }
      return r;
    }
    if (G.roster.size >= cfg.maxPlayers) return null;
    const f = want >= 0 ? want : smallest();
    r = { user: info.user, name: info.display || info.user, color: info.color, f, cls: 'trooper', nextCls: null, vet: info.sub ? 1 : 0,
      charges: { grenade: 1, stim: 0, shield: 0 }, cmdT: 0, lastSeen: now(), unit: null, war: { kills: 0, deaths: 0, caps: 0, given: 0 } };
    G.roster.set(info.user, r);
    const u = r.unit = makeUnit(f, 'trooper', r);
    if (G.state === 'war') spawn(u, true); else { u.alive = true; formUp(); }
    rebalance();
    if (G.state === 'briefing') formUp();
    sfx.enlist();
    BB.events.emit('w:join', { name: r.name, f, late: G.state === 'war' });
    return r;
  }
  G.enlist = enlist;
  function ack(r, icon) { if (r.unit) r.unit.ack = { icon, t: 1.8 }; }

  // ---------------- chat ----------------
  const radioClean = s => s.replace(/\s+/g, ' ').trim().slice(0, 44) + (s.length > 44 ? '…' : '');
  G.chat = function (m) {
    const text = (m.text || '').trim(); if (!text) return;
    let r = G.roster.get(m.user);
    if (r) r.lastSeen = now();
    const bang = text.search(/(^|\s)!/);
    if (bang < 0) {
      // plain chat becomes radio chatter over the viewer's trooper
      if (cfg.comms && r && r.unit && r.unit.alive && !/^https?:/i.test(text)) r.unit.radio = { text: radioClean(text), t: 4.5 };
      G.comms.push({ name: m.display, f: r ? r.f : -1, text: radioClean(text), t: G.t }); if (G.comms.length > 6) G.comms.shift();
      return;
    }
    const words = text.slice(text.indexOf('!', bang) + 1).trim().split(/\s+/);
    const cmd = (words[0] || '').toLowerCase(), arg = (words[1] || '').toLowerCase().replace(/^@/, '');
    if ((cmd === 'vf' || cmd === 'voidfront') && m.mod) return modCommand(arg);
    const isPoint = /^[a-d]$/.test(cmd) && W.LETTERS.indexOf(cmd.toUpperCase()) < G.points.length;
    const isClass = CLASS_ALIAS[cmd] || (cmd === 'class' && CLASS_ALIAS[arg]);
    const game = cmd === 'join' || cmd === 'enlist' || cmd === 'play' || ORDER_ALIAS[cmd] || ABIL_ALIAS[cmd] || isPoint || isClass || cmd === 'focus' || cmd === 'go';
    if (!game) return;
    if (!r) r = enlist(m, cmd === 'join' || cmd === 'enlist' || cmd === 'play' ? parseFaction(arg) : -1);
    else if (cmd === 'join' || cmd === 'enlist' || cmd === 'play') { enlist(m, parseFaction(arg)); return; }
    if (!r) return;
    const t = now();
    if (ORDER_ALIAS[cmd]) { G.side[r.f].votes.set(r.user, { o: ORDER_ALIAS[cmd], t }); ack(r, ORDER_ALIAS[cmd]); return; }
    if (isPoint || ((cmd === 'focus' || cmd === 'go') && /^[a-d]$/.test(arg))) {
      const pi = W.LETTERS.indexOf((isPoint ? cmd : arg).toUpperCase());
      if (pi >= 0 && pi < G.points.length) { G.side[r.f].fvotes.set(r.user, { p: pi, t }); ack(r, 'focus'); }
      return;
    }
    if (isClass) {
      const cls = CLASS_ALIAS[cmd] || CLASS_ALIAS[arg];
      r.cls = cls;
      const u = r.unit;
      if (u && (!u.alive || G.state !== 'war' || dist(u, L.hqs[u.f]) < 300)) setClass(u, cls), r.nextCls = null;
      else r.nextCls = cls;
      ack(r, cls); return;
    }
    if (ABIL_ALIAS[cmd]) {
      if (t - r.cmdT < cfg.cmdCooldown) return;
      r.cmdT = t;
      const k = ABIL_ALIAS[cmd];
      if (r.charges[k] < 3) { r.charges[k]++; ack(r, k); sfx.click(); }
    }
  };

  function modCommand(arg) {
    if (arg === 'start' && G.state === 'briefing') startWar();
    else if (arg === 'end' && G.state === 'war') endWar(leader(), 'ceasefire');
    else if (arg === 'reset') startBriefing();
  }
  G.modCommand = modCommand;

  // ---------------- announcements ----------------
  G.announce = function (text, sub, col, o = {}) {
    G.callouts.push({ text, sub: sub || '', col: col || '#e8f6ff', t: 0, dur: o.dur || 2.6, big: !!o.big });
    if (G.callouts.length > 2) G.callouts.shift();
    if (o.speak) sfx.say(o.speak === true ? text : o.speak);
  };

  // ---------------- combat ----------------
  function damage(t, amt, src, weapon) {
    if (!t.alive || t.inPod) return;
    if (t.shieldHp > 0) { const a = Math.min(t.shieldHp, amt); t.shieldHp -= a; amt -= a; if (t.shieldHp <= 0) fx.sparks(t.x, t.y, 16, 8, F[t.f].light, 160); }
    if (amt <= 0) return;
    t.hp -= amt; t.flash = 1;
    const r = t.owner;
    if (r && t.kind === 'inf' && r.charges.shield > 0 && t.hp > 0 && t.hp < t.maxHp * 0.45 && t.shieldT <= 0) {
      r.charges.shield--; t.shieldHp = 90; t.shieldT = 7; sfx.shield(); t.ack = { icon: 'shield', t: 1.2 };
    }
    if (t.hp <= 0) kill(t, src, weapon);
  }
  function kill(t, src, weapon) {
    t.alive = false; t.deadT = 0; t.hp = 0; t.stimT = 0; t.shieldHp = 0; t.radio = null;
    t.respawnT = t.owner ? (t.owner.vet ? RESPAWN - 1 : RESPAWN) : RESPAWN + 1.5;
    if (t.kind === 'walker') { fx.explode(t.x, t.y, 2.4, '#ff8a2a'); sfx.boom(2); G.announce('WALKER DESTROYED', t.name, F[t.f].color); }
    else { fx.sparks(t.x, t.y, 14, 6, '#ffd27a', 140); fx.smoke(t.x, t.y, 8, 2, 8, 0.4); if (fx.ground) W.scorch(fx.ground, t.x, t.y, 10, 0.35); }
    const sf = src ? src.f : -1;
    if (sf >= 0 && sf !== t.f && G.state === 'war') { G.side[sf].score += 1; G.side[sf].kills++; }
    const killer = src && (src.owner ? src.owner.name : src.name);
    if (src && src.owner) {
      src.owner.war.kills++; stat(src.owner).kills++;
      if (src.kind !== undefined) {
        src.streak = (src.streak || 0) + 1;
        if ([3, 5, 8, 12, 20].includes(src.streak)) G.announce(`${src.streak} KILL STREAK`, src.owner.name, F[src.f].color, { dur: 2 });
      }
    }
    if (t.owner) { t.owner.war.deaths++; stat(t.owner).deaths++; t.streak = 0; }
    if (t.owner || (src && src.owner) || t.kind !== 'inf') {
      G.feed.push({ k: killer || '???', kf: sf, v: t.owner ? t.owner.name : t.name, vf: t.f, w: weapon || 'trooper', t: G.t });
      if (G.feed.length > 7) G.feed.shift();
    }
    BB.events.emit('w:kill', { killer, kf: sf, victim: t.name, vf: t.f, human: !!t.owner });
  }
  function hurtHQ(h, amt, src) {
    if (!h.alive || G.state !== 'war') return;
    h.hp -= amt; h.flash = 1; h.threatT = 4;
    if (G.t - h.alarmT > 25 && h.hp < h.max * 0.97) {
      h.alarmT = G.t; G.announce(`${F[h.f].short} HQ UNDER ATTACK`, '', F[h.f].color, { speak: `${F[h.f].short} headquarters under attack` }); sfx.alarm();
      BB.events.emit('w:hq', { f: h.f, hp: h.hp / h.max });
    }
    if (h.hp <= 0) {
      h.hp = 0; h.alive = false;
      for (let i = 0; i < 9; i++) setTimeout(() => { fx.explode(h.x + R(-110, 110), h.y + R(-60, 60), R(1.2, 2.4), '#ff8a2a'); sfx.boom(2); }, i * 180);
      fx.flash(0.8, '#ffe0b0'); fx.shake(1);
      endWar(src ? src.f : leader(), 'hq', h.f);
    }
  }
  function splash(x, y, rad, dmg, src, weapon, hqMult = 1) {
    for (const o of G.units) {
      if (!o.alive || o.f === src.f) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < rad + o.r) damage(o, dmg * (1 - 0.6 * d / (rad + o.r)), src, weapon);
    }
    for (const s of G.side) if (s.f !== src.f && Math.hypot(s.hq.x - x, s.hq.y - y) < rad + HQ_R) hurtHQ(s.hq, dmg * hqMult, src);
  }
  function weaponFx(f, x, y, size) { if (F[f].key === 'cobalt') fx.zap(x, y, size, F[f].color); else fx.explode(x, y, size, f === 2 ? '#ff5a2a' : '#ff9a3a'); }

  // hitscan shot with a visible tracer
  function shoot(u, tx, ty, target, dmg, acc, weapon, w = 2) {
    const c = CLS[u.cls], d = Math.hypot(tx - u.x, ty - u.y);
    const p = acc * (1 - 0.35 * d / c.range) * (target && target.moving ? 0.88 : 1) * (target && target.kind === 'walker' ? 1.4 : 1);
    const hit = Math.random() < p;
    const ex = hit ? tx : tx + R(-26, 26), ey = hit ? ty : ty + R(-26, 26);
    const gunZ = u.kind === 'walker' ? 54 : 16 * (u.cls === 'heavy' ? 1.2 : 1);
    fx.tracer(u.x + Math.cos(u.waim || 0) * 14, u.y + Math.sin(u.waim || 0) * 14, gunZ, ex, ey, target && target.kind === 'walker' ? 40 : target ? 15 : 30, WEAPON_COL[u.f], w, weapon === 'sniper' ? 0.22 : 0.09);
    u.muzzle = 1;
    if (hit) {
      if (target) { damage(target, dmg * R(0.85, 1.15), u, weapon); fx.sparks(ex, ey, 14, 2, WEAPON_COL[u.f], 120); }
    } else if (Math.random() < 0.3) fx.part('smoke', ex, ey, 0, { vz: 20, life: 0.5, size: 4, col: 0.6 });
    return hit;
  }
  function launch(u, tx, ty, kind, dmg, rad) {
    const d = Math.hypot(tx - u.x, ty - u.y);
    const arc = kind === 'grenade';
    G.shells.push({ x: u.x, y: u.y, z: u.kind === 'walker' ? 54 : 18, sx: u.x, sy: u.y, tx: tx + R(-12, 12), ty: ty + R(-12, 12), t: 0, T: arc ? 0.85 : Math.max(0.15, d / (u.kind === 'walker' ? 700 : 520)), arc, kind, f: u.f, src: u, dmg, rad });
    u.muzzle = 1;
    kind === 'grenade' ? sfx.toss() : sfx.rocket();
  }

  // ---------------- AI ----------------
  function enemyHQs(f) { return G.side.filter(s => s.f !== f && s.hq.alive).map(s => s.hq); }
  function pickGoal(u) {
    const s = G.side[u.f], h = s.hq;
    if (h.threatT > 0 && (s.order === 'hold' || u.hash < 0.25)) return { x: h.x + Math.cos(u.hash * TAU) * 160, y: h.y + Math.sin(u.hash * TAU) * 120 };
    let pi = s.focus;
    if (pi < 0 && s.order === 'hold') {
      const owned = G.points.filter(p => p.owner === u.f);
      if (owned.length) {
        const hot = owned.filter(p => p.contested || (p.capF !== u.f && p.prog < 1));
        pi = (hot.length && u.hash < 0.7 ? hot[0] : owned[Math.floor(u.hash * owned.length)]).i;
      }
    }
    if (pi < 0) {
      const open = G.points.filter(p => p.owner !== u.f).sort((a, b) => dist(u, a) - dist(u, b));
      if (!open.length) {
        const hs = enemyHQs(u.f).sort((a, b) => dist(u, a) - dist(u, b));
        if (hs.length) { const t = hs[0], a = Math.atan2(u.y - t.y, u.x - t.x) + (u.hash - 0.5); return { x: t.x + Math.cos(a) * 200, y: t.y + Math.sin(a) * 170 }; }
        pi = G.points[Math.floor(u.hash * G.points.length)].i;
      } else pi = (open.length > 1 && u.hash > 0.62 ? open[1] : open[0]).i;
    }
    const p = G.points[pi], a = u.hash * TAU + G.t * 0.06, k = 0.25 + 0.4 * ((u.hash * 7) % 1);
    return { x: p.x + Math.cos(a) * POINT_R * k, y: p.y + Math.sin(a) * POINT_R * k, pi };
  }
  function think(u) {
    const c = CLS[u.cls];
    let best = null, bd = c.sight;
    for (const o of G.units) {
      if (!o.alive || o.f === u.f || o.inPod) continue;
      const d = dist(u, o) - o.r * 0.5 - (o.kind === 'walker' ? 40 : 0);
      if (d < bd) { bd = d; best = o; }
    }
    u.target = best;
    u.hqTarget = null;
    if (!best) for (const h of enemyHQs(u.f)) if (dist(u, h) < c.range + HQ_R) { u.hqTarget = h; break; }
    u.goal = pickGoal(u);
    if (c.heal) {
      let hb = null, hr = 0.92;
      for (const o of G.units) if (o.alive && o.f === u.f && o !== u && o.kind !== 'walker' && dist(u, o) < 300 && o.hp / o.maxHp < hr) { hr = o.hp / o.maxHp; hb = o; }
      u.healTarget = hb;
    }
    // abilities loaded by the viewer fire at good moments
    const r = u.owner;
    if (r && u.kind === 'inf') {
      if (r.charges.grenade > 0 && u.gcd <= 0) {
        for (const e of G.units) {
          if (!e.alive || e.f === u.f || dist(u, e) > 320) continue;
          let n = 0; for (const o of G.units) if (o.alive && o.f !== u.f && Math.hypot(o.x - e.x, o.y - e.y) < 80) n++;
          if (n >= 2 || e.kind === 'walker' || (u.hp < u.maxHp * 0.35 && n >= 1)) { r.charges.grenade--; u.gcd = 2.5; launch(u, e.x, e.y, 'grenade', 80, 90); u.ack = { icon: 'grenade', t: 1 }; break; }
        }
      }
      if (r.charges.stim > 0 && u.stimT <= 0 && u.target && dist(u, u.target) < c.range && u.hp > u.maxHp * 0.45) {
        r.charges.stim--; u.stimT = 6; u.hp -= 8; sfx.stim(); u.ack = { icon: 'stim', t: 1 };
      }
    }
  }

  function steer(u, dt) {
    const c = CLS[u.cls];
    let spd = c.speed * (u.stimT > 0 ? 1.4 : 1), dx = 0, dy = 0, move = true;
    const t = u.target && u.target.alive ? u.target : null;
    if (G.state !== 'war') move = false;
    else if (u.healTarget && u.healTarget.alive) {
      const d = dist(u, u.healTarget);
      if (d > 110) { dx = u.healTarget.x - u.x; dy = u.healTarget.y - u.y; } else move = false;
    } else if (t) {
      const d = dist(u, t);
      if (d <= c.range * 0.9) { // in range: hold ground and strafe a little
        dx = -(t.y - u.y) * u.side; dy = (t.x - u.x) * u.side; spd *= 0.22;
        if (Math.sin(G.t * 0.7 + u.hash * 9) > 0.6) u.side *= -1;
      } else { dx = t.x - u.x; dy = t.y - u.y; }
    } else if (u.hqTarget) {
      if (dist(u, u.hqTarget) > c.range + HQ_R * 0.5) { dx = u.hqTarget.x - u.x; dy = u.hqTarget.y - u.y; } else move = false;
    } else if (u.goal) {
      dx = u.goal.x - u.x; dy = u.goal.y - u.y;
      if (Math.hypot(dx, dy) < 14) move = false;
    } else move = false;
    let vx = 0, vy = 0;
    if (move) {
      const l = Math.hypot(dx, dy) || 1; vx = dx / l * spd; vy = dy / l * spd;
      // swing around rocks and HQs instead of walking into them
      const obs = G.rocks.concat(G.side.map(s => ({ x: s.hq.x, y: s.hq.y, r: HQ_R })));
      for (const o of obs) {
        const ox = o.x - u.x, oy = o.y - u.y, od = Math.hypot(ox, oy), clear = o.r + u.r + 46;
        if (od < clear && (ox * vx + oy * vy) > 0) {
          const k = (1 - od / clear) * 1.6, side = (ox * vy - oy * vx) > 0 ? 1 : -1;
          vx += -oy / od * side * spd * k; vy += ox / od * side * spd * k;
        }
      }
      const l2 = Math.hypot(vx, vy) || 1; vx = vx / l2 * spd; vy = vy / l2 * spd;
    }
    // personal space
    for (const o of G.units) {
      if (o === u || !o.alive || o.inPod) continue;
      const ox = u.x - o.x, oy = u.y - o.y, d = Math.hypot(ox, oy), min = u.r + o.r + 4;
      if (d < min && d > 0.01) { const push = (min - d) / min * 120 * (o.kind === 'walker' ? 2 : 1); vx += ox / d * push; vy += oy / d * push; }
    }
    const k = Math.min(1, dt * 7);
    u.vx += (vx - u.vx) * k; u.vy += (vy - u.vy) * k;
    u.x += u.vx * dt; u.y += u.vy * dt;
    // hard collisions
    for (const o of G.rocks) { const ox = u.x - o.x, oy = u.y - o.y, d = Math.hypot(ox, oy), min = o.r + u.r; if (d < min) { u.x = o.x + ox / d * min; u.y = o.y + oy / d * min; } }
    for (const s of G.side) { const h = s.hq, ox = u.x - h.x, oy = u.y - h.y, d = Math.hypot(ox, oy), min = HQ_R * 0.85 + u.r; if (d < min && d > 0) { u.x = h.x + ox / d * min; u.y = h.y + oy / d * min; } }
    u.x = clamp(u.x, 20, W.WW - 20); u.y = clamp(u.y, 24, W.WH - 20);
    const sp = Math.hypot(u.vx, u.vy);
    u.moving = sp > 10;
    u.walk += dt * sp * (u.kind === 'walker' ? 0.07 : 0.16);
    // aim: at the target, else where we're walking
    const ax = t ? t.x : u.hqTarget ? u.hqTarget.x : u.healTarget ? u.healTarget.x : u.x + u.vx;
    const ay = t ? t.y : u.hqTarget ? u.hqTarget.y : u.healTarget ? u.healTarget.y : u.y + u.vy;
    if (t || u.hqTarget || u.healTarget || sp > 10) { u.aim = Math.atan2((ay - u.y) * W.TILT, ax - u.x); u.waim = Math.atan2(ay - u.y, ax - u.x); }
    if (u.kind === 'walker' && u.moving) {
      const st = Math.floor(u.walk / Math.PI);
      if (st !== u.stepT) { u.stepT = st; fx.shake(0.06); sfx.stomp(); fx.smoke(u.x, u.y, 0, 1, 10, 0.5); }
    }
  }

  function fire(u, dt) {
    const c = CLS[u.cls];
    u.cd -= dt * (u.stimT > 0 ? 1.8 : 1);
    const t = u.target && u.target.alive ? u.target : null;
    const tx = t ? t.x : u.hqTarget ? u.hqTarget.x : 0, ty = t ? t.y : u.hqTarget ? u.hqTarget.y : 0;
    const inRange = (t && dist(u, t) <= c.range) || (u.hqTarget && dist(u, u.hqTarget) <= c.range + HQ_R * 0.7);
    const shotAt = () => { if (t) shoot(u, tx, ty, t, c.dmg, c.acc, u.cls, u.cls === 'sniper' ? 3.5 : 2); else { shoot(u, tx + R(-50, 50), ty + R(-30, 30), null, 0, 1, u.cls); hurtHQ(u.hqTarget, c.dmg * 0.8, u); } };
    // medic beam
    if (c.heal && u.healTarget && u.healTarget.alive && dist(u, u.healTarget) < 140) {
      u.healTarget.hp = Math.min(u.healTarget.maxHp, u.healTarget.hp + c.heal * dt); u.healing = true;
      if (!inRange) return;
    } else u.healing = false;
    if (!inRange || G.state !== 'war') { u.aimT = 0; u.burst = 0; return; }
    if (c.aim) { // sniper: visible laser, then the shot
      if (u.aimT > 0) { u.aimT -= dt; if (u.aimT <= 0) { shotAt(); sfx.sniper(); } }
      else if (u.cd <= 0) { u.aimT = c.aim; u.cd = c.cd; }
    } else if (c.rocket) {
      if (u.cd <= 0) { u.cd = c.cd; launch(u, tx, ty, 'rocket', c.dmg, c.splash); }
      if (c.mg && t && dist(u, t) < c.mg.range) { u.mgcd -= dt; if (u.mgcd <= 0) { u.mgcd = c.mg.cd; shoot(u, tx, ty, t, c.mg.dmg, 0.6, 'walker'); sfx.shot(u.f, 'mg'); } }
    } else {
      if (u.cd <= 0 && u.burst <= 0) { u.burst = c.burst; u.burstT = 0; u.cd = c.cd; }
      if (u.burst > 0) { u.burstT -= dt; if (u.burstT <= 0) { shotAt(); sfx.shot(u.f, u.cls); u.burst--; u.burstT = c.gap; } }
    }
  }

  function updateUnits(dt) {
    for (let i = G.units.length - 1; i >= 0; i--) {
      const u = G.units[i];
      u.flash = Math.max(0, u.flash - dt * 6); u.muzzle = Math.max(0, u.muzzle - dt * 10);
      if (u.ack) { u.ack.t -= dt; if (u.ack.t <= 0) u.ack = null; }
      if (u.radio) { u.radio.t -= dt; if (u.radio.t <= 0) u.radio = null; }
      if (u.inPod) continue;
      if (!u.alive) {
        u.deadT += dt;
        if (u.kind !== 'inf') { if (u.deadT > 2) G.units.splice(i, 1); continue; }
        if (G.state === 'war') {
          u.respawnT -= dt;
          if (u.respawnT <= 0) { if (u.owner && u.owner.nextCls) { setClass(u, u.owner.nextCls); u.owner.nextCls = null; } spawn(u, true); }
        }
        continue;
      }
      if (u.life > 0 && G.state === 'war') { u.life -= dt; if (u.life <= 0) { if (u.kind === 'walker') { fx.explode(u.x, u.y, 1.6); sfx.boom(1.5); } u.alive = false; u.deadT = 0; continue; } }
      u.stimT = Math.max(0, u.stimT - dt); u.gcd -= dt;
      if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shieldHp = 0; }
      if (G.state === 'war') {
        u.thinkT -= dt;
        if (u.thinkT <= 0) { u.thinkT = 0.22 + Math.random() * 0.1; think(u); }
        steer(u, dt); fire(u, dt);
      }
    }
  }

  // ---------------- shells, HQ turrets, capture, scoring ----------------
  function updateShells(dt) {
    for (let i = G.shells.length - 1; i >= 0; i--) {
      const s = G.shells[i]; s.t += dt;
      const k = Math.min(1, s.t / s.T);
      s.x = s.sx + (s.tx - s.sx) * k; s.y = s.sy + (s.ty - s.sy) * k;
      s.z = s.arc ? 18 + Math.sin(k * Math.PI) * 120 : 18 * (1 - k) + 8;
      if (Math.random() < 0.5) fx.part('smoke', s.x, s.y, s.z, { life: 0.5, size: s.arc ? 3 : 5, col: 0.7, vz: 5 });
      if (k >= 1) {
        G.shells.splice(i, 1);
        weaponFx(s.f, s.x, s.y, s.kind === 'grenade' ? 0.9 : s.src.kind === 'walker' ? 0.9 : 0.6);
        sfx.boom(s.kind === 'grenade' ? 0.9 : 0.6);
        splash(s.x, s.y, s.rad, s.dmg, s.src, s.kind === 'grenade' ? 'grenade' : s.src.cls, 0.6);
      }
    }
  }
  function updateHQs(dt) {
    for (const s of G.side) {
      const h = s.hq;
      h.flash = Math.max(0, h.flash - dt * 5); h.threatT = Math.max(0, h.threatT - dt);
      if (!h.alive || G.state !== 'war') continue;
      for (let i = 0; i < 2; i++) {
        h.tflash[i] = Math.max(0, h.tflash[i] - dt * 8); h.tcd[i] -= dt;
        const tx = h.x + A.hqTurrets[i].dx, ty = h.y;
        let best = null, bd = 330;
        for (const o of G.units) if (o.alive && o.f !== s.f && !o.inPod) { const d = Math.hypot(o.x - tx, o.y - ty); if (d < bd) { bd = d; best = o; } }
        if (!best) continue;
        h.threatT = 3;
        h.turret[i] = Math.atan2((best.y - ty) * W.TILT + 30, best.x - tx);
        if (h.tcd[i] <= 0) {
          h.tcd[i] = 0.28;
          const hit = Math.random() < 0.7;
          fx.tracer(tx + Math.cos(h.turret[i]) * 26, ty, 70, best.x + (hit ? 0 : R(-20, 20)), best.y + (hit ? 0 : R(-20, 20)), 15, WEAPON_COL[s.f], 2.5, 0.08);
          h.tflash[i] = 1; sfx.shot(s.f, 'turret');
          if (hit) damage(best, 12, { f: s.f, name: `${F[s.f].short} DEFENSES`, owner: null }, 'turret');
        }
      }
    }
  }
  function updatePoints(dt) {
    for (const p of G.points) {
      const counts = new Array(NF).fill(0);
      for (const u of G.units) if (u.alive && !u.inPod && Math.hypot(u.x - p.x, u.y - p.y) < POINT_R) counts[u.f] += u.kind === 'walker' ? 3 : 1;
      p.counts = counts;
      const present = counts.map((n, f) => n > 0 ? f : -1).filter(f => f >= 0);
      p.contested = present.length > 1;
      if (present.length !== 1 || G.state !== 'war') continue;
      const f = present[0], rate = CAP_RATE * (1 + Math.min(counts[f], 6) * 0.22) * dt;
      if (p.owner === f) { p.prog = Math.min(1, p.prog + rate); p.capF = f; continue; }
      if (p.capF === f || p.prog <= 0) {
        p.capF = f; p.prog += rate;
        if (p.prog >= 1) {
          p.prog = 1; const was = p.owner; p.owner = f;
          G.announce(`${W.NATO[p.letter]} SECURED`, F[f].name, F[f].color, { speak: `${F[f].short} has secured ${W.NATO[p.letter].toLowerCase()}` });
          sfx.capture();
          const names = [];
          for (const u of G.units) if (u.alive && u.owner && u.f === f && u.kind === 'inf' && Math.hypot(u.x - p.x, u.y - p.y) < POINT_R) { u.owner.war.caps++; stat(u.owner).caps++; names.push(u.owner.name); }
          BB.events.emit('w:capture', { point: p.letter, name: W.NATO[p.letter], f, from: was, names });
          fx.ring(p.x, p.y, 20, POINT_R * 1.4, 0.8, A.rgba(F[f].color, 1).replace(/[\d.]+\)$/, ''), 5);
        }
      } else {
        p.prog -= rate * 1.2;
        if (p.prog <= 0) {
          p.prog = 0;
          if (p.owner >= 0) { G.announce(`${W.NATO[p.letter]} LOST`, F[p.owner].name, '#ff6a6a'); sfx.lost(); }
          p.owner = -1; p.capF = f;
        }
      }
    }
  }
  let scoreT = 0, voteT = 0;
  function updateVotes() {
    const t = now();
    for (const s of G.side) {
      const tally = { push: 0, hold: 0 }, ft = new Array(G.points.length).fill(0);
      for (const [k, v] of s.votes) { if (t - v.t > VOTE_WINDOW) s.votes.delete(k); else tally[v.o]++; }
      for (const [k, v] of s.fvotes) { if (t - v.t > VOTE_WINDOW) s.fvotes.delete(k); else ft[v.p]++; }
      const order = tally.hold > tally.push ? 'hold' : 'push';
      let focus = -1, fb = 0; ft.forEach((n, i) => { if (n > fb) { fb = n; focus = i; } });
      // new orders flash in the faction panel (center-screen callouts are kept for big moments)
      if (G.state === 'war' && (order !== s.order || focus !== s.focus) && (tally.push + tally.hold + fb) > 0) { s.orderT = G.t; sfx.radio(); }
      s.order = order; s.focus = focus; s.tally = tally; s.ftally = ft;
    }
  }
  function leader() { let b = 0; for (const s of G.side) if (s.score > G.side[b].score) b = s.f; return b; }

  // ---------------- support: drop pods, orbital strikes, walkers, capital barrage ----------------
  function frontFor(f) {
    const s = G.side[f];
    const pi = s.focus >= 0 ? s.focus : (G.points.filter(p => p.owner !== f).sort((a, b) => dist(a, L.hqs[f]) - dist(b, L.hqs[f]))[0] || G.points[0]).i;
    const p = G.points[pi], h = L.hqs[f], a = Math.atan2(h.y - p.y, h.x - p.x);
    return { x: p.x + Math.cos(a) * 90 + R(-50, 50), y: p.y + Math.sin(a) * 90 + R(-40, 40) };
  }
  function dropPod(r, f, escorts, kind = 'pod') {
    const at = frontFor(f), cargo = [];
    if (kind === 'walker') {
      const w = makeUnit(f, 'walker', r, 'walker'); w.name = r ? r.name : 'WALKER'; w.inPod = true; cargo.push(w);
    } else {
      if (r && r.unit && !r.unit.alive && r.unit.kind === 'inf') { r.unit.inPod = true; r.unit.alive = false; cargo.push(r.unit); }
      else if (r && r.unit && r.unit.alive) { r.unit.shieldHp = 90; r.unit.shieldT = 8; r.unit.hp = r.unit.maxHp; }
      for (let i = 0; i < escorts; i++) { const e = makeUnit(f, i % 2 ? 'heavy' : 'trooper', null, 'escort'); e.name = (r ? r.name : F[f].short) + '·' + (i + 1); e.inPod = true; e.escortOf = r; cargo.push(e); }
    }
    G.pods.push({ x: at.x, y: at.y, z: kind === 'walker' ? 1300 : 1100, vz: kind === 'walker' ? -1300 : -1500, f, cargo, kind, t: 0, landed: false, open: 0, r });
    sfx.pod();
  }
  function updatePods(dt) {
    for (let i = G.pods.length - 1; i >= 0; i--) {
      const p = G.pods[i]; p.t += dt;
      if (!p.landed) {
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0; p.landed = true; p.t = 0;
          const big = p.kind === 'walker';
          fx.explode(p.x, p.y, big ? 1.8 : 1.1, '#ff9a3a'); sfx.boom(big ? 1.8 : 1.1); fx.shake(big ? 0.5 : 0.25);
          splash(p.x, p.y, big ? 120 : 90, big ? 120 : 60, { f: p.f, name: p.r ? p.r.name : 'DROP POD', owner: p.r || null }, 'pod', 0.3);
          p.cargo.forEach((u, k) => {
            const a = k / Math.max(1, p.cargo.length) * TAU;
            u.inPod = false; u.alive = true; u.deadT = 0; u.hp = u.maxHp; u.x = p.x + Math.cos(a) * (big ? 0 : 34); u.y = p.y + Math.sin(a) * (big ? 0 : 26);
            u.shieldHp = big ? 0 : 60; u.shieldT = 4; u.thinkT = 0;
          });
          if (big) G.announce('ASSAULT WALKER DEPLOYED', p.r ? `piloted by ${p.r.name}` : '', F[p.f].color, { speak: 'Assault walker deployed' });
        }
      } else {
        p.open = Math.min(1, p.t * 3);
        if (p.t > 7) G.pods.splice(i, 1);
      }
    }
  }
  function orbital(f, src, at, power = 1) {
    let best = null, bn = 0;
    if (!at) {
      for (const e of G.units) {
        if (!e.alive || e.f === f) continue;
        let n = 0; for (const o of G.units) if (o.alive && o.f !== f && Math.hypot(o.x - e.x, o.y - e.y) < 140) n += o.owner ? 1.2 : 1;
        if (n > bn) { bn = n; best = e; }
      }
      at = best ? { x: best.x, y: best.y } : (() => { const h = enemyHQs(f)[0] || G.points[0]; return { x: h.x, y: h.y }; })();
    }
    G.strikes.push({ x: at.x, y: at.y, t: 0, delay: power >= 1 ? 2.2 : 0.7, f, src, rad: 150 * Math.sqrt(power), dmg: 260 * power, big: power >= 1 });
    if (power >= 1) sfx.charge();
  }
  function updateStrikes(dt) {
    for (let i = G.strikes.length - 1; i >= 0; i--) {
      const s = G.strikes[i]; s.t += dt;
      if (s.t >= s.delay && !s.done) {
        s.done = true;
        fx.beam(s.x, s.y, s.big ? 70 : 34, s.big ? 0.9 : 0.4, F[s.f].light);
        for (let k = 0; k < (s.big ? 5 : 2); k++) fx.explode(s.x + R(-1, 1) * s.rad * 0.5, s.y + R(-1, 1) * s.rad * 0.4, s.big ? 1.6 : 0.9, F[s.f].key === 'cobalt' ? '#4ad8ff' : '#ff9a3a');
        fx.ring(s.x, s.y, 10, s.rad * 1.6, 0.7, 'rgba(255,240,210,', 6);
        if (fx.ground) W.scorch(fx.ground, s.x, s.y, s.rad * 0.9, 0.7);
        fx.flash(s.big ? 0.45 : 0.15, F[s.f].light); fx.shake(s.big ? 0.8 : 0.3);
        sfx.beam(s.big);
        splash(s.x, s.y, s.rad, s.dmg, s.src, 'orbital', 2.5);
      }
      if (s.t > s.delay + 1) G.strikes.splice(i, 1);
    }
  }
  function capital(f, src) {
    const targets = [];
    const enemies = G.units.filter(u => u.alive && u.f !== f);
    for (let k = 0; k < 16; k++) {
      const e = enemies[(Math.random() * enemies.length) | 0];
      const p = G.points.filter(q => q.owner >= 0 && q.owner !== f)[k % 3];
      targets.push(e && Math.random() < 0.7 ? { x: e.x, y: e.y } : p ? { x: p.x + R(-80, 80), y: p.y + R(-60, 60) } : { x: R(200, 1700), y: R(200, 1400) });
    }
    G.barrages.push({ f, src, t: 0, dur: 8, targets, fired: 0 });
    G.side[f].score += 15;
    G.announce('CAPITAL SHIP IN ORBIT', `barrage authorized by ${src.name}`, F[f].color, { big: true, dur: 3.5, speak: 'Capital ship in orbit. Barrage incoming.' });
    sfx.capital();
  }
  function updateBarrages(dt) {
    for (let i = G.barrages.length - 1; i >= 0; i--) {
      const b = G.barrages[i]; b.t += dt;
      while (b.fired < b.targets.length && b.t > 1.4 + b.fired * 0.32) { const t = b.targets[b.fired++]; orbital(b.f, b.src, t, 0.5); }
      if (b.t > b.dur) G.barrages.splice(i, 1);
    }
  }

  G.support = function (info, dollars, src) {
    let r = G.roster.get(info.user);
    if (!r) r = enlist(info, parseFaction(((info.text || '').match(/!join\s+(\w+)/i) || [])[1]));
    const f = r ? r.f : smallest();
    const who = { f, name: r ? r.name : info.display, owner: r || null };
    const effects = [];
    const go = fn => { if (G.state === 'war') fn(); else G.queue.push(fn); };
    if (info.sub && r) { r.vet = Math.min(3, Math.max(r.vet + 1, 1)); if (r.unit) setClass(r.unit, r.unit.cls); effects.push('VETERAN RANK'); }
    if (dollars < cfg.tierPod) { if (r) for (const k in r.charges) r.charges[k] = Math.min(3, r.charges[k] + 1); effects.push('SUPPLY DROP'); }
    if (dollars >= cfg.tierPod) { const n = dollars >= cfg.tierWalker ? 3 : 2; go(() => dropPod(r, f, n)); effects.push('DROP POD'); }
    if (dollars >= cfg.tierOrbital) { go(() => orbital(f, who)); effects.push('ORBITAL STRIKE'); }
    if (dollars >= cfg.tierWalker) { go(() => dropPod(r, f, 0, 'walker')); effects.push('ASSAULT WALKER'); }
    if (dollars >= cfg.tierCapital) { go(() => capital(f, who)); effects.push('CAPITAL BARRAGE'); }
    if (r) { r.war.given += dollars; stat(r).given += dollars; saveStats(); }
    G.banners.push({ name: info.display, f, src, effects, t: 0, dur: 5 + Math.min(3, dollars * 0.25), big: dollars >= cfg.tierWalker, queued: G.state !== 'war' });
    if (G.banners.length > 4) G.banners.shift();
    dollars >= cfg.tierWalker ? sfx.bigCoin() : sfx.coin();
    BB.events.emit('w:support', { name: info.display, f, src, effects, dollars, queued: G.state !== 'war' });
  };

  // ---------------- war flow ----------------
  function startBriefing() {
    G.state = 'briefing'; G.timer = cfg.briefing;
    G.pods = []; G.strikes = []; G.shells = []; G.barrages = []; G.feed = []; G.callouts = [];
    for (const s of G.side) { s.score = 0; s.kills = 0; s.votes.clear(); s.fvotes.clear(); s.order = 'push'; s.focus = -1; Object.assign(s.hq, { hp: HQ_HP, alive: true, threatT: 0, alarmT: -99 }); }
    for (const p of G.points) Object.assign(p, { owner: -1, capF: -1, prog: 0, contested: false });
    // keep viewers who were active recently; their trooper is waiting in formation
    G.units = [];
    const cutoff = now() - cfg.keepRoster * 60;
    for (const [k, r] of G.roster) {
      if (r.lastSeen < cutoff) { G.roster.delete(k); continue; }
      r.war = { kills: 0, deaths: 0, caps: 0, given: 0 }; r.nextCls = null;
      r.unit = makeUnit(r.f, r.cls, r);
    }
    rebalance(); formUp();
    if (G.onReset) G.onReset();
    BB.events.emit('w:briefing', { war: G.warNo });
  }
  function startWar() {
    G.state = 'war'; G.timer = cfg.warTime; G.t0 = G.t;
    for (const u of G.units) { u.alive = true; u.thinkT = Math.random() * 0.4; }
    G.announce('ENGAGE', `WAR #${G.warNo} HAS BEGUN`, '#e8f6ff', { big: true, dur: 3, speak: 'Engage!' });
    sfx.horn();
    const q = G.queue.splice(0); q.forEach((fn, i) => setTimeout(fn, 2500 + i * 900));
    const counts = G.side.map(s => humans(s.f));
    BB.events.emit('w:start', { war: G.warNo, counts, total: counts.reduce((a, b) => a + b, 0) });
  }
  function endWar(winner, reason, fallen) {
    if (G.state !== 'war') return;
    G.state = 'debrief'; G.timer = cfg.debrief;
    const rs = [...G.roster.values()].filter(r => r.unit);
    const best = key => rs.filter(r => r.war[key] > 0).sort((a, b) => b.war[key] - a.war[key])[0] || null;
    for (const r of rs) { const s = stat(r); s.name = r.name; s.wars++; if (r.f === winner) s.wins++; }
    saveStats();
    G.result = { war: G.warNo, winner, reason, fallen, scores: G.side.map(s => s.score), kills: G.side.map(s => s.kills),
      mvp: best('kills'), capper: best('caps'), backer: best('given'), players: rs.length };
    const w = F[winner];
    G.announce(`${w.short} VICTORIOUS`, reason === 'hq' ? `${F[fallen].short} HQ DESTROYED` : reason === 'score' ? 'SCORE LIMIT REACHED' : 'TIME EXPIRED', w.color, { big: true, dur: 4, speak: `${w.name.toLowerCase()} is victorious` });
    sfx.victory();
    BB.events.emit('w:end', G.result);
    G.warNo++;
  }
  G.startWar = startWar; G.startBriefing = startBriefing;
  G._test = { hurtHQ, orbital, dropPod, capital }; // used by the test harness only

  // ---------------- main update ----------------
  G.update = function (dt) {
    G.t += dt;
    for (const c of G.callouts) c.t += dt;
    G.callouts = G.callouts.filter(c => c.t < c.dur);
    for (const b of G.banners) b.t += dt;
    G.banners = G.banners.filter(b => b.t < b.dur);
    voteT -= dt; if (voteT <= 0) { voteT = 1; updateVotes(); }
    if (G.state === 'briefing') {
      const h = [...G.roster.values()].filter(r => r.unit).length;
      if (h >= cfg.minPlayers) { G.timer -= dt; if (G.timer <= 0) startWar(); }
      else G.timer = Math.max(G.timer, Math.min(cfg.briefing, 20));
      // idle troopers shuffle a little in formation
      for (const u of G.units) { u.walk += dt * 0.5; u.flash = Math.max(0, u.flash - dt * 6); if (u.ack) { u.ack.t -= dt; if (u.ack.t <= 0) u.ack = null; } if (u.radio) { u.radio.t -= dt; if (u.radio.t <= 0) u.radio = null; } }
    } else if (G.state === 'war') {
      G.timer -= dt;
      updateUnits(dt); updateShells(dt); updateHQs(dt); updatePoints(dt); updatePods(dt); updateStrikes(dt); updateBarrages(dt);
      scoreT -= dt;
      if (scoreT <= 0) { scoreT = SCORE_TICK; for (const p of G.points) if (p.owner >= 0) G.side[p.owner].score += 1; }
      if (G.state === 'war') {
        const top = G.side.slice().sort((a, b) => b.score - a.score);
        if (top[0].score >= cfg.scoreLimit) endWar(top[0].f, 'score');
        else if (G.timer <= 0) endWar(top[0].f, 'time');
        else if (G.timer < 30 && G.timer + dt >= 30) { G.announce('30 SECONDS REMAIN', '', '#ffd27a', { speak: 'Thirty seconds remain' }); sfx.alarm(); }
      }
    } else {
      G.timer -= dt;
      updateShells(dt); updatePods(dt); updateStrikes(dt);
      for (const u of G.units) { u.flash = Math.max(0, u.flash - dt * 6); u.muzzle = 0; if (!u.alive) u.deadT += dt; }
      if (G.timer <= 0) startBriefing();
    }
  };

  startBriefing();
})();
