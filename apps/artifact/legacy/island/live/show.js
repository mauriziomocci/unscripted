/* =================== show: the island as a reality TV programme =================== */
/*
 * An optional format layer over the simulation (switch "📺 Reality" in the settings menu, saved with the game).
 * It gives the days a television rhythm and the viewer reasons to stay:
 *  - the cast knows they are on a show: cameras everywhere, the audience votes who leaves, the last one standing wins;
 *  - a morning challenge (teams, a prize, an immunity), computed from the characters' real strength, skills and condition;
 *  - the fire council every few days: everyone nominates someone (decision field "sociale.nomino"), the two most
 *    nominated are at risk, the audience saves one (vote buttons; random weighted by reputation if nobody votes),
 *    the other leaves the island on the production boat;
 *  - the night confessional: a few characters speak to the camera (one light model call each), so the audience knows
 *    more than the cast;
 *  - a showrunner that watches the drama level and, when nothing happens for too long, throws a twist (a letter from
 *    home, a secret mission, a surprise challenge, a mysterious guest, a production raid on the supplies);
 *  - an original host, "la Voce dell'Isola", whose lines are code templates (no model call) read by the TV narrator.
 * Inside the engine closure, after polis.js. No DOM.
 */

/** Hours of the daily appointments; days between fire councils; confessionals per night (model calls). */
const SHOW_CHALLENGE_H = 9, SHOW_COUNCIL_H = 21, SHOW_CONFESS_H = 23, SHOW_COUNCIL_EVERY = 3, SHOW_CONFESS_PER_NIGHT = 3;
/** Game hours without drama after which the showrunner throws a twist; minimum hours between twists. */
const DRAMA_IDLE_HOURS = 8, TWIST_GAP_HOURS = 10;
/** Minimum living contestants for an elimination (below this the final is played). */
const SHOW_MIN_CAST = 2;
/** New games start with the reality show on (owner's choice, 2026-12-06); it can be switched off from the settings menu. */
const SHOW_DEFAULT_ON = true;
const HOST = 'la Voce dell\'Isola';
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const SH = () => G.world.show || (G.world.show = { on: false, nominations: {}, atRisk: null, publicVotes: {}, eliminated: [], immune: null, confessions: [], lastDrama: 0, lastTwist: -99, missions: {}, done: {} });
const cast = () => alive().filter((a) => !a.departed && !a.exiled);

/** A host line goes to the chronicle and to the highlights (the TV narrator reads highlights). */
function hostSays(text, loc) { chron(`🎙 ${HOST}: «${text}»`, 'show'); highlight(`🎙 ${text}`, loc || (PLACES.fuoco ? PLACES.fuoco.loc : null), 'show'); }

