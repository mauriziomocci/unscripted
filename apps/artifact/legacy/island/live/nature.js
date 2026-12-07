/* =================== nature: bodies that limit, places with traits, animals with instincts, non-human diets =================== */
/*
 * Responsibilities:
 *  - wounds have a body part: hurt legs make people limp (slower walks), hurt hands make manual work slower;
 *    washing, dressing, herbs and splints chosen by a character (or done to them by someone else) treat wounds;
 *  - places have hazards that strike in the right conditions (wet rocks, cliff edge, marsh, forest at night) and,
 *    once suffered, become part of what that person knows about the place;
 *  - animals added to the island live by species instincts every hour when nobody is directing them:
 *    sleep at night, eat when hungry (carcasses, fruit, the camp's food), flee people or stalk them, watch, wander;
 *  - non-human people (aliens, creatures) eat what their description says (wood, stones, light...).
 * Inside the engine closure, after mind.js. No DOM.
 */

/* ---------- body parts and limits ---------- */
const PART_RE = { gambe: /piede|piedi|caviglia|gamba|gambe|ginocch|polpacc|pianta|tallone|coscia/i, mani: /mano|mani|dita|dito|polso|braccio|braccia|palmo/i, testa: /testa|fronte|nuca|cranio|tempia/i, tronco: /schiena|fianco|costol|petto|pancia|spalla/i };
/** Severity (wound points) from which a leg wound makes a person limp, and from which it nearly stops them; walk time multipliers. */
const LIMP_SEV = 6, LAME_SEV = 14, LIMP_SLOW = 1.3, LAME_SLOW = 1.8;
/** Severity from which hand wounds slow manual work, and the multiplier on its duration. */
const HANDS_SEV = 8, HANDS_SLOW = 1.4;
const MANUAL_ACTS = new Set(['taglia_legna', 'abbatti_palma', 'costruisci', 'crea', 'pesca', 'accendi_fuoco', 'raccogli_cocco', 'raccogli_fibre', 'raccogli_pietre', 'cattura_granchi', 'raccogli_molluschi', 'incidi', 'scrivi_taccuino', 'ripara_radio', 'ripara_capanno', 'seppellisci']);
const partOf = (x) => Object.keys(PART_RE).find((k) => PART_RE[k].test(`${x.testo || ''} ${x.tipo || ''}`)) || null;
const partSev = (a, part) => (a.wounds || []).filter((x) => partOf(x) === part).reduce((s, x) => s + x.sev + (x.infected ? 6 : 0), 0);
/** Walk time multiplier for this person's legs. */
function walkFactor(a) { const s = partSev(a, 'gambe'); return s >= LAME_SEV ? LAME_SLOW : s >= LIMP_SEV ? LIMP_SLOW : 1; }
/** Duration multiplier for manual work with hurt hands. */
function workFactor(a, t) { return MANUAL_ACTS.has(t) && partSev(a, 'mani') >= HANDS_SEV ? HANDS_SLOW : 1; }
/** What the wounds do to the body, in the words a person would use. */
function limitsText(a) {
  const L = []; const g = partSev(a, 'gambe'), m = partSev(a, 'mani'), t = partSev(a, 'testa');
  if (g >= LAME_SEV) L.push('la gamba ferita ti regge a malapena: ogni passo è una fitta, cammini lentissimo'); else if (g >= LIMP_SEV) L.push('zoppichi: camminare è lento e fa male');
  if (m >= HANDS_SEV) L.push('con le mani ferite ogni lavoro manuale è lento e doloroso');
  if (t >= 8) L.push('la testa pulsa e fai fatica a concentrarti');
  if ((a.wounds || []).some((x) => x.infected)) L.push('una ferita infetta ti dà brividi: va pulita, altrimenti peggiora');
  return L.join('; ');
}

