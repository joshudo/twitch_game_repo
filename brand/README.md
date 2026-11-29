# Blob Brawl brand kit — where everything goes

Every image here was exported from `brand.html`. To change any text (channel name, bot name, schedule, panel titles), run `node serve.js`, open http://localhost:8080/brand.html, edit the fields, then click **Save all to brand/ folder**, or download single images.

## 1. Your channel

**Creator Dashboard → Settings → Channel → Brand**

| Setting | File | Notes |
|---|---|---|
| Profile Picture | `profile-main-800.png` | Twitch crops it to a circle. The crowned blob is centered for that. |
| Profile Banner | `banner-main-1200x480.png` | Type your channel name in brand.html to add `twitch.tv/yourname` |
| Video Player Banner | `offline-1920x1080.png` | Shown in the player while you're offline. Edit the schedule line first |
| Profile Accent Color | `#FF6B9A` (blob pink) | Or `#B46BFF` (purple) |

**Bio** (300 characters max, paste into Settings → Channel → Bio):
> Chat battle royale every stream 🫧 Type !join and YOUR name drops into the arena as a squishy blob. Steer it with !attack !defend !target, load power moves with !dash !jump !slam, and bonk your friends off the edge. Last blob standing wins.

## 2. About panels

**Your channel → About → Edit Panels → +** (Image panel, 320 px wide). Paste the matching text under each image:

| Image | Description to paste |
|---|---|
| `panel-about-me.png` | Hi! I stream games with my chat *inside* them. Every viewer can be a blob in the arena. |
| `panel-how-to-play.png` | Type **!join** in chat, and your blob drops into the next brawl with your name on it. Knock everyone else off the crumbling arena. Last blob standing wins! |
| `panel-commands.png` | **!attack** hunt rivals · **!defend** hold the middle · **!target name** grudge match · **!dash !jump !slam** load power moves your blob fires at the perfect moment · **!boo** haunt when you're out · **!stats !top !brawl** |
| `panel-power-ups.png` | $1 / 100 bits = revive, drop in or shield · $3 / 300 bits = meteor strike · $5 / 500 bits = GIANT MODE · $10 / 1000 bits = ARMAGEDDON · Subs = power + a crown |
| `panel-support.png` | Every bit, tip and sub powers up your blob on stream, and keeps the arena running. Thank you! 💖 |
| `panel-schedule.png` | (your days and times) |
| `panel-rules.png` | Be kind, bonk hard. No hate, no spam, no spoilers. Mods' word is final. |
| `panel-socials.png` | (your links) |

## 3. Emotes (Affiliate: Viewer Rewards → Emotes)

Upload all three sizes for each (or just the 112 with "simple upload"). Codes are your emote prefix plus the name:

| Name | Files | When chat will use it |
|---|---|---|
| Bonk | `emote-bonk-112/56/28.png` | Someone gets knocked out |
| Smug | `emote-smug-…` | After a KO, or a big win |
| LUL | `emote-lul-…` | Something funny |
| Cry | `emote-cry-…` | Got knocked out, lost |
| Love | `emote-love-…` | Thanks / hype |
| Rage | `emote-rage-…` | Grudges, last-second losses |
| Panic | `emote-panic-…` | Falling off, meteors |
| GG | `emote-gg-…` | End of a round |

## 4. Subscriber badges (Viewer Rewards → Badges)

| Tier | Files |
|---|---|
| 1 month | `badge-1month-72/36/18.png` (green blob, bronze crown) |
| 3 months | `badge-3months-…` (blue, silver) |
| 6 months | `badge-6months-…` (purple, gold) |
| 1 year | `badge-12months-…` (pink, rainbow crown) |
| 2 years | `badge-24months-…` (gold, rainbow + sparkles) |

## 5. Channel points (Viewer Rewards → Channel Points → Customize)

- **Name:** Bonk Bucks
- **Icon:** `points-112/56/28.png`
- **Reward ideas you can fulfil by hand now:** "Choose the next game" · "Pick my stream snack" · "Name a CPU blob" · "VIP for a day". Channel-point rewards that trigger in-game effects aren't connected yet.

## 6. Bot account (e.g. BonkReferee)

Log in as the bot → Settings → Profile / Channel:

| Setting | File / text |
|---|---|
| Profile Picture | `profile-bot-800.png` (the referee blob) |
| Profile Banner | `banner-bot-1200x480.png` (type the bot's name in brand.html first) |
| Bio | `Official referee of Blob Brawl. I keep score, announce winners and thank supporters. Try !brawl, !stats or !top in chat.` |

## 7. OBS scenes (animated, 1920×1080 Browser Sources)

| Scene | URL (after `node serve.js`, or with the `file:///…/twitch/` prefix) |
|---|---|
| Starting Soon (with a 5-min countdown) | `scenes.html?scene=starting&minutes=5` |
| Be Right Back | `scenes.html?scene=brb` |
| Ending | `scenes.html?scene=ending` |

Add `&line=Your own text` to change the bottom line. Tick **Refresh browser when scene becomes active** on the Starting Soon source so the countdown restarts each time.
