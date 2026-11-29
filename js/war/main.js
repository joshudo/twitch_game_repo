// VOIDFRONT boot: canvas, fixed-timestep loop, chat/tip/sub wiring, test keys and demo chatters.
(function () {
  const G = BB.war, fx = BB.wfx, cfg = BB.cfg, F = BB.wart.F;
  const canvas = document.getElementById('game'), g = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), s = Math.min(innerWidth / 1920, innerHeight / 1080);
    canvas.style.width = 1920 * s + 'px'; canvas.style.height = 1080 * s + 'px';
    canvas.width = Math.round(1920 * s * dpr); canvas.height = Math.round(1080 * s * dpr);
    g.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  }
  addEventListener('resize', resize); resize();

  // ---------------- events → war ----------------
  const money = v => cfg.currency + v.toFixed(2).replace(/\.00$/, '');
  BB.events.on('message', m => G.chat(m));
  BB.events.on('clearchat', e => {
    for (const u of G.units) if (!e.user || (u.owner && u.owner.user === e.user)) u.radio = null;
    G.comms = e.user ? G.comms.filter(c => c.name.toLowerCase() !== e.user) : [];
  });
  BB.events.on('bits', e => G.support(e, e.amount / cfg.bitsPerDollar, `${e.amount} bits`));
  BB.events.on('tip', e => G.support(e, e.amount, `${money(e.amount)} tip`));
  BB.events.on('sub', e => {
    const label = e.gifted ? `gifted ${e.count} sub${e.count > 1 ? 's' : ''}` : (e.months > 1 ? `resub x${e.months}` : 'new sub');
    G.support(Object.assign({ sub: !e.gifted }, e), cfg.subValue * Math.min(e.count || 1, 4), label);
  });
  BB.events.on('raid', e => {
    G.announce('INCOMING RAID', `${e.display} + ${e.viewers} reinforcements — type !join`, '#ffd27a', { big: true, dur: 4, speak: 'Reinforcements inbound' });
    BB.wsfx.bigCoin();
    if (G.state === 'briefing') G.timer = Math.max(G.timer, 30);
  });

  // ---------------- test keys (OBS: right-click the source → Interact) ----------------
  let fakeN = 0;
  const fakeNames = ['IronWolf', 'xX_Viper_Xx', 'NovaKnight', 'Sgt_Toast', 'NightOwl', 'LadyLag', 'Ghost_Six', 'pogfrog', 'Havoc', 'Kappa_Kat', 'Reaper77', 'Noobmaster', 'Crunchwrap', 'ZestyLemon', 'Bulwark', 'Quasar', 'Maverick', 'Hex', 'Dredd', 'Echo_One'];
  function fakeUser() {
    const name = fakeNames[fakeN % fakeNames.length] + (fakeN >= fakeNames.length ? fakeN : ''); fakeN++;
    return { user: name.toLowerCase(), display: name, color: '', sub: Math.random() < 0.3, mod: false };
  }
  function randomHuman() {
    const rs = [...G.roster.values()];
    const r = rs[(Math.random() * rs.length) | 0];
    return r ? { user: r.user, display: r.name } : fakeUser();
  }
  BB.fake = { fakeUser, randomHuman };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'j') BB.events.emit('message', Object.assign(fakeUser(), { text: '!join' }));
    else if (k === 't') BB.events.emit('tip', Object.assign(randomHuman(), { amount: [1, 3, 5, 10][(Math.random() * 4) | 0], currency: 'USD' }));
    else if (k === 'b') BB.events.emit('bits', Object.assign(randomHuman(), { amount: [100, 300, 500][(Math.random() * 3) | 0] }));
    else if (k === 's') BB.events.emit('sub', Object.assign(randomHuman(), { months: 1, gifted: false, count: 1 }));
    else if (k === 'r') BB.events.emit('raid', { user: 'raider', display: 'CoolRaider', viewers: 42 });
    else if (k >= '1' && k <= '4') BB.events.emit('tip', Object.assign(randomHuman(), { amount: [cfg.tierPod, cfg.tierOrbital, cfg.tierWalker, cfg.tierCapital][k - 1], currency: 'USD' }));
    else if (k === 'enter') G.modCommand('start');
    else if (k === 'escape') G.modCommand('reset');
  });

  // ---------------- demo mode: fake chatters ----------------
  if (cfg.demo) {
    const acts = ['!push', '!hold', '!a', '!b', '!c', '!grenade', '!grenade', '!stim', '!shield', '!heavy', '!medic', '!sniper', 'hold B!!', 'push push push', 'GG', 'medic!', 'they are flanking left', 'o7', 'LUL', 'sniper on the ridge', 'we need more heavies', 'nice orbital'];
    setInterval(() => {
      if (G.roster.size < 22 && Math.random() < 0.45) {
        const fk = Math.random() < 0.4 ? ' ' + F[(Math.random() * cfg.factions) | 0].key : '';
        BB.events.emit('message', Object.assign(fakeUser(), { text: '!join' + fk }));
      }
      const rs = [...G.roster.values()];
      for (let i = 0; i < 2; i++) {
        const r = rs[(Math.random() * rs.length) | 0]; if (!r) break;
        BB.events.emit('message', { user: r.user, display: r.name, text: acts[(Math.random() * acts.length) | 0] });
      }
    }, 450);
    setInterval(() => {
      if (G.state !== 'war' || Math.random() < 0.4) return;
      const r = Math.random();
      if (r < 0.5) BB.events.emit('bits', Object.assign(randomHuman(), { amount: [100, 300][(Math.random() * 2) | 0] }));
      else if (r < 0.85) BB.events.emit('tip', Object.assign(randomHuman(), { amount: [1, 3, 5][(Math.random() * 3) | 0], currency: 'USD' }));
      else BB.events.emit('tip', Object.assign(randomHuman(), { amount: 10, currency: 'USD' }));
    }, 11000);
  }

  // ---------------- loop ----------------
  const STEP = 1 / 60;
  let acc = 0, lastT = performance.now();
  BB.step = n => { for (let i = 0; i < n; i++) { G.update(STEP); fx.update(STEP); BB.cam.update(STEP); } BB.wrender(g); }; // for tests
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    acc += dt;
    while (acc >= STEP) { G.update(STEP); fx.update(STEP); BB.cam.update(STEP); acc -= STEP; }
    BB.wsfx.setDrone(G.state === 'war' ? 1 : 0.4);
    BB.wsfx.update(dt);
    BB.wrender(g);
    requestAnimationFrame(frame);
  }
  BB.connect();
  requestAnimationFrame(frame);
})();
