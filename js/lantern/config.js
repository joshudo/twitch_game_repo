// LAST LANTERN — configuration. Every value can be overridden with a URL parameter, e.g. lantern.html?channel=foo&lang=es
// A co-op night-defence game built for small audiences: one viewer is a full game, and every extra viewer scales the night up.
window.BB = window.BB || {};

(function () {
  const DEFAULTS = {
    channel: '',          // twitch channel to read chat from (no #)
    se_token: '',         // StreamElements JWT, for tips
    nightTime: 70,        // seconds the dark keeps sending monsters each night (the night ends once the last one is gone)
    dawnTime: 25,         // seconds of dawn between nights (upgrade vote); ends early once every active warden has voted
    countdown: 12,        // seconds between the first !join and night 1
    maxHeroes: 60,
    afk: 30,              // minutes without chatting before a warden goes home (they still fight while lurking)
    keeper: 1,            // 1 = the old Lantern Keeper fights alongside (and holds the camp when nobody has joined)
    volume: 0.5,
    lang: 'en',           // en · es · both. Chat commands work in both languages either way
    comms: 1,             // 1 = viewers' chat shows up as speech bubbles over their warden
    demo: 0,              // N = N fake viewers (demo=1 plays a one-viewer stream, demo=20 a busy one)
    currency: '$',
    bitsPerDollar: 100,
    subValue: 5,
    // support tiers in dollars; each includes the ones below it
    tierOil: 1,           // lamp oil: heals the lantern and flares its light
    tierFlare: 3,         // sunflare: scorches every monster on screen
    tierGolem: 5,         // stone guardian carrying the supporter's name, for the rest of the run
    tierDawn: 10,         // early dawn: the night ends now, and the team gets a bonus upgrade
    // chat bot (shared with Blob Brawl and VOIDFRONT)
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
  BB.cfg = cfg;
})();
