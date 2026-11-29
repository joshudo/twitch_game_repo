// VOIDFRONT camera director: follows the biggest fight on the continent like a broadcast camera.
// It reads the sim's heat map (shots, kills, explosions, contested bases), holds on a fight for a while
// so it never jitters, cuts to big moments (orbital strikes, walkers, gate attacks), and zooms out when action spreads.
(function () {
  const G = BB.war, W = BB.world, cfg = BB.cfg, VW = 1920, VH = 1080;
  const fitZ = Math.min(VW / W.PW, VH / W.PH);
  const cam = BB.cam = {
    x: W.PW / 2, y: W.PH / 2, z: fitZ, tx: W.PW / 2, ty: W.PH / 2, tz: fitZ,
    mode: cfg.camera === 'overview' ? 'overview' : 'auto', manualT: 0, cell: -1, dwell: 0, evalT: 0, label: '', battle: false, fitZ,
  };
  const cellCenter = i => ({ x: (i % G.HCOLS + 0.5) * G.CELL, y: (Math.floor(i / G.HCOLS) + 0.5) * G.CELL });
  function around(i) {
    const c = i % G.HCOLS, r = Math.floor(i / G.HCOLS);
    let sum = 0, sx = 0, sy = 0, sxx = 0, syy = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= G.HCOLS || rr >= G.HROWS) continue;
      const h = G.heat[rr * G.HCOLS + cc] * (dr || dc ? 0.6 : 1), p = cellCenter(rr * G.HCOLS + cc);
      sum += h; sx += p.x * h; sy += p.y * h; sxx += p.x * p.x * h; syy += p.y * p.y * h;
    }
    if (sum <= 0) return { sum: 0, x: cellCenter(i).x, y: cellCenter(i).y, sd: 0 };
    const mx = sx / sum, my = sy / sum;
    return { sum, x: mx, y: my, sd: Math.sqrt(Math.max(0, sxx / sum - mx * mx + syy / sum - my * my)) };
  }
  function nearestFacility(x, y) {
    let best = null, bd = 700;
    for (const p of G.points) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
    return best;
  }

  cam.update = function (dt) {
    if (cam.manualT > 0) { cam.manualT -= dt; if (cam.manualT <= 0 && cam.mode === 'manual') cam.mode = 'auto'; }
    if (G.state !== 'war' || cam.mode === 'overview') {
      cam.tx = W.PW / 2; cam.ty = W.PH / 2; cam.tz = fitZ; cam.label = ''; cam.battle = false; cam.cell = -1;
    } else if (cam.mode === 'auto') {
      cam.dwell += dt; cam.evalT -= dt;
      if (cam.evalT <= 0) {
        cam.evalT = 0.5;
        const f = G.focus && G.focus.until > G.t ? G.focus : null;
        if (f) {
          const near = nearestFacility(f.x, f.y), place = near ? near.name : 'OPEN GROUND';
          cam.tx = W.SX(f.x); cam.ty = W.SY(f.y) - 40; cam.tz = 1.15; cam.dwell = 0;
          // events read "ORBITAL STRIKE · NEAR KESSLER ARRAY"; captures and fights just name the place
          if (f.label && f.label !== place) { cam.label = `${f.label} · NEAR ${place}`; cam.battle = false; }
          else { cam.label = place; cam.battle = true; }
          cam.cell = Math.min(G.heat.length - 1, Math.floor(f.y / G.CELL) * G.HCOLS + Math.floor(f.x / G.CELL));
        } else {
          let best = -1, bs = 0;
          for (let i = 0; i < G.heat.length; i++) { const s = around(i).sum; if (s > bs) { bs = s; best = i; } }
          const cur = cam.cell >= 0 ? around(cam.cell).sum : 0;
          if (best >= 0 && (cam.cell < 0 || (best !== cam.cell && ((cam.dwell > 6 && bs > cur * 1.35) || cur < 1.5)))) { cam.cell = best; cam.dwell = 0; }
          if (cam.cell >= 0 && bs > 1) {
            const a = around(cam.cell);
            cam.tx = W.SX(a.x); cam.ty = W.SY(a.y) - 30;
            cam.tz = Math.max(0.72, Math.min(1.3, 1.35 - a.sd / 900));
            const p = nearestFacility(a.x, a.y);
            cam.battle = a.sum > 6;
            cam.label = p ? p.name : 'OPEN GROUND';
          } else { cam.tx = W.PW / 2; cam.ty = W.PH / 2; cam.tz = Math.max(fitZ, 0.55); cam.label = ''; cam.battle = false; }
        }
      }
    }
    const k = 1 - Math.exp(-dt * 1.3), kz = 1 - Math.exp(-dt * 0.9);
    cam.x += (cam.tx - cam.x) * k; cam.y += (cam.ty - cam.y) * k; cam.z += (cam.tz - cam.z) * kz;
    // keep the view on the continent
    const hw = VW / 2 / cam.z, hh = VH / 2 / cam.z;
    cam.x = W.PW < hw * 2 ? W.PW / 2 : Math.max(hw, Math.min(W.PW - hw, cam.x));
    cam.y = W.PH < hh * 2 ? W.PH / 2 : Math.max(hh - 60 / cam.z, Math.min(W.PH - hh + 120 / cam.z, cam.y));
  };
  cam.toScreen = (px, py) => [(px - cam.x) * cam.z + VW / 2, (py - cam.y) * cam.z + VH / 2];
  cam.view = (m = 0) => { const hw = VW / 2 / cam.z + m, hh = VH / 2 / cam.z + m; return { x0: cam.x - hw, x1: cam.x + hw, y0: cam.y - hh, y1: cam.y + hh }; };

  // streamer controls (OBS: right-click the source → Interact): arrows pan, +/- zoom, O overview, C auto
  addEventListener('keydown', e => {
    const k = e.key, step = 260 / cam.z;
    const manual = () => { cam.mode = 'manual'; cam.manualT = 25; };
    if (k === 'ArrowLeft') { manual(); cam.tx -= step; } else if (k === 'ArrowRight') { manual(); cam.tx += step; }
    else if (k === 'ArrowUp') { manual(); cam.ty -= step; } else if (k === 'ArrowDown') { manual(); cam.ty += step; }
    else if (k === '+' || k === '=') { manual(); cam.tz = Math.min(1.6, cam.tz * 1.2); } else if (k === '-') { manual(); cam.tz = Math.max(fitZ, cam.tz / 1.2); }
    else if (k === 'o' || k === 'O') cam.mode = cam.mode === 'overview' ? 'auto' : 'overview';
    else if (k === 'c' || k === 'C') { cam.mode = 'auto'; cam.manualT = 0; }
  });
})();
