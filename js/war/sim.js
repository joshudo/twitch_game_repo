// VOIDFRONT simulation: a continent of linked facilities, troopers and vehicles with AI brains, chat orders and paid support.
// Chat never steers a trooper directly (stream delay makes that feel bad). Viewers pick a side and a class,
// vote on their faction's orders, and load abilities their trooper fires at the right moment.
// Territory works like a lattice: a faction can only capture a facility linked to one it already holds.
(function () {
  const cfg = BB.cfg, A = BB.wart, W = BB.world, fx = BB.wfx, F = A.F, TAU = Math.PI * 2;
  const NF = cfg.factions;
  const sfx = new Proxy({}, { get: (_, k) => (...a) => BB.wsfx && BB.wsfx[k] && BB.wsfx[k](...a) });
  const now = () => performance.now() / 1000;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const R = (a, b) => a + Math.random() * (b - a);
  const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

  const CLS = {
    trooper: { hp: 100, speed: 78, range: 250, sight: 340, dmg: 9, burst: 3, gap: 0.09, cd: 0.8, acc: 0.72, r: 11 },
    heavy:   { hp: 190, speed: 56, range: 250, sight: 340, dmg: 34, splash: 62, cd: 1.6, acc: 0.8, r: 14, rocket: 1, antiVeh: 2 },
    medic:   { hp: 90,  speed: 86, range: 190, sight: 300, dmg: 5, burst: 2, gap: 0.12, cd: 0.7, acc: 0.65, r: 11, heal: 24 },
    sniper:  { hp: 75,  speed: 68, range: 470, sight: 540, dmg: 78, cd: 2.8, acc: 0.88, r: 10, aim: 0.7 },
    walker:  { hp: 1500, speed: 48, range: 420, sight: 520, dmg: 46, splash: 90, cd: 1.15, acc: 0.85, r: 62, rocket: 1, mg: { dmg: 7, cd: 0.11, range: 260 } },
    tank:    { hp: 900, speed: 95, range: 480, sight: 560, dmg: 62, splash: 80, cd: 2.2, acc: 0.85, r: 82, rocket: 1, mg: { dmg: 6, cd: 0.14, range: 240 } },
    air:     { hp: 650, speed: 220, range: 480, sight: 600, dmg: 36, splash: 70, cd: 1.3, acc: 0.85, r: 120, rocket: 1, mg: { dmg: 6, cd: 0.1, range: 300 } },
  };
  const VEH = { tank: 1, air: 1, walker: 1 };
  const CLASS_ALIAS = { trooper: 'trooper', rifle: 'trooper', rifleman: 'trooper', soldier: 'trooper', heavy: 'heavy', rocket: 'heavy', rockets: 'heavy', medic: 'medic', heal: 'medic', healer: 'medic', doc: 'medic', sniper: 'sniper', snipe: 'sniper', marksman: 'sniper',
    // Spanish
    soldado: 'trooper', fusilero: 'trooper', pesado: 'heavy', cohete: 'heavy', cohetes: 'heavy', artillero: 'heavy', medico: 'medic', curar: 'medic', sanitario: 'medic', enfermero: 'medic',
    francotirador: 'sniper', franco: 'sniper', tirador: 'sniper' };
  const ORDER_ALIAS = { push: 'push', attack: 'push', advance: 'push', charge: 'push', assault: 'push', hold: 'hold', defend: 'hold', def: 'hold', fortify: 'hold', dig: 'hold',
    atacar: 'push', ataque: 'push', avanzar: 'push', avance: 'push', cargar: 'push', asalto: 'push', defender: 'hold', defensa: 'hold', resistir: 'hold', aguantar: 'hold', fortificar: 'hold' };
  const ABIL_ALIAS = { grenade: 'grenade', nade: 'grenade', frag: 'grenade', g: 'grenade', stim: 'stim', adrenaline: 'stim', rage: 'stim', shield: 'shield', sh: 'shield', barrier: 'shield', bubble: 'shield',
    granada: 'grenade', adrenalina: 'stim', estimulante: 'stim', furia: 'stim', escudo: 'shield', barrera: 'shield' };
  const JOIN = new Set(['join', 'enlist', 'play', 'unirse', 'unir', 'unirme', 'entrar', 'jugar', 'alistarse', 'alistarme', 'alistar']);
  const FOCUS = new Set(['focus', 'go', 'ir', 'base', 'enfocar']);
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');   // médico → medico
  const WEAPON_COL = ['#ffc46a', '#5fe8ff', '#ff7a5a'];
  const HQ_HP = 12000, HQ_R = 180, POINT_R = 150, CAP_RATE = 0.12, SCORE_TICK = 4, RESPAWN = 6, VOTE_WINDOW = 45;
  const CELL = 300, HCOLS = Math.ceil(W.WW / CELL), HROWS = Math.ceil(W.WH / CELL);

  // ---------------- state ----------------
  const G = BB.war = {
    state: 'briefing', timer: cfg.briefing, warNo: 1, t: 0, nf: NF, CLS, POINT_R, HQ_R, CELL, HCOLS, HROWS,
    cont: null, nodes: [], points: [], rocks: [], obstacles: [],
    units: [], corpses: [], pods: [], strikes: [], shells: [], barrages: [], queue: [],
    side: [], roster: new Map(), stats: loadStats(), heat: new Float32Array(HCOLS * HROWS), focus: null,
    feed: [], comms: [], callouts: [], banners: [], result: null, onReset: null,
  };
  for (let f = 0; f < NF; f++) G.side.push({ f, orderT: -99, score: 0, order: 'push', focus: -1, votes: new Map(), fvotes: new Map(), tally: { push: 0, hold: 0 }, ftally: [], kills: 0, vehT: { tank: 5 + f, air: 20 + f * 3 },
    hq: { f, x: 0, y: 0, hp: HQ_HP, max: HQ_HP, turret: [Math.PI, 0], tcd: [0, 0], tflash: [0, 0], flash: 0, threatT: 0, alarmT: -99, alive: true } });

  // heat map of where the fighting is (drives the camera director)
  const hot = G.hot = (x, y, a) => {
    const c = clamp(Math.floor(x / CELL), 0, HCOLS - 1), r = clamp(Math.floor(y / CELL), 0, HROWS - 1);
    G.heat[r * HCOLS + c] += a;
  };
  G.focusOn = (x, y, prio, dur, label) => {
    if (!G.focus || G.focus.until < G.t || prio >= G.focus.prio) G.focus = { x, y, prio, until: G.t + dur, label: label || '' };
  };

  // ---------------- stats (persist across streams) ----------------
  function loadStats() { try { return JSON.parse(localStorage.getItem('voidfront.stats.v1')) || {}; } catch (e) { return {}; } }
  function saveStats() { try { localStorage.setItem('voidfront.stats.v1', JSON.stringify(G.stats)); } catch (e) {} }
  function stat(r) { return G.stats[r.user] || (G.stats[r.user] = { name: r.name, wars: 0, wins: 0, kills: 0, deaths: 0, caps: 0, given: 0 }); }
  G.topStats = (key, n) => Object.values(G.stats).filter(s => s[key] > 0).sort((a, b) => b[key] - a[key] || b.kills - a.kills).slice(0, n);

  // ---------------- continent ----------------
  function buildContinent(seed) {
    const C = G.cont = W.continent(NF, seed);
    G.nodes = C.nodes; G.points = C.facilities; G.rocks = C.rocks; G.cliff = C.cliff;
    G.points.forEach((p, i) => Object.assign(p, { i, owner: -1, capF: -1, prog: 0, contested: false, locked: false, counts: [] }));
    C.gates.forEach((gt, f) => { gt.owner = f; Object.assign(G.side[f].hq, { x: gt.x, y: gt.y }); });
    // starting territory: the facilities linked to each warpgate
    for (const p of G.points) {
      const gs = p.adj.filter(n => n.gate >= 0);
      if (gs.length === 1) { p.owner = p.capF = gs[0].gate; p.prog = 1; }
    }
    G.obstacles = G.rocks.map(r => ({ x: r.x, y: r.y, r: r.r }));
    for (const b of C.structures) G.obstacles.push({ x: b.x, y: b.y, r: b.r });
    for (const p of C.props) {
      // low cover: infantry steer around it but can climb over when blocked; vehicles cannot pass
      if (p.type === 'wall') for (const k of [-1, 1]) G.obstacles.push({ x: p.x + Math.cos(p.a) * 28 * k, y: p.y + Math.sin(p.a) * 28 * k, r: 28, low: true });
      else G.obstacles.push({ x: p.x, y: p.y, r: p.type === 'trap' ? 20 : 38, low: true });
    }
    for (const d of C.decor) if (d.block) G.obstacles.push({ x: d.x, y: d.y, r: d.block });
    for (const s of G.side) G.obstacles.push({ x: s.hq.x, y: s.hq.y, r: HQ_R });
    buildNav();
  }
  const pointName = p => p.name;
  const canCapture = (p, f) => p.adj.some(n => n.owner === f);
  // 0 when a faction holds its fair share of the continent, up to 1 when it is being crushed
  function underdog(f) {
    if (!G.points.length || G.state !== 'war') return 0;
    const own = G.points.filter(p => p.owner === f).length, fair = G.points.length / NF;
    return clamp((fair - own) / fair, 0, 1);
  }
  const fronts = f => G.points.filter(p => p.owner !== f && canCapture(p, f));

  // ---------------- units ----------------
  let uid = 1, csn = 10;
  function makeUnit(f, cls, owner, kind = 'inf') {
    const c = CLS[cls];
    const u = { id: uid++, f, cls, kind, owner, name: owner ? owner.name : `${F[f].cs}-${(csn++ % 89) + 10}`,
      x: G.side[f].hq.x, y: G.side[f].hq.y, z: kind === 'air' ? 330 : 0, vx: 0, vy: 0, hp: c.hp, maxHp: c.hp, r: c.r, alive: false, inPod: false,
      respawnT: 0, deadT: 0, aim: 0, waim: 0, heading: 0, walk: Math.random() * 6, moving: false, dist: 0,
      cd: Math.random(), burst: 0, burstT: 0, mgcd: 0, gcd: 0, target: null, hqTarget: null, healTarget: null, goal: null,
      thinkT: Math.random() * 0.3, flash: 0, muzzle: 0, stimT: 0, shieldHp: 0, shieldT: 0, aimT: 0, life: 0,
      hash: Math.random(), side: Math.random() < 0.5 ? -1 : 1, streak: 0, radio: null, ack: null, stepT: 0, stuckT: 0, lastD: 1e9, detourT: 0 };
    if (owner && owner.vet && kind === 'inf') { u.maxHp = Math.round(u.maxHp * (1 + 0.1 * owner.vet)); u.hp = u.maxHp; }
    if (kind === 'escort') u.life = 150;
    if (kind === 'walker') u.life = 70;
    G.units.push(u);
    return u;
  }
  function setClass(u, cls) {
    const c = CLS[cls], ratio = u.hp / u.maxHp;
    u.cls = cls; u.r = c.r; u.maxHp = Math.round(c.hp * (u.owner && u.owner.vet ? 1 + 0.1 * u.owner.vet : 1)); u.hp = Math.max(1, u.maxHp * ratio);
  }
  // the owned spawn point closest to where the unit wants to fight (never one with enemies inside)
  function spawnNode(u, goal) {
    let best = G.cont.gates[u.f], bd = goal ? dist(best, goal) : 0;
    if (goal && !VEH[u.kind]) for (const p of G.points) {
      if (p.owner !== u.f) continue;
      const enemies = p.counts.reduce((a, n, f) => a + (f !== u.f ? n : 0), 0);
      if (enemies > 0) continue;
      const d = dist(p, goal);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  function spawn(u, warp = true) {
    const goal = pickGoal(u);
    const n = spawnNode(u, goal);
    let x, y;
    if (n.gate >= 0) { const a = Math.atan2(G.cont.center.y - n.y, G.cont.center.x - n.x) + R(-1, 1), d = R(230, 300); x = n.x + Math.cos(a) * d; y = n.y + Math.sin(a) * d; }
    else { x = n.spawn.x + R(-30, 30); y = n.spawn.y + R(-24, 24); }
    u.x = clamp(x, 40, W.WW - 40); u.y = clamp(y, 40, W.WH - 40); u.vx = u.vy = 0; u.alive = true; u.hp = u.maxHp; u.deadT = 0;
    u.target = null; u.stimT = 0; u.shieldHp = 0; u.streak = 0; u.goal = goal; u.stuckT = 0; u.lastD = 1e9;
    u.heading = Math.atan2(goal.y - u.y, goal.x - u.x); u.aim = Math.atan2((goal.y - u.y) * W.TILT, goal.x - u.x);
    if (warp) { fx.warp(u.x, u.y, F[u.f].color); sfx.warp(u.x, u.y); }
  }
  // briefing formation: neat rows in front of each warpgate
  function formUp() {
    for (let f = 0; f < NF; f++) {
      const list = G.units.filter(u => u.f === f && u.kind === 'inf');
      const h = G.side[f].hq, a0 = Math.atan2(G.cont.center.y - h.y, G.cont.center.x - h.x), cos = Math.cos(a0), sin = Math.sin(a0);
      list.sort((a, b) => (b.owner ? 1 : 0) - (a.owner ? 1 : 0));
      list.forEach((u, i) => {
        const row = Math.floor(i / 10), col = i % 10 - 4.5, fwd = 220 + row * 36, side = col * 32;
        u.x = clamp(h.x + cos * fwd - sin * side, 30, W.WW - 30); u.y = clamp(h.y + sin * fwd + cos * side, 30, W.WH - 30);
        u.alive = true; u.hp = u.maxHp; u.vx = u.vy = 0; u.moving = false; u.aim = Math.atan2(sin * W.TILT, cos); u.target = null;
      });
    }
  }

  // ---------------- roster ----------------
  const humans = f => G.units.filter(u => u.owner && u.kind === 'inf' && u.f === f).length;
  function parseFaction(word) {
    if (!word) return -1;
    word = String(word).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
    for (let f = 0; f < NF; f++) if (F[f].aliases.includes(word)) return f;
    return -1;
  }
  function smallest() {
    let best = 0, bn = 1e9;
    for (let f = 0; f < NF; f++) { const n = humans(f) + G.side[f].score / 10000; if (n < bn || (n === bn && Math.random() < 0.5)) { bn = n; best = f; } }
    return best;
  }
  function rebalance() {
    let top = cfg.fillBots;
    for (let f = 0; f < NF; f++) top = Math.max(top, humans(f));
    top = Math.min(top, 60);
    for (let f = 0; f < NF; f++) {
      const bots = G.units.filter(u => u.f === f && !u.owner && u.kind === 'inf');
      let total = humans(f) + bots.length;
      const want = Math.round(top * (1 + underdog(f) * 0.6));
      while (total < want) {
        const u = makeUnit(f, ['trooper', 'trooper', 'trooper', 'heavy', 'medic', 'sniper', 'heavy'][(Math.random() * 7) | 0], null);
        if (G.state === 'war') spawn(u, true); else u.alive = true;
        total++;
      }
      bots.sort((a, b) => (a.alive ? 1 : 0) - (b.alive ? 1 : 0));
      while (total > want && bots.length) { const b = bots.shift(); G.units.splice(G.units.indexOf(b), 1); total--; }
    }
  }
  function enlist(info, want = -1) {
    let r = G.roster.get(info.user);
    if (r) {
      r.lastSeen = now();
      if (want >= 0 && want !== r.f && G.state !== 'war') {
        r.f = want; if (r.unit) { r.unit.f = want; if (G.state === 'briefing') formUp(); }
        rebalance(); if (G.state === 'briefing') formUp();
        BB.events.emit('w:join', { name: r.name, f: want, switched: true });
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
    if (G.state === 'war') spawn(u, true); else u.alive = true;
    rebalance();
    if (G.state === 'briefing') formUp();
    u.beaconAt = G.t; r.activeT = G.t;
    sfx.enlist();
    BB.events.emit('w:join', { name: r.name, f, late: G.state === 'war' });
    return r;
  }
  G.enlist = enlist;
  // every chat command lights a beacon over the player's own soldier so they can find it on stream
  function ack(r, icon) { if (r.unit) { r.unit.ack = { icon, t: 1.8 }; r.unit.beaconAt = G.t; } r.activeT = G.t; }

  // ---------------- chat ----------------
  const radioClean = s => s.replace(/\s+/g, ' ').trim().slice(0, 44) + (s.length > 44 ? '…' : '');
  G.chat = function (m) {
    const text = (m.text || '').trim(); if (!text) return;
    let r = G.roster.get(m.user);
    if (r) { r.lastSeen = now(); r.activeT = G.t; }
    const bang = text.search(/(^|\s)!/);
    if (bang < 0) {
      if (cfg.comms && r && r.unit && r.unit.alive && !/^https?:/i.test(text)) r.unit.radio = { text: radioClean(text), t: 4.5 };
      G.comms.push({ name: m.display, f: r ? r.f : -1, text: radioClean(text), t: G.t }); if (G.comms.length > 6) G.comms.shift();
      return;
    }
    const words = text.slice(text.indexOf('!', bang) + 1).trim().split(/\s+/);
    const cmd = plain((words[0] || '').toLowerCase()), arg = plain((words[1] || '').toLowerCase().replace(/^@/, ''));
    if ((cmd === 'vf' || cmd === 'voidfront') && m.mod) return modCommand(arg);
    const letterIdx = l => G.points.findIndex(p => p.letter === l.toUpperCase());
    const isPoint = /^[a-t]$/.test(cmd) && letterIdx(cmd) >= 0;
    const isClass = CLASS_ALIAS[cmd] || ((cmd === 'class' || cmd === 'clase') && CLASS_ALIAS[arg]);
    const game = JOIN.has(cmd) || ORDER_ALIAS[cmd] || ABIL_ALIAS[cmd] || isPoint || isClass || FOCUS.has(cmd);
    if (!game) return;
    if (!r) r = enlist(m, JOIN.has(cmd) ? parseFaction(arg) : -1);
    else if (JOIN.has(cmd)) { enlist(m, parseFaction(arg)); return; }
    if (!r) return;
    const t = now();
    if (ORDER_ALIAS[cmd]) { G.side[r.f].votes.set(r.user, { o: ORDER_ALIAS[cmd], t }); ack(r, ORDER_ALIAS[cmd]); return; }
    if (isPoint || (FOCUS.has(cmd) && /^[a-t]$/.test(arg))) {
      const pi = letterIdx(isPoint ? cmd : arg);
      if (pi >= 0) { G.side[r.f].fvotes.set(r.user, { p: pi, t }); ack(r, 'focus'); }
      return;
    }
    if (isClass) {
      const cls = CLASS_ALIAS[cmd] || CLASS_ALIAS[arg];
      r.cls = cls;
      const u = r.unit;
      if (u && (!u.alive || G.state !== 'war')) setClass(u, cls), r.nextCls = null;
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
  const baseVoice = p => 'base_' + p.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  G.announce = function (text, sub, col, o = {}) {
    G.callouts.push({ text, sub: sub || '', col: col || '#e8f6ff', t: 0, dur: o.dur || 2.6, big: !!o.big });
    if (G.callouts.length > 2) G.callouts.shift();
    // o.voice: recorded announcer clips to stitch; o.speak: text for the fallback text-to-speech voice
    if (o.speak || o.voice) sfx.say(o.speak === true ? text : o.speak || text.toLowerCase(), o.voice, o.big);
  };

  // ---------------- combat ----------------
  function damage(t, amt, src, weapon) {
    if (!t.alive || t.inPod) return;
    if (VEH[t.kind] && src && src.cls === 'heavy') amt *= CLS.heavy.antiVeh;
    if (t.shieldHp > 0) { const a = Math.min(t.shieldHp, amt); t.shieldHp -= a; amt -= a; if (t.shieldHp <= 0) fx.sparks(t.x, t.y, 16, 8, F[t.f].light, 160); }
    if (amt <= 0) return;
    t.hp -= amt; t.flash = 1;
    const r = t.owner;
    if (r && t.kind === 'inf' && r.charges.shield > 0 && t.hp > 0 && t.hp < t.maxHp * 0.45 && t.shieldT <= 0) {
      r.charges.shield--; t.shieldHp = 90; t.shieldT = 7; sfx.shield(t.x, t.y); t.ack = { icon: 'shield', t: 1.2 };
    }
    if (t.hp <= 0) kill(t, src, weapon);
  }
  function kill(t, src, weapon) {
    t.alive = false; t.deadT = 0; t.hp = 0; t.stimT = 0; t.shieldHp = 0; t.radio = null;
    t.respawnT = (t.owner ? (t.owner.vet ? RESPAWN - 1.5 : RESPAWN) : RESPAWN + 2) * (1 - underdog(t.f) * 0.5);
    hot(t.x, t.y, VEH[t.kind] ? 12 : 2);
    if (VEH[t.kind]) {
      const big = t.kind === 'walker' ? 2.4 : 2;
      fx.explode(t.x, t.y, big, '#ff8a2a'); if (t.kind === 'air') fx.explode(t.x, t.y, 1.2, '#ff8a2a');
      fx.groundFire(t.x, t.y, t.kind === 'walker' ? 55 : 45, 14);
      for (let k = 0; k < 4; k++) setTimeout(() => { fx.pop(t.x + R(-40, 40), t.y + R(-30, 30), 0.6); sfx.boom(0.4, t.x, t.y); }, 300 + k * 350 + Math.random() * 200); // ammo cooking off
      sfx.boom(2, t.x, t.y);
      if (t.kind === 'walker') G.announce(BB.t('c_walker_down'), t.name, F[t.f].color, { voice: ['walker_down'] });
      if (fx.ground) W.scorch(fx.ground, t.x, t.y, 60, 0.8);
      G.focusOn(t.x, t.y, 2, 3);
    } else {
      G.corpses.push({ x: t.x, y: t.y, f: t.f, cls: t.cls, aim: t.aim, t: G.t }); if (G.corpses.length > 160) G.corpses.shift();
      fx.sparks(t.x, t.y, 14, 6, '#ffd27a', 140); fx.smoke(t.x, t.y, 8, 2, 8, 0.6); fx.impact(t.x, t.y, 0, '#d8c8a0', false); if (fx.ground) W.scorch(fx.ground, t.x, t.y, 10, 0.35); }
    const sf = src ? src.f : -1;
    if (sf >= 0 && sf !== t.f && G.state === 'war') { G.side[sf].score += VEH[t.kind] ? 5 : 1; G.side[sf].kills++; }
    const killer = src && (src.owner ? src.owner.name : src.name);
    if (src && src.owner) {
      src.owner.war.kills++; stat(src.owner).kills++;
      if (src.kind !== undefined) {
        src.streak = (src.streak || 0) + 1;
        if ([3, 5, 8, 12, 20].includes(src.streak)) { G.announce(BB.t('c_streak', { n: src.streak }), src.owner.name, F[src.f].color, { dur: 2, voice: ['streak' + src.streak] }); G.focusOn(src.x, src.y, 1, 4); }
      }
    }
    if (t.owner) { t.owner.war.deaths++; stat(t.owner).deaths++; t.streak = 0; }
    if (t.owner || (src && src.owner) || t.kind !== 'inf') {
      G.feed.push({ k: killer || '???', kf: sf, v: t.owner && t.kind === 'inf' ? t.owner.name : t.name, vf: t.f, w: weapon || 'trooper', t: G.t });
      if (G.feed.length > 7) G.feed.shift();
    }
    BB.events.emit('w:kill', { killer, kf: sf, victim: t.name, vf: t.f, human: !!t.owner });
  }
  function hurtHQ(h, amt, src) {
    if (!h.alive || G.state !== 'war') return;
    h.hp -= amt; h.flash = 1; h.threatT = 4; hot(h.x, h.y, 1);
    if (G.t - h.alarmT > 25 && h.hp < h.max * 0.97) {
      h.alarmT = G.t; G.announce(BB.t('c_gate', { f: F[h.f].short }), '', F[h.f].color, { speak: `${F[h.f].short} warpgate under attack`, voice: ['f_' + F[h.f].key, 'gate_attack'] }); sfx.alarm();
      G.focusOn(h.x, h.y, 3, 6, `${F[h.f].short} WARPGATE`);
      BB.events.emit('w:hq', { f: h.f, hp: h.hp / h.max });
    }
    if (h.hp <= 0) {
      h.hp = 0; h.alive = false;
      for (let i = 0; i < 9; i++) setTimeout(() => { fx.explode(h.x + R(-120, 120), h.y + R(-70, 70), R(1.2, 2.4), '#ff8a2a'); sfx.boom(2, h.x, h.y); }, i * 180);
      fx.flash(0.8, '#ffe0b0'); fx.shake(1); G.focusOn(h.x, h.y, 9, 10);
      endWar(src ? src.f : leader(), 'hq', h.f);
    }
  }
  function splash(x, y, rad, dmg, src, weapon, hqMult = 1, air = false) {
    for (const o of G.units) {
      if (!o.alive || o.f === src.f || (o.kind === 'air') !== air) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < rad + o.r) damage(o, dmg * (1 - 0.6 * d / (rad + o.r)), src, weapon);
    }
    if (!air) for (const s of G.side) if (s.f !== src.f && Math.hypot(s.hq.x - x, s.hq.y - y) < rad + HQ_R) hurtHQ(s.hq, dmg * hqMult, src);
  }
  function weaponFx(f, x, y, size) { if (F[f].key === 'cobalt') fx.zap(x, y, size, F[f].color); else fx.explode(x, y, size, f === 2 ? '#ff5a2a' : '#ff9a3a'); }
  const gunZ = u => u.kind === 'air' ? u.z : u.kind === 'walker' ? 150 : u.kind === 'tank' ? 95 : 16 * (u.cls === 'heavy' ? 1.2 : 1);
  const bodyZ = u => u.kind === 'air' ? u.z : u.kind === 'walker' ? 110 : u.kind === 'tank' ? 60 : 15;

  function shoot(u, tx, ty, target, dmg, acc, weapon, w = 2) {
    const c = CLS[u.cls], d = Math.hypot(tx - u.x, ty - u.y);
    const p = acc * (1 - 0.35 * d / c.range) * (target && target.moving ? 0.88 : 1) * (target && VEH[target.kind] ? 1.4 : 1) * highEdge(u, target);
    const hit = Math.random() < p;
    const ex = hit ? tx : tx + R(-26, 26), ey = hit ? ty : ty + R(-26, 26), ez = target ? bodyZ(target) : 30;
    fx.tracer(u.x + Math.cos(u.waim || 0) * 14, u.y + Math.sin(u.waim || 0) * 14, gunZ(u), ex, ey, ez, WEAPON_COL[u.f], w, weapon === 'sniper' ? 0.22 : 0.09);
    u.muzzle = 1;
    hot(u.x, u.y, 0.15);
    if (hit) {
      if (target) { damage(target, dmg * R(0.85, 1.15), u, weapon); fx.impact(ex, ey, ez, VEH[target.kind] ? '#ffe0a0' : WEAPON_COL[u.f], true); if (Math.random() < 0.5) sfx.impact(ex, ey, VEH[target.kind] ? 'metal' : 'flesh'); if (u.f === 1 && Math.random() < 0.3) fx.arc(ex, ey, ez, 22, WEAPON_COL[1], 1, 0.12); }
    } else if (Math.random() < 0.55) { fx.impact(ex, ey, 0, WEAPON_COL[u.f], false); if (Math.random() < 0.4) sfx.impact(ex, ey, 'dirt'); }
    return hit;
  }
  function launch(u, tx, ty, kind, dmg, rad, air = false) {
    const d = Math.hypot(tx - u.x, ty - u.y), arc = kind === 'grenade';
    const speed = u.kind === 'tank' ? 900 : u.kind === 'walker' ? 700 : u.kind === 'air' ? 650 : 520;
    G.shells.push({ x: u.x, y: u.y, z: gunZ(u), z0: gunZ(u), z1: air ? 150 : 0, sx: u.x, sy: u.y, tx: tx + R(-12, 12), ty: ty + R(-12, 12), t: 0, T: arc ? 0.85 : Math.max(0.12, d / speed), arc, kind, f: u.f, src: u, dmg, rad, air });
    u.muzzle = 1;
    if (u.kind === 'tank') { sfx.cannon(u.x, u.y); fx.shake(0.04); } else if (u.kind === 'walker') { sfx.cannon(u.x, u.y); } else kind === 'grenade' ? sfx.toss(u.x, u.y) : sfx.rocket(u.x, u.y);
  }

  // ---------------- AI ----------------
  function enemyHQs(f) { return G.side.filter(s => s.f !== f && s.hq.alive).map(s => s.hq); }
  function pickGoal(u) {
    const s = G.side[u.f], h = s.hq, k = u.hash;
    if (h.threatT > 0 && (s.order === 'hold' || k < 0.25) && u.kind !== 'air') return { x: h.x + Math.cos(k * TAU) * 220, y: h.y + Math.sin(k * TAU) * 170 };
    const at = p => { const a = k * TAU + G.t * 0.05, kk = 0.2 + 0.45 * ((k * 7) % 1); return { x: p.x + Math.cos(a) * POINT_R * kk, y: p.y + Math.sin(a) * POINT_R * kk, p }; };
    if (s.focus >= 0 && (u.owner || k < 0.75)) return at(G.points[s.focus]);
    const threatened = G.points.filter(p => p.owner === u.f && (p.contested || (p.capF !== u.f && p.prog < 1) || p.counts.some((n, f) => f !== u.f && n > 0)));
    if (s.order === 'hold') {
      if (threatened.length) return at(threatened[Math.floor(k * threatened.length)]);
      const line = G.points.filter(p => p.owner === u.f && p.adj.some(n => n.owner !== u.f));
      if (line.length) return at(line[Math.floor(k * line.length)]);
    }
    if (threatened.length && k < 0.3) return at(threatened.sort((a, b) => dist(u, a) - dist(u, b))[0]);
    const open = fronts(u.f).sort((a, b) => dist(u, a) - dist(u, b));
    if (!open.length) {
      const hs = enemyHQs(u.f).sort((a, b) => dist(u, a) - dist(u, b));
      if (hs.length) { const t = hs[0], a = Math.atan2(u.y - t.y, u.x - t.x) + (k - 0.5); return { x: t.x + Math.cos(a) * 230, y: t.y + Math.sin(a) * 190 }; }
      return at(G.points[Math.floor(k * G.points.length)]);
    }
    const pick = open.length > 2 && k > 0.85 ? open[2] : open.length > 1 && k > 0.55 ? open[1] : open[0];
    return at(pick);
  }
  // ---------------- vehicle navigation: grid A* around buildings, rocks and gates ----------------
  // Armour can't squeeze past things like infantry can, so it plans a real route on a coarse grid
  // (obstacles inflated by half a hull) and drives it, cutting corners wherever the line is clear.
  const NAV = 40;
  let navW = 0, navH = 0, navBlock = null, navMain = null, infBlock = null, infMain = null;
  const cliffAt = (x, y) => W.cliffAt(G.cliff, x, y), highAt = (x, y) => W.highAt(G.cliff, x, y);
  // nearest point outside every cliff, on high ground or low ground as asked
  function freeSpot(x, y, high) {
    for (let d = 10; d <= 320; d += 10) for (let k = 0; k < 16; k++) {
      const a = k / 16 * TAU, qx = x + Math.cos(a) * d, qy = y + Math.sin(a) * d;
      if (!cliffAt(qx, qy) && !!highAt(qx, qy) === !!high) return { x: qx, y: qy };
    }
    return null;
  }
  // is the straight walk from a to b free of cliffs? (low ground ↔ high ground only through a ramp)
  function cliffLine(ax, ay, bx, by) {
    if (!G.cliff) return true;
    const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / 14);
    for (let k = 1; k <= n; k++) { const t = k / n; if (cliffAt(ax + (bx - ax) * t, ay + (by - ay) * t)) return false; }
    return true;
  }
  function mainOf(block) {
    const comp = new Int32Array(navW * navH).fill(-1); let best = -1, bestN = 0, id = 0;
    for (let i = 0; i < comp.length; i++) {
      if (block[i] || comp[i] >= 0) continue;
      let n = 0; const q = [i]; comp[i] = id;
      while (q.length) { const k = q.pop(); n++; const c = k % navW, r = (k / navW) | 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= navW || rr >= navH) continue; const m = rr * navW + cc; if (block[m] || comp[m] >= 0) continue; comp[m] = id; q.push(m); } }
      if (n > bestN) { bestN = n; best = id; } id++;
    }
    const out = new Uint8Array(navW * navH); for (let i = 0; i < comp.length; i++) out[i] = comp[i] === best ? 1 : 0;
    return out;
  }
  function buildNav() {
    navW = Math.ceil(W.WW / NAV); navH = Math.ceil(W.WH / NAV); navBlock = new Uint8Array(navW * navH); infBlock = new Uint8Array(navW * navH);
    const C = G.cliff;
    if (C) for (let r = 0; r < C.ch; r++) for (let c = 0; c < C.cw; c++) {
      if (!C.block[r * C.cw + c]) continue;
      const x = (c + 0.5) * C.CC, y = (r + 0.5) * C.CC;
      infBlock[Math.floor(y / NAV) * navW + Math.floor(x / NAV)] = 1;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        const nc = Math.floor(x / NAV) + dc, nr = Math.floor(y / NAV) + dr;
        if (nc < 0 || nr < 0 || nc >= navW || nr >= navH) continue;
        if (Math.hypot((nc + 0.5) * NAV - x, (nr + 0.5) * NAV - y) < 52) navBlock[nr * navW + nc] = 1;
      }
    }
    const pad = 46;
    for (const o of G.obstacles) {
      if (o.low) continue;
      const R = o.r * 0.9 + pad, c0 = Math.max(0, Math.floor((o.x - R) / NAV)), c1 = Math.min(navW - 1, Math.floor((o.x + R) / NAV));
      const r0 = Math.max(0, Math.floor((o.y - R) / NAV)), r1 = Math.min(navH - 1, Math.floor((o.y + R) / NAV));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (Math.hypot((c + 0.5) * NAV - o.x, (r + 0.5) * NAV - o.y) < R) navBlock[r * navW + c] = 1;
    }
    for (let c = 0; c < navW; c++) { navBlock[c] = 1; navBlock[(navH - 1) * navW + c] = 1; }
    for (let r = 0; r < navH; r++) { navBlock[r * navW] = 1; navBlock[r * navW + navW - 1] = 1; }
    // mark the largest connected open area: routes always start and end on it, so a tank wedged
    // into a small gap between buildings still gets a route out
    const comp = new Int32Array(navW * navH).fill(-1); let best = -1, bestN = 0, id = 0;
    for (let i = 0; i < comp.length; i++) {
      if (navBlock[i] || comp[i] >= 0) continue;
      let n = 0; const q = [i]; comp[i] = id;
      while (q.length) { const k = q.pop(); n++; const c = k % navW, r = (k / navW) | 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= navW || rr >= navH) continue; const m = rr * navW + cc; if (navBlock[m] || comp[m] >= 0) continue; comp[m] = id; q.push(m); } }
      if (n > bestN) { bestN = n; best = id; } id++;
    }
    navMain = new Uint8Array(navW * navH); for (let i = 0; i < comp.length; i++) navMain[i] = comp[i] === best ? 1 : 0;
    for (let c = 0; c < navW; c++) { infBlock[c] = 1; infBlock[(navH - 1) * navW + c] = 1; }
    for (let r = 0; r < navH; r++) { infBlock[r * navW] = 1; infBlock[r * navW + navW - 1] = 1; }
    infMain = mainOf(infBlock);
  }
  const cellOf = (x, y) => clamp(Math.floor(y / NAV), 0, navH - 1) * navW + clamp(Math.floor(x / NAV), 0, navW - 1);
  const cellPt = i => ({ x: (i % navW + 0.5) * NAV, y: (Math.floor(i / navW) + 0.5) * NAV });
  function nearestFree(i, main = navMain) {
    if (main[i]) return i;
    const seen = new Set([i]), q = [i];
    while (q.length) {
      const n = q.shift(), c = n % navW, r = (n / navW) | 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= navW || rr >= navH) continue;
        const m = rr * navW + cc; if (seen.has(m)) continue;
        if (main[m]) return m;
        seen.add(m); q.push(m);
      }
      if (seen.size > 3000) break;
    }
    return i;
  }
  // is a hull-wide corridor clear? (centre line plus both track edges, so smoothing never cuts a corner)
  function clearLine(ax, ay, bx, by) {
    const L = Math.hypot(bx - ax, by - ay), n = Math.ceil(L / (NAV * 0.4));
    if (L < 1) return true;
    const px = -(by - ay) / L * NAV * 0.75, py = (bx - ax) / L * NAV * 0.75;
    for (let k = 1; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      if (navBlock[cellOf(x, y)] || navBlock[cellOf(x + px, y + py)] || navBlock[cellOf(x - px, y - py)]) return false;
    }
    return true;
  }
  // binary-heap A* with 8 neighbours and no corner cutting
  const gScore = new Float32Array(1), came = new Int32Array(1);
  let gS = gScore, cm = came, stamp = new Uint32Array(1), curStamp = 0;
  function findPath(sx, sy, tx, ty, inf = false) {
    const block = inf ? infBlock : navBlock, main = inf ? infMain : navMain;
    const N = navW * navH;
    if (gS.length !== N) { gS = new Float32Array(N); cm = new Int32Array(N); stamp = new Uint32Array(N); }
    curStamp++;
    const start = nearestFree(cellOf(sx, sy), main), goal = nearestFree(cellOf(tx, ty), main);
    const gc = goal % navW, gr = (goal / navW) | 0;
    const h = i => { const dc = Math.abs(i % navW - gc), dr = Math.abs(((i / navW) | 0) - gr); return (Math.max(dc, dr) + 0.414 * Math.min(dc, dr)) * NAV; };
    const heap = [], push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p2 = (k - 1) >> 1; if (heap[p2][0] <= heap[k][0]) break; [heap[p2], heap[k]] = [heap[k], heap[p2]]; k = p2; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    stamp[start] = curStamp; gS[start] = 0; cm[start] = -1; push(h(start), start);
    let found = false, iter = 0;
    while (heap.length && iter++ < 12000) {
      const [f, i] = pop();
      if (i === goal) { found = true; break; }
      if (f - h(i) > gS[i] + 1e-3) continue;
      const c = i % navW, r = (i / navW) | 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= navW || rr >= navH) continue;
        const j = rr * navW + cc; if (block[j]) continue;
        if (dr && dc && (block[r * navW + cc] || block[rr * navW + c])) continue;
        const ng = gS[i] + (dr && dc ? 1.414 : 1) * NAV;
        if (stamp[j] === curStamp && ng >= gS[j]) continue;
        stamp[j] = curStamp; gS[j] = ng; cm[j] = i; push(ng + h(j), j);
      }
    }
    if (!found) return null;
    const out = []; for (let i = goal; i !== -1; i = cm[i]) out.push(cellPt(i));
    out.reverse(); out[out.length - 1] = { x: tx, y: ty };
    return out;
  }
  // re-plan when the goal moves far or every few seconds; steer at the furthest path point in clear view
  function vehicleTarget(u, goal) {
    const end = u.path && u.path[u.path.length - 1];
    if (!u.path || !end || Math.hypot(end.x - goal.x, end.y - goal.y) > 160 || G.t - u.pathT > 4) {
      if (!u.path && G.t - (u.pathFailT || -9) < 1) return goal;   // don't retry a failed search every frame
      u.path = findPath(u.x, u.y, goal.x, goal.y); u.pathT = G.t; u.pathI = 0;
      if (!u.path) { u.pathFailT = G.t; return goal; }
    }
    const P = u.path;
    while (u.pathI < P.length - 1 && Math.hypot(P[u.pathI].x - u.x, P[u.pathI].y - u.y) < NAV * 1.5) u.pathI++;
    // pinned against something: back up a little toward the previous route point, then carry on
    if (u.pinT > 0.8) { u.pinT = 0; u.reverseT = 0.9; u.path = findPath(u.x, u.y, goal.x, goal.y); u.pathT = G.t; u.pathI = 0; if (!u.path) return goal; }
    let k = u.pathI;
    for (let j = Math.min(P.length - 1, u.pathI + 6); j > u.pathI; j--) if (clearLine(u.x, u.y, P[j].x, P[j].y)) { k = j; break; }
    u.pathI = k;
    return u.path[Math.min(k, u.path.length - 1)];
  }
  function infTarget(u, goal) {
    if (cliffLine(u.x, u.y, goal.x, goal.y)) { u.ipath = null; return goal; }
    const end = u.ipath && u.ipath[u.ipath.length - 1];
    if (!u.ipath || !end || Math.hypot(end.x - goal.x, end.y - goal.y) > 140 || G.t - u.ipathT > 5) {
      if (!u.ipath && G.t - (u.ipathFailT || -9) < 1.5) return goal;
      u.ipath = findPath(u.x, u.y, goal.x, goal.y, true); u.ipathT = G.t; u.ipathI = 0;
      if (!u.ipath) { u.ipathFailT = G.t; return goal; }
    }
    const P = u.ipath;
    while (u.ipathI < P.length - 1 && Math.hypot(P[u.ipathI].x - u.x, P[u.ipathI].y - u.y) < NAV * 0.9) u.ipathI++;
    let k = u.ipathI;
    for (let j = Math.min(P.length - 1, u.ipathI + 8); j > u.ipathI; j--) if (cliffLine(u.x, u.y, P[j].x, P[j].y)) { k = j; break; }
    u.ipathI = k;
    return P[k];
  }
  // any ground unit heading somewhere: route around cliffs when the straight line would hit one
  const route = (u, x, y) => VEH[u.kind] ? (cliffLine(u.x, u.y, x, y) ? { x, y } : vehicleTarget(u, { x, y })) : infTarget(u, { x, y });
  // high ground: shooting down is easier and reaches further, shooting up is harder
  const highEdge = (u, t) => !t || u.kind === 'air' || t.kind === 'air' ? 1 : u.high && !t.high ? 1.18 : !u.high && t.high ? 0.72 : 1;
  const rangeOf = (u, t) => CLS[u.cls].range * (u.high && t && !t.high && t.kind !== 'air' ? 1.12 : 1);
  G._nav = () => ({ navW, navH, navBlock, infBlock, findPath, cliffLine });
  function think(u) {
    const c = CLS[u.cls];
    let best = null, bd = c.sight;
    for (const o of G.units) {
      if (!o.alive || o.f === u.f || o.inPod) continue;
      if (o.kind === 'air' && u.cls === 'sniper') continue;
      const d = dist(u, o) - o.r * 0.5 - (VEH[o.kind] ? 30 : 0);
      if (d < bd) { bd = d; best = o; }
    }
    u.target = best;
    u.hqTarget = null;
    if (!best && u.kind !== 'air') for (const h of enemyHQs(u.f)) if (dist(u, h) < c.range + HQ_R) { u.hqTarget = h; break; }
    u.goal = pickGoal(u);
    if (c.heal) {
      let hb = null, hr = 0.92;
      for (const o of G.units) if (o.alive && o.f === u.f && o !== u && o.kind === 'inf' && dist(u, o) < 300 && o.hp / o.maxHp < hr) { hr = o.hp / o.maxHp; hb = o; }
      u.healTarget = hb;
    }
    const r = u.owner;
    if (r && u.kind === 'inf') {
      if (r.charges.grenade > 0 && u.gcd <= 0) {
        for (const e of G.units) {
          if (!e.alive || e.f === u.f || e.kind === 'air' || dist(u, e) > 320) continue;
          let n = 0; for (const o of G.units) if (o.alive && o.f !== u.f && Math.hypot(o.x - e.x, o.y - e.y) < 80) n++;
          if (n >= 2 || VEH[e.kind] || (u.hp < u.maxHp * 0.35 && n >= 1)) { r.charges.grenade--; u.gcd = 2.5; launch(u, e.x, e.y, 'grenade', 80, 90); u.ack = { icon: 'grenade', t: 1 }; break; }
        }
      }
      if (r.charges.stim > 0 && u.stimT <= 0 && u.target && dist(u, u.target) < c.range && u.hp > u.maxHp * 0.45) {
        r.charges.stim--; u.stimT = 6; u.hp -= 8; sfx.stim(u.x, u.y); u.ack = { icon: 'stim', t: 1 };
      }
    }
  }

  // ---------------- flight: the gunship is a fixed-wing attack plane, so it flies like one ----------------
  // Always moving forward at speed, turning at a limited rate and banking into the turn. Against a target it lines up,
  // makes a rocket-and-gun pass straight over it, extends out past it, then comes round for the next run.
  // With nothing to hit it sweeps the objective on long patrol legs that cross over it.
  const FLY = { cruise: 240, attack: 310, turn: 0.95, extend: 560, z: 330, zRun: 245, edge: 260 };
  function fly(u, dt) {
    const t = u.target && u.target.alive ? u.target : null;
    // stay on one target for a whole run (pass, extend, turn) instead of switching every time a nearer one shows up
    if (u.lock && (!u.lock.alive || Math.hypot(u.lock.x - u.x, u.lock.y - u.y) > 1100)) u.lock = null;
    const foe = u.lock || t || u.hqTarget, obj = foe || u.goal;
    if (foe && !u.lock) u.lock = foe;
    if (u.spd == null) { u.spd = FLY.cruise; u.run = 'turn'; u.bank = 0; u.turnDir = 1; u.out = FLY.extend; }
    let wx = u.x + Math.cos(u.heading) * 300, wy = u.y + Math.sin(u.heading) * 300, speed = FLY.cruise;
    // the same pattern for attack runs and for patrol: pass straight over the point, fly out, turn back and pass again
    if (obj) {
      const d = Math.hypot(obj.x - u.x, obj.y - u.y), off = Math.abs(angDiff(u.heading, Math.atan2(obj.y - u.y, obj.x - u.x)));
      if (u.run === 'extend') {
        if (d > u.out) { u.run = 'turn'; u.turnDir = -u.turnDir; u.lock = null; }   // far enough out: come round (the other way from last time) and pick the next target
      } else if (u.run === 'attack' || u.run === 'pass') {
        wx = obj.x; wy = obj.y; speed = foe ? FLY.attack : FLY.cruise;
        if (off > Math.PI / 2 || d < 60) { u.run = 'extend'; u.out = foe ? FLY.extend : R(480, 760); }   // passed over it
      } else {
        wx = obj.x; wy = obj.y; speed = FLY.cruise * 0.92;   // turning in, a little slower
        if (off < 0.45) { u.run = d < 140 ? 'extend' : foe ? 'attack' : 'pass'; u.out = foe ? FLY.extend : R(480, 760); }
      }
      if (u.run === 'pass' && foe) u.run = 'attack';
      if (u.run === 'attack' && !foe) u.run = 'pass';
    }
    if (u.x < FLY.edge || u.x > W.WW - FLY.edge || u.y < FLY.edge || u.y > W.WH - FLY.edge) u.edgeT = 2.5;
    u.edgeT = (u.edgeT || 0) - dt;
    const nearEdge = u.edgeT > 0;   // keeps heading inland for a moment after leaving the edge, so it doesn't snake along it
    // never fly off the continent: near an edge, turn back toward the middle
    if (nearEdge) { wx = W.WW / 2; wy = W.WH / 2; if (u.run === 'extend') u.run = 'turn'; }
    let da = angDiff(u.heading, Math.atan2(wy - u.y, wx - u.x));
    // coming round with the point behind: turn hard in this turn's direction (alternating, so the passes cross like a bow-tie)
    if (u.run === 'turn' && Math.abs(da) > 2.0 && !nearEdge) da = u.turnDir * Math.PI;
    // the point is inside the turning circle and off to the side: it can't be reached by turning, so fly out straight and try again
    if (obj && u.run === 'turn' && !nearEdge && Math.abs(da) > 0.9 && Math.hypot(obj.x - u.x, obj.y - u.y) < 2.1 * u.spd / FLY.turn) { u.run = 'extend'; u.out = Math.hypot(obj.x - u.x, obj.y - u.y) + 320; da = 0; }
    u.heading += clamp(da, -FLY.turn * dt, FLY.turn * dt);
    u.bank += (clamp(da * 1.6, -0.75, 0.75) - u.bank) * Math.min(1, dt * 3);
    u.spd += clamp(speed - u.spd, -90 * dt, 90 * dt);
    u.vx = Math.cos(u.heading) * u.spd; u.vy = Math.sin(u.heading) * u.spd;
    u.x += u.vx * dt; u.y += u.vy * dt;
    u.x = clamp(u.x, 30, W.WW - 30); u.y = clamp(u.y, 30, W.WH - 30);
    u.z += ((u.run === 'attack' ? FLY.zRun : FLY.z) - u.z) * Math.min(1, dt * 0.9);   // dives into the run, climbs out after
    u.moving = true; u.dist += u.spd * dt;
    u.waim = u.heading; u.aim = Math.atan2(Math.sin(u.heading) * W.TILT, Math.cos(u.heading));
    // exhaust from the two wingtip engines
    if (Math.random() < 0.45) for (const s of [-1, 1]) {
      const px = -Math.sin(u.heading) * 200 * s, py = Math.cos(u.heading) * 200 * s;
      fx.part('puff', u.x + px - Math.cos(u.heading) * 70, u.y + py - Math.sin(u.heading) * 70, u.z, { vz: 4, life: 0.7, size: 7, shade: 0, grow: 2.2, alpha: u.run === 'attack' ? 0.3 : 0.18 });
    }
  }

  function steer(u, dt) {
    const c = CLS[u.cls], air = u.kind === 'air';
    if (air) { fly(u, dt); return; }
    let spd = c.speed * (u.stimT > 0 ? 1.4 : 1), dx = 0, dy = 0, move = true;
    const t = u.target && u.target.alive ? u.target : null;
    if (G.state !== 'war') move = false;
    else if (air) {
      // gunships circle their objective, sweeping over targets
      const g0 = t || u.goal || u;
      const a = G.t * 0.5 + u.hash * TAU, ox = g0.x + Math.cos(a) * 260, oy = g0.y + Math.sin(a) * 220;
      dx = ox - u.x; dy = oy - u.y;
    } else if (u.healTarget && u.healTarget.alive) {
      const d = dist(u, u.healTarget);
      if (d > 110) { const w = route(u, u.healTarget.x, u.healTarget.y); dx = w.x - u.x; dy = w.y - u.y; } else move = false;
    } else if (t) {
      const d = dist(u, t);
      if (d <= rangeOf(u, t) * 0.9) {
        dx = -(t.y - u.y) * u.side; dy = (t.x - u.x) * u.side; spd *= VEH[u.kind] ? 0.1 : 0.22;
        if (Math.sin(G.t * 0.7 + u.hash * 9) > 0.6) u.side *= -1;
      } else { const w = route(u, t.x, t.y); dx = w.x - u.x; dy = w.y - u.y; }
    } else if (u.hqTarget) {
      if (dist(u, u.hqTarget) > c.range + HQ_R * 0.5) { const w = route(u, u.hqTarget.x, u.hqTarget.y); dx = w.x - u.x; dy = w.y - u.y; } else move = false;
    } else if (u.goal) {
      const veh = VEH[u.kind];
      if (veh && Math.hypot(u.goal.x - u.x, u.goal.y - u.y) < 150) move = false;   // park near the goal instead of circling it
      else {
        const w = veh ? vehicleTarget(u, u.goal) : infTarget(u, u.goal);
        dx = w.x - u.x; dy = w.y - u.y;
        if (!veh && Math.hypot(dx, dy) < 16) move = false;
      }
    } else move = false;
    let vx = 0, vy = 0;
    if (move) {
      const l = Math.hypot(dx, dy) || 1; vx = dx / l * spd; vy = dy / l * spd;
      if (!air) {
        // go around rocks, buildings and gates instead of into them; a detour kicks in when stuck
        for (const o of G.obstacles) {
          const ox = o.x - u.x, oy = o.y - u.y;
          if (Math.abs(ox) > 260 || Math.abs(oy) > 260) continue;
          if (o.low && (VEH[u.kind] || u.detourT > 0)) continue; // armour rolls over low cover; blocked infantry climb it
          if (VEH[u.kind] && u.path && !t) continue;               // armour on a planned route already avoids it
          const od = Math.hypot(ox, oy), clear = o.r + (VEH[u.kind] ? u.r * 0.5 : u.r) + (o.low && !VEH[u.kind] ? 18 : 46);
          if (od < clear && (ox * vx + oy * vy) > 0) {
            const k = (1 - od / clear) * 1.7, side = (ox * vy - oy * vx) > 0 ? 1 : -1;
            vx += -oy / od * side * spd * k; vy += ox / od * side * spd * k;
          }
        }
        if (u.detourT > 0 && !VEH[u.kind]) { u.detourT -= dt; vx += -dy / l * spd * u.side * 1.2; vy += dx / l * spd * u.side * 1.2; }
        const l2 = Math.hypot(vx, vy) || 1; vx = vx / l2 * spd; vy = vy / l2 * spd;
      }
    }
    if (!air) for (const o of G.units) {
      if (o === u || !o.alive || o.inPod || o.kind === 'air') continue;
      const ox = u.x - o.x, oy = u.y - o.y;
      if (Math.abs(ox) > 70 || Math.abs(oy) > 70) continue;
      const d = Math.hypot(ox, oy), min = u.r + o.r + 4;
      if (d < min && d > 0.01) { const push = VEH[u.kind] && !VEH[o.kind] ? 0 : (min - d) / min * 120 * (VEH[o.kind] ? 2 : 1) / (VEH[u.kind] ? 3 : 1); vx += ox / d * push; vy += oy / d * push; }
    }
    if (u.reverseT > 0) { u.reverseT -= dt; vx = -Math.cos(u.heading) * spd * 0.5; vy = -Math.sin(u.heading) * spd * 0.5; }
    else if (VEH[u.kind] && u.kind !== 'walker') {
      // vehicles turn their hull toward where they want to go
      const sp = Math.hypot(vx, vy);
      if (sp > 5) {
        const want = Math.atan2(vy, vx), da = angDiff(u.heading, want);
        const turn = air ? 1.6 : Math.abs(da) > 1 ? 3.2 : 1.8;
        u.heading += clamp(da, -dt * turn, dt * turn);
        const fwd = Math.max(air ? 0.5 : 0, Math.cos(da)) * sp;
        vx = Math.cos(u.heading) * fwd; vy = Math.sin(u.heading) * fwd;
        u.bank = clamp(da, -0.6, 0.6);
      }
    }
    const k = Math.min(1, dt * (air ? 2 : 7));
    u.vx += (vx - u.vx) * k; u.vy += (vy - u.vy) * k;
    const px0 = u.x, py0 = u.y;
    u.x += u.vx * dt; u.y += u.vy * dt;
    if (!air) {
      for (const o of G.obstacles) {
        if (o.low) continue; // low cover never hard-blocks: infantry climb it, armour crushes it
        const ox = u.x - o.x, oy = u.y - o.y;
        if (Math.abs(ox) > 200 || Math.abs(oy) > 200) continue;
        const d = Math.hypot(ox, oy), min = o.r * 0.9 + (VEH[u.kind] ? u.r * 0.5 : u.r);
        if (d < min && d > 0) { u.x = o.x + ox / d * min; u.y = o.y + oy / d * min; if (VEH[u.kind]) u.touch = true; }
      }
      if (G.cliff && cliffAt(px0, py0)) {
        // put here by a spawn, pod or formation rather than walking in: step out to the side it belongs on, never through
        const s = freeSpot(u.x, u.y, u.high) || freeSpot(u.x, u.y, !u.high);
        if (s) { u.x = s.x; u.y = s.y; }
      } else if (G.cliff) {
        const fr = VEH[u.kind] ? u.r * 0.45 : 0, hx = Math.cos(u.heading || 0) * fr, hy = Math.sin(u.heading || 0) * fr;
        const bad = (x, y) => cliffAt(x, y) || (fr && cliffAt(x + hx, y + hy));
        if (bad(u.x, u.y)) {
          if (!bad(u.x, py0)) u.y = py0; else if (!bad(px0, u.y)) u.x = px0; else { u.x = px0; u.y = py0; }
          if (VEH[u.kind]) u.touch = true; else if (!(u.detourT > 0)) u.stuckT += dt * 2;
        }
      }
      u.high = highAt(u.x, u.y);
      if (VEH[u.kind]) { u.pinT = u.touch && move ? (u.pinT || 0) + dt : 0; u.touch = false; }
    }
    u.x = clamp(u.x, 30, W.WW - 30); u.y = clamp(u.y, 30, W.WH - 30);
    const sp = Math.hypot(u.vx, u.vy);
    u.moving = sp > 10; u.dist += sp * dt;
    u.walk += dt * sp * (u.kind === 'walker' ? 0.07 : 0.16);
    // stuck detection: no progress toward the goal for a while → walk sideways for a bit
    if (move && !t && u.goal && !air) {
      u.stuckT += dt;
      if (u.stuckT > 2.5) { const d = Math.hypot(u.goal.x - u.x, u.goal.y - u.y); if (d > u.lastD - 40) { u.detourT = 1.6; u.side *= -1; } u.lastD = d; u.stuckT = 0; }
    }
    const ax = t ? t.x : u.hqTarget ? u.hqTarget.x : u.healTarget ? u.healTarget.x : u.x + u.vx;
    const ay = t ? t.y : u.hqTarget ? u.hqTarget.y : u.healTarget ? u.healTarget.y : u.y + u.vy;
    if (t || u.hqTarget || u.healTarget || sp > 10) { u.aim = Math.atan2((ay - u.y) * W.TILT, ax - u.x); u.waim = Math.atan2(ay - u.y, ax - u.x); }
    if (u.kind === 'walker' && u.moving) {
      const st = Math.floor(u.walk / Math.PI);
      if (st !== u.stepT) { u.stepT = st; fx.shake(0.04); sfx.stomp(u.x, u.y); fx.smoke(u.x, u.y, 0, 1, 10, 0.5); }
    }
    if (u.kind === 'tank' && u.moving && Math.random() < 0.25) {
      fx.part('puff', u.x - Math.cos(u.heading) * 120, u.y - Math.sin(u.heading) * 120, 4, { vz: 10, vx: -Math.cos(u.heading) * 20, vy: -Math.sin(u.heading) * 20, life: 1.4, size: 16, shade: 3, grow: 1.8, alpha: 0.35, flat: true });
      if (Math.random() < 0.4) fx.part('puff', u.x - Math.cos(u.heading) * 100, u.y - Math.sin(u.heading) * 100, 60, { vz: 30, life: 1.2, size: 8, shade: 0, grow: 2, alpha: 0.5 });
    }
  }

  function fire(u, dt) {
    const c = CLS[u.cls];
    u.cd -= dt * (u.stimT > 0 ? 1.8 : 1);
    const t = u.target && u.target.alive ? u.target : null;
    const tx = t ? t.x : u.hqTarget ? u.hqTarget.x : 0, ty = t ? t.y : u.hqTarget ? u.hqTarget.y : 0;
    const inRange = (t && dist(u, t) <= rangeOf(u, t)) || (u.hqTarget && dist(u, u.hqTarget) <= c.range + HQ_R * 0.7);
    const shotAt = () => { if (t) shoot(u, tx, ty, t, c.dmg, c.acc, u.cls, u.cls === 'sniper' ? 3.5 : 2); else { shoot(u, tx + R(-50, 50), ty + R(-30, 30), null, 0, 1, u.cls); hurtHQ(u.hqTarget, c.dmg * 0.8, u); } };
    if (c.heal && u.healTarget && u.healTarget.alive && dist(u, u.healTarget) < 140) {
      u.healTarget.hp = Math.min(u.healTarget.maxHp, u.healTarget.hp + c.heal * dt); u.healing = true;
      if (!inRange) return;
    } else u.healing = false;
    if (!inRange || G.state !== 'war') { u.aimT = 0; u.burst = 0; return; }
    if (c.aim) {
      if (u.aimT > 0) { u.aimT -= dt; if (u.aimT <= 0) { shotAt(); sfx.sniper(u.x, u.y); } }
      else if (u.cd <= 0) { u.aimT = c.aim; u.cd = c.cd; }
    } else if (c.rocket) {
      const tAir = t && t.kind === 'air';
      // the gunship's rockets and chin gun point forward: it only fires on a run, ripple-firing rockets while lined up
      const off = u.kind === 'air' ? Math.abs(angDiff(u.heading, Math.atan2(ty - u.y, tx - u.x))) : 0;
      if (u.kind === 'air' && off > 1.1) return;
      if (u.cd <= 0 && (!tAir || u.kind !== 'tank') && off < 0.4) { u.cd = u.kind === 'air' ? 0.5 : c.cd; launch(u, tx, ty, 'rocket', c.dmg, c.splash, tAir); }
      if (c.mg && t && dist(u, t) < c.mg.range) { u.mgcd -= dt; if (u.mgcd <= 0) { u.mgcd = c.mg.cd; shoot(u, tx, ty, t, c.mg.dmg, 0.6, u.kind === 'tank' ? 'tank' : u.kind); sfx.shot(u.f, 'mg', u.x, u.y); } }
    } else {
      if (u.cd <= 0 && u.burst <= 0) { u.burst = c.burst; u.burstT = 0; u.cd = c.cd; }
      if (u.burst > 0) { u.burstT -= dt; if (u.burstT <= 0) { shotAt(); sfx.shot(u.f, u.cls, u.x, u.y); u.burst--; u.burstT = c.gap; } }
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
        if (u.kind !== 'inf') { if (u.deadT > (VEH[u.kind] ? 3 : 14)) G.units.splice(i, 1); continue; }
        if (G.state === 'war') {
          u.respawnT -= dt;
          if (u.respawnT <= 0) { if (u.owner && u.owner.nextCls) { setClass(u, u.owner.nextCls); u.owner.nextCls = null; } spawn(u, true); }
        }
        continue;
      }
      if (u.life > 0 && G.state === 'war') { u.life -= dt; if (u.life <= 0) { if (u.kind === 'walker') { fx.explode(u.x, u.y, 1.6); sfx.boom(1.5, u.x, u.y); } u.alive = false; u.deadT = 0; continue; } }
      u.stimT = Math.max(0, u.stimT - dt); u.gcd -= dt;
      if (u.shieldT > 0) { u.shieldT -= dt; if (u.shieldT <= 0) u.shieldHp = 0; }
      if (G.state === 'war') {
        u.thinkT -= dt;
        if (u.thinkT <= 0) { u.thinkT = 0.22 + Math.random() * 0.1; think(u); }
        steer(u, dt); fire(u, dt);
      }
    }
  }
  // AI armor and air: each faction keeps a few tanks and a gunship in the field
  function updateVehicles(dt) {
    for (const s of G.side) {
      for (const kind of ['tank', 'air']) {
        const want = kind === 'tank' ? cfg.tanks : cfg.air;
        const have = G.units.filter(u => u.f === s.f && u.kind === kind && u.alive).length;
        if (have >= want) continue;
        s.vehT[kind] -= dt;
        if (s.vehT[kind] > 0) continue;
        s.vehT[kind] = kind === 'tank' ? 30 : 45;
        const v = makeUnit(s.f, kind, null, kind);
        v.name = `${F[s.f].cs} ${kind === 'tank' ? 'ARMOR' : 'GUNSHIP'}-${(uid % 90) + 10}`;
        spawn(v, true);
      }
    }
  }

  // ---------------- shells, gate turrets, capture, scoring ----------------
  function updateShells(dt) {
    for (let i = G.shells.length - 1; i >= 0; i--) {
      const s = G.shells[i]; s.t += dt;
      const k = Math.min(1, s.t / s.T);
      s.x = s.sx + (s.tx - s.sx) * k; s.y = s.sy + (s.ty - s.sy) * k;
      s.z = s.arc ? 18 + Math.sin(k * Math.PI) * 120 : s.z0 + (s.z1 + 8 - s.z0) * k;
      if (s.arc) { if (Math.random() < 0.4) fx.part('puff', s.x, s.y, s.z, { life: 0.5, size: 3, shade: 3, grow: 1.5, alpha: 0.4 }); }
      else { fx.part('puff', s.x, s.y, s.z, { life: R(0.6, 1.1), size: s.src.kind === 'tank' ? 7 : 5, shade: 3, grow: 2.2, alpha: 0.55, vz: 6, vr: R(-1, 1) });
             if (Math.random() < 0.5) fx.part('flame', s.x, s.y, s.z, { life: 0.12, size: 9 }); }
      if (k >= 1) {
        G.shells.splice(i, 1);
        const big = s.kind === 'grenade' ? 0.9 : s.src.kind === 'tank' ? 1.1 : VEH[s.src.kind] ? 0.9 : 0.6;
        if (s.air) { fx.part('flash', s.x, s.y, s.z, { life: 0.2, size: 60, col: '#ffd27a' }); fx.sparks(s.x, s.y, s.z, 10, '#ffd27a', 200); }
        else weaponFx(s.f, s.x, s.y, big);
        if (s.f === 1 && !s.air) sfx.plasmaBlast(s.x, s.y); else sfx.boom(big, s.x, s.y);
        hot(s.x, s.y, 2.5 * big);
        splash(s.x, s.y, s.rad, s.dmg, s.src, s.kind === 'grenade' ? 'grenade' : s.src.kind === 'inf' || s.src.kind === 'escort' ? s.src.cls : s.src.kind, 0.6, s.air);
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
        let best = null, bd = 380;
        for (const o of G.units) if (o.alive && o.f !== s.f && !o.inPod) { const d = Math.hypot(o.x - tx, o.y - ty); if (d < bd) { bd = d; best = o; } }
        if (!best) continue;
        h.threatT = 3;
        h.turret[i] = Math.atan2((best.y - ty) * W.TILT + 30 - bodyZ(best), best.x - tx);
        if (h.tcd[i] <= 0) {
          h.tcd[i] = 0.25;
          const hit = Math.random() < 0.7;
          fx.tracer(tx + Math.cos(h.turret[i]) * 26, ty, 70, best.x + (hit ? 0 : R(-20, 20)), best.y + (hit ? 0 : R(-20, 20)), bodyZ(best), WEAPON_COL[s.f], 2.5, 0.08);
          h.tflash[i] = 1; sfx.shot(s.f, 'turret', tx, ty);
          if (hit) damage(best, VEH[best.kind] ? 30 : 14, { f: s.f, name: `${F[s.f].short} DEFENSES`, owner: null }, 'turret');
        }
      }
    }
  }
  function updatePoints(dt) {
    for (const p of G.points) {
      const counts = new Array(NF).fill(0);
      for (const u of G.units) if (u.alive && !u.inPod && u.kind !== 'air' && Math.abs(u.x - p.x) < POINT_R && Math.hypot(u.x - p.x, u.y - p.y) < POINT_R) counts[u.f] += VEH[u.kind] ? 2 : 1;
      p.counts = counts;
      const present = counts.map((n, f) => n > 0 ? f : -1).filter(f => f >= 0);
      p.contested = present.length > 1;
      if (p.contested) hot(p.x, p.y, dt * 1.5);
      p.locked = present.length === 1 && present[0] !== p.owner && !canCapture(p, present[0]);
      if (present.length !== 1 || G.state !== 'war' || p.locked) continue;
      const f = present[0], rate = CAP_RATE * (1 + Math.min(counts[f], 8) * 0.18) * dt;
      if (p.owner === f) { p.prog = Math.min(1, p.prog + rate); p.capF = f; continue; }
      hot(p.x, p.y, dt * 1.2);
      if (p.capF === f || p.prog <= 0) {
        p.capF = f; p.prog += rate;
        if (p.prog >= 1) {
          p.prog = 1; const was = p.owner; p.owner = f;
          G.announce(BB.t('c_secured', { p: p.name }), F[f].name, F[f].color, { speak: `${F[f].short} has secured ${p.name.toLowerCase()}`, voice: ['f_' + F[f].key, 'has_secured', baseVoice(p)] });
          sfx.capture();
          G.focusOn(p.x, p.y, 2, 4, p.name);
          const names = [];
          for (const u of G.units) if (u.alive && u.owner && u.f === f && u.kind === 'inf' && Math.hypot(u.x - p.x, u.y - p.y) < POINT_R) { u.owner.war.caps++; stat(u.owner).caps++; names.push(u.owner.name); }
          BB.events.emit('w:capture', { point: p.letter, name: p.name, f, from: was, names });
          fx.ring(p.x, p.y, 20, POINT_R * 1.4, 0.8, A.rgba(F[f].color, 1).replace(/[\d.]+\)$/, ''), 5);
        }
      } else {
        p.prog -= rate * 1.2;
        if (p.prog <= 0) {
          p.prog = 0;
          if (p.owner >= 0) { G.announce(BB.t('c_lost', { p: p.name }), F[p.owner].name, '#ff6a6a', { voice: [baseVoice(p), 'has_fallen'] }); sfx.lost(); }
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
      for (const [k, v] of s.fvotes) { if (t - v.t > VOTE_WINDOW || v.p >= ft.length) s.fvotes.delete(k); else ft[v.p]++; }
      const order = tally.hold > tally.push ? 'hold' : 'push';
      let focus = -1, fb = 0; ft.forEach((n, i) => { if (n > fb) { fb = n; focus = i; } });
      if (G.state === 'war' && (order !== s.order || focus !== s.focus) && (tally.push + tally.hold + fb) > 0) { s.orderT = G.t; sfx.radio(); }
      s.order = order; s.focus = focus; s.tally = tally; s.ftally = ft;
    }
  }
  function leader() { let b = 0; for (const s of G.side) if (s.score > G.side[b].score) b = s.f; return b; }

  // ---------------- support: drop pods, orbital strikes, walkers, capital barrage ----------------
  function frontFor(f) {
    const s = G.side[f], h = s.hq;
    let p = s.focus >= 0 ? G.points[s.focus] : null;
    if (!p) { const fr = fronts(f); p = fr.sort((a, b) => b.counts.reduce((x, y) => x + y, 0) - a.counts.reduce((x, y) => x + y, 0) || dist(a, h) - dist(b, h))[0] || G.points[0]; }
    const own = p.adj.filter(n => n.owner === f).sort((a, b) => dist(a, p) - dist(b, p))[0] || h;
    const a = Math.atan2(own.y - p.y, own.x - p.x);
    return { x: p.x + Math.cos(a) * 170 + R(-50, 50), y: p.y + Math.sin(a) * 170 + R(-40, 40), p };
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
    G.focusOn(at.x, at.y, kind === 'walker' ? 4 : 3, 4.5, at.p.name);
    sfx.pod(at.x, at.y);
  }
  function updatePods(dt) {
    for (let i = G.pods.length - 1; i >= 0; i--) {
      const p = G.pods[i]; p.t += dt;
      if (!p.landed) {
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0; p.landed = true; p.t = 0;
          const big = p.kind === 'walker';
          fx.explode(p.x, p.y, big ? 1.8 : 1.1, '#ff9a3a'); sfx.boom(big ? 1.8 : 1.1, p.x, p.y); fx.shake(big ? 0.5 : 0.25); hot(p.x, p.y, 10);
          splash(p.x, p.y, big ? 120 : 90, big ? 120 : 60, { f: p.f, name: p.r ? p.r.name : 'DROP POD', owner: p.r || null }, 'pod', 0.3);
          p.cargo.forEach((u, k) => {
            const a = k / Math.max(1, p.cargo.length) * TAU;
            u.inPod = false; u.alive = true; u.deadT = 0; u.hp = u.maxHp; u.x = p.x + Math.cos(a) * (big ? 0 : 34); u.y = p.y + Math.sin(a) * (big ? 0 : 26);
            u.shieldHp = big ? 0 : 60; u.shieldT = 4; u.thinkT = 0;
          });
          if (big) G.announce(BB.t('c_walker'), p.r ? BB.t('c_piloted', { n: p.r.name }) : '', F[p.f].color, { speak: 'Assault walker deployed', voice: ['walker_deployed'] });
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
        if (!e.alive || e.f === f || e.kind === 'air') continue;
        let n = 0; for (const o of G.units) if (o.alive && o.f !== f && o.kind !== 'air' && Math.hypot(o.x - e.x, o.y - e.y) < 140) n += o.owner ? 1.2 : VEH[o.kind] ? 3 : 1;
        if (n > bn) { bn = n; best = e; }
      }
      at = best ? { x: best.x, y: best.y } : (() => { const h = enemyHQs(f)[0] || G.points[0]; return { x: h.x, y: h.y }; })();
    }
    G.strikes.push({ x: at.x, y: at.y, t: 0, delay: power >= 1 ? 2.2 : 0.7, f, src, rad: 150 * Math.sqrt(power), dmg: 260 * power, big: power >= 1 });
    if (power >= 1) { sfx.charge(at.x, at.y); G.focusOn(at.x, at.y, 5, 4.5, BB.t('fx_orbital')); sfx.say('Orbital strike inbound', ['orbital']); }
  }
  function updateStrikes(dt) {
    for (let i = G.strikes.length - 1; i >= 0; i--) {
      const s = G.strikes[i]; s.t += dt;
      if (!s.done && s.big) { fx.charge(s.x, s.y, s.rad, s.t / s.delay, F[s.f].light); if (s.t / s.delay > 0.7 && Math.random() < 0.3) fx.arc(s.x, s.y, 4, s.rad * 0.6, F[s.f].light, 1, 0.15); }
      if (s.t >= s.delay && !s.done) {
        s.done = true;
        fx.beam(s.x, s.y, s.big ? 70 : 34, s.big ? 0.9 : 0.4, F[s.f].light);
        for (let k = 0; k < (s.big ? 5 : 2); k++) fx.explode(s.x + R(-1, 1) * s.rad * 0.5, s.y + R(-1, 1) * s.rad * 0.4, s.big ? 1.6 : 0.9, F[s.f].key === 'cobalt' ? '#4ad8ff' : '#ff9a3a');
        fx.ring(s.x, s.y, 10, s.rad * 1.6, 0.7, 'rgba(255,240,210,', 6);
        if (fx.ground) W.scorch(fx.ground, s.x, s.y, s.rad * 0.9, 0.7);
        if (s.big) { fx.light(s.x, s.y, s.rad * 2.2, '#ff7a1a', 4); fx.groundFire(s.x, s.y, s.rad * 0.45, 8); fx.arc(s.x, s.y, 6, s.rad, F[s.f].light, 8, 0.4); }
        fx.flash(s.big ? 0.45 : 0.15, F[s.f].light); fx.shake(s.big ? 0.8 : 0.3);
        sfx.beam(s.big, s.x, s.y); hot(s.x, s.y, s.big ? 25 : 6);
        splash(s.x, s.y, s.rad, s.dmg, s.src, 'orbital', 2.5);
      }
      if (s.t > s.delay + 1) G.strikes.splice(i, 1);
    }
  }
  function capital(f, src) {
    const targets = [];
    const enemies = G.units.filter(u => u.alive && u.f !== f && u.kind !== 'air');
    const owned = G.points.filter(q => q.owner >= 0 && q.owner !== f);
    // concentrate the barrage on the biggest enemy concentration
    const c = enemies.length ? enemies.reduce((b, e) => { const n = enemies.filter(o => dist(o, e) < 400).length; return n > b.n ? { n, e } : b; }, { n: 0, e: enemies[0] }).e : null;
    for (let k = 0; k < 16; k++) {
      const e = enemies.filter(o => c && dist(o, c) < 700)[k] || enemies[(Math.random() * enemies.length) | 0];
      const p = owned[k % Math.max(1, owned.length)];
      targets.push(e && Math.random() < 0.75 ? { x: e.x, y: e.y } : p ? { x: p.x + R(-100, 100), y: p.y + R(-80, 80) } : { x: R(400, W.WW - 400), y: R(300, W.WH - 300) });
    }
    G.barrages.push({ f, src, t: 0, dur: 8, targets, fired: 0 });
    G.side[f].score += 25;
    if (c) G.focusOn(c.x, c.y, 6, 7, BB.t('fx_capital'));
    G.announce(BB.t('c_capital'), BB.t('c_authorized', { n: src.name }), F[f].color, { big: true, dur: 3.5, speak: 'Capital ship in orbit. Barrage incoming.', voice: ['capital'] });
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
    if (!r) r = enlist(info, parseFaction(((info.text || '').match(/!(?:join|unirse|unir|unirme|alistarse)\s+(\w+)/i) || [])[1]));
    const f = r ? r.f : smallest();
    const who = { f, name: r ? r.name : info.display, owner: r || null };
    const effects = [];
    const go = fn => { if (G.state === 'war') fn(); else G.queue.push(fn); };
    if (info.sub && r) { r.vet = Math.min(3, Math.max(r.vet + 1, 1)); if (r.unit) setClass(r.unit, r.unit.cls); effects.push(BB.t('fx_veteran')); }
    if (dollars < cfg.tierPod) { if (r) for (const k in r.charges) r.charges[k] = Math.min(3, r.charges[k] + 1); effects.push(BB.t('fx_supply')); }
    if (dollars >= cfg.tierPod) { const n = dollars >= cfg.tierWalker ? 3 : 2; go(() => dropPod(r, f, n)); effects.push(BB.t('fx_pod')); }
    if (dollars >= cfg.tierOrbital) { go(() => orbital(f, who)); effects.push(BB.t('fx_orbital')); }
    if (dollars >= cfg.tierWalker) { go(() => dropPod(r, f, 0, 'walker')); effects.push(BB.t('fx_walker')); }
    if (dollars >= cfg.tierCapital) { go(() => capital(f, who)); effects.push(BB.t('fx_capital')); }
    if (r) { r.war.given += dollars; stat(r).given += dollars; saveStats(); }
    G.banners.push({ name: info.display, f, src, effects, t: 0, dur: 5 + Math.min(3, dollars * 0.25), big: dollars >= cfg.tierWalker, queued: G.state !== 'war' });
    if (G.banners.length > 4) G.banners.shift();
    dollars >= cfg.tierWalker ? sfx.bigCoin() : sfx.coin();
    BB.events.emit('w:support', { name: info.display, f, src, effects, dollars, queued: G.state !== 'war' });
  };

  // ---------------- war flow ----------------
  function startBriefing() {
    G.state = 'briefing'; G.timer = cfg.briefing;
    G.pods = []; G.strikes = []; G.shells = []; G.barrages = []; G.corpses = []; G.feed = []; G.callouts = []; G.focus = null; G.heat.fill(0);
    for (const s of G.side) { s.score = 0; s.kills = 0; s.votes.clear(); s.fvotes.clear(); s.order = 'push'; s.focus = -1; s.vehT = { tank: 4 + s.f, air: 18 + s.f * 3 }; Object.assign(s.hq, { hp: HQ_HP, alive: true, threatT: 0, alarmT: -99 }); }
    buildContinent(cfg.seed || (G.warNo * 101 + 7));
    G.units = [];
    const cutoff = now() - cfg.keepRoster * 60;
    for (const [k, r] of G.roster) {
      if (r.lastSeen < cutoff) { G.roster.delete(k); continue; }
      r.war = { kills: 0, deaths: 0, caps: 0, given: 0 }; r.nextCls = null;
      r.unit = makeUnit(r.f, r.cls, r);
    }
    rebalance(); formUp();
    sfx.say('Recruits. Report for deployment.', ['briefing']);
    if (G.onReset) G.onReset();
    BB.events.emit('w:briefing', { war: G.warNo });
  }
  function startWar() {
    G.state = 'war'; G.timer = cfg.warTime; G.t0 = G.t;
    for (const u of G.units) { u.alive = true; u.thinkT = Math.random() * 0.4; u.goal = pickGoal(u); }
    G.announce(BB.t('c_engage'), BB.t('c_begun', { n: G.warNo }), '#e8f6ff', { big: true, dur: 3, speak: 'Engage!', voice: ['engage'] });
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
      territory: G.side.map(s => G.points.filter(p => p.owner === s.f).length), facilities: G.points.length,
      mvp: best('kills'), capper: best('caps'), backer: best('given'), players: rs.length };
    const w = F[winner];
    const why = reason === 'hq' ? BB.t('why_hq', { f: F[fallen].short }) : reason === 'score' ? BB.t('why_score') : reason === 'territory' ? BB.t('why_territory') : BB.t('why_time');
    G.announce(BB.t('c_victorious', { f: w.short }), why, w.color, { big: true, dur: 4, speak: `${w.name.toLowerCase()} is victorious`, voice: ['fn_' + w.key, 'is_victorious'] });
    sfx.victory();
    BB.events.emit('w:end', G.result);
    G.warNo++;
  }
  G.startWar = startWar; G.startBriefing = startBriefing;
  G.canCapture = canCapture; G.fronts = fronts;
  G._test = { hurtHQ, orbital, dropPod, capital };

  // ---------------- main update ----------------
  const tickUnitsIdle = dt => { for (const u of G.units) { u.walk += dt * 0.5; u.flash = Math.max(0, u.flash - dt * 6); u.muzzle = 0; if (!u.alive) u.deadT += dt; if (u.ack) { u.ack.t -= dt; if (u.ack.t <= 0) u.ack = null; } if (u.radio) { u.radio.t -= dt; if (u.radio.t <= 0) u.radio = null; } } };
  G.update = function (dt) {
    G.t += dt;
    for (const c of G.callouts) c.t += dt;
    G.callouts = G.callouts.filter(c => c.t < c.dur);
    for (const b of G.banners) b.t += dt;
    G.banners = G.banners.filter(b => b.t < b.dur);
    const decay = Math.exp(-dt * 0.35); for (let i = 0; i < G.heat.length; i++) G.heat[i] *= decay;
    voteT -= dt; if (voteT <= 0) { voteT = 1; updateVotes(); }
    if (G.state === 'briefing') {
      const h = [...G.roster.values()].filter(r => r.unit).length;
      if (h >= cfg.minPlayers) { const was = G.timer; G.timer -= dt; if (was > 10 && G.timer <= 10) sfx.say('Deployment in ten seconds.', ['deploy10']); if (G.timer <= 0) startWar(); }
      else G.timer = Math.max(G.timer, Math.min(cfg.briefing, 20));
      tickUnitsIdle(dt);
    } else if (G.state === 'war') {
      G.timer -= dt;
      updateUnits(dt); updateVehicles(dt); updateShells(dt); updateHQs(dt); updatePoints(dt); updatePods(dt); updateStrikes(dt); updateBarrages(dt);
      for (const u of G.units) if (u.alive && u.owner && u.kind === 'inf') hot(u.x, u.y, dt * 0.15);
      scoreT -= dt;
      if (scoreT <= 0) { scoreT = SCORE_TICK; for (const p of G.points) if (p.owner >= 0) G.side[p.owner].score += 1; rebalance(); }
      if (G.state === 'war') {
        const top = G.side.slice().sort((a, b) => b.score - a.score);
        const terr = G.side.map(s => G.points.filter(p => p.owner === s.f).length / G.points.length);
        const lock = terr.findIndex(v => v >= cfg.territoryWin);
        if (lock >= 0) endWar(lock, 'territory');
        else if (top[0].score >= cfg.scoreLimit) endWar(top[0].f, 'score');
        else if (G.timer <= 0) endWar(top[0].f, 'time');
        else if (G.timer < 30 && G.timer + dt >= 30) { G.announce(BB.t('c_thirty'), '', '#ffd27a', { speak: 'Thirty seconds remain', voice: ['thirty'] }); sfx.alarm(); }
      }
    } else {
      G.timer -= dt;
      updateShells(dt); updatePods(dt); updateStrikes(dt);
      tickUnitsIdle(dt);
      if (G.timer <= 0) startBriefing();
    }
  };

  startBriefing();
})();
