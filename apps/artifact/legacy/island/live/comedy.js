/* ---------- comedy and production games ----------
 * Responsibility: funny moments that happen on their own (slapstick, animal pranks, overheard words that arrive
 * distorted, pranks between characters, night embarrassments, a talent night by the fire) and the observer's
 * production tools (challenges with prizes and penalties, anonymous notes, polls, packages, stars and lemons, bets).
 * Boundaries: the code decides only small physical outcomes and keeps the score; how characters react is always
 * left to their own minds (they remember what happened and are interrupted when it concerns them).
 */

/** Chance that a finished action ends in a harmless gaffe, per action; doubled when exhausted, x1.5 for show-offs. */
const GAFFE_CHANCE = 0.06;
/** Most gaffes per game day for the whole island, so they stay a surprise and not a routine. */
const GAFFE_DAY_MAX = 4;
/** Chance per game hour of an animal prank, and minimum game hours between two pranks. */
const PRANK_CHANCE = 0.14, PRANK_GAP_H = 6;
/** Distance band (map units) in which a line is heard only in part, chance it arrives distorted, most per day. */
const MISHEAR_NEAR = 8, MISHEAR_FAR = 16, MISHEAR_CHANCE = 0.3, MISHEAR_DAY_MAX = 3;
/** Night embarrassments: chance per sleeper per night of snoring loudly and of talking in their sleep. */
const SNORE_CHANCE = 0.2, SLEEPTALK_CHANCE = 0.08;
/** Talent night by the fire: every N days at this hour, with at most this many performers (one light call each). */
const TALENT_EVERY_DAYS = 2, TALENT_HOUR = 22, TALENT_MAX = 3;
/** Stars and lemons: at most one of each kind per person per game day. */
const REWARD_PER_DAY = 1;
/** Points won by a correct bet. */
const BET_POINTS = 10;

/** Function words never swapped, so the distortion lands on words that carry meaning. */
const MISHEAR_SKIP = /^(della|dello|delle|degli|dalla|dalle|dagli|nella|nelle|negli|sulla|sulle|sugli|quando|perché|perche|questo|questa|quello|quella|anche|ancora|sempre|molto|tutti|tutte|siamo|abbiamo|avete|sono|dobbiamo|potete|insieme|allora|adesso|domani|stasera)$/i;
const COMIC_WORDS = ['pinguino', 'mutande', 'polpetta', 'fisarmonica', 'cammello', 'budino', 'parrucca', 'ombrello', 'salame', 'tromba', 'canguro', 'ciabatta', 'lasagna', 'tricheco', 'mozzarella', 'cornamusa'];
const cmPick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const CM = () => G.world.comedy || (G.world.comedy = { day: 0, gaffes: 0, mishears: 0, lastPrank: -99, talentDay: 0, rewards: {}, challenge: null, bets: [], points: 0, polls: [] });
const cmDay = () => { const c = CM(); if (c.day !== G.day) { c.day = G.day; c.gaffes = 0; c.mishears = 0; } return c; };
const showOff = (a) => /vanitos|presuntuos|spavald|sbruffon|arrogant|egocentr|narcis|sicur di sé/i.test(`${a.persona || ''}`);
const joker = (a) => /burlon|scherz|simpatic|comic|buffon|ironic|allegr|giocherell|clown|attor/i.test(`${a.persona || ''}`);
const touchy = (a) => /permalos|suscettibil|orgoglios|serios|rigid|severo|nervos|irascibil/i.test(`${a.persona || ''}`);
const witnesses = (a, r) => alive().filter((o) => o !== a && !o.asleep && !o.departed && dist(o.pos, a.pos) < (r || 10));

