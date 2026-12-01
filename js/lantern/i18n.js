// LAST LANTERN languages. cfg.lang: 'en' (default), 'es' (screens and bot in Spanish), 'both' (English screens with
// English + Spanish commands side by side). Chat commands work in both languages whatever the setting.
(function () {
  const raw = String(BB.cfg.lang || 'en').toLowerCase();
  const lang = /^(both|bi|en\+es|es\+en|en-es|es-en|ambos)$/.test(raw) ? 'both' : /^es/.test(raw) ? 'es' : 'en';

  const CMD = {
    en: { join: '!join', knight: '!knight', archer: '!archer', mage: '!mage', cleric: '!cleric', power: '!power', help: '!lantern', stats: '!stats', best: '!best' },
    es: { join: '!unirse', knight: '!caballero', archer: '!arquero', mage: '!mago', cleric: '!clerigo', power: '!poder', help: '!farol', stats: '!estadisticas', best: '!record' },
  };

  const EN = {
    title: 'LAST LANTERN', night: 'NIGHT {n}', dawn: 'DAWN', camp: 'CAMP', fallen: 'THE LANTERN FELL',
    best: 'BEST: NIGHT {n}', best_none: 'NO RECORD YET', wardens: '{n} WARDENS', warden1: '1 WARDEN', keeper: 'Keeper',
    until_dawn: 'DAWN IN {t}', clearing: 'CLEAR THE LAST OF THEM', boss_night: 'A HORROR WALKS TONIGHT',
    // camp
    camp_line1: 'The dark is coming. Keep the lantern burning.', camp_cta: 'TYPE {join} IN CHAT',
    camp_solo: 'One viewer is enough. Every warden who joins makes the night bigger.',
    camp_start: 'NIGHT 1 BEGINS IN {t}', camp_wait: 'THE LANTERN IS WAITING FOR ITS WARDENS',
    // classes
    c_knight: 'KNIGHT', c_archer: 'ARCHER', c_mage: 'MAGE', c_cleric: 'CLERIC',
    d_knight: 'holds the line · taunts', d_archer: 'long range · fast', d_mage: 'fire that splashes', d_cleric: 'heals wardens + lantern',
    p_knight: 'SHIELD WALL', p_archer: 'ARROW STORM', p_mage: 'METEOR', p_cleric: 'SANCTUARY',
    // command strip
    k_join: 'JOIN', k_class: 'CLASS', k_power: 'POWER', k_rally: 'CHAT = RALLY', k_rally_d: 'any message powers up your warden',
    k_vote: 'VOTE', support: 'SUPPORT', s_oil: 'LAMP OIL', s_flare: 'SUNFLARE', s_golem: 'GUARDIAN', s_dawn: 'EARLY DAWN',
    // dawn
    dawn_title: 'NIGHT {n} SURVIVED', dawn_vote: 'TYPE 1, 2 OR 3 IN CHAT TO CHOOSE', dawn_next: 'NIGHT {n} IN {t}', votes: '{n} VOTES', vote1: '1 VOTE', chosen: 'CHOSEN',
    // upgrades
    u_bright: 'BRIGHTER FLAME', ud_bright: 'Bigger light. Monsters in it take +15% damage.',
    u_oil: 'DEEP RESERVOIR', ud_oil: 'Lantern +30% max health, fully refilled.',
    u_steel: 'TEMPERED STEEL', ud_steel: 'Every warden deals +18% damage.',
    u_haste: 'QUICKENING', ud_haste: 'Every warden attacks 14% faster.',
    u_embers: 'EMBER SPIRITS', ud_embers: 'The lantern spits one more ember each volley.',
    u_tower: 'WATCHTOWER', ud_tower: 'A tower that shoots on its own.',
    u_wind: 'SECOND WIND', ud_wind: 'Wardens +25% health and get up twice as fast.',
    u_thorns: 'THORNED IRON', ud_thorns: 'Monsters that strike the lantern get burned.',
    u_bonfire: 'BONFIRE', ud_bonfire: 'A ring of fire that burns anything near it.',
    u_powers: 'OLD MAGIC', ud_powers: 'Powers recharge 30% faster.',
    lvl: 'LV {n}',
    // callouts
    a_night: 'NIGHT {n}', a_night_sub: 'they are coming', a_boss: 'THE {b} RISES', a_dawn: 'DAWN', a_dawn_sub: 'night {n} survived',
    a_join: '{n} JOINS THE WATCH', a_power: '{n}: {p}', a_record: 'NEW RECORD', a_lowhp: 'THE LANTERN IS FADING', a_from: 'FROM THE {d}',
    dir_n: 'NORTH', dir_ne: 'NORTH-EAST', dir_e: 'EAST', dir_se: 'SOUTH-EAST', dir_s: 'SOUTH', dir_sw: 'SOUTH-WEST', dir_w: 'WEST', dir_nw: 'NORTH-WEST',
    a_oil: 'LAMP OIL', a_flare: 'SUNFLARE', a_golem: 'STONE GUARDIAN', a_dawnbuy: 'EARLY DAWN', a_by: 'from {n}', a_raid: 'RAID: {n} + {v}', a_raid_sub: 'the village sends its militia',
    boss_wyrm: 'GLOOMWYRM', boss_king: 'HOLLOW KING', boss_mother: 'BROOD MOTHER',
    // fallen
    f_survived: 'SURVIVED {n} NIGHTS', f_survived1: 'SURVIVED 1 NIGHT', f_survived0: 'DID NOT SEE THE DAWN', f_record: 'NEW RECORD · OLD BEST NIGHT {n}', f_best: 'BEST: NIGHT {n}',
    f_mvp: 'BRIGHTEST WARDEN', f_kills: '{n} KILLS', f_next: 'THE LANTERN RELIGHTS IN {t}', f_xp: '+{n} XP',
    // chat bot
    b_joined: '🕯️ Joined the watch: {list}', b_help: ' · Your warden fights on their own. Chat to rally them, {power} for their special power, and pick a class with {knight} {archer} {mage} {cleric}',
    b_night: '🌙 Night {n} falls · {w} on watch. Late? {join} and you appear at the lantern',
    b_boss: '💀 The {b} is coming for the lantern! Everybody {power}!',
    b_dawn: '☀️ Night {n} survived! Vote with 1, 2 or 3: {opts}', b_opt: '{i} {u}',
    b_picked: '🔥 {u} chosen{who}',
    b_fallen: '🕯️ The lantern fell on night {n}{rec} · Brightest warden: {mvp} · It relights soon, {join}',
    b_rec_new: ' (NEW RECORD, the old best was night {o})', b_rec_first: ' (the first record!)', b_rec_old: ' (record: night {o})',
    b_thanks: '🔥 {n}, thank you for the {src}! {fx}', b_thanks_many: '🔥 Huge thanks {n}! {k} gifts worth {m} lit up the night',
    b_raid: '🛡️ {n} is raiding with {v}! Type {join} and your warden appears at the lantern',
    b_stats: '🕯️ {n}: level {l} {title} · {k} kills · {nights} nights survived · best night {b}', b_norecord: '🕯️ {n} has not stood watch yet, type {join}',
    b_best: '🏆 Record: night {n}{who}{when} · this run: night {c}', b_best_none: '🏆 No record yet, type {join} and set one',
    b_top: '🕯️ Brightest wardens: {list}', b_top_row: '{i}. {n} (Lv {l}, {k} kills)', b_top_none: '🕯️ Nobody has stood watch yet, type {join}',
    b_howto: '🕯️ LAST LANTERN: monsters come at night to put out the lantern. {join} (or {join} knight / archer / mage / cleric) and a warden with your name defends it. They fight on their own: chat to rally them, {power} for a special power, and vote 1/2/3 for upgrades at dawn. Support: {o} lamp oil · {f} sunflare · {g} guardian · {d} early dawn',
    t_recruit: 'Recruit', t_warden: 'Warden', t_veteran: 'Veteran', t_light: 'Lightbringer', t_lord: 'Lantern Lord',
  };
  const ES = {
    title: 'EL ÚLTIMO FAROL', night: 'NOCHE {n}', dawn: 'AMANECER', camp: 'CAMPAMENTO', fallen: 'EL FAROL SE APAGÓ',
    best: 'RÉCORD: NOCHE {n}', best_none: 'SIN RÉCORD AÚN', wardens: '{n} GUARDIANES', warden1: '1 GUARDIÁN', keeper: 'Farolero',
    until_dawn: 'AMANECE EN {t}', clearing: 'ACABA CON LOS ÚLTIMOS', boss_night: 'ESTA NOCHE CAMINA UN HORROR',
    camp_line1: 'Llega la oscuridad. Mantén el farol encendido.', camp_cta: 'ESCRIBE {join} EN EL CHAT',
    camp_solo: 'Basta con un espectador. Cada guardián que se une hace la noche más grande.',
    camp_start: 'LA NOCHE 1 EMPIEZA EN {t}', camp_wait: 'EL FAROL ESPERA A SUS GUARDIANES',
    c_knight: 'CABALLERO', c_archer: 'ARQUERO', c_mage: 'MAGO', c_cleric: 'CLÉRIGO',
    d_knight: 'aguanta la línea · provoca', d_archer: 'largo alcance · rápido', d_mage: 'fuego en área', d_cleric: 'cura guardianes y farol',
    p_knight: 'MURO DE ESCUDOS', p_archer: 'LLUVIA DE FLECHAS', p_mage: 'METEORO', p_cleric: 'SANTUARIO',
    k_join: 'UNIRSE', k_class: 'CLASE', k_power: 'PODER', k_rally: 'CHATEAR = ÁNIMO', k_rally_d: 'cada mensaje potencia a tu guardián',
    k_vote: 'VOTAR', support: 'APOYO', s_oil: 'ACEITE', s_flare: 'LLAMARADA', s_golem: 'GÓLEM', s_dawn: 'ALBA',
    dawn_title: 'NOCHE {n} SUPERADA', dawn_vote: 'ESCRIBE 1, 2 O 3 EN EL CHAT PARA ELEGIR', dawn_next: 'NOCHE {n} EN {t}', votes: '{n} VOTOS', vote1: '1 VOTO', chosen: 'ELEGIDO',
    u_bright: 'LLAMA BRILLANTE', ud_bright: 'Más luz. Los monstruos en ella reciben +15% de daño.',
    u_oil: 'GRAN DEPÓSITO', ud_oil: 'Farol +30% de vida máxima, rellenado entero.',
    u_steel: 'ACERO TEMPLADO', ud_steel: 'Todos los guardianes hacen +18% de daño.',
    u_haste: 'PRESTEZA', ud_haste: 'Todos los guardianes atacan un 14% más rápido.',
    u_embers: 'ESPÍRITUS DE BRASA', ud_embers: 'El farol escupe una brasa más en cada ráfaga.',
    u_tower: 'ATALAYA', ud_tower: 'Una torre que dispara sola.',
    u_wind: 'SEGUNDO ALIENTO', ud_wind: 'Guardianes +25% de vida y se levantan el doble de rápido.',
    u_thorns: 'HIERRO ESPINADO', ud_thorns: 'Quien golpea el farol se quema.',
    u_bonfire: 'HOGUERA', ud_bonfire: 'Un anillo de fuego que quema lo que se acerque.',
    u_powers: 'MAGIA ANTIGUA', ud_powers: 'Los poderes se recargan un 30% más rápido.',
    lvl: 'NV {n}',
    a_night: 'NOCHE {n}', a_night_sub: 'ya vienen', a_boss: 'SE ALZA {b}', a_dawn: 'AMANECER', a_dawn_sub: 'noche {n} superada',
    a_join: '{n} SE UNE A LA GUARDIA', a_power: '{n}: {p}', a_record: 'NUEVO RÉCORD', a_lowhp: 'EL FAROL SE APAGA', a_from: 'DESDE EL {d}',
    dir_n: 'NORTE', dir_ne: 'NORESTE', dir_e: 'ESTE', dir_se: 'SURESTE', dir_s: 'SUR', dir_sw: 'SUROESTE', dir_w: 'OESTE', dir_nw: 'NOROESTE',
    a_oil: 'ACEITE PARA EL FAROL', a_flare: 'LLAMARADA SOLAR', a_golem: 'GÓLEM DE PIEDRA', a_dawnbuy: 'ALBA ANTICIPADA', a_by: 'de {n}', a_raid: 'RAID: {n} + {v}', a_raid_sub: 'la aldea envía su milicia',
    boss_wyrm: 'LA SIERPE SOMBRÍA', boss_king: 'EL REY HUECO', boss_mother: 'LA MADRE DE LA PROLE',
    f_survived: '{n} NOCHES SUPERADAS', f_survived1: '1 NOCHE SUPERADA', f_survived0: 'NO VIERON EL AMANECER', f_record: 'NUEVO RÉCORD · ANTERIOR: NOCHE {n}', f_best: 'RÉCORD: NOCHE {n}',
    f_mvp: 'GUARDIÁN MÁS BRILLANTE', f_kills: '{n} BAJAS', f_next: 'EL FAROL SE REENCIENDE EN {t}', f_xp: '+{n} XP',
    b_joined: '🕯️ Nuevos guardianes: {list}', b_help: ' · Tu guardián lucha solo. Chatea para darle ánimo, {power} para su poder especial, y elige clase con {knight} {archer} {mage} {cleric}',
    b_night: '🌙 Cae la noche {n} · {w} de guardia. ¿Llegas tarde? {join} y apareces junto al farol',
    b_boss: '💀 ¡{b} viene a por el farol! ¡Todos {power}!',
    b_dawn: '☀️ ¡Noche {n} superada! Vota con 1, 2 o 3: {opts}', b_opt: '{i} {u}',
    b_picked: '🔥 Elegido: {u}{who}',
    b_fallen: '🕯️ El farol se apagó en la noche {n}{rec} · Guardián más brillante: {mvp} · Se reenciende pronto, {join}',
    b_rec_new: ' (¡NUEVO RÉCORD! el anterior era la noche {o})', b_rec_first: ' (¡el primer récord!)', b_rec_old: ' (récord: noche {o})',
    b_thanks: '🔥 {n}, ¡gracias por {src}! {fx}', b_thanks_many: '🔥 ¡Mil gracias {n}! {k} regalos por {m} iluminaron la noche',
    b_raid: '🛡️ ¡{n} llega en raid con {v}! Escribe {join} y tu guardián aparece junto al farol',
    b_stats: '🕯️ {n}: nivel {l} {title} · {k} bajas · {nights} noches superadas · mejor noche {b}', b_norecord: '🕯️ {n} aún no ha hecho guardia, escribe {join}',
    b_best: '🏆 Récord: noche {n}{who}{when} · esta partida: noche {c}', b_best_none: '🏆 Aún no hay récord, escribe {join} y pon uno',
    b_top: '🕯️ Guardianes más brillantes: {list}', b_top_row: '{i}. {n} (Nv {l}, {k} bajas)', b_top_none: '🕯️ Nadie ha hecho guardia aún, escribe {join}',
    b_howto: '🕯️ EL ÚLTIMO FAROL: de noche llegan monstruos para apagar el farol. {join} (o {join} caballero / arquero / mago / clerigo) y un guardián con tu nombre lo defiende. Lucha solo: chatea para darle ánimo, {power} para su poder especial, y vota 1/2/3 mejoras al amanecer. Apoyo: {o} aceite · {f} llamarada · {g} gólem · {d} alba anticipada',
    t_recruit: 'Recluta', t_warden: 'Guardián', t_veteran: 'Veterano', t_light: 'Portador de Luz', t_lord: 'Señor del Farol',
  };

  const fill = (s, v, cmds) => s.replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : cmds[k] != null ? cmds[k] : m));
  const pick = (L, key, v) => fill((L === 'es' ? ES[key] : null) ?? EN[key] ?? key, v, CMD[L]);
  BB.lang = lang;
  BB.t = (key, v) => pick(lang === 'es' ? 'es' : 'en', key, v);
  BB.ten = (key, v) => pick('en', key, v);
  BB.tes = (key, v) => pick('es', key, v);
  BB.cmd = k => lang === 'es' ? CMD.es[k] : lang === 'both' ? `${CMD.en[k]} / ${CMD.es[k]}` : CMD.en[k];
})();
