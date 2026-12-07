/* backup.js — one file with everything the player owns: the character archive and every saved game, book, series
   and preference. Used to move the game to another place where it runs with its own storage (the app installed on
   the computer, another browser, another computer). Restoring adds and replaces, it never deletes what is not in
   the file. */
const BACKUP_FORMAT = 'esperimento-sociale/backup-1';
/** Saved data of the game lives under these key prefixes; nothing else in the browser storage is read or written. */
const BACKUP_PREFIXES = ['isola-', 'talk-', 'venture-', 'romanzo-'];
/** Largest file accepted on restore (characters of many novels and ten books fit well below this). */
const BACKUP_MAX = 30 * 1024 * 1024;

const backupKeyOk = (k) => typeof k === 'string' && BACKUP_PREFIXES.some((p) => k.startsWith(p)) && k.length < 80;

/** Everything to save, as a plain object. */
async function backupMake() {
  await ARCH.ready; const storage = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (backupKeyOk(k)) storage[k] = localStorage.getItem(k); }
  return { format: BACKUP_FORMAT, at: new Date().toISOString(), chars: JSON.parse(JSON.stringify(ARCH.chars)), storage };
}
/** Counts shown to the player before saving or restoring. */
function backupCounts(b) {
  const get = (k) => { try { return JSON.parse(b.storage[k] || 'null'); } catch (e) { return null; } };
  const books = get('romanzo-libri'), series = get('romanzo-serie');
  return { chars: (b.chars || []).length, books: Array.isArray(books) ? books.length : 0, series: Array.isArray(series) ? series.length : 0, keys: Object.keys(b.storage || {}).length };
}
async function backupDownload() {
  const b = await backupMake(); const n = backupCounts(b); const day = new Date().toISOString().slice(0, 10);
  const r = await saveFile(`esperimento-sociale-${day}.json`, JSON.stringify(b));
  if (r === 'saved') toastMsg(`💾 Copia salvata: ${n.chars} personaggi, ${n.books} libri, ${n.series} serie e tutte le partite. Lo trovi nella cartella dei download.`);
}
/** Checks a backup file; returns the cleaned backup or throws with a message for the player. */
function backupCheck(text) {
  if (text.length > BACKUP_MAX) throw new Error('il file è troppo grande');
  let b; try { b = JSON.parse(text); } catch (e) { throw new Error('non è un file di copia valido'); }
  if (!b || b.format !== BACKUP_FORMAT) throw new Error('non è una copia di Esperimento sociale');
  const chars = (Array.isArray(b.chars) ? b.chars : []).filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && typeof c.name === 'string');
  const storage = {}; Object.entries(b.storage && typeof b.storage === 'object' ? b.storage : {}).forEach(([k, v]) => { if (backupKeyOk(k) && typeof v === 'string') storage[k] = v; });
  return { format: b.format, at: String(b.at || ''), chars, storage };
}
/** Writes a checked backup: characters by id (added or replaced), then every saved game key. Reloads the page. */
async function backupApply(b) {
  await ARCH.ready; let stored = 0;
  /* a fresh install has already loaded the ready-made crew with new codes: the same person (name and era) from the
     file takes their place, so nobody is doubled */
  const key = (c) => `${normName(c.name)}|${archEra(c)}`; const incoming = new Set(b.chars.map(key)); const ids = new Set(b.chars.map((c) => c.id));
  const doubles = ARCH.chars.filter((c) => !ids.has(c.id) && incoming.has(key(c))).map((c) => c.id);
  ARCH.chars = ARCH.chars.filter((c) => !doubles.includes(c.id));
  b.chars.forEach((c) => { const i = ARCH.chars.findIndex((x) => x.id === c.id); if (i >= 0) ARCH.chars[i] = c; else ARCH.chars.push(c); });
  /* one transaction for the whole archive, and the page reloads only after it has been written */
  let ok = true;
  if (ARCH.idb) ok = await new Promise((res) => { try { const tx = ARCH.idb.transaction('chars', 'readwrite'); const st = tx.objectStore('chars'); doubles.forEach((id) => st.delete(id)); b.chars.forEach((c) => st.put(JSON.parse(JSON.stringify(c)))); tx.oncomplete = () => res(true); tx.onerror = tx.onabort = () => res(false); } catch (e) { res(false); } });
  else ok = archPersist();
  if (!ok) { toastMsg('⚠ Non sono riuscito a scrivere l\'archivio dei personaggi: il ripristino si ferma qui.'); return false; }
  Object.entries(b.storage).forEach(([k, v]) => { try { localStorage.setItem(k, v); stored++; } catch (e) { /* counted below */ } });
  if (stored < Object.keys(b.storage).length) toastMsg('⚠ Spazio del browser pieno: alcune partite non sono state ripristinate.');
  /* the island and the open games read their saves at start */
  setTimeout(() => location.reload(), 300); return true;
}
/** Shows what a checked backup contains and restores it on confirmation. `from` names the source for the player. */
function backupConfirm(b, title, from) {
  const n = backupCounts(b);
  const el = funCard(title, `<p>${from}${b.at ? ` (copia del ${esc(b.at.slice(0, 10))})` : ''} contiene ${n.chars} personaggi, ${n.books} libri, ${n.series} serie e ${n.keys} salvataggi di partite e preferenze.</p><p>I personaggi con lo stesso codice e le partite salvate vengono sostituiti da quelli della copia; il resto resta com'è. La pagina poi si ricarica.</p><p><button id="bkGo" class="primary">Ripristina</button> <button id="bkNo">Annulla</button></p>`);
  el.style.zIndex = 90; $('bkNo').onclick = () => { el.hidden = true; }; $('bkGo').onclick = () => { $('bkGo').disabled = true; toastMsg('📂 Ripristino in corso…', true); backupApply(b); };
}
/** «📂 Ripristina da file»: pick the file, show what it contains, restore on confirmation. */
function backupPick() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.json,application/json';
  inp.onchange = async () => { const f = inp.files && inp.files[0]; if (!f) return; let b;
    try { b = backupCheck(await f.text()); } catch (e) { toastMsg('⚠ Ripristino non possibile: ' + e.message + '.'); return; }
    backupConfirm(b, '📂 Ripristina da file', `Il file <b>${esc(f.name)}</b>`);
  };
  inp.click();
}

