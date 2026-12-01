# BLOB BRAWL — a Twitch chat battle royale

Viewers type `!join` and drop into a floating **isometric** tile arena as a squishy blob with their name on it.
Chat fights by typing commands. The arena crumbles from the edges inward, tile by tile, and meteors punch holes in it. The last blob standing wins, and its win is saved to a leaderboard.
Bits, tips and subs trigger revives, meteor strikes, giant mode and armageddon, live on stream.

It runs as a single web page, loaded as an **OBS Browser Source**. There is no install, no build step and no server.

| Lobby | Brawl | $10 Armageddon | Victory |
|---|---|---|---|
| ![](docs/lobby.jpg) | ![](docs/fight.jpg) | ![](docs/armageddon.jpg) | ![](docs/victory.jpg) |

![18 emotions](docs/emotions.jpg)

---

## Quick start

1. Open `setup.html` in your browser (double-click it). Enter your channel name, plus your StreamElements JWT if you want tips. Then **Copy URL**.
2. In OBS, go to **Sources → + → Browser**, paste the URL and set **1920 × 1080**. Tick **Control audio via OBS**.
3. Go live and tell chat to type `!join`.

To try it without going live, open `index.html?demo=1`. Fake chatters will join, fight and donate.
You can also run `node serve.js` and open http://localhost:8080/?demo=1.

### Chat commands

| Command | What it does |
|---|---|
| `!join` (or `!play`) | Enter the next brawl. Any command in the lobby also joins you. A `!join` up to **6 s into a fight** still gets you in (late entry with a shield), so stream delay doesn't lock people out. |
| `!attack` | **Stance:** hunt anyone nearby. Hits a little harder, takes a little more knockback. Lasts until you change it. |
| `!defend` | **Stance:** hold the middle, dodge meteors, only counter-attack what comes close. Takes 20% less knockback. |
| `!target name` | **Grudge match:** your blob chases that player anywhere on the arena. They get a red crosshair and a scared face. |
| `!dash` | **Load a power dash**, fired automatically when a rival is in range (1.5× knockback). |
| `!jump` | **Load a rescue jump**, fired automatically when you're falling and normal recovery has run out. That's the "SAVED!" moment. Everyone starts each round with one. |
| `!slam` | **Load a power slam**, fired automatically on a nearby crowd (bigger shockwave). |
| `!boo` | When you're knocked out, your ghost haunts the void around the arena and pushes the nearest blob. |
| `!stats [name]` · `!top` · `!brawl` | Your record and rank · the top 5 · a one-message how-to. Needs the chat bot (see below). |
| `!bb start` / `!bb reset` / `!bb bots` | Mods and the broadcaster only. |

You can hold up to 3 of each power move. They show as colored pips under your blob. The old `!left` `!right` `!up` `!down` still work and load a dash.

### Chat bot replies (optional)

With a bot account connected, the game talks back in chat, so viewers know their command worked without watching the overlay:

| When | Example |
|---|---|
| People join (batched, every 4 s) | ✅ In the brawl: @PixelPanda @MossyRock @NightOwl (4 players) · Steer with !attack !defend !target name… |
| A round starts | 🔔 Brawl #3 is ON with 14 blobs! Just got here? !join in the next few seconds for a late entry |
| People get knocked out (batched) | 💀 Out: @BeanKing @MossyRock · ghosts can !boo · comeback for $1 or 100 bits |
| A round ends | 🏆 @NightOwl wins Brawl #3 with 4 KOs! (7 total wins, 🔥 3 in a row) · Most KOs: @MossyRock (5) · Next lobby open — !join |
| A donation, bits or a sub | 💖 Thank you @SoloCheerer for the 300 bits! → SHIELD + HEAL + 3 METEORS |
| A hype train or gift bomb | 💖 HUGE thanks @Fan0 @Fan1 … +15 more — 30 power-ups worth $60 just hit the arena! |
| A grudge is declared | 🎯 @MossyRock has a GRUDGE against @PixelPanda! @PixelPanda, better !defend… or !target them back |
| A raid arrives | 🎉 Welcome raiders from @CoolStreamer! Type !join to drop into Blob Brawl… |
| `!stats` / `!top` / `!brawl` | Posted as a threaded reply to the viewer's own message |

