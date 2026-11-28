// BLOB BRAWL — configuration.
// Every value can be overridden with a URL parameter, e.g. index.html?channel=foo&lobby=30
window.BB = window.BB || {};

(function () {
  const DEFAULTS = {
    channel: '',          // twitch channel to read chat from (no #)
    se_token: '',         // StreamElements JWT (Dashboard > avatar > Channel settings > Show secrets)
    lobby: 45,            // seconds the join window stays open
    minPlayers: 1,        // humans needed before the lobby countdown runs (bots fill the rest)
    fillBots: 6,          // fill the arena with CPU blobs up to this many total (0 = off)
    maxPlayers: 120,
    roundTime: 100,       // seconds before sudden death
    victoryTime: 9,
    cmdCooldown: 0.45,    // seconds between action commands per viewer
    volume: 0.5,
    transparent: 0,       // 1 = transparent background (lay over gameplay)
    demo: 0,              // 1 = fake chatters for testing
    currency: '$',
    bitsPerDollar: 100,   // how many bits count as $1 for tier effects
    subValue: 5,          // a sub / gifted sub counts as this many dollars
    // support tiers (in dollars). Each tier includes the ones below it.
    tierRevive: 1,        // revive if dead / join mid-round / shield if alive
    tierMeteor: 3,        // meteor strike on rivals
    tierGiant: 5,         // giant mode
    tierChaos: 10,        // armageddon: meteor storm + quake
    hypeGoal: 60,         // chat messages needed to fill the hype meter
    bubbles: 1,           // 1 = blobs talk: speech bubbles + players' chat shown above their blob
    // chat bot (optional): an account that posts replies in chat
    bot_name: '',         // login of the bot account (can be your own channel account)
    bot_token: '',        // OAuth token for that account with chat:read + chat:edit (setup.html can fetch it)
    replies: 'all',       // all = joins, round results, thanks, nudges, commands · min = results, thanks, commands · off
    botInterval: 2,       // seconds between bot messages (Twitch allows 20 / 30 s for normal accounts)
  };

  const params = new URLSearchParams(location.search);
  const cfg = {};
  for (const k of Object.keys(DEFAULTS)) {
    const raw = params.get(k);
    if (raw === null || raw === '') { cfg[k] = DEFAULTS[k]; continue; }
    cfg[k] = typeof DEFAULTS[k] === 'number' ? Number(raw) : raw;
  }
  cfg.channel = cfg.channel.replace(/^#/, '').toLowerCase().trim();
  BB.cfg = cfg;
})();
