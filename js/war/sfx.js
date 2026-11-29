// VOIDFRONT sound: synthesized weapons, explosions, alarms, an ambient battle drone and a spoken announcer.
(function () {
  const cfg = BB.cfg;
  let ctx = null, master = null, noiseBuf = null, verb = null;
  const last = {};
  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = cfg.volume;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 6;
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // short synthetic room tail so explosions feel big
      verb = ctx.createConvolver();
      const ir = ctx.createBuffer(2, ctx.sampleRate * 1.6, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / x.length, 3); }
      verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.25; verb.connect(vg); vg.connect(master);
      drone();
    } catch (e) { ctx = null; }
  }
  init();
  const unlock = () => { init(); if (ctx && ctx.state === 'suspended') ctx.resume(); };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

  function out(node, wet) { node.connect(master); if (wet && verb) node.connect(verb); }
  function tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0, wet = false) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); out(g, wet); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol = 0.3, freq = 1200, q = 0.8, delay = 0, slideTo = null, type = 'bandpass', wet = false) {
    if (!ctx) return;
    const t = ctx.currentTime + delay, s = ctx.createBufferSource(); s.buffer = noiseBuf;
    s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); out(g, wet); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function gate(name, ms) { const n = performance.now(); if (last[name] && n - last[name] < ms) return false; last[name] = n; return true; }
  const r = (a, b) => a + Math.random() * (b - a);

  // low ominous bed under the whole war
  let droneGain = null;
  function drone() {
    droneGain = ctx.createGain(); droneGain.gain.value = 0.0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
    for (const f of [41.2, 41.6, 61.7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start(); }
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 120; lfo.connect(lg); lg.connect(lp.frequency); lfo.start();
    lp.connect(droneGain); droneGain.connect(master);
  }

  // announcer voice (text-to-speech). OBS's browser has the system voices on Windows.
  let voice = null;
  function pickVoice() {
    const vs = (window.speechSynthesis && speechSynthesis.getVoices()) || [];
    voice = vs.find(v => /David|Guy|Mark|Daniel|Male/i.test(v.name) && /^en/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  }
  if (window.speechSynthesis) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

  BB.wsfx = {
    setDrone(level) { if (droneGain && ctx) droneGain.gain.setTargetAtTime(level * 0.08, ctx.currentTime, 1.5); },
    shot(f, cls) {
      if (!gate('shot' + f + cls, cls === 'mg' ? 70 : 45)) return;
      if (f === 1) { tone(r(1500, 1900), 0.07, 'square', 0.035, r(300, 420)); noise(0.04, 0.05, 5000, 1); }
      else if (cls === 'turret') { noise(0.09, 0.11, 900, 0.7); tone(120, 0.08, 'square', 0.05, 60); }
      else { noise(0.06, f === 2 ? 0.12 : 0.1, f === 2 ? 1400 : 2400, 0.7); tone(r(180, 230), 0.05, 'square', 0.03, 90); }
    },
    sniper() { if (!gate('sniper', 120)) return; noise(0.25, 0.35, 3000, 0.5, 0, 400, 'bandpass', true); tone(900, 0.2, 'sawtooth', 0.06, 120); },
    rocket() { if (gate('rocket', 90)) noise(0.4, 0.12, 600, 1.2, 0, 2400); },
    toss() { if (gate('toss', 120)) tone(500, 0.12, 'triangle', 0.08, 900); },
    boom(s = 1) {
      if (!gate('boom', s > 1.2 ? 60 : 110)) return;
      noise(0.5 + s * 0.4, Math.min(0.9, 0.35 * s), 700, 0.5, 0, 60, 'lowpass', true);
      tone(70, 0.4 + s * 0.3, 'sine', Math.min(0.8, 0.4 * s), 28);
    },
    stomp() { if (gate('stomp', 200)) { tone(55, 0.25, 'sine', 0.45, 30); noise(0.12, 0.15, 300, 1); } },
    warp() { if (gate('warp', 140)) { tone(300, 0.35, 'sine', 0.07, 1400); tone(1200, 0.3, 'triangle', 0.03, 300, 0.05); } },
    enlist() { if (gate('enlist', 60)) { tone(660, 0.08, 'square', 0.06); tone(990, 0.12, 'square', 0.05, null, 0.07); } },
    click() { if (gate('click', 40)) tone(1800, 0.03, 'square', 0.04); },
    stim() { tone(200, 0.4, 'sawtooth', 0.08, 900); },
    shield() { tone(500, 0.35, 'sine', 0.12, 1500); tone(750, 0.35, 'sine', 0.08, 2200, 0.05); },
    capture() { [392, 523, 659].forEach((f, i) => tone(f, 0.5, 'sawtooth', 0.06, null, i * 0.09, true)); },
    lost() { [440, 349, 262].forEach((f, i) => tone(f, 0.45, 'sawtooth', 0.06, null, i * 0.1, true)); },
    radio() { if (!gate('radio', 300)) return; noise(0.05, 0.08, 2500, 2); tone(1400, 0.05, 'square', 0.04, null, 0.06); tone(1400, 0.05, 'square', 0.04, null, 0.14); },
    alarm() { for (let i = 0; i < 3; i++) { tone(700, 0.22, 'square', 0.06, null, i * 0.5); tone(520, 0.22, 'square', 0.06, null, i * 0.5 + 0.25); } },
    charge() { tone(120, 2.1, 'sawtooth', 0.09, 1600); noise(2.1, 0.06, 400, 3, 0, 5000); },
    beam(big) { noise(big ? 1.4 : 0.6, big ? 0.8 : 0.4, 900, 0.4, 0, 80, 'lowpass', true); tone(50, big ? 1.2 : 0.5, 'sine', 0.8, 25); tone(2400, 0.4, 'sawtooth', 0.05, 200); },
    pod() { tone(1800, 1.0, 'sine', 0.05, 300); noise(1.0, 0.1, 3000, 2, 0, 500); },
    capital() { tone(55, 4, 'sawtooth', 0.12, 50, 0, true); tone(82, 4, 'sawtooth', 0.08, 80, 0, true); noise(4, 0.12, 200, 0.6, 0, 400, 'lowpass'); },
    horn() { [196, 247, 294].forEach(f => tone(f, 1.6, 'sawtooth', 0.07, null, 0, true)); tone(98, 1.8, 'sawtooth', 0.09, null, 0, true); },
    victory() { [262, 330, 392, 523].forEach((f, i) => tone(f, 1.8 - i * 0.2, 'sawtooth', 0.06, null, i * 0.18, true)); tone(131, 2.2, 'sawtooth', 0.09, null, 0, true); },
    coin() { tone(880, 0.12, 'square', 0.08); tone(1320, 0.4, 'square', 0.08, null, 0.1); },
    bigCoin() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'square', 0.07, null, i * 0.07, true)); },
    say(text) {
      if (!cfg.voice || !window.speechSynthesis) return;
      try {
        if (speechSynthesis.pending || speechSynthesis.speaking) { if (!gate('sayq', 2500)) return; speechSynthesis.cancel(); }
        const u = new SpeechSynthesisUtterance(text);
        if (voice) u.voice = voice;
        u.rate = 0.95; u.pitch = 0.55; u.volume = Math.min(1, cfg.volume * 1.6);
        speechSynthesis.speak(u);
      } catch (e) {}
    },
  };
})();