/* ---------- challenges ---------- */
const CHALLENGES = [
  { name: 'la gara di pesca', stat: (a) => ((a.skills || []).includes('pescare') ? 1.6 : 1) * (0.5 + a.stats.en / 200), prize: 'fish', place: 'scogli', line: 'Chi porta più pesce a riva mangia stasera. Gli altri guardano.' },
  { name: 'la torre di legna', stat: (a) => strength(fighter(a.name)) / 10 + ((a.skills || []).includes('costruire ripari') ? 0.6 : 0), prize: 'fish', place: 'spiaggia', line: 'Costruite la torre più alta prima che cada. Il vento non fa favori.' },
  { name: 'la staffetta a nuoto', stat: (a) => (a.stats.hp / 100) * (a.stats.en / 100) * (a.age > 60 ? 0.6 : 1) * 2, prize: 'immunity', place: 'riva_sud', line: 'Fino alla boa e ritorno. Chi vince oggi non può essere nominato.' },
  { name: 'il gioco della memoria', stat: (a) => 0.6 + Math.random() * 0.4 + (a.age > 20 && a.age < 60 ? 0.3 : 0), prize: 'immunity', place: 'fuoco', line: 'Quindici oggetti, trenta secondi per guardarli, poi ditemi cosa manca.' },
  { name: 'la resistenza al sole', stat: (a) => (a.stats.hyd / 100) + (traitsOf(a).coraggio / 100), prize: 'fish', place: 'spiaggia', line: 'In piedi sotto il sole, una mano sul palo. Chi la stacca è fuori.' },
  { name: 'la caccia al tesoro', stat: (a) => 0.5 + Object.keys(a.map || {}).length / 20 + Math.random() * 0.4, prize: 'immunity', place: 'foresta', line: 'Ho nascosto una conchiglia dorata sull\'isola. Chi la trova è salvo.' },
];
function runChallenge() {
  const C = cast(); if (C.length < 2) return; const ch = pick(CHALLENGES); const loc = PLACES[ch.place] ? PLACES[ch.place].loc : PLACES.fuoco ? PLACES.fuoco.loc : null;
  const shuffled = C.slice().sort(() => Math.random() - 0.5); const half = Math.ceil(shuffled.length / 2); const teams = C.length >= 4 ? [shuffled.slice(0, half), shuffled.slice(half)] : shuffled.map((a) => [a]);
  const score = (team) => team.reduce((s, a) => s + ch.stat(a), 0) / Math.sqrt(team.length) * Math.exp(gauss() * 0.25);
  const ranked = teams.map((t) => ({ t, s: score(t) })).sort((x, y) => y.s - x.s); const win = ranked[0].t;
  hostSays(`Buongiorno naufraghi! Oggi: ${ch.name}. ${ch.line}${teams.length === 2 ? ` Squadre: ${teams[0].map((a) => a.name).join(', ')} contro ${teams[1].map((a) => a.name).join(', ')}.` : ''}`, loc);
  if (ch.prize === 'fish') win.forEach((a) => { a.inv.fish = (a.inv.fish || 0) + 2; });
  if (ch.prize === 'immunity') SH().immune = (win.length === 1 ? win[0] : win.slice().sort((x, y) => ch.stat(y) - ch.stat(x))[0]).name;
  C.forEach((a) => { const won = win.includes(a); a.stats.umore = clamp(a.stats.umore + (won ? 10 : -6)); remember(a, `alla prova di oggi (${ch.name}) ${won ? 'hai vinto' : 'hai perso'}${ch.prize === 'immunity' && SH().immune === a.name ? ': sei immune alla prossima nomination' : ch.prize === 'fish' && won ? ': due pesci a testa' : ''}`); });
  hostSays(`${win.length > 1 ? 'Vincono' : 'Vince'} ${win.map((a) => a.name).join(' e ')}!${ch.prize === 'immunity' ? ` ${SH().immune} ha l'immunità: stasera nessuno può nominarlo.` : ' Stasera si mangia pesce… solo da una parte del fuoco.'}`, loc);
  touchDrama(2);
}

/* ---------- council, audience vote, elimination ---------- */
/** Finalists wanted on the last day; the public vote for the winner opens at 9 and the verdict is at 21. */
const SHOW_FINALISTS = 3, FINAL_OPEN_H = 9;
/** Last day of the game, 0 when it has no end. */
const showLastDay = () => { const m = G.maxDays == null ? 20 : G.maxDays; return m || 0; };
/** True when one elimination every 3 days would not bring the cast down to the finalists before the last day: then the fire council meets every evening. */
function rushMode() { const L = showLastDay(); if (!L) return false; const need = cast().length - SHOW_FINALISTS - (SH().atRisk ? 1 : 0); return need > 0 && need > Math.floor((L - 1 - G.day) / SHOW_COUNCIL_EVERY); }
/** A council needs the next evening for the public verdict, so the last one is two days before the final. */
const councilDay = () => G.day > 1 && (!showLastDay() || G.day <= showLastDay() - 2) && (G.day % SHOW_COUNCIL_EVERY === 0 || rushMode());
function runCouncil() {
  const sh = SH(); const C = cast(); if (C.length <= SHOW_MIN_CAST) { finalOrWinner(); return; }
  const counts = {}; C.forEach((a) => { let n = a.nomination && byName(a.nomination.chi); if (!n || n === a || !n.alive || n.departed || n.name === sh.immune) n = C.filter((o) => o !== a && o.name !== sh.immune).sort((x, y) => view(a, x.name).score - view(a, y.name).score)[0];
    if (!n) return; counts[n.name] = (counts[n.name] || 0) + 1; sh.nominations[a.name] = { chi: n.name, perche: (a.nomination && a.nomination.perche) || '' }; });
  const top = Object.entries(counts).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([n]) => n); if (top.length < 2) return;
  sh.atRisk = { names: top, day: G.day, until: T() + 24 }; sh.publicVotes = {}; sh.immune = null;
  hostSays(`Il fuoco ha parlato. Con ${counts[top[0]]} nomination ${top[0]}, con ${counts[top[1]]} ${top[1]}: siete a rischio. Domani sera il pubblico decide chi resta.`);
  C.forEach((a) => { a.nomination = null; const who = sh.nominations[a.name]; remember(a, `al consiglio del fuoco hai nominato ${who ? who.chi : 'nessuno'}. A rischio: ${top.join(' e ')}`); });
  top.forEach((n) => { const x = byName(n); if (x) { x.stats.ansia = clamp((x.stats.ansia || 30) + 20); remember(x, 'sei a rischio eliminazione: domani il pubblico decide'); } }); touchDrama(3);
}
/** Special public choices besides saving one of the two: save both (nobody leaves) or save neither (both leave). */
const VOTE_BOTH = '__tutti', VOTE_NONE = '__nessuno';
function runElimination() {
  const sh = SH(); const r = sh.atRisk; if (!r) return; sh.atRisk = null; const [a, b] = r.names.map(byName); if (!a || !b) return;
  const v = (k) => sh.publicVotes[k] || 0; const va = v(a.name), vb = v(b.name), vAll = v(VOTE_BOTH), vNone = v(VOTE_NONE); const tot = va + vb + vAll + vNone;
  let choice;
  if (tot > 0) choice = [[a.name, va], [b.name, vb], [VOTE_BOTH, vAll], [VOTE_NONE, vNone]].sort((x, y) => y[1] - x[1])[0][0]; /* ties: the order above wins (a, b, both, none) */
  else { const fame = (x) => cast().reduce((s2, o) => s2 + (o === x ? 0 : view(o, x.name).score), 0); choice = fame(a) + Math.random() * 20 >= fame(b) + Math.random() * 20 ? a.name : b.name; }
  const tally = tot > 0 ? `Il pubblico ha votato: ${va} per ${a.name}, ${vb} per ${b.name}${vAll ? `, ${vAll} per salvarli tutti e due` : ''}${vNone ? `, ${vNone} per non salvarne nessuno` : ''}.` : 'Il pubblico ha deciso.';
  sh.publicVotes = {};
  if (choice === VOTE_BOTH) {
    sh.eliminated.push({ name: null, day: G.day, votes: [va, vb, vAll, vNone], saved: [a.name, b.name] });
    hostSays(`${tally} Colpo di scena: restate tutti e due sull'isola! Stasera la barca riparte vuota.`);
    [a, b].forEach((x) => { remember(x, 'il pubblico ti ha salvato: restate tutti e due'); x.stats.umore = clamp(x.stats.umore + 15); });
    cast().forEach((o) => { if (o !== a && o !== b) remember(o, `il pubblico ha salvato sia ${a.name} sia ${b.name}: nessuno lascia l'isola`); }); touchDrama(4); return;
  }
  const outs = choice === VOTE_NONE ? [a, b] : [choice === a.name ? b : a]; const saved = choice === VOTE_NONE ? null : (choice === a.name ? a : b);
  outs.forEach((out) => sh.eliminated.push({ name: out.name, day: G.day, votes: [va, vb, vAll, vNone] }));
  hostSays(choice === VOTE_NONE ? `${tally} Nessuno dei due si salva: ${a.name} e ${b.name}… la barca vi aspetta.` : `${tally} ${saved.name}, resti sull'isola. ${outs[0].name}… la barca ti aspetta.`);
  if (saved) { remember(saved, 'il pubblico ti ha salvato'); saved.stats.umore = clamp(saved.stats.umore + 15); }
  applyOps([{ tipo: 'aggiungi_oggetto', nome: 'barca della produzione', descrizione: 'una barca bianca a motore con il logo del programma', luogo: 'spiaggia', trasportabile: false, forma: [{ f: 'box', d: [1.4, 0.5, 3.6], p: [0, 0.25, 0], c: '#f2f2f2' }, { f: 'box', d: [1, 0.6, 1], p: [0, 0.8, -0.6], c: '#2a4a8a' }] }].concat(outs.map((out) => ({ tipo: 'partenza', chi: out.name, mezzo: 'barca della produzione', verso: 'mare', descrizione: 'saluta gli altri dalla barca' }))), 'programma');
  cast().forEach((o) => { if (!outs.includes(o)) remember(o, `${outs.map((x) => x.name).join(' e ')} ${outs.length > 1 ? 'sono stati eliminati' : 'è stato eliminato'} dal pubblico e ${outs.length > 1 ? 'hanno lasciato' : 'ha lasciato'} l'isola`); }); touchDrama(4);
}
function finalOrWinner() { const sh = SH(); const C = cast(); if (sh.winner || C.length > 1 || !C.length) return; sh.winner = C[0].name; hostSays(`È finita. Dopo ${G.day} giorni, l'ultimo naufrago rimasto è ${C[0].name}. Hai vinto l'isola!`); }