/** Animation keys to the words that funGesture recognises. */
const GESTURE_WORD = { slump: 'si dispera', scratch: 'si gratta', fists: 'impreca', jump: 'salta', shrug: 'scrolla le spalle', laugh: 'ride', dance: 'balla' };
/** Shows a funny moment: chronicle and highlight, a gesture for the protagonist, witnesses laugh and remember it. */
function comicMoment(a, text, gesture, opts) {
  const o = opts || {}; chron(`😂 ${text}`, 'event'); if (gesture) funGesture(a, GESTURE_WORD[gesture] || gesture);
  const seen = witnesses(a); seen.forEach((w) => { w.stats.umore = clamp(w.stats.umore + 2); remember(w, `hai visto la scena: ${text} Ti è scappato da ridere`); });
  a.stats.umore = clamp(a.stats.umore - (showOff(a) ? 4 : 2)); remember(a, `${o.self || text}${seen.length ? ` Ti hanno visto ${seen.map((w) => w.name).join(', ')}.` : ''}`);
  if (o.interrupt !== false) interrupt(a, o.reason || 'ti è appena successa una cosa buffa');
  return seen;
}

/* ---------- slapstick: a finished action sometimes goes comically wrong ---------- */
const GAFFES = [
  [/pesca/, (a) => (a.inv.fish > 0 ? [`${a.name} alza il pesce per farlo vedere a tutti… e gli scivola dalle mani dritto in acqua.`, () => { a.inv.fish--; }, 'slump'] : [`${a.name} lancia la lenza con un gesto teatrale e la aggancia ai propri pantaloni.`, null, 'scratch'])],
  [/taglia_legna|abbatti_palma/, (a) => [`l'attrezzo di ${a.name} resta incastrato nel tronco: tira, tira… e finisce seduto per terra.`, null, 'slump']],
  [/accendi_fuoco|alimenta_fuoco/, (a) => [`${a.name} accende la fiamma, si gira per vantarsene e una folata la spegne di colpo.`, null, 'fists']],
  [/bevi/, (a) => [`${a.name} si china a bere, perde l'equilibrio e finisce con la faccia nell'acqua.`, () => { a.wetUntil = T() + 1; }, 'shrug']],
  [/raccogli_cocco/, (a) => (a.inv.coconut > 0 ? [`il cocco di ${a.name} gli sfugge, rimbalza sulla sabbia e rotola fino in mare.`, () => { a.inv.coconut--; }, 'slump'] : [`${a.name} scuote la palma e una noce gli cade a un passo dal naso.`, null, 'jump'])],
  [/cucina|mangia/, (a) => [`${a.name} gira il pesce sulla brace con troppa energia e lo fa saltare tra la cenere.`, null, 'scratch']],
  [/costruisc|ripara|crea/, (a) => [`una tavola cade sul piede di ${a.name}, che saltella su una gamba sola imprecando.`, () => { a.stats.hp = clamp(a.stats.hp - 1); }, 'jump']],
  [/vai|esplora|segnale|sposta/, (a) => [`${a.name} inciampa in una radice e fa un capitombolo nella sabbia.`, null, 'slump']],
  [/gioca|gioca_pallone/, (a) => [`${a.name} calcia con convinzione, manca il pallone e cade di schiena.`, null, 'slump']],
];
/** Called when an action is finished; rarely turns it into a harmless gaffe. */
function comedyAfterAction(a, type) {
  const c = cmDay(); if (c.gaffes >= GAFFE_DAY_MAX || !a.alive || a.asleep) return;
  const p = GAFFE_CHANCE * (a.stats.en < 30 ? 2 : 1) * (showOff(a) ? 1.5 : 1); if (Math.random() >= p) return;
  const g = GAFFES.find(([re]) => re.test(type)); if (!g) return; const [text, fx, gest] = g[1](a);
  c.gaffes++; if (fx) fx(); comicMoment(a, text.charAt(0).toUpperCase() + text.slice(1), gest, { self: `figuraccia: ${text}` });
}

/* ---------- animal pranks ---------- */
function animalsHere() { const W = G.world; const out = ['gabbiano']; if (W.crabs || W.crabsNatural) out.push('granchio'); if (W.dog) out.push('cane');
  (W.custom || []).forEach((x) => { if (x.animal && /capr/.test(x.name)) out.push('capra'); if (x.animal && /scimmi/.test(x.name)) out.push('scimmia'); }); return [...new Set(out)]; }
