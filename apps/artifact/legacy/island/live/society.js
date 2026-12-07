/* =================== society: carrying, hiding, stealing, hunting for food, the last taboo =================== */
/*
 * Responsibilities:
 *  - objects have a weight; moving one takes strength (helpers who are moving it too add theirs); the carrier walks
 *    with it to the destination;
 *  - people (and the dog) can hide things for themselves in caches; whoever sees it or stumbles on it learns of it
 *    and may take it; the owner finds out when it is gone. Reactions are left to each character's own decisions;
 *  - hungry predators hunt other animals (the balance of strength and numbers decides, see combat.js), and starving
 *    people go for animals they can overpower, then eat the fresh carcass;
 *  - eating the body of a dead person is possible only in extreme starvation and only when the character decides it:
 *    the game never forces it, it states the facts and the weight of the choice; witnesses remember.
 * Inside the engine closure, after combat.js. No DOM.
 */

/** Weight (kg) a healthy untrained adult can carry alone; light objects are taken in one hand. */
const CARRY_KG = 40;
/** Typical weight (kg) of objects by words; scaled by the drawn size cubed. */
const OBJECT_MASS = [[/astronav|disco volante|aereo|elicotter|barca|zattera|auto|furgon/, 900], [/masso|macigno|statua|pianoforte|frigo/, 300], [/forziere|baule|cassa|botte|tronco|cassone/, 35],
  [/tavolo|sedia|panca|letto|amaca|tenda|scala/, 20], [/cesta|cesto|secchio|zaino|valigia|borsa|tanica|cassetta/, 8], [/bottiglia|libro|coltello|chiave|corda|telo|vestit|scarpa|radio|lanterna|torcia|pentol|accendin|taccuin/, 1]];
function objectMass(c) { if (c.mass) return c.mass; const n = `${c.name} ${c.desc || ''}`.toLowerCase(); const row = OBJECT_MASS.find(([re]) => re.test(n)); return (row ? row[1] : 15) * Math.pow(c.size || 1, 3); }
/** What a person can lift: their trained, healthy strength relative to an average adult. */
function carryKg(a) { const f = fighter(a.name); return CARRY_KG * f.skill * Math.sqrt(f.cond) * Math.pow(f.mass / 70, MASS_EXP); } // tired or hurt people still lift, just less

/** Moves an object: the carrier picks it up here and carries it to the destination (a place name, "campo", "riparo"...). */
function moveObject(a, p) {
  const c = findCustom(String(p.cosa || p.oggetto || '')); if (!c || c.animal || c.dead) return `non trovi ${p.cosa || 'niente'} da spostare`;
  if (dist(a.pos, c.loc) > 4) return `${c.name} è troppo lontano`;
  const helpers = alive().filter((o) => o !== a && dist(o.pos, c.loc) < 4 && o.cur && o.cur.type === 'sposta' && findCustom(String(o.cur.p.cosa || ''), [c]));
  const can = carryKg(a) + helpers.reduce((s, o) => s + carryKg(o), 0); const kg = objectMass(c);
  if (kg > can) return `${c.name} pesa troppo (${Math.round(kg)} kg circa): ${helpers.length ? 'nemmeno insieme riuscite' : 'da solo non riesci'} a spostarlo${kg < can * 3 ? ', con l\'aiuto di altri forse sì' : ''}`;
  const dest = PLACES[p.dove] ? p.dove : (Object.keys(PLACES).find((k) => String(p.dove || '').toLowerCase().includes(k.replace(/_/g, ' '))) || 'fuoco');
  c.carry = { by: a.name, dest }; a.plan.unshift({ azione: 'vai', luogo: dest, ragionamento: `porto ${c.name}` });
  helpers.forEach((o) => { remember(o, `hai aiutato ${a.name} a portare ${c.name}`); });
  return `sollevi ${c.name}${helpers.length ? ' con ' + helpers.map((o) => o.name).join(', ') : ''} e lo porti verso ${dest.replace(/_/g, ' ')}`;
}
/** After each action: whoever carries something sets it down where they are (at the destination, or wherever they stopped). */
function carryCheck(a) {
  (G.world.custom || []).forEach((c) => { if (!c.carry || c.carry.by !== a.name) return; if (a.cur && a.cur.type === 'sposta') return; /* just picked up: it is set down after the walk */
    c.loc = [a.pos[0] + 0.8, a.pos[1] + 0.4]; const at = placeOf(a.pos).name; delete c.carry; remember(a, `hai posato ${c.name} (${at.replace(/_/g, ' ')})`); });
}

