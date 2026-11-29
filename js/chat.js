// Twitch chat (anonymous IRC over WebSocket) + StreamElements tips (Astro WebSocket).
// Emits normalized events to BB.events handlers:
//   message {user, display, color, text, sub, mod}
//   bits    {user, display, color, amount, text}
//   sub     {user, display, months, gifted, count}
//   raid    {user, display, viewers}
//   tip     {user, display, amount, currency, text}
(function () {
  const handlers = {};
  BB.events = {
    on(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
    emit(type, data) { (handlers[type] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); },
  };
  BB.status = { twitch: 'off', se: 'off', bot: 'off' };

  // ---------------- Twitch IRC ----------------
  function parseTags(raw) {
    const tags = {};
    raw.split(';').forEach(kv => {
      const i = kv.indexOf('=');
      tags[kv.slice(0, i)] = kv.slice(i + 1).replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\');
    });
    return tags;
  }
  function parseLine(line) {
    let tags = {}, rest = line;
    if (rest[0] === '@') { const i = rest.indexOf(' '); tags = parseTags(rest.slice(1, i)); rest = rest.slice(i + 1); }
    let prefix = '';
    if (rest[0] === ':') { const i = rest.indexOf(' '); prefix = rest.slice(1, i); rest = rest.slice(i + 1); }
    const ti = rest.indexOf(' :');
    const trailing = ti >= 0 ? rest.slice(ti + 2) : '';
    const parts = (ti >= 0 ? rest.slice(0, ti) : rest).split(' ');
    return { tags, prefix, command: parts[0], params: parts.slice(1), trailing };
  }

  function connectTwitch(channel) {
    if (!channel) {
      // the bot can't do anything without knowing whose chat to join
      if (BB.cfg.bot_token) BB.status.bot = 'off — add &channel=YOURCHANNEL to the URL';
      return;
    }
    let retry = 1000;
    // With a bot token the same socket both reads chat and posts replies.
    // Without one (or if Twitch rejects it) we read anonymously and stay silent.
    let token = (BB.cfg.bot_token || '').replace(/^oauth:/, '').trim();
    const botName = (BB.cfg.bot_name || '').toLowerCase().trim();
    let authed = false;
    const open = () => {
      BB.status.twitch = 'connecting';
      const ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
      const useAuth = !!(token && botName);
      ws.onopen = () => {
        ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
        if (useAuth) { ws.send('PASS oauth:' + token); ws.send('NICK ' + botName); }
        else { ws.send('PASS SCHMOOPIIE'); ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000)); }
        ws.send('JOIN #' + channel);
      };
      ws.onmessage = ev => {
        for (const line of ev.data.split('\r\n')) {
          if (!line) continue;
          if (line.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue; }
          const m = parseLine(line);
          if (m.command === '366' || m.command === 'ROOMSTATE') {
            BB.status.twitch = 'live'; retry = 1000;
            if (useAuth && !authed) {
              authed = true; BB.status.bot = 'live';
              BB.chatSend = (text, replyTo) => {
                if (ws.readyState !== 1) return false;
                ws.send((replyTo ? `@reply-parent-msg-id=${replyTo} ` : '') + `PRIVMSG #${channel} :${text}`);
                return true;
              };
            }
          }
          if (m.command === 'NOTICE') {
            const msg = m.trailing || '';
            if (/authentication failed|improperly formatted auth|invalid nick/i.test(msg)) {
              // bad/expired token: fall back to anonymous read-only so the game keeps working
              console.warn('Twitch bot login failed:', msg);
              BB.status.bot = 'login failed — check bot token'; token = '';
            } else if (m.tags['msg-id']) {
              // Twitch refused something (e.g. bot message blocked by chat settings): surface it on screen,
              // because OBS hides the browser console
              console.warn('Twitch NOTICE', m.tags['msg-id'], msg);
              BB.status.note = { text: msg || m.tags['msg-id'], id: m.tags['msg-id'], t: performance.now() };
            }
            continue;
          }
          if (m.command === 'PRIVMSG' && botName && who(m).user === botName) continue; // never react to our own replies
          handleIrc(m);
        }
      };
      ws.onclose = () => {
        BB.status.twitch = 'reconnecting'; authed = false; BB.chatSend = null;
        setTimeout(open, retry); retry = Math.min(retry * 2, 30000);
      };
    };
    open();
  }

  function who(m) {
    const login = (m.tags.login || m.prefix.split('!')[0] || '').toLowerCase();
    return { user: login, display: m.tags['display-name'] || login, color: m.tags.color || '' };
  }

  function handleIrc(m) {
    if (m.command === 'PRIVMSG') {
      const w = who(m);
      const badges = m.tags.badges || '';
      const data = Object.assign(w, {
        id: m.tags.id || '',
        text: m.trailing,
        sub: m.tags.subscriber === '1' || /(^|,)(subscriber|founder)\//.test(badges),
        mod: m.tags.mod === '1' || /(^|,)broadcaster\//.test(badges),
      });
      const bits = parseInt(m.tags.bits || '0', 10);
      if (bits > 0) BB.events.emit('bits', Object.assign({}, data, { amount: bits }));
      BB.events.emit('message', data);
    } else if (m.command === 'CLEARMSG') {
      // a mod deleted one message: pull its speech bubble off the screen too
      BB.events.emit('clearmsg', { id: m.tags['target-msg-id'] || '' });
    } else if (m.command === 'CLEARCHAT') {
      // timeout / ban (trailing = user) or full chat clear (no trailing)
      BB.events.emit('clearchat', { user: (m.trailing || '').toLowerCase() });
    } else if (m.command === 'USERNOTICE') {
      const w = who(m), id = m.tags['msg-id'];
      if (id === 'sub' || id === 'resub') {
        BB.events.emit('sub', Object.assign(w, { months: +(m.tags['msg-param-cumulative-months'] || 1), gifted: false, count: 1 }));
      } else if (id === 'subgift') {
        // individual gifts inside a mystery gift arrive too; only count lone gifts here
        if (!m.tags['msg-param-community-gift-id'])
          BB.events.emit('sub', Object.assign(w, { gifted: true, count: 1 }));
      } else if (id === 'submysterygift') {
        BB.events.emit('sub', Object.assign(w, { gifted: true, count: +(m.tags['msg-param-mass-gift-count'] || 1) }));
      } else if (id === 'raid') {
        BB.events.emit('raid', Object.assign(w, { viewers: +(m.tags['msg-param-viewerCount'] || 0) }));
      }
    }
  }

  // ---------------- StreamElements Astro ----------------
  function connectSE(token) {
    if (!token) return;
    let retry = 1000, reconnectToken = '';
    const open = () => {
      BB.status.se = 'connecting';
      const url = 'wss://astro.streamelements.com' + (reconnectToken ? '/?reconnect_token=' + encodeURIComponent(reconnectToken) : '');
      const ws = new WebSocket(url);
      ws.onopen = () => {
        if (reconnectToken) return; // subscriptions are restored server-side
        ws.send(JSON.stringify({ type: 'subscribe', nonce: 'bb-' + Date.now(), data: { topic: 'channel.tips', token, token_type: 'jwt' } }));
      };
      ws.onmessage = ev => {
        let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg.type === 'response') {
          if (msg.error) { BB.status.se = 'error: ' + msg.error; console.warn('StreamElements:', msg); }
          else { BB.status.se = 'live'; retry = 1000; }
        } else if (msg.type === 'reconnect') {
          reconnectToken = (msg.data && msg.data.reconnect_token) || '';
        } else if (msg.type === 'message' && msg.topic === 'channel.tips') {
          const d = (msg.data && msg.data.donation) || {};
          const name = (d.user && d.user.username) || 'Anonymous';
          BB.events.emit('tip', { user: name.toLowerCase(), display: name, amount: +d.amount || 0, currency: d.currency || 'USD', text: d.message || '' });
        }
      };
      ws.onclose = () => {
        if (String(BB.status.se).startsWith('error')) return; // bad token: don't hammer
        BB.status.se = 'reconnecting'; setTimeout(open, retry); retry = Math.min(retry * 2, 30000);
      };
    };
    open();
  }

  BB._irc = { parseLine, handleIrc }; // exposed for tests

  BB.connect = function () {
    connectTwitch(BB.cfg.channel);
    connectSE(BB.cfg.se_token);
  };
})();
