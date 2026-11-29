# VOIDFRONT brand kit: where everything goes

Every image here was exported from `war-brand.html`. To change the text (channel name, bot name, schedule, panel titles), run `node serve.js`, open http://localhost:8080/war-brand.html, edit the fields, then click **Save all to brand/voidfront/**. You can also download single images.

## 1. Your channel

**Creator Dashboard → Settings → Channel → Brand**

| Setting | File | Notes |
|---|---|---|
| Profile Picture | `profile-main-800.png` | The V mark with a void crystal. Twitch crops it to a circle. |
| Profile Banner | `banner-main-1200x480.png` | Type your channel name in war-brand.html to add `twitch.tv/yourname` |
| Video Player Banner | `offline-1920x1080.png` | "SIGNAL LOST" with your schedule. Edit the schedule line first |
| Profile Accent Color | `#B46BFF` (void purple) | Or `#2FD4FF` (cobalt) / `#FFA630` (helios) |

**Bio** (300 characters max):
> Twitch chat goes to war 🛰️ Type !join and your trooper deploys onto the battlefield with your name on it. Pick a faction, vote orders with !push !hold, load !grenade !stim !shield, and call in orbital strikes. Capture the points. Burn their HQ.

## 2. About panels

**Your channel → About → Edit Panels → +** (Image panel). Paste this text under each image:

| Image | Description to paste |
|---|---|
| `panel-about-me.png` | I stream games where chat fights *inside* them. Every viewer can enlist. |
| `panel-how-to-play.png` | Type **!join** (or **!join helios** / **!join cobalt**) to enlist. Your trooper fights on its own. Your faction's votes and support decide the war. You can only capture bases linked to territory your side holds, so the war has real front lines. Destroying an enemy warpgate wins instantly. |
| `panel-commands.png` | **!push / !hold** vote orders · **!a !b !c** focus a point · **!grenade !stim !shield** load abilities · **!heavy !medic !sniper** change class · **!stats !top !score !war** |
| `panel-factions.png` | **Helios Directorate**: order through fire. **Cobalt Synod**: we are the signal. **Ashen Reavers**: burn the old worlds. Pick a side and stay loyal. |
| `panel-support.png` | $1 / 100 bits drop pod · $3 orbital strike · $5 assault walker you pilot · $10 capital ship barrage · Subs earn veteran rank. Every bit of support hits the battlefield live. Thank you! |
| `panel-schedule.png` | (your days and times) |
| `panel-rules.png` | Respect your fellow soldiers. No hate, no spam, no spoilers. Mods' orders are final. |
| `panel-socials.png` | (your links) |

## 3. Emotes (Affiliate: Viewer Rewards → Emotes)

Upload all three sizes (112, 56, 28) for each:

| Name | Files | When chat will use it |
|---|---|---|
| Helios / Cobalt / Ashen | `emote-helios-…`, `emote-cobalt-…`, `emote-ashen-…` | Team pride: chat spams their side |
| Trooper | `emote-trooper-…` | o7, salutes, "reporting for duty" |
| Synth | `emote-synth-…` | Robots, cold logic, "beep boop" |
| Reaver | `emote-reaver-…` | Chaos, menace, "burn it" |
| Orbital | `emote-orbital-…` | Someone calls in a strike, or a big play lands |
| GG | `emote-gg-…` | End of a war |

## 4. Subscriber badges: rank insignia (Viewer Rewards → Badges)

| Tier | Files |
|---|---|
| 1 month | `badge-1month-72/36/18.png` (bronze chevron) |
| 3 months | `badge-3months-…` (two silver chevrons) |
| 6 months | `badge-6months-…` (three gold chevrons) |
| 1 year | `badge-12months-…` (three gold chevrons + star) |
| 2 years | `badge-24months-…` (void hexagon, chevrons + star) |

Subscribers also get gold chevrons over their trooper in game.

## 5. Channel points (Viewer Rewards → Channel Points → Customize)

- **Name:** Void Shards
- **Icon:** `points-112/56/28.png`
- **Reward ideas you can fulfil by hand now:** "Pick the next map side", "Name the next AI squad", "Choose my loadout", "VIP for a day". Rewards that trigger in-game effects aren't connected yet.

## 6. Bot account (e.g. VoidCommand)

| Setting | File / text |
|---|---|
| Profile Picture | `profile-bot-800.png` (the command AI) |
| Profile Banner | `banner-bot-1200x480.png` (type the bot's name in war-brand.html first) |
| Bio | `Command AI of VOIDFRONT. I report enlistments, captures and victories. Try !war, !score, !stats or !top.` |

## 7. OBS scenes (animated, 1920×1080 Browser Sources)

| Scene | URL (after `node serve.js`, or with the `file:///…/twitch/` prefix) |
|---|---|
| Starting Soon (5-min countdown) | `war-scenes.html?scene=starting&minutes=5` |
| Be Right Back | `war-scenes.html?scene=brb` |
| Ending | `war-scenes.html?scene=ending` (add `&winner=helios` to crown the last war's winner) |

Add `&line=Your own text` to change the bottom line. Tick **Refresh browser when scene becomes active** on the Starting Soon source so the countdown restarts.