/* ---------- caches ---------- */
/** Chance that a witness within WITNESS_DIST sees someone hiding something; chance per hour of stumbling on a cache within FIND_DIST. */
const WITNESS_DIST = 9, WITNESS_CHANCE = 0.45, FIND_DIST = 2.5, FIND_CHANCE = 0.12;
const cachesOf = () => G.world.caches || (G.world.caches = []);
/** Hides something the person carries (fish, coconuts, crabs, an item) or a light object here, in a cache at a place. */
function hideThing(a, p) {
  const what = String(p.cosa || ''); const inv = a.inv; let item = null;
  if (/pesc/.test(what) && inv.fish) { inv.fish--; item = { k: 'fish', label: 'un pesce' }; }
  else if (/cocco/.test(what) && inv.coconut) { inv.coconut--; item = { k: 'coconut', label: 'una noce di cocco' }; }
  else if (/granch/.test(what) && inv.crabs) { inv.crabs--; item = { k: 'crabs', label: 'dei granchi' }; }
  else { const i = (inv.items || []).findIndex((x) => findCustom(what, [{ name: x }])); if (i >= 0) { const n = inv.items.splice(i, 1)[0]; item = { k: 'item', name: n, label: n }; }
    else { const c = findCustom(what); if (c && !c.animal && !c.dead && dist(c.loc, a.pos) < 4 && objectMass(c) <= carryKg(a)) { G.world.custom = G.world.custom.filter((x) => x !== c); item = { k: 'obj', obj: c, label: c.name }; } } }
  if (!item) return `non hai ${what || 'niente'} da nascondere`;
  const place = placeOf(a.pos).name; const cache = { id: G.nextId++, owner: a.name, loc: [a.pos[0] + 0.6, a.pos[1] - 0.6], place, items: [item], knownBy: [a.name], t: T(), where: String(p.dove || 'sotto la sabbia e le foglie').slice(0, 60) };
  const merge = cachesOf().find((x) => x.owner === a.name && x.place === place); if (merge) merge.items.push(item); else cachesOf().push(cache);
  const c0 = merge || cache;
  alive().forEach((o) => { if (o === a || o.asleep || dist(o.pos, a.pos) > WITNESS_DIST || Math.random() > WITNESS_CHANCE) return; if (!c0.knownBy.includes(o.name)) c0.knownBy.push(o.name); remember(o, `hai visto ${descrOf(o, a)} nascondere ${item.label} (${place.replace(/_/g, ' ')}), credendo di non essere visto`); });
  return `hai nascosto ${item.label} ${c0.where} (${place.replace(/_/g, ' ')}): lo sai solo tu`;
}
/** Takes what is in a cache the person knows here (their own or someone else's). */
function takeFromCache(a) {
  const c = cachesOf().find((x) => x.knownBy.includes(a.name) && dist(x.loc, a.pos) < 4 && x.items.length); if (!c) return 'qui non c\'è nessun nascondiglio che conosci';
  const got = c.items.splice(0); got.forEach((it) => { if (it.k === 'item') a.inv.items.push(it.name); else if (it.k === 'obj') { it.obj.loc = a.pos.slice(); G.world.custom.push(it.obj); } else a.inv[it.k] = (a.inv[it.k] || 0) + 1; });
  const theirs = c.owner !== a.name; if (theirs) c.robbedBy = a.name; cachesOf().splice(cachesOf().indexOf(c), 1);
  if (theirs) { const o = byName(c.owner); if (o) o.lostCache = { what: got.map((x) => x.label).join(', '), place: c.place }; }
  return `prendi dal nascondiglio${theirs ? ' di ' + c.owner : ''}: ${got.map((x) => x.label).join(', ')}`;
}
/** Every game hour: people stumble on caches near them; owners who come back to an emptied cache find out. */
function cachesHour() {
  alive().forEach((a) => { if (a.asleep) return;
    cachesOf().forEach((c) => { if (c.knownBy.includes(a.name) || dist(c.loc, a.pos) > FIND_DIST || Math.random() > FIND_CHANCE) return; c.knownBy.push(a.name); remember(a, `frugando trovi un nascondiglio con ${c.items.map((x) => x.label).join(', ')}${c.owner === 'cane' ? ': sembra opera del cane' : ''}: qualcuno l'ha nascosto qui`); });
    if (a.lostCache) { remember(a, `il tuo nascondiglio (${a.lostCache.place.replace(/_/g, ' ')}) è vuoto: qualcuno ha preso ${a.lostCache.what}`); a.lostCache = null; } });
  dogHides();
}
/** Chance per hour that the dog runs off with something light from the camp and buries it. */
const DOG_HIDE_CHANCE = 0.05;
function dogHides() {
  const W = G.world; if (!W.dog || W.dogHurt || Math.random() > DOG_HIDE_CHANCE) return; const dp = W.dogPos || LOC.beach;
  const c = (W.custom || []).find((x) => !x.animal && !x.dead && !x.carry && objectMass(x) <= 3 && dist(x.loc, dp) < 15); if (!c) return;
  W.custom = W.custom.filter((x) => x !== c); const spot = Object.keys(PLACES)[Math.floor(Math.random() * Object.keys(PLACES).length)];
  cachesOf().push({ id: G.nextId++, owner: 'cane', loc: PLACES[spot].loc.slice(), place: spot, items: [{ k: 'obj', obj: c, label: c.name }], knownBy: [], t: T(), where: 'sotterrato' });
  alive().forEach((o) => { if (!o.asleep && dist(o.pos, dp) < WITNESS_DIST) remember(o, `hai visto il cane scappare con ${c.name} in bocca`); });
}
/** What the person knows about hidden things, for the decision prompt. */
function cachesText(a) {
  const mine = cachesOf().filter((c) => c.knownBy.includes(a.name)); if (!mine.length) return '';
  return `NASCONDIGLI CHE CONOSCI\n${mine.map((c) => `- ${c.place.replace(/_/g, ' ')}, ${c.where}: ${c.items.map((x) => x.label).join(', ') || 'vuoto'} — ${c.owner === a.name ? 'è tuo, gli altri non devono saperlo' : c.owner === 'cane' ? 'l\'ha nascosto il cane' : 'non è tuo'}`).join('\n')}\n(per riprendere: {"azione":"recupera"} sul posto)\n\n`;
}