/* ---------- remedies ---------- */
const REMEDY_RE = /lav|pulisc|disinfett|sciacqu|bend|fasci|medica|erb|aloe|foglie|impacc|steccat|immobilizz|cura|cucit|ricuc|cenere|bollit|garza|cerott/i;
/** Chance that a proper cleaning with fresh or boiled water stops an infection; with less, the chance it does. */
const CLEAN_CURE = 0.7, ROUGH_CURE = 0.3;
/** Severity multiplier after a dressing. */
const DRESS_SEV = 0.7;
/** A character's action that cares for wounds (their own or someone else's, named in the words) treats them. */
function treatFromAction(a, t, p) {
  if (t !== 'altro' && t !== 'usa_oggetto') return; const txt = `${p.descrizione || ''} ${p.come || ''} ${p.oggetto || ''}`; if (!REMEDY_RE.test(txt)) return;
  const other = alive().find((o) => o !== a && txt.toLowerCase().includes(o.name.toLowerCase()) && dist(o.pos, a.pos) < 4); const who = other || a; if (!(who.wounds || []).length) return;
  const fresh = (G.world.spring || 0) > 5 && dist(a.pos, PLACES.sorgente.loc) < 8 || /bollit|fuoco|acqua dolce|ruscello|sorgente|kit/i.test(txt) || (G.world.custom || []).some((c) => c.supply && c.supply.kind === 'acqua' && dist(c.loc, a.pos) < 6);
  who.wounds.forEach((x) => { if (x.infected && Math.random() < (fresh ? CLEAN_CURE : ROUGH_CURE)) x.infected = false; x.sev *= DRESS_SEV; x.treated = true; });
  who.stats.ansia = clamp((who.stats.ansia || 30) - 4);
  remember(who, other ? `${descrOf(who, a)} ti ha curato le ferite${fresh ? ' con acqua pulita' : ''}` : `ti sei curato le ferite${fresh ? ' con acqua pulita' : ''}`);
  if (other) { remember(a, `hai curato le ferite di ${other.name}`); chron(`🩹 ${a.name} cura le ferite di ${other.name}.`, 'act'); }
}

/* ---------- places with hazards ---------- */
/** Per-action chance of each hazard, in its conditions; severity of the wound it leaves. */
const HAZARDS = [
  { place: /scogli|falesia|nidi/, when: (w) => w.rain > 0.2 || w.waves > 0.5, p: 0.12, tipo: 'caduta', sev: 12, testo: 'sei scivolato sulle rocce bagnate: caviglia storta e un ginocchio sbucciato', note: 'le rocce bagnate sono scivolosissime' },
  { place: /falesia|promontorio/, when: (w) => w.wind > 0.6, p: 0.08, tipo: 'caduta', sev: 15, testo: 'una raffica ti ha fatto perdere l\'equilibrio sul bordo: sei caduto battendo la schiena', note: 'con il vento forte il bordo è pericoloso' },
  { place: /palude/, when: () => true, p: 0.15, tipo: 'punture', sev: 5, testo: 'le zanzare della palude ti hanno riempito di punture che prudono', note: 'nella palude le zanzare sono feroci' },
  { place: /foresta|boscaglia|bambu/, when: () => G.h > 19.8 || G.h < 6, p: 0.1, tipo: 'taglio', sev: 9, testo: 'al buio hai sbattuto contro un ramo spezzato: un taglio sul braccio', note: 'di notte è facile ferirsi tra gli alberi' },
  { place: /spiaggia|riva/, when: () => G.h > 11 && G.h < 15, p: 0.04, tipo: 'scottatura', sev: 6, testo: 'la sabbia rovente ti ha bruciato le piante dei piedi', note: 'a mezzogiorno la sabbia scotta' },
];
/** After an action at a place: its hazard may strike, and the person learns it. */
function hazardAfterAction(a, t) {
  if (t === 'parla' || t === 'riposa' || t === 'dormi' || a.asleep) return; const here = placeOf(a.pos).name; const w = weatherNow();
  const hz = HAZARDS.find((h) => h.place.test(here) && h.when(w)); if (!hz || Math.random() > hz.p) return;
  addWound(a, hz.tipo, hz.sev, hz.testo); chron(`🤕 ${a.name} si è fatto male: ${hz.note}.`, 'act');
  a.hazards = a.hazards || {}; a.hazards[here] = hz.note;
}
/** Hazards this person has learned about places, for the mental map. */
function hazardNotes(a, k) { return a.hazards && a.hazards[k] ? [`attenzione: ${a.hazards[k]}`] : []; }

