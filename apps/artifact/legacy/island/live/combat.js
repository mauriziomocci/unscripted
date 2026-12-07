/* =================== combat: realistic outcomes from the balance of strength =================== */
/*
 * An attack asked by the observer, decided by the animal director or by an animal's instinct is an ATTEMPT.
 * The outcome comes from the balance of strength: body mass, natural or held weapons, training, condition
 * (health, fatigue, wounds) and numbers (a pack does what one animal cannot), plus some luck. Claude only
 * narrates; the numbers decide. The observer can force fate with the "⚡ Il destino vince" switch, and then
 * requests happen as asked. Damage stays: a wounded animal or person is weaker next time.
 * Inside the engine closure, after nature.js. No DOM.
 */

/** Typical adult body mass (kg) by species words; size words or the drawn size scale it by size^3. */
const SPECIES_MASS = [
  [/brachiosaur|brontosaur|diplodoc|sauropod/, 25000], [/tirannosaur|t-?rex|spinosaur/, 7000], [/triceratop|stegosaur|ankylosaur|anchilosaur|parasaurolof|iguanodon/, 5000], [/velocirapt|raptor/, 15], [/allosaur/, 2000], [/dinosaur/, 4000],
  [/\brane\b|\brana\b|rospi|rospo|lucertol/, 0.05], [/topi|topo|criceti/, 0.03], [/ratt[io]/, 0.3], [/lumac|vermi/, 0.01], [/pesce|pesci/, 1], [/scoiattol/, 0.4],
  [/formic|zanzar|mosch|ape|vesp|scarafagg|cavallett|scarabe/, 0.002], [/ragn|scorpion|vedova|tarantol/, 0.05], [/granch/, 1], [/pappagall|gabbian|corvo|uccell|civett|gufo|pipistrell/, 0.8],
  [/gatto|gatta|gattin/, 4.5], [/serpent|vipera/, 3], [/coniglio|lepre/, 2.5], [/volpe/, 7], [/scimmi/, 10], [/cane|cagnol/, 15], [/lupo/, 40], [/capr|pecor/, 45],
  [/maial|cinghial/, 90], [/tartarug/, 80], [/cervo|daino/, 120], [/leon|tigr|giaguar|pantera/, 190], [/squal|coccodrill|alligator/, 300], [/orso/, 300], [/caval|asin|mul/, 400], [/toro|mucc|bufal/, 600],
  [/ippopotam/, 1500], [/elefant/, 4000], [/drago|kraken|mostr/, 2000],
];
const VENOM_RE = /vipera|serpent|scorpion|vedova|tarantol|ragn|medus/;
const PREDATOR_RE = /leon|tigr|giaguar|pantera|lupo|orso|squal|coccodrill|alligator|cane|gatto|volpe|drago|mostr/;
/** Exponent of mass in strength (allometric: strength grows slower than weight). */
const MASS_EXP = 0.67;
/** Weapon multipliers: natural predator weapons, venom (partly ignores size), and tools held by people. */
const PREDATOR_W = 1.6, VENOM_W = 6;
const TOOL_W = [[/lancia|arpione|fiocina/, 2.2], [/machete|ascia|accetta|scure/, 2], [/coltello|pugnale|lama/, 1.7], [/arco|fionda/, 1.6], [/bastone|clava|mazza|remo|spranga/, 1.3]];
/** Training multipliers from a person's sheet. */
const SKILL = [[/soldat|militar|marine|lottator|pugil|boxe|karate|judo|arti marziali|guardia del corpo|buttafuori/, 1.7], [/cacciator|poliziott|carabinier|vigile del fuoco|pompier|atlet|sportiv|rugby|bodybuild|palestra/, 1.35], [/contadin|muratore|pescator|marinai|operai|boscaiol/, 1.15]];
/** Exponent of numbers: ten attackers are strong, but less than ten times one. */
const GROUP_EXP = 0.85;
/** Spread of luck (log-normal sigma): fights are uncertain. */
const LUCK_SIGMA = 0.35;
/** Strength ratio thresholds: below REPELLED the attacker is beaten back, below WOUNDS it only wounds, below DOMINATES it is a real fight. */
const REPELLED = 0.35, WOUNDS = 0.8, DOMINATES = 1.6;
/** Most damage (health points) dealt by someone who only wants to hurt, not kill. */
const WOUND_CAP = 35;
/** Share of the prey's mass the eaters must reach together to eat it (otherwise they only tear off a bite). */
const EAT_MASS_SHARE = 0.25;