const PRANKS = {
  gabbiano: (a) => (a.inv.fish > 0 ? [`un gabbiano piomba su ${a.name} e gli strappa il pesce dalle mani, poi se lo mangia in volo.`, () => { a.inv.fish--; }, 'fists'] : [`un gabbiano centra ${a.name} in pieno con un ricordino dal cielo.`, () => { a.dirtyUntil = T() + 6; }, 'slump']),
  granchio: (a) => [`un granchio pizzica l'alluce di ${a.name}, che salta su un piede solo strillando.`, () => { a.stats.hp = clamp(a.stats.hp - 1); }, 'jump'],
  cane: (a) => { const it = (a.inv.items || []).find((x) => !/radio|batteri|antenn|cavo|bottigli|medic|kit/i.test(x)); return [`il cane afferra ${it ? `«${it}»` : 'una scarpa'} di ${a.name} e scappa a sotterrarlo da qualche parte.`, () => { if (it) a.inv.items = a.inv.items.filter((x) => x !== it); a.lostToDog = it || 'una scarpa'; }, 'fists']; },
  capra: (a) => { const it = (a.inv.items || []).find((x) => /taccuin|carta|libr|foglio|mappa|lettera|biglietto/i.test(x)); return [it ? `la capra si avvicina a ${a.name} con aria innocente e si mangia «${it}».` : `la capra dà una testata nel sedere a ${a.name}, che vola in avanti.`, () => { if (it) a.inv.items = a.inv.items.filter((x) => x !== it); }, 'slump']; },
  scimmia: (a) => { const it = (a.inv.items || [])[0]; return [`una scimmia ruba ${it ? `«${it}»` : 'il cappello'} a ${a.name} e lo agita dall'alto di una palma.`, () => { if (it) a.inv.items = a.inv.items.slice(1); }, 'fists']; },
};
function animalPrankHour() {
  const c = CM(); if (T() - c.lastPrank < PRANK_GAP_H || Math.random() >= PRANK_CHANCE) return; const h = G.h % 24; if (h < 7 || h > 20) return;
  const victims = alive().filter((a) => !a.asleep && !a.departed && !a.thinking); if (!victims.length) return;
  const kind = cmPick(animalsHere()); const a = cmPick(victims); const [text, fx, gest] = PRANKS[kind](a); c.lastPrank = T(); if (fx) fx();
  comicMoment(a, text.charAt(0).toUpperCase() + text.slice(1), gest, { self: `ti è successo: ${text}`, reason: `un animale ti ha appena fatto un dispetto (${kind})` });
}

/* ---------- overheard words that arrive distorted ---------- */
/** Replaces one or two content words with a comic word: "ha detto che sei un genio" becomes "…sei un pinguino". */
function distort(text) {
  const words = String(text).split(/(\s+)/); const idx = words.map((w, i) => [w, i]).filter(([w]) => /^[a-zàèéìòù]{5,}[.,!?]*$/i.test(w) && !MISHEAR_SKIP.test(w.replace(/[.,!?]/g, '')) && !byName(w.replace(/[.,!?]/g, ''))).map(([, i]) => i);
  if (!idx.length) return null; const n = Math.min(idx.length, Math.random() < 0.4 ? 2 : 1);
  for (let k = 0; k < n; k++) { const i = idx.splice(Math.floor(Math.random() * idx.length), 1)[0]; const tail = (words[i].match(/[.,!?]+$/) || [''])[0]; const used = words.join(' '); words[i] = cmPick(COMIC_WORDS.filter((x) => !used.includes(x))) + tail; }
  return words.join('');
}
/** Called after a line is spoken: someone just out of earshot may catch a distorted version and believe it. */
function comedyOverhear(a, text) {
  const c = cmDay(); if (c.mishears >= MISHEAR_DAY_MAX) return;
  alive().forEach((o) => { if (o === a || o.asleep || o.departed || c.mishears >= MISHEAR_DAY_MAX) return; const d = dist(o.pos, a.pos); if (d < MISHEAR_NEAR || d >= MISHEAR_FAR || Math.random() >= MISHEAR_CHANCE) return;
    const wrong = distort(text); if (!wrong) return; c.mishears++;
    remember(o, `da lontano ti è sembrato di sentire ${a.name} dire: "${wrong}" (hai sentito solo a metà)`);
    chron(`👂 Da lontano ${o.name} capisce male ${a.name}: «${wrong}»`, 'event'); });
}

