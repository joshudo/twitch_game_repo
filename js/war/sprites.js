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
    walker: { fw: 224, fh: 176, ax: 112, ay: 160, bake: 1.6, dirs: 8, anims: [['walk', 6, 8, true], ['shoot', 2, 12, false]],
      angle: 'screen', note: 'Assault walker (paid). Angle = where the cannon points on screen.' },
    tank: { fw: 224, fh: 192, ax: 112, ay: 132, bake: 1.8, dirs: 16, anims: [['move', 4, 12, true]],
      angle: 'ground', note: 'Tank hull without the turret. Angle = hull heading on the ground.' },
    turret: { fw: 224, fh: 192, ax: 112, ay: 132, bake: 1.8, dirs: 16, anims: [['aim', 1, 1, true], ['fire', 2, 14, false]],
      angle: 'ground', note: 'Tank turret, drawn on top of the hull at the same anchor. Angle = barrel heading on the ground.' },
    gunship: { fw: 224, fh: 160, ax: 112, ay: 96, bake: 1.6, dirs: 16, anims: [['fly', 2, 6, true]],
      angle: 'ground', note: 'Gunship body at zero altitude (the game lifts it). Angle = heading on the ground.' },
    shadow: { fw: 224, fh: 120, ax: 112, ay: 60, bake: 1.6, dirs: 16, anims: [['shadow', 1, 1, true]],
      angle: 'ground', note: 'Gunship ground shadow (dark, semi-transparent).' },
  };
  const INF = ['trooper', 'heavy', 'medic', 'sniper'];
  const FACTIONS = ['helios', 'cobalt', 'ashen'];
  // every sheet the game knows about: key → type
  const KEYS = {};
  for (const f of FACTIONS) {
    for (const c of INF) KEYS[`${c}_${f}`] = 'infantry';
    KEYS[`walker_${f}`] = 'walker'; KEYS[`tank_${f}`] = 'tank'; KEYS[`turret_${f}`] = 'turret';
    KEYS[`gunship_${f}`] = 'gunship'; KEYS[`shadow_${f}`] = 'shadow';
  }
  // layout helpers shared by the game and the sprite lab
  function layout(type, over) {
    const s = Object.assign({}, SPEC[type], over || {});
    const stored = s.dirs / 2 + 1, anims = {};
    let row = 0, cols = 1;
    for (const [name, frames, fps, loop] of s.anims) { anims[name] = { row, frames, fps, loop }; row += stored; cols = Math.max(cols, frames); }
    return Object.assign(s, { type, stored, rows: row, cols, W: cols * s.fw, H: row * s.fh, animsBy: anims });
  }
  // stored direction k (0 = facing up/away, last = facing down/toward camera) → angle in radians
  const dirAngle = (L, k) => -Math.PI / 2 + k * (2 * Math.PI / L.dirs);
  function pickDir(L, angle) {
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
    img.onload = () => { sh.ok = img.naturalWidth >= L.W && img.naturalHeight >= L.H; if (!sh.ok) console.warn('sprite sheet has the wrong size', key, img.naturalWidth, img.naturalHeight, 'expected', L.W, L.H); };
    img.onerror = () => console.warn('sprite sheet missing', key);
    img.src = 'sprites/' + entry.file + (entry.v ? '?v=' + entry.v : '');
  }
  if (mode !== 'off') {
    const used = FACTIONS.slice(0, cfg.factions || 3);
    for (const [key, entry] of Object.entries(man)) {
      if (!used.some(f => key.endsWith('_' + f))) continue;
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

  BB.sprites = { SPEC, KEYS, INF, FACTIONS, layout, dirAngle, pickDir, draw, has, sheets, mode };
})();
