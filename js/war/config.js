// VOIDFRONT — configuration. Every value can be overridden with a URL parameter, e.g. war.html?channel=foo&factions=3
window.BB = window.BB || {};

(function () {
  const DEFAULTS = {
    channel: '',          // twitch channel to read chat from (no #)
    se_token: '',         // StreamElements JWT, for tips
    factions: 2,          // 2 or 3 factions at war
    briefing: 40,         // seconds of briefing (enlistment) before each war
    warTime: 600,         // seconds a war lasts before the higher score wins
    scoreLimit: 1000,     // first faction to this score wins
    territoryWin: 0.85,    // holding this share of all facilities wins outright
    tanks: 2,             // AI tanks each faction keeps in the field
    air: 1,               // AI gunships each faction keeps in the air
    camera: 'auto',       // auto = follow the biggest fight · overview = whole continent
    sprites: 'art',       // art = use real sprite art where it exists · all = also baked placeholders · off = code-drawn only
    seed: 0,              // 0 = a new continent every war; any other number = always that map
    debrief: 14,          // seconds on the results screen
    minPlayers: 1,        // viewers needed before the briefing countdown runs
    fillBots: 20,         // every faction is topped up with AI troopers to at least this many
    maxPlayers: 150,
    keepRoster: 15,       // minutes a viewer stays enlisted for the next war without typing !join again
    cmdCooldown: 0.5,
    volume: 0.5,
    lang: 'en',           // screen and bot language: en · es (Spanish) · both (English screens, bilingual commands). Chat commands work in both languages either way
    voice: 1,             // 1 = spoken announcer (recorded VOIDFRONT Command voice; text-to-speech only for lines without a recording)
    comms: 1,             // 1 = viewers' chat shows up as radio chatter over their trooper
    demo: 0,              // 1 = fake chatters for testing
    currency: '$',
    bitsPerDollar: 100,
    subValue: 5,
    // support tiers in dollars; each includes the ones below it
    tierPod: 1,           // drop pod: instant redeploy at the front + 2 escorts
    tierOrbital: 3,       // orbital strike on the biggest enemy cluster
    tierWalker: 5,        // assault walker piloted by the supporter
    tierCapital: 10,      // capital ship barrage across the enemy side
    // chat bot (shared with Blob Brawl)
    bot_name: '',
    bot_token: '',
    replies: 'all',       // all | min | off
    botInterval: 2,
  };

  const params = new URLSearchParams(location.search);
  const cfg = {};
  for (const k of Object.keys(DEFAULTS)) {
    const raw = params.get(k);
    if (raw === null || raw === '') { cfg[k] = DEFAULTS[k]; continue; }
    cfg[k] = typeof DEFAULTS[k] === 'number' ? Number(raw) : raw;
  }
  cfg.channel = cfg.channel.replace(/^#/, '').toLowerCase().trim();
  cfg.factions = cfg.factions >= 3 ? 3 : 2;
  BB.cfg = cfg;
})();
