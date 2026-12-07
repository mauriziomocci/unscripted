/* ---------- what arrives on the island, what can be eaten, and the body's needs ----------
 * Anything that rains down is judged by what it is: living creatures partly die on impact and partly survive as
 * animals of the island; hard or living things that hit a person do the damage their weight, claws, teeth or venom
 * would do. Whether a find is food is known only to who has the knowledge or has seen someone try it; the others
 * learn by trying. People also need to relieve themselves, and where they do it is noticed.
 */

/* ---------- living creatures ---------- */
/** Words that name a living creature (beyond the species tables of nature and combat). */
const CREATURE_RE = /\brane\b|\brana\b|rospi|rospo|vermi|lumac|granch|cavallett|grill|lucertol|serpent|vipera|topi|topo|ratt[io]|gatt[io]|gatte|can[ei]\b|cagnol|uccell|pappagall|gabbian|piccion|galline|gallin|pesci|pesce|meduse|polp|ragn|scorpion|scarafagg|formic|api\b|vespe|farfall|pipistrell|conigli|scoiattol|criceti|tartarug|mucche|mucca|maiali|maiale|pecore|capre|cavall|anatr|oche|squal|coccodrill/i;
/** Share that survives a fall from the sky, by body mass (kg): light bodies reach a low terminal speed, heavy ones do not. */
const FALL_SURVIVAL = [[0.01, 0.95], [0.3, 0.7], [6, 0.45], [40, 0.12], [Infinity, 0]];
/** Species that land well or fly away whatever their weight. Cats right themselves; birds and bats simply fly. */
const FALL_SURVIVAL_SPECIES = [[/gatt|gatte/i, 0.85], [/uccell|pappagall|gabbian|piccion|pipistrell|farfall|api\b|vespe/i, 1]];
/** Sea creatures die on land unless they fall near the water. */
const SEA_CREATURE_RE = /pesci|pesce|meduse|polp|squal/i;
/** Live animals added at most per fall (simulation and rendering cost); the rest of the survivors scatter out of sight. */
const ARRIVAL_ALIVE_MAX = 8;
/** One fallen creature in 3 of the drawn ones is counted (the drawing exaggerates numbers to be readable). */
const ARRIVAL_COUNT_SHARE = 3;
function isCreature(what) { const t = String(what); return CREATURE_RE.test(t) || (typeof SPECIES_MASS !== 'undefined' && SPECIES_MASS.some(([re]) => re.test(t.toLowerCase()))) && !/pietr|sass|ciottol|mattone|pallon/i.test(t); }
function fallSurvival(what, nearSea) {
  if (SEA_CREATURE_RE.test(what) && !nearSea) return 0; const sp = FALL_SURVIVAL_SPECIES.find(([re]) => re.test(what)); if (sp) return sp[1];
  const m = typeof speciesMass === 'function' ? speciesMass(what) : 5; return FALL_SURVIVAL.find(([max]) => m <= max)[1];
}
/** Italian plural gender guess for a creature name: plurals ending in -e are almost always feminine (rane, vipere, api). */
const femPlural = (what) => /e$/.test(String(what).trim().split(/\s+/)[0]);
/** "vicino alla sorgente", "vicino al fuoco": place keys with their article. */
const nearPlace = (p) => ({ sorgente: 'alla sorgente', fuoco: 'al fuoco', riparo: 'al riparo', campo: 'al campo', spiaggia: 'alla spiaggia' })[p] || `a ${p}`;
/** "di Lia", "del naufrago": names that start with an article contract with "di". */
const ofName = (n) => (/^Il /.test(n) ? 'del ' + n.slice(3) : /^La /.test(n) ? 'della ' + n.slice(3) : /^Lo /.test(n) ? 'dello ' + n.slice(3) : 'di ' + n);
/** Living things that rained down: some died on impact (left as carcasses), the others now live on the island. */
function arrivalsFrom(e, at, n) {
  const what = String(e.what).toLowerCase(); const sea = typeof ISL !== 'undefined' && ISL.shoreAt ? Math.hypot(at[0], at[1]) > ISL.R(Math.atan2(at[1], at[0])) * 0.8 : false;
  const surv = fallSurvival(what, sea); const live = Math.min(ARRIVAL_ALIVE_MAX, Math.round(n * surv)); const dead = Math.max(0, n - Math.round(n * surv));
  const place = placeOf(at).name; const ops = []; const f = femPlural(what) ? 'e' : 'i';
  if (live > 0 && !/pesc|medus|polp|squal/.test(what) || (live > 0 && sea)) ops.push({ tipo: 'aggiungi_animale', animale: what, quanti: live, luogo: place });
  if (dead > 0) ops.push({ tipo: 'aggiungi_oggetto', nome: `${what} senza vita (dal cielo)`, descrizione: `${dead} ${what} mort${f} nell'impatto, spars${f} per terra`, luogo: place, trasportabile: true });
  if (ops.length) applyOps(ops, 'cielo');
  const carc = dead > 0 ? (G.world.custom || []).filter((c) => c.name === `${what} senza vita (dal cielo)`).slice(-1)[0] : null;
  if (carc) makeFoodFind(carc, what, dead);
  chron(`🐾 Dopo la pioggia di ${what}: ${dead ? `${dead} sono mort${f} nell'impatto` : f === 'e' ? 'nessuna è morta' : 'nessuno è morto'}${live ? `, ${live} sono viv${f} e ora girano per l'isola` : ''}.`, 'event');
  alive().forEach((a) => { if (a.asleep) return; remember(a, `dopo la pioggia di ${what}: ${dead ? `${dead} mort${f} per terra` : ''}${dead && live ? ', ' : ''}${live ? `${live} viv${f} che si muovono intorno` : ''}`); });
}

