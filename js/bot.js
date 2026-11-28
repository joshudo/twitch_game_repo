// Chat bot replies: turns game events into a few well-timed chat messages.
// Rules: batch anything that can happen to many people at once (joins, eliminations),
// throttle to stay far under Twitch limits, never repeat ourselves, and keep it short.
(function () {
  const cfg = BB.cfg;
  const level = cfg.replies === 'off' ? 0 : cfg.replies === 'min' ? 1 : 2;
  const money = v => cfg.currency + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
  const at = name => '@' + String(name).replace(/\s*\[CPU\]$/, '');
  const now = () => performance.now() / 1000;

  // ---------------- outgoing queue ----------------
  const out = BB.chatOut = { queue: [], log: [], lastText: '', lastT: -99 };
  function say(text, prio = 1, replyTo) {
    if (!level) return;
    if (text.length > 480) text = text.slice(0, 477) + '…';
    out.queue.push({ text, prio, replyTo });
    // never build a backlog: if chat is flooding, drop the least important, oldest message
    while (out.queue.length > 8) {
      let lo = 0;
      for (let i = 1; i < out.queue.length; i++) if (out.queue[i].prio < out.queue[lo].prio) lo = i;
      out.queue.splice(lo, 1);
    }
  }
  BB.botSay = say;
  setInterval(() => {
    if (!out.queue.length) return;
    const q = out.queue.shift(); // first in, first out: chat reads in order
    let t = q.text;
    // Twitch drops identical messages sent within 30 s: add an invisible character
    if (t === out.lastText && now() - out.lastT < 30) t += ' ͏';
    out.lastText = q.text; out.lastT = now();
    out.log.push(t); if (out.log.length > 60) out.log.shift();
    if (!(BB.chatSend && BB.chatSend(t, q.replyTo))) console.log('[bot]', t);
  }, Math.max(1.6, cfg.botInterval) * 1000);

  function names(list, max = 8) {
    const shown = list.slice(0, max).map(at).join(' ');
    return list.length > max ? `${shown} +${list.length - max} more` : shown;
  }

  // ---------------- batched joins ----------------
  let joins = [], joinTimer = null, lastHelp = -99;
  BB.events.on('g:join', e => {
    if (level < 2 || e.bot) return;
    joins.push(e.name);
    if (!joinTimer) joinTimer = setTimeout(() => {
      const G = BB.game, n = G.blobs.filter(b => !b.isBot).length;
      const help = now() - lastHelp > 90;
      if (help) lastHelp = now();
      say(`✅ ${e.late ? 'Late entry' : 'In the brawl'}: ${names(joins)} (${n} player${n === 1 ? '' : 's'})` +
        (help ? ' · Steer with !attack !defend !target name · load power moves with !dash !jump !slam' : ''), 1);
      joins = []; joinTimer = null;
    }, 4000);
  });

  // ---------------- batched eliminations (with the revive nudge) ----------------
  let outs = [], outTimer = null;
  BB.events.on('g:out', e => {
    if (level < 2 || e.bot) return;
    outs.push(e.name);
    if (!outTimer) outTimer = setTimeout(() => {
      const r = cfg.tierRevive;
      say(`💀 Out: ${names(outs, 6)} · ghosts can !boo · comeback for ${money(r)} or ${r * cfg.bitsPerDollar} bits`, 0);
      outs = []; outTimer = null;
    }, 8000);
  });

  // ---------------- round flow ----------------
  BB.events.on('g:fight', e => {
    if (level < 2) return;
    say(`🔔 Brawl #${e.round} is ON with ${e.count} blobs! Just got here? !join in the next few seconds for a late entry`, 1);
  });
  BB.events.on('g:win', e => {
    // the round is over: an unsent elimination list would just be stale now
    if (outTimer) { clearTimeout(outTimer); outTimer = null; outs = []; }
    if (level < 1) return;
    const w = e.winner;
    let msg;
    if (!w) msg = `🏁 Brawl #${e.round} ended in a draw!`;
    else if (w.isBot) msg = `🤖 CPU ${at(w.name)} won Brawl #${e.round}... chat, are you going to let a robot win? !join`;
    else {
      const s = e.stats || {};
      msg = `🏆 ${at(w.name)} wins Brawl #${e.round} with ${w.kos} KO${w.kos === 1 ? '' : 's'}!` +
        (s.wins ? ` (${s.wins} total win${s.wins === 1 ? '' : 's'}${s.streak > 1 ? `, 🔥 ${s.streak} in a row` : ''})` : '');
    }
    if (e.topKo && e.topKo !== w && e.topKo.kos > 0) msg += ` · Most KOs: ${at(e.topKo.name)} (${e.topKo.kos})`;
    msg += ` · Next lobby open — !join`;
    say(msg, 3);
  });

  // ---------------- support thanks ----------------
  // donations arrive in bursts (hype trains, gift bombs): one message per burst so nobody gets dropped
  let thanks = [], thanksTimer = null;
  BB.events.on('g:support', e => {
    if (level < 1) return;
    thanks.push(e);
    if (!thanksTimer) thanksTimer = setTimeout(() => {
      if (thanks.length === 1) {
        const t = thanks[0], fx = t.effects.length ? ` → ${t.effects.join(' + ')}` : '';
        say(`💖 Thank you ${at(t.name)} for the ${t.src}!${fx}`, 2);
      } else {
        const uniq = [...new Set(thanks.map(t => t.name))];
        const total = thanks.reduce((a, t) => a + (t.dollars || 0), 0);
        say(`💖 HUGE thanks ${names(uniq, 15)} — ${thanks.length} power-ups worth ${money(total)} just hit the arena!`, 2);
      }
      thanks = []; thanksTimer = null;
    }, 2500);
  });
  BB.events.on('raid', e => {
    if (level < 1) return;
    say(`🎉 Welcome raiders from ${at(e.display)}! Type !join to drop into Blob Brawl — your blob shows up on stream`, 3);
  });

  // ---------------- grudges (drama drives chat) ----------------
  let lastGrudge = -99;
  BB.events.on('g:grudge', e => {
    if (level < 2 || now() - lastGrudge < 20) return;
    lastGrudge = now();
    say(`🎯 ${at(e.from)} has a GRUDGE against ${at(e.to)}! ${e.toBot ? '' : `${at(e.to)}, better !defend... or !target them back`}`, 0);
  });

  // ---------------- chat commands ----------------
  const userCd = new Map(), globalCd = {};
  function cool(key, user, sec, perUser = 20) {
    const t = now();
    if (globalCd[key] && t - globalCd[key] < sec) return false;
    if (user && userCd.get(key + user) && t - userCd.get(key + user) < perUser) return false;
    globalCd[key] = t; if (user) userCd.set(key + user, t);
    return true;
  }
  function rankOf(user) {
    const list = Object.entries(BB.game.stats).sort((a, b) => b[1].wins - a[1].wins || b[1].kos - a[1].kos);
    return list.findIndex(([u]) => u === user) + 1;
  }
  BB.events.on('message', m => {
    if (level < 1) return;
    const words = (m.text || '').trim().split(/\s+/);
    const cmd = (words[0] || '').toLowerCase();
    if (cmd === '!stats' || cmd === '!rank') {
      if (!cool('stats', m.user, 3)) return;
      const who = (words[1] || m.user).replace(/^@/, '').toLowerCase();
      const s = BB.game.stats[who];
      if (!s) { say(`📊 ${who === m.user ? 'You have' : at(who) + ' has'} no brawls yet — type !join to start!`, 1, m.id); return; }
      say(`📊 ${at(s.name)}: ${s.wins} win${s.wins === 1 ? '' : 's'} · ${s.kos} KO${s.kos === 1 ? '' : 's'} · ${s.games} game${s.games === 1 ? '' : 's'} · rank #${rankOf(who)}`, 1, m.id);
    } else if (cmd === '!top' || cmd === '!leaderboard') {
      if (!cool('top', null, 30)) return;
      const top = BB.game.topStats('wins', 5);
      say(top.length ? '🏆 Top brawlers: ' + top.map((s, i) => `${i + 1}. ${s.name} (${s.wins}W ${s.kos}KO)`).join(' · ') : '🏆 No champions yet — be the first! !join', 1, m.id);
    } else if (cmd === '!brawl' || cmd === '!howto' || cmd === '!blob') {
      if (!cool('howto', null, 30)) return;
      say(`🫧 Blob Brawl: !join to drop in as a blob with your name. Steer it: !attack !defend !target name. Load power moves it fires at the perfect time: !dash !jump !slam. Knocked out? !boo. Support = revives, meteors, giant mode (${money(cfg.tierRevive)}/${cfg.tierRevive * cfg.bitsPerDollar} bits+)`, 1, m.id);
    }
  });
})();