/* ---------- predators hunt by need, people hunt when starving ---------- */
/** Predator hunger from which an animal goes after another animal it can overpower. */
const PREDATOR_HUNT_HUNGER = 70;
/** Strength ratio a hungry hunter (animal or person) wants over its prey before trying; desperation lowers it. */
const HUNT_RATIO = 1.3, DESPERATE_RATIO = 0.7;
/** Omnivores (boar, dog, monkey, birds) do not hunt big game: they take only prey at least this many times weaker, and only when starving. A boar does not kill a goat; a dog can catch a rabbit. */
const OMNIVORE_PREY_RATIO = 4, OMNIVORE_HUNT_HUNGER = 92;
/** The prey an animal or a person would go for: the most favourable among animals around (and the dog). */
function bestPrey(hunterLabel, from, maxDist, desperate) {
  const W = G.world; const H = strength(fighter(hunterLabel)); const cand = [];
  const names = new Set(); (W.custom || []).forEach((c) => { if (!c.animal || c.dead || c.leaving || names.has(c.name) || hunterLabel.includes(c.name) || dist(c.loc, from) > maxDist) return; names.add(c.name); cand.push({ name: c.name, loc: c.loc }); });
  if (W.dog && !/cane/.test(hunterLabel)) cand.push({ name: 'cane', loc: W.dogPos || LOC.beach });
  const need = desperate ? DESPERATE_RATIO : HUNT_RATIO;
  return cand.map((x) => Object.assign(x, { r: H / Math.max(0.001, strength(fighter(x.name))) })).filter((x) => x.r >= need).sort((x, y) => y.r - x.r)[0] || null;
}
/** Italian plural of a noun phrase's first word ("lupo grigio" -> "lupi grigio" is fine for labels): o->i, a->e, e->i. */
function pluralIt(name) { const [w, ...rest] = String(name).split(' '); const pl = /ca$/.test(w) ? w.replace(/ca$/, 'che') : /co$/.test(w) ? w.replace(/co$/, 'chi') : /[oe]$/.test(w) ? w.slice(0, -1) + 'i' : /a$/.test(w) ? w.slice(0, -1) + 'e' : w; return [pl].concat(rest).join(' '); }
/** Animal predation, called from wildHour for a hungry animal: true if it went hunting. */
function animalHunts(c, sp, set) {
  if (sp.diet === 'erba' || (c.hunger || 0) < PREDATOR_HUNT_HUNGER) return false;
  const pack = (G.world.custom || []).filter((x) => x.animal && !x.dead && x.name === c.name).length; const label = pack > 1 ? `${pack} ${pluralIt(c.name)}` : c.name;
  const omni = sp.diet !== 'carne'; if (omni && (c.hunger || 0) < OMNIVORE_HUNT_HUNGER) return false;
  const prey = bestPrey(label, c.loc, 40, !omni && c.hunger > 92); if (!prey || (omni && prey.r < OMNIVORE_PREY_RATIO)) return false;
  set('attacca', `caccia ${prey.name}`, { chi: prey.name, until: T() + STAGE_HOURS }); c.hunger = 30;
  stage(STAGE_HOURS, { kind: 'conseguenza', c: { chi: prey.name, esito: 'mangiato', da: label, descrizione: `${label} a caccia di ${prey.name}` } });
  chron(`🐾 ${pack > 1 ? `Un branco di ${pack} ${pluralIt(c.name)}, affamati,` : `${c.name}, affamato,`} punta ${prey.name}.`, 'event'); return true;
}
/** A starving person's food when nothing else is left: a fresh carcass near, or an animal they can overpower. */
function huntStep(a) {
  const fresh = (G.world.custom || []).filter((c) => c.dead && !c.buried && c.stage === 'fresca' && !/scheletro|resti/.test(c.name)).sort((x, y) => dist(a.pos, x.loc) - dist(a.pos, y.loc))[0];
  if (fresh && dist(a.pos, fresh.loc) < 60) return { azione: 'mangia', cosa: `carne di ${fresh.of || fresh.name}`, ragionamento: 'istinto: fame' };
  const prey = bestPrey(a.name, a.pos, 60, a.stats.sat < HUNGER_WAKE); return prey ? { azione: 'attacca', chi: prey.name, intento: 'uccidere', ragionamento: 'istinto: fame, caccia' } : null;
}