/* ---------- pranks and imitations between characters (an action they choose) ---------- */
/** Resolves {"azione":"scherzo","a":nome,"come":"..."}: the target and the onlookers react by temperament. */
function doPrank(a, p) {
  const o = byName(p.a || p.chi || ''); const how = String(p.come || p.descrizione || 'uno scherzo').slice(0, 160);
  if (!o || !o.alive || o === a) return `volevi fare uno scherzo (${how}) ma non c'era nessuno a cui farlo`;
  const caught = Math.random() < 0.25 + traitsOf(o).coraggio / 400; const seen = witnesses(a, 10).filter((w) => w !== o);
  seen.forEach((w) => { w.stats.umore = clamp(w.stats.umore + 3); remember(w, `hai visto ${a.name} fare uno scherzo a ${o.name}: ${how}`); });
  const offended = touchy(o) || ((o.views || {})[a.name] && o.views[a.name].score < -20);
  if (caught) { remember(o, `${a.name} ha provato a farti uno scherzo (${how}) ma te ne sei accorto in tempo`); chron(`🙈 ${a.name} prova a fare uno scherzo a ${o.name} (${how}), ma viene scoperto.`, 'event'); interrupt(o, `${a.name} ha provato a farti uno scherzo`); return `${o.name} si è accorto dello scherzo prima che riuscisse`; }
  if (offended) { o.stats.umore = clamp(o.stats.umore - 4); if (typeof judge === 'function') judge(o, a.name, -3, 'mi prende in giro'); }
  else { o.stats.umore = clamp(o.stats.umore + 2); a.stats.umore = clamp(a.stats.umore + 3); }
  remember(o, `${a.name} ti ha fatto uno scherzo: ${how}${seen.length ? ` davanti a ${seen.map((w) => w.name).join(', ')}` : ''}`);
  chron(`🤡 ${a.name} fa uno scherzo a ${o.name}: ${how}.`, 'event'); funGesture(a, 'ride'); interrupt(o, `${a.name} ti ha appena fatto uno scherzo`);
  return `lo scherzo a ${o.name} è riuscito${seen.length ? ' e gli altri hanno riso' : ''}`;
}

/* ---------- night embarrassments ---------- */
function nightHour() {
  const h = Math.floor(G.h % 24); const c = CM(); if (h !== 2 || c.nightDay === G.day) return; c.nightDay = G.day;
  const sleepers = alive().filter((a) => a.asleep && !a.departed);
  sleepers.forEach((a) => {
    if (Math.random() < SNORE_CHANCE * (a.stats.en < 40 ? 1.5 : 1)) { const near = sleepers.filter((o) => o !== a && dist(o.pos, a.pos) < 8); if (near.length) { near.forEach((o) => { o.stats.umore = clamp(o.stats.umore - 2); (o.morningNotes = o.morningNotes || []).push(`stanotte ${a.name} ha russato come un trattore e hai dormito male`); }); chron(`💤 ${a.name} russa così forte che ${near.map((o) => o.name).join(' e ')} non riesc${near.length > 1 ? 'ono' : 'e'} a dormire.`, 'event'); } }
    if (Math.random() < SLEEPTALK_CHANCE && (a.sleepTalkDay || -9) < G.day - 2) { a.sleepTalkDay = G.day; const bit = a.secret ? String(a.secret).split(/[.,;]/)[0].slice(0, 70) : `${cmPick(COMIC_WORDS)}… no… non il ${cmPick(COMIC_WORDS)}`;
      const ears = alive().filter((o) => o !== a && !o.departed && dist(o.pos, a.pos) < 8); ears.forEach((o) => (o.morningNotes = o.morningNotes || []).push(`stanotte ${a.name} parlava nel sonno: "${bit}…"`));
      chron(`🗣 ${a.name} parla nel sonno: «${bit}…»`, 'event'); (a.morningNotes = a.morningNotes || []).push(ears.length ? 'gli altri ti guardano in modo strano: forse stanotte hai parlato nel sonno' : 'ti svegli con la bocca secca, come se avessi parlato tutta la notte'); }
    if (a.noBlanket === G.day || a.noBlanket === G.day - 1) { a.noBlanket = null; a.stats.en = clamp(a.stats.en - 10); (a.morningNotes = a.morningNotes || []).push('hai dormito senza coperta per la penitenza: hai freddo e sei stanco'); }
  });
}

