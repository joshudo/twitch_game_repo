// VOIDFRONT sound: a synthesized sound bank (every sound built from layered oscillators and filtered noise,
// pre-rendered once into buffers with several variations each), positional playback (stereo pan, distance
// muffling and reverb send based on where the camera is), and live layers: wind, distant battle, fires,
// tank engines, gunship rotors and the ominous drone. Plus the spoken announcer.
(function () {
  const cfg = BB.cfg;
  let ctx = null, master = null, verbIn = null, bank = {}, ready = false, droneGain = null, loops = {};
  const last = {}, voices = {};
  const vbuf = {}; let vLoaded = false, vBusy = 0;   // recorded announcer state (declared before init() runs)
  const R = (a, b) => a + Math.random() * (b - a);

  // ---------------- offline recipe kit ----------------
  // each recipe gets an OfflineAudioContext and an output node and schedules its layers at time 0
  function kit(o, out) {
    const sr = o.sampleRate;
    const nbuf = o.createBuffer(1, sr * 2, sr); const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const env = (g, t0, a, peak, dec, end = 0.0001) => { g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(end, t0 + a + dec); };
    return {
      noise(t0, dur, peak, type, f0, f1, q = 0.8, a = 0.002) {
        const s = o.createBufferSource(); s.buffer = nbuf; s.playbackRate.value = R(0.85, 1.15);
        const f = o.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t0); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
        const g = o.createGain(); env(g, t0, a, peak, dur);
        s.connect(f); f.connect(g); g.connect(out); s.start(t0, Math.random()); s.stop(t0 + a + dur + 0.05);
      },
      tone(t0, dur, peak, type, f0, f1, a = 0.003) {
        const s = o.createOscillator(); s.type = type; s.frequency.setValueAtTime(f0, t0); if (f1) s.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
        const g = o.createGain(); env(g, t0, a, peak, dur);
        s.connect(g); g.connect(out); s.start(t0); s.stop(t0 + a + dur + 0.05);
      },
      // grit: soft saturation for weapons and explosions
      drive(amount) { const ws = o.createWaveShaper(), c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * amount) / Math.tanh(amount); } ws.curve = c; return ws; },
      ticks(t0, dur, n, peak, f) { for (let i = 0; i < n; i++) { const t = t0 + Math.random() * dur; this.noise(t, R(0.008, 0.03), peak * R(0.3, 1), 'bandpass', f * R(0.6, 1.6), null, 2); } },
    };
  }
  const RECIPES = {
    // ---- small arms ----
    rifle_helios: [3, 0.45, (k) => { k.noise(0, 0.025, 1.0, 'highpass', 2500); k.noise(0, 0.09, 0.8, 'bandpass', 950, 500, 0.9); k.tone(0, 0.06, 0.6, 'sine', 140, 55); k.tone(0.001, 0.006, 0.25, 'square', 3200); k.noise(0.04, 0.3, 0.12, 'lowpass', 1400, 400); }],
    rifle_ashen: [3, 0.5, (k) => { k.noise(0, 0.03, 0.8, 'highpass', 1800); k.noise(0, 0.14, 1.0, 'lowpass', 900, 250); k.tone(0, 0.08, 0.8, 'sine', 100, 45); k.ticks(0.05, 0.12, 3, 0.15, 2500); k.noise(0.05, 0.35, 0.12, 'lowpass', 900, 300); }],
    plasma: [3, 0.35, (k) => { k.tone(0, 0.11, 0.35, 'sawtooth', R(1800, 2200), 260); k.tone(0, 0.08, 0.25, 'square', 900, 160); k.noise(0, 0.05, 0.5, 'bandpass', 5000, 2000, 1.5); k.ticks(0.01, 0.1, 6, 0.25, 6000); k.tone(0, 0.05, 0.5, 'sine', 180, 60); }],
    smg: [3, 0.3, (k) => { k.noise(0, 0.02, 0.8, 'highpass', 3000); k.noise(0, 0.06, 0.6, 'bandpass', 1400, 700); k.tone(0, 0.04, 0.4, 'sine', 160, 70); }],
    sniper: [2, 1.6, (k) => { k.noise(0, 0.03, 1.0, 'highpass', 2000); k.noise(0, 0.18, 1.0, 'lowpass', 1600, 300); k.tone(0, 0.2, 1.0, 'sine', 90, 30); k.noise(0.02, 1.1, 0.35, 'bandpass', 3000, 600, 0.6, 0.01); k.noise(0.35, 0.8, 0.12, 'lowpass', 700, 200); }],
    mg: [3, 0.28, (k) => { k.noise(0, 0.02, 0.9, 'highpass', 2200); k.noise(0, 0.07, 0.8, 'lowpass', 1100, 350); k.tone(0, 0.05, 0.6, 'sine', 120, 50); }],
    cannon: [2, 2.4, (k) => { k.noise(0, 0.04, 1.0, 'highpass', 1500); k.noise(0, 0.6, 1.0, 'lowpass', 600, 80, 0.7); k.tone(0, 0.7, 1.0, 'sine', 75, 28); k.tone(0, 0.25, 0.4, 'triangle', 160, 50); k.noise(0.1, 1.8, 0.25, 'lowpass', 400, 60, 0.5, 0.05); k.ticks(0.08, 0.3, 4, 0.2, 2200); }],
    rocket: [3, 1.2, (k) => { k.tone(0, 0.04, 0.6, 'sine', 300, 80); k.noise(0, 0.05, 0.7, 'highpass', 1800); k.noise(0.02, 0.9, 0.6, 'bandpass', 500, 2600, 1.2, 0.05); k.noise(0.05, 1.0, 0.3, 'lowpass', 800, 200, 0.7, 0.1); }],
    toss: [2, 0.4, (k) => { k.tone(0, 0.12, 0.25, 'sine', 2500); k.tone(0.01, 0.15, 0.2, 'sine', 3150); k.noise(0, 0.02, 0.3, 'highpass', 4000); }],
    // ---- hits ----
    hit_dirt: [4, 0.3, (k) => { k.noise(0, 0.07, 0.8, 'lowpass', 900, 200); k.tone(0, 0.04, 0.3, 'sine', 140, 70); k.ticks(0.01, 0.15, 3, 0.12, 3000); }],
    hit_metal: [4, 0.5, (k) => { const f = R(1500, 2400); k.tone(0, 0.3, 0.3, 'sine', f, f * 0.98); k.tone(0, 0.22, 0.18, 'sine', f * 1.47); k.noise(0, 0.03, 0.6, 'highpass', 3000); }],
    hit_flesh: [3, 0.25, (k) => { k.noise(0, 0.06, 0.7, 'lowpass', 600, 200); k.tone(0, 0.05, 0.4, 'sine', 110, 60); }],
    ricochet: [3, 0.6, (k) => { const f = R(2600, 3800); k.tone(0, 0.4, 0.22, 'sine', f, f * 0.45); k.noise(0, 0.02, 0.4, 'highpass', 4000); }],
    // ---- explosions ----
    boom_s: [3, 2.2, (k) => { k.noise(0, 0.03, 1.0, 'highpass', 1800); k.noise(0, 0.5, 1.0, 'lowpass', 1200, 120, 0.7); k.tone(0, 0.45, 0.9, 'sine', 90, 30); k.ticks(0.15, 0.6, 8, 0.2, 2500); k.noise(0.1, 1.5, 0.2, 'lowpass', 500, 80, 0.5, 0.05); }],
    boom_m: [3, 3.2, (k) => { k.noise(0, 0.04, 1.0, 'highpass', 1500); k.noise(0, 0.9, 1.0, 'lowpass', 900, 70, 0.7); k.tone(0, 0.8, 1.0, 'sine', 70, 24); k.tone(0, 0.3, 0.5, 'triangle', 140, 40); k.ticks(0.2, 1.0, 14, 0.25, 2200); k.noise(0.15, 2.5, 0.3, 'lowpass', 400, 50, 0.5, 0.1); }],
    boom_l: [2, 5.0, (k) => { k.noise(0, 0.05, 1.0, 'highpass', 1200); k.noise(0, 1.4, 1.0, 'lowpass', 700, 50, 0.7); k.tone(0, 1.4, 1.0, 'sine', 55, 18); k.tone(0, 0.5, 0.6, 'triangle', 110, 30); k.ticks(0.25, 1.8, 22, 0.25, 2000); k.noise(0.2, 4.0, 0.35, 'lowpass', 300, 40, 0.4, 0.2); k.noise(0.6, 3.0, 0.12, 'bandpass', 180, 80, 0.8, 0.3); }],
    plasma_blast: [3, 1.6, (k) => { k.tone(0, 0.3, 0.6, 'sawtooth', 1400, 80); k.noise(0, 0.05, 1.0, 'highpass', 3000); k.noise(0, 0.5, 0.7, 'lowpass', 1500, 150); k.tone(0, 0.4, 0.8, 'sine', 120, 35); k.ticks(0.02, 0.7, 18, 0.35, 6000); }],
    debris: [3, 1.2, (k) => { k.ticks(0, 1.0, 14, 0.4, 1800); k.ticks(0.1, 0.9, 8, 0.25, 3500); }],
    // ---- machines ----
    stomp: [3, 0.9, (k) => { k.tone(0, 0.35, 1.0, 'sine', 60, 28); k.noise(0, 0.15, 0.6, 'lowpass', 400, 100); k.tone(0.05, 0.25, 0.15, 'sawtooth', 220, 420); k.tone(0.12, 0.12, 0.25, 'square', 1800, 1700); k.ticks(0.05, 0.3, 4, 0.2, 900); }],
    warp: [2, 1.3, (k) => { [0, 4, 7, 12].forEach((s, i) => k.tone(i * 0.03, 0.9, 0.12, 'sine', 330 * Math.pow(2, s / 12), 660 * Math.pow(2, s / 12), 0.05)); k.noise(0, 0.9, 0.25, 'bandpass', 600, 6000, 2, 0.1); k.tone(0.7, 0.3, 0.3, 'sine', 120, 50); }],
    pod: [2, 2.0, (k) => { k.tone(0, 1.4, 0.25, 'sine', 2400, 350, 0.05); k.noise(0, 1.5, 0.4, 'bandpass', 3000, 400, 1, 0.3); k.noise(0.3, 1.2, 0.4, 'lowpass', 600, 200, 0.7, 0.4); }],
    charge: [1, 2.6, (k) => { k.tone(0, 2.3, 0.18, 'sawtooth', 110, 1800, 0.4); k.tone(0, 2.3, 0.12, 'square', 55, 900, 0.4); k.noise(0, 2.3, 0.18, 'bandpass', 300, 7000, 3, 0.5); for (let i = 0; i < 8; i++) k.tone(i * 0.28, 0.12, 0.08, 'sine', 800 + i * 220); }],
    beam: [2, 4.0, (k) => { k.noise(0, 0.05, 1.0, 'highpass', 1000); k.noise(0, 1.6, 1.0, 'lowpass', 1200, 60, 0.6); k.tone(0, 1.8, 1.0, 'sine', 50, 18); k.tone(0, 1.0, 0.35, 'sawtooth', 2400, 120); k.noise(0.1, 2.8, 0.35, 'bandpass', 4000, 800, 1, 0.05); k.ticks(0.2, 2.0, 20, 0.25, 2500); }],
    capital: [1, 6.0, (k) => { [41, 55, 82].forEach(f => k.tone(0, 5.5, 0.35, 'sawtooth', f, f * 0.98, 1.2)); k.noise(0, 5.5, 0.35, 'lowpass', 220, 120, 0.6, 1.5); k.tone(0, 5.5, 0.15, 'sine', 27, 26, 1.0); }],
    // ---- UI, comms, stingers ----
    radio: [3, 0.5, (k) => { k.noise(0, 0.07, 0.4, 'bandpass', 2400, 1800, 3); k.tone(0.08, 0.05, 0.12, 'square', 1450); k.tone(0.16, 0.05, 0.12, 'square', 1450); k.noise(0.25, 0.12, 0.25, 'bandpass', 2000, 3500, 4); }],
    click: [2, 0.1, (k) => { k.tone(0, 0.03, 0.2, 'square', 1900); k.noise(0, 0.01, 0.2, 'highpass', 5000); }],
    enlist: [2, 0.5, (k) => { k.tone(0, 0.08, 0.2, 'square', 660); k.tone(0.07, 0.14, 0.2, 'square', 990); k.noise(0, 0.04, 0.15, 'bandpass', 2400, null, 3); }],
    stim: [2, 0.9, (k) => { k.tone(0, 0.1, 0.8, 'sine', 70, 45); k.tone(0.18, 0.1, 0.6, 'sine', 70, 45); k.tone(0, 0.5, 0.15, 'sawtooth', 200, 900); k.noise(0, 0.4, 0.2, 'bandpass', 800, 3000, 2); }],
    shield: [2, 0.9, (k) => { k.tone(0, 0.6, 0.18, 'sine', 500, 1500); k.tone(0.04, 0.6, 0.12, 'sine', 750, 2200); k.tone(0.08, 0.5, 0.08, 'triangle', 1500, 3000); k.noise(0, 0.5, 0.12, 'bandpass', 4000, 8000, 3); }],
    capture: [1, 2.2, (k) => { [392, 523, 659, 784].forEach((f, i) => { k.tone(i * 0.09, 1.4, 0.13, 'sawtooth', f, null, 0.02); k.tone(i * 0.09, 1.4, 0.08, 'sine', f * 2); }); k.noise(0, 0.6, 0.1, 'bandpass', 5000, 9000, 2); }],
    lost: [1, 2.0, (k) => { [440, 349, 262, 196].forEach((f, i) => k.tone(i * 0.1, 1.2, 0.13, 'sawtooth', f, f * 0.97, 0.02)); k.tone(0, 1.2, 0.2, 'sine', 65, 45); }],
    alarm: [1, 2.2, (k) => { for (let i = 0; i < 3; i++) { k.tone(i * 0.6, 0.28, 0.16, 'square', 720, 700, 0.01); k.tone(i * 0.6 + 0.3, 0.28, 0.16, 'square', 540, 520, 0.01); } }],
    horn: [1, 3.0, (k) => { [98, 147, 196, 247, 294].forEach((f, i) => k.tone(0, 2.4, i ? 0.12 : 0.2, 'sawtooth', f, null, 0.25)); k.noise(0, 2.4, 0.12, 'lowpass', 400, null, 0.5, 0.3); k.tone(0, 2.6, 0.3, 'sine', 49, null, 0.3); }],
    victory: [1, 4.0, (k) => { [[262, 0], [330, 0.2], [392, 0.4], [523, 0.6], [659, 0.9]].forEach(([f, t]) => { k.tone(t, 2.6 - t, 0.12, 'sawtooth', f, null, 0.03); k.tone(t, 2.6 - t, 0.08, 'square', f / 2, null, 0.03); }); k.tone(0, 3.2, 0.3, 'sine', 65, null, 0.2); k.noise(0.9, 2.2, 0.08, 'bandpass', 6000, 9000, 1, 0.1); }],
    coin: [2, 1.2, (k) => { k.tone(0, 0.15, 0.15, 'square', 880); k.tone(0.1, 0.7, 0.15, 'square', 1320); k.tone(0.1, 0.9, 0.08, 'sine', 2640); k.noise(0.1, 0.6, 0.06, 'bandpass', 8000, null, 2); }],
    bigCoin: [1, 2.2, (k) => { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => { k.tone(i * 0.07, 1.2, 0.1, 'square', f); k.tone(i * 0.07, 1.4, 0.06, 'sine', f * 2); }); k.noise(0.3, 1.4, 0.12, 'bandpass', 7000, 10000, 1); k.tone(0, 1.5, 0.25, 'sine', 65); }],
  };
  // long seamless loops for the live layers
  const LOOPS = {
    wind: [6, (k) => { k.noise(0, 6, 0.6, 'lowpass', 300, 600, 0.5, 2); k.noise(2, 4, 0.4, 'bandpass', 700, 300, 1.5, 1.5); }],
    fire: [4, (k) => { k.noise(0, 4, 0.35, 'lowpass', 500, 400, 0.5, 0.5); k.ticks(0, 3.8, 60, 0.5, 2500); k.ticks(0, 3.8, 25, 0.35, 900); }],
    engine: [2, (k) => { for (let i = 0; i < 2; i++) { k.tone(i, 1.1, 0.4, 'sawtooth', 38, 39, 0.05); k.tone(i, 1.1, 0.3, 'sawtooth', 57, 58, 0.05); } k.noise(0, 2, 0.5, 'lowpass', 180, 220, 0.8, 0.1); k.ticks(0, 1.9, 30, 0.15, 400); }],
    rotor: [2, (k) => { for (let i = 0; i < 24; i++) k.noise(i / 12, 0.05, 0.6, 'lowpass', 250, 120, 0.8, 0.01); k.tone(0, 2, 0.15, 'sawtooth', 220, 225, 0.1); k.tone(0, 2, 0.1, 'sine', 880, 870, 0.1); }],
  };

  async function renderBuffer(dur, fn, fade) {
    const sr = 44100, o = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    const k = kit(o, o.destination); fn(k);
    const buf = await o.startRendering();
    if (fade) { const d = buf.getChannelData(0), n = Math.min(2000, d.length >> 3); for (let i = 0; i < n; i++) { const w = i / n; d[i] *= w; d[d.length - 1 - i] *= w; } }
    return buf;
  }
  async function buildBank() {
    const jobs = [];
    for (const [name, [variants, dur, fn]] of Object.entries(RECIPES)) { bank[name] = []; for (let v = 0; v < variants; v++) jobs.push(renderBuffer(dur, fn).then(b => bank[name].push(b))); }
    for (const [name, [dur, fn]] of Object.entries(LOOPS)) jobs.push(renderBuffer(dur, fn, true).then(b => { bank['loop_' + name] = [b]; }));
    await Promise.all(jobs);
    // level the bank: nothing clips, and the quiet texture layers are lifted to a usable level
    const LIFT = { debris: 0.6, radio: 0.45, loop_wind: 0.5, loop_fire: 0.6, loop_rotor: 0.5 };
    for (const [name, arr] of Object.entries(bank)) for (const buf of arr) {
      const d = buf.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
      const target = LIFT[name] || (pk > 0.95 ? 0.95 : pk);
      if (pk > 0 && target !== pk) { const k = target / pk; for (let i = 0; i < d.length; i++) d[i] *= k; }
    }
    ready = true;
    startLoops();
  }

  // ---------------- graph ----------------
  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = cfg.volume;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
      master.connect(comp); comp.connect(ctx.destination);
      // outdoor reverb: stereo, early slap off the terrain, long diffuse tail
      const verb = ctx.createConvolver(), len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < len; i++) { const t = i / len; x[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 2.6) * (i < ctx.sampleRate * 0.09 ? 0.25 : 1); }
        for (const ms of [35, 62, 110]) { const p = Math.floor(ctx.sampleRate * ms / 1000) + c * 37; x[p] += 0.5; } }
      verb.buffer = ir; verbIn = ctx.createGain(); const vOut = ctx.createGain(); vOut.gain.value = 0.32;
      verbIn.connect(verb); verb.connect(vOut); vOut.connect(master);
      drone();
      buildBank();
      loadVoice();
    } catch (e) { ctx = null; }
  }
  init();
  const unlock = () => { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

  // where a world position sits relative to the camera: pan, loudness, muffling, reverb amount
  function place(x, y) {
    const cam = BB.cam, W = BB.world;
    if (x == null || !cam || !W) return { pan: 0, gain: 1, lp: 20000, wet: 0.2 };
    const [sx, sy] = cam.toScreen(W.SX(x), W.SY(y));
    const dx = (sx - 960) / 960, dy = (sy - 540) / 540, d = Math.hypot(dx, dy);
    const zoom = Math.max(0.35, Math.min(1, cam.z / 1.1));
    const far = Math.max(0, d - 0.75);
    return { pan: Math.max(-0.9, Math.min(0.9, dx * 0.8)), gain: zoom / (1 + far * 2.2), lp: Math.max(500, 20000 / (1 + far * 5 + (1 - zoom) * 2)), wet: Math.min(0.85, 0.14 + far * 0.35 + (1 - zoom) * 0.3) };
  }
  // play a bank sound with variation; voice-limited so a 60-trooper firefight stays readable
  function play(name, o = {}) {
    if (!ctx || !ready || !bank[name] || !bank[name].length) return;
    const limit = o.limit || 6, now = ctx.currentTime;
    voices[name] = (voices[name] || []).filter(t => t > now);
    if (voices[name].length >= limit) return;
    const p = place(o.x, o.y), gain = (o.gain || 1) * p.gain;
    if (gain < 0.02) return;
    const buf = bank[name][(Math.random() * bank[name].length) | 0];
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = (o.rate || 1) * R(0.93, 1.07);
    const g = ctx.createGain(); g.gain.value = gain;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.min(p.lp, o.lp || 20000);
    const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.connect(f); f.connect(g);
    if (pn) { pn.pan.value = p.pan; g.connect(pn); pn.connect(master); } else g.connect(master);
    const send = ctx.createGain(); send.gain.value = (o.wet != null ? o.wet : p.wet) * gain; g.connect(send); send.connect(verbIn);
    s.start(now + (o.delay || 0));
    voices[name].push(now + (o.delay || 0) + buf.duration / s.playbackRate.value * 0.6);
  }
  function gate(name, ms) { const n = performance.now(); if (last[name] && n - last[name] < ms) return false; last[name] = n; return true; }

  // ---------------- live layers ----------------
  function loop(name, gain0 = 0) {
    const s = ctx.createBufferSource(); s.buffer = bank['loop_' + name][0]; s.loop = true;
    const g = ctx.createGain(); g.gain.value = gain0; const pn = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.connect(g); if (pn) { g.connect(pn); pn.connect(master); } else g.connect(master);
    s.start(0, Math.random() * s.buffer.duration);
    return loops[name] = { g, pn };
  }
  function startLoops() { for (const n of Object.keys(LOOPS)) loop(n); }
  function setLoop(name, gain, pan = 0) {
    const L = loops[name]; if (!L) return;
    L.g.gain.setTargetAtTime(gain, ctx.currentTime, 0.25); if (L.pn) L.pn.pan.setTargetAtTime(pan, ctx.currentTime, 0.3);
  }
  function drone() {
    droneGain = ctx.createGain(); droneGain.gain.value = 0.0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    for (const f of [41.2, 41.6, 61.7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    lp.connect(droneGain); droneGain.connect(master);
  }
  // called every frame from the game loop: mix the live layers for what the camera is looking at
  let distT = 0;
  function update(dt) {
    if (!ctx || !ready) return;
    const G = BB.war, cam = BB.cam, W = BB.world, fx = BB.wfx;
    if (!G || !cam) return;
    const war = G.state === 'war';
    setLoop('wind', 0.10 + (1 - Math.min(1, cam.z)) * 0.08);
    // loudest burning fire near the camera
    let fireG = 0, fireP = 0;
    for (const f of (fx && fx.fires) || []) { const p = place(f.x, f.y); if (p.gain * 0.5 > fireG) { fireG = p.gain * 0.5 * Math.min(1, f.t / 2); fireP = p.pan; } }
    for (const d of (G.cont && G.cont.decor) || []) if (d.type === 'barrels') { const p = place(d.x, d.y); if (p.gain * 0.18 > fireG) { fireG = p.gain * 0.18; fireP = p.pan; } }
    setLoop('fire', fireG, fireP);
    // nearest tank and gunship
    let eng = 0, engP = 0, rot = 0, rotP = 0;
    for (const u of G.units) {
      if (!u.alive) continue;
      if (u.kind === 'tank' || u.kind === 'walker') { const p = place(u.x, u.y), v = p.gain * (u.moving ? 0.5 : 0.25); if (v > eng) { eng = v; engP = p.pan; } }
      else if (u.kind === 'air') { const p = place(u.x, u.y), v = p.gain * 0.4; if (v > rot) { rot = v; rotP = p.pan; } }
    }
    setLoop('engine', war ? eng : 0, engP); setLoop('rotor', war ? rot : 0, rotP);
    // distant battle: when fighting rages off-screen, hear it as muffled gunfire and booms from that side
    distT -= dt;
    if (war && distT <= 0 && G.heat) {
      distT = R(0.15, 0.5);
      let best = -1, bh = 3;
      for (let i = 0; i < G.heat.length; i++) if (G.heat[i] > bh && Math.random() < 0.15) { bh = G.heat[i]; best = i; }
      if (best >= 0) {
        const x = (best % G.HCOLS + 0.5) * G.CELL, y = (Math.floor(best / G.HCOLS) + 0.5) * G.CELL, p = place(x, y);
        if (p.gain < 0.7) {
          const n = 1 + ((Math.random() * 4) | 0), kind = Math.random() < 0.15 ? 'boom_m' : Math.random() < 0.5 ? 'rifle_helios' : 'mg';
          for (let i = 0; i < n; i++) play(kind, { x, y, gain: kind.startsWith('boom') ? 0.6 : 0.35, delay: i * R(0.06, 0.12), lp: 1400, wet: 0.7, limit: 8 });
        }
      }
    }
  }

  // ---------------- VOIDFRONT Command: the recorded announcer ----------------
  // Clips come from js/war/voicebank.js (tools/voice/make_voice.ps1). A line is a list of clip keys stitched
  // back to back, e.g. ['f_helios', 'has_secured', 'base_breaker_yard']; the battle ducks while it speaks.
  const TAIL = 0.5;   // each clip ends in ~0.5 s of echo and padding the next one may overlap

  function loadVoice() {
    if (vLoaded || !ctx || !BB.voiceBank) return; vLoaded = true;
    for (const [k, b64] of Object.entries(BB.voiceBank)) {
      try {
        const bin = atob(b64), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
        const p = ctx.decodeAudioData(a.buffer, b => { vbuf[k] = b; }, () => {});
        if (p && p.catch) p.catch(() => {});
      } catch (e) {}
    }
  }
  function speakClips(keys, urgent) {
    if (!ctx || !keys.every(k => vbuf[k])) return false;
    const now = ctx.currentTime;
    if (vBusy - now > (urgent ? 4 : 1.5)) return true;      // already a backlog: drop this line rather than lag behind the action
    let t = Math.max(now + 0.12, vBusy + 0.15);
    const out = ctx.createGain(); out.gain.value = Math.min(1.4, cfg.volume * 1.7); out.connect(ctx.destination);
    play('radio', { gain: 0.35, wet: 0, delay: Math.max(0, t - now - 0.12) });
    const start = t;
    keys.forEach((k, i) => {
      const s = ctx.createBufferSource(); s.buffer = vbuf[k]; s.connect(out); s.start(t);
      t += vbuf[k].duration - (i < keys.length - 1 ? TAIL : 0);
    });
    vBusy = t - TAIL * 0.6;
    // duck the battle under the voice
    master.gain.setTargetAtTime(cfg.volume * 0.4, start - 0.05, 0.06);
    master.gain.setTargetAtTime(cfg.volume, vBusy, 0.35);
    play('click', { gain: 0.3, wet: 0, delay: Math.max(0, vBusy - now) });
    return true;
  }

  // fallback when a line has no recording: the computer's text-to-speech voice, framed by a radio squelch
  let voice = null;
  function pickVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    voice = vs.find(v => /David|Guy|Mark|Daniel|Male/i.test(v.name) && /^en/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  const shotName = (f, cls) => cls === 'sniper' ? 'sniper' : cls === 'mg' || cls === 'turret' ? 'mg' : cls === 'medic' ? 'smg' : f === 1 ? 'plasma' : f === 2 ? 'rifle_ashen' : 'rifle_helios';
  BB.wsfx = {
    update,
    setDrone(level) { if (droneGain && ctx) droneGain.gain.setTargetAtTime(level * 0.06, ctx.currentTime, 1.5); },
    shot(f, cls, x, y) { play(shotName(f, cls), { x, y, gain: cls === 'turret' ? 0.55 : 0.42, limit: 10 }); },
    sniper(x, y) { play('sniper', { x, y, gain: 0.8, limit: 3 }); },
    cannon(x, y) { play('cannon', { x, y, gain: 0.9, limit: 3 }); },
    rocket(x, y) { play('rocket', { x, y, gain: 0.5, limit: 4 }); },
    toss(x, y) { play('toss', { x, y, gain: 0.5, limit: 3 }); },
    impact(x, y, kind) { play(kind === 'metal' ? 'hit_metal' : kind === 'flesh' ? 'hit_flesh' : 'hit_dirt', { x, y, gain: kind === 'metal' ? 0.25 : 0.35, limit: 6 }); if (kind === 'dirt' && Math.random() < 0.08) play('ricochet', { x, y, gain: 0.25, limit: 2 }); },
    boom(s = 1, x, y) {
      const name = s >= 1.6 ? 'boom_l' : s >= 0.95 ? 'boom_m' : 'boom_s';
      play(name, { x, y, gain: Math.min(1, 0.55 + s * 0.25), limit: name === 'boom_l' ? 3 : 5 });
      if (s >= 0.9) play('debris', { x, y, gain: 0.35, delay: 0.25, limit: 3 });
    },
    plasmaBlast(x, y) { play('plasma_blast', { x, y, gain: 0.7, limit: 4 }); },
    stomp(x, y) { if (gate('stomp', 180)) play('stomp', { x, y, gain: 0.8, limit: 4 }); },
    warp(x, y) { play('warp', { x, y, gain: 0.35, limit: 3 }); },
    enlist() { if (gate('enlist', 60)) play('enlist', { gain: 0.5, wet: 0.05 }); },
    click() { if (gate('click', 40)) play('click', { gain: 0.4, wet: 0 }); },
    stim(x, y) { play('stim', { x, y, gain: 0.5 }); },
    shield(x, y) { play('shield', { x, y, gain: 0.5 }); },
    capture() { play('capture', { gain: 0.7, wet: 0.25, limit: 2 }); },
    lost() { play('lost', { gain: 0.7, wet: 0.25, limit: 2 }); },
    radio() { if (gate('radio', 300)) play('radio', { gain: 0.45, wet: 0.05 }); },
    alarm() { play('alarm', { gain: 0.55, wet: 0.3, limit: 1 }); },
    charge(x, y) { play('charge', { x, y, gain: 0.8, limit: 2 }); },
    beam(big, x, y) { play('beam', { x, y, gain: big ? 1 : 0.5, rate: big ? 1 : 1.4, limit: 3 }); },
    pod(x, y) { play('pod', { x, y, gain: 0.6, limit: 3 }); },
    capital() { play('capital', { gain: 0.9, wet: 0.4, limit: 1 }); },
    horn() { play('horn', { gain: 0.8, wet: 0.4, limit: 1 }); },
    victory() { play('victory', { gain: 0.8, wet: 0.35, limit: 1 }); },
    coin() { play('coin', { gain: 0.6, wet: 0.2 }); },
    bigCoin() { play('bigCoin', { gain: 0.7, wet: 0.3 }); },
    say(text, keys, urgent) {
      if (!cfg.voice) return;
      if (keys && speakClips(keys, urgent)) return;
      if (!text || !window.speechSynthesis) return;
      try {
        if (speechSynthesis.pending || speechSynthesis.speaking) { if (!gate('sayq', 2500)) return; speechSynthesis.cancel(); }
        play('radio', { gain: 0.4, wet: 0.05 });
        const u = new SpeechSynthesisUtterance(text);
        if (voice) u.voice = voice;
        u.rate = 0.95; u.pitch = 0.55; u.volume = Math.min(1, cfg.volume * 1.6);
        speechSynthesis.speak(u);
      } catch (e) {}
    },
    _bank: () => bank, _ready: () => ready, _place: place, _voice: () => vbuf,
  };
})();