**It's built to never spam:**
- At most one message every 2 s, well under Twitch's limit of 20 per 30 s.
- Anything that happens to many people at once (joins, knockouts, donation bursts) becomes one message.
- The queue never holds more than 8 messages; if it backs up, the least important ones are dropped.
- Twitch blocks identical repeated messages, so repeats get an invisible tweak.
- Command replies have cooldowns.
- `replies=min` keeps only winners, thank-yous and commands. `replies=off` silences the bot.

**Setup:** in `setup.html`, register a free Twitch app (the page shows the exact redirect URL to use), paste its Client ID and click **Connect bot account**. This uses Twitch's own login page, so the token never goes through a third-party site. Run `node serve.js` and open `http://localhost:8080/setup.html` for this step, because Twitch can't redirect back to a `file://` page. If the token is wrong or expired, the overlay shows `bot: login failed` and keeps working read-only. Tokens expire after about 60 days; click Connect again when they do. Making the bot a **mod** in your channel gives it higher rate limits. The bot posts over Twitch IRC (scopes `chat:read chat:edit`), which Twitch still supports. If Twitch ever retires IRC chat, this is the piece that would need to move to their newer chat API.

### Built for stream delay

Viewers see the stream **2–10 seconds late**, so any mechanic that needs split-second reactions feels broken for them. Blob Brawl never asks for exact timing:

- Every blob runs its own **brain** (movement, attacks, ledge recovery).
- Chat steers it with **stances**, which are persistent intents, and feeds it **power-move charges**, which the brain spends at the right moment. A `!jump` typed 8 seconds ago still saves you at exactly the right time.
- Measured in simulation with chat delayed by a random 2–8 s and players typing every 6–15 s: players who typed won **64%** of rounds against equal numbers of non-typers, and survived longer on average. With 2 players against 6 CPU bots, the humans won **11 of 14**.

### Power-ups (configurable in setup)

| Support | Effect |
|---|---|
| **$1 / 100 bits** | **Revive** if you're out, **drop in** mid-round if you're not playing, or **shield + full heal** if you're alive |
| **$3 / 300 bits** | + Meteor strike aimed at rivals (one more meteor per extra $1, up to 12). **You get credit for the KOs.** |
| **$5 / 500 bits** | + **GIANT MODE** for 12 s: 2× size and 1.6× knockback |
| **$10 / 1000 bits** | + **ARMAGEDDON**: everyone else is launched and 14 meteors fall |
| Sub / resub | Counts as $5, plus a permanent crown cosmetic |
| Gift subs | $5 per gift (up to 4) to the gifter |
| Raid | Big welcome banner, and the lobby stays open at least 30 s more for the raiders to `!join` |

Every chat message from anyone also fills the **HYPE meter**. When it's full, a 10-second chaos event fires: low gravity, meteor shower, hurricane or mega knockback.

---

## Personality: every blob is a cartoon character

Each blob gets a **persona** from its name (cheery, grumpy, nervous or cocky). The persona sets its resting face and its voice pitch. On top of that, the blob reacts with **18 exaggerated emotions** to whatever is happening:

- **Wild takes:** on a big hit, the eyes pop out of the face, the body jiggles like jelly, and the blob yells ("MY BEAN!").
- **Panic:** over the void, a blob flails its arms, its pupils shrink to pinpricks, it screams and sweats ("I REGRET NOTHIIING!").
- **Smug:** after a KO, the attacker gets half-lidded eyes, a raised brow, a smirk and crossed arms ("Get bonked!").
- **Crowd reactions:** nearby blobs **laugh** (squinting, holding their bellies) or **gasp** when someone gets knocked out.
- **Other states:** scared of cracking tiles and meteors (hands on cheeks), dizzy (swirl eyes, orbiting stars), rage (anger vein, steam), love on a donation (heart eyes), sleepy when idle (Zzz, drool), crying ghosts, and a star-eyed winner.
- **Chat becomes speech:** a player's normal chat messages appear as speech bubbles above their own blob, in cartoon mumble-talk. Chat mood shows on the face too: `lol` makes the blob laugh, `<3` gives heart eyes, `nooo` makes it cry. If a mod deletes a message or times someone out, the bubble disappears. Turn this off with `?bubbles=0`.

