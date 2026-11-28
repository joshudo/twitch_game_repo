// Synthesized sound effects — no asset files needed.
(function () {
  let ctx = null, master = null, noiseBuf = null;
  let last = {};

  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = BB.cfg.volume;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; }
  }
  // Browsers need a gesture; OBS allows autoplay.
  init();
  const unlock = () => { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

  function tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol = 0.3, freq = 1200, q = 0.8, delay = 0, slideTo = null) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master); s.start(t); s.stop(t + dur + 0.02);
  }
  // rate-limit identical sounds so 100 blobs don't deafen anyone
  function gate(name, ms) {
    const now = performance.now();
    if (last[name] && now - last[name] < ms) return false;
    last[name] = now; return true;
  }
  const r = (a, b) => a + Math.random() * (b - a);

  BB.sfx = {
    join()   { if (gate('join', 40)) tone(r(500, 700), 0.12, 'sine', 0.25, r(900, 1200)); },
    jump()   { if (gate('jump', 30)) tone(r(260, 340), 0.16, 'square', 0.08, r(600, 800)); },
    land()   { if (gate('land', 50)) tone(r(110, 140), 0.09, 'sine', 0.2, 60); },
    dash()   { if (gate('dash', 40)) noise(0.18, 0.18, 800, 1, 0, 3000); },
    hit(p = 1) {
      if (!gate('hit', 25)) return;
      noise(0.12, 0.35 * p, 2200, 0.6);
      tone(r(160, 220), 0.14, 'square', 0.18 * p, 70);
    },
    slam()   { noise(0.35, 0.5, 300, 0.7, 0, 80); tone(90, 0.3, 'sine', 0.4, 40); },
    ko()     {
      if (!gate('ko', 60)) return;
      tone(900, 0.5, 'sawtooth', 0.12, 120); noise(0.5, 0.4, 1500, 0.5, 0, 200);
      tone(1800, 0.08, 'sine', 0.15, null, 0.05);
    },
    meteorFall() { noise(0.9, 0.18, 3000, 2, 0, 400); },
    boom()   { noise(0.7, 0.7, 500, 0.5, 0, 60); tone(70, 0.6, 'sine', 0.6, 30); },
    coin()   { tone(988, 0.1, 'square', 0.15); tone(1319, 0.35, 'square', 0.15, null, 0.09); },
    bigCoin() {
      [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.25, 'square', 0.12, null, i * 0.07));
      noise(0.6, 0.15, 6000, 1, 0.3);
    },
    beep(hi) { tone(hi ? 1320 : 660, hi ? 0.4 : 0.12, 'square', 0.15); },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.13, null, i * 0.12));
      tone(1047, 0.8, 'sawtooth', 0.1, null, 0.5); tone(1319, 0.8, 'square', 0.08, null, 0.5);
    },
    boo()    { if (gate('boo', 80)) tone(r(300, 360), 0.35, 'triangle', 0.12, 180); },
    shield() { tone(600, 0.3, 'sine', 0.2, 1400); tone(900, 0.3, 'sine', 0.12, 2000, 0.05); },
    pop()    { if (gate('pop', 30)) tone(r(700, 900), 0.06, 'sine', 0.2, 300); },
    hype()   { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'sawtooth', 0.09, null, i * 0.05)); },
    // gibberish "voice": a few pitched blips per word, like cartoon mumble-talk
    voice(pitch = 1, syllables = 3, loud = false) {
      if (!gate('voice', 90)) return;
      const base = 260 * pitch;
      for (let i = 0; i < syllables; i++) {
        const f = base * (0.85 + Math.random() * 0.5) * (loud ? 1.2 : 1);
        tone(f, 0.07, loud ? 'square' : 'triangle', loud ? 0.07 : 0.09, f * (Math.random() < 0.5 ? 1.25 : 0.8), i * 0.075);
      }
    },
    crumble() { if (gate('crumble', 120)) noise(0.25, 0.15, 400, 1, 0, 150); },
  };
})();
