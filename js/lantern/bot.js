// LAST LANTERN chat bot: short, well-timed messages (batched, throttled, never repeating itself).
(function () {
  const cfg = BB.cfg, G = BB.ll;
  const level = cfg.replies === 'off' ? 0 : cfg.replies === 'min' ? 1 : 2;
  const money = v => cfg.currency + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
  const at = n => '@' + String(n);
  const now = () => performance.now() / 1000;
  const T = (k, v) => BB.t(k, v), BOTH = BB.lang === 'both';

  const out = BB.chatOut = { queue: [], log: [], lastText: '', lastT: -99 };
  function say(text, prio = 1, replyTo) {
    if (!level) return;
    if (text.length > 480) text = text.slice(0, 477) + '…';
    out.queue.push({ text, prio, replyTo });
    while (out.queue.length > 8) {
      let lo = 0;
      for (let i = 1; i < out.queue.length; i++) if (out.queue[i].prio < out.queue[lo].prio) lo = i;
      out.queue.splice(lo, 1);
    }
  }
  BB.botSay = say;
  setInterval(() => {
    if (!out.queue.length) return;
    const q = out.queue.shift();
    let t = q.text;
    if (t === out.lastText && now() - out.lastT < 30) t += ' ͏';
    out.lastText = q.text; out.lastT = now();
    out.log.push(t); if (out.log.length > 60) out.log.shift();
    if (!(BB.chatSend && BB.chatSend(t, q.replyTo))) console.log('[bot]', t);
  }, Math.max(1.6, cfg.botInterval) * 1000);
  const names = (list, max = 8) => list.slice(0, max).map(at).join(' ') + (list.length > max ? ` +${list.length - max}` : '');

  // ---------------- joins (batched) ----------------
  let joins = [], joinTimer = null, lastHelp = -1e9;
  BB.events.on('l:join', e => {
    if (level < 2) return;
    joins.push(e.name);
    if (!joinTimer) joinTimer = setTimeout(() => {
      const help = now() - lastHelp > 120;
      if (help) lastHelp = now();
      say(T('b_joined', { list: names(joins, 8) }) + (help ? T('b_help') : ''), 1);
      if (help && BOTH) say('🇪🇸' + BB.tes('b_help').replace(/^ · /, ' '), 1);
      joins = []; joinTimer = null;
    }, 3500);
  });

  // ---------------- night flow ----------------
  BB.events.on('l:night', e => {
    if (level < 2 || (e.n > 1 && e.n % 3 && !e.boss)) return;   // not every night: night 1, every third, and boss nights
    say(T('b_night', { n: e.n, w: e.wardens }), 1);
  });
  BB.events.on('l:boss', e => { if (level >= 2) say(T('b_boss', { b: e.name }), 2); });
  BB.events.on('l:dawn', e => {
    if (level < 2 || !G.viewers().length || G.viewers().length > 1 && e.n % 2 === 0 && e.n > 2) return;
    say(T('b_dawn', { n: e.n, opts: e.offer.map((u, i) => T('b_opt', { i: i + 1, u: T('u_' + u) })).join(' · ') }), 1);
  });
  BB.events.on('l:pick', e => {
    if (level < 2 || !e.votes) return;
    say(T('b_picked', { u: T('u_' + e.up), who: e.who.length ? ` (${names(e.who, 4)})` : '' }), 0);
  });
  BB.events.on('l:fallen', e => {
    if (level < 1) return;
    const rec = e.record ? (e.old ? T('b_rec_new', { o: e.old }) : T('b_rec_first')) : e.best ? T('b_rec_old', { o: e.best }) : '';
    say(T('b_fallen', { n: e.n, rec, mvp: e.mvp ? `${at(e.mvp.name)} (${e.mvp.kills})` : '—' }), 3);
  });

  // ---------------- support thanks ----------------
  let thanks = [], thanksTimer = null;
  BB.events.on('l:support', e => {
    if (level < 1) return;
    thanks.push(e);
    if (!thanksTimer) thanksTimer = setTimeout(() => {
      if (thanks.length === 1) { const t = thanks[0]; say(T('b_thanks', { n: at(t.name), src: t.src, fx: t.effects.join(' + ') }), 2); }
      else {
        const uniq = [...new Set(thanks.map(t => t.name))], total = thanks.reduce((a, t) => a + (t.dollars || 0), 0);
        say(T('b_thanks_many', { n: names(uniq, 12), k: thanks.length, m: money(total) }), 2);
      }
      thanks = []; thanksTimer = null;
    }, 2500);
  });
  BB.events.on('raid', e => { if (level >= 1) say(T('b_raid', { n: at(e.display), v: e.viewers }), 3); });

  // ---------------- commands ----------------
  const userCd = new Map(), globalCd = {};
  function cool(key, user, sec, perUser = 20) {
    const t = now();
    if (globalCd[key] && t - globalCd[key] < sec) return false;
    if (user && userCd.get(key + user) && t - userCd.get(key + user) < perUser) return false;
    globalCd[key] = t; if (user) userCd.set(key + user, t);
    return true;
  }
  const ES_CMDS = ['!estadisticas', '!rango', '!record', '!ranking', '!farol', '!ayuda', '!comojugar'];
  BB.events.on('message', m => {
    if (level < 1) return;
    const words = (m.text || '').trim().split(/\s+/), cmd = (words[0] || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const R = (k, v) => (BB.lang === 'es' || ES_CMDS.includes(cmd)) ? BB.tes(k, v) : BB.ten(k, v);
    if (cmd === '!stats' || cmd === '!rank' || cmd === '!estadisticas' || cmd === '!rango') {
      if (!cool('stats', m.user, 3)) return;
      const who = (words[1] || m.user).replace(/^@/, '').toLowerCase(), s = G.stats[who];
      if (!s) { say(R('b_norecord', { n: at(words[1] ? who : m.display || who) }), 1, m.id); return; }
      const l = G.lvlOf(s.xp);
      say(R('b_stats', { n: at(s.name), l, title: G.titleOf(l), k: s.kills, nights: s.nights, b: s.best || 0 }), 1, m.id);
    } else if (cmd === '!best' || cmd === '!record') {
      if (!cool('best', null, 15)) return;
      const b = G.best;
      if (!b.night) { say(R('b_best_none'), 1, m.id); return; }
      say(R('b_best', { n: b.night, who: b.names && b.names.length ? ' · ' + b.names.slice(0, 5).join(', ') : '', when: b.date ? ` (${b.date})` : '', c: G.night || 0 }), 1, m.id);
    } else if (cmd === '!top' || cmd === '!leaderboard' || cmd === '!ranking') {
      if (!cool('top', null, 30)) return;
      const top = Object.values(G.stats).sort((a, b) => b.xp - a.xp).slice(0, 5);
      say(top.length ? R('b_top', { list: top.map((s, i) => R('b_top_row', { i: i + 1, n: s.name, l: G.lvlOf(s.xp), k: s.kills })).join(' · ') }) : R('b_top_none'), 1, m.id);
    } else if (cmd === '!lantern' || cmd === '!howto' || cmd === '!farol' || cmd === '!ayuda' || cmd === '!comojugar') {
      if (!cool('howto', null, 30)) return;
      const hv = { o: money(cfg.tierOil), f: money(cfg.tierFlare), g: money(cfg.tierGolem), d: money(cfg.tierDawn) };
      const es = BB.lang === 'es' || ES_CMDS.includes(cmd);
      say(es ? BB.tes('b_howto', hv) : BB.ten('b_howto', hv), 1, m.id);
      if (BOTH && !es) say(BB.tes('b_howto', hv), 1);
    }
  });
})();