/* ---- cloud copy: the artifact's own private store, the same for the page in Claude and the installed app ---- */
/** Characters per stored piece: a document holds at most 256 KiB, and accented text and JSON escapes can double
    the bytes of a character, so 60 000 leaves a wide margin. */
const CLOUD_PART = 60000;
/** Seconds to wait for the store before telling the player it cannot be reached. */
const CLOUD_WAIT = 10000;
const cloudTimeout = (p, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(what)), CLOUD_WAIT))]);
/** The player's private collection, or null with a message when the store is not available here. */
async function cloudHome() {
  const fail = (m) => { toastMsg('⚠ ' + m); return null; };
  if (!window.claude || typeof window.claude.use !== 'function') return fail('Il salvataggio nel cloud funziona solo dentro Claude (pagina o app installata).');
  let db, user;
  try { [db, user] = await cloudTimeout(Promise.all([window.claude.use('db'), window.claude.use('user')]), 'nessuna risposta'); } catch (e) { return fail('Il cloud non risponde: riprova tra poco.'); }
  if (!db || !user) return fail('Il cloud non è disponibile qui: serve essere collegati a Claude.');
  let id; try { id = await cloudTimeout(user.id(), 'nessuna risposta'); } catch (e) { id = null; }
  if (!id) return fail('Non riesco a riconoscere il tuo account: il cloud non è disponibile qui.');
  return db.collection('data/users/' + id);
}
/** «☁ Salva nel cloud»: the pieces of a new copy first, then the index that points to them, then the old pieces go. */
async function backupCloudSave() {
  const col = await cloudHome(); if (!col) return;
  toastMsg('☁ Salvataggio nel cloud…', true);
  try {
    const b = await backupMake(); const n = backupCounts(b); const text = JSON.stringify(b);
    const gen = Date.now().toString(36); const parts = Math.ceil(text.length / CLOUD_PART);
    const meta = col.doc('backup-meta'); const old = await cloudTimeout(meta.get(), 'nessuna risposta'); const prev = old.exists ? { ...old.data() } : null;
    for (let i = 0; i < parts; i++) await cloudTimeout(col.doc(`backup-${gen}-${i}`).set({ t: text.slice(i * CLOUD_PART, (i + 1) * CLOUD_PART) }), 'scrittura troppo lenta');
    await cloudTimeout(meta.set({ format: BACKUP_FORMAT, at: b.at, gen, parts, counts: n }), 'scrittura troppo lenta');
    /* an interrupted save leaves the previous copy intact, because the index changes only at the end */
    if (prev && prev.gen && prev.gen !== gen) for (let i = 0; i < (prev.parts || 0); i++) { try { await col.doc(`backup-${prev.gen}-${i}`).delete(); } catch (e) { /* a leftover piece is harmless: nothing points to it */ } }
    toastMsg(`☁ Copia nel cloud salvata: ${n.chars} personaggi, ${n.books} libri, ${n.series} serie e tutte le partite. Nell'app installata premi «☁ Recupera dal cloud».`);
  } catch (e) { toastMsg('⚠ Salvataggio nel cloud non riuscito: ' + (e && (e.message || e.code) || 'errore') + '.'); }
}
/** «☁ Recupera dal cloud»: reassemble the latest copy, check it like a file, restore on confirmation. */
async function backupCloudLoad() {
  const col = await cloudHome(); if (!col) return;
  toastMsg('☁ Lettura dal cloud…', true);
  try {
    const m = await cloudTimeout(col.doc('backup-meta').get(), 'nessuna risposta');
    if (!m.exists) { toastMsg('☁ Nel cloud non c\'è ancora nessuna copia: salvala prima da dove hai i personaggi.'); return; }
    const meta = m.data(); const parts = Number(meta.parts) || 0; let text = '';
    if (typeof meta.gen !== 'string' || parts < 1 || parts > 2000) throw new Error('copia nel cloud incompleta');
    for (let i = 0; i < parts; i++) { const d = await cloudTimeout(col.doc(`backup-${meta.gen}-${i}`).get(), 'lettura troppo lenta'); const t = d.exists && d.data().t; if (typeof t !== 'string') throw new Error('copia nel cloud incompleta'); text += t; }
    const b = backupCheck(text);
    backupConfirm(b, '☁ Recupera dal cloud', 'La copia nel cloud');
  } catch (e) { toastMsg('⚠ Recupero dal cloud non riuscito: ' + (e && (e.message || e.code) || 'errore') + '.'); }
}
/* for the browser tests */
if (typeof window !== 'undefined') window.__backup = { backupCloudSave, backupCloudLoad, backupMake, backupCheck, backupApply, archCount: () => ARCH.ready.then(() => ARCH.chars.length) };
if (typeof module !== 'undefined') module.exports = { backupCheck, backupCounts, BACKUP_FORMAT };
