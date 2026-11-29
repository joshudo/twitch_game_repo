// VOIDFRONT art: every unit, building and HUD piece is drawn with canvas paths (no image files).
// Shared by the game (war.html), the OBS scenes (war-scenes.html) and the brand kit (war-brand.html).
window.BB = window.BB || {};
(function () {
  const TAU = Math.PI * 2;
  const TILT = 0.58; // ground squash of the oblique camera (also used by world.js)
  const FT = '"Orbitron", "Segoe UI", sans-serif';  // titles and numbers
  const FU = '"Rajdhani", "Segoe UI", sans-serif';  // interface text

  // ---------------- factions ----------------
  const F = [
    { key: 'helios', name: 'HELIOS DIRECTORATE', short: 'HELIOS', tag: 'HEL', motto: 'Order through fire',
      color: '#ffa630', light: '#ffe2a6', armor: '#9a8e7e', armorD: '#4a433b', metal: '#3b3a37', cs: 'HX',
      aliases: ['helios', 'amber', 'gold', 'orange', 'yellow', 'sun', 'h', '1'] },
    { key: 'cobalt', name: 'COBALT SYNOD', short: 'COBALT', tag: 'COB', motto: 'We are the signal',
      color: '#2fd4ff', light: '#b8f4ff', armor: '#45546b', armorD: '#1d2533', metal: '#2a3240', cs: 'C0',
      aliases: ['cobalt', 'cyan', 'blue', 'teal', 'c', '2'] },
    { key: 'ashen', name: 'ASHEN REAVERS', short: 'ASHEN', tag: 'ASH', motto: 'Burn the old worlds',
      color: '#ff4b4b', light: '#ffb8a0', armor: '#6a4a40', armorD: '#2b1d1a', metal: '#3a2c28', cs: 'RV',
      aliases: ['ashen', 'ash', 'red', 'crimson', 'reavers', 'reaver', 'r', '3'] },
  ];
  const VOID = '#b46bff', VOIDL = '#ead4ff', NEUTRAL = '#8b9aa8';

  // ---------------- color helpers ----------------
  const rgbOf = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const rgba = (h, a) => { const [r, g, b] = rgbOf(h); return `rgba(${r},${g},${b},${a})`; };
  function mix(h1, h2, k) {
    const a = rgbOf(h1), b = rgbOf(h2);
    const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
    return '#' + ((1 << 24) + (c[0] << 16) + (c[1] << 8) + c[2]).toString(16).slice(1);
  }
  const shade = (h, k) => k < 0 ? mix(h, '#000000', -k) : mix(h, '#ffffff', k);
  function rng(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

  // ---------------- glow sprites (cheap additive light) ----------------
  const glowCache = {};
  function glowSprite(color) {
    if (glowCache[color]) return glowCache[color];
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, rgba(color, 1)); gr.addColorStop(0.22, rgba(color, 0.55));
    gr.addColorStop(0.55, rgba(color, 0.14)); gr.addColorStop(1, rgba(color, 0));
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    return glowCache[color] = c;
  }
  function glow(g, x, y, r, color, a = 1, sy = 1) {
    if (a <= 0.01 || r <= 0) return;
    g.save(); g.globalCompositeOperation = 'lighter'; g.globalAlpha *= Math.min(1, a);
    g.drawImage(glowSprite(color), x - r, y - r * sy, r * 2, r * 2 * sy);
    g.restore();
  }

  // ---------------- primitives ----------------
  function rr(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }
  function poly(g, pts) { g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); }
  function ell(g, x, y, rx, ry) { g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU); }

  function text(g, s, x, y, size, color, o = {}) {
    g.save();
    g.font = `${o.weight || 700} ${size}px ${o.font || FU}`;
    g.textAlign = o.align || 'center'; g.textBaseline = o.base || 'middle';
    if ('letterSpacing' in g) g.letterSpacing = (o.spacing || 0) + 'px';
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    if (o.stroke) { g.lineJoin = 'round'; g.lineWidth = o.strokeW || Math.max(2, size * 0.14); g.strokeStyle = o.stroke; g.strokeText(s, x, y); }
    if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = o.blur || size * 0.5; }
    g.fillStyle = color; g.fillText(s, x, y);
    if (o.glow && o.double) g.fillText(s, x, y);
    g.restore();
  }
  function textW(g, s, size, o = {}) {
    g.save(); g.font = `${o.weight || 700} ${size}px ${o.font || FU}`;
    if ('letterSpacing' in g) g.letterSpacing = (o.spacing || 0) + 'px';
    const w = g.measureText(s).width; g.restore(); return w;
  }

  // beveled sci-fi panel with rivets and an accent edge
  function panelPath(g, x, y, w, h, c) {
    poly(g, [[x + c, y], [x + w - c, y], [x + w, y + c], [x + w, y + h - c], [x + w - c, y + h], [x + c, y + h], [x, y + h - c], [x, y + c]]);
  }
  function panel(g, x, y, w, h, o = {}) {
    const c = o.cut != null ? o.cut : 14, acc = o.accent || '#58c8ff';
    g.save();
    g.globalAlpha *= o.alpha != null ? o.alpha : 1;
    panelPath(g, x, y, w, h, c);
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, o.top || 'rgba(34,42,52,0.94)'); gr.addColorStop(1, o.bottom || 'rgba(10,13,18,0.94)');
    g.fillStyle = gr; g.fill();
    g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.stroke();
    g.lineWidth = 1.5; g.strokeStyle = '#5c6a76'; g.stroke();
    panelPath(g, x + 4, y + 4, w - 8, h - 8, Math.max(0, c - 3));
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.06)'; g.stroke();
    // accent line along the top edge
    g.strokeStyle = acc; g.lineWidth = 2; g.shadowColor = acc; g.shadowBlur = 10;
    g.beginPath(); g.moveTo(x + c + 4, y + 1); g.lineTo(x + w - c - 4, y + 1); g.stroke();
    g.shadowBlur = 0;
    if (o.bottomAccent) { g.beginPath(); g.moveTo(x + c + 4, y + h - 1); g.lineTo(x + w - c - 4, y + h - 1); g.stroke(); }
    // rivets
    if (o.rivets !== false) for (const [rx, ry] of [[x + 9, y + 9], [x + w - 9, y + 9], [x + 9, y + h - 9], [x + w - 9, y + h - 9]]) {
      g.fillStyle = '#7d8a96'; ell(g, rx, ry, 2.2, 2.2); g.fill();
      g.fillStyle = '#1a1f25'; ell(g, rx + 0.4, ry + 0.4, 0.9, 0.9); g.fill();
    }
    if (o.title) {
      text(g, o.title, x + c + 10, y + 15, o.titleSize || 15, acc, { align: 'left', font: FT, weight: 700, spacing: 2 });
      g.strokeStyle = rgba(acc, 0.25); g.lineWidth = 1;
      g.beginPath(); g.moveTo(x + 10, y + 28); g.lineTo(x + w - 10, y + 28); g.stroke();
    }
    g.restore();
  }

  // ---------------- faction emblems ----------------
  function emblem(g, x, y, s, fi, o = {}) {
    const f = F[fi], col = o.color || f.color, dark = o.dark || '#0b0d10';
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
    if (o.glow !== false) glow(g, 0, 0, 90, col, 0.35);
    g.lineJoin = 'round'; g.lineWidth = 7; g.strokeStyle = dark; g.fillStyle = col;
    if (f.key === 'helios') {
      // sun disc over spread wings
      const wing = s => [[0, 18], [s * 18, 8], [s * 70, -14], [s * 58, 4], [s * 74, 2], [s * 56, 20], [s * 66, 22], [s * 38, 34], [0, 40]];
      for (const sd of [-1, 1]) { poly(g, wing(sd)); g.stroke(); g.fill(); }
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i - 4.5) * 0.3;
        poly(g, [[Math.cos(a - 0.08) * 30, Math.sin(a - 0.08) * 30 - 6], [Math.cos(a) * 52, Math.sin(a) * 52 - 6], [Math.cos(a + 0.08) * 30, Math.sin(a + 0.08) * 30 - 6]]);
        g.stroke(); g.fill();
      }
      ell(g, 0, -6, 27, 27); g.stroke(); g.fill();
      g.fillStyle = dark; ell(g, 0, -6, 15, 15); g.fill();
      g.fillStyle = col; ell(g, 0, -6, 8, 8); g.fill();
    } else if (f.key === 'cobalt') {
      // hexagon, inner triangle, single eye
      const hx = r => Array.from({ length: 6 }, (_, i) => [Math.cos(i * TAU / 6 - Math.PI / 2) * r, Math.sin(i * TAU / 6 - Math.PI / 2) * r]);
      poly(g, hx(62)); g.stroke(); g.fill();
      g.fillStyle = dark; poly(g, hx(48)); g.fill();
      g.fillStyle = col; poly(g, [[0, -40], [36, 24], [-36, 24]]); g.fill();
      g.fillStyle = dark; poly(g, [[0, -24], [22, 14], [-22, 14]]); g.fill();
      g.fillStyle = col; ell(g, 0, 2, 9, 9); g.fill();
      g.fillStyle = dark; ell(g, 0, 2, 3.5, 3.5); g.fill();
    } else {
      // horned skull-shield with claw marks
      const sh = [[0, -50], [44, -36], [40, 14], [0, 54], [-40, 14], [-44, -36]];
      for (const sd of [-1, 1]) { poly(g, [[sd * 30, -40], [sd * 72, -74], [sd * 46, -24]]); g.stroke(); g.fill(); }
      poly(g, sh); g.stroke(); g.fill();
      g.fillStyle = dark;
      for (const sd of [-1, 1]) poly(g, [[sd * 8, -12], [sd * 30, -20], [sd * 26, -2], [sd * 10, 0]]), g.fill();
      for (let i = -1; i <= 1; i++) poly(g, [[i * 12 - 3, 10], [i * 12 + 3, 10], [i * 10 + 1, 40], [i * 10 - 1, 40]]), g.fill();
    }
    g.restore();
  }

  // ---------------- infantry ----------------
  // (x,y) = feet on the ground. s = scale (1 ≈ 36 px tall). aim = screen-space angle.
  function unit(g, x, y, s, fi, cls, o = {}) {
    const f = o.pal || F[fi], fl = o.flash || 0;
    const C = c => fl > 0 ? mix(c, '#ffffff', Math.min(1, fl)) : c;
    const aim = o.aim || 0, dir = Math.cos(aim) >= 0 ? 1 : -1;
    const la = Math.max(-1.0, Math.min(1.0, Math.atan2(Math.sin(aim), Math.abs(Math.cos(aim))))) * 0.8;
    const k = cls === 'heavy' ? 1.2 : cls === 'sniper' ? 0.96 : 1;
    g.save(); g.translate(x, y);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    g.fillStyle = 'rgba(0,0,0,0.4)'; ell(g, 0, 0, 11 * s * k, 4 * s * k); g.fill();
    if (o.fall) { g.rotate(o.fall * 1.5 * -dir); g.globalAlpha *= 1 - o.fall * 0.25; }
    g.scale(s * dir * k, s * k);
    const step = o.moving ? Math.sin(o.walk || 0) : 0, bob = o.moving ? Math.abs(Math.cos(o.walk || 0)) * 1.2 : 0;
    // legs
    for (const i of [-1, 1]) {
      const off = step * 3.2 * i;
      g.fillStyle = C(i < 0 ? shade(f.armorD, -0.3) : f.armorD);
      rr(g, -1.8 + i * 2.6 + off - 1.8, -10, 3.8, 10 - Math.max(0, -step * i) * 1.5, 1.2); g.fill();
      g.fillStyle = C('#15171a'); rr(g, -1.8 + i * 2.6 + off - 2.2, -2.4, 4.8, 2.4, 1); g.fill();
    }
    g.translate(0, -bob);
    // pack
    if (cls === 'medic') { g.fillStyle = C('#d9dde2'); rr(g, -11, -22, 6, 11, 1.5); g.fill(); g.fillStyle = '#3dff8a'; g.fillRect(-9.2, -19.5, 2.4, 6); g.fillRect(-10.8, -17.7, 5.6, 2.4); }
    else if (cls === 'heavy') { g.fillStyle = C(f.armorD); rr(g, -12, -23, 7, 13, 2); g.fill(); g.fillStyle = C(f.color); g.fillRect(-12, -18, 7, 2); }
    else if (cls === 'sniper') { g.fillStyle = C(shade(f.armorD, -0.2)); poly(g, [[-9, -22], [-4, -24], [-3, -10], [-10, -12]]); g.fill(); }
    // rear shoulder pad
    g.fillStyle = C(shade(f.color, -0.45)); ell(g, -5.5, -18.5, 3.6, 3.6); g.fill();
    // torso
    const gr = g.createLinearGradient(-7, -22, 7, -8);
    gr.addColorStop(0, C(shade(f.armor, 0.15))); gr.addColorStop(1, C(f.armorD));
    g.fillStyle = gr; rr(g, -7, -22, 14, 13.5, 3.2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.65)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = C(shade(f.armorD, -0.3)); g.fillRect(-7, -11, 14, 2);
    g.fillStyle = f.light; g.fillRect(1.5, -18, 3, 1.8);
    // head
    if (f.key === 'helios') {
      g.fillStyle = C(shade(f.armor, 0.05)); ell(g, 0, -27, 6, 5.8); g.fill(); g.stroke();
      g.fillStyle = C(shade(f.armor, 0.35)); ell(g, -1.8, -29.4, 2.2, 1.4); g.fill();
      g.fillStyle = f.light; rr(g, 0.5, -28.6, 6, 3.2, 1.2); g.fill();
      glow(g, 4, -27, 7, f.color, 0.8);
    } else if (f.key === 'cobalt') {
      g.fillStyle = C(shade(f.armor, 0.1)); poly(g, [[-4.5, -33], [4, -33], [6.2, -27], [3, -21.5], [-4.5, -21.5], [-5.5, -27]]); g.fill(); g.stroke();
      g.strokeStyle = C(f.armorD); g.lineWidth = 1; g.beginPath(); g.moveTo(-3, -33); g.lineTo(-5.5, -37.5); g.stroke();
      g.fillStyle = f.color; ell(g, 3, -27.5, 1.9, 1.9); g.fill();
      glow(g, 3, -27.5, 8, f.color, 1);
    } else {
      g.fillStyle = C(shade(f.armor, -0.1));
      for (const p of [[[-3.5, -31], [-8.5, -38], [-1.5, -32]], [[2, -32], [5.5, -38.5], [5, -30.5]]]) { poly(g, p); g.fill(); }
      g.fillStyle = C(f.armor); ell(g, 0, -27, 5.8, 5.6); g.fill(); g.stroke();
      g.fillStyle = f.color; g.fillRect(0.5, -28, 5.5, 1.7);
      glow(g, 3.5, -27, 7, f.color, 0.9);
    }
    // weapon
    g.save(); g.translate(3, -15.5); g.rotate(la);
    let tip = 17;
    if (cls === 'heavy') {
      g.fillStyle = C('#3a3f46'); rr(g, -7, -3.8, 24, 7.6, 2.2); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke();
      g.fillStyle = C(f.color); g.fillRect(6, -3.8, 3, 7.6);
      g.fillStyle = '#121417'; g.fillRect(16, -4.3, 3, 8.6); tip = 19;
    } else if (cls === 'sniper') {
      g.fillStyle = C('#272b30'); g.fillRect(-3, -1.4, 27, 2.8);
      g.fillStyle = C('#1a1d21'); rr(g, 3, -4.6, 9, 2.6, 1); g.fill();
      g.fillStyle = f.light; g.fillRect(11, -4.2, 1.2, 1.8); tip = 24;
    } else if (cls === 'medic') {
      g.fillStyle = C('#2b3036'); g.fillRect(-2, -1.7, 11, 3.4); g.fillStyle = '#3dff8a'; g.fillRect(4, -2.4, 2, 1); tip = 9;
    } else {
      g.fillStyle = C('#2b3036'); g.fillRect(-3, -1.9, 15, 3.8);
      g.fillStyle = C('#1b1f23'); g.fillRect(12, -1.1, 5, 2.2); g.fillRect(2, -3.2, 6, 1.3);
      g.fillStyle = C(f.color); g.fillRect(-1, -1.9, 2.6, 3.8);
    }
    if (f.key === 'cobalt') { g.fillStyle = rgba(f.color, 0.9); g.fillRect(0, -0.5, tip - 3, 1); }
    if (o.muzzle > 0) { glow(g, tip + 3, 0, 12 + o.muzzle * 8, f.key === 'cobalt' ? f.color : '#ffcf6a', o.muzzle); g.fillStyle = '#fff6d0'; poly(g, [[tip, -2], [tip + 9 * o.muzzle + 3, 0], [tip, 2]]); g.fill(); }
    g.restore();
    // front shoulder pad (covers the weapon grip)
    g.fillStyle = C(f.color); ell(g, 4, -18.5, 4.3, 4); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)'; ell(g, 3, -20, 2, 1.2); g.fill();
    if (cls === 'medic') { g.fillStyle = '#ffffff'; g.fillRect(3.2, -20.6, 1.6, 4.2); g.fillRect(1.9, -19.3, 4.2, 1.6); }
    g.restore();
    // personal shield bubble
    if (o.shield > 0) {
      const R = 17 * s * k;
      g.save(); g.globalCompositeOperation = 'lighter';
      g.fillStyle = rgba(f.light, 0.08 * o.shield); ell(g, x, y - 15 * s * k, R, R * 1.15); g.fill();
      g.strokeStyle = rgba(f.light, 0.7 * o.shield); g.lineWidth = 1.5; g.stroke();
      g.strokeStyle = rgba(f.light, 0.25 * o.shield); g.lineWidth = 1;
      for (let i = 0; i < 3; i++) { const a = (o.t || 0) * 1.5 + i * 2.1; ell(g, x, y - 15 * s * k, R * Math.abs(Math.cos(a)), R * 1.15); g.stroke(); }
      g.restore();
    }
    if (o.stim > 0) glow(g, x, y - 14 * s, 22 * s, '#ff3030', 0.35 * o.stim);
  }

  // ---------------- assault walker ----------------
  function walker(g, x, y, s, fi, o = {}) {
    const f = F[fi], fl = o.flash || 0;
    const C = c => fl > 0 ? mix(c, '#ffffff', Math.min(1, fl)) : c;
    const aim = o.aim || 0, dir = Math.cos(aim) >= 0 ? 1 : -1;
    const la = Math.max(-0.8, Math.min(0.8, Math.atan2(Math.sin(aim), Math.abs(Math.cos(aim)))));
    g.save(); g.translate(x, y);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    g.fillStyle = 'rgba(0,0,0,0.45)'; ell(g, 0, 0, 40 * s, 12 * s); g.fill();
    g.scale(s * dir, s);
    const ph = o.walk || 0, st = o.moving ? Math.sin(ph) : 0;
    const legs = [[-1, st], [1, -st]];
    g.lineCap = 'round'; g.lineJoin = 'round';
    for (const [i, sv] of legs) {
      const hip = [i * 12, -42], foot = [i * 13 + sv * 10, -Math.max(0, -sv) * 7], knee = [i * 12 + 12 + sv * 4, -22];
      g.strokeStyle = '#0b0c0e'; g.lineWidth = 11; g.beginPath(); g.moveTo(...hip); g.lineTo(...knee); g.lineTo(...foot); g.stroke();
      g.strokeStyle = C(i < 0 ? shade(f.armorD, -0.25) : f.armorD); g.lineWidth = 8; g.stroke();
      g.fillStyle = C(f.metal); ell(g, knee[0], knee[1], 5, 5); g.fill();
      g.fillStyle = C('#15171a'); poly(g, [[foot[0] - 9, foot[1]], [foot[0] + 10, foot[1]], [foot[0] + 6, foot[1] - 5], [foot[0] - 6, foot[1] - 5]]); g.fill();
    }
    // rear weapon arm
    g.save(); g.translate(-14, -56); g.rotate(la); g.fillStyle = C('#2a2e33'); rr(g, -6, -5, 34, 10, 3); g.fill();
    g.fillStyle = '#121417'; for (let i = 0; i < 3; i++) g.fillRect(26, -4 + i * 3, 8, 2); g.restore();
    // hull
    const gr = g.createLinearGradient(0, -74, 0, -36);
    gr.addColorStop(0, C(shade(f.armor, 0.2))); gr.addColorStop(1, C(f.armorD));
    g.fillStyle = gr; poly(g, [[-26, -66], [18, -72], [30, -58], [26, -40], [-22, -38], [-30, -50]]); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = C(f.color); poly(g, [[-24, -50], [24, -54], [24, -49], [-24, -45]]); g.fill();
    g.fillStyle = f.light; rr(g, 8, -68, 16, 9, 3); g.fill(); glow(g, 16, -64, 22, f.color, 0.9);
    g.fillStyle = C(f.metal); g.fillRect(-18, -76, 3, 10); g.fillStyle = (Math.floor((o.t || 0) * 2) % 2) ? '#ff4040' : '#440000'; g.fillRect(-18.5, -79, 4, 3);
    // front cannon arm
    g.save(); g.translate(10, -54); g.rotate(la);
    g.fillStyle = C(shade(f.metal, 0.1)); rr(g, -8, -7, 46, 14, 3); g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.stroke();
    g.fillStyle = C(f.color); g.fillRect(4, -7, 4, 14);
    g.fillStyle = '#101214'; g.fillRect(36, -5, 9, 10);
    if (o.muzzle > 0) { glow(g, 50, 0, 30 * o.muzzle + 10, '#ffcf6a', o.muzzle); }
    g.restore();
    g.restore();
  }

  // ---------------- headquarters ----------------
  // box in the oblique view: front face + top face. (cx, by) = middle of the front bottom edge.
  function box(g, cx, by, w, d, h, front, top, C) {
    const dt = d * TILT;
    const gf = g.createLinearGradient(0, by - h, 0, by);
    gf.addColorStop(0, C(shade(front, 0.08))); gf.addColorStop(1, C(shade(front, -0.35)));
    g.fillStyle = gf; g.fillRect(cx - w / 2, by - h, w, h);
    g.fillStyle = C(top); g.fillRect(cx - w / 2, by - h - dt, w, dt);
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5; g.strokeRect(cx - w / 2, by - h - dt, w, h + dt);
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - w / 2, by - h); g.lineTo(cx + w / 2, by - h); g.stroke();
  }
  const HQ_BASE = { w: 236, d: 130, h: 36 };
  const hqTurrets = [{ dx: -96, dy: -HQ_BASE.h - 24 }, { dx: 96, dy: -HQ_BASE.h - 24 }];
  function hq(g, x, y, fi, o = {}) {
    const f = F[fi], t = o.t || 0, fl = o.flash || 0, hp = o.hp != null ? o.hp : 1;
    const C = c => fl > 0 ? mix(c, '#ffffff', Math.min(0.7, fl)) : c;
    const B = HQ_BASE, by = y + B.d * TILT / 2;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)'; ell(g, x + 14, y + 6, B.w * 0.62, B.d * TILT * 0.75); g.fill();
    box(g, x, by, B.w, B.d, B.h, f.armorD, shade(f.metal, 0.05), C);
    // seams + lights on the base front
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1;
    for (let i = 1; i < 6; i++) { g.beginPath(); g.moveTo(x - B.w / 2 + i * B.w / 6, by - B.h); g.lineTo(x - B.w / 2 + i * B.w / 6, by); g.stroke(); }
    const pulse = 0.6 + 0.4 * Math.sin(t * 3);
    for (let i = 0; i < 10; i++) { g.fillStyle = rgba(f.color, (i % 2 ? 0.5 : 0.9) * pulse); g.fillRect(x - B.w / 2 + 12 + i * 22, by - B.h + 6, 12, 3); }
    g.fillStyle = rgba(f.color, 0.85); g.fillRect(x - 22, by - 24, 44, 24); glow(g, x, by - 10, 46, f.color, 0.6 * pulse);
    g.fillStyle = '#0b0d10'; for (let i = 0; i < 4; i++) g.fillRect(x - 20 + i * 11, by - 24, 2, 24);
    const topY = by - B.h - B.d * TILT * 0.5; // centre of the base roof
    // faction tower
    if (f.key === 'helios') {
      box(g, x, topY + 22, 120, 76, 74, f.armor, shade(f.metal, 0.15), C);
      g.fillStyle = C(shade(f.armorD, -0.2)); for (let i = 0; i < 4; i++) g.fillRect(x - 50 + i * 28, topY - 30, 16, 6);
      emblem(g, x, topY - 14, 40, fi, { glow: false });
      box(g, x - 20, topY - 52 - 18, 46, 30, 26, f.armorD, f.metal, C);
      // radar dish
      const a = t * 1.3, dx = Math.cos(a);
      g.save(); g.translate(x + 30, topY - 74);
      g.fillStyle = C(f.metal); g.fillRect(-2, 0, 4, 18);
      g.fillStyle = C(shade(f.armor, 0.2)); ell(g, 0, -4, Math.max(2, Math.abs(dx) * 22), 14); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke();
      g.fillStyle = f.light; ell(g, dx * 6, -4, 2.5, 2.5); g.fill(); g.restore();
      glow(g, x - 20, topY - 100, 10, f.color, 0.5 + 0.5 * Math.sin(t * 5));
    } else if (f.key === 'cobalt') {
      const h = 150, bw = 110, tw = 40, b0 = topY + 18;
      const gr = g.createLinearGradient(x - bw / 2, 0, x + bw / 2, 0);
      gr.addColorStop(0, C(shade(f.armor, 0.15))); gr.addColorStop(0.5, C(f.armor)); gr.addColorStop(1, C(f.armorD));
      g.fillStyle = gr; poly(g, [[x - bw / 2, b0], [x + bw / 2, b0], [x + tw / 2, b0 - h], [x - tw / 2, b0 - h]]); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1.5; g.stroke();
      for (const sx of [-0.55, 0.55]) { g.strokeStyle = rgba(f.color, 0.7); g.lineWidth = 2; g.beginPath(); g.moveTo(x + sx * bw / 2 * 0.8, b0 - 6); g.lineTo(x + sx * tw / 2 * 0.8, b0 - h + 8); g.stroke(); }
      const cy = b0 - h * 0.55;
      g.fillStyle = '#081016'; ell(g, x, cy, 20, 20); g.fill();
      g.fillStyle = f.light; ell(g, x, cy, 11 + Math.sin(t * 4) * 2, 11 + Math.sin(t * 4) * 2); g.fill();
      glow(g, x, cy, 70, f.color, 0.8);
      g.save(); g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 2; i++) {
        g.strokeStyle = rgba(f.color, 0.55); g.lineWidth = 2;
        g.beginPath(); g.ellipse(x, cy - 40 + i * 70, 80 - i * 14, 14, 0, (t * (1.5 - i) + i) % TAU, (t * (1.5 - i) + i) % TAU + 4.2); g.stroke();
      }
      g.restore();
      g.fillStyle = f.light; poly(g, [[x, b0 - h - 28], [x + 7, b0 - h - 8], [x, b0 - h], [x - 7, b0 - h - 8]]); g.fill(); glow(g, x, b0 - h - 14, 26, f.color, 0.8);
    } else {
      box(g, x, topY + 22, 130, 80, 58, f.armor, f.metal, C);
      g.fillStyle = C(f.armorD);
      for (let i = 0; i < 6; i++) { const sx = x - 58 + i * 23; poly(g, [[sx - 8, topY - 34], [sx + (i % 2 ? 3 : -3), topY - 62 - (i % 3) * 9], [sx + 8, topY - 34]]); g.fill(); }
      g.fillStyle = '#ff7a2a'; rr(g, x - 30, topY - 20, 60, 22, 4); g.fill(); glow(g, x, topY - 8, 60, '#ff5a1a', 0.7 + 0.3 * Math.sin(t * 7));
      g.fillStyle = '#1b0d08'; for (let i = 0; i < 5; i++) g.fillRect(x - 26 + i * 12, topY - 20, 3, 22);
      for (const sx of [-44, 46]) box(g, x + sx, topY - 30, 14, 14, 44, f.armorD, f.metal, C);
    }
    // turrets
    for (let i = 0; i < 2; i++) {
      const p = hqTurrets[i], tx = x + p.dx, ty = by + p.dy, a = (o.turret && o.turret[i]) || (i ? 0 : Math.PI);
      g.fillStyle = C(f.armorD); g.fillRect(tx - 12, ty - 4, 24, 14); g.fillStyle = C(shade(f.metal, 0.2)); ell(g, tx, ty - 4, 12, 6); g.fill();
      g.save(); g.translate(tx, ty - 8); g.rotate(a);
      g.fillStyle = C('#22262b'); g.fillRect(0, -3.5, 26, 7); g.fillStyle = C(f.color); g.fillRect(2, -3.5, 4, 7);
      if (o.tflash && o.tflash[i] > 0) glow(g, 30, 0, 18, '#ffcf6a', o.tflash[i]);
      g.restore();
      g.fillStyle = C(f.armor); ell(g, tx, ty - 9, 8, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.stroke();
    }
    // battle damage
    if (hp < 0.6) {
      const r = rng(fi * 77 + 3);
      for (let i = 0; i < Math.ceil((0.6 - hp) * 14); i++) {
        const sx = x + (r() - 0.5) * B.w * 0.9, sy = by - r() * 80;
        g.fillStyle = 'rgba(10,8,6,0.55)'; ell(g, sx, sy, 6 + r() * 10, 4 + r() * 6); g.fill();
        if (i % 3 === 0) glow(g, sx, sy, 16, '#ff6a1a', 0.5 + 0.5 * Math.sin(t * 9 + i));
      }
    }
    g.restore();
  }

  // ---------------- rock formations ----------------
  // ob.top = screen-space polygon of the top face (clockwise), ob.h = height in px
  function rock(g, ob, t) {
    const pts = ob.top, h = ob.h;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.4)'; poly(g, pts.map(([px, py]) => [px + h * 0.35, py + h + 6])); g.fill();
    for (let i = 0; i < pts.length; i++) {
      const p1 = pts[i], p2 = pts[(i + 1) % pts.length], dx = p2[0] - p1[0];
      if (dx >= 0) continue; // only faces that look toward the camera
      const nx = (p2[1] - p1[1]), lit = nx < 0 ? 0.1 : -0.15;
      const gr = g.createLinearGradient(0, Math.min(p1[1], p2[1]), 0, Math.max(p1[1], p2[1]) + h);
      gr.addColorStop(0, shade(ob.col || '#4a443d', lit)); gr.addColorStop(1, shade(ob.col || '#4a443d', -0.55));
      g.fillStyle = gr; poly(g, [p1, p2, [p2[0], p2[1] + h], [p1[0], p1[1] + h]]); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; g.stroke();
    }
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const gr = g.createRadialGradient(cx - 20, cy - 10, 4, cx, cy, 120);
    gr.addColorStop(0, shade(ob.col || '#4a443d', 0.28)); gr.addColorStop(1, shade(ob.col || '#4a443d', -0.05));
    g.fillStyle = gr; poly(g, pts); g.fill();
    g.strokeStyle = 'rgba(255,240,220,0.18)'; g.lineWidth = 1.5;
    g.beginPath(); for (let i = Math.floor(pts.length * 0.5); i < pts.length; i++) { const p = pts[i]; i === Math.floor(pts.length * 0.5) ? g.moveTo(p[0], p[1]) : g.lineTo(p[0], p[1]); } g.stroke();
    if (ob.cracks) { g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1; for (const c of ob.cracks) { g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(c[2], c[3]); g.lineTo(c[4], c[5]); g.stroke(); } }
    if (ob.crystals) for (const c of ob.crystals) crystal(g, c[0], c[1], c[2], c[3], t);
    g.restore();
  }
  function crystal(g, x, y, s, lean, t = 0) {
    g.save(); g.translate(x, y); g.rotate(lean);
    const gr = g.createLinearGradient(-6 * s, 0, 6 * s, 0);
    gr.addColorStop(0, VOIDL); gr.addColorStop(0.45, VOID); gr.addColorStop(1, '#4a1f7a');
    g.fillStyle = gr; poly(g, [[0, -36 * s], [7 * s, -10 * s], [4 * s, 0], [-4 * s, 0], [-7 * s, -12 * s]]); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -36 * s); g.lineTo(-1 * s, 0); g.stroke();
    g.restore();
    glow(g, x, y - 16 * s, 34 * s, VOID, 0.45 + 0.15 * Math.sin(t * 2 + x));
  }

  // ---------------- capture beacon ----------------
  function pylon(g, x, y, o = {}) {
    const col = o.color || NEUTRAL, t = o.t || 0;
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)'; ell(g, x + 6, y + 2, 18, 6); g.fill();
    const gr = g.createLinearGradient(x - 10, 0, x + 10, 0);
    gr.addColorStop(0, '#5a636d'); gr.addColorStop(0.5, '#323840'); gr.addColorStop(1, '#16191d');
    g.fillStyle = gr; poly(g, [[x - 11, y], [x + 11, y], [x + 6, y - 60], [x - 6, y - 60]]); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = col; g.fillRect(x - 1.5, y - 56, 3, 50); glow(g, x, y - 30, 26, col, 0.6);
    const fy = y - 80 + Math.sin(t * 2) * 4;
    g.fillStyle = shade(col, 0.4); poly(g, [[x, fy - 13], [x + 8, fy], [x, fy + 13], [x - 8, fy]]); g.fill();
    glow(g, x, fy, 34, col, 0.9);
    if (o.letter) text(g, o.letter, x, fy - 36, 30, shade(col, 0.5), { font: FT, weight: 900, glow: col, blur: 14, alpha: 0.85 + 0.15 * Math.sin(t * 23) });
    g.restore();
  }

  // ---------------- drop pod ----------------
  function pod(g, x, y, z, fi, o = {}) {
    const f = F[fi], open = o.open || 0;
    g.save();
    if (z > 0) {
      g.fillStyle = `rgba(0,0,0,${0.5 * Math.max(0.15, 1 - z / 900)})`; ell(g, x, y, 22, 8); g.fill();
      const sy = y - z;
      const tr = g.createLinearGradient(0, sy - 260, 0, sy);
      tr.addColorStop(0, 'rgba(255,140,40,0)'); tr.addColorStop(1, 'rgba(255,200,120,0.9)');
      g.fillStyle = tr; poly(g, [[x - 3, sy - 260], [x + 3, sy - 260], [x + 14, sy - 20], [x - 14, sy - 20]]); g.fill();
      glow(g, x, sy, 60, '#ff9a3a', 0.9);
    }
    g.translate(x, y - z);
    if (open > 0) {
      for (const sd of [-1, 1]) {
        g.save(); g.translate(sd * 10, 0); g.rotate(sd * open * 1.1);
        g.fillStyle = f.armorD; poly(g, [[0, 0], [sd * 4, -40], [sd * 14, -34], [sd * 14, 0]]); g.fill();
        g.fillStyle = f.color; g.fillRect(sd > 0 ? 8 : -12, -26, 4, 10); g.restore();
      }
      g.fillStyle = '#121417'; ell(g, 0, -2, 14, 5); g.fill();
    } else {
      g.fillStyle = f.armorD; poly(g, [[-15, -6], [-12, -46], [0, -60], [12, -46], [15, -6], [0, 4]]); g.fill();
      g.fillStyle = f.armor; poly(g, [[-6, -44], [0, -56], [6, -44], [6, -8], [-6, -8]]); g.fill();
      g.fillStyle = f.color; g.fillRect(-15, -26, 30, 4);
      g.fillStyle = '#121417'; poly(g, [[-15, -6], [-22, 2], [-12, 0]]); g.fill(); poly(g, [[15, -6], [22, 2], [12, 0]]); g.fill();
    }
    g.restore();
  }

  // ---------------- capital ship (passes over the battlefield) ----------------
  function capital(g, x, y, s, fi, t = 0) {
    const f = F[fi];
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.35)'; poly(g, [[-460, 120], [420, 110], [470, 150], [-420, 170]]); g.fill();
    const gr = g.createLinearGradient(0, -70, 0, 70);
    gr.addColorStop(0, '#4a525c'); gr.addColorStop(0.5, '#262b31'); gr.addColorStop(1, '#0d0f12');
    g.fillStyle = gr;
    poly(g, [[-430, -20], [-360, -54], [-120, -64], [-60, -96], [60, -96], [120, -60], [380, -40], [470, 0], [380, 36], [120, 56], [-120, 60], [-360, 48], [-430, 18]]);
    g.fill(); g.strokeStyle = '#0a0b0d'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#353b43'; poly(g, [[-40, -96], [40, -96], [30, -128], [-24, -128]]); g.fill();
    g.fillStyle = f.color; g.fillRect(-300, -6, 640, 5);
    for (let i = 0; i < 22; i++) { g.fillStyle = (i + Math.floor(t * 4)) % 5 ? rgba(f.light, 0.8) : '#ffffff'; g.fillRect(-280 + i * 28, -30, 8, 3); g.fillRect(-260 + i * 26, 22, 6, 3); }
    for (let i = 0; i < 4; i++) { glow(g, -440, -24 + i * 16, 50 + Math.sin(t * 20 + i) * 8, f.color, 0.9); }
    emblem(g, 230, -16, 60, fi, { glow: false });
    g.restore();
  }

  // ---------------- command-card icons ----------------
  function icon(g, name, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s / 24, s / 24);
    g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round';
    const L = (...p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]); g.stroke(); };
    switch (name) {
      case 'join': L(-10, 2, 0, -8, 10, 2); L(-10, 10, 0, 0, 10, 10); break;
      case 'push': L(-10, -8, -2, 0, -10, 8); L(0, -8, 8, 0, 0, 8); break;
      case 'hold': g.beginPath(); g.moveTo(0, -11); g.lineTo(10, -6); g.lineTo(8, 5); g.lineTo(0, 11); g.lineTo(-8, 5); g.lineTo(-10, -6); g.closePath(); g.stroke(); break;
      case 'focus': g.beginPath(); g.arc(0, 0, 8, 0, TAU); g.stroke(); L(0, -12, 0, -4); L(0, 4, 0, 12); L(-12, 0, -4, 0); L(4, 0, 12, 0); break;
      case 'grenade': g.beginPath(); g.arc(0, 3, 8, 0, TAU); g.stroke(); L(-3, -5, -3, -9, 5, -9); g.beginPath(); g.arc(7, -9, 3, 0, TAU); g.stroke(); break;
      case 'stim': L(-9, 9, 5, -5); L(2, -8, 8, -2); L(5, -5, 10, -10); L(-9, 9, -11, 11); break;
      case 'shield': g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; g.lineTo(Math.cos(a) * 11, Math.sin(a) * 11); } g.closePath(); g.stroke(); g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; g.lineTo(Math.cos(a) * 5, Math.sin(a) * 5); } g.closePath(); g.stroke(); break;
      case 'trooper': L(-11, 3, 9, -3); L(-2, 0, -4, 7); L(6, -2, 11, -4); break;
      case 'heavy': g.strokeRect(-11, -5, 18, 10); L(7, -6, 7, 6); L(-4, 5, -6, 10); break;
      case 'medic': g.fillRect(-3, -10, 6, 20); g.fillRect(-10, -3, 20, 6); break;
      case 'sniper': g.beginPath(); g.arc(0, 0, 10, 0, TAU); g.stroke(); L(0, -10, 0, -3); L(0, 3, 0, 10); L(-10, 0, -3, 0); L(3, 0, 10, 0); g.beginPath(); g.arc(0, 0, 1.6, 0, TAU); g.fill(); break;
      case 'pod': g.beginPath(); g.moveTo(0, -11); g.lineTo(6, -4); g.lineTo(6, 8); g.lineTo(-6, 8); g.lineTo(-6, -4); g.closePath(); g.stroke(); L(-6, 8, -10, 12); L(6, 8, 10, 12); break;
      case 'orbital': L(0, -12, 0, 4); L(-5, -2, 0, 4, 5, -2); g.beginPath(); g.ellipse(0, 9, 10, 3, 0, 0, TAU); g.stroke(); break;
      case 'walker': g.strokeRect(-8, -10, 16, 9); L(-5, -1, -9, 6, -6, 11); L(5, -1, 9, 6, 6, 11); L(8, -6, 13, -6); break;
      case 'capital': g.beginPath(); g.moveTo(-12, 2); g.lineTo(-6, -4); g.lineTo(12, -1); g.lineTo(-6, 5); g.closePath(); g.stroke(); L(-9, 9, -9, 12); L(-3, 9, -3, 12); L(3, 9, 3, 12); break;
      case 'sub': g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 4.5 : 11; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.stroke(); break;
    }
    g.restore();
  }

  // rank chevrons for subscribers / veterans
  function chevrons(g, x, y, n, col) {
    g.save(); g.strokeStyle = col; g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < n; i++) { g.beginPath(); g.moveTo(x - 4, y - i * 4 + 2); g.lineTo(x, y - i * 4 - 1); g.lineTo(x + 4, y - i * 4 + 2); g.stroke(); }
    g.restore();
  }

  // full-screen atmosphere: vignette + fine scanlines (drawn last)
  let scanPat = null;
  function overlay(g, W, H, o = {}) {
    const v = g.createRadialGradient(W / 2, H * 0.55, H * 0.35, W / 2, H * 0.55, H * 1.05);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${o.vig != null ? o.vig : 0.55})`);
    g.fillStyle = v; g.fillRect(0, 0, W, H);
    if (!scanPat) { const c = document.createElement('canvas'); c.width = 4; c.height = 3; const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, 0, 4, 1); scanPat = g.createPattern(c, 'repeat'); }
    if (o.scan !== false) { g.fillStyle = scanPat; g.fillRect(0, 0, W, H); }
  }

  // ---------------- game logo ----------------
  // the V mark: two blades around a void crystal
  function mark(g, x, y, s, o = {}) {
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100);
    if (o.glow !== false) glow(g, 0, 0, 110, VOID, 0.55);
    g.lineJoin = 'round';
    const blade = sd => [[sd * 12, 46], [sd * 62, -50], [sd * 40, -50], [sd * 4, 18]];
    for (const sd of [-1, 1]) {
      const gr = g.createLinearGradient(0, -50, 0, 46);
      gr.addColorStop(0, '#e9eef3'); gr.addColorStop(0.5, '#8d99a5'); gr.addColorStop(1, '#3c4650');
      g.fillStyle = gr; g.strokeStyle = '#07080a'; g.lineWidth = 6; poly(g, blade(sd)); g.stroke(); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 2; g.beginPath(); g.moveTo(sd * 60, -48); g.lineTo(sd * 10, 40); g.stroke();
    }
    const cg = g.createLinearGradient(-12, 0, 12, 0);
    cg.addColorStop(0, VOIDL); cg.addColorStop(0.5, VOID); cg.addColorStop(1, '#4a1f7a');
    g.fillStyle = cg; g.strokeStyle = '#07080a'; g.lineWidth = 5; poly(g, [[0, -58], [16, -18], [0, 8], [-16, -18]]); g.stroke(); g.fill();
    glow(g, 0, -22, 40, VOID, 0.9);
    g.restore();
  }
  function logo(g, x, y, size, align = 'center', o = {}) {
    g.save();
    g.font = `900 ${size}px ${FT}`; if ('letterSpacing' in g) g.letterSpacing = size * 0.06 + 'px';
    const w = g.measureText('VOIDFRONT').width, mw = size * 1.1;
    const total = (o.mark === false ? 0 : mw + size * 0.25) + w;
    let x0 = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    if (o.mark !== false) { mark(g, x0 + mw / 2, y - size * 0.02, size * 1.05, { glow: true }); x0 += mw + size * 0.25; }
    g.textAlign = 'left'; g.textBaseline = 'middle';
    glow(g, x0 + w / 2, y, w * 0.6, VOID, 0.35, 0.3);
    const gr = g.createLinearGradient(0, y - size / 2, 0, y + size / 2);
    gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.48, '#c3ccd5'); gr.addColorStop(0.52, '#7d8893'); gr.addColorStop(1, '#d9e0e6');
    g.lineJoin = 'round'; g.lineWidth = size * 0.1; g.strokeStyle = '#07080a'; g.strokeText('VOIDFRONT', x0, y);
    g.fillStyle = gr; g.fillText('VOIDFRONT', x0, y);
    g.fillStyle = VOIDL; g.fillRect(x0, y + size * 0.52, w * (o.underline || 0.35), Math.max(2, size * 0.05));
    g.restore();
  }

  BB.wart = { mark, logo, F, VOID, VOIDL, NEUTRAL, TILT, FT, FU, TAU, rgba, mix, shade, rng, glow, rr, poly, ell, text, textW, panel, panelPath, emblem, unit, walker, hq, hqTurrets, HQ_BASE, rock, crystal, pylon, pod, capital, icon, chevrons, overlay };
})();
