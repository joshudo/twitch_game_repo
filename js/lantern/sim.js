// LAST LANTERN — simulation. Co-op night defence: every viewer is a warden that fights on their own around the lantern.
// Built for small audiences: one viewer is a full game, and the night scales with the number of wardens on watch.
// States: camp (waiting for wardens) → night (monsters) → dawn (upgrade vote) → night … → fallen (summary) → camp.
(function () {
  const cfg = BB.cfg, T = (k, v) => BB.t(k, v);
  const SQ = 0.62, CX = 960, CY = 590;                          // ground plane: screen y = CY + world y * SQ
  BB.LW = { SQ, CX, CY, sx: x => CX + x, sy: y => CY + y * SQ };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const emit = (t, d) => BB.events && BB.events.emit(t, d);
  const sfx = (k, ...a) => BB.lsfx && BB.lsfx[k] && BB.lsfx[k](...a);

  // ---------------- data ----------------
  // power: cooldown in seconds. post: where the warden waits around the lantern. leash: how far they chase.
  const CLS = {
    knight: { hp: 175, spd: 150, range: 34, dmg: 27, cd: 0.75, leash: 300, post: 150, power: 30, melee: true },
    archer: { hp: 85, spd: 170, range: 390, dmg: 18, cd: 0.5, leash: 220, post: 205, power: 28, shot: 'arrow' },
    mage: { hp: 90, spd: 155, range: 330, dmg: 24, cd: 0.95, splash: 70, leash: 210, post: 185, power: 34, shot: 'fire' },
    cleric: { hp: 115, spd: 160, range: 290, dmg: 11, cd: 0.9, heal: 15, healCd: 1.3, leash: 190, post: 120, power: 40, shot: 'light' },
    keeper: { hp: 150, spd: 125, range: 330, dmg: 11, cd: 0.75, leash: 150, post: 70, power: 0, shot: 'light' },
    golem: { hp: 700, spd: 95, range: 40, dmg: 34, cd: 1.2, leash: 340, post: 250, power: 0, melee: true, taunt: 190 },
    militia: { hp: 70, spd: 150, range: 270, dmg: 8, cd: 0.8, leash: 240, post: 250, power: 0, shot: 'arrow' },
  };
  BB.LCLS = CLS;
  const HERO_CLASSES = ['knight', 'archer', 'mage', 'cleric'];
  // cost = spawn budget points. from = first night it appears
  const ENT = {
    wisp: { hp: 18, spd: 118, dmg: 4, cd: 0.8, r: 12, cost: 1, xp: 1, range: 6, w: 3 },
    crawler: { hp: 44, spd: 70, dmg: 5, cd: 1.0, r: 18, cost: 1.6, xp: 2, range: 8, w: 4 },
    spitter: { hp: 34, spd: 62, dmg: 9, cd: 2.3, r: 17, cost: 2.8, xp: 3, range: 240, w: 1.6, from: 2, ranged: true },
    brute: { hp: 170, spd: 46, dmg: 20, cd: 1.6, r: 30, cost: 6, xp: 8, range: 10, w: 0.5, from: 4 },
    wyrm: { hp: 800, spd: 70, dmg: 26, cd: 1.3, r: 54, xp: 60, range: 14, boss: true },
    king: { hp: 950, spd: 48, dmg: 34, cd: 1.6, r: 50, xp: 60, range: 14, boss: true },
    mother: { hp: 850, spd: 42, dmg: 20, cd: 1.4, r: 58, xp: 60, range: 14, boss: true },
  };
  BB.LENT = ENT;
  const BOSSES = ['wyrm', 'king', 'mother'];
  // max: how many times it can be picked in one run
  const UPG = {
    bright: { max: 4 }, oil: { max: 5 }, steel: { max: 8 }, haste: { max: 6 }, embers: { max: 5 },
    tower: { max: 4 }, wind: { max: 4 }, thorns: { max: 4 }, bonfire: { max: 3 }, powers: { max: 3 },
  };
  BB.LUPG = UPG;
  // monster entrances: gaps in the treeline. Angle 0 = east, 90 = south (screen down)
  const RX = 1060, RY = 800;
  const LANES = [0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => ({
    i, a, dir: ['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne'][i],
    x: Math.cos(a * Math.PI / 180) * RX, y: Math.sin(a * Math.PI / 180) * RY,
  }));
  BB.LLANES = LANES;

  // ---------------- persistent records ----------------
  const SK = 'lastlantern.stats.v1', BK = 'lastlantern.best.v1';
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
  const lvlOf = xp => 1 + Math.floor(Math.sqrt(Math.max(0, xp) / 40));
  const lvlXp = l => 40 * (l - 1) * (l - 1);
  const titleOf = l => T(l >= 20 ? 't_lord' : l >= 15 ? 't_light' : l >= 10 ? 't_veteran' : l >= 5 ? 't_warden' : 't_recruit');

  const G = BB.ll = {
    state: 'camp', time: 0, night: 0, timer: 0, countdown: null,
    heroes: [], enemies: [], shots: [], strikes: [], zones: [], parts: [], pops: [], callouts: [], feed: [],
    towers: [], bonfires: [], lanes: [], warn: [],
    lantern: { x: 0, y: 0, hp: 500, maxHp: 500, hitT: 0, oil: 0, emberCd: 1 },
    up: {}, votes: new Map(), offer: [], chosen: -1, chosenT: 0, summary: null,
    stats: load(SK, {}), best: load(BK, { night: 0, names: [], date: '' }),
    shake: 0, flash: 0, flashCol: '#fff', raidQueue: 0, bossAlive: null, lowWarned: false,
    lvlOf, lvlXp, titleOf, CLS, ENT, LANES,
  };
  let uid = 0, postSeq = 0, points = 0, nextType = null, laneSwap = 0, saveT = 0, ambientT = 3, bossDue = false;
  const saveStats = () => { try { localStorage.setItem(SK, JSON.stringify(G.stats)); localStorage.setItem(BK, JSON.stringify(G.best)); } catch (e) {} };
  G.save = saveStats;

  // ---------------- helpers ----------------
  const viewers = () => G.heroes.filter(h => h.kind === 'hero');
  G.viewers = viewers;
  const heroOf = user => G.heroes.find(h => h.kind === 'hero' && h.user === user);
  G.heroOf = heroOf;
  const alive = h => h.down <= 0 && h.spawnT <= 0.4;
  const up = k => G.up[k] || 0;
  // how big the night should be: one viewer with the keeper is 1.0; every extra warden adds ~0.45
  function scale() {
    let n = 0;
    for (const h of G.heroes) n += h.kind === 'hero' ? 1 : h.kind === 'keeper' ? 0.5 : h.kind === 'militia' ? 0.3 : 0;
    n = Math.max(0.5, n); return 0.5 + 0.45 * n + 0.02 * n * n;   // slightly more than linear: big groups share every upgrade and their AoE stacks
  }
  G.scale = scale;
  // past ~5 wardens the night grows tougher monsters more than more monsters (keeps the screen readable and AoE fair)
  const countF = () => { const s = scale(), cap = 0.5 + 0.45 * 5; return s <= cap ? s : cap + (s - cap) * 0.35; };
  const hpF = () => scale() / countF();
  const hpm = () => 1 + 0.07 * (G.night - 1) + 0.003 * (G.night - 1) * (G.night - 1);
  const dmgm = () => 1 + 0.045 * (G.night - 1);
  const lightR = () => 300 * (1 + 0.18 * up('bright')) * (G.lantern.oil > 0 ? 1.3 : 1) * (0.6 + 0.4 * G.lantern.hp / G.lantern.maxHp);
  G.lightR = lightR;
  function lvlBonus(h) { if (h.kind !== 'hero') return 1; const s = G.stats[h.user]; return 1 + 0.025 * (Math.min(25, s ? lvlOf(s.xp) : 1) - 1); }
  function heroMul(h) { return lvlBonus(h) * (1 + 0.18 * up('steel')) * (h.rally > 0 ? 1.3 : 1) * (h.kind === 'golem' ? 1 + 0.1 * (G.night - 1) : 1); }
  function setMax(h) {
    const c = CLS[h.cls], ratio = h.maxHp ? h.hp / h.maxHp : 1;
    h.maxHp = Math.round(c.hp * (h.kind === 'golem' ? 1 + 0.2 * Math.max(0, G.night - 1) : (1 + 0.25 * up('wind')) * lvlBonus(h)));
    h.hp = Math.max(1, Math.round(h.maxHp * ratio));
  }
  function pop(x, y, text, col, size = 22) { G.pops.push({ x, y, text, col, size, t: 0, dur: 1.4 }); }
  function callout(text, sub, col = '#ffd890', o = {}) {
    G.callouts = G.callouts.filter(c => !(o.replace && c.big === o.big));
    G.callouts.push(Object.assign({ text, sub, col, t: 0, dur: 3.2, big: false }, o));
    if (G.callouts.length > 4) G.callouts.shift();
  }
  function feed(text, col = '#f4e6c8') { G.feed.push({ text, col, t: 0 }); if (G.feed.length > 6) G.feed.shift(); }
  G.callout = callout;
  function burst(x, y, col, n = 10, spd = 140, life = 0.6, size = 4, kind) {
    if (G.parts.length > 900) return;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = rnd(0.3, 1) * spd;
      G.parts.push({ x, y, z: rnd(4, 18), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rnd(40, 160), life: rnd(0.6, 1) * life, max: life, col, size: rnd(0.6, 1.2) * size, kind });
    }
  }
  G.burst = burst;

  // ---------------- wardens ----------------
  function makeHero(kind, cls, name, user, color) {
    const h = {
      id: ++uid, kind, cls, name, user, color, x: rnd(-30, 30), y: rnd(-24, 24), hp: 1, maxHp: 0,
      cd: rnd(0, 0.5), powerCd: kind === 'hero' ? 6 : 0, healCd: 1, face: 1, walk: 0, atkT: 0, hitT: 0, down: 0, rally: 0, wall: 0,
      target: null, think: 0, kills: 0, xpRun: 0, lastChat: G.time, say: null, spawnT: 0.9, post: postSeq++, gold: 0,
    };
    setMax(h); h.hp = h.maxHp;
    G.heroes.push(h);
    burst(h.x, h.y, '#ffe6a0', 16, 160, 0.7, 4, 'spark');
    return h;
  }
  function leastClass() {
    const n = {}; HERO_CLASSES.forEach(c => n[c] = 0);
    viewers().forEach(h => n[h.cls]++);
    const min = Math.min(...HERO_CLASSES.map(c => n[c]));
    const opts = HERO_CLASSES.filter(c => n[c] === min);
    return opts[(Math.random() * opts.length) | 0];
  }
  function join(m, cls) {
    let h = heroOf(m.user);
    if (h) return h;
    if (viewers().length >= cfg.maxHeroes) return null;
    const s = G.stats[m.user] || (G.stats[m.user] = { name: m.display || m.user, xp: 0, kills: 0, nights: 0, best: 0, runs: 0, cls: '' });
    s.name = m.display || s.name;
    h = makeHero('hero', cls || s.cls || leastClass(), m.display || m.user, m.user, m.color);
    s.cls = h.cls;
    sfx('join');
    feed(T('a_join', { n: h.name }), '#ffe6a0');
    emit('l:join', { name: h.name, user: h.user, cls: h.cls, lvl: lvlOf(s.xp) });
    return h;
  }
  G.join = join;
  function setClass(h, cls) {
    if (!cls || h.cls === cls || h.kind !== 'hero') return;
    h.cls = cls; h.maxHp = 0; setMax(h); h.hp = h.maxHp;
    G.stats[h.user].cls = cls;
    burst(h.x, h.y, '#fff2c0', 12, 120, 0.5, 3, 'spark');
    sfx('join');
  }
  function addXp(h, n) {
    if (!h || h.kind !== 'hero') return;
    const s = G.stats[h.user]; if (!s) return;
    const before = lvlOf(s.xp);
    s.xp += n; h.xpRun += n;
    const after = lvlOf(s.xp);
    if (after > before) {
      setMax(h); h.hp = h.maxHp;
      pop(h.x, h.y - 70, T('lvl', { n: after }), '#ffe27a', 26);
      burst(h.x, h.y, '#ffe27a', 18, 170, 0.8, 4, 'spark');
      sfx('level');
    }
  }

  // ---------------- powers ----------------
  function densest(range = 150) {
    let best = null, bn = 0;
    for (const e of G.enemies) {
      let n = e.boss ? 6 : 1;
      for (const o of G.enemies) if (o !== e && Math.abs(o.x - e.x) < range && Math.abs(o.y - e.y) < range) n++;
      if (n > bn) { bn = n; best = e; }
    }
    return best;
  }
  function usePower(h) {
    if (!h || h.kind !== 'hero' || h.down > 0 || h.powerCd > 0) return false;
    if (G.state !== 'night' && G.state !== 'camp') return false;
    const c = CLS[h.cls], mul = heroMul(h);
    h.powerCd = c.power; h.atkT = 0.4;
    feed('✦ ' + T('a_power', { n: h.name, p: T('p_' + h.cls) }), BB.LCOL[h.cls]);
    if (h.cls === 'knight') {
      h.wall = 6;
      for (const e of G.enemies) {
        const d = dist(h, e);
        if (d < 220) { hurt(e, 45 * mul, h); if (!e.boss) { const k = (220 - d) / 220 * 130; e.x += (e.x - h.x) / (d || 1) * k; e.y += (e.y - h.y) / (d || 1) * k; } }
      }
      G.zones.push({ x: h.x, y: h.y, r: 220, t: 0.5, max: 0.5, dps: 0, kind: 'shock' });
      G.shake = Math.max(G.shake, 8); sfx('wall');
    } else if (h.cls === 'archer') {
      const t = densest() || { x: h.x, y: h.y - 200 };
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 160;
        G.strikes.push({ x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r, t: 0.35 + i * 0.05, dmg: 30 * mul, r: 42, kind: 'arrow', by: h });
      }
      sfx('volley');
    } else if (h.cls === 'mage') {
      const t = densest(170) || { x: h.x, y: h.y - 220 };
      G.strikes.push({ x: t.x, y: t.y, t: 0.9, max: 0.9, dmg: 160 * mul, r: 190, kind: 'meteor', by: h });
      sfx('cast');
    } else if (h.cls === 'cleric') {
      for (const o of G.heroes) {
        if (o.down > 0) { o.down = 0; o.x = G.lantern.x + rnd(-40, 40); o.y = G.lantern.y + rnd(-30, 30); o.spawnT = 0.6; }
        o.hp = o.maxHp; burst(o.x, o.y, '#fff4b0', 8, 90, 0.7, 3, 'spark');
      }
      G.lantern.hp = Math.min(G.lantern.maxHp, G.lantern.hp + G.lantern.maxHp * 0.2);
      G.zones.push({ x: 0, y: 0, r: 300, t: 5, max: 5, dps: 28 * mul, kind: 'holy', by: h });
      G.flash = 0.35; G.flashCol = '#fff4c0'; sfx('heal'); sfx('holy');
    }
    return true;
  }
  G.usePower = usePower;

  // ---------------- monsters ----------------
  function spawnEnemy(type, lane, o = {}) {
    const d = ENT[type], L = lane || LANES[(Math.random() * 8) | 0];
    const hp = d.hp * (o.hpMul || (d.boss ? hpm() * (0.2 + 0.6 * scale()) : hpm()));
    const e = {
      id: ++uid, type, x: L.x + rnd(-70, 70), y: L.y + rnd(-60, 60), hp, maxHp: hp, r: d.r, cd: rnd(0, 1), hitT: 0, target: null, think: 0,
      spd: d.spd * rnd(0.9, 1.1), boss: !!d.boss, face: 1, walk: Math.random() * 6, slow: 0, skill: 4, born: G.time, burn: 0,
    };
    G.enemies.push(e);
    return e;
  }
  G.spawnEnemy = spawnEnemy;
  function hurt(e, amt, by) {
    if (e.hp <= 0) return;
    const inLight = Math.hypot(e.x, e.y) < lightR();
    amt *= inLight ? 1 + 0.15 * up('bright') : 1;
    e.hp -= amt; e.hitT = 0.12;
    if (e.hp <= 0) kill(e, by);
  }
  G.hurt = hurt;
  function kill(e, by) {
    e.hp = 0;
    const d = ENT[e.type];
    burst(e.x, e.y, e.boss ? '#c084ff' : '#8b6cff', e.boss ? 60 : e.type === 'brute' ? 22 : 10, e.boss ? 320 : 150, e.boss ? 1.4 : 0.7, e.boss ? 7 : 4, 'shade');
    if (by && by.kind) { by.kills++; addXp(by, d.xp); }
    if (by && by.kind === 'hero') { const s = G.stats[by.user]; if (s) s.kills++; }
    sfx(e.boss ? 'bossdie' : 'die', e.type);
    if (e.boss) {
      G.bossAlive = null; G.shake = 18; G.flash = 0.5; G.flashCol = '#d8b8ff';
      for (const h of viewers()) addXp(h, 40);
      callout(T('boss_' + e.type) + ' ✝', null, '#d8b8ff', { big: true, dur: 3 });
    }
  }

  // ---------------- night flow ----------------
  function pickLanes(n) {
    return shuffle(LANES.slice()).slice(0, n);
  }
  function startNight(n) {
    G.night = n; G.state = 'night'; G.timer = -3.5; points = 0; nextType = null; G.lowWarned = false;
    G.lanes = pickLanes(Math.min(5, 2 + Math.floor((n - 1) / 2)));
    G.warn = G.lanes.map(l => ({ lane: l, t: 3.5 }));
    laneSwap = 18; bossDue = n % 5 === 0;
    for (const h of G.heroes) { if (h.down > 0) { h.down = 0; h.spawnT = 0.6; h.x = rnd(-40, 40); h.y = rnd(-30, 30); } h.hp = h.maxHp; }
    // raid militia from the village, for this night
    for (let i = 0; i < G.raidQueue; i++) makeHero('militia', 'militia', 'Militia', null);
    G.raidQueue = 0;
    const dirs = G.lanes.slice(0, 2).map(l => T('dir_' + l.dir)).join(' · ');
    callout(T('a_night', { n }), bossDue ? T('boss_night') : T('a_from', { d: dirs }), bossDue ? '#d8b8ff' : '#ffd890', { big: true, dur: 3.4, replace: true });
    sfx('horn');
    emit('l:night', { n, wardens: viewers().length, boss: bossDue });
  }
  G.startNight = startNight;
  function rollOffer(k = 3) {
    const keys = shuffle(Object.keys(UPG).filter(u => up(u) < UPG[u].max));
    return keys.slice(0, k);
  }
  function toDawn(bonus) {
    G.state = 'dawn'; G.timer = cfg.dawnTime; G.votes = new Map(); G.chosen = -1; G.chosenT = 0;
    G.offer = rollOffer(3);
    for (const e of G.enemies) burst(e.x, e.y, '#ffcf8a', 6, 90, 0.6, 3, 'shade');
    G.enemies = []; G.shots = G.shots.filter(s => s.from === 'hero'); G.strikes = []; G.bossAlive = null;
    G.lantern.hp = Math.min(G.lantern.maxHp, G.lantern.hp + G.lantern.maxHp * 0.25);
    G.heroes = G.heroes.filter(h => h.kind !== 'militia');
    for (const h of G.heroes) { if (h.down > 0) { h.down = 0; h.spawnT = 0.6; h.x = rnd(-40, 40); h.y = rnd(-30, 30); } h.hp = h.maxHp; }
    for (const h of viewers()) { addXp(h, 15); const s = G.stats[h.user]; s.nights++; s.best = Math.max(s.best || 0, G.night); }
    // wardens whose viewer has been quiet for a long time go home between nights
    const gone = viewers().filter(h => G.time - h.lastChat > cfg.afk * 60);
    if (gone.length) G.heroes = G.heroes.filter(h => !gone.includes(h));
    saveStats();
    callout(T('a_dawn'), T('a_dawn_sub', { n: G.night }), '#ffe3a3', { big: true, dur: 2.6, replace: true });
    sfx('dawn');
    if (!viewers().length) G.timer = 8;
    emit('l:dawn', { n: G.night, offer: G.offer.slice() });
    if (bonus) applyUpgrade(rollOffer(1)[0], true);
  }
  G.toDawn = toDawn;
  function applyUpgrade(k, silent) {
    if (!k) return;
    G.up[k] = up(k) + 1;
    if (k === 'oil') { G.lantern.maxHp = Math.round(G.lantern.maxHp * 1.3); G.lantern.hp = G.lantern.maxHp; }
    if (k === 'wind' || k === 'steel') for (const h of G.heroes) setMax(h);
    if (k === 'tower') {
      const n = G.towers.length, a = n * Math.PI / 2 + Math.PI / 4;
      G.towers.push({ x: Math.cos(a) * 250, y: Math.sin(a) * 210, cd: 0, face: 1, atkT: 0 });
    }
    if (k === 'bonfire') {
      const n = G.bonfires.length, a = [-Math.PI / 2, Math.PI / 6, Math.PI * 5 / 6][n];
      G.bonfires.push({ x: Math.cos(a) * 360, y: Math.sin(a) * 320, r: 80 });
    }
    if (!silent) sfx('pick');
    else callout(T('u_' + k), T('ud_' + k), '#ffe27a', { dur: 2.6, small: true });
  }
  G.applyUpgrade = applyUpgrade;
  function resolveVote() {
    const tally = [0, 0, 0];
    for (const v of G.votes.values()) if (v < G.offer.length) tally[v]++;
    const max = Math.max(...tally);
    const tied = G.offer.map((u, i) => i).filter(i => tally[i] === max);
    G.chosen = tied[(Math.random() * tied.length) | 0];
    G.chosenT = 3;
    applyUpgrade(G.offer[G.chosen]);
    const who = [...G.votes.entries()].filter(([u, v]) => v === G.chosen).map(([u]) => (heroOf(u) || {}).name || u);
    emit('l:pick', { up: G.offer[G.chosen], votes: max, who });
  }
  function fall() {
    G.state = 'fallen'; G.timer = 16;
    const survived = G.night - 1, old = G.best.night;
    const rec = survived > old;
    if (rec) G.best = { night: survived, names: viewers().map(h => h.name).slice(0, 8), date: new Date().toLocaleDateString('en-CA') };
    for (const h of viewers()) { const s = G.stats[h.user]; s.runs++; }
    saveStats();
    const ranked = G.heroes.filter(h => h.kind === 'hero' || h.kind === 'keeper').sort((a, b) => b.kills - a.kills);
    const mvp = ranked.find(h => h.kind === 'hero') || ranked[0] || null;
    G.summary = {
      survived, record: rec && survived > 0, old, mvp: mvp && { name: mvp.name, cls: mvp.cls, kills: mvp.kills },
      list: viewers().sort((a, b) => b.kills - a.kills).slice(0, 8).map(h => ({ name: h.name, cls: h.cls, kills: h.kills, xp: h.xpRun, lvl: lvlOf(G.stats[h.user].xp) })),
    };
    for (const e of G.enemies) burst(e.x, e.y, '#4a3a7a', 4, 70, 0.8, 3, 'shade');
    G.shake = 20; G.flash = 0.6; G.flashCol = '#000';
    sfx('fall');
    if (G.summary.record) setTimeout(() => sfx('record'), 1400);
    emit('l:fallen', Object.assign({ n: G.night, best: G.best.night }, G.summary));
  }
  function resetRun() {
    G.state = 'camp'; G.night = 0; G.up = {}; G.towers = []; G.bonfires = []; G.zones = []; G.strikes = []; G.shots = [];
    G.enemies = []; G.summary = null; G.bossAlive = null; G.offer = []; G.votes = new Map();
    G.lantern = { x: 0, y: 0, hp: 500, maxHp: 500, hitT: 0, oil: 0, emberCd: 1 };
    G.heroes = G.heroes.filter(h => h.kind === 'hero' || h.kind === 'keeper');
    for (const h of G.heroes) { h.down = 0; h.maxHp = 0; setMax(h); h.hp = h.maxHp; h.kills = 0; h.xpRun = 0; h.powerCd = 6; h.x = rnd(-60, 60); h.y = rnd(-40, 40); h.spawnT = 0.6; }
    G.countdown = viewers().length ? cfg.countdown : null;
  }
  G.resetRun = resetRun;

  // ---------------- support (tips, bits, subs) ----------------
  G.support = function (e, dollars, src) {
    const h = join(e) || heroOf(e.user);
    const fx = [];
    if (h) { h.rally = Math.max(h.rally, 20); h.gold = Math.max(h.gold, 60); h.lastChat = G.time; }
    if (dollars >= cfg.tierOil) {
      G.lantern.hp = Math.min(G.lantern.maxHp, G.lantern.hp + G.lantern.maxHp * 0.35); G.lantern.oil = 25;
      burst(0, 0, '#ffcf6a', 30, 220, 1, 5, 'spark'); fx.push(T('a_oil'));
    } else {
      G.lantern.hp = Math.min(G.lantern.maxHp, G.lantern.hp + G.lantern.maxHp * 0.05);
    }
    if (dollars >= cfg.tierFlare) {
      for (const m of G.enemies) hurt(m, m.boss ? m.maxHp * 0.12 : m.maxHp * 0.6 + 40, h);
      G.flash = 0.7; G.flashCol = '#fff0c0'; G.shake = 10; fx.push(T('a_flare')); sfx('flare');
    }
    if (dollars >= cfg.tierGolem) {
      const g = makeHero('golem', 'golem', e.display || e.user, e.user);
      g.x = rnd(-80, 80); g.y = rnd(60, 120); g.gold = 9999;
      fx.push(T('a_golem')); sfx('golem');
    }
    if (dollars >= cfg.tierDawn) {
      fx.push(T('a_dawnbuy'));
      if (G.state === 'night') { G.flash = 1; G.flashCol = '#ffe9b0'; toDawn(true); }
      else { applyUpgrade(rollOffer(1)[0], true); G.lantern.hp = G.lantern.maxHp; }
    }
    sfx('coin');
    const top = dollars >= cfg.tierDawn ? 'a_dawnbuy' : dollars >= cfg.tierGolem ? 'a_golem' : dollars >= cfg.tierFlare ? 'a_flare' : 'a_oil';
    callout(T(top), T('a_by', { n: e.display || e.user }) + ' · ' + src, '#ffcf6a', { big: dollars >= cfg.tierFlare, dur: 3.2 });
    emit('l:support', { name: e.display || e.user, src, dollars, effects: fx.length ? fx : [T('a_oil')] });
  };
  G.raid = function (e) {
    G.raidQueue = Math.min(12, Math.max(3, Math.round((e.viewers || 0) / 4)));
    callout(T('a_raid', { n: e.display, v: e.viewers }), T('a_raid_sub'), '#9fe0ff', { big: true, dur: 4 });
    if (G.state === 'night') { for (let i = 0; i < G.raidQueue; i++) makeHero('militia', 'militia', 'Militia', null); G.raidQueue = 0; }
    if (G.state === 'dawn') G.timer = Math.max(G.timer, 20);
    sfx('horn');
  };

  // ---------------- chat ----------------
  const JOIN = ['!join', '!play', '!unirse', '!jugar', '!entrar'];
  const POWER = ['!power', '!poder', '!ult', '!skill', '!habilidad', '!p'];
  const CLSW = {
    knight: ['knight', 'caballero', 'tank', 'tanque', 'guerrero', 'warrior'], archer: ['archer', 'arquero', 'ranger', 'bow', 'arco'],
    mage: ['mage', 'mago', 'wizard', 'bruja', 'witch', 'hechicero'], cleric: ['cleric', 'clerigo', 'healer', 'priest', 'sacerdote', 'curandero', 'sanador'],
  };
  const classOf = w => { w = (w || '').replace(/^!/, ''); for (const k in CLSW) if (CLSW[k].includes(w)) return k; return null; };
  G.chat = function (m) {
    const text = (m.text || '').trim(); if (!text) return;
    const p = plain(text), w = p.split(/\s+/), c0 = w[0];
    if (c0 === '!ll' && m.mod) { G.modCommand(w[1]); return; }
    let h = heroOf(m.user);
    const isCmd = c0[0] === '!';
    if (JOIN.includes(c0)) {
      const cls = classOf(w[1]);
      h = join(m, cls);
      if (h && cls) setClass(h, cls);
    } else if (isCmd && classOf(c0)) {
      const cls = classOf(c0);
      h = h || join(m, cls); if (h) setClass(h, cls);
    } else if (POWER.includes(c0)) {
      h = h || join(m);
      usePower(h);
    } else if (G.state === 'dawn' && G.chosen < 0 && /^!?[1-3]$/.test(c0)) {
      const v = +c0.replace('!', '') - 1;
      if (v < G.offer.length) { G.votes.set(m.user, v); sfx('vote'); }
    }
    if (!h) return;
    h.lastChat = G.time;
    if (h.rally <= 0) pop(h.x, h.y - 64, '🔥', '#ffb347', 24);
    h.rally = Math.max(h.rally, 6);
    if (!isCmd && cfg.comms && !/^[1-3]$/.test(c0)) h.say = { text: text.length > 64 ? text.slice(0, 62) + '…' : text, t: 0 };
  };
  G.modCommand = function (c) {
    if (c === 'start') {
      if (G.state === 'camp') startNight(1);
      else if (G.state === 'dawn') { if (G.chosen < 0) resolveVote(); G.chosenT = 0.01; }
      else if (G.state === 'fallen') G.timer = 0.01;
    } else if (c === 'reset') { resetRun(); }
  };

  // ---------------- update ----------------
  G.update = function (dt) {
    G.time += dt;
    G.shake = Math.max(0, G.shake - dt * 30); G.flash = Math.max(0, G.flash - dt);
    const lan = G.lantern;
    lan.hitT = Math.max(0, lan.hitT - dt); lan.oil = Math.max(0, lan.oil - dt);

    // ---- state machine ----
    if (G.state === 'camp') {
      if (viewers().length) {
        if (G.countdown == null) G.countdown = cfg.countdown;
        G.countdown -= dt;
        if (G.countdown <= 0) { G.countdown = null; startNight(1); }
      } else G.countdown = null;
      // a few stray wisps keep the camp alive while it waits (they can't hurt the lantern)
      ambientT -= dt;
      if (ambientT <= 0 && G.enemies.length < 3) { ambientT = rnd(3, 7); spawnEnemy('wisp', null, { hpMul: 0.6 }); }
    } else if (G.state === 'night') {
      G.timer += dt;
      for (const w of G.warn) w.t -= dt;
      G.warn = G.warn.filter(w => w.t > 0);
      if (G.timer >= 0 && G.timer < cfg.nightTime) spawnTick(dt);
      if (bossDue && G.timer >= cfg.nightTime * 0.35) {
        bossDue = false;
        const type = BOSSES[(Math.floor(G.night / 5) - 1) % 3];
        G.bossAlive = spawnEnemy(type, G.lanes[0]);
        callout(T('a_boss', { b: T('boss_' + type) }), null, '#d8b8ff', { big: true, dur: 3.6, replace: true });
        G.shake = 14; sfx('boss');
        emit('l:boss', { type, name: T('boss_' + type) });
      }
      if (G.timer >= cfg.nightTime && !G.enemies.length && !bossDue) toDawn();
      else if (lan.hp <= 0) fall();
      else if (!G.lowWarned && lan.hp < lan.maxHp * 0.3) { G.lowWarned = true; callout(T('a_lowhp'), null, '#ff8a6a', { dur: 2.6 }); sfx('warn'); }
    } else if (G.state === 'dawn') {
      if (G.chosen < 0) {
        G.timer -= dt;
        const active = viewers().filter(h => G.time - h.lastChat < 300);
        const allIn = active.length && active.every(h => G.votes.has(h.user));
        if (G.timer <= 0 || allIn) resolveVote();
      } else {
        G.chosenT -= dt;
        if (G.chosenT <= 0) startNight(G.night + 1);
      }
    } else if (G.state === 'fallen') {
      G.timer -= dt;
      if (G.timer <= 0) resetRun();
    }

    // ---- wardens ----
    for (const h of G.heroes) updateHero(h, dt);
    // ---- monsters ----
    const grid = new Map();
    for (const e of G.enemies) { const k = ((e.x / 64) | 0) * 1000 + ((e.y / 64) | 0); let b = grid.get(k); if (!b) grid.set(k, b = []); b.push(e); }
    for (const e of G.enemies) updateEnemy(e, dt, grid);
    G.enemies = G.enemies.filter(e => e.hp > 0);
    // ---- the lantern's own defences ----
    if (G.state === 'night' || G.state === 'camp') {   // the lantern always spits one ember; Ember Spirits add more
      lan.emberCd -= dt;
      if (lan.emberCd <= 0) {
        lan.emberCd = 1.2;
        const near = G.enemies.filter(e => Math.hypot(e.x, e.y) < 460);
        for (let i = 0; i < 1 + up('embers') && near.length; i++) {
          const e = near[(Math.random() * near.length) | 0];
          G.shots.push({ x: 0, y: -40, z: 50, target: e, spd: 520, dmg: 13 * (1 + 0.18 * up('steel')), kind: 'ember', from: 'hero', life: 2 });
        }
        if (near.length) sfx('ember');
      }
    }
    for (const t of G.towers) {
      t.cd -= dt; t.atkT = Math.max(0, t.atkT - dt);
      if (t.cd > 0) continue;
      let best = null, bd = 430;
      for (const e of G.enemies) { const d = dist(t, e); if (d < bd) { bd = d; best = e; } }
      if (best) { t.cd = 0.8; t.atkT = 0.2; t.face = best.x < t.x ? -1 : 1; G.shots.push({ x: t.x, y: t.y, z: 92, target: best, spd: 760, dmg: 15 * (1 + 0.18 * up('steel')), kind: 'arrow', from: 'hero', life: 2 }); }
    }
    for (const b of G.bonfires) for (const e of G.enemies) if (Math.abs(e.x - b.x) < b.r + e.r && dist(e, b) < b.r + e.r) hurt(e, 18 * dt * (1 + 0.18 * up('steel')), null);

    updateShots(dt); updateStrikes(dt); updateZones(dt);
    // ---- visuals ----
    for (const p of G.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; p.z = Math.max(0, p.z + p.vz * dt); p.vz -= 380 * dt; }
    G.parts = G.parts.filter(p => p.life > 0);
    for (const p of G.pops) p.t += dt;
    G.pops = G.pops.filter(p => p.t < p.dur);
    for (const c of G.callouts) c.t += dt;
    G.callouts = G.callouts.filter(c => c.t < c.dur);
    for (const f of G.feed) f.t += dt;
    G.feed = G.feed.filter(f => f.t < 7);
    saveT += dt; if (saveT > 30) { saveT = 0; saveStats(); }
  };

  function spawnTick(dt) {
    points += (0.9 + 0.13 * (G.night - 1) + 0.01 * (G.night - 1) * (G.night - 1)) * countF() * dt * (G.bossAlive ? 0.55 : 1);   // the horde thins while a boss is out
    laneSwap -= dt;
    if (laneSwap <= 3 && !G.warn.length && G.lanes.length) {
      // telegraph a new entrance 3 s before it opens
      const free = LANES.filter(l => !G.lanes.includes(l));
      const nl = free[(Math.random() * free.length) | 0];
      G.warn.push({ lane: nl, t: 3, swapIn: true });
      G.pendingLane = nl;
    }
    if (laneSwap <= 0) {
      laneSwap = 18;
      if (G.pendingLane) { G.lanes[(Math.random() * G.lanes.length) | 0] = G.pendingLane; G.pendingLane = null; }
    }
    if (G.enemies.length >= 170) return;
    const types = Object.keys(ENT).filter(k => !ENT[k].boss && (ENT[k].from || 1) <= G.night);
    let guard = 6;
    while (guard-- > 0) {
      // roll the next monster once and save up for it, so cheap ones don't crowd out the big ones
      if (!nextType) {
        let tw = 0; for (const k of types) tw += ENT[k].w + (k === 'brute' ? 0.1 * G.night : 0);
        let r = Math.random() * tw; nextType = types[0];
        for (const k of types) { r -= ENT[k].w + (k === 'brute' ? 0.1 * G.night : 0); if (r <= 0) { nextType = k; break; } }
      }
      if (points < ENT[nextType].cost) break;
      points -= ENT[nextType].cost;
      spawnEnemy(nextType, G.lanes[(Math.random() * G.lanes.length) | 0], { hpMul: hpm() * hpF() });
      nextType = null;
    }
  }

  function heroTarget(h, c) {
    let best = null, bs = 1e9;
    const lim = c.leash + c.range + 40;
    for (const e of G.enemies) {
      const dl = Math.hypot(e.x, e.y);
      if (dl > lim && !(G.state === 'camp')) continue;
      // knights and golems care most about what is closest to the lantern; shooters about what they can reach
      const s = c.melee ? dist(h, e) * 0.7 + dl * 0.6 : dist(h, e) + dl * 0.45 - (e.boss ? 120 : 0) - (e.type === 'spitter' ? 60 : 0);
      if (s < bs) { bs = s; best = e; }
    }
    return best;
  }
  function moveTo(o, tx, ty, spd, dt) {
    const dx = tx - o.x, dy = ty - o.y, d = Math.hypot(dx, dy);
    if (d < 2) return false;
    const s = Math.min(d, spd * dt);
    o.x += dx / d * s; o.y += dy / d * s;
    if (Math.abs(dx) > 4) o.face = dx < 0 ? -1 : 1;
    o.walk += s * 0.06;
    return true;
  }
  function updateHero(h, dt) {
    const c = CLS[h.cls];
    h.atkT = Math.max(0, h.atkT - dt); h.hitT = Math.max(0, h.hitT - dt);
    h.rally -= dt; h.wall -= dt; h.gold = Math.max(0, h.gold - dt);
    if (h.say) { h.say.t += dt; if (h.say.t > 5) h.say = null; }
    if (h.spawnT > 0) { h.spawnT -= dt; return; }
    if (h.down > 0) {
      h.down -= dt;
      if (h.down <= 0) { h.hp = h.maxHp; h.x = rnd(-40, 40); h.y = rnd(-30, 30); h.spawnT = 0.7; burst(h.x, h.y, '#ffe6a0', 12, 140, 0.6, 4, 'spark'); }
      return;
    }
    const rate = (1 + 0.14 * up('haste')) * (h.rally > 0 ? 1.2 : 1);
    h.cd -= dt * rate;
    if (h.powerCd > 0) h.powerCd -= dt * (1 + 0.3 * up('powers'));
    const mul = heroMul(h);
    // clerics (and the keeper, gently) patch up whoever is hurt worst, the lantern included
    if (h.cls === 'cleric' || h.cls === 'keeper') {
      h.healCd -= dt;
      if (h.healCd <= 0) {
        h.healCd = h.cls === 'cleric' ? c.healCd : 3;
        let best = null, br = h.cls === 'cleric' ? 0.92 : 0.6;
        for (const o of G.heroes) if (o.down <= 0 && o.hp / o.maxHp < br && dist(o, h) < c.range + 60) { br = o.hp / o.maxHp; best = o; }
        const lanRatio = G.lantern.hp / G.lantern.maxHp;
        if (G.state === 'night' && lanRatio < br && h.cls === 'cleric') best = G.lantern;
        if (best) {
          const amt = (h.cls === 'cleric' ? c.heal : 8) * mul * (best === G.lantern ? 0.8 : 1);
          best.hp = Math.min(best.maxHp, best.hp + amt);
          G.shots.push({ x: h.x, y: h.y, z: 40, tx: best.x, ty: best.y, beam: true, t: 0, life: 0.35, kind: 'heal', from: 'hero' });
          if (h.cls === 'cleric') sfx('heal');
        }
      }
    }
    h.think -= dt;
    if (h.think <= 0 || !h.target || h.target.hp <= 0) { h.think = 0.25; h.target = heroTarget(h, c); }
    const t = h.target;
    if (t && t.hp > 0) {
      const d = dist(h, t), reach = c.range + t.r + 14;
      if (d > reach) {
        moveTo(h, t.x, t.y, c.spd * (h.rally > 0 ? 1.2 : 1), dt);
        const dl = Math.hypot(h.x, h.y);
        if (dl > c.leash && G.state !== 'camp') { h.x *= c.leash / dl; h.y *= c.leash / dl; }
      } else {
        h.face = t.x < h.x ? -1 : 1;
        if (h.cd <= 0) {
          h.cd = c.cd; h.atkT = 0.25;
          if (c.melee) {
            hurt(t, c.dmg * mul, h);
            burst(t.x, t.y, '#ffffff', 4, 120, 0.25, 3, 'spark');
            sfx(h.kind === 'golem' ? 'thud' : 'slash');
          } else {
            G.shots.push({ x: h.x + h.face * 14, y: h.y, z: 44, target: t, spd: c.shot === 'arrow' ? 780 : 520, dmg: c.dmg * mul, splash: c.splash || 0, kind: c.shot, from: 'hero', by: h, life: 2 });
            sfx(c.shot === 'arrow' ? 'bow' : c.shot === 'fire' ? 'fire' : 'zap');
          }
        }
      }
    } else {
      // back to their post around the lantern
      const a = h.post * 2.39996, r = c.post + (h.post % 4) * 30;   // golden-angle spread in rings so a crowd doesn't stack up
      moveTo(h, Math.cos(a) * r, Math.sin(a) * r * 0.85, c.spd * 0.7, dt);
    }
    // wardens don't stand inside each other
    for (const o of G.heroes) {
      if (o === h || o.down > 0) continue;
      const dx = h.x - o.x, dy = h.y - o.y, d2 = dx * dx + dy * dy;
      if (d2 < 900 && d2 > 0.01) { const d = Math.sqrt(d2), k = (30 - d) * 0.5; h.x += dx / d * k; h.y += dy / d * k; }
    }
    // and not inside the lantern
    const dl = Math.hypot(h.x, h.y);
    if (dl < 46) { h.x *= 46 / (dl || 1); h.y *= 46 / (dl || 1); if (!dl) h.x = 46; }
    // and not hidden behind the lantern post (it is drawn in front of anyone standing just north of it)
    if (h.y < 0 && h.y > -260 && Math.abs(h.x) < 38) h.x += (h.x < 0 ? -1 : 1) * Math.min(4, 38 - Math.abs(h.x));
  }
  function hitHero(h, amt) {
    if (h.wall > 0 || h.spawnT > 0) { h.hitT = 0.08; return; }
    h.hp -= amt; h.hitT = 0.15;
    if (h.hp <= 0) {
      h.hp = 0; h.down = (h.kind === 'golem' || h.kind === 'militia' ? 999 : 8 / (1 + up('wind') * 0.5));
      h.target = null; burst(h.x, h.y, '#ff9a7a', 12, 130, 0.6, 4, 'spark'); sfx('down');
      if (h.kind === 'golem' || h.kind === 'militia') h.dead = true;
    }
  }
  function hitLantern(amt, e) {
    if (G.state !== 'night') return;
    G.lantern.hp = Math.max(0, G.lantern.hp - amt); G.lantern.hitT = 0.15;
    if (up('thorns') && e) hurt(e, 12 * up('thorns'), null);
    sfx('lanternHit');
  }
  function enemyTarget(e) {
    // taunts first: a knight's shield wall, then golems and nearby knights
    let best = null, bd = 1e9;
    for (const h of G.heroes) {
      if (h.down > 0 || h.spawnT > 0) continue;
      const d = dist(h, e);
      const taunt = h.wall > 0 ? 340 : h.kind === 'golem' ? CLS.golem.taunt : h.cls === 'knight' ? 150 : 70 + e.r;
      if (d < taunt && d < bd) { bd = d; best = h; }
    }
    return best || G.lantern;
  }
  function updateEnemy(e, dt, grid) {
    const d = ENT[e.type];
    e.hitT = Math.max(0, e.hitT - dt); e.cd -= dt;
    if (e.burn > 0) { e.burn -= dt; hurt(e, 20 * dt, null); if (e.hp <= 0) return; }
    e.think -= dt;
    if (e.think <= 0 || !e.target || e.target.down > 0 || e.target.dead || (e.target.hp <= 0 && e.target !== G.lantern)) { e.think = 0.3; e.target = enemyTarget(e); }
    const t = e.target, isL = t === G.lantern;
    const tr = isL ? 40 : 14;
    const dd = dist(e, t), reach = d.range + e.r + tr;
    // bosses have one trick each
    if (e.boss) {
      e.skill -= dt;
      if (e.skill <= 0) {
        if (e.type === 'mother') { e.skill = 7; for (let i = 0, nn = Math.round((3 + G.night / 5) * Math.min(1.5, scale())); i < nn; i++) { const m = spawnEnemy('crawler', null, { hpMul: hpm() * 0.7 }); m.x = e.x + rnd(-50, 50); m.y = e.y + rnd(-40, 40); } burst(e.x, e.y, '#7a4aff', 20, 160, 0.7, 5, 'shade'); sfx('spawn'); }
        else if (e.type === 'king') { e.skill = 6; G.zones.push({ x: e.x, y: e.y, r: 170, t: 0.6, max: 0.6, dps: 0, kind: 'slam' }); for (const h of G.heroes) if (h.down <= 0 && dist(h, e) < 170) hitHero(h, 24 * dmgm()); if (Math.hypot(e.x, e.y) < 220) hitLantern(25 * dmgm(), null); G.shake = 12; sfx('thud'); }
        else if (e.type === 'wyrm') { e.skill = 5; const tg = t; for (let i = 0; i < 5; i++) { const a = Math.atan2(tg.y - e.y, tg.x - e.x) + (i - 2) * 0.22; G.shots.push({ x: e.x, y: e.y, z: 50, x0: e.x, y0: e.y, tx: e.x + Math.cos(a) * 360, ty: e.y + Math.sin(a) * 360, t: 0, dur: 0.9, dmg: 12 * dmgm(), r: 50, kind: 'spit', from: 'enemy' }); } sfx('spit'); }
      }
    }
    if (dd > reach) {
      const spd = e.spd * (e.slow > 0 ? 0.5 : 1);
      moveTo(e, t.x, t.y, spd, dt);
    } else {
      e.face = t.x < e.x ? -1 : 1;
      if (e.cd <= 0) {
        e.cd = d.cd; e.atkT = 0.3;
        const dmg = d.dmg * dmgm();
        if (d.ranged) {
          G.shots.push({ x: e.x, y: e.y, z: 30, x0: e.x, y0: e.y, tx: t.x + rnd(-20, 20), ty: t.y + rnd(-14, 14), t: 0, dur: 0.85, dmg, r: 40, kind: 'spit', from: 'enemy' });
          sfx('spit');
        } else if (isL) hitLantern(e.boss ? dmg * 0.4 : dmg, e);
        else { hitHero(t, dmg); sfx('bite'); }
      }
    }
    e.atkT = Math.max(0, (e.atkT || 0) - dt);
    // shuffle apart from neighbours
    const gx = (e.x / 64) | 0, gy = (e.y / 64) | 0;
    for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
      const b = grid.get((gx + ix) * 1000 + gy + iy); if (!b) continue;
      for (const o of b) {
        if (o === e) continue;
        const dx = e.x - o.x, dy = e.y - o.y, min = (e.r + o.r) * 0.8, d2 = dx * dx + dy * dy;
        if (d2 < min * min && d2 > 0.01) { const dd2 = Math.sqrt(d2), k = (min - dd2) * (e.boss ? 0.05 : 0.35); e.x += dx / dd2 * k; e.y += dy / dd2 * k; }
      }
    }
    const dl = Math.hypot(e.x, e.y), minL = 40 + e.r * 0.8;
    if (dl < minL) { e.x *= minL / (dl || 1); e.y *= minL / (dl || 1); }
  }
  function updateShots(dt) {
    for (const s of G.shots) {
      s.life = (s.life == null ? 3 : s.life) - dt;
      if (s.beam) { s.t += dt; continue; }
      if (s.from === 'enemy') {
        s.t += dt;
        const k = Math.min(1, s.t / s.dur);
        s.x = s.x0 + (s.tx - s.x0) * k; s.y = s.y0 + (s.ty - s.y0) * k; s.z = 20 + Math.sin(k * Math.PI) * 110;
        if (k >= 1) {
          s.life = 0;
          burst(s.x, s.y, '#9bff6a', 8, 90, 0.5, 3, 'shade');
          for (const h of G.heroes) if (h.down <= 0 && dist(h, s) < s.r) hitHero(h, s.dmg);
          if (Math.hypot(s.x, s.y) < s.r + 36) hitLantern(s.dmg, null);
        }
        continue;
      }
      const t = s.target;
      if (t && t.hp > 0) {
        const dx = t.x - s.x, dy = t.y - s.y, d = Math.hypot(dx, dy);
        s.vx = dx / (d || 1) * s.spd; s.vy = dy / (d || 1) * s.spd;
        s.z = Math.max(14, s.z - dt * 40);
        if (d < t.r + 10) {
          s.life = 0;
          if (s.splash) {
            for (const e of G.enemies) if (e.hp > 0 && dist(e, t) < s.splash + e.r) hurt(e, e === t ? s.dmg : s.dmg * 0.6, s.by);
            burst(t.x, t.y, '#ff9a3a', 10, 130, 0.45, 4, 'spark'); sfx('boom', 0.3);
          } else {
            hurt(t, s.dmg, s.by);
            if (s.kind === 'light') t.slow = 0.6;
            burst(t.x, t.y, s.kind === 'ember' ? '#ffb347' : s.kind === 'light' ? '#fff3b0' : '#e8e2d0', 3, 80, 0.25, 2, 'spark');
          }
          continue;
        }
      } else if (s.vx == null) { s.life = 0; continue; }
      s.x += s.vx * dt; s.y += s.vy * dt;
    }
    G.shots = G.shots.filter(s => s.life > 0);
  }
  function updateStrikes(dt) {
    for (const s of G.strikes) {
      s.t -= dt;
      if (s.t > 0) continue;
      for (const e of G.enemies) if (e.hp > 0 && dist(e, s) < s.r + e.r * 0.6) hurt(e, s.dmg, s.by);
      if (s.kind === 'meteor') {
        burst(s.x, s.y, '#ff7a2a', 50, 360, 1.1, 7, 'spark'); burst(s.x, s.y, '#ffd27a', 24, 220, 0.8, 5, 'spark');
        G.zones.push({ x: s.x, y: s.y, r: s.r * 0.8, t: 4, max: 4, dps: 22 * (s.dmg / 160), kind: 'burn', by: s.by });
        G.shake = 16; G.flash = 0.25; G.flashCol = '#ffb070'; sfx('meteor');
      } else { burst(s.x, s.y, '#e8e2d0', 4, 80, 0.3, 2, 'spark'); if (Math.random() < 0.3) sfx('thunk'); }
    }
    G.strikes = G.strikes.filter(s => s.t > 0);
  }
  function updateZones(dt) {
    for (const z of G.zones) {
      z.t -= dt;
      if (z.dps) for (const e of G.enemies) if (e.hp > 0 && dist(e, z) < z.r + e.r * 0.5) hurt(e, z.dps * dt, z.by);
    }
    G.zones = G.zones.filter(z => z.t > 0);
    G.heroes = G.heroes.filter(h => !h.dead);
  }

  // keeper: the old lantern keeper holds the camp when nobody has joined yet
  if (cfg.keeper) makeHero('keeper', 'keeper', T('keeper'), null).spawnT = 0;
})();