/* ---------- what is food, and who knows it ---------- */
/** Edibility by name. never: not food at all; raw / cooked: chance of getting sick eating it raw / cooked over the fire. */
const EDIBLE = [
  { re: /cacca|escrement|sterco|letame|merd|feci|urin/i, never: true },
  { re: /rosp|vipera|scorpion|medus|ragn|vespe|api\b/i, raw: 0.85, cooked: 0.6 },
  { re: /funghi|fungo|bacche|bacca/i, raw: 0.35, cooked: 0.3 },
  { re: /topi|topo|ratt[io]|piccion|gabbian/i, raw: 0.5, cooked: 0.08 },
  { re: /can[ei]\b|cagnol|gatt[io]|gatte|cavall|asin/i, raw: 0.3, cooked: 0.03, taboo: 'sono animali da compagnia: per molti è impensabile mangiarli, se non per fame estrema' },
  { re: /\brane\b|\brana\b|lumac|vermi|cavallett|grill|insett|lucertol|serpent|granch|conigli|uccell|pappagall|gallin|anatr|oche|pesc|polp|tartarug|capr|pecor|maial|mucc|cavall/i, raw: 0.3, cooked: 0.03 },
];
/** People whose work or life taught them what is safe to eat in the wild. */
const EDIBLE_KNOW_RE = /cuoc|chef|cacciator|pescator|contadin|agricolt|allevator|pastor|biolog|naturalist|botanic|veterinar|medic|infermier|militar|soldat|scout|boscaiol|guida|sopravviv|nonna|nonno/i;
function edibleOf(name) { return EDIBLE.find((x) => x.re.test(name)) || null; }
function knowsFood(a) { return EDIBLE_KNOW_RE.test(`${a.persona || ''} ${a.role || ''} ${a.job || ''}`); }
/** Turns a find into food with a risk: those who know recognise it at once, the others only see something they could try. */
function makeFoodFind(c, what, n) {
  const ed = edibleOf(what); if (!ed || ed.never) return;
  c.supply = { kind: 'cibo', left: Math.max(1, n), perenne: false, regen: 0, max: Math.max(1, n), rain: false, risk: { raw: ed.raw, cooked: ed.cooked }, rots: T() + FALL_STAY_FOOD_H };
  c.knownBy = ed.taboo ? [] : alive().filter(knowsFood).map((a) => a.name); c.foodKnownBy = c.knownBy.slice(); c.taboo = ed.taboo || null; /* taboo food is never eaten by instinct: only a deliberate choice */
  alive().forEach((a) => { if (a.asleep) return; remember(a, ed.taboo ? `per terra ci sono ${c.name}: tecnicamente si mangiano (cotti), ma ${ed.taboo}` : c.knownBy.includes(a.name) ? `sai che ${what} si possono mangiare${ed.cooked < ed.raw - 0.1 ? ', meglio cotti sul fuoco' : ''}${ed.cooked > 0.3 ? ', ma sono pericolosi anche cotti' : ''}` : `per terra ci sono ${c.name}: non sai se si possono mangiare; qualcuno potrebbe provarci`); });
}
/** Food finds rot after a day. */
const FALL_STAY_FOOD_H = 24;
/** Eating a find with a risk: cooking helps; a bad outcome makes you sick and teaches whoever sees it. */
function riskyMeal(a, c) {
  const r = c.supply && c.supply.risk; if (!r) return '';
  if (c.taboo) { a.stats.umore = clamp(a.stats.umore - 10); alive().filter((o) => o !== a && !o.asleep && dist(o.pos, a.pos) < 8).forEach((o) => { remember(o, `hai visto ${a.name} mangiare ${c.name}`); if (typeof judge === 'function') judge(o, a.name, -6, `ha mangiato ${c.name.replace(/ senza vita.*$/, '')}`); }); }
  const fire = G.world.fireUntil > T() && PLACES.fuoco && dist(a.pos, PLACES.fuoco.loc) < 8; const p = fire ? r.cooked : r.raw;
  if (c.supply.rots && T() > c.supply.rots) { a.sick = Math.max(a.sick || 0, 6); a.stats.hp = clamp(a.stats.hp - 8); learnFood(a, c, 'marcio'); return '; era marcio: poco dopo stai malissimo'; }
  if (Math.random() < p) { a.sick = Math.max(a.sick || 0, 5); a.stats.hp = clamp(a.stats.hp - 6); learnFood(a, c, fire ? 'cattivo anche cotto' : 'cattivo crudo'); return fire ? '; anche cotto ti fa stare male' : '; crudo ti fa stare male: forse andava cotto'; }
  learnFood(a, c, fire ? 'buono cotto' : 'buono'); return fire ? '; cotto sul fuoco va bene' : '';
}
function learnFood(a, c, verdict) {
  const W = alive().filter((o) => o !== a && !o.asleep && dist(o.pos, a.pos) < 8);
  [a].concat(W).forEach((o) => { c.foodKnownBy = c.foodKnownBy || []; if (!c.foodKnownBy.includes(o.name)) c.foodKnownBy.push(o.name); if (!(c.knownBy || []).includes(o.name) && /buono/.test(verdict)) (c.knownBy = c.knownBy || []).push(o.name);
    if (o !== a) remember(o, `hai visto ${a.name} mangiare ${c.name}: ${/buono/.test(verdict) ? 'gli è andata bene' : 'poi è stato male'}`); });
}

