// LAST LANTERN — synthesized sound (no audio files): combat ticks, horns, bells and a quiet night ambience.
(function () {
  let ctx = null, master = null, noiseBuf = null, amb = null;
  const last = {};
  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = BB.cfg.volume;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  init();
  const unlock = () => { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); ambience(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

  // rate limit per sound so a big fight doesn't turn into noise
  const ok = (k, gap) => { const n = performance.now(); if (n - (last[k] || 0) < gap) return false; last[k] = n; return true; };
  function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol = 0.2, freq = 1200, q = 0.8, delay = 0, slideTo = null, type = 'bandpass') {
    if (!ctx) return;
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function bell(freq, vol = 0.12, delay = 0) { tone(freq, 1.6, 'sine', vol, null, delay); tone(freq * 2.76, 0.9, 'sine', vol * 0.35, null, delay); tone(freq * 5.4, 0.4, 'sine', vol * 0.15, null, delay); }
  // a soft wind and the odd cricket, always under everything
  function ambience() {
    if (!ctx || amb) return;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0.035;
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.08; lg.gain.value = 180; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    s.connect(f); f.connect(g); g.connect(master); s.start();
    amb = { g };
    setInterval(() => { if (Math.random() < 0.5) for (let i = 0; i < 3; i++) tone(4200 + Math.random() * 300, 0.04, 'sine', 0.012, null, i * 0.07); }, 2600);
  }
  ambience();

  BB.lsfx = {
    join() { if (!ok('join', 120)) return; bell(660, 0.08); bell(990, 0.06, 0.08); },
    level() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.08, null, i * 0.07)); },
    slash() { if (!ok('slash', 70)) return; noise(0.08, 0.08, 2600, 1.5, 0, 900); },
    thud() { if (!ok('thud', 120)) return; tone(110, 0.22, 'sine', 0.22, 50); noise(0.15, 0.1, 300, 0.7); },
    bow() { if (!ok('bow', 70)) return; tone(380, 0.08, 'triangle', 0.05, 180); noise(0.06, 0.04, 3200, 2); },
    fire() { if (!ok('fire', 90)) return; noise(0.25, 0.07, 700, 0.8, 0, 2400); },
    zap() { if (!ok('zap', 110)) return; tone(1400, 0.12, 'sine', 0.04, 2400); },
    boom(v = 0.3) { if (!ok('boom', 90)) return; noise(0.3, 0.12 * v / 0.3, 500, 0.6, 0, 120); },
    heal() { if (!ok('heal', 250)) return; tone(880, 0.25, 'sine', 0.035, 1320); },
    holy() { [784, 988, 1175, 1568].forEach((f, i) => bell(f, 0.06, i * 0.06)); },
    ember() { if (!ok('ember', 200)) return; noise(0.12, 0.04, 1800, 1.2); },
    die(type) { if (!ok('die', 45)) return; tone(type === 'brute' ? 160 : 320, type === 'brute' ? 0.4 : 0.18, 'sawtooth', 0.04, type === 'brute' ? 60 : 120); noise(0.15, 0.05, 900, 1, 0, 300); },
    bossdie() { tone(90, 1.6, 'sawtooth', 0.12, 30); noise(1.4, 0.18, 600, 0.6, 0, 80); setTimeout(() => this.dawn(), 600); },
    bite() { if (!ok('bite', 80)) return; noise(0.07, 0.07, 900, 2); },
    spit() { if (!ok('spit', 140)) return; noise(0.18, 0.06, 1400, 3, 0, 600); },
    spawn() { tone(70, 0.8, 'sawtooth', 0.08, 140); },
    lanternHit() { if (!ok('lh', 160)) return; tone(220, 0.15, 'square', 0.03, 160); noise(0.1, 0.05, 1600, 2); },
    down() { if (!ok('down', 200)) return; tone(440, 0.4, 'triangle', 0.06, 180); },
    warn() { tone(330, 0.3, 'square', 0.05); tone(330, 0.3, 'square', 0.05, null, 0.4); },
    horn() { tone(98, 1.6, 'sawtooth', 0.07, 92); tone(147, 1.6, 'sawtooth', 0.05, 139); noise(1.4, 0.04, 300, 0.5); },
    boss() { tone(55, 2.2, 'sawtooth', 0.14, 41); tone(82, 2.2, 'square', 0.05, 61); noise(2, 0.12, 200, 0.5, 0, 60); },
    dawn() { [523, 659, 784, 1046, 1318].forEach((f, i) => bell(f, 0.07, i * 0.12)); },
    vote() { if (!ok('vote', 60)) return; tone(1200, 0.06, 'sine', 0.05); },
    pick() { [659, 880, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.07, null, i * 0.06)); },
    wall() { tone(180, 0.5, 'triangle', 0.12, 90); noise(0.4, 0.12, 1200, 0.5, 0, 200); },
    volley() { for (let i = 0; i < 8; i++) noise(0.06, 0.05, 3000, 2, i * 0.06); },
    cast() { tone(300, 0.9, 'sawtooth', 0.05, 900); },
    meteor() { tone(70, 0.9, 'sawtooth', 0.18, 30); noise(1.1, 0.22, 900, 0.5, 0, 80); },
    thunk() { if (!ok('thunk', 40)) return; noise(0.05, 0.05, 1800, 2); },
    flare() { tone(1800, 1.0, 'sine', 0.06, 300); noise(0.9, 0.16, 3000, 0.4, 0, 400); },
    golem() { tone(60, 1.2, 'sawtooth', 0.12, 45); noise(1, 0.14, 250, 0.5); },
    coin() { [988, 1318].forEach((f, i) => tone(f, 0.18, 'square', 0.05, null, i * 0.08)); },
    fall() { tone(220, 2.4, 'sawtooth', 0.08, 55); tone(330, 2.4, 'sawtooth', 0.05, 82); noise(2.2, 0.1, 800, 0.5, 0, 100); },
    record() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, 0.28, 'triangle', 0.08, null, i * 0.11)); },
  };
})();
