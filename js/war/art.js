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
      aliases: ['helios', 'amber', 'gold', 'orange', 'yellow', 'sun', 'h', '1', 'dorado', 'oro', 'amarillo', 'naranja', 'sol', 'ambar'] },
    { key: 'cobalt', name: 'COBALT SYNOD', short: 'COBALT', tag: 'COB', motto: 'We are the signal',
      color: '#2fd4ff', light: '#b8f4ff', armor: '#45546b', armorD: '#1d2533', metal: '#2a3240', cs: 'C0',
      aliases: ['cobalt', 'cyan', 'blue', 'teal', 'c', '2', 'cobalto', 'azul', 'cian', 'celeste'] },
    { key: 'ashen', name: 'ASHEN REAVERS', short: 'ASHEN', tag: 'ASH', motto: 'Burn the old worlds',
      color: '#ff4b4b', light: '#ffb8a0', armor: '#6a4a40', armorD: '#2b1d1a', metal: '#3a2c28', cs: 'RV',
      aliases: ['ashen', 'ash', 'red', 'crimson', 'reavers', 'reaver', 'r', '3', 'rojo', 'ceniza', 'cenizas', 'carmesi', 'saqueadores'] },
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
    if (o.skin != null && o.skin >= 0 && BB.wframes) return BB.wframes.draw(g, o.skin, x, y, w, h, o);   // faction console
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
  // (x,y) = feet on the ground. s = scale (1 ≈ 38 px tall). aim = screen-space angle.
  // Built from parts: jointed legs, belt and pouches, chest plate, two arms holding the weapon, helmet with visor.
  function unit(g, x, y, s, fi, cls, o = {}) {
    const f = o.pal || F[fi], fl = o.flash || 0;
    const C = c => fl > 0 ? mix(c, '#ffffff', Math.min(1, fl)) : c;
    const aim = o.aim || 0, dir = Math.cos(aim) >= 0 ? 1 : -1;
    const la = Math.max(-1.0, Math.min(1.0, Math.atan2(Math.sin(aim), Math.abs(Math.cos(aim))))) * 0.8;
    const k = cls === 'heavy' ? 1.18 : cls === 'sniper' ? 0.96 : 1;
    const armorL = shade(f.armor, 0.22), armorDD = shade(f.armorD, -0.35);
    g.save(); g.translate(x, y);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    // soft contact shadow, light from the upper left
    g.fillStyle = 'rgba(0,0,0,0.42)'; ell(g, 3 * s, 0.5, 11 * s * k, 4 * s * k); g.fill();
    if (o.fall) { g.rotate(o.fall * 1.5 * -dir); g.translate(0, o.fall * 3); }
    g.scale(s * dir * k, s * k);
    const ph = o.walk || 0, moving = !!o.moving;
    const step = moving ? Math.sin(ph) : 0, bob = moving ? Math.abs(Math.cos(ph)) * 1.3 : Math.sin(ph * 0.4) * 0.3;
    g.lineCap = 'round'; g.lineJoin = 'round';
    // legs: hip → knee → foot
    for (const i of [-1, 1]) {
      const sw = step * i, lift = Math.max(0, -sw) * 2.2;
      const hx = i * 2.4, hy = -11 + bob * 0.3, fx = hx + sw * 4, fy = -lift, kx = (hx + fx) / 2 + 1.6 + Math.abs(sw) * 0.8, ky = -5.6 - lift * 0.5;
      const col = i < 0 ? shade(f.armorD, -0.25) : f.armorD;
      g.strokeStyle = C('#0d0e10'); g.lineWidth = 5.2; g.beginPath(); g.moveTo(hx, hy); g.lineTo(kx, ky); g.lineTo(fx, fy - 1); g.stroke();
      g.strokeStyle = C(col); g.lineWidth = 3.6; g.stroke();
      g.fillStyle = C(i < 0 ? shade(f.armor, -0.2) : f.armor); ell(g, kx + 0.4, ky, 1.9, 1.8); g.fill();
      g.fillStyle = C('#141518'); rr(g, fx - 2.4, fy - 2.6, 5.6, 2.8, 1); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(fx - 2, fy - 2.6, 4, 0.8);
    }
    g.translate(0, -bob);
    // backpack by class
    if (cls === 'medic') {
      g.fillStyle = C('#d9dde2'); rr(g, -11.5, -23, 6.5, 12, 1.5); g.fill(); g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 0.8; g.stroke();
      g.fillStyle = '#3dff8a'; g.fillRect(-9.4, -20.5, 2.4, 6.4); g.fillRect(-11.2, -18.5, 6, 2.4);
    } else if (cls === 'heavy') {
      g.fillStyle = C(f.armorD); rr(g, -12.5, -24, 7.5, 14, 2); g.fill();
      g.fillStyle = C(armorDD); for (let i = 0; i < 3; i++) g.fillRect(-12, -21 + i * 4, 6.5, 1.2);
      g.fillStyle = C(f.color); g.fillRect(-12.5, -24, 7.5, 2);
    } else if (cls === 'sniper') {
      g.fillStyle = C(shade(f.armorD, -0.2)); poly(g, [[-9.5, -23], [-4, -25], [-3, -9], [-11, -11]]); g.fill();
    } else {
      g.fillStyle = C(f.armorD); rr(g, -10.5, -22, 5.5, 10, 1.5); g.fill();
      g.strokeStyle = C(armorDD); g.lineWidth = 0.8; g.beginPath(); g.moveTo(-8, -23); g.lineTo(-9.5, -28); g.stroke(); // antenna
    }
    // weapon geometry (shared by arms and gun)
    const recoil = (o.muzzle || 0) * 1.8;
    const px = 2.5, py = -15.5, ca = Math.cos(la), sa = Math.sin(la);
    const W2 = (u, v) => [px + (u - recoil) * ca - v * sa, py + (u - recoil) * sa + v * ca];
    const grip = W2(1.5, 1.6), fore = W2(cls === 'medic' ? 5 : 9, 1.2);
    // rear arm to the foregrip, behind the torso
    g.strokeStyle = C('#0d0e10'); g.lineWidth = 4.4; g.beginPath(); g.moveTo(-4.5, -19); g.lineTo(fore[0] - 3, fore[1] + 1.5); g.lineTo(...fore); g.stroke();
    g.strokeStyle = C(shade(f.armorD, -0.15)); g.lineWidth = 2.8; g.stroke();
    // rear shoulder
    g.fillStyle = C(shade(f.color, -0.45)); ell(g, -5.5, -19, 3.6, 3.4); g.fill();
    // torso: abdomen, chest plate, belt, pouches
    g.fillStyle = C(armorDD); rr(g, -5.5, -13, 11, 4, 1.5); g.fill();
    const gr = g.createLinearGradient(-7, -23, 7, -10);
    gr.addColorStop(0, C(armorL)); gr.addColorStop(0.55, C(f.armor)); gr.addColorStop(1, C(f.armorD));
    g.fillStyle = gr; poly(g, [[-6.8, -23], [6.8, -23], [7.4, -16], [5, -11.5], [-5, -11.5], [-7.4, -16]]); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 0.9; g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.moveTo(0, -22.5); g.lineTo(0, -12); g.moveTo(-6.5, -17.5); g.lineTo(6.5, -17.5); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.moveTo(-6.4, -22.6); g.lineTo(3, -22.6); g.stroke(); // rim light
    g.fillStyle = C('#1b1c1f'); g.fillRect(-6, -11.8, 12, 2.2);
    g.fillStyle = C(shade(f.armorD, 0.1)); g.fillRect(-5.5, -11.4, 2.6, 2.6); g.fillRect(-1.5, -11.4, 2.6, 2.6); g.fillRect(2.6, -11.4, 2.6, 2.6);
    g.fillStyle = f.light; g.fillRect(2, -21, 3, 1.4); g.fillStyle = C(f.color); g.fillRect(-6, -16.6, 2, 3);
    // head
    if (f.key === 'helios') {
      g.fillStyle = C(shade(f.armorD, -0.1)); rr(g, -2.2, -24.5, 5, 3, 1); g.fill(); // neck guard
      const hg = g.createRadialGradient(-2, -30, 1, 0, -27, 7.5);
      hg.addColorStop(0, C(shade(f.armor, 0.4))); hg.addColorStop(1, C(shade(f.armor, -0.15)));
      g.fillStyle = hg; poly(g, [[-5.8, -26], [-5.2, -31], [-1.5, -33.4], [3.5, -32.6], [6.4, -29], [6.4, -24.4], [1, -23.6], [-4.6, -23.8]]); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = '#14100a'; poly(g, [[0.6, -29.6], [6.6, -29.4], [6.6, -25.6], [1.4, -25.8]]); g.fill();
      g.fillStyle = f.light; poly(g, [[1.4, -29], [6.4, -28.8], [6.4, -27.2], [1.8, -27.4]]); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(-3.6, -31.6, 3, 1);
      glow(g, 4.5, -28, 7, f.color, 0.75);
    } else if (f.key === 'cobalt') {
      g.fillStyle = C('#15181d'); g.fillRect(-1.6, -24.5, 3.2, 3);
      const hg = g.createLinearGradient(-5, -34, 6, -22);
      hg.addColorStop(0, C(shade(f.armor, 0.35))); hg.addColorStop(1, C(shade(f.armor, -0.2)));
      g.fillStyle = hg; poly(g, [[-4.6, -34], [3.8, -34], [6.6, -28], [3.4, -22.6], [-4.6, -22.6], [-5.8, -28]]); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 0.9; g.stroke();
      g.strokeStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.moveTo(-5.4, -28.2); g.lineTo(6.2, -28.2); g.stroke();
      g.strokeStyle = C(f.armorD); g.lineWidth = 1; g.beginPath(); g.moveTo(-3, -34); g.lineTo(-5.6, -38.6); g.stroke();
      g.fillStyle = f.color; g.fillRect(-6.2, -39.4, 1.4, 1.4);
      g.fillStyle = '#000'; ell(g, 3.2, -28.6, 2.6, 2.6); g.fill();
      g.fillStyle = f.color; ell(g, 3.4, -28.6, 1.8, 1.8); g.fill(); g.fillStyle = '#fff'; ell(g, 3.8, -29, 0.6, 0.6); g.fill();
      glow(g, 3.4, -28.6, 9, f.color, 1);
    } else {
      g.fillStyle = C(shade(f.armor, -0.15));
      for (const p of [[[-3.5, -31], [-9, -39], [-1.5, -32.5]], [[2, -32.6], [6, -40], [5.4, -30.6]]]) { poly(g, p); g.fill(); }
      g.fillStyle = C('#d8cfc0'); poly(g, [[-9, -39], [-7.4, -36.4], [-8.2, -36.6]]); g.fill();
      const hg = g.createRadialGradient(-2, -30, 1, 0, -27, 7.5);
      hg.addColorStop(0, C(shade(f.armor, 0.3))); hg.addColorStop(1, C(shade(f.armor, -0.25)));
      g.fillStyle = hg; ell(g, 0, -27.6, 5.9, 5.8); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = C('#1c1412'); poly(g, [[0, -27], [6.2, -27.4], [5.4, -22.6], [1, -22.6]]); g.fill(); // jaw guard
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 0.6; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(1.6 + i * 1.4, -26.6); g.lineTo(1.6 + i * 1.4, -23.4); g.stroke(); }
      g.fillStyle = f.color; g.fillRect(0.8, -29.6, 5.4, 1.6);
      glow(g, 3.6, -28.8, 7, f.color, 0.9);
    }
    // weapon
    g.save(); g.translate(px, py); g.rotate(la); g.translate(-recoil, 0);
    let tip = 17;
    const gun = '#25292e', gunD = '#16181b', gunL = '#3c4249';
    if (cls === 'heavy') {
      g.fillStyle = C(gunL); rr(g, -8, -4, 26, 8, 2.2); g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 0.9; g.stroke();
      g.fillStyle = C(gunD); g.fillRect(-8, 1, 26, 3); g.fillStyle = C(f.color); g.fillRect(5, -4, 3, 8);
      g.fillStyle = '#0b0c0e'; g.fillRect(17, -4.6, 3.4, 9.2); g.fillStyle = C(gun); g.fillRect(2, 4, 4, 4);
      g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(-7, -3.6, 20, 1); tip = 20;
    } else if (cls === 'sniper') {
      g.fillStyle = C(gun); poly(g, [[-6, -1.2], [2, -1.6], [2, 1.6], [-6, 2.6]]); g.fill();
      g.fillStyle = C(gunD); g.fillRect(2, -1.3, 25, 2.6); g.fillRect(24, -1.9, 4, 3.8);
      g.fillStyle = C(gunL); rr(g, 4, -5, 10, 2.8, 1.2); g.fill(); g.fillStyle = f.light; g.fillRect(13, -4.6, 1.2, 2);
      g.strokeStyle = C(gunD); g.lineWidth = 0.8; g.beginPath(); g.moveTo(18, 1.3); g.lineTo(16, 5); g.moveTo(18, 1.3); g.lineTo(20, 5); g.stroke();
      tip = 28;
    } else if (cls === 'medic') {
      g.fillStyle = C(gun); rr(g, -2, -1.8, 11, 3.6, 1); g.fill(); g.fillStyle = C(gunD); g.fillRect(2, 1.8, 2.4, 3.6);
      g.fillStyle = '#3dff8a'; g.fillRect(4, -2.6, 2.4, 1); tip = 9;
    } else {
      g.fillStyle = C(gun); poly(g, [[-5, -1], [1, -2], [1, 2], [-5, 3]]); g.fill();          // stock
      g.fillStyle = C(gunL); g.fillRect(1, -2.2, 11, 4.2);                                   // receiver
      g.fillStyle = C(gunD); g.fillRect(12, -1.2, 6, 2.2); g.fillRect(5, 2, 2.6, 4.2);       // barrel, magazine
      g.fillStyle = C(gunD); g.fillRect(3, -3.6, 5, 1.4); g.fillStyle = f.light; g.fillRect(7.2, -3.5, 0.8, 1.2); // sight
      g.fillStyle = C(f.color); g.fillRect(1, -2.2, 2.2, 4.2);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(1, -2.2, 11, 0.8);
      tip = 18;
    }
    if (f.key === 'cobalt') { g.fillStyle = rgba(f.color, 0.9); g.fillRect(1, -0.4, tip - 4, 0.9); glow(g, tip - 2, 0, 5, f.color, 0.6); }
    if (o.muzzle > 0) {
      const mc = f.key === 'cobalt' ? f.color : '#ffcf6a';
      glow(g, tip + 3, 0, 14 + o.muzzle * 10, mc, o.muzzle);
      g.fillStyle = '#fff6d0'; poly(g, [[tip, -2.2], [tip + 10 * o.muzzle + 3, 0], [tip, 2.2]]); g.fill();
      g.fillStyle = rgba(mc, 0.8); poly(g, [[tip + 1, -0.6], [tip + 4, -4.5 * o.muzzle], [tip + 3, 0], [tip + 4, 4.5 * o.muzzle], [tip + 1, 0.6]]); g.fill();
    }
    g.restore();
    // front arm: shoulder → elbow → grip
    const ex = (4 + grip[0]) / 2 - 1.5, ey = (-19 + grip[1]) / 2 + 2.5;
    g.strokeStyle = C('#0d0e10'); g.lineWidth = 4.6; g.beginPath(); g.moveTo(4, -19); g.lineTo(ex, ey); g.lineTo(...grip); g.stroke();
    g.strokeStyle = C(f.armorD); g.lineWidth = 3; g.stroke();
    g.fillStyle = C(f.armor); ell(g, ex, ey, 1.7, 1.7); g.fill();
    g.fillStyle = C('#15171a'); ell(g, grip[0], grip[1], 1.6, 1.6); g.fill();
    // front shoulder pad
    const sg = g.createLinearGradient(1, -23, 7, -15);
    sg.addColorStop(0, C(shade(f.color, 0.25))); sg.addColorStop(1, C(shade(f.color, -0.3)));
    g.fillStyle = sg; poly(g, [[0.2, -21.5], [3, -23.4], [7.6, -22], [8.4, -17.6], [5, -16], [0.6, -17.4]]); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 0.9; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(2.4, -22.4, 3.6, 0.9);
    if (cls === 'medic') { g.fillStyle = '#ffffff'; g.fillRect(3.4, -21.2, 1.6, 4.2); g.fillRect(2.1, -19.9, 4.2, 1.6); }
    if (cls === 'heavy') { g.fillStyle = C(armorDD); g.fillRect(1, -18.2, 7, 1.2); }
    g.restore();
    unitFx(g, x, y, s, fi, cls, o);
  }
  function unitFx(g, x, y, s, fi, cls, o = {}) {
    const f = o.pal || F[fi], k = cls === 'heavy' ? 1.18 : cls === 'sniper' ? 0.96 : 1;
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

  // ---------------- vehicles: shared oblique-box helper ----------------
  // draws a ground-plane polygon with height: side walls (dark) then the lit top, rotated to a heading
  function slab(g, pts, h, heading, top, side, edge) {
    const cs = Math.cos(heading), sn = Math.sin(heading);
    const P = pts.map(([u, v]) => [u * cs - v * sn, (u * sn + v * cs) * TILT]);
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      if (b[0] - a[0] >= 0) continue;
      g.fillStyle = side; poly(g, [a, b, [b[0], b[1] + h], [a[0], a[1] + h]]); g.fill();
    }
    g.fillStyle = top; poly(g, P.map(([a, b]) => [a, b])); g.fill();
    if (edge) { g.strokeStyle = edge; g.lineWidth = 1; g.stroke(); }
    return P;
  }

  // ---------------- tank (each faction has its own chassis) ----------------
  function tank(g, x, y, s, fi, o = {}) {
    const f = F[fi], fl = o.flash || 0, C = c => fl > 0 ? mix(c, '#ffffff', Math.min(1, fl)) : c;
    const hd = o.heading || 0, am = o.aimW != null ? o.aimW : hd, t = o.t || 0;
    const hover = f.key === 'cobalt', lift = hover ? 8 + Math.sin(t * 3) * 1.5 : 0;
    g.save(); g.translate(x, y); g.scale(s, s);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    const HULL = o.part !== 'turret', TUR = o.part !== 'hull'; // the sprite baker renders hull and turret separately
    if (HULL) { g.fillStyle = 'rgba(0,0,0,0.45)'; g.save(); g.translate(6, 2); g.scale(1, TILT); g.rotate(hd); rr(g, -40, -24, 80, 48, 10); g.restore(); g.fill(); }
    if (hover && HULL) { g.save(); g.scale(1, TILT); g.rotate(hd); for (const v of [-14, 14]) glow(g, 0, v, 30, f.color, 0.5 + 0.2 * Math.sin(t * 9)); g.restore(); }
    g.translate(0, -lift - 10);
    // tracks / skirts
    if (!hover && HULL) {
      for (const v of [-19, 19]) {
        const P = slab(g, [[-38, v - 7], [38, v - 7], [42, v], [38, v + 7], [-38, v + 7], [-42, v]], 10, hd, C('#1d1e20'), C('#101113'));
        const tr = (o.dist || 0) % 8, cs = Math.cos(hd), sn = Math.sin(hd);
        g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1;
        for (let u = -36 + tr; u < 38; u += 8) { g.beginPath(); g.moveTo(u * cs - (v - 6) * sn, (u * sn + (v - 6) * cs) * TILT); g.lineTo(u * cs - (v + 6) * sn, (u * sn + (v + 6) * cs) * TILT); g.stroke(); }
      }
    }
    // hull
    const hull = f.key === 'helios' ? [[-36, -15], [30, -15], [40, -6], [40, 6], [30, 15], [-36, 15], [-40, 8], [-40, -8]]
      : f.key === 'cobalt' ? [[-34, -18], [20, -14], [44, 0], [20, 14], [-34, 18], [-40, 0]]
      : [[-38, -16], [26, -18], [44, -4], [44, 4], [26, 18], [-38, 16], [-44, 0]];
    g.translate(0, -8);
    if (HULL) {
    slab(g, hull, 12, hd, C(shade(f.armor, 0.1)), C(f.armorD), 'rgba(0,0,0,0.6)');
    slab(g, [[-30, -11], [-10, -11], [-10, 11], [-30, 11]], 0, hd, C(shade(f.armorD, -0.1)));
    // stripes and lights
    const cs = Math.cos(hd), sn = Math.sin(hd), Pt = (u, v) => [u * cs - v * sn, (u * sn + v * cs) * TILT];
    g.fillStyle = C(f.color); poly(g, [Pt(10, -15), Pt(16, -15), Pt(16, 15), Pt(10, 15)]); g.fill();
    for (const v of [-10, 10]) { const p = Pt(39, v); g.fillStyle = f.light; ell(g, p[0], p[1], 2, 1.5); g.fill(); glow(g, p[0], p[1], 9, f.light, 0.8); }
    if (f.key === 'ashen') for (let i = 0; i < 4; i++) { const p = Pt(-30 + i * 16, -17); g.fillStyle = C('#d8cfc0'); poly(g, [[p[0] - 2, p[1]], [p[0], p[1] - 8], [p[0] + 2, p[1]]]); g.fill(); }
    }
    // turret
    g.translate(0, -10);
    const ta = am;
    if (TUR) {
    slab(g, f.key === 'cobalt' ? [[-14, -12], [12, -10], [16, 0], [12, 10], [-14, 12]] : [[-16, -13], [12, -13], [17, -5], [17, 5], [12, 13], [-16, 13]], 9, ta, C(shade(f.armor, 0.2)), C(shade(f.armorD, 0.1)), 'rgba(0,0,0,0.6)');
    const tc = Math.cos(ta), ts = Math.sin(ta), Q = (u, v) => [u * tc - v * ts, (u * ts + v * tc) * TILT];
    const rec = (o.muzzle || 0) * 5;
    g.strokeStyle = C('#0e0f11'); g.lineWidth = 6.5; g.beginPath(); g.moveTo(...Q(12, 0)); g.lineTo(...Q(46 - rec, 0)); g.stroke();
    g.strokeStyle = C('#3a3f46'); g.lineWidth = 4; g.stroke();
    g.fillStyle = C('#0b0c0e'); const m = Q(46 - rec, 0); ell(g, m[0], m[1], 3.6, 3); g.fill();
    if (f.key === 'cobalt') { g.strokeStyle = rgba(f.color, 0.8); g.lineWidth = 1.2; g.beginPath(); g.moveTo(...Q(14, 0)); g.lineTo(...Q(44 - rec, 0)); g.stroke(); }
    const hatch = Q(-5, 0); g.fillStyle = C(shade(f.armorD, -0.2)); ell(g, hatch[0], hatch[1], 4.5, 3.4); g.fill();
    g.fillStyle = f.light; const sen = Q(4, -8); ell(g, sen[0], sen[1], 1.6, 1.2); g.fill();
    if (o.muzzle > 0) { glow(g, m[0] + tc * 8, m[1] + ts * 8 * TILT, 34 * o.muzzle + 12, '#ffcf6a', o.muzzle); }
    }
    g.restore();
  }

  // ---------------- gunship (flies; z = altitude in px) ----------------
  function gunship(g, x, y, z, s, fi, o = {}) {
    const f = F[fi], fl = o.flash || 0, C = c => fl > 0 ? mix(c, '#ffffff', Math.min(1, fl)) : c;
    const hd = o.heading || 0, t = o.t || 0, bank = o.bank || 0;
    g.save(); g.translate(x, y); g.scale(s, s);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    // ground shadow (the sprite baker renders shadow and body separately)
    if (o.part !== 'body') { g.save(); g.translate(z * 0.25, 0); g.scale(1, TILT); g.rotate(hd); g.fillStyle = 'rgba(0,0,0,0.28)';
    poly(g, [[46, 0], [10, -10], [-6, -38], [-18, -38], [-14, -10], [-40, -6], [-40, 6], [-14, 10], [-18, 38], [-6, 38], [10, 10]]); g.fill(); g.restore(); }
    if (o.part === 'shadow') { g.restore(); return; }
    g.translate(0, -z);
    const cs = Math.cos(hd), sn = Math.sin(hd), Pt = (u, v) => [u * cs - v * sn, (u * sn + v * cs) * TILT];
    // engines
    for (const v of [-30, 30]) { const p = Pt(-14, v); glow(g, p[0], p[1] + 8, 22, f.color, 0.6 + 0.3 * Math.sin(t * 20 + v)); }
    // wings, then body
    slab(g, [[10, -9], [-6, -40], [-20, -40], [-14, -9]], 4, hd, C(shade(f.armor, -0.05)), C(f.armorD), 'rgba(0,0,0,0.6)');
    slab(g, [[10, 9], [-6, 40], [-20, 40], [-14, 9]], 4, hd, C(shade(f.armor, -0.1)), C(f.armorD), 'rgba(0,0,0,0.6)');
    for (const v of [-32, 32]) slab(g, [[-4, v - 6], [-26, v - 6], [-26, v + 6], [-4, v + 6]], 8, hd, C(f.armorD), C(shade(f.armorD, -0.3)));
    slab(g, [[50, 0], [32, -9], [-36, -8], [-46, 0], [-36, 8], [32, 9]], 10, hd, C(shade(f.armor, 0.15)), C(f.armorD), 'rgba(0,0,0,0.6)');
    g.fillStyle = f.light; poly(g, [Pt(44, 0), Pt(30, -5), Pt(22, 0), Pt(30, 5)]); g.fill(); glow(g, ...Pt(34, 0), 14, f.color, 0.8);
    g.fillStyle = C(f.color); poly(g, [Pt(-8, -8), Pt(-2, -8), Pt(-2, 8), Pt(-8, 8)]); g.fill();
    const bl = Math.floor(t * 2) % 2; g.fillStyle = bl ? '#ff4040' : '#401010'; const wt = Pt(-12, -40); g.fillRect(wt[0] - 1.5, wt[1] - 1.5, 3, 3);
    g.fillStyle = bl ? '#40ff60' : '#103010'; const wt2 = Pt(-12, 40); g.fillRect(wt2[0] - 1.5, wt2[1] - 1.5, 3, 3);
    if (o.muzzle > 0) glow(g, ...Pt(52, 0), 26 * o.muzzle + 8, '#ffcf6a', o.muzzle);
    g.restore();
  }

  // ---------------- facility structures ----------------
  function building(g, b, x, y, col, t) {
    const lit = col || NEUTRAL;
    g.save();
    if (b.type === 'bunker') {
      g.fillStyle = 'rgba(0,0,0,0.4)'; ell(g, x + 10, y + 4, 54, 20); g.fill();
      box(g, x, y + 16, 90, 56, 28, '#3a3f45', '#4b5158', c => c);
      g.fillStyle = '#121417'; for (let i = 0; i < 4; i++) g.fillRect(x - 36 + i * 20, y - 2, 12, 4);
      for (let i = 0; i < 4; i++) { g.fillStyle = rgba(lit, 0.85); g.fillRect(x - 35 + i * 20, y - 1.4, 10, 2); }
      g.fillStyle = '#2a2e33'; g.fillRect(x - 30, y - 30, 16, 6); g.fillRect(x + 10, y - 30, 22, 6);
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x - 45, y - 28 - 56 * TILT, 90, 3);
      g.fillStyle = rgba(lit, 0.9); g.fillRect(x - 45, y + 13, 90, 3);
    } else if (b.type === 'tower') {
      g.fillStyle = 'rgba(0,0,0,0.4)'; ell(g, x + 30, y + 4, 30, 10); g.fill();
      box(g, x, y + 10, 34, 30, 18, '#33383e', '#454b52', c => c);
      g.strokeStyle = '#2a2e33'; g.lineWidth = 2.4;
      const top = y - 120;
      g.beginPath(); g.moveTo(x - 10, y - 8); g.lineTo(x - 3, top); g.moveTo(x + 10, y - 8); g.lineTo(x + 3, top); g.stroke();
      g.lineWidth = 1;
      for (let k = 0; k < 7; k++) { const yy = y - 8 - k * 16; g.beginPath(); g.moveTo(x - 10 + k, yy); g.lineTo(x + 10 - k - 1, yy - 16); g.moveTo(x + 10 - k, yy); g.lineTo(x - 10 + k + 1, yy - 16); g.stroke(); }
      g.fillStyle = '#4b5158'; ell(g, x + 8, top + 18, 10 * Math.abs(Math.cos(t * 0.8 + b.seed)), 8); g.fill();
      const on = Math.sin(t * 3 + b.seed) > 0;
      g.fillStyle = on ? '#ff3b3b' : '#401010'; g.fillRect(x - 2, top - 4, 4, 4); if (on) glow(g, x, top - 2, 14, '#ff3030', 0.9);
      g.fillStyle = rgba(lit, 0.9); g.fillRect(x - 17, y + 7, 34, 2);
    } else if (b.type === 'gen') {
      g.fillStyle = 'rgba(0,0,0,0.4)'; ell(g, x + 10, y + 4, 42, 16); g.fill();
      const gr = g.createLinearGradient(x - 34, 0, x + 34, 0);
      gr.addColorStop(0, '#565d65'); gr.addColorStop(0.4, '#3d434a'); gr.addColorStop(1, '#1d2024');
      g.fillStyle = gr; g.fillRect(x - 34, y - 44, 68, 44); ell(g, x, y, 34, 34 * TILT); g.fill();
      g.fillStyle = '#4b5158'; ell(g, x, y - 44, 34, 34 * TILT); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = '#121417'; ell(g, x, y - 44, 20, 20 * TILT); g.fill();
      const p = 0.6 + 0.4 * Math.sin(t * 4 + b.seed);
      g.fillStyle = rgba(lit, 0.9); ell(g, x, y - 44, 12 * p + 4, (12 * p + 4) * TILT); g.fill(); glow(g, x, y - 46, 40, lit, 0.7 * p);
      g.fillStyle = rgba(lit, 0.85); for (let i = 0; i < 3; i++) g.fillRect(x - 30, y - 34 + i * 11, 60, 2);
      g.strokeStyle = '#1c1f23'; g.lineWidth = 5; g.beginPath(); g.moveTo(x + 32, y - 14); g.bezierCurveTo(x + 52, y - 14, x + 52, y + 2, x + 66, y + 4); g.stroke();
    } else {
      g.fillStyle = 'rgba(0,0,0,0.4)'; ell(g, x + 10, y + 4, 50, 18); g.fill();
      box(g, x, y + 14, 80, 48, 20, '#3d3a33', '#4f4a42', c => c);
      const cr = rng(b.seed);
      for (let i = 0; i < 5; i++) {
        const cx = x - 32 + (i % 3) * 24 + cr() * 4, cy = y - 18 - Math.floor(i / 3) * 14, w = 18, h = 12;
        g.fillStyle = ['#4a4232', '#3c4036', '#4d3a2a'][i % 3]; g.fillRect(cx, cy - h, w, h);
        g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1; g.strokeRect(cx + 0.5, cy - h + 0.5, w - 1, h - 1);
        g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(cx, cy - h, w, 2);
      }
      g.fillStyle = rgba(lit, 0.9); g.fillRect(x - 40, y + 11, 80, 3);
    }
    g.restore();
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
  const hqTurrets = [{ dx: -140, dy: -HQ_BASE.h - 24 }, { dx: 140, dy: -HQ_BASE.h - 24 }];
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

  BB.wart = { mark, logo, F, VOID, VOIDL, NEUTRAL, TILT, FT, FU, TAU, rgba, mix, shade, rng, glow, rr, poly, ell, text, textW, panel, panelPath, emblem, unit, unitFx, walker, tank, gunship, building, slab, box, hq, hqTurrets, HQ_BASE, rock, crystal, pylon, pod, capital, icon, chevrons, overlay };
})();