## Why it's designed this way

This is an original game built on patterns that have proven themselves in chat-driven stream games: the type-to-join marble races, chat avatars, and "chat controls the chaos" integrations like the ones Twitch highlighted in its Dead Cells case study.

**Things that drive typing (views, chat activity, discoverability):**
- **Zero-friction entry.** One word joins, and any action command auto-joins in the lobby.
- **Your name on screen.** The thing on screen is *you*, and recognition is the strongest retention lever in streaming.
- **Agency that survives the delay.** Stances, grudges and loaded power moves give typing a real, measurable edge without asking for reflexes over a delayed stream. Typing `!jump` is buying insurance, and it pays off with a big "SAVED!" moment.
- **Elimination isn't the end.** Ghosts keep playing with `!boo`, so knocked-out viewers stay in chat instead of leaving.
- **Shared goal.** The hype meter turns plain chatting into a community goal with a visible payoff.
- **Short rounds** (30–90 s) on a loop, so someone who just arrived is never more than a minute from playing.
- **CPU fill bots**, so the game looks alive with 1 viewer as well as with 100. This solves the cold-start problem for small channels.

**Things that drive donations (without pay-to-win frustration):**
- **Recognition first.** Every bit, tip and sub gets a big animated banner, confetti and a sound sting. The donor *is* the show for a few seconds.
- **The "continue" mechanic.** Getting knocked out is a natural moment where $1 brings you back. It's emotionally timed rather than a cold ask.
- **Power to the donor, fun for everyone.** Meteors and armageddon are spectacles everyone enjoys watching. They hit others but are dodgeable, and donors get KO credit.
- **Cheap tiers first.** The $1 / 100-bit tier is the most important one, because a low first ask converts lurkers into supporters.
- **Prices always on screen.** The lobby shows the full price list, and the fight HUD shows the revive price.

**Game feel ("juice") checklist:**
- Squash and stretch on every jump, land, dash and hit, and blobs lean into their velocity.
- **Hit-stop** freeze frames that scale with impact strength.
- Trauma-based **screen shake**, white impact flashes and expanding shock rings.
- Particles everywhere: dust, sparks, stars, debris, meteor fire, confetti.
- Damage numbers and **knockback that grows with damage %**, so tension builds every round.
- **Slow motion** on the final KO, then winner god rays and a fanfare.
- Announcer callouts with elastic pop-in: FIRST BONK, DOUBLE BONK, RAMPAGE, FINAL SHOWDOWN, SUDDEN DEATH.
- Expressive faces: eyes track velocity, blinks, X-eyes when hurt, angry brows when attacking, cheeks.
- A 2:1 isometric tile arena: outer rings shake, flash red and crack, then fall away in waves. Meteors and giant slams punch holes, and the sky shifts toward red as the floor disappears.
- Synthesized sound for every action (no audio files), rate-limited so 100 blobs never get too loud.

---

## Brand kit and OBS scenes

`brand.html` draws a full channel identity with the game's own art: profile pictures (your channel plus a referee for the bot), banners, an offline screen, About panels, 8 emotes, 5 sub-badge tiers and a channel-points icon. Everything is pre-exported in [`brand/`](brand/), with [where to upload each file and ready-to-paste bios and panel text](brand/README.md). `scenes.html` adds animated **Starting Soon** (with a countdown), **BRB** and **Ending** scenes for OBS.

![brand](brand/banner-main-1200x480.png)

---

# VOIDFRONT — a Twitch chat war (second game)

