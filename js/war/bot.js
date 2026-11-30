// VOIDFRONT chat bot: short, well-timed messages in chat (batched, throttled, never repeating itself).
(function () {
  const cfg = BB.cfg, F = BB.wart.F;
  const level = cfg.replies === 'off' ? 0 : cfg.replies === 'min' ? 1 : 2;
  const money = v => cfg.currency + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
  const at = n => '@' + String(n);
  const now = () => performance.now() / 1000;
  const G = () => BB.war;

  // ---------------- outgoing queue ----------------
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

  const names = (list, max = 8) => list.slice(0, max).map(at).join(' ') + (list.length > max ? ` +${list.length - max} more` : '');
  const T = (k, v) => BB.t(k, v), BOTH = BB.lang === 'both';
  const sides = () => G().side.map(s => `${F[s.f].short} ${s.score}`).join(' vs ');

  // ---------------- enlistment (batched per faction) ----------------
  let joins = [], joinTimer = null, lastHelp = -99;
  BB.events.on('w:join', e => {
    if (level < 2) return;
    joins.push(e);
    if (!joinTimer) joinTimer = setTimeout(() => {
      const by = {};
      for (const j of joins) (by[j.f] = by[j.f] || []).push(j.name);
      const parts = Object.keys(by).map(f => `${names(by[f], 6)} → ${F[f].short}`);
      const help = now() - lastHelp > 90;
      if (help) lastHelp = now();
      say(T('b_enlisted', { parts: parts.join(' · ') }) + (help ? T('b_help_tail') : ''), 1);
      if (help && BOTH) say('🇪🇸' + BB.tes('b_help_tail').replace(/^ · /, ' '), 1);
      joins = []; joinTimer = null;
    }, 4000);
  });

  // ---------------- war flow ----------------
  BB.events.on('w:start', e => {
    if (level < 2) return;
    say(T('b_start', { n: e.war, counts: G().side.map(s => T('b_count', { f: F[s.f].short, n: e.counts[s.f] })).join(' · '), join: BB.cmd('join') }), 1);
  });
  let lastCap = -99;
  BB.events.on('w:capture', e => {
    if (level < 2 || now() - lastCap < 25) return;
    lastCap = now();
    say(T('b_secured', { f: F[e.f].short, p: e.name, who: e.names.length ? ` (${names(e.names, 4)})` : '', sides: sides() }), 0);
  });
  let lastHq = {};
  BB.events.on('w:hq', e => {
    if (level < 2 || now() - (lastHq[e.f] || -99) < 60) return;
    lastHq[e.f] = now();
    say(T('b_gate', { f: F[e.f].short, hold: BB.cmd('hold') }), 1);
  });
  BB.events.on('w:end', r => {
    if (level < 1) return;
    const why = r.reason === 'hq' ? T('b_why_hq', { f: F[r.fallen].short }) : r.reason === 'score' ? T('b_why_score') : r.reason === 'territory' ? T('b_why_territory') : r.reason === 'time' ? T('b_why_time') : T('b_why_ceasefire');
    let msg = T('b_wins', { f: F[r.winner].name, n: r.war, why, scores: r.scores.map((s, i) => `${F[i].short} ${s}`).join(' vs ') });
    if (r.mvp) msg += T('b_topgun', { n: at(r.mvp.name), k: r.mvp.war.kills });
    if (r.capper) msg += T('b_obj', { n: at(r.capper.name), c: r.capper.war.caps });
    msg += T('b_next', { join: BB.cmd('join') });
    say(msg, 3);
  });

  // ---------------- support thanks (one message per burst) ----------------
  let thanks = [], thanksTimer = null;
  BB.events.on('w:support', e => {
    if (level < 1) return;
    thanks.push(e);
    if (!thanksTimer) thanksTimer = setTimeout(() => {
      if (thanks.length === 1) {
        const t = thanks[0];
        say(T('b_thanks', { n: at(t.name), src: t.src, fx: t.effects.join(' + '), f: F[t.f].short, later: t.queued ? ' ' + T('deploys_later') : '' }), 2);
      } else {
        const uniq = [...new Set(thanks.map(t => t.name))], total = thanks.reduce((a, t) => a + (t.dollars || 0), 0);
        say(T('b_thanks_many', { n: names(uniq, 15), k: thanks.length, m: money(total) }), 2);
      }
      thanks = []; thanksTimer = null;
    }, 2500);
  });
  BB.events.on('raid', e => {
    if (level < 1) return;
    say(T('b_raid', { n: at(e.display), join: BB.cmd('join') }), 3);
  });

  // ---------------- commands ----------------
  const userCd = new Map(), globalCd = {};
  function cool(key, user, sec, perUser = 20) {
    const t = now();
    if (globalCd[key] && t - globalCd[key] < sec) return false;
    if (user && userCd.get(key + user) && t - userCd.get(key + user) < perUser) return false;
    globalCd[key] = t; if (user) userCd.set(key + user, t);
    return true;
  }
  BB.events.on('message', m => {
    if (level < 1) return;
    const words = (m.text || '').trim().split(/\s+/), cmd = (words[0] || '').toLowerCase();
    const esAsk = BB.lang === 'es' || ['!estadisticas', '!rango', '!ranking', '!marcador', '!ayuda', '!guerra', '!comojugar'].includes(cmd);
    const R = (k, v) => esAsk ? BB.tes(k, v) : BB.ten(k, v);   // reply in the language the viewer asked in
    if (cmd === '!stats' || cmd === '!rank' || cmd === '!estadisticas' || cmd === '!rango') {
      if (!cool('stats', m.user, 3)) return;
      const who = (words[1] || m.user).replace(/^@/, '').toLowerCase(), s = G().stats[who];
      if (!s) { say(who === m.user ? R('b_norecord_you') : R('b_norecord', { n: at(who) }), 1, m.id); return; }
      const kd = (s.kills / Math.max(1, s.deaths)).toFixed(2);
      say(R('b_stats', { n: at(s.name), w: s.wins, wars: s.wars, k: s.kills, kd, c: s.caps }), 1, m.id);
    } else if (cmd === '!top' || cmd === '!leaderboard' || cmd === '!ranking') {
      if (!cool('top', null, 30)) return;
      const top = G().topStats('kills', 5);
      say(top.length ? R('b_top', { list: top.map((s, i) => R('b_top_row', { i: i + 1, n: s.name, k: s.kills, w: s.wins })).join(' · ') }) : R('b_top_none'), 1, m.id);
    } else if (cmd === '!score' || cmd === '!sides' || cmd === '!marcador') {
      if (!cool('score', null, 15)) return;
      say(R('b_score', { when: G().state === 'war' ? R('b_live') : R('b_last'), sides: sides(), counts: G().side.map(s => R('b_enl', { f: F[s.f].short, n: G().units.filter(u => u.f === s.f && u.owner && u.kind === 'inf').length })).join(' · ') }), 1, m.id);
    } else if (cmd === '!war' || cmd === '!howto' || cmd === '!voidfront' || cmd === '!guerra' || cmd === '!ayuda' || cmd === '!comojugar') {
      if (!cool('howto', null, 30)) return;
      const hv = { keys: F.slice(0, BB.cfg.factions).map(f => f.key).join(' / '), p: money(cfg.tierPod), o: money(cfg.tierOrbital), w: money(cfg.tierWalker), c: money(cfg.tierCapital) };
      // Spanish askers (!ayuda, !guerra, !comojugar) get the Spanish help; bilingual mode sends both
      const es = BB.lang === 'es' || ['!ayuda', '!guerra', '!comojugar'].includes(cmd);
      say(es ? BB.tes('b_howto', hv) : BB.ten('b_howto', hv), 1, m.id);
      if (BOTH && !es) say(BB.tes('b_howto', hv), 1);
    }
  });
})();
