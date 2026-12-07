/* =================== mind: open problems, mental map, temperament =================== */
/*
 * Makes characters behave like people solving their own problems instead of picking from a menu:
 *  - open problems: needs the body feels (detected by code) plus problems the character names itself; every attempt and its
 *    result is remembered, so a failed idea leads to a different one;
 *  - mental map: what each person saw at each place and when, and what others told them (it can be outdated or wrong);
 *  - temperament: stable traits from the character sheet that decide HOW stress turns into action (sharing or hoarding,
 *    trusting or suspecting, facing danger or avoiding it, acting at once or freezing).
 * Pure game logic over the shared state G; no DOM. Called from engine.js (prompt, decision, action results, speech).
 */

/** Open problems kept per person, attempts kept per problem, game hours after which an untouched named problem is dropped. */
const MIND_MAX_PROBLEMS = 5, MIND_MAX_TRIES = 4, MIND_STALE_HOURS = 48;
/** Failed attempts after which the prompt asks for a really different idea. */
const MIND_RETHINK_AFTER = 2;
/** Places remembered with details in the prompt; game hours after which a memory of a place counts as old. */
const MIND_MAP_PLACES = 12, MIND_OLD_HOURS = 24;
/** Distance (m) at which a person notes what a place holds. */
const MIND_SEE_DIST = 7;

/* ---------- needs the body feels: each becomes an open problem while it lasts ---------- */
const NEEDS = [
  { key: 'sete', label: 'ho sete', on: (s) => s.hyd < 40, off: (s) => s.hyd > 60, acts: /bevi|raccogli_cocco|acqua|pioggia|cisterna/ },
  { key: 'fame', label: 'ho fame', on: (s) => s.sat < 40, off: (s) => s.sat > 60, acts: /mangia|raccogli_frutti|raccogli_cocco|pesca|granch|mollusch|uova|cucina|caccia|interagisci_animale|trappola/ },
  { key: 'freddo', label: 'ho freddo', on: (s) => (s.term == null ? 50 : s.term) < 30, off: (s) => (s.term == null ? 50 : s.term) > 40, acts: /fuoco|ripar|costruisci|copri|vestit|dormi/ },
  { key: 'caldo', label: 'soffro il caldo', on: (s) => (s.term == null ? 50 : s.term) > 74, off: (s) => (s.term == null ? 50 : s.term) < 62, acts: /ombra|ripar|bagno|nuot|riposa|bevi/ },
  { key: 'sfinito', label: 'sono sfinito', on: (s) => s.en < 22, off: (s) => s.en > 45, acts: /riposa|dormi/ },
  { key: 'dolore', label: 'sto male fisicamente, ho dolore', on: (s, a) => s.hp < 55 || a.sick > 0 || !!a.injury, off: (s, a) => s.hp > 70 && !(a.sick > 0) && !a.injury, acts: /cura|medic|riposa|erb|benda|lava|ferit/ },
  { key: 'sporco', label: 'sono sporco e mi sento male per questo', on: (s) => (s.igiene == null ? 80 : s.igiene) < 22, off: (s) => (s.igiene == null ? 80 : s.igiene) > 45, acts: /lava|bagno|nuot/ },
  { key: 'noia', label: 'mi annoio da morire', on: (s) => (s.noia || 0) > 65, off: (s) => (s.noia || 0) < 35, acts: /gioca|crea|esplora|scrivi|incidi|usa_oggetto/ },
  { key: 'ansia', label: 'sono in ansia e non riesco a calmarmi', on: (s) => (s.ansia || 0) > 65, off: (s) => (s.ansia || 0) < 35, acts: /riposa|scrivi|prega|osserva|segnale/ },
  { key: 'tristezza', label: 'sono giù, tutto mi sembra inutile', on: (s) => s.umore < 28, off: (s) => s.umore > 45, acts: /gioca|crea|scrivi/ },
];