A darker, more serious mode in the style of classic sci-fi real-time strategy. Viewers **enlist in a faction** and fight as armored troopers on a battlefield with bases, capture points, cliffs and rock formations. Some bases sit on high ground that can only be reached by ramps, and troops shooting down from it hit harder and reach further. Chat votes on its faction's orders, loads abilities, and pays for orbital strikes. Factions, units, art and names are all original.

| Briefing (continent overview) | Auto camera on the biggest fight | Close-up | $10 capital barrage |
|---|---|---|---|
| ![](docs/voidfront-briefing.jpg) | ![](docs/voidfront-war.jpg) | ![](docs/voidfront-closeup.jpg) | ![](docs/voidfront-barrage.jpg) |

**Run it:** open `war.html` (or `war.html?demo=1` for fake chat), or pick **VOIDFRONT** in `setup.html` to build the OBS link. It uses the same channel, StreamElements token and chat bot settings as Blob Brawl.

**Factions:** Helios Directorate (amber, armored human army), Cobalt Synod (cyan, synthetic machine legion), and with `&factions=3`, the Ashen Reavers (red raider clans). New recruits go to the side with fewer players, and AI troopers keep the sides even.

**The continent:** every war is fought on a new, generated continent (about 2.5 screens wide). It has 12 to 15 named facilities, each with bunkers, comm towers, generators and depots, connected by roads into a **lattice**. Each faction starts at a warpgate. As in PlanetSide, a faction can only capture a facility **linked to one it already holds**, so fighting forms real front lines. Troopers respawn at the held facility closest to where they are needed. Each side also fields AI **tanks** and a **gunship**. A faction that is losing ground gets faster respawns and extra reinforcements, so wars swing back and forth.

**The camera directs itself:** it tracks where the fighting is hottest (shots, kills, explosions, contested bases), holds on a fight for at least 6 seconds, cuts to big moments (orbital strikes, drop pods, walkers, gate attacks, captures), and zooms in or out with the size of the fight. A "BATTLE FOR …" banner names the location, and the minimap shows the whole continent, the lattice, the hot zones and the camera's view. The streamer can take over with the arrow keys and `+`/`-`, press `O` for the overview, and press `C` to return to auto. Add `&camera=overview` to the link to keep the whole continent in view.

**How a war works:** a 40 s briefing, where viewers enlist and their troopers line up at their warpgate. Then up to 10 minutes of war. Each held facility scores 1 point every 4 s, each kill scores 1 and each vehicle kill scores 5. The first faction to 1000 wins, as does a faction holding 85% of the continent, or the leader when time runs out. Destroying an enemy **warpgate** wins instantly. AI-only test wars last about 6 to 7 minutes. Viewers stay enlisted for the next war for 15 minutes after they last typed. Add `&seed=123` to the link to always play the same continent.

| Command | What it does |
|---|---|
| `!join`, `!join helios`, `!join cobalt`, `!join ashen` | Enlist, or pick or switch sides (switching only during the briefing). Any game command also enlists you. |
| `!push` / `!hold` | Vote on your faction's order: attack open objectives, or defend what you hold. Votes count for 45 s. |
| `!a` `!b` `!c` … | Vote for a facility to focus on, by the letter on its label. The faction panel shows the result. |
| `!grenade` `!stim` `!shield` | Load an ability (up to 3 each). Your trooper uses it at the right moment: grenades when enemies bunch up, stims in a firefight, shields when hurt. |
| `!heavy` `!medic` `!sniper` `!trooper` | Change class: rockets, a healing beam, a long-range rifle with a laser sight, or the balanced rifle. |
| `!stats` `!top` `!score` `!war` | Bot replies: service record, leaderboard, live score, how to play. |
| `!vf start` / `!vf end` / `!vf reset` | Mods only. |

Plain chat from enlisted viewers shows up as **radio chatter** above their trooper and in the COMMS log.

