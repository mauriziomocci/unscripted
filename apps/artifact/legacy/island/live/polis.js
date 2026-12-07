/* =================== polis: the island as a society =================== */
/*
 * Social structure that emerges from the characters' own decisions, tracked by code so it persists and has effects:
 *  - reputation: each person's view of each other (score and tags) from what they saw and what they were told;
 *    gossip spreads tags and sometimes distorts them;
 *  - exchanges, gifts, favours and promises (a ledger); promises not kept damage reputation;
 *  - leadership by support (who each person says they follow), rules proposed and voted, accusations and trials
 *    with a verdict and a penalty (up to exile);
 *  - roles and the work each one really does (the idle are noticed), groups and factions, bonds (couples, friends,
 *    rivals, protection), grief and anniversaries for the dead;
 *  - beliefs and superstitions with their followers, traditions and festivities, skills taught and lost;
 *  - emotional contagion (panic, euphoria), secrets and lies that can be found out, trauma that slowly changes
 *    a character's temperament.
 * Characters decide through one optional "sociale" object in their decision; the code keeps the books.
 * Inside the engine closure, after society.js. No DOM.
 */

const P_MAX_TAGS = 4, GOSSIP_DISTORT = 0.2, GOSSIP_PER_TALK = 1;
/** Game hours after which an open vote, a trial or a promise is settled or counted as broken. */
const VOTE_HOURS = 24, PROMISE_HOURS = 48;
/** Open rule proposals allowed at once. A real group debates one or two things at a time; more turns every hour into a vote. */
const MAX_OPEN_RULES = 2;
/** Share of the living who must support someone for them to be recognised as leader, and to pass a rule or a verdict. */
const LEAD_SHARE = 0.5, MAJORITY = 0.5;
/** Pull (per hour, 0-1) of nearby people's anxiety and mood on each other, scaled by sociability. */
const CONTAGION = 0.08, CONTAGION_DIST = 10;
/** Chance per day that a lie is found out by the person lied to. */
const LIE_FOUND_DAY = 0.15;
/** Trauma points after which temperament starts to drift, and drift per event (trait points). */
const TRAUMA_DRIFT_FROM = 30, TRAUMA_DRIFT = 3;
/** Hours of grief per bond strength, days between anniversaries. */
const GRIEF_HOURS = 72, ANNIVERSARY_DAYS = 7;
const PRODUCTIVE = new Set(['pesca', 'raccogli_frutti', 'raccogli_cocco', 'taglia_legna', 'costruisci', 'crea', 'accendi_fuoco', 'alimenta_fuoco', 'raccogli', 'cattura_granchi', 'raccogli_molluschi', 'raccogli_fibre', 'cucina_e_mangia', 'ripara_capanno', 'sposta', 'seppellisci', 'segnale', 'coltiva', 'raccogli_acqua']);
const SKILL_OF = { accendi_fuoco: 'accendere il fuoco', pesca: 'pescare', costruisci: 'costruire ripari', crea: 'fabbricare attrezzi', cattura_granchi: 'catturare granchi', raccogli_molluschi: 'trovare molluschi', taglia_legna: 'tagliare la legna', attacca: 'cacciare' };

const S = () => G.world.polis || (G.world.polis = { ledger: [], rules: [], trials: [], beliefs: [], traditions: [], groups: {}, bonds: [], roles: {}, support: {}, leader: null, memorials: [], lies: [] });
const living = () => alive().filter((x) => !x.departed);