/* ---------- animal instincts ---------- */
/** Species profiles by name: diet, danger to people (0-3), shyness (0-1), nocturnal. */
const SPECIES = [
  { re: /tirannosaur|t-?rex|velocirapt|raptor|allosaur|spinosaur|dinosaur[oi] carnivor/, diet: 'carne', danger: 3, shy: 0.05 },
  { re: /brontosaur|diplodoc|brachiosaur|triceratop|stegosaur|iguanodon|sauropod|ankylosaur|anchilosaur|parasaurolof|dinosaur/, diet: 'erba', danger: 2, shy: 0.25 }, /* herbivores: dangerous only when frightened or crowded */
  { re: /squal|coccodrill|leon|tigr|orso|lup|giaguar|pantera|alligator/, diet: 'carne', danger: 3, shy: 0.1 },
  { re: /bufal|toro|ippopotam|bison|rinoceront|elefant/, diet: 'erba', danger: 2, shy: 0.3 },
  { re: /cinghial/, diet: 'onnivoro', danger: 2, shy: 0.3 },
  { re: /\brane\b|\brana\b|rospi|rospo|lucertol|lumac|vermi|topi|topo|ratt[io]|conigli|scoiattol|criceti/, diet: 'erba', danger: 0, shy: 0.85 }, /* small creatures: they eat insects and scraps, they hunt nobody */
  { re: /serpent|vipera|scorpion|vedova|tarantol|ragn/, diet: 'carne', danger: 2, shy: 0.6 },
  { re: /cane|gatto|volpe|scimmi|procion|maial/, diet: 'onnivoro', danger: 1, shy: 0.4 },
  { re: /capr|pecor|cerv|caval|asin|mucc|conigl|lepre|tartarug/, diet: 'erba', danger: 0, shy: 0.7 },
  { re: /pappagall|gabbian|corvo|uccell|gallin|anatr|pellican/, diet: 'onnivoro', danger: 0, shy: 0.6 },
  { re: /pipistrell|gufo|civett/, diet: 'carne', danger: 0, shy: 0.8, night: true },
  { re: /gigante|enorme|mostr|drago|kraken/, diet: 'carne', danger: 3, shy: 0 },
];
const DEFAULT_SPECIES = { diet: 'onnivoro', danger: 1, shy: 0.5 };
function speciesOf(name) { const n = String(name).toLowerCase(); const base = SPECIES.find((s) => s.re.test(n)) || DEFAULT_SPECIES; const big = /gigante|enorme|colossal/.test(n); return Object.assign({}, base, big ? { danger: Math.max(base.danger, 2), shy: Math.min(base.shy, 0.2) } : {}); }
/** Hunger an animal gains per game hour (0-100), hours an instinct lasts, distances (m) for fleeing and noticing people. */
const ANIMAL_HUNGER_RATE = 6, INSTINCT_HOURS = 1, FLEE_DIST = 5, NOTICE_DIST = 14;
/** Hunger above which a predator goes for a person, chance per hour it actually attacks, and the damage range. */
const PREY_HUNGER = 75, ATTACK_CHANCE = 0.25, ATTACK_DMG = [8, 25];
/** Every game hour: animals that nobody is directing follow their instincts. */
/** Herbivores of this weight (kg) or more strip the island's plants: an elephant eats about 150 kg a day, a sauropod far more. */
const BIG_GRAZER_KG = 1000;
/** Per game hour, scaled by mass in tonnes (capped at 10): brush wood and wild fruit eaten or trampled. */
const GRAZE_BRUSH = 0.05, GRAZE_FRUIT = 0.04;
function graze(c) {
  const W = G.world; const t = Math.min(10, speciesMass(c.name) / 1000);
  if (W.brush != null) W.brush = Math.max(0, W.brush - GRAZE_BRUSH * t); if (W.forestFruit != null) W.forestFruit = Math.max(0, W.forestFruit - GRAZE_FRUIT * t);
  if (c.grazeDay !== G.day) { c.grazeDay = G.day; chron(`🌿 ${c.name} bruca e calpesta la vegetazione: rami spezzati, frutti mangiati, alberelli abbattuti.`, 'act'); alive().forEach((a) => { if (!a.asleep && dist(a.pos, c.loc) < 25) remember(a, `${c.name} sta mangiando la vegetazione dell'isola: legna e frutti selvatici diminuiscono`); }); }
}
function wildHour() {
  const W = G.world; W.animalAct = W.animalAct || {}; const night = G.h > 20 || G.h < 6; const people = alive().filter((a) => !a.departed);
  const seen = new Set();
  (W.custom || []).filter((c) => c.animal && !c.dead && !c.leaving).forEach((c) => {
    const key = c.name.toLowerCase(); if (seen.has(key)) return; seen.add(key);
    const act = W.animalAct[key]; if (act && act.until > T()) return; // someone (the observer, the animal director, a scene) is directing it
    const sp = speciesOf(c.name); c.hunger = clamp((c.hunger || 30) + ANIMAL_HUNGER_RATE);
    const near = people.map((a) => ({ a, d: dist(a.pos, c.loc) })).sort((x, y) => x.d - y.d)[0];
    const set = (kind, text, extra) => { W.animalAct[key] = Object.assign({ kind, text, until: T() + INSTINCT_HOURS }, extra || {}); };
    if (sp.diet === 'erba' && typeof speciesMass === 'function' && speciesMass(c.name) >= BIG_GRAZER_KG) graze(c);
    if (c.tame) { if (c.hunger > 70) { c.hunger = 20; set('mangia', 'cerca qualcosa da mangiare vicino al campo', { luogo: 'fuoco' }); } return; }
    if (night !== !!sp.night && c.hunger < 70) { set('dorme', 'dorme'); return; }
    if (near && near.d < FLEE_DIST && sp.shy >= 0.5) { set('scappa', 'scappa dalle persone', { luogo: null }); return; }
    if (animalHunts(c, sp, set)) return; // hungry predators hunt animals they can overpower (alone or as a pack)
    if (c.hunger > PREY_HUNGER) {
      const carcass = (W.custom || []).find((x) => x.dead && !x.buried && /carcassa|resti/.test(x.name) && sp.diet !== 'erba');
      if (carcass) { c.hunger = 10; set('mangia', `mangia ${carcass.name}`, { at: carcass.loc.slice() }); return; }
      if (sp.danger >= 2 && near && near.d < NOTICE_DIST && Math.random() < ATTACK_CHANCE) {
        set('attacca', `attacca ${near.a.name}`, { chi: near.a.name, until: T() + STAGE_HOURS }); c.hunger = 40;
        const dmg = ATTACK_DMG[0] + Math.random() * (ATTACK_DMG[1] - ATTACK_DMG[0]) * (sp.danger / 3);
        stage(STAGE_HOURS, { kind: 'conseguenza', c: { chi: near.a.name, esito: 'ferito', danno: Math.round(dmg), da: c.name, descrizione: `${c.name} affamato ha attaccato ${near.a.name}` } });
        chron(`⚠️ ${c.name}, affamato, punta ${near.a.name}!`, 'event'); interrupt(near.a, `${c.name} ti sta puntando`); return;
      }
      if (sp.diet !== 'carne') { const fruitPlace = ['banani', 'papaie', 'foresta'].find((k) => PLACES[k]); if ((W.fruit || 0) >= 1 && fruitPlace) { W.fruit = Math.max(0, W.fruit - 1); c.hunger = 15; set('mangia', 'mangia la frutta', { luogo: fruitPlace }); return; } }
      if (sp.diet !== 'erba' && sp.danger <= 1 && W.custom.some((x) => x.supply && x.supply.kind === 'cibo')) { const s = W.custom.find((x) => x.supply && x.supply.kind === 'cibo' && (x.supply.perenne || x.supply.left >= 1)); if (s) { if (!s.supply.perenne) s.supply.left = Math.max(0, s.supply.left - 1); c.hunger = 15; set('mangia', `ruba da ${s.name}`, { at: s.loc.slice() }); chron(`🐾 ${c.name} ruba da ${s.name}.`, 'event'); return; } }
    }
    if (near && near.d < NOTICE_DIST && sp.shy < 0.5 && Math.random() < 0.5) { set('osserva', `osserva ${near.a.name}`, { chi: near.a.name }); return; }
    set('vaga', 'vaga');
  });
}