**Spanish / Español:** every command also works in Spanish, with or without accents: `!unirse` (`!unirse azul` / `rojo` / `dorado`), `!atacar` / `!defender`, `!ir b`, `!granada` `!adrenalina` `!escudo`, `!pesado` `!medico` `!francotirador` `!soldado`, and the bot's `!estadisticas` `!ranking` `!marcador` `!ayuda` (answered in Spanish). Pick the screen language in setup or with `&lang=`:

| `lang` | Screens and bot |
|---|---|
| `en` (default) | English |
| `es` | Everything on screen and in the bot in Spanish |
| `both` | English screens, but the command card, briefing and bot help show English and Spanish side by side |

The announcer voice stays English in every mode.

**Support** (prices are set in setup; each tier includes the ones below it):

| Tier | Effect |
|---|---|
| under $1 / bits | Supply drop: +1 of every ability |
| $1 / 100 bits | **Drop pod** lands at the front. It brings you back instantly if you're down, or gives you an overshield, plus 2 AI escorts. |
| $3 | **Orbital strike** on the biggest enemy cluster, with a targeting reticle and countdown |
| $5 | **Assault walker** piloted by you: 1500 HP, cannon and minigun, lasts 70 s |
| $10 | **Capital ship barrage**: a warship crosses the sky, 16 strikes hit the biggest enemy concentration, and your faction gets +25 score |
| Sub | Veteran rank: gold chevrons, more HP, faster respawn |

Anything donated before a war starts is queued and deploys when the war begins.

**Brand kit:** `war-brand.html` draws a full sci-fi identity: the VOIDFRONT logo, a command-AI bot portrait, banners, a "SIGNAL LOST" offline screen, 8 panels, emotes (faction emblems, troopers, orbital, GG), rank-insignia sub badges and a "Void Shards" points icon. Everything is exported to [`brand/voidfront/`](brand/voidfront/), [with an upload guide](brand/voidfront/README.md). The animated OBS scenes are `war-scenes.html?scene=starting&minutes=5`, `?scene=brb` and `?scene=ending&winner=cobalt`.

![voidfront banner](brand/voidfront/banner-main-1200x480.png)

**Sprite pipeline (for real art):** units can be drawn from sprite sheets instead of code. `sprite-lab.html` generates placeholder sheets in the exact layout the game expects, exports guides and templates for an artist, AI image tool or 3D renderer, and imports finished art as a full sheet or loose frames. Units with real art use it and all others stay code-drawn, so art can be added one unit at a time. Units, frame counts, directions, anchors and the 3D camera angles are in [`sprites/README.md`](sprites/README.md). To render 3D models straight into those frames, use [`tools/blender/render_sprites.py`](tools/blender/README.md); its `--demo` mode builds a test model, so you can try the whole path before you have a real one. **The game ships with real 3D unit art:** `models/` holds rigged, animated Blender models for every unit and faction, built by `tools/blender/build_units.py` and rendered into `sprites/` by `tools/blender/make_all.ps1`. The `sprites` URL parameter is `art` (default), `all` (also placeholders) or `off`.

**Test keys:** `J` enlist, `1`–`4` each support tier, `T` tip, `B` bits, `S` sub, `R` raid, `Enter` start, `Esc` reset. **Camera:** arrows, `+` `-`, `O` overview, `C` auto.

---

# LAST LANTERN — co-op night defence for small audiences (third game)

Blob Brawl and VOIDFRONT are at their best with a busy chat. LAST LANTERN is built for the other case: **one viewer is a full game**, and every viewer who joins makes the night bigger.

| Camp (waiting for wardens) | One viewer, night 2 | 21 wardens vs a boss | Dawn vote |
|---|---|---|---|
| ![](docs/lantern-camp.jpg) | ![](docs/lantern-solo.jpg) | ![](docs/lantern-crowd.jpg) | ![](docs/lantern-dawn.jpg) |

A lantern burns in a forest clearing. Every night, monsters come out of the trees to put it out. Each viewer who types `!join` becomes a **warden** with their name on it, who defends the lantern **on their own**. Lurkers still play. Chat steers the run:

