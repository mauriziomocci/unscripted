/* ---------- tools in use: what a person holds while doing something, and what could help with their problems ----------
 * People own and find objects, but a model asked to choose tends to forget them. Two fixes: the action itself picks
 * up the right tool when the person has it (and everyone can see it in their hand), and the prompt points out, for each
 * pressing problem, which of the things at hand could help. Using them remains the character's choice.
 */
/** Which objects serve which action. The first item the person has (or finds within reach) that matches is used. */
const TOOL_FOR = [
  [/taglia_legna|abbatti_palma|costruisci|crea|ripara/, /ascia|accetta|machete|coltello|sega|martello|pala|corda|chiod|nastro/i],
  [/pesca|cerca_esche/, /canna|lenza|amo|fiocina|arpione|lancia|rete|retino/i],
  [/accendi_fuoco|fuoco|cucina/, /accendin|fiammifer|lente|acciarino|pietra focaia|lanterna|torcia/i],
  [/bevi|raccogli_acqua|pioggia/, /bottigli|borraccia|pentol|secchio|tanica|recipient|cassa vuota|ciotola/i],
  [/segnal|sos|sbraccia/, /specchi|fischiett|razzo|torcia|lanterna|bandier|telo/i],
  [/raccogli_cocco|raccogli_frutti/, /coltello|machete|cesto|sacca|zaino/i],
  [/cura|medica|benda/, /kit|cerott|bend|disinfett|medicin|aspirin|garza/i],
  [/caccia|attacca/, /lancia|arco|fionda|coltello|machete|ascia|bastone/i],
  [/dormi|riposa/, /coperta|sacco a pelo|telo|amaca|cuscino/i],
];
/** Which kinds of object help with which pressing problem (keys of the mind's needs). */
const HELP_FOR = { sete: /bottigli|borraccia|pentol|secchio|tanica|recipient|telo|cassa vuota|ciotola/i, fame: /canna|lenza|amo|fiocina|lancia|rete|coltello|scatolett|razion|barrett/i, freddo: /accendin|fiammifer|lente|coperta|giacca|telo|sacco a pelo/i, caldo: /cappello|telo|ombrell|occhial/i, sfinito: /coperta|amaca|sacco a pelo|telo/i, dolore: /kit|cerott|bend|disinfett|medicin|aspirin|garza/i };
function itemsAtHand(a) { return a.inv.items.filter((x) => !/bagnato|vuot|rott/.test(x)).concat((G.world.custom || []).filter((c) => !c.animal && !c.dead && dist(a.pos, c.loc) < 4 && !(c.inCrate && G.world.crateOpened === false)).map((c) => c.name)); }
/** The tool used for this action, if the person has one at hand. Counted as used, so the prompt shows the habit. */
function toolFor(a, t, x) {
  const named = x && (x.oggetto || x.con || x.strumento); const items = itemsAtHand(a);
  if (named) { const hit = items.find((i) => i.toLowerCase().includes(String(named).toLowerCase().slice(0, 12))); if (hit) return hit; }
  const row = TOOL_FOR.find(([act]) => act.test(t)); if (!row) return null;
  return items.find((i) => row[1].test(i)) || null;
}
function noteTool(a, tool) { if (!tool) return; a.usedObjs = a.usedObjs || {}; a.usedObjs[tool] = (a.usedObjs[tool] || 0) + 1; }
/** For the prompt: for each pressing problem, the things at hand that could help. Empty when nothing applies. */
function helpText(a) {
  const P = (a.problems || []).filter((p) => p.key && HELP_FOR[p.key]); if (!P.length) return '';
  const all = a.inv.items.concat((G.world.custom || []).filter((c) => !c.animal && !c.dead && (dist(a.pos, c.loc) < 12 || (c.knownBy || []).includes(a.name))).map((c) => c.name));
  const L = P.map((p) => { const hits = [...new Set(all.filter((i) => HELP_FOR[p.key].test(i)))].slice(0, 4); return hits.length ? `- ${p.what}: potresti usare ${hits.join(', ')}` : null; }).filter(Boolean);
  return L.length ? `COSE A PORTATA DI MANO CHE POTREBBERO AIUTARTI ADESSO (le vedi o ce le hai; pensa a come usarle davvero, con {"azione":"usa_oggetto",...} o dentro l'azione che fai):\n${L.join('\n')}\n` : '';
}
