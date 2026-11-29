# Rendering VOIDFRONT sprites from 3D models in Blender

`render_sprites.py` renders a 3D model into the exact frames the game's sprite sheets need. It uses the game's camera (orthographic, 35.5° down), light from the upper left, a transparent background with a soft ground shadow, and every stored direction and animation frame. Each frame is written as its own PNG, named like `walk_d0_f0.png`. You then drop the folder's PNGs onto `sprite-lab.html`, which packs them into a sheet and saves it as real art.

It needs Blender 3.6 LTS or newer (free, from blender.org or Steam). It was tested with Blender 5.3 from Steam. The script runs in the background with no window and takes a few seconds per sheet: about 16 s for a full trooper (85 frames) with Cycles.

## 0. The game's own unit models (already made)

Every VOIDFRONT unit exists as a rigged, animated Blender model in [`models/`](../../models/): troopers, heavies, medics, snipers, walkers, tanks and gunships for all three factions (21 `.blend` files). They come from `build_units.py`, which builds them from hard-surface parts in code, so their proportions, faction styles and animations are easy to change and regenerate.

| File | What it does |
|---|---|
| `build_units.py` | Builds the 21 `.blend` models (armature named `Rig`, actions `walk`/`shoot`/`die`, `fire`, `fly`) |
| `make_all.ps1` | Builds the models, then renders every sprite sheet straight into `sprites/` and registers it as real art. Takes about 10 minutes |
| `render_sprites.py --sheet NAME` | Renders one model and packs the finished sheet into `sprites/NAME.png` (no sprite-lab step needed) |
| `preview.py` | A close-up of a model from three game angles, for judging changes |

```powershell
powershell -ExecutionPolicy Bypass -File tools\blender\make_all.ps1
```
```powershell
powershell -ExecutionPolicy Bypass -File tools\blender\make_all.ps1 -Only trooper_helios,tank_cobalt
```
```powershell
& "D:\SteamLibrary\steamapps\common\Blender\blender.exe" models\trooper_helios.blend --background --python tools\blender\preview.py -- --out preview.png --action shoot --frame 2
```

To change a unit, either edit the `.blend` file in Blender and re-render just that unit with `make_all.ps1 -SkipBuild -Only <unit>`, or change `build_units.py` and rebuild. A rebuild overwrites hand edits in `models/`.

## 1. Try it without a model

The script can build a simple test trooper. This checks the whole path: Blender → frames → sprite lab → game. In PowerShell, from the project folder (this is the path of the Steam install on this PC; a blender.org install is usually under `C:\Program Files\Blender Foundation\`):

```powershell
& "D:\SteamLibrary\steamapps\common\Blender\blender.exe" --background --python tools\blender\render_sprites.py -- --demo infantry --out renders\demo_trooper
```

It writes 85 frames (5 directions × 17 frames) to `renders\demo_trooper`. Then:

1. Run `node serve.js` and open http://localhost:8080/sprite-lab.html.
2. Pick **trooper_helios** in the list, drop all the PNGs onto the import box, check the preview, then click **Save as real art**.
3. Open the game: Helios riflemen now use the test model. To undo, click **Remove imported art** in the lab.

## 2. Your own model

Set up the `.blend` file like this:

- **Ground origin.** The model touches the ground at the world origin: feet at z = 0, centred between the feet (or the middle of a vehicle's footprint).
- **Facing.** The model faces **+X**. If it faces another way, pass `--forward -Y` (or `+Y`, `-X`).
- **Animations.** One action per animation, named after the sheet animation:

| Sheet | Actions | Frames rendered |
|---|---|---|
| infantry (`trooper`, `heavy`, `medic`, `sniper`) | `walk` (loop), `shoot`, `die` | 8 · 3 · 6 |
| walker | `walk` (loop), `shoot` | 6 · 2 |
| tank hull | `move` (loop, optional) | 4 |
| turret | `aim` (optional), `fire` | 1 · 2 |
| gunship | `fly` (loop, optional) | 2 |

  If your actions have other names, map them, e.g. `--actions walk=Run,shoot=Fire_Rifle,die=Death_Back`. Each action is sampled evenly across its frame range. A missing action renders the rest pose, which is fine for vehicles.
- **Muzzle flashes and glows.** Model them as emissive objects animated inside the `shoot`/`fire` actions. Faction colours: Helios `#FFA630`, Cobalt `#2FD4FF`, Ashen `#FF4B4B`.

Then render each sheet into its own folder:

```powershell
$blender = "D:\SteamLibrary\steamapps\common\Blender\blender.exe"
```
```powershell
& $blender models\trooper_helios.blend --background --python tools\blender\render_sprites.py -- --type infantry --out renders\trooper_helios
```
```powershell
& $blender models\tank_helios.blend --background --python tools\blender\render_sprites.py -- --type tank --hide "Turret*" --out renders\tank_helios
```
```powershell
& $blender models\tank_helios.blend --background --python tools\blender\render_sprites.py -- --type turret --only "Turret*" --out renders\turret_helios
```
```powershell
& $blender models\gunship_helios.blend --background --python tools\blender\render_sprites.py -- --type gunship --out renders\gunship_helios
```
```powershell
& $blender models\gunship_helios.blend --background --python tools\blender\render_sprites.py -- --type shadow --out renders\shadow_helios
```

Import each folder in the sprite lab under the matching name (`tank_helios`, `turret_helios`, …).

## Options

| Option | Meaning |
|---|---|
| `--type` | `infantry`, `walker`, `tank`, `turret`, `gunship`, `shadow` |
| `--out` | output folder |
| `--actions` | map animation names to your actions: `walk=Run,shoot=Fire` |
| `--rig` | the object that plays the actions (default: first armature, else first animated object) |
| `--only` / `--hide` | render only / hide objects by name pattern, comma separated: `"Turret*,Barrel*"` |
| `--forward` | the way the model faces: `+X` (default), `-X`, `+Y`, `-Y` |
| `--ppu` | pixels per Blender unit. By default the model is fitted to the size the game draws it at: 60 px tall for troopers, 125 px for the walker, 150–160 px long for vehicles |
| `--scale 2` | render a hi-res (2×) sheet for crisp close-ups; the lab detects it on import |
| `--engine` | `cycles` (default, with ground shadow), `eevee` (no ground shadow), `workbench` |
| `--samples` | Cycles samples (default 32; frames are small, so this stays fast) |
| `--no-light` | keep the scene's own lights instead of the standard key and fill sun |

## How the camera matches the game

The game draws the ground squashed to 0.58 of its depth, with heights at full size. An orthographic camera 35.5° above the ground gives the same ground squash (sin 35.5° = 0.58). Heights come out slightly shorter (×0.81), which reads fine; with the default size fitting, troopers still end up 60 px tall. The camera is shifted so the world origin lands on the anchor pixel of every cell, so frames line up with no manual alignment. Directions are made by rotating the model (not the camera), using the headings in `sprites/README.md`.

Tested in Blender 5.3 with the demo trooper and demo tank, in every mode: infantry, tank hull, turret, gunship, shadow, and 2× with Cycles and EEVEE. The frames were imported through the sprite lab and checked in game. It is written to also work on 3.6–4.x. If an older version complains, the error names the line.