/* ---------- reputation ---------- */
function view(o, about) { o.views = o.views || {}; return o.views[about] || (o.views[about] = { score: 0, tags: [] }); }
/** What `o` now thinks of `about`: score change and a tag; witnessed facts weigh more than gossip. */
function judge(o, about, delta, tag, heard) {
  if (!o || o.name === about) return; const v = view(o, about); v.score = clamp(v.score + delta * (heard ? 0.5 : 1), -100, 100);
  if (tag) { v.tags = v.tags.filter((t) => t !== tag); v.tags.unshift(heard ? `${tag} (si dice)` : tag); v.tags = v.tags.slice(0, P_MAX_TAGS); }
}
/** Everyone awake within sight judges the act. */
function seenBy(actor, delta, tag, distM) { living().forEach((o) => { if (o === actor || o.asleep || dist(o.pos, actor.pos) > (distM || 9)) return; judge(o, actor.name, delta, tag); }); }
/** Gossip: when someone talks to another, one opinion about a third person passes on, sometimes worse than it was. */
function gossip(a, o) {
  const pool = Object.entries(a.views || {}).filter(([n, v]) => n !== o.name && v.tags.length && byName(n)); if (!pool.length) return;
  for (let i = 0; i < GOSSIP_PER_TALK; i++) { const [n, v] = pool[Math.floor(Math.random() * pool.length)]; let tag = v.tags[0].replace(' (si dice)', '');
    if (Math.random() < GOSSIP_DISTORT) tag = ({ 'prende cibo di nascosto': 'ladro', 'accaparra': 'ladro', 'pigro': 'parassita', 'violento': 'pericoloso', 'bugiardo': 'traditore' })[tag] || tag;
    judge(o, n, v.score > 0 ? 6 : -8, tag, true); remember(o, `${descrOf(o, a)} ti ha parlato di ${n}: «${tag}»`); }
}
function viewsText(a) {
  const V = Object.entries(a.views || {}).filter(([n]) => byName(n) && byName(n).alive); if (!V.length) return '';
  return `CHE IDEA TI SEI FATTO DEGLI ALTRI (fatti visti e voci)\n${V.map(([n, v]) => `- ${n}: ${v.score > 30 ? 'ti fidi' : v.score > 5 ? 'ti è simpatico' : v.score < -30 ? 'non ti fidi per niente' : v.score < -5 ? 'diffidi' : 'neutro'}${v.tags.length ? ' — ' + v.tags.join(', ') : ''}`).join('\n')}\n\n`;
}

/* ---------- exchanges, gifts, promises ---------- */
const INV_KEYS = [[/pesc/, 'fish', 'un pesce'], [/cocco/, 'coconut', 'una noce di cocco'], [/granch/, 'crabs', 'dei granchi']];
function hasThing(x, what) { const k = INV_KEYS.find(([re]) => re.test(what)); if (k) return (x.inv[k[1]] || 0) > 0; return (x.inv.items || []).some((n) => findCustom(what, [{ name: n }])); }
function moveThing(from, to, what) {
  const k = INV_KEYS.find(([re]) => re.test(what)); if (k) { from.inv[k[1]]--; to.inv[k[1]] = (to.inv[k[1]] || 0) + 1; return k[2]; }
  const i = from.inv.items.findIndex((n) => findCustom(what, [{ name: n }])); const n = from.inv.items.splice(i, 1)[0]; to.inv.items.push(n); return n;
}
/** A barter: the other accepts depending on what they think of you, how badly they need what you offer, and their temperament. */
function trade(a, p) {
  const o = byName(p.con || p.a); const give = String(p.do || p.dai || ''), want = String(p.ricevo || p.chiedi || '');
  if (!o || o === a || !o.alive || dist(a.pos, o.pos) > 4) return 'non c\'è nessuno con cui scambiare qui';
  if (!hasThing(a, give)) return `non hai ${give}`; if (want && !hasThing(o, want)) return `${o.name} non ha ${want}`;
  const v = view(o, a.name); const need = /pesc|cocco|granch|frutt|carne|acqua/.test(give) ? (100 - o.stats.sat) / 100 : 0.3;
  const yes = 0.35 + v.score / 200 + need * 0.4 + (traitsOf(o).fiducia - 50) / 250 - (want ? 0 : -0.3) > Math.random();
  if (!yes) { remember(o, `${a.name} ti ha proposto ${give} in cambio di ${want || 'niente'}: hai rifiutato`); return `${o.name} rifiuta lo scambio`; }
  const g = moveThing(a, o, give); const w = want ? moveThing(o, a, want) : null;
  S().ledger.push({ from: a.name, to: o.name, what: w ? `scambio: ${g} per ${w}` : `regalo: ${g}`, t: T(), kind: w ? 'scambio' : 'dono' });
  judge(o, a.name, w ? 4 : 12, w ? 'commercia onestamente' : 'generoso'); seenBy(a, w ? 1 : 5, w ? null : 'generoso');
  remember(o, w ? `hai scambiato ${w} con ${g} di ${a.name}` : `${a.name} ti ha regalato ${g}: gli devi un favore`);
  chron(w ? `🔁 ${a.name} e ${o.name} si scambiano ${g} e ${w}.` : `🤝 ${a.name} regala ${g} a ${o.name}.`, 'act'); return w ? `scambio fatto: dai ${g}, ricevi ${w}` : `hai regalato ${g} a ${o.name}`;
}
function promise(a, pr) { const o = byName(pr.a); if (!o || o === a) return; S().ledger.push({ from: a.name, to: o.name, what: String(pr.cosa).slice(0, 100), t: T(), kind: 'promessa', open: true }); remember(o, `${a.name} ti ha promesso: ${pr.cosa}`); }
function ledgerText(a) {
  const L = S().ledger.filter((x) => (x.from === a.name || x.to === a.name) && (x.open || T() - x.t < 72)); if (!L.length) return '';
  return `DEBITI, FAVORI E PROMESSE\n${L.map((x) => x.kind === 'promessa' ? (x.from === a.name ? `- hai promesso a ${x.to}: ${x.what}${x.open ? '' : ' (fatto)'}` : `- ${x.from} ti ha promesso: ${x.what}${x.open ? '' : ' (mantenuto)'}`) : x.kind === 'dono' ? (x.from === a.name ? `- ${x.to} ti deve un favore (${x.what})` : `- devi un favore a ${x.from} (${x.what})`) : `- ${x.what} con ${x.from === a.name ? x.to : x.from}`).join('\n')}\n(una promessa mantenuta: "mantenuta":"a chi" in sociale)\n\n`;
}