/* ---------- eating flesh: animals, and in extremis the dead ---------- */
/** Satiety from a meal of fresh meat; chance raw meat makes one sick (none if a fire burns nearby); satiety under which eating a human body is even possible. */
const MEAT_MEAL = 35, RAW_SICK = 0.3, TABOO_HUNGER = 15;
/** Eating from a carcass or, in extreme starvation and only by the character's own choice, from a human body. */
function eatFlesh(a, what) {
  const W = G.world; const t = String(what || '').toLowerCase(); if (!/carne|carcass|corpo|cadaver|resti/.test(t)) return null;
  const fire = W.fireUntil > T() && dist(a.pos, PLACES.fuoco ? PLACES.fuoco.loc : a.pos) < 8;
  const body = (W.bodies || []).find((b) => !b.buried && !b.gone && dist(b.loc, a.pos) < 4 && (t.includes(String(b.name).toLowerCase()) || /corpo|cadaver/.test(t)));
  if (body) {
    if (a.stats.sat >= TABOO_HUNGER) return `ti avvicini al corpo di ${body.name} ma non ce la fai: la fame non è ancora così disperata, e l'orrore è più forte`;
    a.stats.sat = clamp(a.stats.sat + MEAT_MEAL); a.stats.umore = clamp(a.stats.umore - 30); a.stats.ansia = clamp((a.stats.ansia || 30) + 25); body.violated = true; a.brokeTaboo = (a.brokeTaboo || 0) + 1;
    chron(`🕯 ${a.name}, allo stremo, si nutre del corpo di ${body.name} per sopravvivere.`, 'death');
    alive().forEach((o) => { if (o === a || o.asleep || dist(o.pos, a.pos) > WITNESS_DIST) return; remember(o, `hai visto ${descrOf(o, a)} nutrirsi del corpo di ${body.name}: un'immagine che non ti lascerà`); o.stats.umore = clamp(o.stats.umore - 15); o.relations = o.relations || {}; o.relations[a.name] = `l'ho visto nutrirsi del corpo di ${body.name}; ${o.relations[a.name] || ''}`.slice(0, 160); });
    return `hai mangiato dal corpo di ${body.name}. Sei vivo. Non sai se riuscirai a perdonartelo`;
  }
  const c = (W.custom || []).filter((x) => x.dead && !x.buried && dist(x.loc, a.pos) < 4 && x.stage !== 'scheletro').sort((x, y) => dist(a.pos, x.loc) - dist(a.pos, y.loc))[0];
  if (!c) return null;
  if (c.stage === 'decomposta') { a.sick = Math.max(a.sick || 0, 24); a.stats.sat = clamp(a.stats.sat + 10); return `la carne di ${c.of || c.name} è marcia: la mandi giù a fatica e ti senti subito male`; }
  a.stats.sat = clamp(a.stats.sat + MEAT_MEAL); c.meals = (c.meals || 0) + 1; if (c.meals >= Math.max(2, Math.round((c.size || 1) * 3)) && c.stage === 'fresca') { c.goneAt = T(); }
  if (!fire && Math.random() < RAW_SICK) { a.sick = Math.max(a.sick || 0, 10); return `hai mangiato carne cruda di ${c.of || c.name}: ti riempie, ma lo stomaco si ribella`; }
  return `hai mangiato la carne di ${c.of || c.name}${fire ? ' cotta sul fuoco' : ''}`;
}
/** In extreme starvation the prompt states that bodies are there: the choice, and its weight, stay with the character. */
function tabooText(a) {
  if (a.stats.sat >= TABOO_HUNGER) return ''; const bodies = (G.world.bodies || []).filter((b) => !b.buried && !b.gone); if (!bodies.length) return '';
  return `LA FAME ESTREMA\nStai morendo di fame. Sull'isola ci sono i corpi di ${bodies.map((b) => b.name).join(', ')}. Nella storia, naufraghi allo stremo hanno a volte scelto di nutrirsi dei morti per sopravvivere; altri hanno preferito morire. È il tabù più grande: se e cosa fare lo decidi solo tu, secondo chi sei. ({"azione":"mangia","cosa":"corpo di <nome>"} vicino al corpo)\n\n`;
}