/* ---------- confessional ---------- */
async function runConfessionals() {
  const sh = SH(); const C = cast().sort((x, y) => (x.lastConfessDay || 0) - (y.lastConfessDay || 0)).slice(0, SHOW_CONFESS_PER_NIGHT);
  for (const a of C) {
    a.lastConfessDay = G.day; const views = Object.entries(a.views || {}).filter(([n]) => byName(n) && byName(n).alive).map(([n, v]) => `${n}: ${v.score > 0 ? 'ti fidi' : 'diffidi'} (${v.tags.join(', ')})`).join('; ');
    try {
      const out = await ask('confessionale', `CONFESSIONALE. Sei ${a.name} (${a.persona || ''}), concorrente di un reality di sopravvivenza su un'isola: è notte e sei da solo davanti alla telecamera del confessionale. Il pubblico ti vede, i compagni no.
Ricordi recenti: ${(a.memory || []).slice(-10).join(' | ')}
Cosa pensi degli altri: ${views || 'ancora niente di preciso'}
${a.secret ? 'Il tuo segreto: ' + a.secret : ''}${sh.missions[a.name] ? '\nLa tua missione segreta: ' + sh.missions[a.name] : ''}
Parla alla telecamera come una persona vera in un reality: sincero, di parte, magari cattivo o commosso; una confidenza, un sospetto, un piano, una frecciata. 1-3 frasi, niente di già detto. Sull'isola non ci sono telefoni: niente numeri da chiamare. Rispondi SOLO JSON: {"frase":"..."}`);
      const f = out && dropSaidSentences(a, String(out.frase || '').trim()); if (!f) continue; /* same filter as speech: no phone calls on the island, no repeated sentences */
      const c = { name: a.name, day: G.day, text: f.slice(0, 280) }; sh.confessions.push(c); sh.confessions = sh.confessions.slice(-40);
      chron(`📼 Confessionale — ${a.name}: «${c.text}»`, 'confessional'); highlight(`📼 ${a.name}: ${c.text}`, a.pos, 'confessional');
    } catch (e) { console.error(e); }
  }
}