/* ---------- talent night by the fire ---------- */
async function talentNight() {
  const c = CM(); const near = (a) => !PLACES.fuoco || dist(a.pos, PLACES.fuoco.loc) < 30; const C = alive().filter((a) => !a.asleep && !a.departed && !a.thinking && near(a)); if (C.length < 2) return;
  c.talentDay = G.day; if (typeof hostSays === 'function') hostSays('Stasera intorno al fuoco: il talent dell\'isola! Chi sale sul palco di sabbia?');
  const acts = [];
  for (const a of C.sort(() => Math.random() - 0.5).slice(0, TALENT_MAX)) {
    try { const out = await ask('talento', `TALENT DEL FUOCO. Sei ${a.name} (${a.persona || ''}), naufrago in un reality su un'isola. Stasera intorno al fuoco ognuno fa un numero davanti agli altri. Ricordi recenti: ${(a.memory || []).slice(-6).join(' | ')}
Scegli un numero nel tuo stile: una barzelletta, una canzone inventata da te in quel momento (testo tuo, mai canzoni esistenti), un'imitazione di un compagno, un racconto dell'orrore, una poesia improvvisata, un trucco… Può venire bene o malissimo. 1-3 frasi o versi. Rispondi SOLO JSON: {"numero":"tipo di numero","esibizione":"cosa dici o canti"}`);
      const t = out && dropSaidSentences(a, String(out.esibizione || '').trim()); if (!t) continue;
      a.bubble = { kind: 'speech', text: t.slice(0, 240), to: null, until: performance.now() + 10000 }; funGesture(a, /canz|cant/i.test(out.numero || '') ? 'balla' : 'ride');
      chron(`🎤 Talent — ${a.name} (${String(out.numero || 'numero').slice(0, 40)}): «${t.slice(0, 240)}»`, 'event'); highlight(`🎤 ${a.name}: ${t.slice(0, 120)}`, a.pos, 'show');
      C.filter((o) => o !== a).forEach((o) => remember(o, `al talent del fuoco ${a.name} ha fatto ${out.numero || 'un numero'}: "${t.slice(0, 140)}"`)); acts.push(a);
    } catch (e) { console.error(e); }
  }
  if (!acts.length) return;
  /* the jury is the other contestants: affection for the performer and a bit of luck */
  const score = (a) => C.filter((o) => o !== a).reduce((s, o) => s + 5 + (((o.views || {})[a.name] || {}).score || 0) / 25 + Math.random() * 4, 0);
  const win = acts.map((a) => [a, score(a)]).sort((x, y) => y[1] - x[1])[0][0];
  C.forEach((o) => { o.stats.umore = clamp(o.stats.umore + 3); }); win.stats.umore = clamp(win.stats.umore + 8); remember(win, 'hai vinto il talent del fuoco: gli altri ti hanno applaudito');
  C.filter((o) => o !== win).forEach((o) => remember(o, `il talent del fuoco l'ha vinto ${win.name}`));
  if (typeof hostSays === 'function') hostSays(`La giuria dei naufraghi ha deciso: il talent di stasera lo vince ${win.name}!`); else chron(`🏆 Il talent del fuoco lo vince ${win.name}.`, 'event');
}

