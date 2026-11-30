// VOIDFRONT languages. cfg.lang: 'en' (default), 'es' (everything on screen and in the bot in Spanish),
// 'both' (English screens, but the command card, briefing and bot help show English and Spanish side by side).
// Chat commands work in both languages whatever the setting.  BB.t(key, vars) → text in the screen language;
// BB.ten / BB.tes force English / Spanish (used for the bilingual lines).
(function () {
  const cfg = BB.cfg || {};
  const raw = String(cfg.lang || 'en').toLowerCase();
  const lang = /^(both|bi|en\+es|es\+en|en-es|es-en|ambos)$/.test(raw) ? 'both' : /^es/.test(raw) ? 'es' : 'en';

  // chat command words shown on screen, per language
  const CMD = {
    en: { join: '!join', push: '!push', hold: '!hold', heavy: '!heavy', medic: '!medic', sniper: '!sniper', grenade: '!grenade', stim: '!stim', shield: '!shield' },
    es: { join: '!unirse', push: '!atacar', hold: '!defender', heavy: '!pesado', medic: '!medico', sniper: '!franco', grenade: '!granada', stim: '!adrenalina', shield: '!escudo' },
  };

  const EN = {
    // HUD
    hud_stats: '{n} ENLISTED · {b}/{t} BASES · {k} KILLS', of_pts: 'OF {n} PTS',
    take: 'TAKE', hold: 'HOLD', hold_line: 'HOLD THE LINE', push_lattice: 'PUSH THE LATTICE',
    st_briefing: 'BRIEFING', st_war: 'WAR {n}', st_debrief: 'DEBRIEF',
    battle_for: 'BATTLE FOR {p}', near: '{a} · NEAR {b}', open_ground: 'OPEN GROUND', manual_cam: 'MANUAL CAMERA',
    comms: 'COMMS', continent: 'CONTINENT', type_in_chat: 'TYPE IN CHAT',
    link_required: 'LINK REQUIRED', contested: 'CONTESTED', warpgate: '{f} WARPGATE', impact: 'IMPACT {s}',
    // command card
    lbl_join: 'ENLIST', lbl_push: 'ATTACK', lbl_hold: 'DEFEND', lbl_focus: 'GO TO BASE', class: 'CLASS', loadout: 'LOADOUT',
    pod: 'DROP POD', orbital: 'ORBITAL', walker: 'WALKER', capital: 'CAPITAL', veteran: 'VETERAN',
    // support effects and banners
    fx_veteran: 'VETERAN RANK', fx_supply: 'SUPPLY DROP', fx_pod: 'DROP POD', fx_orbital: 'ORBITAL STRIKE', fx_walker: 'ASSAULT WALKER', fx_capital: 'CAPITAL BARRAGE',
    support_received: 'SUPPORT RECEIVED', deploys_later: '(deploys when the war starts)',
    // briefing
    brief_title: 'WAR {n} · OPERATIONAL BRIEFING', awaiting: 'AWAITING RECRUITS — TYPE {join} IN CHAT', deploy_in: 'DEPLOYMENT IN {t}',
    card_stats: '{n} ENLISTED · {b} BASES', no_recruits: 'no recruits yet',
    rules: 'CAPTURE BASES NEXT TO YOUR TERRITORY  ·  {push}  {hold}  ·  !a – !{z} PICKS A BASE  ·  {heavy}  {medic}  {sniper}  ·  {grenade}  {stim}  {shield}',
    support_line: 'SUPPORT YOUR SIDE:  {p} DROP POD  ·  {o} ORBITAL STRIKE  ·  {w} WALKER  ·  {c} CAPITAL BARRAGE  ·  bits & subs count too',
    win_line: 'Win: hold {pct}% of the continent, reach {pts} points, or destroy the enemy warpgate.',
    // debrief
    victory: 'VICTORY', why_hq: '{f} WARPGATE DESTROYED', why_score: 'SCORE LIMIT REACHED', why_territory: 'CONTINENT LOCKED',
    why_time: 'HIGHEST SCORE WHEN TIME EXPIRED', why_ceasefire: 'CEASEFIRE', score_bases: '{f} {s} · {b} BASES',
    top_gun: 'TOP GUN', objectives: 'OBJECTIVES', backer: 'WAR BACKER', n_kills: '{n} KILLS', n_caps: '{n} CAPTURES', n_support: '{m} SUPPORT', nobody: 'nobody yet',
    next_brief: 'NEXT BRIEFING IN {n}  ·  TYPE {join} TO ENLIST',
    // callouts
    c_walker_down: 'WALKER DESTROYED', c_streak: '{n} KILL STREAK', c_gate: '{f} WARPGATE UNDER ATTACK', c_secured: '{p} SECURED', c_lost: '{p} LOST',
    c_walker: 'ASSAULT WALKER DEPLOYED', c_piloted: 'piloted by {n}', c_capital: 'CAPITAL SHIP IN ORBIT', c_authorized: 'barrage authorized by {n}',
    c_engage: 'ENGAGE', c_begun: 'WAR #{n} HAS BEGUN', c_victorious: '{f} VICTORIOUS', c_thirty: '30 SECONDS REMAIN',
    // chat bot
    b_enlisted: '🎖️ Enlisted: {parts}',
    b_help_tail: ' · Vote orders with {push} {hold}, focus a base with its letter (!a !b …) · load abilities with {grenade} {stim} {shield} · pick a class with {heavy} {medic} {sniper}',
    b_start: '⚔️ WAR #{n} HAS BEGUN — {counts}. Late? {join} now and you warp in at your HQ', b_count: '{f}: {n} enlisted',
    b_secured: '🚩 {f} secured {p}{who} · {sides}', b_gate: '🚨 {f} WARPGATE is under attack! {f} troopers: {hold} to pull back and defend',
    b_why_hq: '{f} warpgate destroyed', b_why_score: 'score limit reached', b_why_territory: 'continent locked', b_why_time: 'time expired', b_why_ceasefire: 'ceasefire',
    b_wins: '🏆 {f} wins War #{n} ({why}) · {scores}', b_topgun: ' · Top gun: {n} ({k} kills)', b_obj: ' · Objectives: {n} ({c})', b_next: ' · Next briefing soon — {join}',
    b_thanks: '💥 {n} — thank you for the {src}! {fx} for {f}{later}', b_thanks_many: '💥 HUGE thanks {n} — {k} support drops worth {m} just hit the battlefield!',
    b_raid: '📡 Incoming raid from {n}! Type {join} to enlist — your trooper warps onto the battlefield with your name on it',
    b_norecord_you: '📊 You have no service record yet — type {join} to enlist', b_norecord: '📊 {n} has no service record yet — type {join} to enlist',
    b_stats: '📊 {n}: {w}/{wars} wars won · {k} kills · K/D {kd} · {c} captures', b_top: '🎖️ Top soldiers: {list}', b_top_row: '{i}. {n} ({k} kills, {w}W)', b_top_none: '🎖️ No service records yet — {join}',
    b_live: 'Live', b_last: 'Last war', b_score: '📡 {when}: {sides} · {counts}', b_enl: '{f} {n} enlisted',
    b_howto: '⚔️ VOIDFRONT: {join} (or {join} {keys}) and your trooper fights for that side. Capture bases linked to your territory. Vote orders: {push} {hold}, focus a base by its letter (!a, !b, …). Load abilities: {grenade} {stim} {shield}. Class: {heavy} {medic} {sniper}. Support: {p} drop pod · {o} orbital strike · {w} walker · {c} capital barrage',
  };
  const ES = {
    hud_stats: '{n} ALISTADOS · {b}/{t} BASES · {k} BAJAS', of_pts: 'DE {n} PTS',
    take: 'TOMAR', hold: 'DEFENDER', hold_line: 'MANTENER LA LÍNEA', push_lattice: 'AVANZAR POR LA RED',
    st_briefing: 'INFORME', st_war: 'GUERRA {n}', st_debrief: 'BALANCE',
    battle_for: 'BATALLA POR {p}', near: '{a} · CERCA DE {b}', open_ground: 'TERRENO ABIERTO', manual_cam: 'CÁMARA MANUAL',
    comms: 'COMUNICACIONES', continent: 'CONTINENTE', type_in_chat: 'ESCRIBE EN EL CHAT',
    link_required: 'REQUIERE ENLACE', contested: 'EN DISPUTA', warpgate: 'PORTAL {f}', impact: 'IMPACTO {s}',
    lbl_join: 'ALISTARSE', lbl_push: 'ATACAR', lbl_hold: 'DEFENDER', lbl_focus: 'IR A BASE', class: 'CLASE', loadout: 'EQUIPO',
    pod: 'CÁPSULA', orbital: 'ORBITAL', walker: 'MECHA', capital: 'CAPITAL', veteran: 'VETERANO',
    fx_veteran: 'RANGO VETERANO', fx_supply: 'SUMINISTROS', fx_pod: 'CÁPSULA DE DESEMBARCO', fx_orbital: 'ATAQUE ORBITAL', fx_walker: 'MECHA DE ASALTO', fx_capital: 'BOMBARDEO CAPITAL',
    support_received: 'APOYO RECIBIDO', deploys_later: '(se despliega al empezar la guerra)',
    brief_title: 'GUERRA {n} · INFORME OPERATIVO', awaiting: 'ESPERANDO RECLUTAS — ESCRIBE {join} EN EL CHAT', deploy_in: 'DESPLIEGUE EN {t}',
    card_stats: '{n} ALISTADOS · {b} BASES', no_recruits: 'aún sin reclutas',
    rules: 'CAPTURA BASES JUNTO A TU TERRITORIO  ·  {push}  {hold}  ·  !a – !{z} ELIGE BASE  ·  {heavy}  {medic}  {sniper}  ·  {grenade}  {stim}  {shield}',
    support_line: 'APOYA A TU BANDO:  {p} CÁPSULA  ·  {o} ATAQUE ORBITAL  ·  {w} MECHA  ·  {c} BOMBARDEO CAPITAL  ·  bits y subs también cuentan',
    win_line: 'Victoria: controla el {pct}% del continente, llega a {pts} puntos o destruye el portal enemigo.',
    victory: 'VICTORIA', why_hq: 'PORTAL {f} DESTRUIDO', why_score: 'LÍMITE DE PUNTOS ALCANZADO', why_territory: 'CONTINENTE DOMINADO',
    why_time: 'MAYOR PUNTUACIÓN AL ACABAR EL TIEMPO', why_ceasefire: 'ALTO EL FUEGO', score_bases: '{f} {s} · {b} BASES',
    top_gun: 'MEJOR TIRADOR', objectives: 'OBJETIVOS', backer: 'MECENAS', n_kills: '{n} BAJAS', n_caps: '{n} CAPTURAS', n_support: '{m} DE APOYO', nobody: 'nadie aún',
    next_brief: 'PRÓXIMO INFORME EN {n}  ·  ESCRIBE {join} PARA ALISTARTE',
    c_walker_down: 'MECHA DESTRUIDO', c_streak: 'RACHA DE {n} BAJAS', c_gate: '¡PORTAL {f} BAJO ATAQUE!', c_secured: '{p}: BASE ASEGURADA', c_lost: '{p}: BASE PERDIDA',
    c_walker: 'MECHA DE ASALTO DESPLEGADO', c_piloted: 'pilotado por {n}', c_capital: 'NAVE CAPITAL EN ÓRBITA', c_authorized: 'bombardeo autorizado por {n}',
    c_engage: '¡AL ATAQUE!', c_begun: 'HA COMENZADO LA GUERRA #{n}', c_victorious: 'VICTORIA DE {f}', c_thirty: 'QUEDAN 30 SEGUNDOS',
    b_enlisted: '🎖️ Alistados: {parts}',
    b_help_tail: ' · Vota órdenes con {push} {hold}, elige una base por su letra (!a !b …) · carga habilidades con {grenade} {stim} {shield} · elige clase con {heavy} {medic} {sniper}',
    b_start: '⚔️ ¡HA COMENZADO LA GUERRA #{n}! — {counts}. ¿Llegas tarde? {join} y apareces en tu base', b_count: '{f}: {n} alistados',
    b_secured: '🚩 {f} aseguró {p}{who} · {sides}', b_gate: '🚨 ¡El PORTAL {f} está bajo ataque! Tropas de {f}: {hold} para replegarse y defender',
    b_why_hq: 'portal {f} destruido', b_why_score: 'límite de puntos', b_why_territory: 'continente dominado', b_why_time: 'tiempo agotado', b_why_ceasefire: 'alto el fuego',
    b_wins: '🏆 {f} gana la Guerra #{n} ({why}) · {scores}', b_topgun: ' · Mejor tirador: {n} ({k} bajas)', b_obj: ' · Objetivos: {n} ({c})', b_next: ' · Próximo informe pronto — {join}',
    b_thanks: '💥 {n}, ¡gracias por el {src}! {fx} para {f}{later}', b_thanks_many: '💥 ¡MIL GRACIAS {n}! — {k} envíos de apoyo por {m} acaban de llegar al campo de batalla',
    b_raid: '📡 ¡Raid entrante de {n}! Escribe {join} para alistarte — tu soldado aparece en el campo de batalla con tu nombre',
    b_norecord_you: '📊 Aún no tienes hoja de servicio — escribe {join} para alistarte', b_norecord: '📊 {n} aún no tiene hoja de servicio — escribe {join} para alistarse',
    b_stats: '📊 {n}: {w}/{wars} guerras ganadas · {k} bajas · K/D {kd} · {c} capturas', b_top: '🎖️ Mejores soldados: {list}', b_top_row: '{i}. {n} ({k} bajas, {w}V)', b_top_none: '🎖️ Aún no hay hojas de servicio — {join}',
    b_live: 'En vivo', b_last: 'Última guerra', b_score: '📡 {when}: {sides} · {counts}', b_enl: '{f} {n} alistados',
    b_howto: '⚔️ VOIDFRONT: {join} (o {join} {keys}) y tu soldado lucha por ese bando. Captura bases conectadas a tu territorio. Vota órdenes: {push} {hold}, elige base por su letra (!a, !b, …). Habilidades: {grenade} {stim} {shield}. Clase: {heavy} {medic} {sniper}. Apoyo: {p} cápsula · {o} ataque orbital · {w} mecha · {c} bombardeo capital',
  };

  const fill = (s, v, cmds) => s.replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? v[k] : cmds[k] != null ? cmds[k] : m));
  const pick = (L, key, v) => fill((L === 'es' ? ES[key] : null) ?? EN[key] ?? key, v, CMD[L === 'es' ? 'es' : 'en']);
  BB.lang = lang;
  BB.t = (key, v) => pick(lang === 'es' ? 'es' : 'en', key, v);
  BB.ten = (key, v) => pick('en', key, v);
  BB.tes = (key, v) => pick('es', key, v);
  // a chat command as it should appear on screen: '!join', '!unirse', or '!join / !unirse'
  BB.cmd = k => lang === 'es' ? CMD.es[k] : lang === 'both' ? `${CMD.en[k]} / ${CMD.es[k]}` : CMD.en[k];
  BB.cmdIn = (L, k) => CMD[L][k];
})();
