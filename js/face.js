// Personality: cartoon emotions, arms, jelly bodies, speech bubbles and voice blips.
// Every blob has a persona (cheery / grumpy / nervous / cocky) and an emotion picked
// each frame from what's happening to it, plus short "forced" reactions from game events.
(function () {
  const fx = BB.fx, cfg = BB.cfg;
  const INK = '#1a1030';
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[(Math.random() * a.length) | 0];

  // ---------------- emotion table ----------------
  // eyes: normal pin swirl heart star x half sleepy happy cry angry squeeze
  // mouth: smile frown wavy smirk grin scream teeth o tongue
  // arms: idle flail up punch cover cross droop belly
  const EMO = {
    happy:    { eyes: 'normal', brow: [0, 0],     mouth: 'smile', arms: 'idle' },
    grumpy:   { eyes: 'half',   brow: [0.5, 0],   mouth: 'frown', arms: 'cross' },
    nervous:  { eyes: 'normal', brow: [-0.6, 0.1], mouth: 'wavy', arms: 'idle', fx: ['sweat'] },
    cocky:    { eyes: 'half',   brow: [0, 0, 1],  mouth: 'smirk', arms: 'cross' },
    angry:    { eyes: 'angry',  brow: [1, -0.1],  mouth: 'teeth', arms: 'punch', fx: ['vein'] },
    rage:     { eyes: 'angry',  brow: [1.2, -0.15], mouth: 'teeth', arms: 'punch', fx: ['vein', 'steam'], shake: 2 },
    shock:    { eyes: 'pin',    brow: [-0.3, 0.5], mouth: 'scream', arms: 'up', pop: true },
    hurt:     { eyes: 'squeeze', brow: [-0.8, 0.1], mouth: 'scream', arms: 'flail' },
    dizzy:    { eyes: 'swirl',  brow: [-0.4, 0.1], mouth: 'tongue', arms: 'droop', fx: ['stars'] },
    panic:    { eyes: 'pin',    brow: [-1, 0.4],  mouth: 'scream', arms: 'flail', fx: ['sweat'], shake: 2.5 },
    scared:   { eyes: 'pin',    brow: [-1, 0.3],  mouth: 'wavy', arms: 'cover', fx: ['sweat'], shake: 1.2 },
    smug:     { eyes: 'half',   brow: [0, 0, 1],  mouth: 'smirk', arms: 'cross', fx: ['sparkle'] },
    laugh:    { eyes: 'happy',  brow: [-0.3, 0.3], mouth: 'grin', arms: 'belly', shake: 1.5, bounce: 14 },
    love:     { eyes: 'heart',  brow: [-0.3, 0.2], mouth: 'grin', arms: 'up', fx: ['hearts', 'blush'] },
    ecstatic: { eyes: 'star',   brow: [-0.3, 0.4], mouth: 'grin', arms: 'up', fx: ['sparkle', 'blush'], bounce: 9 },
    sad:      { eyes: 'cry',    brow: [-1, 0.2],  mouth: 'wail', arms: 'droop', fx: ['tears'] },
    sleepy:   { eyes: 'sleepy', brow: [0, -0.1],  mouth: 'o', arms: 'droop', fx: ['zzz'] },
    determined: { eyes: 'angry', brow: [0.7, 0],  mouth: 'smirk', arms: 'punch' },
  };
  const PERSONAS = ['cheery', 'grumpy', 'nervous', 'cocky'];
  const BASE = { cheery: 'happy', grumpy: 'grumpy', nervous: 'nervous', cocky: 'cocky' };
  const PITCH = { cheery: 1.25, grumpy: 0.75, nervous: 1.45, cocky: 0.95 };

  // ---------------- phrases (original lines) ----------------
  const LINES = {
    join: ['HI HI HI!', "I'm ready!", "Let me at 'em!", 'Ooh, a floor!', 'Wheee!', 'Did I miss it?!'],
    hit: ['OOF!', 'HEY!', 'RUDE!', 'Ow ow ow!', 'Ack!', 'My jelly!'],
    bighit: ['MY BEAN!', 'WAAAH!', 'YEEOWCH!', 'NOT THE FACE!', 'I SAW MY LIFE!', 'MOMMY!'],
    fall: ['NOOOOO!', 'AAAAAAAA!', 'TELL MY MOM...!', 'I REGRET NOTHIIING!', 'WHY IS IT DARK?!', 'WORTH IT!', 'BYE FOREVEEER!'],
    smug: ['Get bonked!', 'Too easy~', 'Bye bye!', 'Squish!', 'Next!', 'Yoink!', 'Sit down.'],
    laugh: ['HAHAHA!', 'Hehehe!', 'LOL!', 'Pfft!', 'BAHAHA!'],
    scared: ['Uh oh.', 'Nope nope nope!', 'FLOOR?! FLOOR?!', 'I want my mom!', 'Is that a METEOR?!'],
    dash: ['HIYAA!', 'Charge!', 'Boing!', 'YAH!', 'Coming thru!'],
    slam: ['BELLY FLOP!', 'Incoming!', 'CANNONBALL!'],
    revive: ["I'M BACK, BABY!", 'Thank youuu!', 'I LIVE!', 'Second chance!'],
    giant: ['I AM HUGE!', 'FEE FI FO BLOB!', 'Look how big I am!'],
    win: ["I'M THE BEST!", 'Victory jiggle!', 'CHAMPION!', 'Did you see that?!', 'GG EZ!'],
    ghost: ['Boo hoo...', "I'll haunt you!", 'Not fair...', 'I was so young...', 'Avenge me!'],
    showdown: ["It's you and me.", 'Bring it!', 'Last one standing!'],
    brawl: ['LETS GO!', 'Bring it!', 'Fight fight fight!', 'For glory!'],
    crumble: ['The floor!!', 'Not the tiles!', 'Run!!'],
  };

  let bubblesActive = 0;

  function init(b) {
    if (b.face) return b.face;
    let h = 0; for (const c of b.user) h = (h * 33 + c.charCodeAt(0)) >>> 0;
    const persona = PERSONAS[h % PERSONAS.length];
    return (b.face = {
      persona, emo: BASE[persona], forced: null, forcedT: 0, popT: 0, jelly: 0.3, phase: (h % 1000) / 100,
      saidT: -99, bubble: null, panicked: false, lookX: 0, lookY: 0, glanceT: rand(1, 4), glance: 0,
    });
  }

  // ---------------- reactions & speech ----------------
  function react(b, emo, dur = 1, opts = {}) {
    const f = init(b);
    f.forced = emo; f.forcedT = dur;
    if (opts.pop || EMO[emo].pop) f.popT = 0.6;
    f.jelly = Math.max(f.jelly, opts.jelly ?? 0.18);
  }

  function say(b, kind, chance = 1, force = false) {
    if (!cfg.bubbles || Math.random() > chance) return;
    const f = init(b), G = BB.game;
    if (!force && (G.now - f.saidT < 2.2 || bubblesActive >= 9)) return;
    if (f.bubble && f.bubble.kind === 'chat' && !force) return; // don't stomp on real chat
    f.saidT = G.now;
    const text = pick(LINES[kind]);
    const loud = /[A-Z]{3}/.test(text) || text.endsWith('!');
    f.bubble = { text, kind: loud ? 'shout' : 'say', t: 0, dur: 1.8 };
    BB.sfx.voice(PITCH[f.persona] * (b.giantT > 0 ? 0.6 : 1), Math.min(6, 2 + text.length / 5), loud);
  }

  // say a specific line (dynamic text, e.g. a grudge callout)
  function sayText(b, text, force = false) {
    if (!cfg.bubbles) return;
    const f = init(b), G = BB.game;
    if (!force && (G.now - f.saidT < 1.5 || bubblesActive >= 9)) return;
    f.saidT = G.now;
    f.bubble = { text, kind: /!$/.test(text) ? 'shout' : 'say', t: 0, dur: 2 };
    BB.sfx.voice(PITCH[f.persona], Math.min(6, 2 + text.length / 5), /!$/.test(text));
  }

  // real chat messages from the player appear as speech
  function chat(b, text, msgId) {
    if (!cfg.bubbles) return;
    const f = init(b);
    let s = text.replace(/\s+/g, ' ').trim();
    if (!s) return;
    if (s.length > 42) s = s.slice(0, 41) + '…';
    f.bubble = { text: s, kind: 'chat', t: 0, dur: 4.5, msgId };
    f.saidT = BB.game.now;
    BB.sfx.voice(PITCH[f.persona], Math.min(7, 2 + s.length / 6), false);
    // chat mood leaks into the face
    const low = s.toLowerCase();
    if (/\b(lol|lmao|haha+|kekw|lul|xd)\b/.test(low)) react(b, 'laugh', 1.4);
    else if (/<3|love|ty|thank/.test(low)) react(b, 'love', 1.4);
    else if (/\b(gg|pog|poggers|lets go|let's go|yay|ez)\b/.test(low)) react(b, 'ecstatic', 1.2);
    else if (/\b(no+|why|sad|rip|f)\b/.test(low)) react(b, 'sad', 1.4);
    else if (/[A-Z]{4,}/.test(s)) react(b, 'angry', 1);
  }
  function clearMsg(msgId) { for (const b of BB.game.blobs) if (b.face && b.face.bubble && b.face.bubble.msgId === msgId) b.face.bubble = null; }
  function clearUser(user) { const b = BB.game.byUser.get(user); if (b && b.face) b.face.bubble = null; }

  // ---------------- per-frame emotion ----------------
  function update(b, dt) {
    const f = init(b), G = BB.game;
    f.forcedT -= dt; if (f.forcedT <= 0) f.forced = null;
    f.popT = Math.max(0, f.popT - dt);
    f.jelly = Math.max(0, f.jelly - dt * 1.2);
    f.glanceT -= dt; if (f.glanceT < 0) { f.glanceT = rand(1.2, 4); f.glance = rand(-1, 1); }
    if (f.bubble) { f.bubble.t += dt; if (f.bubble.t > f.bubble.dur) f.bubble = null; }

    let e;
    if (!b.alive) e = b.ghost ? 'sad' : 'panic';
    else if (G.state === 'victory' && b === G.winner) e = 'ecstatic';
    else {
      const overVoid = !G.tileAt(b.x, b.y);
      const falling = overVoid && b.z < -5;
      if (falling && !f.panicked) { f.panicked = true; say(b, 'fall', 0.8, true); }
      if (!overVoid && b.onGround) f.panicked = false;
      if (f.forced) e = f.forced;
      else if (falling || (overVoid && !b.onGround && b.vz < 0)) e = 'panic';
      else if (b.hitstunT > 0) e = b.hurtT > 0.2 ? 'hurt' : 'dizzy';
      else if (b.attackT > 0 || b.slamming) e = b.dmg > 110 ? 'rage' : 'angry';
      else {
        const t = G.tileAt(b.x, b.y);
        let danger = t && t.warnT > 0;
        if (!danger) for (const m of G.meteors) if (Math.hypot(m.x - b.x, m.y - b.y) < 170) { danger = true; break; }
        if (danger) { e = 'scared'; say(b, G.meteors.length ? 'scared' : 'crumble', 0.012); }
        else if (!b.isBot && G.now - b.lastCmdT > 25 && G.state !== 'lobby') e = 'sleepy';
        else if (b.dmg > 100) e = 'nervous';
        else if (G.state === 'countdown' || b.stance === 'attack' || b.stance === 'target') e = 'determined';
        else e = BASE[f.persona];
      }
    }
    f.emo = e;
  }

  // ---------------- drawing ----------------
  // body jelly outline (wobbles on impact, breathes at rest)
  function bodyPath(g, b, r, ghost) {
    const f = b.face, t = fx.time, j = f ? f.jelly : 0;
    g.beginPath();
    if (ghost) {
      g.arc(0, 0, r, Math.PI, 0);
      const wv = Math.sin(t * 6 + (f ? f.phase : 0)) * r * 0.08;
      for (let i = 0; i <= 4; i++) g.lineTo(r - i * r / 2, r + (i % 2 ? -r * 0.25 : r * 0.15) + wv * (i % 2 ? 1 : -1));
      g.closePath(); return;
    }
    const ph = f ? f.phase : 0;
    const seg = r > 60 ? 72 : 24; // smooth outline for big art, cheap for in-game sizes
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * TAU;
      const rad = r * (1 + j * 0.35 * Math.sin(a * 3 + t * 22 + ph) + 0.018 * Math.sin(a * 2 + t * 3 + ph));
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
  }

  function arm(g, sx, sy, hx, hy, r, color) {
    const w = Math.max(3, r * 0.17);
    g.lineCap = 'round';
    g.strokeStyle = INK; g.lineWidth = w + 5;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + hx) / 2, (sy + hy) / 2 + r * 0.12, hx, hy); g.stroke();
    g.strokeStyle = color; g.lineWidth = w;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + hx) / 2, (sy + hy) / 2 + r * 0.12, hx, hy); g.stroke();
    g.fillStyle = color; g.strokeStyle = INK; g.lineWidth = 2.5;
    g.beginPath(); g.arc(hx, hy, r * 0.17, 0, TAU); g.fill(); g.stroke();
  }

  function arms(g, b, r, pose, color, front) {
    const t = fx.time, f = b.face, ph = f.phase;
    const L = r * 0.62;
    for (const s of [-1, 1]) {
      const sx = s * r * 0.86, sy = r * 0.12;
      let hx, hy, inFront = false;
      if (pose === 'flail') {
        // angle measured from straight down; ~2.3 rad = flapping above the head
        const a = 2.3 + Math.sin(t * 32 + s * 1.7 + ph) * 0.8;
        hx = sx + s * (0.35 + Math.abs(Math.sin(a))) * L * 1.15; hy = sy + Math.cos(a) * L * 1.25;
      } else if (pose === 'up') {
        const wave = Math.sin(t * 14 + s * 2) * 0.35;
        hx = sx + s * L * (0.35 + wave * 0.5); hy = sy - L * 1.15;
      } else if (pose === 'punch') {
        const fwd = s === (b.facing || 1);
        if (fwd) { hx = sx + s * L * 1.2 + Math.sin(t * 30) * r * 0.08; hy = sy - r * 0.05; }
        else { hx = sx + s * L * 0.3; hy = sy - L * 0.6; }
      } else if (pose === 'cover') {
        hx = s * r * 0.55 + Math.sin(t * 40) * 1.5; hy = r * 0.22; inFront = true;
      } else if (pose === 'cross') {
        hx = -s * r * 0.32; hy = r * 0.8; inFront = true;
      } else if (pose === 'belly') {
        hx = s * r * 0.5; hy = r * 0.85 + Math.sin(t * 25) * r * 0.05; inFront = true;
      } else if (pose === 'droop') {
        hx = sx + s * r * 0.12; hy = sy + L * 0.95;
      } else { // idle sway
        const sw = Math.sin(t * 3 + ph + s) * 0.18;
        hx = sx + s * L * (0.55 + sw * 0.3); hy = sy + L * (0.6 - sw * 0.3);
      }
      if (inFront === front) arm(g, sx, sy, hx, hy, r, color);
    }
  }

  function eye(g, kind, x, y, er, s, lookX, lookY, popK, body) {
    g.save(); g.translate(x, y);
    if (popK > 0) { const k = 1 + popK * 0.9; g.translate(0, -er * popK * 0.8); g.scale(k, k); }
    g.lineCap = 'round'; g.lineJoin = 'round';
    const white = (w = er, h = er * 1.15) => { g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = Math.max(1.5, er * 0.16); g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.fill(); g.stroke(); };
    const pupil = (pr, px = lookX * er * 0.45, py = lookY * er * 0.4) => {
      g.fillStyle = INK; g.beginPath(); g.arc(px, py, pr, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(px - pr * 0.35, py - pr * 0.35, pr * 0.33, 0, TAU); g.fill();
    };
    switch (kind) {
      case 'pin': white(er * 1.15, er * 1.3); g.fillStyle = INK; g.beginPath(); g.arc(lookX * er * 0.3, lookY * er * 0.3, er * 0.2, 0, TAU); g.fill(); break;
      case 'swirl': {
        white(); g.strokeStyle = INK; g.lineWidth = er * 0.18; g.beginPath();
        for (let i = 0; i < 40; i++) { const a = i * 0.45 + fx.time * 12 * s, rr = er * 0.85 * (i / 40); i ? g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : g.moveTo(0, 0); }
        g.stroke(); break;
      }
      case 'heart': {
        const k = er * (1.1 + Math.sin(fx.time * 14) * 0.15);
        g.fillStyle = '#ff3b6b'; g.strokeStyle = INK; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, k * 0.7);
        g.bezierCurveTo(-k * 1.3, -k * 0.2, -k * 0.6, -k * 1.1, 0, -k * 0.4);
        g.bezierCurveTo(k * 0.6, -k * 1.1, k * 1.3, -k * 0.2, 0, k * 0.7); g.fill(); g.stroke(); break;
      }
      case 'star': {
        white(er * 1.05, er * 1.2);
        g.fillStyle = '#ffd23f'; g.strokeStyle = INK; g.lineWidth = 1.5; g.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + fx.time * 2, rr = i % 2 ? er * 0.32 : er * 0.85; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        g.closePath(); g.fill(); g.stroke(); break;
      }
      case 'x': g.strokeStyle = INK; g.lineWidth = er * 0.38; g.beginPath(); g.moveTo(-er * 0.6, -er * 0.6); g.lineTo(er * 0.6, er * 0.6); g.moveTo(er * 0.6, -er * 0.6); g.lineTo(-er * 0.6, er * 0.6); g.stroke(); break;
      case 'squeeze': g.strokeStyle = INK; g.lineWidth = er * 0.35; g.beginPath(); g.moveTo(-er * 0.7 * s, -er * 0.6); g.lineTo(er * 0.6 * s, 0); g.lineTo(-er * 0.7 * s, er * 0.6); g.stroke(); break;
      case 'happy': g.strokeStyle = INK; g.lineWidth = er * 0.38; g.beginPath(); g.arc(0, er * 0.35, er * 0.75, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); break;
      case 'cry': g.strokeStyle = INK; g.lineWidth = er * 0.35; g.beginPath(); g.arc(0, -er * 0.2, er * 0.7, Math.PI * 0.15, Math.PI * 0.85); g.stroke(); break;
      case 'sleepy': g.strokeStyle = INK; g.lineWidth = er * 0.3; g.beginPath(); g.arc(0, -er * 0.1, er * 0.75, Math.PI * 0.1, Math.PI * 0.9); g.stroke(); break;
      case 'half': case 'angry': {
        white(); pupil(er * 0.55, lookX * er * 0.4, er * 0.25);
        // eyelid in body color
        g.fillStyle = body; g.strokeStyle = INK; g.lineWidth = Math.max(1.5, er * 0.2);
        g.beginPath();
        if (kind === 'half') { g.moveTo(-er * 1.25, -er * 1.4); g.lineTo(er * 1.25, -er * 1.4); g.lineTo(er * 1.25, -er * 0.05); g.lineTo(-er * 1.25, -er * 0.05); }
        else { // angry lid: low at the inner corner (toward the nose), high at the outer corner
          g.moveTo(-er * 1.3, -er * 1.4); g.lineTo(er * 1.3, -er * 1.4); g.lineTo(er * 1.3, er * (s > 0 ? -0.6 : 0.2)); g.lineTo(-er * 1.3, er * (s > 0 ? 0.2 : -0.6)); }
        g.closePath(); g.fill();
        g.beginPath();
        if (kind === 'half') { g.moveTo(-er, -er * 0.05); g.lineTo(er, -er * 0.05); }
        else { g.moveTo(-er, er * (s > 0 ? 0.15 : -0.55)); g.lineTo(er, er * (s > 0 ? -0.55 : 0.15)); }
        g.stroke();
        break;
      }
      default: white(); pupil(er * 0.55);
    }
    g.restore();
  }

  function mouth(g, kind, x, y, r, f) {
    const t = fx.time;
    g.save(); g.translate(x, y);
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = INK; g.lineWidth = Math.max(2, r * 0.08);
    const open = (w, h) => { // filled open mouth with teeth + tongue
      g.fillStyle = '#3a0d24'; g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.fill();
      g.save(); g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.clip();
      g.fillStyle = '#fff'; g.fillRect(-w, -h, w * 2, h * 0.32);
      g.fillStyle = '#ff7aa0'; g.beginPath(); g.ellipse(0, h * 0.75, w * 0.7, h * 0.45, 0, 0, TAU); g.fill();
      g.restore();
      g.beginPath(); g.ellipse(0, 0, w, h, 0, 0, TAU); g.stroke();
    };
    switch (kind) {
      case 'smile': g.beginPath(); g.arc(0, -r * 0.12, r * 0.2, 0.25, Math.PI - 0.25); g.stroke(); break;
      case 'frown': g.beginPath(); g.arc(0, r * 0.12, r * 0.16, Math.PI + 0.4, -0.4); g.stroke(); break;
      case 'smirk': g.beginPath(); g.moveTo(-r * 0.16, 0); g.quadraticCurveTo(r * 0.05, r * 0.08, r * 0.22, -r * 0.1); g.stroke(); break;
      case 'wavy': {
        g.beginPath();
        for (let i = 0; i <= 12; i++) { const px = -r * 0.22 + i * r * 0.44 / 12, py = Math.sin(i * 1.6 + t * 25) * r * 0.035; i ? g.lineTo(px, py) : g.moveTo(px, py); }
        g.stroke(); break;
      }
      case 'grin': {
        const w = r * 0.32, h = r * 0.24;
        g.fillStyle = '#3a0d24'; g.beginPath(); g.moveTo(-w, -h * 0.2); g.quadraticCurveTo(0, h * 0.3, w, -h * 0.2); g.quadraticCurveTo(0, h * 2.2, -w, -h * 0.2); g.fill();
        g.save(); g.clip(); g.fillStyle = '#fff'; g.fillRect(-w, -h, w * 2, h * 0.75); g.fillStyle = '#ff7aa0'; g.beginPath(); g.ellipse(0, h, w * 0.55, h * 0.45, 0, 0, TAU); g.fill(); g.restore();
        g.beginPath(); g.moveTo(-w, -h * 0.2); g.quadraticCurveTo(0, h * 2.2, w, -h * 0.2); g.quadraticCurveTo(0, h * 0.3, -w, -h * 0.2); g.stroke();
        break;
      }
      case 'scream': { const jaw = 1 + Math.sin(t * 30) * 0.08; open(r * 0.24, r * 0.32 * jaw); break; }
      case 'wail': { const jaw = 1 + Math.sin(t * 18) * 0.15; g.translate(0, r * 0.05); open(r * 0.22, r * 0.18 * jaw); break; }
      case 'teeth': {
        const w = r * 0.26, h = r * 0.12;
        g.fillStyle = '#fff'; g.beginPath(); g.roundRect(-w, -h, w * 2, h * 2, h * 0.6); g.fill(); g.stroke();
        g.lineWidth = Math.max(1, r * 0.04); g.beginPath(); g.moveTo(-w, 0); g.lineTo(w, 0);
        for (let i = 1; i < 4; i++) { g.moveTo(-w + i * w / 2, -h); g.lineTo(-w + i * w / 2, h); }
        g.stroke(); break;
      }
      case 'tongue': {
        g.beginPath(); g.arc(0, -r * 0.08, r * 0.17, 0.3, Math.PI - 0.3); g.stroke();
        g.fillStyle = '#ff7aa0'; g.beginPath(); g.ellipse(r * 0.07, r * 0.1 + Math.sin(t * 8) * r * 0.02, r * 0.08, r * 0.12, 0.3, 0, TAU); g.fill(); g.stroke();
        break;
      }
      case 'o': {
        const k = 1 + Math.sin(t * 3) * 0.2;
        g.fillStyle = '#3a0d24'; g.beginPath(); g.ellipse(0, 0, r * 0.08 * k, r * 0.1 * k, 0, 0, TAU); g.fill();
        // drool
        g.fillStyle = '#9fe6ff'; g.beginPath(); g.ellipse(r * 0.06, r * 0.13 + ((t * 0.6) % 1) * r * 0.1, r * 0.03, r * 0.06, 0, 0, TAU); g.fill();
        break;
      }
    }
    g.restore();
  }

  function extras(g, b, r, list, ex, ey) {
    const t = fx.time, ph = b.face.phase;
    for (const k of list) {
      if (k === 'sweat') {
        for (let i = 0; i < 2; i++) {
          const p = (t * 1.6 + i * 0.5 + ph) % 1, s = i ? 1 : -1;
          g.globalAlpha = 1 - p;
          g.fillStyle = '#9fe6ff'; g.strokeStyle = INK; g.lineWidth = 1.5;
          const x = s * (r * 0.8 + p * r * 0.6), y = -r * 0.6 + p * r * 0.5;
          g.beginPath(); g.moveTo(x, y - r * 0.16); g.quadraticCurveTo(x + r * 0.1, y, x, y + r * 0.08); g.quadraticCurveTo(x - r * 0.1, y, x, y - r * 0.16); g.fill(); g.stroke();
        }
        g.globalAlpha = 1;
      } else if (k === 'tears') {
        g.fillStyle = '#7fd4ff';
        for (const s of [-1, 1]) {
          const x = s * ex, w = r * 0.1;
          g.beginPath(); g.moveTo(x - w, ey + r * 0.08); g.lineTo(x + w, ey + r * 0.08);
          for (let i = 0; i <= 6; i++) g.lineTo(x + w + Math.sin(t * 20 + i) * 2, ey + r * 0.1 + i * r * 0.14);
          g.lineTo(x - w, ey + r * 0.95); g.closePath(); g.fill();
          // spray
          const p = (t * 2.5 + (s > 0 ? 0.5 : 0)) % 1;
          g.globalAlpha = 1 - p;
          g.beginPath(); g.arc(x + s * p * r * 0.9, ey - p * r * 0.3 + p * p * r, r * 0.07, 0, TAU); g.fill();
          g.globalAlpha = 1;
        }
      } else if (k === 'vein') {
        const s = 1 + Math.sin(t * 16) * 0.2, x = r * 0.55, y = -r * 0.62;
        g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = '#ff2b4a'; g.lineWidth = Math.max(2, r * 0.07); g.lineCap = 'round';
        g.beginPath();
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; g.moveTo(Math.cos(a) * r * 0.06, Math.sin(a) * r * 0.06); g.lineTo(Math.cos(a) * r * 0.18, Math.sin(a) * r * 0.18); }
        g.stroke(); g.restore();
      } else if (k === 'steam') {
        for (let i = 0; i < 3; i++) {
          const p = (t * 1.5 + i / 3) % 1;
          g.globalAlpha = (1 - p) * 0.8; g.fillStyle = '#ffffff';
          g.beginPath(); g.arc((i - 1) * r * 0.4 + Math.sin(t * 5 + i) * 3, -r * (1.1 + p * 0.9), r * (0.12 + p * 0.2), 0, TAU); g.fill();
        }
        g.globalAlpha = 1;
      } else if (k === 'zzz') {
        g.fillStyle = '#fff'; g.strokeStyle = INK; g.lineWidth = 3; g.textAlign = 'center';
        for (let i = 0; i < 3; i++) {
          const p = (t * 0.5 + i / 3) % 1;
          g.globalAlpha = 1 - p; g.font = `${(r * (0.35 + p * 0.4)) | 0}px "Lilita One", sans-serif`;
          const x = r * (0.7 + p * 0.8), y = -r * (0.8 + p * 1.2);
          g.strokeText('z', x, y); g.fillText('z', x, y);
        }
        g.globalAlpha = 1;
      } else if (k === 'stars') {
        for (let i = 0; i < 3; i++) {
          const a = t * 6 + i * TAU / 3;
          g.fillStyle = '#ffd23f'; g.strokeStyle = INK; g.lineWidth = 1.5;
          const x = Math.cos(a) * r * 0.9, y = -r * 0.95 + Math.sin(a) * r * 0.25;
          fx.drawStar(g, x, y, r * 0.18, t * 4); g.stroke();
        }
      } else if (k === 'hearts') {
        for (let i = 0; i < 2; i++) {
          const p = (t * 0.8 + i * 0.5) % 1, x = (i ? 1 : -1) * r * (0.7 + p * 0.3), y = -r * (0.7 + p * 1.1), k2 = r * 0.18 * (1 - p * 0.3);
          g.globalAlpha = 1 - p; g.fillStyle = '#ff3b6b';
          g.beginPath(); g.moveTo(x, y + k2 * 0.7);
          g.bezierCurveTo(x - k2 * 1.3, y - k2 * 0.2, x - k2 * 0.6, y - k2 * 1.1, x, y - k2 * 0.4);
          g.bezierCurveTo(x + k2 * 0.6, y - k2 * 1.1, x + k2 * 1.3, y - k2 * 0.2, x, y + k2 * 0.7); g.fill();
        }
        g.globalAlpha = 1;
      } else if (k === 'sparkle') {
        g.fillStyle = '#fff8c0';
        for (let i = 0; i < 3; i++) {
          const p = (t * 1.2 + i / 3) % 1, a = i * 2.1 + ph;
          g.globalAlpha = Math.sin(p * Math.PI);
          fx.drawStar(g, Math.cos(a) * r * 1.15, Math.sin(a) * r * 1.0 - r * 0.2, r * 0.16 * Math.sin(p * Math.PI) + 2, 0);
        }
        g.globalAlpha = 1;
      }
    }
  }

  // draws body + face + arms inside the blob's local transform (origin = body center)
  function draw(g, b, r, ghost, svx, svy) {
    const f = init(b);
    const E = EMO[f.emo] || EMO.happy;
    const t = fx.time;
    const hurtFlash = b.hurtT > 0.25 && Math.sin(t * 60) > 0;
    const color = hurtFlash ? '#ffffff' : b.color;

    // emotion body language
    g.save();
    if (E.shake) g.translate((Math.random() - 0.5) * E.shake * 2, (Math.random() - 0.5) * E.shake);
    if (E.bounce && b.onGround !== false) g.translate(0, -Math.abs(Math.sin(t * E.bounce)) * r * 0.12);
    if (!ghost && !E.shake && !E.bounce) g.scale(1 + Math.sin(t * 3 + f.phase) * 0.015, 1 - Math.sin(t * 3 + f.phase) * 0.02); // breathing

    if (!ghost) arms(g, b, r, E.arms, color, false);

    g.fillStyle = color; g.strokeStyle = INK; g.lineWidth = Math.max(3, r * 0.14);
    bodyPath(g, b, r, ghost); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(-r * 0.56, -r * 0.52, r * 0.18, r * 0.1, -0.85, 0, TAU); g.fill();
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.beginPath(); g.ellipse(0, r * 0.5, r * 0.68, r * 0.3, 0, 0, Math.PI); g.fill();

    // look direction: velocity, else idle glances
    const vx = svx / 600, vy = svy / 800;
    const moving = Math.abs(vx) + Math.abs(vy) > 0.15;
    const tx = Math.max(-1, Math.min(1, moving ? vx : f.glance)), ty = Math.max(-1, Math.min(1, moving ? vy : 0));
    f.lookX += (tx - f.lookX) * 0.2; f.lookY += (ty - f.lookY) * 0.2;

    const ex = r * 0.33, ey = -r * 0.14, er = r * 0.25;
    const fxo = f.lookX * r * 0.12; // face shifts toward look
    const blink = b.blinkT < 0 && (E.eyes === 'normal' || E.eyes === 'half');
    const popK = f.popT > 0 ? Math.sin((f.popT / 0.6) * Math.PI) : 0;

    // blush
    if (!ghost && (E.fx || []).includes('blush')) { g.fillStyle = 'rgba(255,90,140,0.75)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.55 + fxo, r * 0.15, r * 0.18, r * 0.1, 0, 0, TAU); g.fill(); } }
    else if (!ghost) { g.fillStyle = 'rgba(255,120,160,0.45)'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * r * 0.58 + fxo, r * 0.18, r * 0.12, r * 0.07, 0, 0, TAU); g.fill(); } }

    for (const s of [-1, 1]) {
      const x = s * ex + fxo;
      if (blink) { g.strokeStyle = INK; g.lineWidth = r * 0.08; g.beginPath(); g.moveTo(x - er, ey); g.lineTo(x + er, ey); g.stroke(); }
      else eye(g, E.eyes, x, ey, er, s, f.lookX, f.lookY, popK, color);
      // brows: [tilt, lift, oneRaised]
      const [tilt, lift, one] = E.brow;
      const raise = one && s > 0 ? 0.35 : 0;
      const by = ey - er * (1.55 + lift * 1.2 + raise * 1.5) - popK * er * 0.8;
      g.strokeStyle = INK; g.lineWidth = Math.max(2.5, r * 0.085); g.lineCap = 'round';
      // arched brow: outer end, inner end (tilt > 0 = angry, < 0 = worried), arch shrinks when angry
      const ox = x + er * 0.95 * s, oy = by - tilt * er * 0.45, ix = x - er * 0.95 * s, iy = by + tilt * er * 0.45;
      g.beginPath(); g.moveTo(ix, iy); g.quadraticCurveTo(x, by - er * 0.45 * (1 - Math.max(0, tilt) * 0.8), ox, oy); g.stroke();
    }
    mouth(g, E.mouth, fxo * 0.8, r * 0.38 + f.lookY * r * 0.04, r, f);

    if (E.fx) extras(g, b, r, E.fx.filter(k => k !== 'blush'), ex, ey);
    if (!ghost) arms(g, b, r, E.arms, color, true);
    g.restore();
  }

  // ---------------- speech bubbles (screen space) ----------------
  function bubble(g, b, x, y) {
    const B = b.face && b.face.bubble; if (!B) return;
    const t = B.t, inT = 0.25, outT = 0.2;
    let s = t < inT ? fx.ease.outBack(t / inT) : 1, a = 1;
    if (t > B.dur - outT) { a = (B.dur - t) / outT; s *= 0.9 + 0.1 * a; }
    const shout = B.kind === 'shout', size = shout ? 26 : 22;
    g.save(); g.globalAlpha = Math.max(0, a); g.translate(x, y); g.scale(s, s);
    if (shout) g.rotate(Math.sin(fx.time * 20 + x) * 0.04);
    g.font = `${size}px "Lilita One", "Arial Black", sans-serif`;
    const w = Math.max(60, g.measureText(B.text).width + 28), h = size + 20;
    g.fillStyle = shout ? '#fff3a8' : B.kind === 'chat' ? '#ffffff' : '#f4ecff';
    g.strokeStyle = INK; g.lineWidth = 4; g.lineJoin = 'round';
    g.beginPath();
    if (shout) { // spiky shout bubble
      const n = 18;
      for (let i = 0; i <= n; i++) {
        const ang = (i / n) * TAU, rr = i % 2 ? 1 : 1.16;
        const px = Math.cos(ang) * (w / 2 + 8) * rr, py = -h / 2 - 10 + Math.sin(ang) * (h / 2 + 8) * rr;
        i ? g.lineTo(px, py) : g.moveTo(px, py);
      }
    } else {
      g.roundRect(-w / 2, -h - 10, w, h, 16);
      g.moveTo(-8, -10); g.lineTo(0, 4); g.lineTo(8, -10);
    }
    g.fill(); g.stroke();
    if (!shout) { g.fillStyle = g.fillStyle; g.beginPath(); g.moveTo(-6, -12); g.lineTo(0, 0); g.lineTo(6, -12); g.fill(); }
    g.fillStyle = INK; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(B.text, 0, -h / 2 - 10);
    g.restore();
  }
  function countBubbles(blobs) { bubblesActive = 0; for (const b of blobs) if (b.face && b.face.bubble) bubblesActive++; }

  BB.face = { react, say, sayText, chat, clearMsg, clearUser, update, draw, bubble, countBubbles, init, EMO, LINES };
})();
