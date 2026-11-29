// VOIDFRONT battlefield: layout (bases, capture points, rock formations), projection and the pre-rendered ground.
(function () {
  const A = BB.wart, TILT = A.TILT;
  const WW = 1920, WH = 1640, Y0 = 96;               // world size (ground units) and where the ground starts on screen
  const SX = x => x, SY = y => Y0 + y * TILT;         // world → screen (oblique top-down camera)
  const depth = y => 0.86 + 0.26 * (y / WH);          // things further down the screen are a little bigger

  // capture point letters
  const LETTERS = ['A', 'B', 'C', 'D'];
  const NATO = { A: 'ALPHA', B: 'BRAVO', C: 'CHARLIE', D: 'DELTA' };

  function layout(nf) {
    if (nf === 3) return {
      hqs: [{ x: 200, y: 640 }, { x: 1720, y: 640 }, { x: 960, y: 1400 }],
      points: [{ x: 960, y: 330 }, { x: 570, y: 1120 }, { x: 1350, y: 1120 }, { x: 960, y: 800 }],
      rocks: [[560, 580, 60], [1360, 580, 60], [960, 1080, 46], [700, 300, 44], [1220, 300, 44], [250, 1260, 80], [1670, 1260, 80], [960, 40, 50], [90, 300, 60], [1830, 300, 60], [640, 1500, 60], [1280, 1500, 60]],
    };
    return {
      hqs: [{ x: 190, y: 800 }, { x: 1730, y: 800 }],
      points: [{ x: 930, y: 300 }, { x: 960, y: 820 }, { x: 990, y: 1340 }],
      rocks: [[560, 540, 64], [1360, 540, 64], [560, 1100, 64], [1360, 1100, 64], [960, 570, 40], [960, 1080, 40], [320, 260, 80], [1600, 260, 80], [330, 1400, 90], [1590, 1400, 90], [760, 820, 34], [1160, 820, 34], [960, 1600, 50], [960, 30, 50]],
    };
  }

  // rock formations get a jagged top face; some carry glowing void crystals
  function makeRocks(list, seed) {
    const r = A.rng(seed);
    return list.map(([x, y, rad], i) => {
      const n = 7 + (r() * 3 | 0), top = [], h = 12 + rad * 0.26 + r() * 12;
      for (let k = 0; k < n; k++) {
        const a = (k + (r() - 0.5) * 0.5) / n * A.TAU, rr = rad * (0.62 + r() * 0.5);
        top.push([SX(x + Math.cos(a) * rr), SY(y + Math.sin(a) * rr) - h]);
      }
      const cracks = [];
      for (let k = 0; k < 3; k++) { const cx = SX(x) + (r() - 0.5) * rad, cy = SY(y) - h + (r() - 0.5) * rad * TILT * 0.8; cracks.push([cx, cy, cx + (r() - 0.5) * 24, cy + (r() - 0.5) * 10, cx + (r() - 0.5) * 40, cy + (r() - 0.5) * 14]); }
      const crystals = [];
      if (i % 4 === 0) {
        const m = 2 + (r() * 3 | 0);
        for (let k = 0; k < m; k++) crystals.push([SX(x) + (r() - 0.5) * rad * 0.9, SY(y) - h + (r() - 0.3) * rad * TILT * 0.6, 0.6 + r() * 0.7, (r() - 0.5) * 0.6]);
      }
      return { x, y, r: rad, h, top, cracks, crystals, col: ['#4a443d', '#463f39', '#4e4740', '#3f3b37'][i % 4] };
    });
  }

  // ---------------- pre-rendered ground ----------------
  function paintGround(cv, L, nf, seed) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, r = A.rng(seed);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2b2c30'); bg.addColorStop(0.15, '#2a2724'); bg.addColorStop(1, '#1d1b19');
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // soft tonal patches: ash, rust, cold shale
    for (let i = 0; i < 70; i++) {
      const x = r() * W, y = Y0 + r() * (H - Y0), rad = 80 + r() * 260;
      const col = ['#3a3633', '#211f1d', '#3b2b22', '#2a2d31', '#33302b'][i % 5];
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, A.rgba(col, 0.55)); gr.addColorStop(1, A.rgba(col, 0));
      g.save(); g.translate(x, y); g.scale(1, TILT); g.translate(-x, -y);
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); g.restore();
    }
    // lanes: compacted dirt tracks between bases and objectives
    const pts = L.points, hqs = L.hqs.slice(0, nf);
    const lanes = [];
    for (const h of hqs) { const near = pts.map(p => [p, Math.hypot(p.x - h.x, p.y - h.y)]).sort((a, b) => a[1] - b[1]); for (let k = 0; k < Math.min(3, near.length); k++) lanes.push([h, near[k][0]]); }
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < 760) lanes.push([pts[i], pts[j]]);
    g.lineCap = 'round';
    for (const [a, b] of lanes) {
      const mx = (a.x + b.x) / 2 + (r() - 0.5) * 140, my = (a.y + b.y) / 2 + (r() - 0.5) * 140;
      const path = () => { g.beginPath(); g.moveTo(SX(a.x), SY(a.y)); g.quadraticCurveTo(SX(mx), SY(my), SX(b.x), SY(b.y)); };
      path(); g.strokeStyle = 'rgba(12,10,9,0.22)'; g.lineWidth = 64; g.stroke();
      path(); g.strokeStyle = 'rgba(70,62,54,0.16)'; g.lineWidth = 40; g.stroke();
      g.setLineDash([3, 9]); path(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 30; g.stroke(); g.setLineDash([]);
    }
    // grit
    for (let i = 0; i < 9000; i++) {
      const x = r() * W, y = Y0 - 10 + r() * (H - Y0 + 10), lt = r() < 0.45;
      g.fillStyle = lt ? `rgba(200,180,160,${0.04 + r() * 0.07})` : `rgba(0,0,0,${0.08 + r() * 0.12})`;
      g.fillRect(x, y, 1 + r() * 2.2, 1 + r() * 1.4);
    }
    // cracks
    for (let i = 0; i < 70; i++) {
      let x = r() * W, y = Y0 + r() * (H - Y0), a = r() * A.TAU;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6 + (r() * 10 | 0); k++) { a += (r() - 0.5) * 1.2; x += Math.cos(a) * (8 + r() * 16); y += Math.sin(a) * (8 + r() * 16) * TILT; g.lineTo(x, y); }
      g.strokeStyle = 'rgba(0,0,0,0.38)'; g.lineWidth = 1.2; g.stroke();
      g.translate(0, 1); g.strokeStyle = 'rgba(220,200,180,0.05)'; g.stroke(); g.translate(0, -1);
    }
    // craters
    for (let i = 0; i < 26; i++) {
      const x = r() * W, y = Y0 + 30 + r() * (H - Y0 - 30), rad = 14 + r() * 44;
      if (L.points.some(p => Math.hypot(SX(p.x) - x, SY(p.y) - y) < 150) || hqs.some(p => Math.hypot(SX(p.x) - x, SY(p.y) - y) < 220)) continue;
      crater(g, x, y, rad, r);
    }
    // pebbles
    for (let i = 0; i < 520; i++) {
      const x = r() * W, y = Y0 + r() * (H - Y0), s = 1.5 + r() * 4;
      g.fillStyle = 'rgba(0,0,0,0.35)'; A.ell(g, x + 1, y + 1, s, s * 0.6); g.fill();
      g.fillStyle = ['#4d4741', '#57514a', '#3e3a36'][i % 3]; A.ell(g, x, y, s, s * 0.6); g.fill();
      g.fillStyle = 'rgba(255,240,220,0.15)'; A.ell(g, x - s * 0.3, y - s * 0.2, s * 0.4, s * 0.2); g.fill();
    }
    // base platforms
    hqs.forEach((h, fi) => platform(g, SX(h.x), SY(h.y), 210, A.F[fi].color, r, true));
    // capture-point plates
    pts.forEach(p => platform(g, SX(p.x), SY(p.y), 118, '#8b9aa8', r, false));
    // atmospheric haze toward the horizon, darker foreground
    const hz = g.createLinearGradient(0, Y0 - 20, 0, Y0 + 260);
    hz.addColorStop(0, 'rgba(120,130,150,0.22)'); hz.addColorStop(1, 'rgba(120,130,150,0)');
    g.fillStyle = hz; g.fillRect(0, 0, W, Y0 + 260);
    const fg = g.createLinearGradient(0, H - 200, 0, H);
    fg.addColorStop(0, 'rgba(0,0,0,0)'); fg.addColorStop(1, 'rgba(0,0,0,0.35)');
    g.fillStyle = fg; g.fillRect(0, H - 200, W, 200);
  }

  function crater(g, x, y, rad, r) {
    const gr = g.createRadialGradient(x, y - rad * 0.1, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(8,7,6,0.7)'); gr.addColorStop(0.7, 'rgba(20,18,16,0.5)'); gr.addColorStop(1, 'rgba(20,18,16,0)');
    g.save(); g.translate(x, y); g.scale(1, TILT); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rad, 0, A.TAU); g.fill();
    g.strokeStyle = 'rgba(210,190,170,0.10)'; g.lineWidth = 2.5; g.beginPath(); g.arc(0, 0, rad * 0.8, 0.2, Math.PI - 0.2); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, rad * 0.8, Math.PI + 0.2, -0.2); g.stroke();
    g.restore();
  }

  // octagonal metal plating with seams and lights
  function platform(g, x, y, rad, col, r, base) {
    const oct = k => Array.from({ length: 8 }, (_, i) => { const a = i * A.TAU / 8 + Math.PI / 8; return [x + Math.cos(a) * rad * k, y + Math.sin(a) * rad * k * TILT]; });
    g.save();
    g.fillStyle = 'rgba(0,0,0,0.45)'; A.poly(g, oct(1.08).map(([a, b]) => [a + 6, b + 8])); g.fill();
    const gr = g.createLinearGradient(0, y - rad * TILT, 0, y + rad * TILT);
    gr.addColorStop(0, '#454b52'); gr.addColorStop(1, '#25292e');
    g.fillStyle = gr; A.poly(g, oct(1)); g.fill();
    g.strokeStyle = '#121417'; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; A.poly(g, oct(0.94)); g.stroke();
    // plate seams
    g.save(); A.poly(g, oct(1)); g.clip();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1;
    const step = base ? 46 : 38;
    for (let k = -rad; k <= rad; k += step) { g.beginPath(); g.moveTo(x + k, y - rad); g.lineTo(x + k, y + rad); g.stroke(); }
    for (let k = -rad; k <= rad; k += step) { g.beginPath(); g.moveTo(x - rad, y + k * TILT); g.lineTo(x + rad, y + k * TILT); g.stroke(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.1})`; A.ell(g, x + (r() - 0.5) * rad * 2, y + (r() - 0.5) * rad * 2 * TILT, 4 + r() * 18, (4 + r() * 18) * TILT); g.fill(); }
    g.restore();
    if (base) {
      // hazard stripes ring
      g.save(); A.poly(g, oct(1)); A.poly(g, oct(0.86)); g.clip('evenodd');
      for (let k = -rad * 2; k < rad * 2; k += 22) { g.fillStyle = 'rgba(230,180,40,0.35)'; A.poly(g, [[x + k, y - rad], [x + k + 10, y - rad], [x + k + 10 + rad, y + rad], [x + k + rad, y + rad]]); g.fill(); }
      g.restore();
    }
    // edge lights
    oct(0.97).forEach(([a, b], i) => { g.fillStyle = A.rgba(col, 0.9); A.ell(g, a, b, 3, 2); g.fill(); });
    g.restore();
    // glows need 'lighter': do them after restore
    oct(0.97).forEach(([a, b]) => A.glow(g, a, b, 12, col, 0.55));
  }

  // scorch decal stamped onto the ground canvas when something explodes
  function scorch(cv, x, y, rad, a = 0.6) {
    const g = cv.getContext('2d'), sx = SX(x), sy = SY(y);
    const gr = g.createRadialGradient(sx, sy, 0, sx, sy, rad);
    gr.addColorStop(0, `rgba(6,5,4,${a})`); gr.addColorStop(0.6, `rgba(14,12,10,${a * 0.5})`); gr.addColorStop(1, 'rgba(14,12,10,0)');
    g.save(); g.translate(sx, sy); g.scale(1, TILT); g.translate(-sx, -sy);
    g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, rad, 0, A.TAU); g.fill(); g.restore();
  }

  BB.world = { WW, WH, Y0, SX, SY, depth, TILT, LETTERS, NATO, layout, makeRocks, paintGround, scorch, crater };
})();