const NUM_WORDS = { due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, venti: 20, cento: 100 };
/** "10 cani", "dieci cani", "un branco di lupi": how many attack. */
function countIn(text) { const t = String(text).toLowerCase(); const m = t.match(/\b(\d{1,3})\b/); if (m) return Math.max(1, Number(m[1])); const w = Object.keys(NUM_WORDS).find((k) => new RegExp(`\\b${k}\\b`).test(t)); if (w) return NUM_WORDS[w]; return /branco|stormo|sciame|muta|gruppo|orda/.test(t) ? 6 : 1; }
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
function speciesMass(name) { const n = String(name).toLowerCase(); const row = SPECIES_MASS.find(([re]) => re.test(n)); let m = row ? row[1] : 20; if (/gigante|enorme|colossal|grande come un cavallo/.test(n)) m *= 40; else if (/grande|grosso/.test(n)) m *= 3; else if (/piccol|cucciol|minuscol/.test(n)) m *= 0.3; return m; }

/**
 * The fighting profile of whoever a name refers to: a person, the dog, an added animal (all of the same name fight
 * together when the text is plural), or a species guessed from words.
 */
function fighter(nameText) {
  const text = String(nameText || ''); const W = G.world; const n0 = countIn(text);
  const p = byName(text);
  if (p) { const t = `${p.persona || ''} ${p.kind || ''}`.toLowerCase(); const age = p.age || 35; const fem = p.sex === 'f' || p.gender === 'f';
    let mass = age < 12 ? 30 : age < 16 ? 50 : fem ? 62 : 75; mass *= Math.pow((p.look && p.look.body && p.look.body.height) || 1, 3);
    const skill = (SKILL.find(([re]) => re.test(t)) || [0, 1])[1] * (age > 70 ? 0.7 : age > 60 ? 0.85 : 1);
    const items = `${(p.inv && p.inv.items || []).join(' ')} ${(p.gear || []).join(' ')}`.toLowerCase(); const weapon = (TOOL_W.find(([re]) => re.test(items)) || [0, 1])[1];
    const cond = (p.stats.hp / 100) * (0.6 + 0.4 * p.stats.en / 100) / walkFactor(p);
    return { label: p.name, kind: 'person', ref: p, n: 1, mass, weapon, skill, cond };
  }
  if (/cane|cani|cagnol/.test(text.toLowerCase()) && !findAnimal(text)) { const n = Math.max(n0, W.dog ? 1 : 0) || 1; return { label: n > 1 ? `${n} cani` : 'il cane', kind: 'dog', ref: W.dog ? 'cane' : null, n, mass: 15, weapon: PREDATOR_W, skill: 1, cond: W.dogHurt ? 0.6 : 1 }; }
  const c = findAnimal(text) || findAnimal(text.replace(/^\s*\d+\s*/, '').replace(/i\b/, 'o')) || findAnimal(text.replace(/^\s*\d+\s*/, '').replace(/e\b/, 'a')); const nm = c ? c.name : text;
  const same = c ? (W.custom || []).filter((x) => x.animal && !x.dead && x.name === c.name).length : 0;
  const n = Math.max(n0, /\b\w+[ie]\b/.test(text) && same > 1 ? same : 1);
  const mass = speciesMass(nm) * (c && c.size && !/gigante|enorme|colossal|grande|grosso|piccol/.test(nm.toLowerCase()) ? Math.pow(c.size, 3) : 1);
  const low = nm.toLowerCase(); const weapon = VENOM_RE.test(low) ? VENOM_W : PREDATOR_RE.test(low) ? PREDATOR_W : 1;
  return { label: n > 1 && c ? `${n} ${pluralIt(nm)}` : nm, kind: 'animal', ref: c || null, n, mass, weapon, skill: 1, cond: c ? Math.max(0.15, (c.hp == null ? 100 : c.hp) / 100) : 1 };
}
/** "gatto gigante" → "il gatto gigante"; names, numbers and phrases that already have an article stay as they are. */
function withArticle(label) { const t = String(label); if (/^(il|lo|la|i|gli|le|l'|un|una|uno)\b|^\d|^[A-ZÀ-Ý]/.test(t)) return t; const w = t.split(' ')[0]; return (/a$/.test(w) ? 'la ' : /^[aeiou]/i.test(w) ? "l'" : /^(s[^aeiou]|z|gn|ps|x|y)/i.test(w) ? 'lo ' : 'il ') + t; }
/** Fighting strength of a profile. */
function strength(f) { return Math.pow(f.mass, MASS_EXP) * f.weapon * f.skill * f.cond * Math.pow(f.n, GROUP_EXP); }

/** Damage to a fighter that stays: people lose health, animals lose their own health, the dog gets hurt. */
function harm(f, dmg, cause) {
  if (dmg <= 0) return false;
  if (f.kind === 'person') { hurt(f.ref, dmg, cause); f.ref.injury = String(cause).slice(0, 120); remember(f.ref, cause); return f.ref.stats.hp <= 0; } /* death itself is declared by realFight */
  if (f.kind === 'dog') { if (!G.world.dog) return false; if (dmg >= 45) return true; G.world.dogHurt = true; return false; }
  if (f.ref) { f.ref.hp = clamp((f.ref.hp == null ? 100 : f.ref.hp) - dmg); f.ref.hurt = true; return f.ref.hp <= 0; }
  return false;
}

/**
 * Resolves an attack of `by` on `who` with the intent in `esito` (kill, eat, wound). Returns the outcome line,
 * or null when it cannot be resolved here (unknown fighters, or fate forced by the observer).
 */
function realFight(c) {
  const es = String(c.esito || '').toLowerCase(); if (!c.da || !/mort|uccis|mangiat|divorat|sbranat|ferit|attacc/.test(es)) return null;
  if (c.forzato || G.world.forceFate) return null; // the observer forced fate (the ⚡ switch): the request happens as asked
  const wantsEat = /mangiat|divorat|sbranat/.test(es), wantsKill = wantsEat || /mort|uccis/.test(es);
  const A = fighter(c.da), D = fighter(c.chi); if (!D.ref && D.kind !== 'person') return null;
  A.label = withArticle(A.label); D.label = withArticle(D.label); const pl = A.n > 1; const cap = (d) => (wantsKill ? d : Math.min(d, WOUND_CAP)); /* who only wants to hurt stops before killing */ const v = (one, many) => (pl ? many : one); const su = (x) => x.replace(/^il /i, 'sul ').replace(/^la /i, 'sulla ').replace(/^lo /i, 'sullo ').replace(/^l'/i, "sull'").replace(/^i /i, 'sui ').replace(/^(?!sul|sull|sui)/, 'su ');
  const r = strength(A) / Math.max(0.001, strength(D)) * Math.exp(gauss() * LUCK_SIGMA);
  let line, dead = false, eaten = false;
  if (r < REPELLED) {
    const back = Math.round(10 + 40 * (1 - r / REPELLED)); const aDead = harm(A, back, `${D.label} ha respinto l'attacco`);
    line = `${A.label} ${v('si lancia', 'si lanciano')} ${su(D.label)}, ma ${v('è troppo debole', 'sono troppo deboli')}: ${aDead ? v('viene ucciso', 'uno viene ucciso') : v('viene respinto e scappa ferito', 'vengono respinti e scappano feriti')}`;
    if (aDead && A.kind !== 'person') animalOutcome(A.kind === 'dog' ? 'cane' : A.ref ? A.ref.name : A.label, 'morto', line, D.label);
  } else if (r < WOUNDS) {
    dead = harm(D, cap(Math.round(12 + 30 * r)), `ferito da ${A.label}`); harm(A, Math.round(12 * (1 - r)), `ferito lottando con ${D.label}`);
    line = dead ? `${A.label} ${v('riesce', 'riescono')}, con fatica, a uccidere ${D.label} già indebolito` : `${A.label} ${v('ferisce', 'feriscono')} ${D.label}, ma non ${v('riesce', 'riescono')} ad abbatterlo: ora è più debole`;
  } else if (r < DOMINATES) {
    harm(A, Math.round(15 * (DOMINATES - r)), `ferito lottando con ${D.label}`);
    const killChance = wantsKill ? (r - WOUNDS) / (DOMINATES - WOUNDS) * 0.6 : 0;
    dead = Math.random() < killChance || harm(D, cap(Math.round(25 + 25 * r)), `ferito da ${A.label}`);
    line = dead ? `dopo una lotta violenta ${A.label} ${v('uccide', 'uccidono')} ${D.label}` : `lotta violenta: ${A.label} e ${D.label} si feriscono a vicenda, nessuno ha la meglio`;
  } else { dead = wantsKill || harm(D, cap(Math.round(40 + 20 * r)), `ferito da ${A.label}`); line = dead ? `${A.label} ${v('ha', 'hanno')} la meglio senza fatica ${su(D.label)}` : `${A.label} ${v('ferisce', 'feriscono')} gravemente ${D.label}`; }
  if (dead && wantsEat) { eaten = A.mass * A.n >= EAT_MASS_SHARE * D.mass; if (!eaten) line += `, ma è troppo grande per mangiarlo: ne ${v('strappa', 'strappano')} solo qualche boccone`; }
  if (A.kind === 'person' && A.ref.alive && A.ref.stats.hp <= 0) die(A.ref, `ucciso da ${D.label}`);
  if (D.kind === 'person') { if (dead && D.ref.alive) { D.ref.stats.hp = 0; die(D.ref, `ucciso da ${A.label}`); } chron(`⚔️ ${line}.`, dead ? 'death' : 'event'); alive().forEach((a) => { if (!a.asleep) remember(a, `vedi: ${line}`); }); interruptAll(line); return line; }
  if (dead) animalOutcome(D.kind === 'dog' ? 'cane' : D.ref.name, eaten ? 'mangiato' : 'morto', line, A.label);
  else if (D.kind === 'dog') G.world.dogHurt = true;
  chron(`🐾 ${line}.`, dead ? 'death' : 'event'); alive().forEach((a) => { if (!a.asleep) remember(a, `vedi: ${line}`); }); interruptAll(line);
  return line;
}
