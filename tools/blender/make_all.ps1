# Builds every VOIDFRONT unit, building and prop model in Blender and renders it straight into the game's sprite sheets.
#   powershell -ExecutionPolicy Bypass -File tools\blender\make_all.ps1                     (everything, ~15 min)
#   powershell -ExecutionPolicy Bypass -File tools\blender\make_all.ps1 -Only trooper_helios,tank_cobalt,bunker,wall
# Set -Blender if Blender lives somewhere else. Models land in models\, sheets in sprites\ (registered as real art).
param(
  [string]$Blender = "D:\SteamLibrary\steamapps\common\Blender\blender.exe",
  [string[]]$Only = @(),
  [switch]$SkipBuild
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $root
if (-not (Test-Path $Blender)) { throw "Blender not found at $Blender (pass -Blender <path to blender.exe>)" }
$only = ($Only -join ',').Split(',') | Where-Object { $_ }
function Run-Blender([string]$argLine) {
  $out = cmd /c "`"$Blender`" $argLine 2>&1" | Out-String
  $out -split "`n" | Where-Object { $_ -match 'build_units:|build_structures: built|render_sprites: (packed|wrote)|Error|Traceback' } | ForEach-Object { "  " + $_.Trim() }
  if ($out -match 'Traceback') { throw "Blender failed: $argLine" }
}
$t0 = Get-Date

# ---- units ----
$factions = 'helios', 'cobalt', 'ashen'
$units = 'trooper', 'heavy', 'medic', 'sniper', 'walker', 'tank', 'gunship'
$keys = @(foreach ($u in $units) { foreach ($f in $factions) { "${u}_$f" } })
if ($only) { $keys = @($keys | Where-Object { $only -contains $_ }) }
if ($keys.Count -and -not $SkipBuild) {
  "Building $($keys.Count) unit models..."
  Run-Blender "--background --factory-startup --python tools\blender\build_units.py -- --out models --only $($keys -join ',')"
}
foreach ($k in $keys) {
  $u, $f = $k.Split('_')
  "Rendering $k"
  $r = "models\$k.blend --background --python tools\blender\render_sprites.py --"
  switch ($u) {
    'walker'  { Run-Blender "$r --type walker --out renders\$k --sheet $k" }
    'tank'    { Run-Blender "$r --type tank --hide Turret* --out renders\$k --sheet tank_$f"
                Run-Blender "$r --type turret --only Turret* --out renders\turret_$f --sheet turret_$f" }
    'gunship' { Run-Blender "$r --type gunship --out renders\$k --sheet gunship_$f"
                Run-Blender "$r --type shadow --out renders\shadow_$f --sheet shadow_$f" }
    default   { Run-Blender "$r --type infantry --ppu 40 --out renders\$k --sheet $k" }
  }
}

# ---- buildings, warpgates and battlefield props ----
$structs = 'bunker', 'tower', 'gen', 'depot', 'turret', 'bay', 'ruin', 'wreck', 'gate_helios', 'gate_cobalt', 'gate_ashen'
$propKeys = 'wall', 'sandbag', 'trap'
$sk = @(($structs + $propKeys) | Where-Object { -not $only -or ($only -contains $_) })
if ($sk.Count -and -not $SkipBuild) {
  "Building $($sk.Count) structures..."
  Run-Blender "--background --factory-startup --python tools\blender\build_structures.py -- --out models\structures --only $($sk -join ',')"
}
foreach ($k in $sk) {
  "Rendering $k"
  $type = if ($propKeys -contains $k) { 'prop' } else { 'structure' }
  $sheet = if ($type -eq 'prop') { "prop_$k" } elseif ($k -like 'gate_*') { $k } else { "bld_$k" }
  Run-Blender "models\structures\$k.blend --background --python tools\blender\render_sprites.py -- --type $type --out renders\$sheet --sheet $sheet"
}
# ---- terrain scenery: rock formations, crystals, trees, pylons, wrecks ----
$envKeys = 'boulder', 'boulder2', 'mesa', 'mesa2', 'spire', 'crystal', 'small', 'tree', 'pylon', 'pipe', 'barrels', 'bones', 'plant', 'hulk'
$ek = @($envKeys | Where-Object { -not $only -or ($only -contains $_) })
if ($ek.Count -and -not $SkipBuild) {
  "Building $($ek.Count) scenery models..."
  Run-Blender "--background --factory-startup --python tools\blender\build_environment.py -- --out models\environment --only $($ek -join ',')"
}
foreach ($k in $ek) {
  "Rendering env_$k"
  Run-Blender "models\environment\$k.blend --background --python tools\blender\render_sprites.py -- --type structure --out renders\env_$k --sheet env_$k"
}
"Done in $([int]((Get-Date) - $t0).TotalMinutes) min. Reload the game (or the OBS source) to see the new art."