/* ---------- non-human diets ---------- */
/** What a non-human person eats, from the words of its sheet ("si nutre di legno"); null for ordinary people. */
function dietOf(a) {
  if (a.diet !== undefined) return a.diet; const t = `${a.persona || ''} ${a.lookText || ''}`.toLowerCase();
  const m = t.match(/(?:si nutre|nutre|vive|mangia solo|mangia soltanto|si ciba)\s+(?:di|del|della|dello|dei|delle|solo di|soltanto di)\s+([a-zà-ù]{3,20})/);
  a.diet = m && !/cib|frutt|pesc|carne|verdur|bacche/.test(m[1]) ? m[1] : null; return a.diet;
}
/** Satiety gained per meal of the non-human diet. */
const ALIEN_MEAL = 30;
/** Eating the non-human diet: wood from the pile or the brush, stones, light by day, anything else is found somewhere. */
function eatDiet(a) {
  const d = dietOf(a); if (!d) return null; const W = G.world;
  if (/legn|tronc|cortecc|rami/.test(d)) { if (W.woodPile > 0) W.woodPile--; else if (W.brush > 0) W.brush--; else return `cerchi ${d} da mangiare ma non ne trovi: la legna è finita`; }
  else if (/luce|sole/.test(d) && (G.h < 7 || G.h > 19)) return `di notte non c'è ${d}: devi aspettare l'alba`;
  a.stats.sat = clamp(a.stats.sat + ALIEN_MEAL); return `ti sei nutrito di ${d}, come fa la tua specie`;
}

