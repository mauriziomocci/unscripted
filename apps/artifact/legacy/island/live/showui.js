/* ---------- reality show layer: switch, on-screen graphics, audience vote (rendering only; rules live in the engine) ---------- */
const SHOWUI = (() => {
  /** Seconds a TV banner stays on screen; refresh interval (ms) of the overlay. */
  const BANNER_SECONDS = 9, TICK_MS = 500;
  const css = document.createElement('style');
  css.textContent = `#showHud{position:fixed;top:86px;left:50%;transform:translateX(-50%);z-index:40;background:#141018ee;color:#fff;border-radius:999px;padding:5px 14px;font:600 13px system-ui;display:none;gap:10px;align-items:center;box-shadow:0 4px 14px #0006}
#showHud .live{background:#e3263b;border-radius:4px;padding:1px 6px;font-size:11px;letter-spacing:.08em;animation:shPulse 1.6s infinite}
@keyframes shPulse{50%{opacity:.55}}
#showBanner{position:fixed;z-index:41;display:none;color:#fff;font:15px/1.35 system-ui;filter:drop-shadow(0 6px 18px #0008);pointer-events:none}
#showBanner.st-sub{left:50%;transform:translateX(-50%);max-width:min(760px,78vw);text-align:center}
#showBanner.st-sub .tag{border-radius:4px;font-size:10px;padding:2px 8px;margin-bottom:4px}
#showBanner.st-sub .body{background:#000000b8;border-left:0;border-radius:6px;padding:6px 14px;text-shadow:0 1px 2px #000}
#showBanner.st-strip{left:0;right:0;top:112px;display:none;align-items:stretch}
#showBanner.st-strip .tag{border-radius:0;display:flex;align-items:center;white-space:nowrap}
#showBanner.st-strip .body{flex:1;border-radius:0;border-left:0;padding:6px 14px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#showBanner.st-strip .who{display:inline;margin-right:6px;font-size:15px}
#showBanner.st-corner{left:12px;top:112px;max-width:min(340px,40vw);font-size:13px}
#showBanner.st-corner .who{font-size:14px}
#showBanner .tag{display:inline-block;background:#e3263b;padding:3px 10px;font:800 12px system-ui;letter-spacing:.1em;border-radius:4px 4px 0 0}
#showBanner .tag.conf{background:#6b3fd1}
#showBanner .body{background:linear-gradient(90deg,#1b1424f2,#1b1424cc);padding:10px 14px;border-radius:0 8px 8px 8px;border-left:4px solid #e3263b}
#showBanner .body.conf{border-left-color:#6b3fd1;font-style:italic}
#showBanner .who{font:800 16px system-ui;margin-bottom:2px;font-style:normal}
#voteCard{position:fixed;right:24px;top:140px;z-index:41;width:250px;background:#1b1424f2;color:#fff;border-radius:12px;padding:12px;display:none;font:14px system-ui;box-shadow:0 8px 24px #0008}
#voteCard h4{margin:0 0 8px;font:800 14px system-ui;color:#ffd34d}
#voteCard button{display:block;width:100%;margin:6px 0;padding:8px;border-radius:8px;border:0;background:#e3263b;color:#fff;font:700 14px system-ui;cursor:pointer}
#voteCard button[disabled]{background:#555;cursor:default}
#voteCard button.alt{background:#3a3150;font-size:13px}
#voteCard .vcClose{position:absolute;right:6px;top:6px;width:auto;margin:0;padding:2px 7px;background:transparent;color:#fff;font-size:13px}#voteCard{position:fixed}
#voteCard .bar{height:6px;background:#ffffff22;border-radius:3px;overflow:hidden;margin-top:2px}#voteCard .bar i{display:block;height:100%;background:#ffd34d}`;
  document.head.appendChild(css);
  const mk = (id) => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d; };
  const hud = mk('showHud'), banner = mk('showBanner'), card = mk('voteCard');
  const btn = document.createElement('button'); btn.id = 'showBtn'; btn.title = 'Trasforma la partita in un reality: prove ogni mattina, consiglio del fuoco con nomination, voto del pubblico, confessionale notturno, colpi di scena della produzione e un conduttore';
  const fate = $('fateBtn'); fate.parentNode.insertBefore(btn, fate);
  const sh = () => (ENG.G && ENG.G.world ? ENG.show.state() : null);
  const sync = () => { const s = sh(); const on = !!(s && s.on); btn.classList.toggle('on', on); btn.textContent = on ? '📺 Reality: acceso' : '📺 Reality: spento'; };
  btn.onclick = () => { const s = sh(); if (!s) return; s.on = !s.on; if (s.on && !s.greeted) { s.done = s.done || {}; } sync(); if (s.on) recap(true); };
  const esc2 = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  /** On-screen style of the TV banner, chosen by whoever runs the stream; kept per viewer in this browser. */
  const STYLES = [['sub', 'Sottotitoli'], ['strip', 'Striscia in alto'], ['corner', 'Riquadro in angolo'], ['off', 'Nascosti']];
  const STYLE_KEY = 'isola-sottopancia';
  /** Gap (px) kept between subtitles and the panels at the bottom of the screen. */
  const SUB_GAP = 12;
  let style = 'sub'; try { const v = localStorage.getItem(STYLE_KEY); if (STYLES.some(([k]) => k === v)) style = v; } catch (e) { /* storage unavailable: default style */ }
  const styleBtn = document.createElement('button'); styleBtn.id = 'styleBtn'; styleBtn.title = 'Come compaiono le notizie del reality sullo schermo: sottotitoli sopra le schede, striscia in alto, riquadro in angolo o nascoste';
  fate.parentNode.insertBefore(styleBtn, fate);
  const styleSync = () => { styleBtn.textContent = `🎞 Sottopancia: ${STYLES.find(([k]) => k === style)[1]}`; banner.className = 'st-' + style; if (style === 'off') { banner.style.display = 'none'; } else if (showing) { place(); banner.style.display = style === 'strip' ? 'flex' : 'block'; } };
  styleBtn.onclick = () => { const i = STYLES.findIndex(([k]) => k === style); style = STYLES[(i + 1) % STYLES.length][0]; try { localStorage.setItem(STYLE_KEY, style); } catch (e) { /* not remembered */ } styleSync(); };
  /** Subtitles sit just above whatever panel occupies the bottom of the screen, so they never cover the character card. */
  /* fixed panels have no offsetParent, so visibility is read from their box */
  const box = (id) => { const el = document.getElementById(id); if (!el) return null; const r = el.getBoundingClientRect(); return r.height > 0 && r.width > 0 && getComputedStyle(el).display !== 'none' ? r : null; };
  /** Subtitles sit just above whatever panel occupies the bottom of the screen, so they never cover the character card; the strip and the corner box sit just below the top bar and the LIVE line. */
  function place() { banner.style.bottom = ''; banner.style.top = '';
    if (style === 'sub') { let top = innerHeight - 20; ['unitBar', 'charCard', 'drawer'].forEach((id) => { const r = box(id); if (r && r.top > innerHeight * 0.4 && r.top < top) top = r.top; }); banner.style.bottom = `${Math.round(innerHeight - top + SUB_GAP)}px`; return; }
    let y = 60; ['topBar', 'showHud'].forEach((id) => { const r = box(id); if (r && r.top < innerHeight * 0.4) y = Math.max(y, r.bottom); }); banner.style.top = `${Math.round(y + SUB_GAP / 2)}px`; }
  /** After voting the card stays 4 seconds with the thanks, then hides until the next round. */
  const VOTE_THANKS_MS = 4000; const votedNow = {}, votedAt = {}, hiddenVote = {};
  const queue = []; let showing = 0, lastHl = -1, recapDay = -1;
  /** Banners waiting at most: older routine news is dropped so the screen never lags behind the island. */
  const MAX_QUEUE = 6;
  function push(kind, who, text) { queue.push({ kind, who, text }); if (queue.length > MAX_QUEUE) { const i = queue.findIndex((q) => q.kind === 'event'); queue.splice(i >= 0 ? i : 0, 1); } }
  function next() { if (showing > Date.now() || !queue.length) { if (showing && showing <= Date.now()) { banner.style.display = 'none'; showing = 0; } return; }
    const b = queue.shift(); const conf = b.kind === 'confessional';
    banner.innerHTML = `<span class="tag ${conf ? 'conf' : ''}">${conf ? '📼 CONFESSIONALE' : b.kind === 'recap' ? '⏪ NELLA PUNTATA PRECEDENTE' : '🔴 IN DIRETTA DALL\'ISOLA'}</span><div class="body ${conf ? 'conf' : ''}">${b.who ? `<div class="who">${esc2(b.who)}</div>` : ''}${esc2(b.text)}</div>`;
    showing = Date.now() + BANNER_SECONDS * 1000; if (style === 'off') return; place(); banner.style.display = style === 'strip' ? 'flex' : 'block'; }
  /** "Previously on": the strongest moments of the day before, once per game day. */
  function recap(force) { const G = ENG.G; if (!G || (recapDay === G.day && !force)) return; recapDay = G.day; const prev = (G.highlights || []).filter((h) => h.day === G.day - 1 && /show|event|death|confessional/.test(h.kind || 'event')).slice(-3);
    if (prev.length) push('recap', `Giorno ${G.day - 1}`, prev.map((h) => h.text.replace(/^🎙 |^📼 /, '')).join(' · ')); }
  function tick() {
    const G = ENG.G; const s = sh(); sync(); if (!G || !s || !s.on) { hud.style.display = 'none'; card.style.display = 'none'; return; }
    const h = G.h; const council = G.day > 1 && G.day % 3 === 0; const nextEv = s.finale && !s.winner ? 'FINALE alle 21:00' : h < 9 ? 'prova alle 9:00' : (s.atRisk ? 'verdetto del pubblico alle 21:00' : council && h < 21 ? 'consiglio del fuoco alle 21:00' : h < 23 ? 'confessionale alle 23:00' : 'prova domani alle 9:00');
    const live = G.agents.filter((a) => a.alive && !a.departed && !a.exiled).length;
    hud.innerHTML = `<span class="live">LIVE</span> Giorno ${G.day} · ${live} in gara · prossimo: ${nextEv}${s.immune ? ` · 🛡 ${esc2(s.immune)}` : ''}${s.winner ? ` · 🏆 ${esc2(s.winner)}` : ''}`; hud.style.display = 'flex';
    const hl = G.highlights || []; if (lastHl < 0) lastHl = hl.length; for (; lastHl < hl.length; lastHl++) { const x = hl[lastHl]; if (x.kind === 'show') push('show', null, x.text.replace(/^🎙 /, '')); else if (x.kind === 'confessional') { const m = x.text.match(/^📼 ([^:]+): (.*)$/); push('confessional', m ? m[1] : null, m ? m[2] : x.text); } else if (x.kind === 'event' || x.kind === 'death') push('event', null, x.text); }
    if (recapDay !== G.day && G.h >= 6 && G.h < 9) recap(false);
    next();
    const fin = s.finale && !s.winner; const r = fin ? { names: s.finale.names, day: 'finale' } : s.atRisk; const pv = fin ? s.finale.votes : s.publicVotes; /* the final uses the same card: choose the winner */
    if (r) { const key = `isola-voto-${G.id || ''}-${r.day}`; let voted = false; try { voted = !!localStorage.getItem(key); } catch (e) { voted = !!votedNow[key]; /* storage unavailable: remember for this page only */ }
      /* after voting the card thanks the viewer for a few seconds and then gets out of the way; ✕ hides it for this round */
      if (hiddenVote[key] || (voted && votedAt[key] && Date.now() - votedAt[key] > VOTE_THANKS_MS) || (voted && !votedAt[key])) { card.style.display = 'none'; }
      else {
        const extra = fin ? [] : [['__tutti', '🤝 Salvali tutti e due'], ['__nessuno', '🚤 Escono tutti e due']]; const tot = r.names.concat(extra.map((x) => x[0])).reduce((n, x) => n + (pv[x] || 0), 0) || 1;
        card.innerHTML = `<button class="vcClose" title="Nascondi" aria-label="Nascondi">✕</button><h4>${fin ? '🏆 Chi vince?' : '🗳 Chi salvi?'}</h4><div style="font-size:12px;opacity:.8;margin-bottom:6px">${voted ? 'Voto registrato: grazie! Il verdetto stasera alle 21:00' : fin ? 'La finale: stasera alle 21:00 il vincitore' : 'Chi non salvi lascia l\'isola stasera alle 21:00'}</div>${r.names.map((n) => [n, fin ? `🏆 ${n}` : `Salva ${n}`]).concat(extra).map(([n, label]) => `<button data-n="${esc2(n)}" class="${n.startsWith('__') ? 'alt' : ''}" ${voted ? 'disabled' : ''}>${esc2(label)}</button><div class="bar"><i style="width:${Math.round(100 * (pv[n] || 0) / tot)}%"></i></div>`).join('')}`;
        card.querySelector('.vcClose').onclick = () => { hiddenVote[key] = 1; card.style.display = 'none'; };
        card.querySelectorAll('button[data-n]').forEach((b) => { b.onclick = () => { if (ENG.show.publicVote(b.dataset.n)) { votedNow[key] = 1; votedAt[key] = Date.now(); try { localStorage.setItem(key, '1'); } catch (e) { /* not remembered */ } } }; });
        card.style.display = 'block'; } } else card.style.display = 'none';
  }
  setInterval(tick, TICK_MS); sync(); styleSync();
  return { recap };
})();