/* ---------- showrunner ---------- */
function touchDrama(n) { SH().lastDrama = T(); SH().drama = (SH().drama || 0) + n; }
const TWISTS = [
  { k: 'lettera', run: () => { const a = pick(cast()); if (!a) return; hostSays(`${a.name}, è arrivata una lettera da casa. Puoi leggerla… ma solo se qualcuno rinuncia alla sua cena per te.`); remember(a, 'la produzione ha una lettera da casa per te: potrai leggerla solo se qualcuno rinuncia alla sua cena'); cast().forEach((o) => { if (o !== a) remember(o, `c'è una lettera da casa per ${a.name}: la leggerà solo se qualcuno rinuncia alla cena per lei/lui`); }); } },
  { k: 'missione', run: () => { const a = pick(cast()); const t = pick(cast().filter((o) => o !== a)); if (!a || !t) return; const m = pick([`convinci almeno due persone a nominare ${t.name} senza che capiscano che è un piano`, `fatti dare del cibo da ${t.name} entro domani sera senza chiederlo direttamente`, `fai credere a tutti di aver visto qualcosa di strano nella foresta`, `diventa il capo riconosciuto entro due giorni`]); SH().missions[a.name] = m; remember(a, `BUSTA SEGRETA della produzione, solo per te: ${m}. Se ci riesci avrai l'immunità`); hostSays('Stanotte una busta segreta è stata consegnata a uno di voi. Non vi dico a chi.'); } },
  { k: 'prova', run: () => { hostSays('Prova a sorpresa! Fermate tutto quello che state facendo.'); runChallenge(); } },
  { k: 'ospite', run: () => { hostSays('Stanotte qualcuno di nuovo è sbarcato sull\'isola. Trattatelo bene… o forse no.'); godText('Arriva sull\'isola un nuovo concorrente a sorpresa, una persona con un carattere forte e un segreto, mandata dalla produzione per mettere zizzania').catch(() => null); } },
  { k: 'razzia', run: () => { const W = G.world; W.woodPile = Math.floor((W.woodPile || 0) / 2); cast().forEach((a) => { a.inv.fish = 0; }); hostSays('La produzione ha sequestrato metà della legna e tutto il pesce. Le regole del gioco cambiano: arrangiatevi.'); } },
];
function showrunnerHour() {
  const sh = SH(); const recent = G.chronicle.slice(-30).filter((c) => (G.day - c.day) * 24 + (G.h - c.h) < 6 && /⚔️|⚖|📜|👑|💞|🤥|👀|😱|🕯|🔁|🤝/.test(c.text)).length; if (recent) touchDrama(recent * 0.2);
  if (T() - sh.lastDrama > DRAMA_IDLE_HOURS && T() - sh.lastTwist > TWIST_GAP_HOURS && G.h > 8 && G.h < 22) { sh.lastTwist = T(); const tw = pick(TWISTS.filter((x) => x.k !== sh.lastTwistK)); sh.lastTwistK = tw.k; tw.run(); touchDrama(3); }
}