/* ---------- production tools (the observer) ---------- */
const PRIZES = { cibo: 'una cena abbondante (due pesci)', immunita: "l'immunità al prossimo consiglio", comfort: 'una notte comoda e una coperta in più', lettera: 'una lettera da casa' };
const PENALTIES = { balla: 'ballare da solo davanti a tutti', cucina: 'cucinare per tutti', coperta: 'dormire stanotte senza coperta', sincero: 'dire a ognuno una cosa sincera su di lui' };
function prodHost(text) { if (typeof hostSays === 'function') hostSays(text); else chron(`🎙 ${text}`, 'show'); }
function giveRewardKind(a, kind) {
  if (!a) return;
  if (kind === 'cibo') { a.inv.fish = (a.inv.fish || 0) + 2; a.stats.sat = clamp(a.stats.sat + 20); }
  if (kind === 'immunita' && typeof SH === 'function') SH().immune = a.name;
  if (kind === 'comfort') { a.stats.en = clamp(a.stats.en + 25); a.stats.umore = clamp(a.stats.umore + 8); }
  if (kind === 'lettera') { a.stats.umore = clamp(a.stats.umore + 15); a.stats.mente = clamp(a.stats.mente + 8); }
  remember(a, `hai vinto il premio della produzione: ${PRIZES[kind] || kind}`);
}
/** Applies a penalty: an action the character must perform, or a condition (cold night, sincerity round). */
function penalty(name, kind) {
  const a = byName(name); if (!a || !a.alive) return false; const what = PENALTIES[kind] || String(kind);
  remember(a, `penitenza della produzione: devi ${what}`);
  if (kind === 'balla') { applyOps([{ tipo: 'ordina_azione', nome: a.name, azione: { azione: 'altro', descrizione: 'balla da solo davanti a tutti, come penitenza del reality', ore: 0.3 } }], '🎭 penitenza'); funGesture(a, 'balla'); }
  else if (kind === 'cucina') applyOps([{ tipo: 'ordina_azione', nome: a.name, azione: { azione: 'altro', descrizione: 'cucina per tutti al fuoco, come penitenza del reality', luogo: 'fuoco', ore: 1 } }], '🎭 penitenza');
  else if (kind === 'coperta') a.noBlanket = G.day;
  else if (kind === 'sincero') a.mustSincere = T() + 8;
  chron(`🎭 Penitenza per ${a.name}: ${what}.`, 'show'); return true;
}
function startChallenge(text, prize, pen, hours) {
  const c = CM(); const h = clamp(Number(hours) || 3, 0.5, 24); c.challenge = { text: String(text).slice(0, 240), prize: prize || 'cibo', penalty: pen || 'balla', from: T(), to: T() + h };
  prodHost(`Sfida della produzione: ${c.challenge.text}! Tempo fino alle ${fmtH(c.challenge.to)}. Premio: ${PRIZES[c.challenge.prize] || c.challenge.prize}. Chi va peggio: ${PENALTIES[c.challenge.penalty] || c.challenge.penalty}.`);
  alive().forEach((a) => { if (!a.departed) { remember(a, `la produzione lancia una sfida: ${c.challenge.text} (entro le ${fmtH(c.challenge.to)})`); interrupt(a, 'la produzione ha lanciato una sfida'); } });
  return c.challenge;
}
async function judgeChallenge() {
  const c = CM(); const ch = c.challenge; if (!ch || T() < ch.to || ch.judging) return; ch.judging = true;
  const names = alive().filter((a) => !a.departed).map((a) => a.name); const log = G.chronicle.filter((x) => (x.day - 1) * 24 + x.h >= ch.from).map((x) => x.text).slice(-60).join('\n');
  let win = null, lose = null, why = '';
  if (SAMPLE) { try { const out = await ask('giudice', `Sei il giudice di una sfida in un reality su un'isola. Sfida: "${ch.text}". Concorrenti: ${names.join(', ')}.
Cronaca del periodo della sfida:\n${log || '(niente di rilevante)'}\nChi ha fatto meglio e chi peggio, secondo la cronaca? Se nessuno ha partecipato davvero, scegli comunque in modo giusto e spiega. Rispondi SOLO JSON: {"vincitore":"nome","peggiore":"nome","motivo":"una frase"}`);
    win = byName(String((out && out.vincitore) || '')); lose = byName(String((out && out.peggiore) || '')); why = String((out && out.motivo) || '').slice(0, 200); } catch (e) { console.error(e); } }
  const live = alive().filter((a) => !a.departed); if (!win) win = cmPick(live); if (!lose || lose === win) lose = cmPick(live.filter((a) => a !== win)) || null;
  c.challenge = null; giveRewardKind(win, ch.prize); prodHost(`Sfida finita: vince ${win.name}${why ? ` (${why})` : ''}!${lose ? ` Per ${lose.name} c'è la penitenza.` : ''}`);
  if (lose) penalty(lose.name, ch.penalty);
}
/** An anonymous note found by a character: they do not know it comes from the observer. */
function anonNote(name, text) { const a = byName(name); if (!a || !a.alive || !text) return false; const t = String(text).slice(0, 240);
  remember(a, `trovi un biglietto anonimo con scritto: «${t}». Non sai chi l'abbia scritto`); witnesses(a, 8).forEach((o) => remember(o, `hai visto ${a.name} trovare e leggere un biglietto`));
  G.interventions.push({ day: G.day, h: G.h, text: `✉️ biglietto anonimo a ${a.name}: «${t}»`, done: ['biglietto consegnato'] }); chron(`✉️ ${a.name} trova un biglietto anonimo: «${t}»`, 'god'); interrupt(a, 'hai trovato un biglietto anonimo'); return true; }
/** The audience's quick poll: the host reads the result and everyone knows it. */
function quickPoll(question, name) { const a = byName(name); if (!a || !question) return false; const q = String(question).slice(0, 160); CM().polls.push({ day: G.day, q, name: a.name });
  prodHost(`Sondaggio del pubblico — ${q} Il pubblico ha scelto: ${a.name}!`); a.stats.umore = clamp(a.stats.umore + 5);
  alive().forEach((o) => { if (!o.departed) remember(o, `sondaggio del pubblico «${q}»: il pubblico ha scelto ${o === a ? 'te' : a.name}`); }); return true; }
/** A package from the production: the interpreter draws the object, the host announces it. */
function prodPackage(what) { const w = String(what || '').slice(0, 160); if (!w) return Promise.resolve(null); prodHost(`È arrivato un pacco dalla produzione. Dentro c'è… ${w}. Fatene buon uso!`);
  return godText(`La produzione del reality lascia al campo vicino al fuoco un pacco aperto: dentro c'è ${w}. Tutti lo vedono e possono usarlo.`); }
/** Stars and lemons: a small reward or a small nuisance from the production, once per day per person and kind. */
function reward(name, kind) { const a = byName(name); if (!a || !a.alive) return false; const c = CM(); const key = `${G.day}:${a.name}:${kind}`; if ((c.rewards[key] || 0) >= REWARD_PER_DAY) return false; c.rewards[key] = 1;
  Object.keys(c.rewards).forEach((k) => { if (+k.split(':')[0] < G.day - 1) delete c.rewards[k]; });
  if (kind === 'star') { a.stats.sat = clamp(a.stats.sat + 15); a.stats.umore = clamp(a.stats.umore + 10); remember(a, 'la produzione ti manda una stella ⭐: oggi le sei piaciuto (un po\' di cibo e morale)'); chron(`⭐ La produzione premia ${a.name} con una stella.`, 'show'); witnesses(a, 12).forEach((o) => remember(o, `la produzione ha dato una stella a ${a.name}`)); }
  else { a.stats.umore = clamp(a.stats.umore - 8); remember(a, 'la produzione ti manda un limone 🍋: oggi non le sei piaciuto'); chron(`🍋 La produzione manda un limone a ${a.name}.`, 'show'); witnesses(a, 12).forEach((o) => remember(o, `la produzione ha mandato un limone a ${a.name}`)); }
  return true; }
/** A bet of the observer on something that may happen within some hours; judged on the chronicle at the deadline. */
function placeBet(text, yes, hours) { const c = CM(); const b = { id: Date.now(), text: String(text).slice(0, 200), yes: yes !== false, from: T(), to: T() + clamp(Number(hours) || 6, 1, 72), done: false }; c.bets.push(b); c.bets = c.bets.slice(-20); return b; }
async function judgeBets() {
  const c = CM(); for (const b of c.bets.filter((x) => !x.done && !x.judging && T() >= x.to)) {
    b.judging = true; let happened = null;
    const log = G.chronicle.filter((x) => (x.day - 1) * 24 + x.h >= b.from && (x.day - 1) * 24 + x.h <= b.to).map((x) => x.text).slice(-80).join('\n');
    if (SAMPLE) { try { const out = await ask('giudice', `Una scommessa su un reality: "${b.text}". Cronaca del periodo:\n${log || '(niente)'}\nSecondo la cronaca è successo? Rispondi SOLO JSON: {"successo":true|false,"perche":"una frase"}`); if (out && typeof out.successo === 'boolean') { happened = out.successo; b.why = String(out.perche || '').slice(0, 160); } } catch (e) { console.error(e); } }
    b.done = true; b.judging = false; if (happened == null) { b.result = 'non giudicabile'; continue; }
    b.won = happened === b.yes; if (b.won) c.points += BET_POINTS; b.result = b.won ? `vinta (+${BET_POINTS})` : 'persa';
    chron(`🎲 Scommessa «${b.text}» (${b.yes ? 'sì' : 'no'}): ${b.result}${b.why ? ` — ${b.why}` : ''}.`, 'god');
  }
}

/* ---------- prompt and hourly tick ---------- */
/** Lines added to a character's prompt: open challenge, penalty in progress, invitation to joke for jokers. */
function comedyText(a) {
  const c = CM(); const L = [];
  if (c.challenge) L.push(`SFIDA DELLA PRODUZIONE in corso fino alle ${fmtH(c.challenge.to)}: ${c.challenge.text}. Premio: ${PRIZES[c.challenge.prize] || c.challenge.prize}; a chi va peggio una penitenza (${PENALTIES[c.challenge.penalty] || c.challenge.penalty}). Partecipare o no lo decidi tu.`);
  if (a.mustSincere && a.mustSincere > T()) L.push('PENITENZA: devi dire a ognuno una cosa sincera su di lui (con "parla" a tutti).'); else if (a.mustSincere) a.mustSincere = null;
  L.push(`Per fare uno scherzo o un'imitazione a qualcuno: {"azione":"scherzo","a":"nome","come":"cosa fai"}${joker(a) ? ' — ti piace scherzare, quando il momento lo permette' : ''}.`);
  return L.join('\n') + '\n';
}
function comedyHour() {
  if (!G || G.ended) return; animalPrankHour(); nightHour();
  const c = CM(); if (c.challenge && T() >= c.challenge.to) judgeChallenge().catch((e) => console.error(e));
  if (c.bets.some((b) => !b.done && T() >= b.to)) judgeBets().catch((e) => console.error(e));
  const showOn = typeof SH === 'function' && SH().on; const h = Math.floor(G.h % 24);
  if (showOn && SAMPLE && h === TALENT_HOUR && G.day - (c.talentDay || 0) >= TALENT_EVERY_DAYS && G.day > 1) talentNight().catch((e) => console.error(e));
}
