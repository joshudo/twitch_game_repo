// LAST LANTERN — renderer. A moonlit forest clearing; the lantern's light is the only safe place.
// Order: ground → shadows/entities (y-sorted) → treeline → darkness with light holes → glowing eyes → HUD.
(function () {
  const G = BB.ll, L = BB.LW, cfg = BB.cfg, T = (k, v) => BB.t(k, v);
  const SQ = L.SQ, sx = L.sx, sy = L.sy;
  const COL = BB.LCOL = { knight: '#d6dfee', archer: '#86d96f', mage: '#b994ff', cleric: '#ffd95e', keeper: '#ffb347', golem: '#e2c58f', militia: '#a8c0d4' };
  const TITLE = '"Cinzel", "Trajan Pro", Georgia, serif', BODY = '"Alegreya Sans", "Segoe UI", sans-serif';
  const TAU = Math.PI * 2;

  // ---------------- seeded random for the scenery ----------------
  let seed = 7;
  const sr = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

  // ---------------- ground ----------------
  const ground = mk(1920, 1080);
  (function paintGround() {
    const g = ground.getContext('2d');
    const bg = g.createRadialGradient(960, 600, 60, 960, 600, 1100);
    bg.addColorStop(0, '#2c3a2a'); bg.addColorStop(0.45, '#1c2a22'); bg.addColorStop(1, '#0b1416');
    g.fillStyle = bg; g.fillRect(0, 0, 1920, 1080);
    // moss blotches
    for (let i = 0; i < 260; i++) {
      const x = sr() * 1920, y = sr() * 1080, r = 20 + sr() * 90;
      g.fillStyle = sr() < 0.5 ? 'rgba(60,84,52,0.10)' : 'rgba(10,20,18,0.16)';
      g.beginPath(); g.ellipse(x, y, r, r * SQ, 0, 0, TAU); g.fill();
    }
    // dirt trails from every forest gap toward the lantern
    for (const l of BB.LLANES) {
      g.strokeStyle = 'rgba(74,62,44,0.55)'; g.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        g.lineWidth = 70 - k * 18;
        g.strokeStyle = k === 0 ? 'rgba(50,44,32,0.35)' : k === 1 ? 'rgba(70,58,40,0.35)' : 'rgba(90,74,50,0.25)';
        g.beginPath();
        const bx = l.x * 0.55 + (sr() - 0.5) * 60, by = l.y * 0.55 + (sr() - 0.5) * 60;
        g.moveTo(sx(l.x * 1.05), sy(l.y * 1.05)); g.quadraticCurveTo(sx(bx), sy(by), sx(l.x * 0.08), sy(l.y * 0.08)); g.stroke();
      }
    }
    // clearing of packed earth and flagstones around the lantern
    const cl = g.createRadialGradient(960, 590, 10, 960, 590, 260);
    cl.addColorStop(0, 'rgba(110,92,66,0.75)'); cl.addColorStop(0.6, 'rgba(84,70,50,0.45)'); cl.addColorStop(1, 'rgba(60,50,36,0)');
    g.fillStyle = cl; g.beginPath(); g.ellipse(960, 590, 260, 260 * SQ, 0, 0, TAU); g.fill();
    for (let ring = 0; ring < 3; ring++) {
      const R = 70 + ring * 44, n = 10 + ring * 6;
      for (let i = 0; i < n; i++) {
        const a = i / n * TAU + ring * 0.3 + (sr() - 0.5) * 0.12, w = 26 + sr() * 10;
        const x = 960 + Math.cos(a) * R, y = 590 + Math.sin(a) * R * SQ;
        g.fillStyle = `rgba(${120 + sr() * 30 | 0},${112 + sr() * 24 | 0},${100 + sr() * 20 | 0},${0.35 - ring * 0.08})`;
        g.beginPath(); g.ellipse(x, y, w * 0.55, w * 0.32, a, 0, TAU); g.fill();
      }
    }
    // grass tufts and pebbles
    for (let i = 0; i < 1400; i++) {
      const x = sr() * 1920, y = sr() * 1080;
      const d = Math.hypot((x - 960), (y - 590) / SQ);
      if (d < 200) continue;
      if (sr() < 0.8) {
        g.strokeStyle = `rgba(${70 + sr() * 50 | 0},${100 + sr() * 50 | 0},${60 + sr() * 30 | 0},${0.35 + sr() * 0.3})`; g.lineWidth = 1.4;
        for (let b = 0; b < 4; b++) { g.beginPath(); g.moveTo(x + b * 2 - 3, y); g.lineTo(x + b * 2 - 3 + (sr() - 0.5) * 8, y - 5 - sr() * 9); g.stroke(); }
      } else {
        g.fillStyle = 'rgba(120,120,110,0.35)'; g.beginPath(); g.ellipse(x, y, 3 + sr() * 4, 2 + sr() * 2, 0, 0, TAU); g.fill();
      }
    }
    // a few mushrooms that glow faintly in the dark
    for (let i = 0; i < 40; i++) {
      const x = sr() * 1920, y = 140 + sr() * 900;
      if (Math.hypot(x - 960, (y - 590) / SQ) < 320) continue;
      g.fillStyle = 'rgba(120,220,200,0.35)'; g.beginPath(); g.ellipse(x, y, 4, 2.5, 0, 0, TAU); g.fill();
    }
  })();

  // ---------------- treeline ----------------
  const trees = [];
  (function placeTrees() {
    const gap = a => BB.LLANES.some(l => { let d = Math.abs(((a - l.a) % 360 + 540) % 360 - 180); return d < 11; });
    for (let ring = 0; ring < 3; ring++) {
      const n = 46 + ring * 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 360 + sr() * 4;
        if (gap(a)) continue;
        const rr = 1.0 + ring * 0.11 + sr() * 0.06;
        const x = Math.cos(a * Math.PI / 180) * 990 * rr, y = Math.sin(a * Math.PI / 180) * 820 * rr;
        trees.push({ x, y, s: 0.85 + sr() * 0.6 + ring * 0.12, pine: sr() < 0.55, hue: sr() });
      }
    }
    trees.sort((a, b) => a.y - b.y);
  })();
  const treeLayer = mk(1920, 1080);
  (function paintTrees() {
    const g = treeLayer.getContext('2d');
    for (const t of trees) {
      const x = sx(t.x), y = sy(t.y), s = t.s * 1.25;
      if (x < -200 || x > 2120 || y < -200 || y > 1300) continue;
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.ellipse(x, y + 4, 60 * s, 22 * s, 0, 0, TAU); g.fill();
      g.fillStyle = '#1d140e'; g.fillRect(x - 6 * s, y - 40 * s, 12 * s, 44 * s);
      if (t.pine) {
        for (let k = 0; k < 4; k++) {
          const w = (64 - k * 12) * s, top = y - (60 + k * 38) * s, base = y - (12 + k * 34) * s;
          g.fillStyle = k % 2 ? '#0f2621' : '#12302a';
          g.beginPath(); g.moveTo(x - w, base); g.lineTo(x, top - 30 * s); g.lineTo(x + w, base); g.closePath(); g.fill();
          g.fillStyle = 'rgba(110,160,190,0.10)';   // moonlight on the left flank
          g.beginPath(); g.moveTo(x - w, base); g.lineTo(x, top - 30 * s); g.lineTo(x - w * 0.35, base); g.closePath(); g.fill();
        }
      } else {
        const blobs = 7;
        for (let k = 0; k < blobs; k++) {
          const a = k / blobs * TAU, r = 34 * s;
          const bx = x + Math.cos(a) * r * 0.9, by = y - 96 * s + Math.sin(a) * r * 0.6;
          g.fillStyle = k % 2 ? '#10281f' : '#143226'; g.beginPath(); g.arc(bx, by, 36 * s, 0, TAU); g.fill();
        }
        g.fillStyle = '#163829'; g.beginPath(); g.arc(x, y - 100 * s, 44 * s, 0, TAU); g.fill();
        g.fillStyle = 'rgba(120,170,200,0.10)'; g.beginPath(); g.arc(x - 16 * s, y - 118 * s, 28 * s, 0, TAU); g.fill();
      }
    }
    // the outer forest is just black
    const v = g.createRadialGradient(960, 590, 600, 960, 590, 1250);
    v.addColorStop(0, 'rgba(2,4,8,0)'); v.addColorStop(1, 'rgba(2,4,8,0.9)');
    g.fillStyle = v; g.fillRect(0, 0, 1920, 1080);
  })();

  // ---------------- darkness ----------------
  const DK = 0.5, dark = mk(960, 540), dg = dark.getContext('2d');
  function hole(x, y, r, a = 1) {
    const gr = dg.createRadialGradient(x * DK, y * DK, 0, x * DK, y * DK, r * DK);
    gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(0.55, `rgba(0,0,0,${a * 0.75})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
    dg.fillStyle = gr; dg.beginPath(); dg.arc(x * DK, y * DK, r * DK, 0, TAU); dg.fill();
  }
  function holeOval(x, y, r, a = 1) { dg.save(); dg.translate(x * DK, y * DK); dg.scale(1, SQ * 1.15); dg.translate(-x * DK, -y * DK); hole(x, y, r, a); dg.restore(); }

  // ---------------- small drawing helpers ----------------
  function txt(g, s, x, y, size, col, align = 'center', font = BODY, weight = 800, outline = 5) {
    g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
    if (outline) { g.lineJoin = 'round'; g.lineWidth = outline; g.strokeStyle = 'rgba(6,6,12,0.92)'; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function rr(g, x, y, w, h, r) { g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h); }
  function panel(g, x, y, w, h, a = 0.72, edge = 'rgba(255,214,140,0.35)') {
    g.fillStyle = `rgba(14,12,20,${a})`; rr(g, x, y, w, h, 14); g.fill();
    g.strokeStyle = edge; g.lineWidth = 2; g.stroke();
  }
  const skins = ['#f3d2b0', '#e8b98f', '#c98f62', '#9c6a45', '#6f4a31', '#f6dcc4'];
  const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  const fmt = t => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };

  // ---------------- wardens ----------------
  function drawHero(g, h, x, y, s, t) {
    const cls = h.cls, c = COL[cls];
    const moving = h.walkPrev !== h.walk; h.walkPrev = h.walk;
    const bob = moving ? Math.abs(Math.sin(h.walk)) * 3 : Math.sin(t * 2 + h.id) * 0.8;
    const f = h.face || 1, atk = h.atkT > 0 ? h.atkT / 0.25 : 0;
    g.save(); g.translate(x, y); g.scale(s, s);
    // ground marks: supporter gold, rally fire, shield wall
    if (h.gold > 0) { g.strokeStyle = `rgba(255,210,90,${0.5 + 0.3 * Math.sin(t * 6)})`; g.lineWidth = 3; g.beginPath(); g.ellipse(0, 0, 26, 11, 0, 0, TAU); g.stroke(); }
    if (h.rally > 0) {
      g.fillStyle = `rgba(255,140,40,${0.22 + 0.1 * Math.sin(t * 12 + h.id)})`; g.beginPath(); g.ellipse(0, 0, 24, 10, 0, 0, TAU); g.fill();
      for (let i = 0; i < 3; i++) { const a = t * 5 + i * 2.1 + h.id, fx = Math.cos(a) * 18, fy = Math.sin(a) * 7; g.fillStyle = 'rgba(255,170,60,0.8)'; g.beginPath(); g.moveTo(fx - 3, fy); g.quadraticCurveTo(fx, fy - 14 - (i * 3), fx + 3, fy); g.fill(); }
    }
    g.fillStyle = 'rgba(0,0,0,0.38)'; g.beginPath(); g.ellipse(0, 0, 16, 6, 0, 0, TAU); g.fill();
    if (h.down > 0) {
      // fallen: a faded body on the ground and a ring filling up until they get back up
      g.globalAlpha = 0.6; g.rotate(-Math.PI / 2 * f * 0.9);
      g.fillStyle = c; rr(g, -11, -26, 22, 22, 6); g.fill();
      g.fillStyle = skins[hash(h.name) % skins.length]; g.beginPath(); g.arc(0, -34, 8, 0, TAU); g.fill();
      g.restore();
      return;
    }
    const hit = h.hitT > 0;
    g.translate(0, -bob);
    // legs
    const step = moving ? Math.sin(h.walk) * 4 : 0;
    g.fillStyle = '#2a2230'; g.fillRect(-7, -10 + Math.max(0, step) * 0.3, 5, 10); g.fillRect(2, -10 + Math.max(0, -step) * 0.3, 5, 10);
    // body
    const body = cls === 'keeper' ? '#6a4a2e' : cls === 'cleric' ? '#f2ecda' : cls === 'militia' ? '#6b5a44' : cls === 'knight' ? '#8a93a6' : cls === 'archer' ? '#3f6a34' : '#4b3480';
    g.fillStyle = hit ? '#fff' : body; rr(g, -11, -32, 22, 24, 7); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2; g.stroke();
    g.fillStyle = c; g.fillRect(-11, -18, 22, 4);  // class sash
    // head
    const skin = skins[hash(h.name) % skins.length];
    g.fillStyle = hit ? '#fff' : skin; g.beginPath(); g.arc(0, -40, 9, 0, TAU); g.fill();
    g.fillStyle = '#1a1420'; g.fillRect(f * 2.5 - 1, -42, 2.2, 3); g.fillRect(f * 2.5 + 3.5 * f - 1, -42, 2.2, 3);
    // class gear
    if (cls === 'knight' || cls === 'militia') {
      g.fillStyle = cls === 'knight' ? '#b9c2d3' : '#5a4632';
      g.beginPath(); g.arc(0, -42, 10.5, Math.PI, 0); g.fill();
      if (cls === 'knight') { g.fillRect(-10.5, -43, 21, 3); g.fillStyle = '#c0392b'; g.fillRect(-2, -56, 4, 7); }
    }
    if (cls === 'knight') {
      // sword (swings on attack) and kite shield
      g.save(); g.translate(f * 12, -24); g.rotate(f * (-0.9 + atk * 2.2));
      g.fillStyle = '#e8eef6'; g.fillRect(-2, -30, 4, 30); g.fillStyle = '#7a5a2a'; g.fillRect(-6, -2, 12, 3); g.restore();
      g.save(); g.translate(-f * 10, -20);
      g.fillStyle = '#2c4a8a'; g.beginPath(); g.moveTo(-8, -10); g.lineTo(8, -10); g.lineTo(8, 2); g.lineTo(0, 12); g.lineTo(-8, 2); g.closePath(); g.fill();
      g.strokeStyle = '#d6dfee'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#ffd95e'; g.fillRect(-1.5, -7, 3, 14); g.fillRect(-5, -2, 10, 3); g.restore();
    } else if (cls === 'archer' || cls === 'militia') {
      if (cls === 'archer') { g.fillStyle = '#2f5a28'; g.beginPath(); g.moveTo(-11, -38); g.quadraticCurveTo(0, -60, 11, -38); g.lineTo(9, -44); g.quadraticCurveTo(0, -54, -9, -44); g.closePath(); g.fill(); }
      g.save(); g.translate(f * 13, -24);
      g.strokeStyle = '#8a5a2a'; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 14, -Math.PI / 2 * 0.95, Math.PI / 2 * 0.95, f < 0); g.stroke();
      g.strokeStyle = 'rgba(240,240,230,0.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, -13); g.lineTo(-f * atk * 8, 0); g.lineTo(0, 13); g.stroke();
      g.restore();
      g.fillStyle = '#6a4424'; g.fillRect(-f * 12 - 3, -34, 6, 16);
    } else if (cls === 'mage') {
      g.fillStyle = '#3a2470'; g.beginPath(); g.ellipse(0, -46, 16, 4, 0, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(-10, -47); g.quadraticCurveTo(2, -60, f * 10, -76); g.quadraticCurveTo(4, -60, 10, -47); g.closePath(); g.fill();
      g.fillStyle = '#ffd95e'; g.beginPath(); g.arc(f * 10, -76, 2.5, 0, TAU); g.fill();
      g.strokeStyle = '#5a3a1a'; g.lineWidth = 3; g.beginPath(); g.moveTo(f * 14, -2); g.lineTo(f * 16, -54); g.stroke();
      const og = 0.6 + 0.4 * Math.sin(t * 6 + h.id) + atk;
      g.fillStyle = `rgba(190,140,255,${0.25 * og})`; g.beginPath(); g.arc(f * 16, -58, 11, 0, TAU); g.fill();
      g.fillStyle = '#e8d4ff'; g.beginPath(); g.arc(f * 16, -58, 5, 0, TAU); g.fill();
    } else if (cls === 'cleric') {
      g.fillStyle = '#efe6cf'; g.beginPath(); g.arc(0, -41, 11, Math.PI * 0.95, Math.PI * 2.05); g.fill();
      g.strokeStyle = `rgba(255,220,110,${0.7 + 0.3 * Math.sin(t * 3)})`; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, -58, 10, 3.5, 0, 0, TAU); g.stroke();
      g.save(); g.translate(f * 13, -22); g.rotate(f * (-0.5 + atk * 1.4));
      g.fillStyle = '#7a5a2a'; g.fillRect(-1.5, -18, 3, 20); g.fillStyle = '#ffd95e'; g.beginPath(); g.arc(0, -20, 5, 0, TAU); g.fill(); g.restore();
    } else if (cls === 'keeper') {
      g.fillStyle = '#3a2a1c'; g.beginPath(); g.ellipse(0, -47, 15, 4.5, 0, 0, TAU); g.fill(); g.fillRect(-8, -56, 16, 9);
      g.fillStyle = '#d8d0c0'; g.beginPath(); g.moveTo(-6, -34); g.quadraticCurveTo(0, -24, 6, -34); g.fill(); // beard
      g.strokeStyle = '#4a3420'; g.lineWidth = 3; g.beginPath(); g.moveTo(f * 14, 0); g.lineTo(f * 14, -60); g.lineTo(f * 8, -64); g.stroke();
      g.fillStyle = '#ffcf6a'; g.fillRect(f * 8 - 4, -64, 8, 10);
    }
    g.restore();
  }
  function drawGolem(g, h, x, y, t) {
    const s = 1.35, f = h.face || 1, atk = h.atkT > 0 ? h.atkT / 0.25 : 0;
    g.save(); g.translate(x, y); g.scale(s, s);
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(0, 0, 34, 12, 0, 0, TAU); g.fill();
    const stone = h.hitT > 0 ? '#fff' : '#7d7466', dark = '#4e473e';
    g.fillStyle = dark; g.fillRect(-20, -18, 13, 18); g.fillRect(7, -18, 13, 18);
    g.fillStyle = stone; rr(g, -26, -66, 52, 50, 12); g.fill(); g.strokeStyle = '#2a251f'; g.lineWidth = 3; g.stroke();
    g.fillStyle = '#968c7c'; rr(g, -16, -84, 32, 22, 8); g.fill(); g.stroke();
    // arms
    g.save(); g.translate(f * 30, -52); g.rotate(f * (0.2 - atk * 1.2)); g.fillStyle = stone; rr(g, -8, 0, 16, 36, 7); g.fill(); g.stroke(); g.restore();
    g.save(); g.translate(-f * 30, -52); g.fillStyle = stone; rr(g, -8, 0, 16, 32, 7); g.fill(); g.stroke(); g.restore();
    // glowing runes
    const glow = 0.7 + 0.3 * Math.sin(t * 4);
    g.fillStyle = `rgba(255,205,90,${glow})`;
    g.fillRect(-9, -76, 6, 4); g.fillRect(4, -76, 6, 4);
    g.beginPath(); g.moveTo(0, -56); g.lineTo(7, -44); g.lineTo(0, -32); g.lineTo(-7, -44); g.closePath(); g.fill();
    g.fillStyle = 'rgba(80,140,60,0.8)'; g.fillRect(-24, -66, 14, 4); g.fillRect(12, -64, 10, 3); // moss
    g.restore();
  }

  // ---------------- monsters ----------------
  function blob(g, rx, ry, t, seedN, wob = 0.12, spikes = 0) {
    g.beginPath();
    const n = 18;
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU;
      let r = 1 + Math.sin(a * 3 + t * 3 + seedN) * wob + Math.sin(a * 5 - t * 2 + seedN * 2) * wob * 0.6;
      if (spikes && i % 2 === 0 && Math.sin(a) < 0.2) r += spikes;
      const px = Math.cos(a) * rx * r, py = Math.sin(a) * ry * r;
      i ? g.lineTo(px, py) : g.moveTo(px, py);
    }
    g.closePath();
  }
  const EYES = { wisp: '#9ff3ff', crawler: '#ff4a4a', spitter: '#9bff6a', brute: '#ffaa33', wyrm: '#c084ff', king: '#ff3b6b', mother: '#ffd23f' };
  function drawEnemy(g, e, x, y, t) {
    const hit = e.hitT > 0, body = hit ? '#e8e0ff' : '#140d24', rim = 'rgba(120,90,200,0.55)';
    const ph = e.walk || 0, f = e.face || 1;
    g.save(); g.translate(x, y);
    const spawnA = Math.min(1, (G.time - e.born) / 0.6);
    g.globalAlpha = spawnA;
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(0, 0, e.r * 1.1, e.r * 0.4, 0, 0, TAU); g.fill();
    if (e.type === 'wisp') {
      const hv = -22 - Math.sin(t * 5 + e.id) * 4;
      g.translate(0, hv);
      g.fillStyle = 'rgba(110,70,220,0.35)'; g.beginPath(); g.moveTo(-8, 0); g.quadraticCurveTo(-f * 26, 6, -f * 34, -2 + Math.sin(t * 9 + e.id) * 4); g.quadraticCurveTo(-f * 18, -10, 8, -4); g.fill();
      g.fillStyle = body; blob(g, 12, 13, t, e.id, 0.15); g.fill();
      g.strokeStyle = rim; g.lineWidth = 2; g.stroke();
    } else if (e.type === 'crawler') {
      g.strokeStyle = body; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) for (const sd of [-1, 1]) { const k = Math.sin(ph * 1.6 + i * 2 + (sd > 0 ? 1 : 0)) * 4; g.beginPath(); g.moveTo(sd * 8, -10); g.lineTo(sd * (20 + i * 3), -14 + k); g.lineTo(sd * (24 + i * 2), 0); g.stroke(); }
      g.fillStyle = body; g.save(); g.translate(0, -14); blob(g, 20, 13, t, e.id, 0.1, 0.35); g.fill(); g.strokeStyle = rim; g.lineWidth = 2; g.stroke(); g.restore();
    } else if (e.type === 'spitter') {
      const sway = Math.sin(ph) * 3;
      g.fillStyle = body; g.save(); g.translate(sway, -30); blob(g, 13, 30, t, e.id, 0.08); g.fill(); g.strokeStyle = rim; g.lineWidth = 2; g.stroke();
      g.fillStyle = `rgba(150,255,100,${0.45 + 0.3 * Math.sin(t * 4 + e.id) + (e.atkT || 0)})`; g.beginPath(); g.ellipse(0, 10, 8, 10, 0, 0, TAU); g.fill();
      g.restore();
    } else if (e.type === 'brute') {
      const lurch = Math.sin(ph * 0.8) * 3;
      g.fillStyle = body;
      g.fillRect(-20, -20 + lurch * 0.3, 12, 20); g.fillRect(8, -20 - lurch * 0.3, 12, 20);
      g.save(); g.translate(0, -44 + Math.abs(lurch) * 0.4); blob(g, 34, 28, t, e.id, 0.06, 0.12); g.fill(); g.strokeStyle = rim; g.lineWidth = 2.5; g.stroke();
      g.fillStyle = '#2a1f3a'; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * 14, -22); g.quadraticCurveTo(sd * 34, -40, sd * 30, -56); g.quadraticCurveTo(sd * 24, -36, sd * 6, -24); g.fill(); }
      g.save(); g.translate(f * 30, 4); g.rotate(f * (0.3 - (e.atkT || 0) * 3)); g.fillStyle = body; rr(g, -7, -4, 14, 34, 6); g.fill(); g.restore();
      g.restore();
    } else if (e.type === 'wyrm') {
      // the trail of its own body follows the head
      e.trail = e.trail || [];
      if (!e.trail.length || Math.hypot(e.trail[0].x - e.x, e.trail[0].y - e.y) > 16) { e.trail.unshift({ x: e.x, y: e.y }); if (e.trail.length > 14) e.trail.pop(); }
      for (let i = e.trail.length - 1; i >= 1; i--) {
        const p = e.trail[i], r = 34 - i * 1.6;
        g.fillStyle = i % 2 ? '#1a1030' : body; g.beginPath(); g.ellipse(sx(p.x) - x, sy(p.y) - y - 30, r, r * 0.8, 0, 0, TAU); g.fill();
        g.strokeStyle = rim; g.lineWidth = 2; g.stroke();
      }
      g.fillStyle = body; g.save(); g.translate(0, -36); blob(g, 50, 36, t, e.id, 0.05, 0.25); g.fill(); g.strokeStyle = rim; g.lineWidth = 3; g.stroke(); g.restore();
    } else if (e.type === 'king') {
      g.fillStyle = '#0d0818'; g.beginPath(); g.moveTo(-46, 0); g.quadraticCurveTo(-30 + Math.sin(t * 2) * 6, -60, -20, -120); g.lineTo(20, -120); g.quadraticCurveTo(30 + Math.sin(t * 2 + 1) * 6, -60, 46, 0); g.closePath(); g.fill();
      g.strokeStyle = rim; g.lineWidth = 3; g.stroke();
      g.fillStyle = body; g.beginPath(); g.ellipse(0, -128, 24, 26, 0, 0, TAU); g.fill(); g.stroke();
      g.fillStyle = '#c9a44a'; g.beginPath(); g.moveTo(-24, -146); for (let i = 0; i <= 6; i++) g.lineTo(-24 + i * 8, -146 - (i % 2 ? 0 : 20)); g.lineTo(24, -146); g.closePath(); g.fill();
      g.save(); g.translate(f * 44, -70); g.rotate(f * (0.4 - (e.atkT || 0) * 3)); g.fillStyle = '#3a2a5a'; g.fillRect(-4, -60, 8, 90); g.fillStyle = '#7a5aff'; g.beginPath(); g.arc(0, -64, 10, 0, TAU); g.fill(); g.restore();
    } else if (e.type === 'mother') {
      g.fillStyle = body;
      for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) { const k = Math.sin(ph + i * 1.5) * 6; g.strokeStyle = body; g.lineWidth = 6; g.beginPath(); g.moveTo(sd * 20, -40); g.quadraticCurveTo(sd * (60 + i * 8), -80 + k, sd * (70 + i * 6), 0); g.stroke(); }
      g.save(); g.translate(0, -56); blob(g, 62, 46, t, e.id, 0.06, 0.1); g.fill(); g.strokeStyle = rim; g.lineWidth = 3; g.stroke();
      g.fillStyle = `rgba(255,210,60,${0.25 + 0.15 * Math.sin(t * 3)})`; g.beginPath(); g.ellipse(0, 14, 34, 18, 0, 0, TAU); g.fill();
      g.restore();
    }
    g.restore();
  }
  // eyes are drawn after the darkness so they glow out of it
  function drawEyes(g, e, x, y, t) {
    const col = EYES[e.type], f = e.face || 1;
    const blink = Math.sin(t * 0.7 + e.id * 3) > 0.985;
    if (blink) return;
    const spawnA = Math.min(1, (G.time - e.born) / 0.6);
    let ey, sp, r, n = 2;
    if (e.type === 'wisp') { ey = -24 - Math.sin(t * 5 + e.id) * 4; sp = 5; r = 2.4; }
    else if (e.type === 'crawler') { ey = -18; sp = 6; r = 2.6; n = 4; }
    else if (e.type === 'spitter') { ey = -50; sp = 5; r = 2.6; }
    else if (e.type === 'brute') { ey = -52; sp = 10; r = 3.6; }
    else if (e.type === 'wyrm') { ey = -44; sp = 18; r = 6; }
    else if (e.type === 'king') { ey = -130; sp = 10; r = 5; }
    else { ey = -66; sp = 14; r = 4.5; n = 6; }
    g.save(); g.globalAlpha = spawnA; g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const row = n > 2 ? Math.floor(i / 2) : 0, sd = i % 2 ? 1 : -1;
      const ex = x + f * 4 + sd * sp * (1 + row * 0.6), eyy = y + ey - row * 9;
      const gr = g.createRadialGradient(ex, eyy, 0, ex, eyy, r * 4);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(ex, eyy, r * 4, 0, TAU); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, eyy, r * 0.9, r * 0.6, 0, 0, TAU); g.fill();
    }
    g.restore();
  }

  // ---------------- lantern, towers, bonfires ----------------
  function drawLantern(g, t) {
    const lan = G.lantern, x = sx(0), y = sy(0), k = lan.hp / lan.maxHp;
    const fl = 0.85 + Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.05;
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(x, y + 4, 54, 18, 0, 0, TAU); g.fill();
    // stone plinth
    g.fillStyle = '#4b4a52'; g.beginPath(); g.ellipse(x, y, 46, 16, 0, 0, TAU); g.fill();
    g.fillStyle = '#5e5d66'; g.fillRect(x - 46, y - 22, 92, 22); g.beginPath(); g.ellipse(x, y - 22, 46, 16, 0, 0, TAU); g.fill();
    g.fillStyle = '#6f6e78'; g.beginPath(); g.ellipse(x, y - 22, 40, 13, 0, 0, TAU); g.fill();
    // iron post
    g.fillStyle = '#1c1a22'; g.fillRect(x - 5, y - 110, 10, 90);
    g.fillRect(x - 16, y - 112, 32, 6);
    // the lantern housing
    const lx = x, ly = y - 150;
    const glow = g.createRadialGradient(lx, ly, 4, lx, ly, 90);
    const warm = k > 0.3 ? `255,${190 + 30 * fl | 0},110` : '255,120,80';
    glow.addColorStop(0, `rgba(${warm},${0.9 * fl})`); glow.addColorStop(1, `rgba(${warm},0)`);
    g.fillStyle = glow; g.beginPath(); g.arc(lx, ly, 90, 0, TAU); g.fill();
    g.fillStyle = lan.hitT > 0 ? '#fff' : '#26222c';
    g.beginPath(); g.moveTo(lx - 26, ly - 30); g.lineTo(lx + 26, ly - 30); g.lineTo(lx + 20, ly - 44); g.lineTo(lx, ly - 54); g.lineTo(lx - 20, ly - 44); g.closePath(); g.fill();
    g.fillRect(lx - 24, ly + 30, 48, 8);
    g.fillStyle = `rgba(255,${k > 0.3 ? 214 : 150},140,${0.55 + 0.2 * fl})`; g.fillRect(lx - 22, ly - 30, 44, 60);
    // flame
    const fh = 24 * (0.45 + 0.55 * k) * fl;
    g.fillStyle = k > 0.3 ? '#fff3c4' : '#ffb08a';
    g.beginPath(); g.moveTo(lx - 9, ly + 18); g.quadraticCurveTo(lx - 12, ly + 2, lx + Math.sin(t * 9) * 3, ly + 18 - fh * 1.6); g.quadraticCurveTo(lx + 12, ly + 2, lx + 9, ly + 18); g.closePath(); g.fill();
    g.fillStyle = k > 0.3 ? '#ff9a2a' : '#ff5a3a'; g.beginPath(); g.ellipse(lx, ly + 12, 6, 8, 0, 0, TAU); g.fill();
    g.strokeStyle = '#1c1a22'; g.lineWidth = 4;
    for (const dx of [-22, 0, 22]) { g.beginPath(); g.moveTo(lx + dx, ly - 30); g.lineTo(lx + dx, ly + 30); g.stroke(); }
    g.lineWidth = 3; g.beginPath(); g.arc(lx, ly - 58, 8, Math.PI, 0); g.stroke();
    // a small health arc around the plinth
    g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.beginPath(); g.ellipse(x, y - 4, 62, 22, 0, Math.PI * 0.1, Math.PI * 0.9); g.stroke();
    g.strokeStyle = k > 0.5 ? '#ffd27a' : k > 0.25 ? '#ff9a4a' : '#ff4a3a';
    g.beginPath(); g.ellipse(x, y - 4, 62, 22, 0, Math.PI * 0.9 - Math.PI * 0.8 * k, Math.PI * 0.9); g.stroke();
  }
  function drawTower(g, tw, t) {
    const x = sx(tw.x), y = sy(tw.y);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.ellipse(x, y, 30, 11, 0, 0, TAU); g.fill();
    g.strokeStyle = '#4a3420'; g.lineWidth = 6;
    g.beginPath(); g.moveTo(x - 22, y); g.lineTo(x - 14, y - 80); g.moveTo(x + 22, y); g.lineTo(x + 14, y - 80); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(x - 20, y - 20); g.lineTo(x + 18, y - 56); g.moveTo(x + 20, y - 20); g.lineTo(x - 18, y - 56); g.stroke();
    g.fillStyle = '#5c4128'; g.fillRect(x - 26, y - 92, 52, 14);
    g.fillStyle = '#3a2a1a'; g.beginPath(); g.moveTo(x - 30, y - 104); g.lineTo(x, y - 128); g.lineTo(x + 30, y - 104); g.closePath(); g.fill();
    g.fillStyle = '#6b5a44'; g.beginPath(); g.arc(x, y - 98, 7, 0, TAU); g.fill();
    g.strokeStyle = '#8a5a2a'; g.lineWidth = 2; g.beginPath(); g.arc(x + tw.face * 8, y - 96, 9, -1.3, 1.3, tw.face < 0); g.stroke();
  }
  function drawBonfire(g, b, t) {
    const x = sx(b.x), y = sy(b.y);
    g.strokeStyle = 'rgba(255,120,40,0.25)'; g.lineWidth = 2; g.setLineDash([8, 10]); g.beginPath(); g.ellipse(x, y, b.r, b.r * SQ, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#3a2414'; g.save(); g.translate(x, y); for (const a of [-0.5, 0.5, 0]) { g.save(); g.rotate(a); g.fillRect(-22, -4, 44, 8); g.restore(); } g.restore();
    for (let i = 0; i < 4; i++) {
      const h = 34 + Math.sin(t * 9 + i * 2) * 8, ox = (i - 1.5) * 7;
      g.fillStyle = i % 2 ? '#ff7a2a' : '#ffb347';
      g.beginPath(); g.moveTo(x + ox - 8, y - 2); g.quadraticCurveTo(x + ox, y - h * 1.2, x + ox + 8 + Math.sin(t * 7 + i) * 3, y - 2); g.fill();
    }
    g.fillStyle = '#fff1b0'; g.beginPath(); g.ellipse(x, y - 8, 6, 9, 0, 0, TAU); g.fill();
  }

  // ---------------- shots, strikes, zones, particles ----------------
  function drawShot(g, s, t) {
    if (s.beam) {
      const k = 1 - s.t / 0.35;
      g.strokeStyle = `rgba(255,240,150,${0.8 * k})`; g.lineWidth = 4 * k + 1;
      g.beginPath(); g.moveTo(sx(s.x), sy(s.y) - 40); g.lineTo(sx(s.tx), sy(s.ty) - 30); g.stroke();
      return;
    }
    const x = sx(s.x), y = sy(s.y) - (s.z || 0);
    if (s.kind === 'arrow') {
      const a = Math.atan2((s.vy || 0) * SQ, s.vx || 1);
      g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#e8dcc0'; g.lineWidth = 2.2; g.beginPath(); g.moveTo(-14, 0); g.lineTo(6, 0); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(9, 0); g.lineTo(4, -3); g.lineTo(4, 3); g.fill(); g.restore();
    } else if (s.kind === 'fire' || s.kind === 'ember') {
      const r = s.kind === 'fire' ? 9 : 6;
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 2.4); gr.addColorStop(0, '#fff2b0'); gr.addColorStop(0.4, '#ff8a2a'); gr.addColorStop(1, 'rgba(255,80,20,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r * 2.4, 0, TAU); g.fill();
    } else if (s.kind === 'light') {
      const gr = g.createRadialGradient(x, y, 0, x, y, 14); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.4, '#fff0a0'); gr.addColorStop(1, 'rgba(255,240,150,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill();
    } else if (s.kind === 'spit') {
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(sx(s.x), sy(s.y), 8, 3, 0, 0, TAU); g.fill();
      g.fillStyle = '#9bff6a'; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
      g.fillStyle = 'rgba(155,255,106,0.3)'; g.beginPath(); g.arc(x, y, 13, 0, TAU); g.fill();
    }
  }
  function drawStrike(g, s, t) {
    const x = sx(s.x), y = sy(s.y);
    if (s.kind === 'meteor') {
      const k = 1 - s.t / s.max;
      g.strokeStyle = `rgba(255,120,40,${0.4 + 0.4 * k})`; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y, s.r * k, s.r * k * SQ, 0, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(255,120,40,0.35)'; g.beginPath(); g.ellipse(x, y, s.r, s.r * SQ, 0, 0, TAU); g.stroke();
      const mx = x + 380 * (1 - k), my = y - 700 * (1 - k);
      const gr = g.createRadialGradient(mx, my, 0, mx, my, 46); gr.addColorStop(0, '#fff6d0'); gr.addColorStop(0.3, '#ff9a3a'); gr.addColorStop(1, 'rgba(255,60,20,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(mx, my, 46, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,150,60,0.5)'; g.lineWidth = 10; g.beginPath(); g.moveTo(mx, my); g.lineTo(mx + 120, my - 220); g.stroke();
    } else if (s.kind === 'arrow' && s.t < 0.3) {
      const k = s.t / 0.3;
      g.strokeStyle = '#efe4c8'; g.lineWidth = 2; g.beginPath(); g.moveTo(x - 30 * k, y - 300 * k); g.lineTo(x - 30 * k - 6, y - 300 * k - 22); g.stroke();
    }
  }
  function drawZone(g, z, t) {
    const x = sx(z.x), y = sy(z.y), k = z.t / z.max;
    if (z.kind === 'burn') {
      g.fillStyle = `rgba(255,90,30,${0.18 * k + 0.05 * Math.sin(t * 20)})`; g.beginPath(); g.ellipse(x, y, z.r, z.r * SQ, 0, 0, TAU); g.fill();
    } else if (z.kind === 'holy') {
      g.strokeStyle = `rgba(255,236,150,${0.55 * k})`; g.lineWidth = 4; g.beginPath(); g.ellipse(x, y, z.r, z.r * SQ, 0, 0, TAU); g.stroke();
      g.fillStyle = `rgba(255,236,150,${0.12 * k})`; g.fill();
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + t; g.fillStyle = `rgba(255,240,180,${0.6 * k})`; g.fillRect(x + Math.cos(a) * z.r - 2, y + Math.sin(a) * z.r * SQ - 30 - ((t * 60 + i * 20) % 60), 3, 12); }
    } else if (z.kind === 'shock' || z.kind === 'slam') {
      const r = z.r * (1 - k * 0.7);
      g.strokeStyle = z.kind === 'shock' ? `rgba(170,210,255,${k})` : `rgba(190,120,255,${k})`; g.lineWidth = 8 * k + 1;
      g.beginPath(); g.ellipse(x, y, r, r * SQ, 0, 0, TAU); g.stroke();
    }
  }

  // ---------------- name tags and bubbles ----------------
  function tag(g, h, x, y, small) {
    const lvl = h.kind === 'hero' && G.stats[h.user] ? G.lvlOf(G.stats[h.user].xp) : 0;
    const size = small ? 15 : 19;
    const name = h.name.length > 16 ? h.name.slice(0, 15) + '…' : h.name;
    g.font = `800 ${size}px ${BODY}`;
    const nw = g.measureText(name).width;
    const lab = lvl ? T('lvl', { n: lvl }) : '';
    g.font = `800 ${size - 5}px ${BODY}`; const lw = lab ? g.measureText(lab).width + 10 : 0;
    const total = nw + lw;
    let cx = x - total / 2;
    txt(g, name, cx + nw / 2, y, size, h.kind === 'golem' ? '#ffd27a' : h.gold > 0 ? '#ffe9a0' : '#fff', 'center', BODY, 800, 4);
    if (lab) txt(g, lab, cx + nw + lw / 2 + 2, y + 1, size - 5, COL[h.cls], 'center', BODY, 800, 3);
    if (h.kind === 'hero' && h.powerCd <= 0 && h.down <= 0) {
      const px = x - total / 2 - 12, pulse = 0.6 + 0.4 * Math.sin(G.time * 6);
      g.fillStyle = `rgba(255,226,120,${pulse})`; g.beginPath();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, r = i % 2 ? 3 : 7; g.lineTo(px + Math.cos(a) * r, y + Math.sin(a) * r); }
      g.fill();
    }
    if (h.hp < h.maxHp && h.down <= 0) {
      const w = 44, k = h.hp / h.maxHp;
      g.fillStyle = 'rgba(0,0,0,0.7)'; g.fillRect(x - w / 2 - 1, y + size / 2 + 2, w + 2, 6);
      g.fillStyle = k > 0.5 ? '#7fe07a' : k > 0.25 ? '#ffc04a' : '#ff5a4a'; g.fillRect(x - w / 2, y + size / 2 + 3, w * k, 4);
    }
    if (h.down > 0 && h.kind === 'hero') txt(g, Math.ceil(h.down) + 's', x, y + 22, 15, '#ffb0a0', 'center', BODY, 800, 3);
  }
  function bubble(g, h, x, y) {
    const s = h.say; if (!s) return;
    const a = Math.min(1, s.t * 6, (5 - s.t) * 2);
    g.globalAlpha = a;
    g.font = `700 17px ${BODY}`;
    const w = Math.min(320, g.measureText(s.text).width + 22);
    const bx = x - w / 2, by = y - 40;
    g.fillStyle = 'rgba(250,244,230,0.95)'; rr(g, bx, by, w, 30, 12); g.fill();
    g.beginPath(); g.moveTo(x - 6, by + 30); g.lineTo(x, by + 40); g.lineTo(x + 6, by + 30); g.fill();
    g.fillStyle = '#1e1a24'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let tx = s.text; while (g.measureText(tx).width > w - 18 && tx.length > 3) tx = tx.slice(0, -2);
    g.fillText(tx === s.text ? tx : tx + '…', x, by + 15);
    g.globalAlpha = 1;
  }

  // ---------------- HUD ----------------
  function topBar(g, t) {
    const grad = g.createLinearGradient(0, 0, 0, 110);
    grad.addColorStop(0, 'rgba(6,6,12,0.85)'); grad.addColorStop(1, 'rgba(6,6,12,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 1920, 110);
    // title
    flameIcon(g, 46, 46, 1, t);
    txt(g, T('title'), 76, 44, 34, '#ffd890', 'left', TITLE, 900, 0);
    // state + timer
    let head = '', sub = '', prog = -1;
    if (G.state === 'camp') { head = T('camp'); sub = G.countdown != null ? T('camp_start', { t: Math.ceil(G.countdown) }) : T('camp_wait'); }
    else if (G.state === 'night') {
      head = T('night', { n: G.night });
      if (G.timer < cfg.nightTime) { sub = T('until_dawn', { t: fmt(cfg.nightTime - Math.max(0, G.timer)) }); prog = Math.max(0, G.timer) / cfg.nightTime; }
      else { sub = T('clearing'); prog = 1; }
    } else if (G.state === 'dawn') { head = T('dawn'); sub = T('dawn_title', { n: G.night }); }
    else { head = T('fallen'); sub = T('f_next', { t: Math.ceil(G.timer) }); }
    if (G.state !== 'fallen') txt(g, head, 960, 36, 40, G.state === 'dawn' ? '#ffe3a3' : G.state === 'fallen' ? '#ff9a8a' : '#f4e6c8', 'center', TITLE, 900, 6);
    if (G.state !== 'fallen') txt(g, sub, 960, 72, 19, '#cbb999', 'center', BODY, 800, 4);
    if (prog >= 0) {
      const w = 420, x = 960 - w / 2, y = 88;
      g.fillStyle = 'rgba(0,0,0,0.6)'; rr(g, x, y, w, 8, 4); g.fill();
      const pg = g.createLinearGradient(x, 0, x + w, 0); pg.addColorStop(0, '#3a4a8a'); pg.addColorStop(1, '#ffb070');
      g.fillStyle = pg; rr(g, x, y, w * prog, 8, 4); g.fill();
      // little sun at the end of the bar
      g.fillStyle = '#ffd27a'; g.beginPath(); g.arc(x + w + 12, y + 4, 6, 0, TAU); g.fill();
    }
    // record + wardens
    const best = G.best.night ? T('best', { n: G.best.night }) : T('best_none');
    txt(g, best, 1890, 36, 24, '#ffd890', 'right', TITLE, 800, 5);
    const n = G.viewers().length;
    txt(g, n === 1 ? T('warden1') : T('wardens', { n }), 1890, 68, 19, '#cbb999', 'right', BODY, 800, 4);
    // lantern health, big, under the title
    const lan = G.lantern, k = lan.hp / lan.maxHp;
    if (G.state !== 'camp') {
      const w = 260, x = 76, y = 70;
      g.fillStyle = 'rgba(0,0,0,0.65)'; rr(g, x, y, w, 14, 7); g.fill();
      g.fillStyle = k > 0.5 ? '#ffc864' : k > 0.25 ? '#ff9a4a' : `rgba(255,74,58,${0.7 + 0.3 * Math.sin(t * 10)})`; rr(g, x, y, Math.max(0, w * k), 14, 7); g.fill();
      txt(g, Math.ceil(lan.hp) + ' / ' + lan.maxHp, x + w + 12, y + 7, 15, '#e8d8b8', 'left', BODY, 800, 3);
    }
  }
  function flameIcon(g, x, y, s, t) {
    g.save(); g.translate(x, y); g.scale(s, s);
    const gl = g.createRadialGradient(0, 0, 2, 0, 0, 28); gl.addColorStop(0, 'rgba(255,190,90,0.55)'); gl.addColorStop(1, 'rgba(255,190,90,0)');
    g.fillStyle = gl; g.beginPath(); g.arc(0, 0, 28, 0, TAU); g.fill();
    g.fillStyle = '#ff9a2a'; g.beginPath(); g.moveTo(-10, 12); g.quadraticCurveTo(-14, -4, Math.sin(t * 8) * 2, -20); g.quadraticCurveTo(14, -4, 10, 12); g.closePath(); g.fill();
    g.fillStyle = '#fff1b8'; g.beginPath(); g.moveTo(-5, 12); g.quadraticCurveTo(-6, 2, 0, -8); g.quadraticCurveTo(6, 2, 5, 12); g.closePath(); g.fill();
    g.restore();
  }
  function roster(g, t) {
    const list = G.heroes.filter(h => h.kind === 'hero');
    if (!list.length) return;
    const max = list.length > 14 ? 13 : 14, rows = list.slice().sort((a, b) => b.kills - a.kills).slice(0, max);
    const rowH = 34, h = rows.length * rowH + 16 + (list.length > max ? 28 : 0);
    const x = 22, y = 118, w = 300;
    panel(g, x, y, w, h, 0.6, 'rgba(255,214,140,0.22)');
    rows.forEach((hh, i) => {
      const ry = y + 8 + i * rowH + rowH / 2;
      g.fillStyle = COL[hh.cls]; g.beginPath(); g.arc(x + 22, ry, 10, 0, TAU); g.fill();
      txt(g, T('c_' + hh.cls)[0], x + 22, ry + 1, 13, '#151220', 'center', BODY, 900, 0);
      const s = G.stats[hh.user], lvl = s ? G.lvlOf(s.xp) : 1;
      const nm = hh.name.length > 14 ? hh.name.slice(0, 13) + '…' : hh.name;
      txt(g, nm, x + 42, ry - 3, 17, hh.down > 0 ? '#8a8090' : '#f4ead8', 'left', BODY, 800, 0);
      txt(g, T('lvl', { n: lvl }), x + 196, ry - 3, 13, COL[hh.cls], 'left', BODY, 800, 0);
      txt(g, String(hh.kills), x + w - 16, ry - 3, 16, '#ffd890', 'right', BODY, 800, 0);
      const k = hh.down > 0 ? 0 : hh.hp / hh.maxHp;
      g.fillStyle = 'rgba(255,255,255,0.1)'; g.fillRect(x + 42, ry + 9, 150, 3);
      g.fillStyle = hh.rally > 0 ? '#ffb347' : '#7fe07a'; g.fillRect(x + 42, ry + 9, 150 * k, 3);
      if (hh.powerCd <= 0 && hh.down <= 0) txt(g, '✦', x + 236, ry - 2, 16, `rgba(255,226,120,${0.6 + 0.4 * Math.sin(t * 6)})`, 'center', BODY, 800, 0);
    });
    if (list.length > max) txt(g, `+${list.length - max}`, x + w / 2, y + h - 18, 16, '#cbb999', 'center', BODY, 800, 0);
  }
  function chip(g, x, y, label, cmd, col) {
    g.font = `800 15px ${BODY}`; const lw = g.measureText(label).width;
    g.font = `800 21px ${BODY}`; const cw = g.measureText(cmd).width;
    const w = Math.max(lw, cw) + 28;
    g.fillStyle = 'rgba(255,255,255,0.06)'; rr(g, x, y, w, 56, 10); g.fill();
    g.strokeStyle = col; g.globalAlpha = 0.5; g.lineWidth = 1.5; g.stroke(); g.globalAlpha = 1;
    txt(g, label, x + w / 2, y + 15, 15, col, 'center', BODY, 800, 0);
    txt(g, cmd, x + w / 2, y + 38, 21, '#fff', 'center', BODY, 800, 0);
    return w;
  }
  function bottomBar(g, t) {
    const y = 1004;
    const grad = g.createLinearGradient(0, 960, 0, 1080);
    grad.addColorStop(0, 'rgba(6,6,12,0)'); grad.addColorStop(1, 'rgba(6,6,12,0.85)');
    g.fillStyle = grad; g.fillRect(0, 960, 1920, 120);
    if (G.state === 'dawn' && G.chosen < 0) {
      txt(g, T('dawn_vote'), 960, y + 30, 30, '#ffe3a3', 'center', TITLE, 900, 6);
      return;
    }
    let x = 24;
    x += chip(g, x, y, T('k_join'), BB.cmd('join'), '#ffd890') + 10;
    x += chip(g, x, y, T('k_class'), [BB.cmd('knight'), BB.cmd('archer'), BB.cmd('mage'), BB.cmd('cleric')].join('  '), '#b994ff') + 10;
    x += chip(g, x, y, T('k_power'), BB.cmd('power'), '#ffe27a') + 10;
    chip(g, x, y, T('k_rally'), T('k_rally_d'), '#ffb347');
    // support prices, right aligned
    const m = v => cfg.currency + v;
    const items = [[m(cfg.tierOil), T('s_oil')], [m(cfg.tierFlare), T('s_flare')], [m(cfg.tierGolem), T('s_golem')], [m(cfg.tierDawn), T('s_dawn')]];
    let rx = 1896;
    for (let i = items.length - 1; i >= 0; i--) {
      g.font = `800 15px ${BODY}`; const w = Math.max(g.measureText(items[i][1]).width, 40) + 24;
      rx -= w;
      g.fillStyle = 'rgba(255,190,90,0.08)'; rr(g, rx, y, w, 56, 10); g.fill();
      txt(g, items[i][0], rx + w / 2, y + 20, 22, '#ffd27a', 'center', BODY, 900, 0);
      txt(g, items[i][1], rx + w / 2, y + 42, 13, '#e8cfa0', 'center', BODY, 800, 0);
      rx -= 8;
    }
    txt(g, T('support'), rx - 6, y + 28, 15, '#a89878', 'right', BODY, 800, 0);
  }
  function callouts(g, t) {
    let smallY = 232;
    for (const c of G.callouts) {
      const a = Math.min(1, c.t * 5, (c.dur - c.t) * 2.5);
      if (a <= 0) continue;
      g.globalAlpha = a;
      if (c.big) {
        const s = 1 + Math.max(0, 0.25 - c.t) * 1.2;
        g.save(); g.translate(960, 262); g.scale(s, s);
        txt(g, c.text, 0, 0, 74, c.col, 'center', TITLE, 900, 10);
        if (c.sub) txt(g, c.sub, 0, 58, 26, '#efe2c8', 'center', BODY, 800, 6);
        g.restore();
      } else {
        txt(g, c.text, 960, smallY, c.small ? 26 : 34, c.col, 'center', TITLE, 900, 6);
        if (c.sub) txt(g, c.sub, 960, smallY + 30, 19, '#efe2c8', 'center', BODY, 800, 4);
        smallY += c.sub ? 66 : 42;
      }
      g.globalAlpha = 1;
    }
  }
  function feedBox(g) {
    let y = 960;
    for (let i = G.feed.length - 1; i >= 0; i--) {
      const f = G.feed[i], a = Math.min(1, (7 - f.t) * 1.5, f.t * 6);
      g.globalAlpha = a; txt(g, f.text, 1896, y, 18, f.col, 'right', BODY, 800, 4); g.globalAlpha = 1;
      y -= 28;
    }
  }
  function bossBar(g, t) {
    const e = G.bossAlive; if (!e || e.hp <= 0) return;
    const w = 700, x = 960 - w / 2, y = 128, k = e.hp / e.maxHp;
    txt(g, T('boss_' + e.type), 960, y - 4, 22, '#d8b8ff', 'center', TITLE, 900, 5);
    g.fillStyle = 'rgba(0,0,0,0.7)'; rr(g, x, y + 12, w, 14, 7); g.fill();
    const bg = g.createLinearGradient(x, 0, x + w, 0); bg.addColorStop(0, '#5a2aa0'); bg.addColorStop(1, '#c084ff');
    g.fillStyle = bg; rr(g, x, y + 12, w * k, 14, 7); g.fill();
  }
  function lanes(g, t) {
    for (const w of G.warn) {
      const l = w.lane, x = sx(l.x * 0.86), y = sy(l.y * 0.86), a = 0.5 + 0.5 * Math.sin(t * 10);
      const gr = g.createRadialGradient(x, y, 0, x, y, 170);
      gr.addColorStop(0, `rgba(255,60,60,${0.35 * a})`); gr.addColorStop(1, 'rgba(255,60,60,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, 170, 0, TAU); g.fill();
      const ang = Math.atan2(-l.y * SQ, -l.x);
      for (let i = 0; i < 3; i++) {
        const d = 40 + i * 34 + (t * 60 % 34);
        const cx = x + Math.cos(ang) * d, cy = y + Math.sin(ang) * d;
        g.save(); g.translate(cx, cy); g.rotate(ang);
        g.strokeStyle = `rgba(255,110,90,${0.8 - i * 0.2})`; g.lineWidth = 5; g.beginPath(); g.moveTo(-10, -14); g.lineTo(4, 0); g.lineTo(-10, 14); g.stroke();
        g.restore();
      }
    }
  }

  // ---------------- overlays ----------------
  function campOverlay(g, t) {
    const pulse = 0.85 + 0.15 * Math.sin(t * 2.4);
    txt(g, T('title'), 960, 190, 96, '#ffd890', 'center', TITLE, 900, 12);
    txt(g, T('camp_line1'), 960, 252, 28, '#efe2c8', 'center', BODY, 700, 6);
    g.save(); g.globalAlpha = pulse;
    txt(g, T('camp_cta', { join: BB.cmd('join') }), 960, 306, 44, '#ffe9a0', 'center', TITLE, 900, 8);
    g.restore();
    if (G.countdown != null) txt(g, T('camp_start', { t: Math.ceil(G.countdown) }), 960, 354, 30, '#ffb070', 'center', TITLE, 900, 6);
    // the four classes
    const cls = ['knight', 'archer', 'mage', 'cleric'], w = 250, gap = 24, x0 = 960 - (cls.length * w + (cls.length - 1) * gap) / 2, y = 752;
    cls.forEach((c, i) => {
      const x = x0 + i * (w + gap);
      panel(g, x, y, w, 176, 0.72, COL[c]);
      drawHero(g, { cls: c, name: c, id: i, face: 1, walk: 0, atkT: (t + i * 0.6) % 2.4 < 0.25 ? 0.25 - (t + i * 0.6) % 2.4 : 0, hitT: 0, down: 0, rally: 0, gold: 0 }, x + 50, y + 118, 1.5, t);
      txt(g, T('c_' + c), x + 160, y + 40, 23, COL[c], 'center', TITLE, 900, 0);
      txt(g, BB.cmd(c), x + 160, y + 74, 20, '#fff', 'center', BODY, 800, 0);
      txt(g, T('d_' + c), x + 160, y + 106, 15, '#cbb999', 'center', BODY, 700, 0);
      txt(g, '✦ ' + T('p_' + c), x + 160, y + 140, 14, '#ffe27a', 'center', BODY, 800, 0);
    });
    txt(g, T('camp_solo'), 960, 960, 20, '#cbb999', 'center', BODY, 700, 4);
  }
  const UICON = { bright: '☀', oil: '⛽', steel: '⚔', haste: '➶', embers: '✺', tower: '♜', wind: '❤', thorns: '✷', bonfire: '🔥', powers: '✦' };
  function dawnOverlay(g, t) {
    const n = G.offer.length, w = 380, gap = 40, x0 = 960 - (n * w + (n - 1) * gap) / 2, y = 440;
    g.fillStyle = 'rgba(8,6,14,0.35)'; g.fillRect(0, 0, 1920, 1080);
    const tally = [0, 0, 0], voters = [[], [], []];
    for (const [u, v] of G.votes) { tally[v]++; const h = G.heroOf(u); voters[v].push(h ? h.name : u); }
    G.offer.forEach((u, i) => {
      const x = x0 + i * (w + gap), chosen = G.chosen === i, faded = G.chosen >= 0 && !chosen;
      g.globalAlpha = faded ? 0.35 : 1;
      const lift = chosen ? -10 - Math.sin(t * 4) * 4 : 0;
      panel(g, x, y + lift, w, 270, 0.95, chosen ? '#ffe27a' : 'rgba(255,214,140,0.45)');
      txt(g, String(i + 1), x + 34, y + lift + 36, 40, '#ffe27a', 'center', TITLE, 900, 0);
      txt(g, UICON[u] || '✦', x + w - 40, y + lift + 38, 34, '#ffd27a', 'center', BODY, 800, 0);
      txt(g, T('u_' + u), x + w / 2, y + lift + 92, 27, '#fff', 'center', TITLE, 900, 0);
      wrap(g, T('ud_' + u), x + w / 2, y + lift + 136, w - 48, 19, '#d8c8a8');
      const lv = (G.up[u] || 0) - (chosen ? 1 : 0);
      if (lv > 0) txt(g, '★'.repeat(Math.min(8, lv)), x + w / 2, y + lift + 192, 16, '#ffd27a', 'center', BODY, 800, 0);
      txt(g, tally[i] === 1 ? T('vote1') : T('votes', { n: tally[i] }), x + w / 2, y + lift + 222, 20, chosen ? '#ffe27a' : '#efe2c8', 'center', BODY, 800, 0);
      const names = voters[i].slice(0, 4).join(', ') + (voters[i].length > 4 ? ` +${voters[i].length - 4}` : '');
      txt(g, names, x + w / 2, y + lift + 250, 14, '#a89878', 'center', BODY, 700, 0);
      if (chosen) txt(g, T('chosen'), x + w / 2, y + lift - 18, 22, '#ffe27a', 'center', TITLE, 900, 5);
      g.globalAlpha = 1;
    });
    const left = G.chosen >= 0 ? G.chosenT : G.timer;
    txt(g, T('dawn_next', { n: G.night + 1, t: Math.ceil(left) }), 960, y + 320, 24, '#efe2c8', 'center', BODY, 800, 5);
  }
  function wrap(g, s, x, y, w, size, col) {
    g.font = `700 ${size}px ${BODY}`;
    const words = s.split(' '); let line = '', yy = y;
    for (const wd of words) {
      const test = line ? line + ' ' + wd : wd;
      if (g.measureText(test).width > w && line) { txt(g, line, x, yy, size, col, 'center', BODY, 700, 0); line = wd; yy += size + 6; }
      else line = test;
    }
    if (line) txt(g, line, x, yy, size, col, 'center', BODY, 700, 0);
  }
  function fallenOverlay(g, t) {
    const S = G.summary; if (!S) return;
    const a = Math.min(1, (16 - G.timer) / 1.2);
    g.fillStyle = `rgba(4,4,10,${0.72 * a})`; g.fillRect(0, 0, 1920, 1080);
    g.globalAlpha = a;
    txt(g, T('fallen'), 960, 230, 86, '#ff9a8a', 'center', TITLE, 900, 10);
    const sv = S.survived === 0 ? T('f_survived0') : S.survived === 1 ? T('f_survived1') : T('f_survived', { n: S.survived });
    txt(g, sv, 960, 310, 38, '#ffe3a3', 'center', TITLE, 900, 6);
    if (S.record) txt(g, '🏆 ' + (S.old ? T('f_record', { n: S.old }) : T('a_record')), 960, 362, 26, '#ffd27a', 'center', BODY, 800, 5);
    else txt(g, T('f_best', { n: G.best.night }), 960, 362, 24, '#cbb999', 'center', BODY, 800, 5);
    if (S.mvp) {
      txt(g, T('f_mvp'), 960, 440, 20, '#a89878', 'center', BODY, 800, 0);
      txt(g, S.mvp.name, 960, 478, 42, COL[S.mvp.cls] || '#fff', 'center', TITLE, 900, 6);
      txt(g, T('f_kills', { n: S.mvp.kills }), 960, 518, 20, '#efe2c8', 'center', BODY, 800, 0);
    }
    const list = S.list, cw = 300, cols = Math.min(4, list.length), x0 = 960 - (cols * cw) / 2;
    list.forEach((h, i) => {
      const x = x0 + (i % 4) * cw + cw / 2, y = 590 + Math.floor(i / 4) * 92;
      panel(g, x - cw / 2 + 10, y, cw - 20, 78, 0.7, COL[h.cls]);
      txt(g, h.name.length > 16 ? h.name.slice(0, 15) + '…' : h.name, x, y + 24, 21, '#fff', 'center', BODY, 800, 0);
      txt(g, `${T('c_' + h.cls)} · ${T('lvl', { n: h.lvl })} · ${T('f_kills', { n: h.kills })} · ${T('f_xp', { n: h.xp })}`, x, y + 54, 14, '#cbb999', 'center', BODY, 800, 0);
    });
    txt(g, T('f_next', { t: Math.ceil(G.timer) }) + '  ·  ' + BB.cmd('join'), 960, 900, 24, '#efe2c8', 'center', BODY, 800, 5);
    g.globalAlpha = 1;
  }
  function statusLine(g) {
    const st = BB.status || {};
    if (!cfg.channel) { txt(g, 'add ?channel=yourchannel to the URL (setup.html builds it)', 1896, 1074, 13, '#ff9a8a', 'right', BODY, 700, 3); return; }
    if (st.twitch !== 'live') txt(g, 'twitch: ' + st.twitch, 1896, 1074, 13, '#a89878', 'right', BODY, 700, 3);
    else if (st.note && performance.now() - st.note.t < 20000) txt(g, 'Twitch: ' + st.note.text, 1896, 1074, 13, '#ffb070', 'right', BODY, 700, 3);
  }

  // ---------------- frame ----------------
  // camera: with one or two wardens it moves in close so the stream never looks empty; it widens as the watch grows
  let zoom = 1;
  BB.lcam = () => zoom;
  BB.lrender = function (g) {
    const t = G.time;
    const n = G.viewers().length + G.heroes.filter(h => h.kind === 'golem').length;
    const want = G.state === 'camp' || G.state === 'fallen' ? 1 : Math.max(1, Math.min(1.32, 1.36 - 0.05 * n));
    zoom += (want - zoom) * 0.03;
    if (Math.abs(want - zoom) < 0.002) zoom = want;
    g.save();
    if (G.shake > 0) g.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
    g.translate(L.CX, L.CY - 40 * (zoom - 1)); g.scale(zoom, zoom); g.translate(-L.CX, -L.CY);
    g.drawImage(ground, 0, 0);
    // bonfire rings and zones lie on the ground
    for (const z of G.zones) drawZone(g, z, t);
    lanes(g, t);
    // y-sorted world objects
    const objs = [];
    for (const h of G.heroes) objs.push({ y: h.y, h });
    for (const e of G.enemies) objs.push({ y: e.y, e });
    for (const tw of G.towers) objs.push({ y: tw.y, tw });
    for (const b of G.bonfires) objs.push({ y: b.y, b });
    objs.push({ y: 0, lan: true });
    objs.sort((a, b) => a.y - b.y);
    const many = G.heroes.length > 24;
    for (const o of objs) {
      if (o.h) {
        const h = o.h, x = sx(h.x), y = sy(h.y);
        if (h.spawnT > 0) { g.globalAlpha = Math.max(0, 1 - h.spawnT); }
        if (h.kind === 'golem') drawGolem(g, h, x, y, t);
        else drawHero(g, h, x, y, many ? 1.05 : 1.25, t);
        if (h.wall > 0) { g.strokeStyle = `rgba(170,210,255,${0.5 + 0.2 * Math.sin(t * 8)})`; g.lineWidth = 3; g.fillStyle = 'rgba(150,200,255,0.12)'; g.beginPath(); g.ellipse(x, y - 30, 44, 54, 0, 0, TAU); g.fill(); g.stroke(); }
        g.globalAlpha = 1;
      } else if (o.e) drawEnemy(g, o.e, sx(o.e.x), sy(o.e.y), t);
      else if (o.tw) drawTower(g, o.tw, t);
      else if (o.b) drawBonfire(g, o.b, t);
      else drawLantern(g, t);
    }
    for (const s of G.strikes) drawStrike(g, s, t);
    for (const s of G.shots) drawShot(g, s, t);
    // particles
    for (const p of G.parts) {
      const a = Math.max(0, p.life / p.max), x = sx(p.x), y = sy(p.y) - p.z;
      g.globalAlpha = a; g.fillStyle = p.col;
      if (p.kind === 'shade') { g.beginPath(); g.arc(x, y, p.size * (1.5 - a * 0.5), 0, TAU); g.fill(); }
      else g.fillRect(x - p.size / 2, y - p.size / 2, p.size, p.size);
    }
    g.globalAlpha = 1;
    g.drawImage(treeLayer, 0, 0);

    // ---- darkness ----
    const night = G.state === 'dawn' ? 0.25 : G.state === 'fallen' ? 0.9 : G.state === 'camp' ? 0.7 : 0.8;
    dg.globalCompositeOperation = 'source-over';
    dg.clearRect(0, 0, 960, 540);
    dg.fillStyle = `rgba(3,5,16,${night})`; dg.fillRect(0, 0, 960, 540);
    dg.globalCompositeOperation = 'destination-out';
    const lr = G.lightR() * (0.97 + 0.03 * Math.sin(t * 11));
    if (G.state !== 'fallen') { holeOval(sx(0), sy(0), lr * 1.5, 1); hole(sx(0), sy(0) - 150, 160, 0.9); }
    for (const h of G.heroes) if (h.down <= 0) hole(sx(h.x), sy(h.y) - 26, h.kind === 'golem' ? 120 : h.cls === 'mage' || h.cls === 'keeper' ? 130 : 105, 0.75);
    for (const s of G.shots) if (s.kind === 'fire' || s.kind === 'ember' || s.kind === 'light') hole(sx(s.x), sy(s.y) - (s.z || 0), 60, 0.8);
    for (const b of G.bonfires) hole(sx(b.x), sy(b.y) - 20, 190, 0.95);
    for (const tw of G.towers) hole(sx(tw.x), sy(tw.y) - 90, 90, 0.6);
    for (const z of G.zones) if (z.kind === 'burn' || z.kind === 'holy') hole(sx(z.x), sy(z.y), z.r * 1.5, 0.8);
    for (const s of G.strikes) if (s.kind === 'meteor') hole(sx(s.x), sy(s.y), 240, 1 - s.t / s.max);
    dg.globalCompositeOperation = 'source-over';
    g.drawImage(dark, 0, 0, 1920, 1080);
    // warm light over the clearing
    g.save(); g.globalCompositeOperation = 'lighter';
    if (G.state !== 'fallen') {
      const k = G.lantern.hp / G.lantern.maxHp;
      const wg = g.createRadialGradient(sx(0), sy(0) - 60, 10, sx(0), sy(0) - 60, lr * 1.1);
      wg.addColorStop(0, `rgba(255,170,80,${0.20 + 0.1 * (G.lantern.oil > 0)})`); wg.addColorStop(1, 'rgba(255,170,80,0)');
      g.fillStyle = wg; g.fillRect(0, 0, 1920, 1080);
      if (k < 0.3) { g.fillStyle = `rgba(255,40,30,${0.06 + 0.05 * Math.sin(t * 8)})`; g.fillRect(0, 0, 1920, 1080); }
    }
    if (G.state === 'dawn') { const dw = g.createLinearGradient(0, 0, 0, 1080); dw.addColorStop(0, 'rgba(255,150,120,0.22)'); dw.addColorStop(1, 'rgba(255,200,140,0.05)'); g.fillStyle = dw; g.fillRect(0, 0, 1920, 1080); }
    g.restore();
    for (const e of G.enemies) drawEyes(g, e, sx(e.x), sy(e.y), t);
    // fireflies around the clearing
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4 + t * 0.15 * (i % 3 ? 1 : -1), r = 340 + (i * 37 % 260);
      const x = sx(Math.cos(a) * r), y = sy(Math.sin(a) * r) - 40 - Math.sin(t * 1.3 + i) * 20;
      const b = 0.4 + 0.6 * Math.max(0, Math.sin(t * 2 + i * 1.7));
      g.fillStyle = `rgba(210,255,140,${0.55 * b})`; g.beginPath(); g.arc(x, y, 2.2, 0, TAU); g.fill();
    }

    // ---- labels above the darkness ----
    // name tags: on a busy stream the ones that matter right now win the space (speaking, supporters,
    // power ready, golems), and a tag that would overlap one already placed is skipped this frame
    const many2 = G.heroes.length > 24;
    const prio = h => (h.say ? 100 : 0) + (h.kind === 'golem' ? 80 : 0) + (h.gold > 0 ? 60 : 0) + (h.rally > 0 ? 20 : 0) + (h.powerCd <= 0 ? 10 : 0) + Math.min(9, h.kills / 20);
    const tagged = G.state === 'fallen' ? [] : G.heroes.filter(h => h.kind !== 'keeper' && h.kind !== 'militia' && h.spawnT <= 0.5).sort((a, b) => prio(b) - prio(a));
    const placed = [], bubbles = [];
    for (const h of tagged) {
      const x = sx(h.x), y = sy(h.y) - (h.kind === 'golem' ? 128 : many2 ? 84 : 96);
      const w = Math.min(220, 40 + h.name.length * 9), box = { x: x - w / 2, y: y - 12, w, h: 26 };
      if (tagged.length > 6 && placed.some(b => b.x < box.x + box.w && box.x < b.x + b.w && b.y < box.y + box.h && box.y < b.y + b.h)) continue;
      placed.push(box);
      if (h.say && h.down <= 0) { const bw = Math.min(320, h.say.text.length * 9 + 22); placed.push({ x: x - bw / 2, y: y - 58, w: bw, h: 40 }); bubbles.push([h, x, y - 18]); }
      tag(g, h, x, y, many2);
    }
    for (const [h, x, y] of bubbles) bubble(g, h, x, y);   // speech on top of every name
    for (const p of G.pops) {
      const k = p.t / p.dur;
      g.globalAlpha = 1 - k * k;
      txt(g, p.text, sx(p.x), sy(p.y) - k * 40, p.size, p.col, 'center', BODY, 900, 4);
    }
    g.globalAlpha = 1;
    if (G.flash > 0) { g.globalAlpha = Math.min(1, G.flash); g.fillStyle = G.flashCol; g.fillRect(-20, -20, 1960, 1120); g.globalAlpha = 1; }
    g.restore();

    // ---- HUD ----
    topBar(g, t);
    bossBar(g, t);
    if (G.state !== 'fallen') roster(g, t);
    if (G.state === 'camp') campOverlay(g, t);
    if (G.state === 'dawn') dawnOverlay(g, t);
    if (G.state === 'fallen') fallenOverlay(g, t);
    callouts(g, t);
    if (G.state !== 'fallen') { feedBox(g); bottomBar(g, t); }
    statusLine(g);
  };
  BB.ldrawHero = drawHero;
})();