/* ---------- schedule and prompt ---------- */
/** Every game hour while the show is on. */
function showHour() {
  const sh = SH(); if (!sh.on || G.ended) return; const key = (n) => `${G.day}:${n}`; const h = Math.floor(G.h);
  /* the host opens the programme the first hour it is on air, so the welcome never follows the first challenge */
  if (!sh.greeted) { sh.greeted = true; hostSays(`Benvenuti sull'isola! ${cast().length} naufraghi, telecamere ovunque, e solo uno resterà fino alla fine. Ogni ${SHOW_COUNCIL_EVERY} giorni, al consiglio del fuoco, vi nominerete a vicenda. Poi deciderà il pubblico.`); }
  if (h === SHOW_CHALLENGE_H && !sh.done[key('prova')]) { sh.done[key('prova')] = 1; runChallenge(); }
  if (h === SHOW_COUNCIL_H && !sh.done[key('cons')]) { sh.done[key('cons')] = 1;
    if (sh.finale && !sh.winner && G.day >= sh.finale.day) resolveFinal();
    else { if (sh.atRisk && T() >= sh.atRisk.until - 0.5) runElimination(); if (councilDay() && !sh.atRisk && (G.day % SHOW_COUNCIL_EVERY === 0 || rushMode())) { if (rushMode() && !sh.rushSaid) { sh.rushSaid = true; hostSays(`Il tempo stringe: da stasera il consiglio del fuoco si riunisce ogni sera. Alla finale, il giorno ${showLastDay()}, arriveranno in ${SHOW_FINALISTS}.`); } runCouncil(); } } }
  if (showLastDay() && G.day === showLastDay() && h >= FINAL_OPEN_H && !sh.finale && !sh.winner && cast().length >= 2) openFinal();
  if (h === SHOW_CONFESS_H && !sh.done[key('conf')]) { sh.done[key('conf')] = 1; runConfessionals(); }
  finalOrWinner(); showrunnerHour();
}
/** The final: the people still on the island become finalists, make one last appeal, and the public chooses the winner by 21. */
async function openFinal() {
  const sh = SH(); sh.atRisk = null; sh.publicVotes = {}; const C = cast(); sh.finale = { day: G.day, names: C.map((a) => a.name), votes: {}, appeals: {} };
  hostSays(`È il giorno della finale! ${C.map((a) => a.name).join(', ')}: siete i finalisti. Stasera alle ${SHOW_COUNCIL_H} il pubblico sceglie chi vince l'isola.`);
  C.forEach((a) => { remember(a, 'sei in finale: stasera il pubblico sceglie il vincitore'); a.stats.ansia = clamp((a.stats.ansia || 30) + 10); }); touchDrama(5);
  for (const a of C) { try { const out = await ask('confessionale', `CONFESSIONALE DELLA FINALE DEL REALITY. Sei ${a.name} (${a.persona || ''}), finalista. Ricordi: ${(a.memory || []).slice(-8).join(' | ')}\nFai il tuo ultimo appello al pubblico, guardando la telecamera: perché dovresti vincere tu? 1-2 frasi, sincere e nel tuo stile. Sull'isola non ci sono telefoni. Rispondi SOLO JSON: {"frase":"..."}`);
    const f = out && dropSaidSentences(a, String(out.frase || '').trim()); if (!f) continue; sh.finale.appeals[a.name] = f.slice(0, 240);
    chron(`📼 Appello finale — ${a.name}: «${f.slice(0, 240)}»`, 'confessional'); highlight(`📼 ${a.name}: ${f.slice(0, 240)}`, a.pos, 'confessional'); } catch (e) { console.error(e); } }
}
function resolveFinal() {
  const sh = SH(); const F = sh.finale; const C = F.names.map(byName).filter((a) => a && a.alive && !a.departed); if (!C.length) return;
  const fame = (x) => cast().reduce((s2, o) => s2 + (o === x ? 0 : view(o, x.name).score), 0);
  const tot = C.reduce((n, a) => n + (F.votes[a.name] || 0), 0);
  const ranked = C.slice().sort((x, y) => (F.votes[y.name] || 0) - (F.votes[x.name] || 0) || fame(y) - fame(x)); /* no votes: the island's opinion decides */
  sh.winner = ranked[0].name; sh.ranking = ranked.map((a, i) => ({ pos: i + 1, name: a.name, votes: F.votes[a.name] || 0 }));
  hostSays(`${tot ? `Il pubblico ha votato: ${ranked.filter((a) => F.votes[a.name]).map((a) => `${F.votes[a.name]} per ${a.name}`).join(', ')}.` : 'Il pubblico ha deciso.'} Dopo ${G.day} giorni, il vincitore dell'isola è… ${ranked[0].name}!${ranked[1] ? ` Secondo posto per ${ranked[1].name}${ranked[2] ? `, terzo per ${ranked[2].name}` : ''}.` : ''}`);
  ranked.forEach((a, i) => remember(a, i === 0 ? 'hai vinto il reality: il pubblico ha scelto te' : `sei arrivato ${i + 1}° nella finale del reality`)); ranked[0].stats.umore = clamp(ranked[0].stats.umore + 30);
  highlight(`🏆 ${ranked[0].name} vince l'isola`, ranked[0].pos, 'show'); touchDrama(6);
}
/** What every contestant knows about the programme, for the decision prompt. */
function showText(a) {
  const sh = SH(); if (!sh.on) return ''; const L = ['Sei concorrente di un reality di sopravvivenza: telecamere ovunque (anche di notte), il pubblico guarda tutto e vota. Vince chi resta per ultimo sull\'isola. Puoi giocare pulito o sporco, allearti, tradire, conquistare il pubblico: decidi tu che concorrente essere.'];
  L.push(`Ogni mattina alle ${SHOW_CHALLENGE_H} c'è una prova con un premio. Ogni ${SHOW_COUNCIL_EVERY} giorni alle ${SHOW_COUNCIL_H} c'è il consiglio del fuoco: tutti nominano qualcuno; i due più nominati sono a rischio e il pubblico ne salva uno.`);
  if (councilDay() && !sh.atRisk && G.h < SHOW_COUNCIL_H) L.push(`STASERA C'È IL CONSIGLIO DEL FUOCO: indica chi nomini con "nomino":{"chi":"nome","perche":"..."} dentro "sociale".`);
  if (sh.atRisk) L.push(`A rischio eliminazione: ${sh.atRisk.names.join(' e ')}. Domani sera alle ${SHOW_COUNCIL_H} il pubblico decide.`);
  if (sh.immune) L.push(`${sh.immune === a.name ? 'Tu hai' : sh.immune + ' ha'} l'immunità per la prossima nomination.`);
  if (sh.missions[a.name]) L.push(`LA TUA MISSIONE SEGRETA: ${sh.missions[a.name]}`);
  if (sh.eliminated.some((e) => e.name)) L.push(`Eliminati finora: ${sh.eliminated.filter((e) => e.name).map((e) => e.name).join(', ')}.`);
  if (sh.finale && !sh.winner) L.push(`OGGI È LA FINALE: i finalisti sono ${sh.finale.names.join(', ')}. Stasera alle ${SHOW_COUNCIL_H} il pubblico sceglie il vincitore: ogni gesto di oggi conta.`);
  else if (showLastDay() && !sh.winner) L.push(`La finale è il giorno ${showLastDay()}: ci arriveranno in ${SHOW_FINALISTS}.${rushMode() ? ' Il tempo stringe: il consiglio del fuoco si riunisce ogni sera.' : ''}`);
  if (sh.winner) L.push(`Il reality è finito: ha vinto ${sh.winner}.`);
  return `IL PROGRAMMA\n${L.join('\n')}\n\n`;
}
/** Decision hook: a nomination given in "sociale". */
function showApply(a, so) { if (so && so.nomino && so.nomino.chi && byName(String(so.nomino.chi))) a.nomination = { chi: byName(String(so.nomino.chi)).name, perche: String(so.nomino.perche || '').slice(0, 140) }; }
/** Audience vote from the page (buttons) or, later, from a stream chat. */
function publicVote(name) { const sh = SH(); if (sh.finale && !sh.winner) { if (!sh.finale.names.includes(name)) return false; sh.finale.votes[name] = (sh.finale.votes[name] || 0) + 1; return true; }
  if (!sh.atRisk || !(sh.atRisk.names.includes(name) || name === VOTE_BOTH || name === VOTE_NONE)) return false; sh.publicVotes[name] = (sh.publicVotes[name] || 0) + 1; return true; }