/* ---------- leadership, rules, trials ---------- */
function leaderText(a) {
  const P = S(); const L = []; const n = living().length;
  if (P.leader) L.push(P.leader === a.name ? `Sei riconosciuto come capo da ${Object.values(P.support).filter((x) => x === a.name).length} persone su ${n}: puoi proporre regole, assegnare compiti, decidere; ma possono toglierti il sostegno.` : `Il capo riconosciuto è ${P.leader}.`);
  else if (n > 2) L.push('Nessuno è riconosciuto come capo: potete sceglierne uno ("sostengo"), o vivere senza.');
  const sup = (a.supports && byName(a.supports)) ? a.supports : null; if (sup) L.push(`Tu sostieni ${sup}.`);
  const R = P.rules.filter((r) => r.active); if (R.length) L.push(`Regole in vigore: ${R.map((r) => `«${r.text}»`).join('; ')}.`);
  const V = P.rules.filter((r) => r.open); if (V.length) L.push(`Proposte da votare ("voti":{"id":true/false}): ${V.map((r) => `[${r.id}] «${r.text}» (di ${r.by})${r.votes[a.name] != null ? ' — hai votato ' + (r.votes[a.name] ? 'sì' : 'no') : ''}`).join('; ')}.`);
  const T0 = P.trials.filter((t) => t.open); if (T0.length) L.push(`Processi aperti ("verdetti":{"id":{"colpevole":true/false,"pena":"..."}}): ${T0.map((t) => `[${t.id}] ${t.accused} accusato da ${t.by} di aver violato «${t.rule}»: ${t.why}${t.verdicts[a.name] ? ' — hai già giudicato' : ''}`).join('; ')}.`);
  if (a.exiled) L.push(`SEI STATO ESILIATO dal gruppo (${a.exiled}): gli altri non ti vogliono vicino al campo.`);
  const ex = living().filter((o) => o.exiled && o !== a); if (ex.length) L.push(`Esiliati: ${ex.map((o) => o.name).join(', ')}.`);
  return L.length ? `LA COMUNITÀ\n${L.join('\n')}\n\n` : '';
}
function settleVotes() {
  const P = S(); const n = Math.max(1, living().length);
  P.rules.filter((r) => r.open).forEach((r) => { const yes = Object.values(r.votes).filter(Boolean).length, no = Object.values(r.votes).filter((x) => !x).length;
    if (yes > n * MAJORITY || no >= n * MAJORITY || T() - r.t > VOTE_HOURS) { r.open = false; r.active = yes > no; chron(r.active ? `📜 Nuova regola approvata (${yes} sì, ${no} no): «${r.text}».` : `📜 La proposta «${r.text}» è respinta (${yes} sì, ${no} no).`, 'event'); living().forEach((o) => remember(o, r.active ? `il gruppo ha approvato la regola «${r.text}»` : `la regola «${r.text}» è stata respinta`)); } });
  P.trials.filter((t) => t.open).forEach((t) => { const vs = Object.values(t.verdicts); const guilty = vs.filter((x) => x.colpevole).length; if (vs.length < n * MAJORITY && T() - t.t < VOTE_HOURS) return;
    t.open = false; const x = byName(t.accused); t.guilty = guilty > vs.length - guilty; if (!x) return;
    if (t.guilty) { const penas = vs.filter((v) => v.colpevole && v.pena).map((v) => String(v.pena)); const pena = penas.sort((p, q) => penas.filter((z) => z === q).length - penas.filter((z) => z === p).length)[0] || 'un rimprovero davanti a tutti';
      t.pena = pena; if (/esili|caccia|fuori dal campo|bando|allontan/i.test(pena)) x.exiled = `giorno ${G.day}: ${t.rule}`; living().forEach((o) => judge(o, x.name, -15, 'condannato'));
      chron(`⚖ ${x.name} è giudicato colpevole (${guilty} su ${vs.length}): ${pena}.`, 'event'); remember(x, `sei stato giudicato colpevole di aver violato «${t.rule}». La pena: ${pena}`); }
    else { chron(`⚖ ${x.name} è assolto (${guilty} su ${vs.length} lo ritenevano colpevole).`, 'event'); remember(x, 'sei stato assolto'); judge(x, t.by, -20, 'mi ha accusato ingiustamente'); } });
  /* leader: the person most supported, if more than half of the living back them */
  const counts = {}; living().forEach((o) => { const s = o.supports && byName(o.supports); if (s && s.alive && !s.departed) counts[s.name] = (counts[s.name] || 0) + 1; }); P.support = {}; living().forEach((o) => { if (o.supports) P.support[o.name] = o.supports; });
  const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0]; const lead = top && top[1] > n * LEAD_SHARE ? top[0] : null;
  if (lead !== P.leader) { if (lead) chron(`👑 ${lead} è ora il capo riconosciuto (${top[1]} su ${n} lo seguono).`, 'event'); else if (P.leader) chron(`👑 ${P.leader} non ha più il sostegno della maggioranza: il gruppo è senza capo.`, 'event'); P.leader = lead; }
}

