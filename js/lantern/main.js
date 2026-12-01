// LAST LANTERN boot: canvas, fixed-timestep loop, chat/tip/sub wiring, test keys and demo viewers.
(function () {
  const G = BB.ll, cfg = BB.cfg;
  const canvas = document.getElementById('game'), g = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1), s = Math.min(innerWidth / 1920, innerHeight / 1080);
    canvas.style.width = 1920 * s + 'px'; canvas.style.height = 1080 * s + 'px';
    canvas.width = Math.round(1920 * s * dpr); canvas.height = Math.round(1080 * s * dpr);
    g.setTransform(canvas.width / 1920, 0, 0, canvas.height / 1080, 0, 0);
  }
  addEventListener('resize', resize); resize();

  // ---------------- events → game ----------------
  const money = v => cfg.currency + v.toFixed(2).replace(/\.00$/, '');
  BB.events.on('message', m => G.chat(m));
  BB.events.on('clearchat', e => { for (const h of G.heroes) if (!e.user || h.user === e.user) h.say = null; });
  BB.events.on('bits', e => G.support(e, e.amount / cfg.bitsPerDollar, `${e.amount} bits`));
  BB.events.on('tip', e => G.support(e, e.amount, `${money(e.amount)} tip`));
  BB.events.on('sub', e => {
    const label = e.gifted ? `${e.count} gifted sub${e.count > 1 ? 's' : ''}` : (e.months > 1 ? `resub x${e.months}` : 'sub');
    G.support(e, cfg.subValue * Math.min(e.count || 1, 4), label);
  });
  BB.events.on('raid', e => G.raid(e));

  // ---------------- test keys (OBS: right-click the source → Interact) ----------------
  let fakeN = 0;
  const fakeNames = ['MossyBoots', 'Ember_Fox', 'NightOwl', 'LadyLag', 'Sgt_Toast', 'pogfrog', 'Kappa_Kat', 'ZestyLemon', 'Quasar', 'Hex', 'Bramble', 'Lumen', 'Corvid', 'Tallow', 'Wick', 'Fennel', 'Ash_and_Oak', 'Sootsprite', 'Driftwood', 'Juniper'];
  function fakeUser() {
    const name = fakeNames[fakeN % fakeNames.length] + (fakeN >= fakeNames.length ? fakeN : ''); fakeN++;
    return { user: name.toLowerCase(), display: name, color: '', sub: false, mod: false };
  }
  function randomHuman() {
    const v = G.viewers(); const h = v[(Math.random() * v.length) | 0];
    return h ? { user: h.user, display: h.name } : fakeUser();
  }
  BB.fake = { fakeUser, randomHuman };
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'j') BB.events.emit('message', Object.assign(fakeUser(), { text: '!join' }));
    else if (k === 'p') { const h = G.viewers().find(h => h.powerCd <= 0); if (h) G.usePower(h); }
    else if (k === 't') BB.events.emit('tip', Object.assign(randomHuman(), { amount: [1, 3, 5][(Math.random() * 3) | 0], currency: 'USD' }));
    else if (k === 'b') BB.events.emit('bits', Object.assign(randomHuman(), { amount: [100, 300, 500][(Math.random() * 3) | 0] }));
    else if (k === 's') BB.events.emit('sub', Object.assign(randomHuman(), { months: 1, gifted: false, count: 1 }));
    else if (k === 'r') BB.events.emit('raid', { user: 'raider', display: 'CoolRaider', viewers: 24 });
    else if (k >= '1' && k <= '4') {
      if (G.state === 'dawn' && G.chosen < 0) { const h = randomHuman(); BB.events.emit('message', Object.assign(h, { text: k })); }
      else BB.events.emit('tip', Object.assign(randomHuman(), { amount: [cfg.tierOil, cfg.tierFlare, cfg.tierGolem, cfg.tierDawn][k - 1], currency: 'USD' }));
    }
    else if (k === 'enter') G.modCommand('start');
    else if (k === 'escape') G.modCommand('reset');
  });

  // ---------------- demo mode: N fake viewers ----------------
  if (cfg.demo) {
    const N = Math.max(1, Math.min(60, cfg.demo | 0));
    const talk = ['let\'s go', 'hold the light!', 'behind you', 'nice', 'LUL', 'o7', 'that brute is huge', 'heal me pls', 'GG', 'one more night', 'here they come', 'eyes in the trees…', 'POG'];
    const ppl = [];
    setInterval(() => {
      if (ppl.length < N && Math.random() < 0.5) { const u = fakeUser(); ppl.push(u); BB.events.emit('message', Object.assign({}, u, { text: Math.random() < 0.5 ? '!join' : '!join ' + ['knight', 'archer', 'mage', 'cleric'][(Math.random() * 4) | 0] })); }
      for (const u of ppl) {
        const r = Math.random();
        if (G.state === 'dawn' && G.chosen < 0 && r < 0.25) BB.events.emit('message', Object.assign({}, u, { text: String(1 + ((Math.random() * 3) | 0)) }));
        else if (G.state === 'night' && r < 0.04) BB.events.emit('message', Object.assign({}, u, { text: '!power' }));
        else if (r < 0.03) BB.events.emit('message', Object.assign({}, u, { text: talk[(Math.random() * talk.length) | 0] }));
      }
    }, 700);
  }

  // ---------------- loop ----------------
  const STEP = 1 / 60;
  let acc = 0, lastT = performance.now();
  BB.step = n => { for (let i = 0; i < n; i++) G.update(STEP); BB.lrender(g); }; // for tests
  function frame(now) {
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    acc += dt;
    while (acc >= STEP) { G.update(STEP); acc -= STEP; }
    BB.lrender(g);
    requestAnimationFrame(frame);
  }
  BB.connect();
  requestAnimationFrame(frame);
})();