| Command | What it does |
|---|---|
| `!join` (`!unirse`), optionally `!join archer` | Become a warden. The class is remembered for next time. |
| `!knight` `!archer` `!mage` `!cleric` (`!caballero` `!arquero` `!mago` `!clerigo`) | Switch class. Knight holds the line and taunts, archer shoots far and fast, mage splashes fire, cleric heals wardens and the lantern. |
| `!power` (`!poder`) | The class special: Shield Wall, Arrow Storm, Meteor or Sanctuary. A ✦ next to the name means it is ready. |
| **any chat message** | **Rallies** your warden: 6 s of +30% damage and speed, with a fire ring under them. Talking in chat *is* playing. |
| `1` `2` `3` at dawn | Vote for the team's next upgrade (brighter flame, watchtower, ember spirits, bonfire, tempered steel…). With one viewer, their vote applies at once. |
| `!stats` `!best` `!top` `!lantern` (`!estadisticas` `!record` `!ranking` `!farol`) | Bot replies: your level and kills, the record night, the leaderboard, how to play. |

**How it scales:**
- **0 viewers:** the camp screen is a waiting room. The old Lantern Keeper fights a few stray wisps, and the screen asks for `!join` and shows the four classes.
- **The first `!join`** starts a 12-second countdown to night 1.
- **The size of each night** follows the number of wardens. One viewer plus the Keeper is the baseline. Past about 5 wardens, monsters get tougher rather than more numerous, so the screen stays readable.
- **The camera** moves in close when the watch is small and widens as it grows, so one viewer never looks lost on an empty map.

**Balance:** simulated runs without anyone typing last 5–9 nights solo (9–14 min) and 5–11 nights for 2–20 viewers (9–17 min). A run with chat activity, powers and support goes further.

**Progression:** every warden levels up from kills and nights survived (`LV` next to the name, up to +60% strength at level 25). Levels are saved in the browser, so regulars come back stronger. That is a reason to come back, which matters most on a small channel. The record night is saved and shown at the top right.

**Support** (each tier includes the ones below it, prices in `setup.html`):

| Tip | Effect |
|---|---|
| **$1** Lamp oil | heals the lantern 35% and flares its light |
| **$3** Sunflare | scorches every monster on screen |
| **$5** Stone guardian | a golem with the supporter's name fights for the rest of the run |
| **$10** Early dawn | ends the night now and grants a bonus upgrade |

Smaller amounts (bits) still heal the lantern a little and rally the supporter's warden. A **raid** sends village militia for the next night.

**Run it:** pick **LAST LANTERN** in `setup.html`, or open `lantern.html?demo=1` (one fake viewer) or `?demo=20`. Mods: `!ll start` skips the countdown or the dawn vote, and `!ll reset` restarts the run. **Test keys:** `J` join, `P` power, `1`–`4` support tiers (or a vote at dawn), `T` tip, `B` bits, `S` sub, `R` raid, `Enter` start, `Esc` reset. Languages work as in VOIDFRONT: `lang=en`, `es` or `both`. Everything is drawn in code and the sound is synthesized: no asset files.

---

## Making it pay: a stream playbook

1. **Run it as a segment.** For example, the first 20 minutes of stream, or between matches of your main game. Put "!join to play" in your stream title.
2. **Say donor names out loud.** The banner is the hook. Your voice reaction is the reward.
3. **Run tournaments.** "First to 3 wins gets VIP for a week" or "Champion picks the next game". The persistent leaderboard makes this work. *Don't offer cash prizes for a paid-entry game, because that can count as gambling. Use cosmetic, social or channel rewards.*
4. **Hype-train synergy.** Subs and gifts power the blobs, so a hype train turns into a meteor storm.
5. **Clip it.** Armageddon moments and last-second recoveries are made for clips and Shorts, which brings in new viewers.
6. **Tune the prices to your audience** in setup. Smaller channels often convert better with $1 / $2 / $5 / $10.

---

## Project layout