/* ---------- roles, work, groups, bonds ---------- */
function workToday(a) { return (a.workLog || []).filter((w) => T() - w.t < 24).reduce((s, w) => s + w.h, 0); }
function rolesText(a) {
  const P = S(); const L = living().map((o) => `- ${o.name}${o === a ? ' (tu)' : ''}: ${P.roles[o.name] || 'nessun ruolo'}${P.groups[o.name] ? ', gruppo «' + P.groups[o.name] + '»' : ''}; lavoro nelle ultime 24 ore: ${workToday(o).toFixed(1)} ore`);
  const B = P.bonds.filter((b) => b.active && (b.a === a.name || b.b === a.name || b.tipo === 'coppia'));
  return `CHI FA COSA (ruoli scelti da ognuno; tutti vedono chi lavora e chi no)\n${L.join('\n')}${B.length ? '\nLegami noti: ' + B.map((b) => `${b.a} e ${b.b} (${b.tipo})`).join('; ') : ''}\n\n`;
}

/* ---------- grief, beliefs, traditions, skills ---------- */
function onDeath(a) {
  const P = S(); P.memorials.push({ name: a.name, day: G.day, cause: a.deathCause });
  living().forEach((o) => { const bond = P.bonds.find((b) => b.active && ((b.a === o.name && b.b === a.name) || (b.b === o.name && b.a === a.name))); const v = (o.views || {})[a.name];
    const w = bond ? (bond.tipo === 'rivale' ? 0.3 : 1) : v && v.score > 20 ? 0.6 : 0.25; o.grief = { for: a.name, until: T() + GRIEF_HOURS * w, w }; o.stats.umore = clamp(o.stats.umore - 20 * w); addTrauma(o, 10 * w); });
  P.bonds.forEach((b) => { if (b.a === a.name || b.b === a.name) b.active = false; });
  const lost = (a.skills || []).filter((k) => !living().some((o) => (o.skills || []).includes(k))); if (lost.length) chron(`📕 Con ${a.name} se ne va anche il saper ${lost.join(', ')}: nessun altro lo sa fare.`, 'event');
}
function memoryText(a) {
  const L = []; if (a.grief && a.grief.until > T()) L.push(`sei in lutto per ${a.grief.for}: il dolore va e viene, a volte ti blocca`);
  S().memorials.forEach((m) => { const d = G.day - m.day; if (d > 0 && d % ANNIVERSARY_DAYS === 0) L.push(`oggi sono ${d / 7 === 1 ? 'una settimana' : d / 7 + ' settimane'} dalla morte di ${m.name}`); });
  const B = S().beliefs.filter((b) => b.followers.length); if (B.length) L.push(`Credenze nate sull'isola: ${B.map((b) => `«${b.text}» (ci credono ${b.followers.join(', ')})`).join('; ')}`);
  const today = S().traditions.filter((t) => !t.every || G.day % t.every === 0); if (S().traditions.length) L.push(`Tradizioni: ${S().traditions.map((t) => `«${t.text}»${t.every && !/ogni/.test(t.text) ? ' ogni ' + t.every + ' giorni' : ''}`).join('; ')}${today.length ? ' — oggi è il giorno di ' + today.map((t) => '«' + t.text + '»').join(', ') : ''}`);
  if ((a.skills || []).length) L.push(`Sai fare: ${a.skills.join(', ')} (puoi insegnarlo: {"azione":"insegna","a":"nome","cosa":"..."})`);
  if (a.secret) L.push(`IL TUO SEGRETO (nessuno lo sa): ${a.secret}`); else L.push('Non hai ancora definito il segreto del tuo passato che nessuno sa: inventalo ("segreto" in sociale), coerente con chi sei.');
  if ((a.trauma || 0) > TRAUMA_DRIFT_FROM) L.push('quello che hai passato ti ha cambiato: non sei più la persona di prima');
  return L.length ? `MEMORIA, CREDENZE, SEGRETI\n${L.map((x) => '- ' + x).join('\n')}\n\n` : '';
}
function teach(a, p) {
  const o = byName(p.a); const what = String(p.cosa || '').toLowerCase(); if (!o || o === a || dist(o.pos, a.pos) > 4) return 'non c\'è nessuno a cui insegnare qui';
  const k = (a.skills || []).find((s) => what.includes(s.split(' ')[0]) || s.includes(what.split(' ')[0])); if (!k) return `non sai abbastanza di ${what || 'questo'} per insegnarlo`;
  o.skills = o.skills || []; if (o.skills.includes(k)) return `${o.name} lo sa già fare`; o.skills.push(k); judge(o, a.name, 12, 'mi ha insegnato'); remember(o, `${a.name} ti ha insegnato a ${k}`);
  chron(`🎓 ${a.name} insegna a ${o.name} a ${k}.`, 'act'); return `hai insegnato a ${o.name} a ${k}`;
}

