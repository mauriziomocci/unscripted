/* ---------- production panel: the observer's games (challenges, notes, polls, packages, stars and lemons, bets) ----------
 * Rendering and input only: every rule lives in the engine (ENG.prod).
 */
const PRODUI = (() => {
  const card = document.createElement('div'); card.id = 'prodCard'; card.className = 'card'; card.hidden = true; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Giochi della produzione'); document.body.appendChild(card);
  const POLLS = ['Chi è il più simpatico oggi?', 'Chi è il più pigro?', 'Chi è il più furbo?', 'Chi formerà una coppia?', 'Chi ha fatto la figuraccia peggiore?'];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const toast = (msg) => { const t = $('toast'); if (!t) return; t.textContent = msg; t.style.display = 'block'; clearTimeout(t._h); t._h = setTimeout(() => { t.style.display = 'none'; }, 5000); };
  const people = () => (ENG.G ? ENG.G.agents.filter((a) => a.alive && !a.departed) : []);
  const opts = (list, sel) => list.map(([v, l]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');
  const who = () => opts(people().map((a) => [a.name, a.name]));
  function render() {
    const P = ENG.prod; const st = P.state(); const ch = st.challenge;
    const bets = (st.bets || []).slice(-6).reverse().map((b) => `<div class="ev">🎲 ${esc(b.text)} — <b>${b.yes ? 'sì' : 'no'}</b> · ${b.done ? esc(b.result) : `si decide alle ${ENG.fmtH(b.to)}`}</div>`).join('');
    card.innerHTML = `<div class="row" style="justify-content:space-between"><h3 style="margin:0">🎭 Giochi della produzione</h3><button id="prodClose" aria-label="Chiudi">✕</button></div>
<div class="legend">I naufraghi decidono da soli come reagire. Tu lanci sfide, mandi biglietti, premi e punisci.</div>
<fieldset><legend>🏁 Sfida</legend>${ch ? `<div class="ev">In corso fino alle ${ENG.fmtH(ch.to)}: <b>${esc(ch.text)}</b></div>` : ''}
<input id="pcText" placeholder="es. chi pesca più pesci entro mezzogiorno" style="width:100%"><div class="row">Premio <select id="pcPrize">${opts(Object.entries(P.PRIZES).map(([k, v]) => [k, v]))}</select></div>
<div class="row">Penitenza <select id="pcPen">${opts(Object.entries(P.PENALTIES).map(([k, v]) => [k, v]))}</select> Ore <select id="pcHours">${opts([['1', '1'], ['2', '2'], ['3', '3'], ['6', '6'], ['12', '12']], '3')}</select><button id="pcGo">Lancia</button></div></fieldset>
<fieldset><legend>⭐ Stelle e 🍋 limoni</legend><div class="row" style="flex-wrap:wrap;gap:6px">${people().map((a) => `<span class="chip">${esc(a.name)} <button data-star="${esc(a.name)}" title="Un premio: cibo e morale">⭐</button><button data-lemon="${esc(a.name)}" title="Un dispetto: morale giù">🍋</button></span>`).join('')}</div></fieldset>
<fieldset><legend>✉️ Biglietto anonimo</legend><div class="row"><select id="pnWho">${who()}</select><input id="pnText" placeholder="es. qualcuno ti ha rubato il cocco" style="flex:1"><button id="pnGo">Lascia</button></div></fieldset>
<fieldset><legend>📊 Sondaggio del pubblico</legend><div class="row"><select id="ppQ">${opts(POLLS.map((q) => [q, q]))}<option value="">Altra domanda…</option></select><input id="ppOther" placeholder="la tua domanda" hidden style="flex:1"></div><div class="row"><select id="ppWho">${who()}</select><button id="ppGo">Annuncia</button></div></fieldset>
<fieldset><legend>📦 Pacco della produzione</legend><div class="row"><input id="pkText" placeholder="es. una parrucca, un ukulele, un manuale di danza" style="flex:1"><button id="pkGo">Spedisci</button></div></fieldset>
<fieldset><legend>🎭 Penitenza diretta</legend><div class="row"><select id="pyWho">${who()}</select><select id="pyKind">${opts(Object.entries(P.PENALTIES).map(([k, v]) => [k, v]))}</select><button id="pyGo">Applica</button></div></fieldset>
<fieldset><legend>🎲 Scommesse — punti: <b>${st.points || 0}</b></legend><div class="row"><input id="pbText" placeholder="es. Bruno cadrà in acqua" style="flex:1"><select id="pbYes"><option value="1">succederà</option><option value="0">non succederà</option></select><select id="pbHours">${opts([['3', '3 h'], ['6', '6 h'], ['12', '12 h'], ['24', '24 h']], '6')}</select><button id="pbGo">Scommetti</button></div>${bets}</fieldset>`;
  }
  function open() { if (!ENG.G) return; render(); card.hidden = false; }
  card.addEventListener('change', (e) => { if (e.target.id === 'ppQ') $('ppOther').hidden = !!e.target.value; });
  card.addEventListener('click', (e) => {
    const P = ENG.prod; const t = e.target; const v = (id) => ($(id) ? $(id).value.trim() : '');
    if (t.id === 'prodClose') { card.hidden = true; return; }
    if (t.dataset.star || t.dataset.lemon) { const n = t.dataset.star || t.dataset.lemon; toast(P.reward(n, t.dataset.star ? 'star' : 'lemon') ? `${t.dataset.star ? '⭐' : '🍋'} a ${n}` : `Oggi ${n} ha già ricevuto ${t.dataset.star ? 'una stella' : 'un limone'}`); return; }
    if (t.id === 'pcGo') { if (!v('pcText')) return toast('Scrivi la sfida'); P.startChallenge(v('pcText'), v('pcPrize'), v('pcPen'), v('pcHours')); toast('🏁 Sfida lanciata'); }
    else if (t.id === 'pnGo') { if (!v('pnText')) return toast('Scrivi il biglietto'); P.anonNote(v('pnWho'), v('pnText')); toast(`✉️ Biglietto lasciato a ${v('pnWho')}`); }
    else if (t.id === 'ppGo') { const q = v('ppQ') || v('ppOther'); if (!q) return toast('Scrivi la domanda'); P.quickPoll(q, v('ppWho')); toast('📊 Il conduttore annuncia il risultato'); }
    else if (t.id === 'pkGo') { if (!v('pkText')) return toast('Cosa c\'è nel pacco?'); toast('📦 Il pacco sta arrivando…'); P.prodPackage(v('pkText')).then(() => toast('📦 Pacco consegnato al campo')).catch(() => toast('📦 Il pacco non è arrivato: riprova più tardi')); }
    else if (t.id === 'pyGo') { P.penalty(v('pyWho'), v('pyKind')); toast(`🎭 Penitenza per ${v('pyWho')}`); }
    else if (t.id === 'pbGo') { if (!v('pbText')) return toast('Su cosa scommetti?'); P.placeBet(v('pbText'), v('pbYes') === '1', v('pbHours')); toast('🎲 Scommessa registrata'); }
    else return;
    render();
  });
  const btn = $('prodBtn'); if (btn) btn.onclick = () => (card.hidden ? open() : (card.hidden = true));
  return { open, render };
})(); window._PRODUI = PRODUI; // test hook