/* ---------- hard things falling from the sky: people run for cover, and whoever stays out may get hit ---------- */
/** Distance (m) from a sheltered place that counts as under cover; chance per game hour of being hit when out in the open. */
/** Under a built shelter or object within 6 units you are covered; under trees or rocks you must be right there (2 units). */
const COVER_DIST = 6, COVER_DIST_AREA = 2, HIT_PER_HOUR = 0.5;
const COVER_PLACES = ['riparo', 'grotta', 'foresta', 'boscaglia', 'palme', 'palma_nord', 'palma_riparo', 'bambu'];
function coverFor(a) { const ks = COVER_PLACES.filter((k) => PLACES[k] && (k !== 'riparo' || coverAt('riparo') > 0)) /* the shelter spot covers only once a shelter stands there */.concat((G.world.custom || []).filter((c) => !c.animal && !c.dead && /tenda|capann|rifugio|tetto|ombrellon|tettoia|baracca|casa/.test(c.name.toLowerCase())).map((c) => c));
  return ks.map((k) => (typeof k === 'string' ? { name: k, loc: PLACES[k].loc } : { name: k.name, loc: k.loc, obj: true })).sort((x, y) => dist(a.pos, x.loc) - dist(a.pos, y.loc))[0] || null; }
let fxLastT = null;
/** Every game step: people react to hard things raining down. */
function fxReact() {
  const W = G.world; const now = T(); const dh = fxLastT == null ? 0 : Math.max(0, Math.min(0.5, now - fxLastT)); fxLastT = now;
  (W.effects || []).forEach((e) => { if (e.settle && !e.objAdded && now >= e.until) { e.objAdded = true; leftovers(e); } });
  const fx = (W.effects || []).filter((e) => e.hard && now < e.until); if (!fx.length) return;
  fx.forEach((e) => { const ppl = alive().filter((a) => !a.departed && (!e.loc || dist(a.pos, e.loc) < (e.radius || 20) + 4)); let ran = 0;
    ppl.forEach((a) => { const c = coverFor(a); const covered = c && dist(a.pos, c.loc) < (c.obj || c.name === 'riparo' || c.name === 'grotta' ? COVER_DIST : COVER_DIST_AREA); a.fxSeen = a.fxSeen || {};
      if (!covered && !a.fxSeen[e.id]) { a.fxSeen[e.id] = 1; if (a.asleep) { a.asleep = false; remember(a, `ti svegli di soprassalto: dal cielo cadono ${e.what}`); }
        if (c) { a.cur = null; if (a.inCircle) { a.inCircle = false; a.circleSeat = null; } a.plan = [c.obj ? { azione: 'usa_oggetto', oggetto: c.name, come: 'ci si ripara sotto', forced: true, ragionamento: 'istinto: ripararsi' } : { azione: 'vai', luogo: c.name, descrizione: `corre a ripararsi: ${c.name}`, corri: true, forced: true, ragionamento: 'istinto: ripararsi' }]; ran++; }
        remember(a, `dal cielo piovono ${e.what}: corri a ripararti`); }
      if (!covered && dh > 0 && Math.random() < HIT_PER_HOUR * dh * Math.min(2, e.size || 1)) { const h = hitBy(a, e); if (h.dmg > 0) hurt(a, h.dmg, `colpito da ${e.what}`); a.stats.umore = clamp(a.stats.umore - 4);
        interrupt(a, `ti è caduto addosso qualcosa tra i ${e.what}${h.note ? ': ' + h.note : ''}${h.dmg ? ` (${h.dmg} di salute)` : ''}`); /* the model decides how they react: anger, fear, laughter, help */ chron(`💥 ${a.name} è colpit${a.sex === 'f' ? 'a' : 'o'} da ${isCreature(e.what) ? 'uno dei ' : ''}${e.what}${h.they ? ' ' + h.they : ''}.`, 'act'); } });
    if (ran >= 2 && !e.panicSaid) { e.panicSaid = true; chron(`🏃 Piovono ${e.what}: tutti corrono a ripararsi!`, 'event'); } });
}

/** What rained down and stays becomes a real object people can pick up and use as they see fit (balls, stones, fruit...). */
function leftovers(e) {
  const W = G.world; const at = e.loc || (PLACES.spiaggia ? PLACES.spiaggia.loc : [0, 0]); const n = Math.max(2, Math.round(e.count / 3));
  if (isCreature(e.what)) { arrivalsFrom(e, at, Math.max(2, Math.round(e.count / ARRIVAL_COUNT_SHARE))); return; } /* living things: some die on impact, the others live on the island */
  const name = `${e.what} (dal cielo)`; /* neutral form: the noun may be singular, plural, masculine or feminine */ if ((W.custom || []).some((c) => c.name === name && !c.dead)) return;
  applyOps([{ tipo: 'aggiungi_oggetto', nome: name, descrizione: `circa ${n} ${e.what} sparsi per terra dopo la pioggia di oggi: si possono raccogliere e usare come si vuole`, luogo: placeOf(at).name, trasportabile: true, forma: e.parts || undefined }], 'cielo');
  alive().forEach((a) => { if (!a.asleep) remember(a, `per terra sono rimasti ${n} ${e.what}: si possono raccogliere, magari servono a qualcosa`); });
}
