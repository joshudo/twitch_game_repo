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
```

**Test keys** (in a browser, or via OBS right-click → *Interact*): `J` join, `T` tip, `B` bits, `S` sub, `H` hype, `R` raid, `Enter` start, `Esc` reset.

## Roadmap ideas
- Channel Points redemptions (needs Twitch EventSub + an OAuth token)
- Streamlabs / Ko-fi tip sources
- Cosmetic skins unlocked by win count or sub tier
- Team mode (chat splits into two colours)
- Viewer-picked map hazards via polls