/* ---------- hits: what falls on someone does what it is ---------- */
/** Damage of being hit, by what it is. Returns { dmg, note, extra }. */
function hitBy(a, e) {
  const w = String(e.what).toLowerCase(); const size = Math.min(2, e.size || 1);
  if (/pietr|sass|ciottol|mattone|roccia|meteor|grandin|ferro|metall|incudin|bowling/.test(w)) { const dmg = Math.round(10 + 10 * size); if (Math.random() < 0.3) a.injury = a.injury || 'botta in testa'; return { dmg, note: 'un colpo duro, da far vedere le stelle', they: 'un colpo duro' }; }
  if (e.bouncy) return { dmg: Math.round(3 + 4 * size), note: 'poi è rimbalzato via', they: 'che poi rimbalza via' };
  if (isCreature(w)) {
    if (/serpent|vipera/.test(w)) { const bite = Math.random() < 0.35; if (bite) { a.sick = Math.max(a.sick || 0, /vipera/.test(w) ? 8 : 3); } return { dmg: bite ? 12 : 4, note: bite ? 'ti ha morso prima di sgusciare via' : 'ti è scivolato addosso e via', they: bite ? 'e viene morsicato' : 'che scivola via subito' }; }
    if (/gatt|gatte/.test(w)) return { dmg: 6, note: 'ti ha graffiato mentre atterrava', they: 'e si prende una graffiata' };
    if (/topi|topo|ratt/.test(w)) { if (Math.random() < 0.15) a.sick = Math.max(a.sick || 0, 3); return { dmg: 3, note: 'ti ha morso una mano ed è scappato', they: 'e viene morso a una mano' }; }
    if (/scorpion|vespe|api\b|ragn|medus/.test(w)) { a.sick = Math.max(a.sick || 0, 2); return { dmg: 5, note: 'ti ha punto', they: 'e viene punto' }; }
    const m = typeof speciesMass === 'function' ? speciesMass(w) : 1; return { dmg: Math.round(Math.min(45, 1 + 8 * Math.log10(1 + m * 4))), note: m < 0.5 ? 'viscido e sorpreso quanto te' : 'un peso che ti butta a terra', they: m < 0.5 ? '' : 'e finisce a terra' };
  }
  if (/cacca|escrement|sterco|fang/.test(w)) { a.stats.igiene = clamp((a.stats.igiene == null ? 50 : a.stats.igiene) - 25); a.stats.umore = clamp(a.stats.umore - 6); return { dmg: 0, note: 'ti ha sporcato tutto: puzzi', they: 'e ne esce sporco e puzzolente' }; }
  if (/petal|foglie|coriandol|piume|neve|fiocch|bolle/.test(w)) return { dmg: 0, note: 'non fa male', they: '' };
  return { dmg: Math.round(3 + 6 * size), note: '', they: '' };
}

