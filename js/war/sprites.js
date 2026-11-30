// VOIDFRONT sprite pipeline (runtime side).
// Units can be drawn from sprite sheets (pre-rendered 3D, painted or AI-made art) instead of the code-drawn art.
// Any unit without a sheet keeps the code-drawn look, so art can be swapped in one unit at a time.
//
// Sheet layout (see sprites/README.md):
//   one PNG per unit type + faction, e.g. sprites/trooper_helios.png
//   columns = animation frames, rows = animations × directions
//   only the right-facing half of the directions is stored (north → east → south); the left half is mirrored,
//   which is the same trick classic sprite RTS games used.
//   every cell is fw × fh with the unit's ground contact point at (ax, ay).
window.BB = window.BB || {};
(function () {
  // [name, frames, fps, loop]
  const SPEC = {
    infantry: { fw: 128, fh: 136, ax: 64, ay: 92, bake: 1.6, dirs: 8, anims: [['walk', 8, 10, true], ['shoot', 3, 18, false], ['die', 6, 10, false]],
      angle: 'screen', note: 'Troopers. Angle = where the weapon points on screen.' },
    walker: { fw: 360, fh: 320, ax: 180, ay: 260, bake: 1, dirs: 8, anims: [['walk', 6, 8, true], ['shoot', 2, 12, false]],
      angle: 'screen', note: 'Assault walker (paid). Angle = where the cannon points on screen.' },
    tank: { fw: 360, fh: 320, ax: 180, ay: 200, bake: 1, dirs: 16, anims: [['move', 4, 12, true]],
      angle: 'ground', note: 'Tank hull without the turret. Angle = hull heading on the ground.' },
    turret: { fw: 360, fh: 320, ax: 180, ay: 200, bake: 1, dirs: 16, anims: [['aim', 1, 1, true], ['fire', 2, 14, false]],
      angle: 'ground', note: 'Tank turret, drawn on top of the hull at the same anchor. Angle = barrel heading on the ground.' },
    gunship: { fw: 540, fh: 400, ax: 270, ay: 200, bake: 1, dirs: 16, anims: [['fly', 2, 6, true]],
      angle: 'ground', note: 'Gunship body at zero altitude (the game lifts it). Angle = heading on the ground.' },
    shadow: { fw: 540, fh: 340, ax: 270, ay: 170, bake: 1, dirs: 16, anims: [['shadow', 1, 1, true]],
      angle: 'ground', note: 'Gunship ground shadow (dark, semi-transparent).' },
    // buildings face one fixed way, like classic RTS structures; their light strips are a separate white layer
    // that the game tints with the colour of whoever holds the base
    structure: { fw: 560, fh: 440, ax: 280, ay: 330, bake: 1, dirs: 1, anims: [['base', 1, 1, true], ['lights', 1, 1, true]],
      angle: 'ground', note: 'Building at a fixed 3/4 angle. Row 1 = building with lights off, row 2 = only the light strips in white.' },
    prop: { fw: 160, fh: 128, ax: 80, ay: 84, bake: 1, dirs: 16, anims: [['base', 1, 1, true]],
      angle: 'ground', note: 'Wall sections, sandbags, tank traps. Angle = the way the piece runs on the ground.' },
  };
  const INF = ['trooper', 'heavy', 'medic', 'sniper'];
  const FACTIONS = ['helios', 'cobalt', 'ashen'];
  // every sheet the game knows about: key → type
  const KEYS = {};
  for (const f of FACTIONS) {
    for (const c of INF) KEYS[`${c}_${f}`] = 'infantry';
    KEYS[`walker_${f}`] = 'walker'; KEYS[`tank_${f}`] = 'tank'; KEYS[`turret_${f}`] = 'turret';
    KEYS[`gunship_${f}`] = 'gunship'; KEYS[`shadow_${f}`] = 'shadow';
    KEYS[`gate_${f}`] = 'structure';
  }
  const BUILDINGS = ['bunker', 'tower', 'gen', 'depot', 'turret', 'bay', 'ruin', 'wreck'];
  for (const b of BUILDINGS) KEYS['bld_' + b] = 'structure';
  for (const b of ['wall', 'sandbag', 'trap']) KEYS['prop_' + b] = 'prop';
  const ENV = ['boulder', 'boulder2', 'mesa', 'mesa2', 'spire', 'crystal', 'small', 'tree', 'pylon', 'pipe', 'barrels', 'bones', 'plant', 'hulk'];
  for (const e of ENV) KEYS['env_' + e] = 'structure';
  // layout helpers shared by the game and the sprite lab
  function layout(type, over) {
    const s = Object.assign({}, SPEC[type], over || {});
    const stored = Math.floor(s.dirs / 2) + 1, anims = {};
    let row = 0, cols = 1;
    for (const [name, frames, fps, loop] of s.anims) { anims[name] = { row, frames, fps, loop }; row += stored; cols = Math.max(cols, frames); }
    return Object.assign(s, { type, stored, rows: row, cols, W: cols * s.fw, H: row * s.fh, animsBy: anims });
  }
  // stored direction k (0 = facing up/away, last = facing down/toward camera) → angle in radians
  const dirAngle = (L, k) => -Math.PI / 2 + k * (2 * Math.PI / L.dirs);
  function pickDir(L, angle) {
    if (L.dirs === 1) return { k: 0, flip: false };
    const flip = Math.cos(angle) < -1e-6;
    let a = flip ? Math.PI - angle : angle;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const k = Math.round((a + Math.PI / 2) / (2 * Math.PI / L.dirs));
    return { k: Math.max(0, Math.min(L.stored - 1, k)), flip };
  }

  // ---------------- loading ----------------
  const cfg = BB.cfg || {};
  const mode = String(cfg.sprites == null ? 'art' : cfg.sprites); // art = real art only · all = also baked placeholders · off
  const man = (window.BB.SPRITES && BB.SPRITES.sheets) || {};
  const sheets = {};
  function load(key, entry) {
    const type = KEYS[key]; if (!type) return;
    const L = layout(type, entry.layout);
    const img = new Image();
    const sh = sheets[key] = { key, L, img, ok: false, baked: !!entry.baked };
    img.onload = () => { sh.ok = img.naturalWidth >= L.W && img.naturalHeight >= L.H;
      // the crystals were the loudest colour on screen; mute them so units and fights draw the eye
      if (sh.ok && key === 'env_crystal') { const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight; const x = c.getContext('2d'); x.filter = 'saturate(40%) brightness(78%)'; x.drawImage(img, 0, 0); sh.img = c; } if (!sh.ok) console.warn('sprite sheet has the wrong size', key, img.naturalWidth, img.naturalHeight, 'expected', L.W, L.H); };
    img.onerror = () => console.warn('sprite sheet missing', key);
    img.src = 'sprites/' + entry.file + (entry.v ? '?v=' + entry.v : '');
  }
  if (mode !== 'off') {
    const used = FACTIONS.slice(0, cfg.factions || 3);
    for (const [key, entry] of Object.entries(man)) {
      const fac = FACTIONS.find(f => key.endsWith('_' + f));
      if (fac && !used.includes(fac)) continue;
      if (entry.baked && mode !== 'all') continue;
      load(key, entry);
    }
  }

  // ---------------- drawing ----------------
  // returns false when there is no sheet, so the caller falls back to code-drawn art
  function draw(g, key, anim, frame, angle, x, y, scale, o = {}) {
    const sh = sheets[key];
    if (!sh || !sh.ok) return false;
    const L = sh.L, A = L.animsBy[anim] || L.animsBy[Object.keys(L.animsBy)[0]];
    const { k, flip } = pickDir(L, angle);
    const col = Math.max(0, Math.min(A.frames - 1, frame | 0)), row = A.row + k;
    const k2 = scale / L.bake;
    g.save(); g.translate(x, y); if (flip) g.scale(-1, 1);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    g.drawImage(sh.img, col * L.fw, row * L.fh, L.fw, L.fh, -L.ax * k2, -L.ay * k2, L.fw * k2, L.fh * k2);
    if (o.flash > 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha *= Math.min(1, o.flash) * 0.7; g.drawImage(sh.img, col * L.fw, row * L.fh, L.fw, L.fh, -L.ax * k2, -L.ay * k2, L.fw * k2, L.fh * k2); }
    g.restore();
    return true;
  }
  const has = key => !!(sheets[key] && sheets[key].ok);

  // buildings: draw the building, then its light strips tinted with the holder's colour (tints are cached)
  const tints = {};
  function tinted(sh, color) {
    const id = sh.key + color; if (tints[id]) return tints[id];
    const L = sh.L, A = L.animsBy.lights; if (!A) return null;
    const c = document.createElement('canvas'); c.width = L.fw; c.height = L.fh;
    const x = c.getContext('2d');
    x.drawImage(sh.img, 0, A.row * L.fh, L.fw, L.fh, 0, 0, L.fw, L.fh);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, L.fw, L.fh);
    return tints[id] = c;
  }
  function drawStructure(g, key, x, y, scale, color, o = {}) {
    const sh = sheets[key];
    if (!sh || !sh.ok) return false;
    const L = sh.L, k2 = scale / L.bake, w = L.fw * k2, h = L.fh * k2;
    g.save(); g.translate(x, y); if (o.flip) g.scale(-1, 1);
    if (o.alpha != null) g.globalAlpha *= o.alpha;
    g.drawImage(sh.img, 0, 0, L.fw, L.fh, -L.ax * k2, -L.ay * k2, w, h);
    const lt = color && tinted(sh, color);
    if (lt) {
      const pulse = o.pulse != null ? o.pulse : 1;
      g.globalAlpha *= pulse; g.drawImage(lt, -L.ax * k2, -L.ay * k2, w, h);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha *= 0.55; g.drawImage(lt, -L.ax * k2, -L.ay * k2, w, h);
    }
    g.restore();
    return true;
  }

  BB.sprites = { drawStructure, BUILDINGS, SPEC, KEYS, INF, FACTIONS, layout, dirAngle, pickDir, draw, has, sheets, mode };
})();