/* ---------- psychology of the group ---------- */
function addTrauma(a, n) { a.trauma = (a.trauma || 0) + n; if (a.trauma > TRAUMA_DRIFT_FROM && Math.random() < 0.5) { const t = traitsOf(a); t.fiducia = clamp(t.fiducia - TRAUMA_DRIFT); t.ottimismo = clamp(t.ottimismo - TRAUMA_DRIFT); if (n > 15) t.coraggio = clamp(t.coraggio + (Math.random() < 0.5 ? TRAUMA_DRIFT : -TRAUMA_DRIFT)); } }
function contagion() {
  const L = living().filter((x) => !x.asleep); L.forEach((a) => { const near = L.filter((o) => o !== a && dist(o.pos, a.pos) < CONTAGION_DIST); if (!near.length) return;
    const k = CONTAGION * (0.5 + traitsOf(a).socievolezza / 100); const ans = near.reduce((s, o) => s + (o.stats.ansia || 30), 0) / near.length, mood = near.reduce((s, o) => s + o.stats.umore, 0) / near.length;
    a.stats.ansia = clamp((a.stats.ansia || 30) + (ans - (a.stats.ansia || 30)) * k); a.stats.umore = clamp(a.stats.umore + (mood - a.stats.umore) * k); });
  const panic = L.filter((o) => (o.stats.ansia || 0) > 75).length; if (panic >= 3 && !(G.world.polisPanicT > T() - 12)) { G.world.polisPanicT = T(); chron(`😱 Il panico si diffonde nel gruppo.`, 'event'); }
}
function crowdText(a) {
  const near = living().filter((o) => o !== a && dist(o.pos, a.pos) < CONTAGION_DIST); if (near.length < 2) return '';
  const ans = near.reduce((s, o) => s + (o.stats.ansia || 30), 0) / near.length, mood = near.reduce((s, o) => s + o.stats.umore, 0) / near.length;
  return ans > 65 ? 'IL CLIMA DEL GRUPPO\nIntorno a te la tensione è altissima: la paura è contagiosa, e un gruppo spaventato cerca un colpevole.\n\n' : mood > 70 ? 'IL CLIMA DEL GRUPPO\nIntorno a te c\'è euforia: l\'allegria è contagiosa.\n\n' : mood < 25 ? 'IL CLIMA DEL GRUPPO\nIntorno a te c\'è un\'aria cupa, di rassegnazione.\n\n' : '';
}