/* ---------- the body's needs ---------- */
/** Bladder fills 6 points per game hour plus 40% of what is drunk, bowels 2 plus 15% of what is eaten: about 5-7 times and 1-2 times a day. Over these thresholds the person goes. */
const BLADDER_RATE = 6, BOWEL_RATE = 2, BLADDER_GO = 85, BOWEL_GO = 90, NEED_ACCIDENT = 115;
/** Share of a hydration / satiety gain that goes to bladder / bowels. */
const INTAKE_BLADDER = 0.4, INTAKE_BOWEL = 0.15;
/** Where relieving yourself is unseemly: near the fire, the spring, the shelter or the people. Within 7 units. */
const UNSEEMLY_PLACES = ['fuoco', 'sorgente', 'riparo'], UNSEEMLY_DIST = 7;
function needsHour(dh) {
  alive().forEach((a) => { if (a.departed) return; const s = a.stats;
    const dHyd = Math.max(0, s.hyd - (a._lastHyd == null ? s.hyd : a._lastHyd)), dSat = Math.max(0, s.sat - (a._lastSat == null ? s.sat : a._lastSat)); a._lastHyd = s.hyd; a._lastSat = s.sat; /* what was drunk and eaten fills bladder and bowels */
    s.vescica = Math.min(130, (s.vescica || 20) + BLADDER_RATE * dh + dHyd * INTAKE_BLADDER); s.intestino = Math.min(130, (s.intestino || 20) + BOWEL_RATE * dh + dSat * INTAKE_BOWEL);
    if (a.asleep || (a.cur && a.cur.p && a.cur.p.forced)) { /* asleep or following an order: they hold it, until they cannot */ if (s.vescica > NEED_ACCIDENT && !a.asleep) relieve(a, 'vescica', true); return; }
    const k = s.intestino >= BOWEL_GO ? 'intestino' : s.vescica >= BLADDER_GO ? 'vescica' : null; if (!k) return;
    if ((a.cur && a.cur.type === 'bisogni') || a.plan.some((x) => x && x.azione === 'bisogni')) return; if (a.inCircle) { a.inCircle = false; a.circleSeat = null; } relieve(a, k, false); });
}
/** Goes behind a bush or into the sea; if nowhere is near enough, or it is too late, it happens where they stand. */
function relieve(a, k, accident) {
  const s = a.stats; const latrine = (G.world.custom || []).find((c) => !c.dead && /latrin|gabinett|bagno|fossa per i bisogni|toilette/i.test(c.name));
  const spot = latrine ? { name: latrine.name, loc: latrine.loc } : ['boscaglia', 'foresta', 'palme', 'scogli', 'riva'].filter((p) => PLACES[p]).map((p) => ({ name: p, loc: PLACES[p].loc })).sort((x, y) => dist(a.pos, x.loc) - dist(a.pos, y.loc))[0];
  if (!accident && spot) { a.plan.unshift({ azione: 'bisogni', luogo: latrine ? placeOf(latrine.loc).name : spot.name, dove: spot.loc.slice(), descrizione: k === 'intestino' ? 'si apparta per i suoi bisogni' : 'si apparta a fare pipì', forced: true, ragionamento: 'istinto: bisogni', bisogni: k }); a.cur = null; return; }
  doRelieve(a, k, true);
}
/** The act itself, at the person's position: witnesses notice when it is near the camp or in front of them. */
function doRelieve(a, k, accident) {
  const s = a.stats; s[k] = 0; if (k === 'intestino') s.vescica = 0;
  const near = UNSEEMLY_PLACES.filter((p) => PLACES[p] && dist(a.pos, PLACES[p].loc) < UNSEEMLY_DIST); const seen = alive().filter((o) => o !== a && !o.asleep && dist(o.pos, a.pos) < 6);
  if (accident) { s.umore = clamp(s.umore - 10); s.igiene = clamp((s.igiene == null ? 50 : s.igiene) - 30); remember(a, `non ce l'hai fatta: ti sei fatto addosso${seen.length ? ' davanti agli altri' : ''}. Che vergogna`); }
  if (a.relieveDay !== G.day) { a.relieveDay = G.day; chron(`🌿 ${a.name} ${accident ? 'non fa in tempo ad appartarsi' : k === 'intestino' ? 'si apparta per i suoi bisogni' : 'si apparta un momento'}.`, 'act'); }
  if (near.length || seen.length) {
    if (k === 'intestino' && near.length) applyOps([{ tipo: 'aggiungi_oggetto', nome: 'escrementi', descrizione: `lasciati da ${a.name} vicino ${nearPlace(near[0])}: puzzano e attirano le mosche`, luogo: near[0] }], 'corpo');
    seen.forEach((o) => { remember(o, `${a.name} ha fatto i suoi bisogni ${near.length ? 'vicino ' + nearPlace(near[0]) : 'davanti a te'}`); if (typeof judge === 'function' && near.length) judge(o, a.name, -4, 'sporca il campo'); });
    if (near.length && seen.length) chron(`🤢 ${a.name} fa i suoi bisogni vicino ${nearPlace(near[0])}, sotto gli occhi ${seen.map((o, i) => (i ? ofName(o.name).replace(/^di /, '') : ofName(o.name))).join(', ').replace(/, ([^,]*)$/, ' e $1')}.`, 'event');
  }
}
/** For the prompt: only when it is pressing. */
function needsText(a) { const s = a.stats; return (s.vescica || 0) > 70 || (s.intestino || 0) > 75 ? `DEVI ANDARE IN BAGNO: ${(s.intestino || 0) > 75 ? 'ti scappa la cacca' : 'ti scappa la pipì'}. Sull'isola non ci sono bagni: puoi appartarti, oppure costruire una latrina per tutti.\n` : ''; }
