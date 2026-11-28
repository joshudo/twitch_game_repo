// Boot: canvas, fixed-timestep loop (with hit-stop + slow-mo), event wiring, test keys, demo mode.
(function () {
  const G = BB.game, fx = BB.fx, cfg = BB.cfg;
  const canvas = document.getElementById('game');
  const g = canvas.getContext('2d');
  if (cfg.transparent) document.body.style.background = 'transparent';

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const s = Math.min(innerWidth / 1920, innerHeight / 1080);
    canvas.style.width = 1920 * s + 'px'; canvas.style.height = 1080 * s + 'px';
    canvas.width = Math.round(1920 * s * dpr); canvas.height = Math.round(1080 * s * dpr);
    g.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  }
  addEventListener('resize', resize); resize();

  // ---------------- events → game ----------------
  const money = v => cfg.currency + v.toFixed(2).replace(/\.00$/, '');
  BB.events.on('message', m => G.chat(m));
  BB.events.on('clearmsg', e => BB.face.clearMsg(e.id));
  BB.events.on('clearchat', e => {
    if (e.user) BB.face.clearUser(e.user);
    else for (const b of G.blobs) if (b.face) b.face.bubble = null;
  });
  BB.events.on('bits', e => G.support(e, e.amount / cfg.bitsPerDollar, `${e.amount} bits`));
  BB.events.on('tip', e => G.support(e, e.amount, `${money(e.amount)} tip`));
  BB.events.on('sub', e => {
    const label = e.gifted ? `gifted ${e.count} sub${e.count > 1 ? 's' : ''}` : (e.months > 1 ? `resub x${e.months}` : 'new sub');
    G.support(Object.assign({ sub: true }, e), cfg.subValue * Math.min(e.count || 1, 4), label);
  });
  BB.events.on('raid', e => {
    fx.shout('RAID!', { color: '#ff6b9a', sub: `${e.display} + ${e.viewers} — type !join`, dur: 2.5 });
    fx.confetti(960, 1080, 150); BB.sfx.bigCoin();
    if (G.state === 'lobby') G.timer = Math.max(G.timer, 30);
  });

  // ---------------- test keys (also usable via OBS "Interact") ----------------
  let fakeN = 0;
  const fakeNames = ['PixelPanda', 'xXSlayerXx', 'MossyRock', 'Turbo_Toast', 'NightOwl', 'LadyLag', 'GigaChadwick', 'pogfrog', 'SirBonks', 'Kappa_Kat', 'uwu_tank', 'Noobmaster', 'Crunchwrap', 'ZestyLemon', 'BeanKing', 'Quackers'];
  function fakeUser() {
    const name = fakeNames[fakeN % fakeNames.length] + (fakeN >= fakeNames.length ? fakeN : ''); fakeN++;
    return { user: name.toLowerCase(), display: name, color: '', sub: Math.random() < 0.3, mod: false };
  }
  function randomHuman() {
    const hs = G.blobs.filter(b => !b.isBot);
    const b = hs[(Math.random() * hs.length) | 0];
    return b ? { user: b.user, display: b.name, color: b.color } : fakeUser();
  }
  BB.fake = { fakeUser, randomHuman };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'j') { const u = fakeUser(); BB.events.emit('message', Object.assign(u, { text: '!join' })); }
    else if (k === 't') BB.events.emit('tip', Object.assign(randomHuman(), { amount: [1, 3, 5, 10][(Math.random() * 4) | 0], currency: 'USD' }));
    else if (k === 'b') BB.events.emit('bits', Object.assign(randomHuman(), { amount: [100, 300, 500][(Math.random() * 3) | 0] }));
    else if (k === 's') BB.events.emit('sub', Object.assign(randomHuman(), { months: 1, gifted: false, count: 1 }));
    else if (k === 'h') G.addHype(999);
    else if (k === 'r') BB.events.emit('raid', { user: 'raider', display: 'CoolRaider', viewers: 42 });
    else if (k === 'enter') G.modCommand('start');
    else if (k === 'escape') G.modCommand('reset');
  });

  // ---------------- demo mode: fake chatters ----------------
  if (cfg.demo) {
    const actions = ['!dash', '!dash', '!jump', '!slam', '!attack', '!defend', '!target pixelpanda', '!dash', '!jump', 'lol', 'POGGERS', 'go go go', 'GG', 'who pushed me??', 'KEKW', 'i love this game <3', 'nooo my blob', 'EZ', 'MOVE', '!boo'];
    setInterval(() => {
      if (G.state === 'lobby' && G.blobs.filter(b => !b.isBot).length < 14 && Math.random() < 0.5) {
        BB.events.emit('message', Object.assign(fakeUser(), { text: '!join' }));
      }
      const hs = G.blobs.filter(b => !b.isBot);
      for (let i = 0; i < 2; i++) {
        const b = hs[(Math.random() * hs.length) | 0]; if (!b) break;
        BB.events.emit('message', { user: b.user, display: b.name, color: b.color, text: actions[(Math.random() * actions.length) | 0] });
      }
    }, 350);
    setInterval(() => {
      if (Math.random() < 0.5) return;
      if (Math.random() < 0.5) BB.events.emit('tip', Object.assign(randomHuman(), { amount: [1, 3, 5, 10][(Math.random() * 4) | 0], currency: 'USD' }));
      else BB.events.emit('bits', Object.assign(randomHuman(), { amount: [100, 300, 500][(Math.random() * 3) | 0] }));
    }, 9000);
  }

  // ---------------- loop ----------------
  const STEP = 1 / 120;
  let acc = 0, lastT = performance.now();
  function frame(now) {
    let dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    fx.update(dt);
    if (fx.hitstop > 0) { fx.hitstop -= dt; dt = 0; }       // freeze-frame on impact
    if (fx.slowmo > 0) { fx.slowmo -= dt; dt *= fx.slowmoScale; }
    acc += dt;
    while (acc >= STEP) { G.update(STEP); acc -= STEP; }
    BB.render(g);
    requestAnimationFrame(frame);
  }
  BB.connect();
  requestAnimationFrame(frame);
})();
