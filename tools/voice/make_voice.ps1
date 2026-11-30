# Records the VOIDFRONT announcer ("VOIDFRONT Command") and packs it into js/war/voicebank.js.
#   powershell -ExecutionPolicy Bypass -File tools\voice\make_voice.ps1
# Each line is spoken once by a Windows voice, then FFmpeg turns it into the game's signature voice:
# pitched down, doubled with a metallic edge, broadcast-compressed, with a command-centre echo.
# The clips are stored as base64 in a script file so the game still works from file:// in OBS.
param(
  [string]$Voice = 'Microsoft David Desktop',
  [string]$Only = ''
)
$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..')
Set-Location $root
$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
if (-not $ffmpeg) { throw 'ffmpeg not found on PATH (winget install Gyan.FFmpeg)' }

# ---- the lines: key -> what is said ----
$lines = [ordered]@{
  'engage'          = 'All forces. Engage.'
  'briefing'        = 'Recruits. Report for deployment.'
  'deploy10'        = 'Deployment in ten seconds.'
  'f_helios'        = 'Helios'
  'f_cobalt'        = 'Cobalt'
  'f_ashen'         = 'Ashen'
  'fn_helios'       = 'The Helios Directorate'
  'fn_cobalt'       = 'The Cobalt Synod'
  'fn_ashen'        = 'The Ashen Reavers'
  'has_secured'     = 'has secured'
  'has_fallen'      = 'has fallen.'
  'gate_attack'     = 'warpgate under attack.'
  'is_victorious'   = 'is victorious.'
  'walker_deployed' = 'Assault walker deployed.'
  'walker_down'     = 'Walker destroyed.'
  'capital'         = 'Capital ship in orbit. Barrage incoming.'
  'orbital'         = 'Orbital strike inbound.'
  'thirty'          = 'Thirty seconds remain.'
  'streak3'         = 'Kill streak.'
  'streak5'         = 'Rampage.'
  'streak8'         = 'Unstoppable.'
  'streak12'        = 'Warlord.'
  'streak20'        = 'Legend of the void.'
}
# every facility name the continent generator can use (read straight from world.js so they always match)
$world = Get-Content js\war\world.js -Raw
$m = [regex]::Match($world, "const NAMES = \[(.*?)\];", 'Singleline')
foreach ($n in [regex]::Matches($m.Groups[1].Value, "'([^']+)'|`"([^`"]+)`"")) {
  $name = if ($n.Groups[1].Success) { $n.Groups[1].Value } else { $n.Groups[2].Value }
  $key = 'base_' + (($name.ToLower() -replace "[^a-z0-9]+", '_').Trim('_'))
  $lines[$key] = $name
}

$tmp = Join-Path $env:TEMP 'voidfront_voice'; New-Item -ItemType Directory -Force $tmp | Out-Null
$out = Join-Path $root 'audio\voice'; New-Item -ItemType Directory -Force $out | Out-Null
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$synth.SelectVoice($Voice)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(22050, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)

# the signature voice
$chain = @(
  'silenceremove=start_periods=1:start_threshold=-50dB', 'areverse',        # trim dead air at both ends,
  'silenceremove=start_periods=1:start_threshold=-50dB', 'areverse',        # so stitched sentences flow
  'highpass=f=90',
  'asetrate=22050*0.86', 'aresample=44100', 'atempo=1.10',                 # ~2.5 semitones down, a touch slower
  'equalizer=f=160:t=q:w=1:g=3', 'equalizer=f=350:t=q:w=1:g=-3',           # chest, less mud
  'equalizer=f=3000:t=q:w=1.2:g=5',                                         # presence: words cut through battle noise
  'chorus=0.8:0.9:24:0.25:0.3:1.6',                                         # one synthetic double
  'aecho=0.9:0.7:9:0.12',                                                   # faint metallic edge
  'acompressor=threshold=-20dB:ratio=4:attack=5:release=90:makeup=2',
  'aecho=0.9:0.7:85|170:0.10|0.05',                                         # command-centre echo
  'lowpass=f=7800',
  'apad=pad_dur=0.35',
  'loudnorm=I=-15:TP=-1.5:LRA=7'
) -join ','

$n = 0
foreach ($k in $lines.Keys) {
  if ($Only -and ($Only.Split(',') -notcontains $k)) { continue }
  $raw = Join-Path $tmp "$k.wav"
  $ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'><prosody rate='-12%' pitch='-5%'>$([System.Security.SecurityElement]::Escape($lines[$k]))</prosody></speak>"
  $synth.SetOutputToWaveFile($raw, $fmt); $synth.SpeakSsml($ssml); $synth.SetOutputToNull()
  & $ffmpeg -hide_banner -loglevel error -y -i $raw -af $chain -ac 1 -ar 44100 -c:a libmp3lame -b:a 48k (Join-Path $out "$k.mp3")
  if ($LASTEXITCODE) { throw "ffmpeg failed on $k" }
  $n++
}
$synth.Dispose()
"Recorded $n lines into audio\voice"
node tools\voice\pack.js