/* ---------- huts: private, for a few, or for everyone ---------- */
/** Wood pieces for a hut for one person, extra per additional owner (capped), and the parts of its drawing. */
const HUT_WOOD = 8, HUT_WOOD_PER_OWNER = 2, HUT_WOOD_MAX = 20;
const HUT_PARTS = [{ f: 'box', d: [2.2, 1.2, 2], p: [0, 0.6, 0], c: '#8a6a44' }, { f: 'cono', d: [1.9, 1.1], p: [0, 1.75, 0], c: '#6b5a33' }, { f: 'box', d: [0.6, 0.9, 0.05], p: [0, 0.45, 1.01], c: '#3a2a18' }];
/** Builds a hut with the camp's wood, for the builder, for named people, or for everyone (who owns it is part of the story). */
function buildHut(a, p) {
  const W = G.world; const per = String(p.per || p.per_chi || 'me').toLowerCase();
  const owners = /tutti|comune|gruppo|insieme/.test(per) ? ['tutti'] : [a.name].concat(alive().filter((o) => o !== a && per.includes(o.name.toLowerCase())).map((o) => o.name));
  const need = Math.min(HUT_WOOD_MAX, HUT_WOOD + HUT_WOOD_PER_OWNER * (owners[0] === 'tutti' ? alive().length - 1 : owners.length - 1));
  if ((W.woodPile || 0) < need) return `per un capanno così servono ${need} pezzi di legna, ce ne sono ${W.woodPile || 0}: prima bisogna raccoglierne`;
  W.woodPile -= need; const di = (n) => n.replace(/^Il /, 'del ').replace(/^La /, 'della ').replace(/^(?!del |della )/, 'di '); const name = owners[0] === 'tutti' ? 'rifugio comune' : owners.length === 1 ? `capanno ${di(a.name)}` : `capanno ${di(owners.join(' e '))}`;
  const loc = [a.pos[0] + 2, a.pos[1] + 1];
  W.custom.push({ id: G.nextId++, name, desc: owners[0] === 'tutti' ? 'un rifugio di legno costruito per tutti' : `un capanno di legno: è di ${owners.join(', ')}`, loc, portable: false, addedAt: T(), parts: HUT_PARTS, size: owners[0] === 'tutti' ? 1.4 : 1, owners, hut: true });
  chron(`🛖 ${a.name} costruisce ${name}${owners[0] === 'tutti' ? ' per tutti' : ''}.`, 'event');
  alive().forEach((o) => { if (o !== a && !o.asleep && dist(o.pos, a.pos) < 30) remember(o, owners[0] === 'tutti' || owners.includes(o.name) ? `${a.name} ha costruito ${name}: ci puoi stare anche tu` : `${a.name} ha costruito ${name}, ma non è per te`); });
  return `hai costruito ${name} con ${need} pezzi di legna`;
}
/** True when the person sleeps in or next to a hut that is theirs (or everyone's). */
function hutNear(a) { return (G.world.custom || []).some((c) => c.hut && !c.dead && dist(c.loc, a.pos) < 4 && (c.owners.includes('tutti') || c.owners.includes(a.name))); }