/* ---------- temperament ---------- */
/** Keyword hints on a character sheet for each trait (0-100); the rest comes from a stable hash of the name. */
const TRAIT_HINTS = {
  coraggio: [/coragg|impavid|militar|soldat|avventur|temerar|spericolat|sportiv|pescator|marinai/, /pauros|timid|fragil|ansios|insicur|fobi/],
  fiducia: [/fiduc|ingenu|generos|cordial|socievol|altruist|religios/, /diffident|sospett|complott|paranoi|terrapiatt|cinic|riservat|solitari/],
  generosita: [/generos|altruist|madre|padre|maestr|medic|infermier|religios|gentil/, /egoist|avid|tirchi|manager|calcolat|opportunist|cinic/],
  impulsivita: [/impulsiv|irrequiet|istintiv|collerico|irascibil|studente|ragazz|giovan/, /calm|riflessiv|pazient|metodic|prudent|anzian|ingegner/],
  socievolezza: [/socievol|estrovers|chiacchier|allegr|influencer|simpatic|leader/, /introvers|taciturn|solitari|riservat|schiv/],
  ottimismo: [/ottimist|allegr|entusiast|sognator|positiv/, /pessimist|cinic|depress|malincon|cupo/],
};
const hash01 = (t, k) => { let h = 2166136261; for (const ch of `${t}#${k}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return ((h >>> 0) % 1000) / 1000; };
/** Stable traits of a person (computed once from the sheet, kept in a.traits). */
function traitsOf(a) {
  if (a.traits) return a.traits;
  const txt = `${a.persona || ''} ${a.kind || ''} ${a.role || ''} ${a.bio || ''}`.toLowerCase(); const T0 = {};
  Object.entries(TRAIT_HINTS).forEach(([k, [up, down]]) => { let v = 30 + hash01(a.name, k) * 40; if (up.test(txt)) v += 25; if (down.test(txt)) v -= 25; T0[k] = Math.round(clamp(v)); });
  a.traits = T0; return T0;
}

/* ---------- open problems ---------- */
const failRe = /\bnon (c'è|ci sono|hai|riesci|si|trovi|funziona)|finit|impossib|niente|spent|inutil|fallit|scappat|vuot|non è servito|nessun/i;
function problemList(a) { return a.problems || (a.problems = []); }
/** Adds or closes the problems that come from the body and mind, using thresholds with hysteresis. */
function syncNeeds(a) {
  const P = problemList(a); const s = a.stats;
  NEEDS.forEach((n) => { const cur = P.find((p) => p.key === n.key);
    if (!cur && n.on(s, a)) P.push({ key: n.key, what: n.label, since: T(), tries: [] });
    else if (cur && n.off(s, a)) { P.splice(P.indexOf(cur), 1); if (cur.tries.length) remember(a, `hai risolto (per ora): ${cur.what}`); } });
  for (let i = P.length - 1; i >= 0; i--) if (!P[i].key && T() - (P[i].touched || P[i].since) > MIND_STALE_HOURS) P.splice(i, 1);
  if (P.length > MIND_MAX_PROBLEMS) P.splice(0, P.length - MIND_MAX_PROBLEMS);
}
/** A problem the character names itself (a fight, a fear, a plan to escape): matched to an existing one by shared words. */
function focusProblem(a, text) {
  const t = String(text || '').trim().slice(0, 140); if (!t || /^(nessuno|null|niente)$/i.test(t)) { a.focus = null; return; }
  const P = problemList(a); let p = P.find((x) => overlap(x.what, t) >= 0.5) || NEEDS.map((n) => P.find((x) => x.key === n.key && new RegExp(n.key).test(t.toLowerCase()))).find(Boolean);
  if (!p) { p = { what: t, since: T(), tries: [] }; P.push(p); if (P.length > MIND_MAX_PROBLEMS) P.splice(P.findIndex((x) => !x.key), 1); }
  p.touched = T(); a.focus = p.what;
}
/** Records what an action did for the problem it was meant to solve (the named focus, or the need the action fits). */
function mindTry(a, type, p, res) {
  if (!res || type === 'parla' || type === 'vai') return; const P = problemList(a); const label = `${type}${p && (p.cosa || p.descrizione || p.come || p.oggetto) ? ' (' + String(p.cosa || p.descrizione || p.come || p.oggetto).slice(0, 50) + ')' : ''}`;
  const byNeed = P.filter((x) => x.key && (NEEDS.find((n) => n.key === x.key) || {}).acts.test(`${type} ${type === 'altro' || type === 'usa_oggetto' ? JSON.stringify(p || {}) : ''}`));
  const focus = a.focus ? P.find((x) => x.what === a.focus) : null; const targets = Array.from(new Set([focus].concat(byNeed).filter(Boolean)));
  targets.forEach((x) => { x.tries.push({ did: label, res: String(res).slice(0, 110), fail: failRe.test(res), t: T() }); if (x.tries.length > MIND_MAX_TRIES) x.tries.shift(); x.touched = T(); });
}
/** Applies what the decision says about problems: the one worked on now and the ones the person considers solved. */
function mindApply(a, out) {
  if (out.problema) focusProblem(a, out.problema);
  if (Array.isArray(out.risolti)) { const P = problemList(a); out.risolti.forEach((r) => { const i = P.findIndex((x) => !x.key && overlap(x.what, String(r)) >= 0.5); if (i >= 0) { remember(a, `hai chiuso la questione: ${P[i].what}`); P.splice(i, 1); } }); }
}
function problemsText(a) {
  syncNeeds(a); const P = problemList(a); if (!P.length) return 'PROBLEMI APERTI\nNessun problema urgente in questo momento.\n\n';
  const ago = (t) => { const h = T() - t; return h < 1 ? 'da poco' : h < 24 ? `da ${Math.round(h)} ore` : `da ${Math.round(h / 24)} giorni`; };
  const lines = P.map((p) => { const fails = p.tries.filter((x) => x.fail).length;
    const tried = p.tries.length ? ` Hai provato: ${p.tries.map((x) => `${x.did} → ${x.res}${x.fail ? ' (non è servito)' : ''}`).join('; ')}.` : ' Non hai ancora fatto niente per questo.';
    return `- ${p.what} (${ago(p.since)}).${tried}${fails >= MIND_RETHINK_AFTER ? ' Quello che hai provato non funziona: serve un\'idea diversa, inventata da te con ciò che hai, sai o puoi trovare (altro posto, altro metodo, costruire qualcosa, chiedere o contrattare con qualcuno, cacciare, rischiare).' : ''}`; });
  return `PROBLEMI APERTI (li senti tu; come risolverli lo decidi tu)\n${lines.join('\n')}\n\n`;
}

/* ---------- mental map ---------- */
/** What a place holds right now, in a few words, as a person standing there would notice. */
function placeFacts(k) {
  const W = G.world; const L = []; const pl = PLACES[k]; if (!pl) return L;
  if (k === 'sorgente') L.push((W.spring || 0) > 5 ? 'acqua da bere' : 'la pozza è quasi asciutta');
  if (k === 'ruscello') L.push('acqua dolce che scorre');
  if (k === 'palude') L.push('acqua ferma non da bere, zanzare');
  if (/banani|papaie/.test(k)) L.push((W.fruit || 0) >= 1 ? 'frutta matura' : 'solo frutti verdi');
  if (k === 'foresta') L.push((W.forestFruit == null ? 8 : W.forestFruit) >= 1 ? 'frutti selvatici, legna, liane' : 'legna e liane, frutti finiti');
  if (/^palm/.test(k)) L.push((W.palmsAlive || {})[k] === false ? 'la palma è stata abbattuta' : W.coconuts >= 1 ? 'noci di cocco in alto' : 'noci ancora acerbe');
  if (/scogli|laguna|riva/.test(k)) L.push((W.fishStock == null ? 1 : W.fishStock) > 0.45 ? 'pesci vicino a riva' : 'pochi pesci');
  if (/scogli|laguna/.test(k)) L.push((W.shellfish == null ? 8 : W.shellfish) >= 1 ? 'molluschi tra le rocce' : 'pozze già ripulite');
  if (k === 'boscaglia') L.push(W.brush >= 5 ? 'legna secca' : 'quasi niente legna');
  if (k === 'nidi') L.push((W.eggs || 0) >= 1 ? 'uova nei nidi' : 'nidi vuoti');
  if (k === 'riparo' && W.garden) L.push((W.gardenFruit || 0) >= 1 ? 'l\'orto ha qualcosa da raccogliere' : 'l\'orto non è pronto');
  (W.custom || []).forEach((c) => { if (c.leaving || c.buried) return; if (dist(c.loc, pl.loc) > MIND_SEE_DIST || placeOf(c.loc).name !== k) return; // each thing belongs to its nearest place only
  L.push(c.animal ? `${c.name} (animale)` : c.supply ? `${c.name} (${c.supply.kind})` : c.name); });
  return Array.from(new Set(L)).slice(0, 6);
}
/** Notes what the person sees at the places within sight; called before each decision. */
function notePlaces(a) {
  a.map = a.map || {}; Object.keys(PLACES).forEach((k) => { if (dist(a.pos, PLACES[k].loc) < MIND_SEE_DIST) a.map[k] = { t: T(), facts: placeFacts(k), from: null }; });
}
/** When someone talks to another person nearby, the listener learns about places they never saw (second-hand, maybe old). */
function shareKnowledge(a, o) {
  if (!a.map || !o || o === a) return; o.map = o.map || {}; let n = 0;
  Object.entries(a.map).forEach(([k, v]) => { if (n >= 2) return; const mine = o.map[k]; if (mine && mine.t >= v.t) return; if (!v.facts.length) return; o.map[k] = { t: v.t, facts: v.facts.slice(), from: a.name }; o.known = o.known || []; if (!o.known.includes(k)) o.known.push(k); n++; });
  if (n) remember(o, `${descrOf(o, a)} ti ha parlato di posti dell'isola che non conoscevi bene`);
}
function mapText(a) {
  notePlaces(a); const M = a.map || {}; const known = Object.keys(M).sort((x, y) => M[y].t - M[x].t).slice(0, MIND_MAP_PLACES);
  const unknown = Object.keys(PLACES).filter((k) => !(a.known || []).includes(k) && !M[k]).length;
  const ago = (t) => { const h = T() - t; return h < 2 ? 'adesso' : h < MIND_OLD_HOURS ? `${Math.round(h)} ore fa` : `${Math.round(h / 24)} giorni fa (può essere cambiato)`; };
  const lines = known.map((k) => `- ${k.replace(/_/g, ' ')}: ${M[k].facts.concat(hazardNotes(a, k)).join(', ') || 'niente di utile'} — ${M[k].from ? 'te l\'ha detto ' + M[k].from + ', ' : 'visto '}${ago(M[k].t)}`);
  return `COSA SAI DELL'ISOLA (solo ciò che hai visto o ti hanno detto; per sapere di più devi andare a vedere)\n${lines.join('\n') || '(quasi niente: sai solo dove sei)'}${unknown ? `\nCi sono ancora ${unknown} zone che non hai mai visto: lì potrebbe esserci ciò che ti manca.` : ''}\n\n`;
}

/* ---------- temperament: how stress becomes behaviour ---------- */
function reactionText(a) {
  const t = traitsOf(a); const s = a.stats; const W = G.world; const others = alive().filter((o) => o !== a).length;
  const scarce = s.sat < 45 || s.hyd < 45 || (W.fruit || 0) < 2; const anx = (s.ansia || 0) > 50 || s.umore < 35; const L = [];
  if (scarce && others) L.push(t.generosita > 60 ? 'quando il cibo scarseggia tendi comunque a dividerlo, anche se ti costa' : t.generosita < 40 ? 'quando il cibo scarseggia pensi prima a te: tieni da parte, nascondi, mangi di nascosto se puoi' : 'con il cibo che scarseggia ti chiedi se dividere o tenere per te, e dipende da chi hai davanti');
  if (anx && others) L.push(t.fiducia < 40 ? 'quando sei teso diventi sospettoso: noti dettagli strani negli altri, immagini che tramino o rubino, controlli le scorte' : t.fiducia > 60 ? 'quando sei teso cerchi gli altri per sentirti al sicuro' : 'quando sei teso alterni bisogno di compagnia e diffidenza');
  if (s.sat < 45 && alive().length) { const prey = (W.custom || []).some((c) => c.animal && !c.dead) || W.dog || W.crabs || (W.eggs || 0) >= 1; if (prey) L.push(t.coraggio > 55 ? 'con la fame pensi anche a cacciare o catturare animali, anche rischiando' : 'gli animali dell\'isola ti fanno gola ma anche paura'); }
  { const weak = alive().filter((o) => o !== a && !o.departed && (o.stats.hp < 40 || o.stats.sat < 20 || o.stats.hyd < 20)); if (weak.length) L.push(t.generosita > 55 || t.fiducia > 60 ? `vedere ${weak.map((o) => o.name).join(', ')} così mal ridott${weak.length > 1 ? 'i' : 'o'} ti stringe il cuore: ti viene da aiutare, anche a tue spese` : `vedi che ${weak.map((o) => o.name).join(', ')} sta${weak.length > 1 ? 'nno' : ''} peggio di te, ma il tuo istinto è salvare prima te stesso`); }
  L.push(t.impulsivita > 60 ? 'di solito agisci subito, senza pensarci troppo, e a volte sbagli' : t.impulsivita < 40 ? 'di solito ci pensi prima, fai piani, a volte rimandi troppo' : 'a volte agisci d\'istinto, a volte ci rimugini');
  if (s.umore < 30) L.push(t.ottimismo > 55 ? 'anche giù di morale cerchi un motivo per andare avanti' : 'quando sei giù ti lasci andare: trascuri te stesso, ti isoli, rimandi');
  if (others && t.socievolezza < 35) L.push('la compagnia ti stanca: hai bisogno di stare per conto tuo');
  if (others && (s.ansia || 0) > 60 && t.coraggio < 40) L.push('davanti a un pericolo il primo istinto è scappare o nasconderti');
  return `COME SEI FATTO (tu non lo sai, ma è così che reagisci)\n${L.map((x) => '- ' + x).join('\n')}\nSei una persona, non un elenco: questi tratti ti spingono, ma puoi sorprendere anche te stesso.\n\n`;
}
/** Everything the mind module adds to a decision prompt. */
function mindBlock(a) { return problemsText(a) + abilitiesText(a) + mapText(a) + cachesText(a) + tabooText(a) + reactionText(a); }