```
index.html     the game (OBS browser source)
setup.html     URL builder + OBS instructions + bot connect
brand.html     brand kit generator (exports to brand/)
scenes.html    animated OBS scenes: starting / brb / ending
js/art.js      shared art helpers for brand + scenes
serve.js       zero-dependency local server (node serve.js); also saves brand exports
js/config.js   defaults; every value can be overridden via URL parameters
js/chat.js     Twitch IRC (anonymous, read-only) + StreamElements Astro tips
js/game.js     3D simulation (x,y floor + z height), tile arena, combat, rounds, support effects, hype
js/render.js   isometric projection, depth-sorted world, HUD
js/fx.js       particles, shake, hit-stop, slow-mo, callouts
js/face.js     personalities: 18 emotions, arms, jelly bodies, speech bubbles
js/bot.js      chat bot replies: batching, throttling, !stats !top !brawl
js/audio.js    WebAudio synthesized SFX
js/main.js     loop, event wiring, test keys, demo mode

war.html          VOIDFRONT (OBS browser source)
war-brand.html    VOIDFRONT brand kit (exports to brand/voidfront/)
war-scenes.html   VOIDFRONT animated OBS scenes
js/war/config.js  defaults (URL-overridable)
js/war/i18n.js    screen and bot text in English and Spanish (lang = en · es · both)
js/war/art.js     factions, jointed troopers, tanks, gunships, walker, gates, facility buildings, rocks, emblems, logo, HUD, icons
js/war/frames.js  faction-skinned console frames (Helios brass, Cobalt holo-glass, Ashen scrap iron), cached per size
js/war/world.js   continent generator (facilities, lattice, plateaus, cliffs and ramps, rocks), oblique projection, pre-rendered terrain
js/war/sim.js     war simulation: AI, vehicles, lattice capture, spawns, votes, support, heat map, war flow, stats
js/war/camera.js  auto-director camera (follows the biggest fight) + manual controls
js/war/sprites.js sprite-sheet spec, loader and drawing (falls back to code-drawn art)
sprite-lab.html   bake placeholders, preview, export templates, import art (saves to sprites/)
tools/blender/    build_units.py (21 rigged unit models), make_all.ps1 (build + render all), render_sprites.py, preview.py
models/           the unit models as .blend files
js/war/render.js  camera-culled, depth-sorted battlefield, lighting, labels, minimap, HUD, briefing/debrief
js/war/fx.js      particles, tracers, shock rings, orbital beams, shake
js/war/sfx.js     synthesized weapons/explosions, ambient drone, the VOIDFRONT Command announcer
js/war/voicebank.js  recorded announcer clips (generated by tools/voice/make_voice.ps1: Windows voice + FFmpeg processing)
js/war/bot.js     chat bot replies for the war
js/war/scene.js   battle tableaux + command-AI portrait for brand kit and scenes
js/war/main.js    loop, event wiring, test keys, demo mode

lantern.html          LAST LANTERN (OBS browser source)
js/lantern/config.js  defaults (URL-overridable)
js/lantern/i18n.js    screen and bot text in English and Spanish
js/lantern/sim.js     wardens, monsters, bosses, nights, dawn votes, upgrades, support, saved levels and record
js/lantern/render.js  forest clearing, darkness and light, wardens, monsters, HUD, camp/dawn/fallen screens, zoom camera
js/lantern/sfx.js     synthesized combat, horns, bells and night ambience
js/lantern/bot.js     chat bot replies (!stats !best !top !lantern)
js/lantern/main.js    loop, event wiring, test keys, demo viewers
```

**Test keys** (in a browser, or via OBS right-click → *Interact*): `J` join, `T` tip, `B` bits, `S` sub, `H` hype, `R` raid, `Enter` start, `Esc` reset.

## Roadmap ideas
- Channel Points redemptions (needs Twitch EventSub + an OAuth token)
- Streamlabs / Ko-fi tip sources
- Cosmetic skins unlocked by win count or sub tier
- ~~Team mode (chat splits into two colours)~~ → shipped as VOIDFRONT
- Viewer-picked map hazards via polls