/* ---------- what each person is able to do: knowledge, aptitudes, body ---------- */
/** Know-how by trade or background words on the sheet. */
const KNOW_HOW = [[/medic|infermier|chirurg|dottor|farmacist|veterinar/, 'curare ferite e malattie, riconoscere sintomi'], [/ingegner|meccanic|elettricist|tecnic|informatic/, 'riparare congegni, progettare strutture, ragionare su come funzionano le cose'],
  [/muratore|carpentier|falegnam|edil|architett/, 'costruire ripari solidi, lavorare il legno'], [/cuoc|chef|pasticcer/, 'cucinare e conservare il cibo'], [/pescator|marinai|skipper|velist|sub|sommozzat/, 'pescare, nuotare, leggere il mare e il tempo, fare nodi'],
  [/contadin|agricolt|giardinier|botanic|erborist/, 'riconoscere piante commestibili e velenose, coltivare'], [/militar|soldat|scout|cacciator|survival/, 'sopravvivere all\'aperto, accendere fuochi, cacciare, orientarsi'],
  [/insegnant|maestr|professor/, 'spiegare, organizzare le persone'], [/avvocat|politic|manager|venditor|commercial/, 'convincere, negoziare, organizzare'], [/artist|pittor|music|attor/, 'tenere alto il morale, inventare, intrattenere'],
  [/biolog|scienziat|chimic|fisic/, 'ragionare con metodo, sperimentare'], [/atlet|sportiv|personal trainer|ballerin/, 'sforzi fisici lunghi, nuotare e correre']];
function abilitiesText(a) {
  const t = `${a.persona || ''} ${a.kind || ''} ${a.bio || ''}`.toLowerCase(); const know = KNOW_HOW.filter(([re]) => re.test(t)).map(([, k]) => k);
  const f = fighter(a.name); const kg = Math.round(carryKg(a)); const str = strength(f); const avg = strength(Object.assign({}, f, { mass: 70, skill: 1, weapon: 1, cond: 1 }));
  const body = `${str > avg * 1.3 ? 'sei più forte della media' : str < avg * 0.7 ? 'sei più debole della media' : 'hai una forza nella media'}; puoi sollevare da solo circa ${kg} kg${a.age > 65 ? '; l\'età ti rende lento e fragile' : a.age < 16 ? '; sei giovane: agile ma poco forte' : ''}${walkFactor(a) > 1 ? '; ora zoppichi' : ''}`;
  return `COSA SEI IN GRADO DI FARE (usalo con ingegno: ciò che sai e il tuo corpo decidono cosa riesci a fare)
- Sapere: ${know.length ? know.join('; ') : 'niente di specialistico: impari provando, sbagliando, guardando gli altri'}${(a.skills || []).length ? '; qui hai imparato a ' + a.skills.join(', ') : ''}
- Corpo: ${body}
- Ogni oggetto può servire a qualcosa di diverso dal suo uso (una cassa vuota è un contenitore, uno sgabello, una trappola, legna; un pallone galleggia): inventa con ciò che c'è.

`;
}
