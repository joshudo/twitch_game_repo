# VOIDFRONT sprite sheets

The game can draw units from **sprite sheets**: pre-rendered frames for every animation and direction, the way classic sprite-based RTS games stored their units. Any unit without a finished sheet is still drawn by code, so art can arrive one unit at a time.

Tool: **`sprite-lab.html`**. Run `node serve.js` and open http://localhost:8080/sprite-lab.html. In the lab you can:

1. **Bake placeholders.** Generates every sheet from the current code-drawn art, in the exact layout the game expects. Takes about 5 s.
2. **Preview.** Plays any sheet in all directions, including the mirrored ones.
3. **Export templates.** Exports a guide sheet (grid, labels, anchor points), the placeholder sheet to paint over, and a frame list for each unit.
4. **Import art.** Accepts a full sheet or loose frames. **Save as real art** writes `sprites/<unit>.png` and updates `manifest.js`. **Remove imported art** switches back to code-drawn art without deleting the file.

The in-game switch is the `sprites` URL parameter. `art` (the default) uses imported art only. `all` also uses the placeholders. `off` uses code-drawn art only.

## Sheets

One PNG per unit type and faction, named `<type>_<faction>.png` (`helios`, `cobalt`, `ashen`):

| Sheet | Cell (px) | Anchor x,y | Directions (stored) | Animations: frames | Angle means |
|---|---|---|---|---|---|
| `trooper_` `heavy_` `medic_` `sniper_` | 128 × 104 | 64, 92 | 8 (5) | walk 8 · shoot 3 · die 6 | where the weapon points on screen |
| `walker_` | 224 × 176 | 112, 160 | 8 (5) | walk 6 · shoot 2 | where the cannon points on screen |
| `tank_` (hull only) | 224 × 192 | 112, 132 | 16 (9) | move 4 | hull heading on the ground |
| `turret_` | 224 × 192 | 112, 132 | 16 (9) | aim 1 · fire 2 | barrel heading on the ground |
| `gunship_` (body) | 224 × 160 | 112, 96 | 16 (9) | fly 2 | heading on the ground |
| `shadow_` (gunship shadow) | 224 × 120 | 112, 60 | 16 (9) | shadow 1 | heading on the ground |

- **Anchor** is the point where the unit touches the ground (the middle of its feet, or the middle of the vehicle's footprint). It must sit at the same spot in every cell.
- **Layout:** columns are frames, rows are animation × direction, in the order of the table. A walk sheet has 5 walk rows (d0 to d4), then 5 shoot rows, then 5 die rows. Cells an animation doesn't use stay empty.
- **Directions:** only the right-facing half is stored. `d0` faces away (up the screen), then it turns clockwise through east (`d2` for 8 directions, `d4` for 16) to the last row, which faces the camera (down). The game mirrors these for the left side.
- The **tank turret** is drawn on top of the hull at the same anchor, so the turret can aim while the hull drives. Put the turret at the height it sits on the hull.
- The **gunship body** is drawn at zero altitude. The game lifts it and draws the shadow sheet separately on the ground.
- **Background:** transparent. Soft contact shadows under ground units belong in the sprite.
- **Hi-res:** sheets at exactly 2× or 3× size (cells, anchor and sheet all scaled) are detected on import and drawn at the right size.

## Look and camera

- The view is an oblique top-down camera: ground depth is squashed to **0.58** and heights are drawn at full size. Light comes from the **upper left**.
- Faction colours: Helios amber `#FFA630` on warm grey armour; Cobalt cyan `#2FD4FF` on navy steel, with glowing single-eye helmets; Ashen red `#FF4B4B` on rust, with horned helmets. Keep the bright faction accents, because they're how viewers tell teams apart at a glance.
- Readability beats detail. A trooper is about 50 px tall on stream, so silhouettes and the faction colour have to read at that size.

### From 3D (Blender or any renderer)
- **Blender:** `tools/blender/render_sprites.py` does all of the following automatically. See [`tools/blender/README.md`](../tools/blender/README.md).
- Orthographic camera, elevation **35.5°** (sin = 0.58). Stretch the result vertically by about 1.23× if you want heights to match the code-drawn art exactly; it's optional.
- Rotate the **model**, not the camera. Model headings for each stored direction (0° = facing east/right, positive = turning toward the camera):

| Directions | d0 | d1 | d2 | d3 | d4 | d5 | d6 | d7 | d8 |
|---|---|---|---|---|---|---|---|---|---|
| 8 (troopers, walker) | −90° | −59.9° | 0° | 59.9° | 90° | | | | |
| 16 (tank, turret, gunship, shadow) | −90° | −67.5° | −45° | −22.5° | 0° | 22.5° | 45° | 67.5° | 90° |

  (Troopers and the walker are aimed on screen, so their in-between headings are corrected for the camera tilt.)
- Render each frame at the cell size with the anchor at the listed pixel. Name the files `walk_d0_f0.png` and so on, then drop them all into the lab at once.

### From an AI image tool or a painter
1. In the lab, pick the unit, then **Download placeholder sheet** and **Download guide**.
2. Use the placeholder as the pose and size reference. Each cell is one pose.
3. Keep the cell grid and the anchor points exactly as they are. Import the result as one full sheet, or cut it into frames named like the frame list.
4. Check the lab preview: every direction should turn smoothly, and the feet shouldn't slide between frames.

## Files in this folder

- `manifest.js` is written by the lab and lists which sheets exist. `baked: true` means a placeholder; `baked: false` means real art.
- `<unit>__placeholder.png` files are placeholders. They are regenerated by **Bake & save all placeholders** and are not tracked in git.
- `<unit>.png` files are real, imported art. Commit these.