/* ---------- decisions ---------- */
/** Applies the optional "sociale" object of a decision. */
function polisApply(a, so) {
  if (!so || typeof so !== 'object') return; const P = S();
  if (so.sostengo !== undefined) a.supports = so.sostengo && byName(String(so.sostengo)) ? byName(String(so.sostengo)).name : null;
  if (so.ruolo) P.roles[a.name] = String(so.ruolo).slice(0, 60);
  if (so.gruppo !== undefined) { if (so.gruppo) P.groups[a.name] = String(so.gruppo).slice(0, 40); else delete P.groups[a.name]; }
  const openRules = P.rules.filter((x) => x.open);
  if (so.proponi_regola && (openRules.some((x) => x.by === a.name) || openRules.length >= MAX_OPEN_RULES)) { remember(a, `volevi proporre «${String(so.proponi_regola).slice(0, 80)}», ma ci sono già proposte in votazione: prima si decide su quelle`); so.proponi_regola = null; }
  if (so.proponi_regola) { const r = { id: G.nextId++, text: String(so.proponi_regola).slice(0, 140), by: a.name, t: T(), votes: { [a.name]: true }, open: true }; P.rules.push(r); chron(`📜 ${a.name} propone una regola: «${r.text}».`, 'event'); living().forEach((o) => { if (o !== a) remember(o, `${a.name} propone la regola «${r.text}»: si vota`); }); }
  if (so.voti && typeof so.voti === 'object') Object.entries(so.voti).forEach(([id, v]) => { const r = P.rules.find((x) => String(x.id) === String(id) && x.open); if (r) r.votes[a.name] = !!v; });
  if (so.accuso && so.accuso.chi && byName(String(so.accuso.chi))) { const x = byName(String(so.accuso.chi)); const t = { id: G.nextId++, accused: x.name, by: a.name, rule: String(so.accuso.regola || 'la convivenza').slice(0, 100), why: String(so.accuso.perche || '').slice(0, 140), t: T(), verdicts: {}, open: true }; P.trials.push(t); chron(`⚖ ${a.name} accusa ${x.name}: ${t.why || t.rule}.`, 'event'); living().forEach((o) => remember(o, `${a.name} accusa ${x.name} davanti a tutti: ${t.why || t.rule}. Si giudica`)); }
  if (so.verdetti && typeof so.verdetti === 'object') Object.entries(so.verdetti).forEach(([id, v]) => { const t = P.trials.find((x) => String(x.id) === String(id) && x.open); if (t && t.accused !== a.name && v) t.verdicts[a.name] = { colpevole: !!v.colpevole, pena: v.pena ? String(v.pena).slice(0, 80) : null }; });
  if (so.promessa && so.promessa.a && so.promessa.cosa) promise(a, so.promessa);
  if (so.mantenuta) { const pr = P.ledger.find((x) => x.kind === 'promessa' && x.open && x.from === a.name && x.to === String(so.mantenuta)); if (pr) { pr.open = false; const o = byName(pr.to); if (o) { judge(o, a.name, 15, 'mantiene la parola'); remember(o, `${a.name} ha mantenuto la promessa: ${pr.what}`); } } }
  if (so.legame && so.legame.con && byName(String(so.legame.con))) { const o = byName(String(so.legame.con)); const tipo = /copp|amor|fidanz|innamor/.test(String(so.legame.tipo)) ? 'coppia' : /rival|nemic/.test(String(so.legame.tipo)) ? 'rivale' : /protegg|cura|famiglia|figli/.test(String(so.legame.tipo)) ? 'protezione' : 'amicizia';
    const ex = P.bonds.find((b) => b.active && ((b.a === a.name && b.b === o.name) || (b.b === a.name && b.a === o.name))); if (ex) ex.tipo = tipo; else P.bonds.push({ a: a.name, b: o.name, tipo, t: T(), active: true });
    if (tipo === 'coppia') { chron(`💞 ${a.name} e ${o.name} stanno insieme.`, 'event'); living().forEach((x) => { if (x !== a && x !== o) remember(x, `${a.name} e ${o.name} si sono messi insieme`); }); } }
  if (so.credo) { const t = String(so.credo).slice(0, 140); const b = P.beliefs.find((x) => overlap(x.text, t) >= 0.5) || (P.beliefs.push({ text: t, by: a.name, t: T(), followers: [] }), P.beliefs[P.beliefs.length - 1]); if (!b.followers.includes(a.name)) b.followers.push(a.name); if (b.by === a.name && b.followers.length === 1) chron(`🔮 ${a.name} comincia a credere: «${t}».`, 'event'); }
  if (so.tradizione) { const t = String(so.tradizione).slice(0, 120); if (!P.traditions.some((x) => overlap(x.text, t) >= 0.5)) { const ev = String(t).match(/ogni (\d+) giorn/); P.traditions.push({ text: t, by: a.name, every: ev ? Number(ev[1]) : /settiman/.test(t) ? 7 : 0, t: T() }); chron(`🎉 Nasce una tradizione: «${t}» (idea di ${a.name}).`, 'event'); } }
  if (so.bugia && so.bugia.a && byName(String(so.bugia.a))) { P.lies.push({ by: a.name, to: byName(String(so.bugia.a)).name, what: String(so.bugia.cosa || '').slice(0, 120), t: T() }); }
  if (so.segreto && !a.secret) a.secret = String(so.segreto).slice(0, 200);
}
/** After each action: work done, skills learned, reputation of what others saw. */
function polisAfterAction(a, type, p, res) {
  const failed = /non |finit|impossib|niente|troppo/.test(String(res || ''));
  if (PRODUCTIVE.has(type) && !failed) { a.workLog = (a.workLog || []).filter((w) => T() - w.t < 48); a.workLog.push({ t: T(), h: (a.cur && a.cur.dur) || 0.5 }); }
  if (SKILL_OF[type] && !failed) { a.skills = a.skills || []; if (!a.skills.includes(SKILL_OF[type])) { a.skills.push(SKILL_OF[type]); remember(a, `hai imparato a ${SKILL_OF[type]}`); } }
  if (type === 'dai' && !failed) { const o = byName(p.a); if (o) { judge(o, a.name, 12, 'generoso'); S().ledger.push({ from: a.name, to: o.name, what: `regalo: ${p.cosa}`, t: T(), kind: 'dono' }); } }
  if (type === 'prendi_di_nascosto' && /ti ha visto/.test(String(res))) { const o = byName(p.a); if (o) judge(o, a.name, -30, 'prende cibo di nascosto'); }
  if (type === 'attacca' && res) { const o = byName(p.chi); if (o) judge(o, a.name, -40, 'violento'); seenBy(a, -15, 'violento'); if (o) addTrauma(o, 12); }
  if (type === 'nascondi' && res && !/non hai/.test(res)) living().forEach((o) => { if (o !== a && (o.memory || []).slice(-1)[0] && /nascondere/.test(o.memory.slice(-1)[0])) judge(o, a.name, -10, 'accaparra'); });
  if (type === 'mangia' && /corpo di/.test(String(res))) { seenBy(a, -50, 'ha mangiato un morto', 12); addTrauma(a, 25); }
  if (type === 'altro' && REMEDY_RE.test(`${p.descrizione || ''}`)) { const o = living().find((x) => x !== a && String(p.descrizione || '').includes(x.name)); if (o) judge(o, a.name, 20, 'mi ha curato'); }
}
/** Every game hour. */
function polisHour() {
  settleVotes(); contagion(); const P = S();
  P.ledger.filter((x) => x.kind === 'promessa' && x.open && T() - x.t > PROMISE_HOURS).forEach((x) => { x.open = false; x.broken = true; const o = byName(x.to); if (o && o.alive) { judge(o, x.from, -20, 'non mantiene le promesse'); remember(o, `${x.from} non ha mantenuto la promessa: ${x.what}`); } });
  if (G.h >= 23 && G.h < 24) P.lies.forEach((l) => { if (l.found || Math.random() > LIE_FOUND_DAY) return; const o = byName(l.to); if (!o || !o.alive) return; l.found = true; judge(o, l.by, -25, 'bugiardo'); remember(o, `hai scoperto che ${l.by} ti ha mentito: ${l.what}`); chron(`🤥 ${o.name} scopre una bugia di ${l.by}.`, 'event'); });
  living().forEach((a) => { if (a.grief && a.grief.until > T()) a.stats.umore = clamp(a.stats.umore - 0.6 * a.grief.w); });
}
/** Everything polis adds to a decision prompt. */
function polisBlock(a) { return viewsText(a) + ledgerText(a) + leaderText(a) + rolesText(a) + memoryText(a) + crowdText(a); }
const POLIS_SCHEMA = '"sociale":{solo ciò che ti serve, tutto facoltativo: "sostengo":"chi segui come capo o null","ruolo":"il tuo compito nel gruppo","gruppo":"nome del gruppo/fazione a cui appartieni o null","proponi_regola":"...","voti":{"id":true},"accuso":{"chi":"...","regola":"...","perche":"..."},"verdetti":{"id":{"colpevole":true,"pena":"..."}},"promessa":{"a":"nome","cosa":"..."},"mantenuta":"a chi hai mantenuto una promessa","legame":{"con":"nome","tipo":"coppia|amicizia|rivale|protezione"},"credo":"una credenza o superstizione che fai tua","tradizione":"un\'usanza che proponi","bugia":{"a":"nome","cosa":"cosa gli hai fatto credere"},"segreto":"il segreto del tuo passato","nomino":{"chi":"nome","perche":"..."} (solo nel reality, la sera del consiglio)},';
