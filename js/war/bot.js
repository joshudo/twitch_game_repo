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
      say(`🎖️ Enlisted: ${parts.join(' · ')}` + (help ? ' · Vote orders with !push !hold, focus a base with its letter (!a !b …) · load abilities with !grenade !stim !shield · pick a class with !heavy !medic !sniper' : ''), 1);
      joins = []; joinTimer = null;
    }, 4000);
  });

  // ---------------- war flow ----------------
  BB.events.on('w:start', e => {
    if (level < 2) return;
    say(`⚔️ WAR #${e.war} HAS BEGUN — ${G().side.map(s => `${F[s.f].short}: ${e.counts[s.f]} enlisted`).join(' · ')}. Late? !join now and you warp in at your HQ`, 1);
  });
  let lastCap = -99;
  BB.events.on('w:capture', e => {
    if (level < 2 || now() - lastCap < 25) return;
    lastCap = now();
    say(`🚩 ${F[e.f].short} secured ${e.name}${e.names.length ? ` (${names(e.names, 4)})` : ''} · ${sides()}`, 0);
  });
  let lastHq = {};
  BB.events.on('w:hq', e => {
    if (level < 2 || now() - (lastHq[e.f] || -99) < 60) return;
    lastHq[e.f] = now();
    say(`🚨 ${F[e.f].short} WARPGATE is under attack! ${F[e.f].short} troopers: !hold to pull back and defend`, 1);
  });
  BB.events.on('w:end', r => {
    if (level < 1) return;
    const why = r.reason === 'hq' ? `${F[r.fallen].short} warpgate destroyed` : r.reason === 'score' ? 'score limit reached' : r.reason === 'territory' ? 'continent locked' : r.reason === 'time' ? 'time expired' : 'ceasefire';
    let msg = `🏆 ${F[r.winner].name} wins War #${r.war} (${why}) · ${r.scores.map((s, i) => `${F[i].short} ${s}`).join(' vs ')}`;
    if (r.mvp) msg += ` · Top gun: ${at(r.mvp.name)} (${r.mvp.war.kills} kills)`;
    if (r.capper) msg += ` · Objectives: ${at(r.capper.name)} (${r.capper.war.caps})`;
    msg += ' · Next briefing soon — !join';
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
        say(`💥 ${at(t.name)} — thank you for the ${t.src}! ${t.effects.join(' + ')} for ${F[t.f].short}${t.queued ? ' (deploys when the war starts)' : ''}`, 2);
      } else {
        const uniq = [...new Set(thanks.map(t => t.name))], total = thanks.reduce((a, t) => a + (t.dollars || 0), 0);
        say(`💥 HUGE thanks ${names(uniq, 15)} — ${thanks.length} support drops worth ${money(total)} just hit the battlefield!`, 2);
      }
      thanks = []; thanksTimer = null;
    }, 2500);
  });
  BB.events.on('raid', e => {
    if (level < 1) return;
    say(`📡 Incoming raid from ${at(e.display)}! Type !join to enlist — your trooper warps onto the battlefield with your name on it`, 3);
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
    if (cmd === '!stats' || cmd === '!rank') {
      if (!cool('stats', m.user, 3)) return;
      const who = (words[1] || m.user).replace(/^@/, '').toLowerCase(), s = G().stats[who];
      if (!s) { say(`📊 ${who === m.user ? 'You have' : at(who) + ' has'} no service record yet — type !join to enlist`, 1, m.id); return; }
      const kd = (s.kills / Math.max(1, s.deaths)).toFixed(2);
      say(`📊 ${at(s.name)}: ${s.wins}/${s.wars} wars won · ${s.kills} kills · K/D ${kd} · ${s.caps} captures`, 1, m.id);
    } else if (cmd === '!top' || cmd === '!leaderboard') {
      if (!cool('top', null, 30)) return;
      const top = G().topStats('kills', 5);
      say(top.length ? '🎖️ Top soldiers: ' + top.map((s, i) => `${i + 1}. ${s.name} (${s.kills} kills, ${s.wins}W)`).join(' · ') : '🎖️ No service records yet — !join', 1, m.id);
    } else if (cmd === '!score' || cmd === '!sides') {
      if (!cool('score', null, 15)) return;
      say(`📡 ${G().state === 'war' ? 'Live' : 'Last war'}: ${sides()} · ${G().side.map(s => `${F[s.f].short} ${G().units.filter(u => u.f === s.f && u.owner && u.kind === 'inf').length} enlisted`).join(' · ')}`, 1, m.id);
    } else if (cmd === '!war' || cmd === '!howto' || cmd === '!voidfront') {
      if (!cool('howto', null, 30)) return;
      say(`⚔️ VOIDFRONT: !join (or !join ${F.slice(0, BB.cfg.factions).map(f => f.key).join(' / ')}) and your trooper fights for that side. Capture bases linked to your territory. Vote orders: !push !hold, focus a base by its letter (!a, !b, …). Load abilities: !grenade !stim !shield. Class: !heavy !medic !sniper. Support: ${money(cfg.tierPod)} drop pod · ${money(cfg.tierOrbital)} orbital strike · ${money(cfg.tierWalker)} walker · ${money(cfg.tierCapital)} capital barrage`, 1, m.id);
    }
  });
})();
