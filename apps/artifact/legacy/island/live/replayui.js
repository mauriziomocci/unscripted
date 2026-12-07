/* ---------- 3D replay player (rendering only) ----------
 * Plays the clips cut by the engine recorder on figures of its own: the live figures are only hidden and shown
 * again, the game state is never written. Sports-style controls: play/pause, back and forward, slow motion,
 * frame by frame, a timeline to drag, back to live. Automatic replays (reality on) start only in quiet moments.
 */
const RPLAY = (() => {
  /** Clip time shown per real second at 1×: 0.1 game hours, the game's own 1× pace. */
  const PACE_H_PER_S = 0.1;
  /** Selectable speeds, from frame-by-frame slow motion to double speed. */
  const SPEEDS = [0.25, 0.5, 1, 2];
  /** A jump back or forward moves 0.1 game hours (about 1 real second at 1×). */
  const JUMP_H = 0.1;
  /** A speech bubble stays on screen for 0.3 game hours of clip time. */
  const BUBBLE_H = 0.3;
  /** Automatic replay: at most once per game hour, only after 0.3 quiet game hours, never longer than 15 real seconds. */
  const AUTO_COOLDOWN_H = 1, AUTO_QUIET_H = 0.3, AUTO_MAX_S = 15;
  /** Also at least 90 real seconds between automatic replays: at 15× or 60× a game hour passes in seconds. */
  const AUTO_COOLDOWN_S = 90;
  /** Camera distance for a replay: close enough to read the scene. */
  const CAM_DIST = 14;
  const AUTO_KEY = 'isola-replay-auto';
  const css = document.createElement('style');
  css.textContent = `#rpBar{position:fixed;left:50%;transform:translateX(-50%);top:120px;z-index:42;display:none;flex-direction:column;gap:6px;background:#141018f0;color:#fff;border-radius:10px;padding:8px 12px;font:13px system-ui;box-shadow:0 6px 20px #0008;width:min(620px,92vw)}
#rpBar .top{display:flex;gap:8px;align-items:center}#rpBar .tag{background:#e3263b;border-radius:4px;padding:2px 8px;font:800 12px system-ui;letter-spacing:.08em;white-space:nowrap}
#rpBar .ttl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#rpBar .clock{font:700 12px ui-monospace,monospace;opacity:.85}
#rpBar .ctl{display:flex;gap:4px;align-items:center;flex-wrap:wrap}#rpBar button{background:#2b2333;color:#fff;border:1px solid #4a3f55;border-radius:6px;padding:3px 8px;font:600 13px system-ui;cursor:pointer}
#rpBar button.on{background:#ffd34d;color:#141018}#rpBar button.live{background:#e3263b;border-color:#e3263b;margin-left:auto}
#rpBar input[type=range]{width:100%;accent-color:#e3263b}
.rpBubble{position:fixed;transform:translate(-50%,-100%);z-index:19;pointer-events:none;max-width:240px;background:#fff;color:#222;border-radius:10px;padding:5px 9px;font:12px system-ui;box-shadow:0 2px 8px #0005}
.rpBubble.thought{background:#eef;font-style:italic}
#rpList{position:fixed;right:20px;top:120px;z-index:43;width:320px;max-height:60vh;overflow:auto;background:var(--parch,#f3ead3);border:2px solid #8a6a3a;border-radius:10px;padding:10px;display:none;font:13px system-ui;box-shadow:0 8px 24px #0006}
#rpList .it{display:flex;gap:6px;align-items:flex-start;padding:5px 0;border-top:1px solid #d9c79e}#rpList .it span{flex:1}`;
  document.head.appendChild(css);
  const bar = document.createElement('div'); bar.id = 'rpBar'; document.body.appendChild(bar);
  const list = document.createElement('div'); list.id = 'rpList'; document.body.appendChild(list);
  const R = { clip: null, t: 0, speed: 1, playing: false, auto: false, endAt: 0, figs: {}, anims: {}, bubs: {}, hidden: [], cam: null, lastAutoT: -99, lastAutoReal: -1e9, lastAutoClip: 0, queue: [] };
  let autoOn = true; try { autoOn = localStorage.getItem(AUTO_KEY) !== '0'; } catch (e) { /* storage unavailable: default on */ }
  const fmt = (h) => { const hh = ((h % 24) + 24) % 24; return `${String(Math.floor(hh)).padStart(2, '0')}:${String(Math.floor((hh % 1) * 60)).padStart(2, '0')}`; };
  const escR = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  /* ---------- figures ---------- */
  function figFor(id) {
    if (R.figs[id]) return R.figs[id]; const live = ENG.G.agents.find((a) => a.id === id); if (!live) return null;
    const fake = Object.assign({}, live, { id: 'rp_' + id }); const P = personMesh(fake); P.heading = 0; R.figs[id] = P; return P;
  }
  function animalFor(id) {
    if (R.anims[id]) return R.anims[id]; const c = R.clip.cast.animals[id]; if (!c) return null;
    const m = SC.makeCustomObject(c[0], [0, 0], c[1], c[2], c[3], false); R.anims[id] = m; return m;
  }
  function bubFor(id) { if (!R.bubs[id]) { const d = document.createElement('div'); d.className = 'rpBubble'; document.body.appendChild(d); R.bubs[id] = d; } return R.bubs[id]; }
  function hideLive() {
    R.hidden = [];
    ENG.G.agents.forEach((a) => { const P = meshes[a.id]; if (P && P.root.visible) { P.root.visible = false; R.hidden.push(P.root); } const b = bubbles[a.id]; if (b) b.style.visibility = 'hidden'; });
    (ENG.G.world.custom || []).forEach((c) => { const m = customMeshes[c.id]; if (c.animal && m && m.visible) { m.visible = false; R.hidden.push(m); } });
    if (SC.dog.visible) { SC.dog.visible = false; R.hidden.push(SC.dog); }
  }
  function showLive() {
    R.hidden.forEach((o) => { o.visible = true; }); R.hidden = [];
    ENG.G.agents.forEach((a) => { const b = bubbles[a.id]; if (b) b.style.visibility = ''; });
  }
  function clearFigs() {
    Object.entries(R.figs).forEach(([id, P]) => { SC.scene.remove(P.root); delete meshes['rp_' + id]; }); R.figs = {};
    Object.values(R.anims).forEach((m) => SC.scene.remove(m)); R.anims = {};
    Object.values(R.bubs).forEach((d) => d.remove()); R.bubs = {};
  }
  /* ---------- playback ---------- */
  const span = () => { const f = R.clip.frames; return [f[0].t, f[f.length - 1].t]; };
  function at(t) { const f = R.clip.frames; let i = 0; while (i < f.length - 2 && f[i + 1].t <= t) i++; const a = f[i], b = f[i + 1] || a; const k = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0; return { a, b, k, i }; }
  function draw(dt) {
    const { a, b, k, i } = at(R.t); const seen = new Set();
    a.p.forEach(([id, x, z, anim, hd]) => { const P = figFor(id); if (!P) return; seen.add(String(id)); const nb = b.p.find((q) => q[0] === id) || [id, x, z];
      const px = x + (nb[1] - x) * k, pz = z + (nb[2] - z) * k; P.root.visible = true; P.root.position.set(px, Math.max(SC.groundH(px, pz), -0.45), pz);
      if (hd != null) P.heading = hd; else if (Math.hypot(nb[1] - x, nb[2] - z) > 0.05) P.heading = Math.atan2(nb[1] - x, nb[2] - z);
      P.root.rotation.y = P.heading; SC.posePerson(P, anim, rt * R.speed); if (P.face) SC.setFace(P, anim === 'dead' ? 'dead' : anim === 'sleep' ? 'sleep' : 'neutral', false); });
    Object.entries(R.figs).forEach(([id, P]) => { if (!seen.has(id)) P.root.visible = false; });
    const aseen = new Set();
    a.a.forEach(([id, x, z]) => { const m = animalFor(id); if (!m) return; aseen.add(String(id)); const nb = b.a.find((q) => q[0] === id) || [id, x, z]; const px = x + (nb[1] - x) * k, pz = z + (nb[2] - z) * k; m.visible = true; m.position.set(px, Math.max(SC.groundH(px, pz), 0), pz); });
    Object.entries(R.anims).forEach(([id, m]) => { if (!aseen.has(id)) m.visible = false; });
    const last = {}; R.clip.frames.slice(0, i + 1).forEach((f) => f.b.forEach((x) => { last[x[0]] = [f.t, x]; }));
    Object.keys(R.figs).forEach((id) => { const d = bubFor(id); const L = last[id]; const P = R.figs[id];
      if (!L || R.t - L[0] > BUBBLE_H || !P.root.visible) { d.style.display = 'none'; return; }
      const [, kind, text, to] = L[1]; const who = (ENG.G.agents.find((x) => String(x.id) === id) || {}).name || '';
      d.className = 'rpBubble ' + (kind || ''); d.textContent = (kind === 'speech' ? `💬 ${who}${to ? ' → ' + to : ''}: ` : `💭 ${who}: `) + text;
      const p = P.root.position.clone().add(new THREE.Vector3(0, 2.8, 0)).project(SC.camera); if (p.z > 1) { d.style.display = 'none'; return; }
      d.style.display = 'block'; d.style.left = `${(p.x * 0.5 + 0.5) * innerWidth}px`; d.style.top = `${(-p.y * 0.5 + 0.5) * innerHeight}px`; });
  }
  function seek(t) { const [t0, t1] = span(); R.t = Math.max(t0, Math.min(t1, t)); }
  function stepFrame(dir) { const f = R.clip.frames; const { i } = at(R.t); const j = Math.max(0, Math.min(f.length - 1, i + (dir > 0 ? 1 : (R.t > f[i].t + 1e-6 ? 0 : -1)))); R.playing = false; R.t = f[j].t; }
  function controls() {
    const [t0, t1] = span(); const c = R.clip;
    bar.innerHTML = `<div class="top"><span class="tag">⏪ REPLAY</span><span class="ttl" title="${escR(c.text)}">G${c.day} ${fmt(c.h)} · ${escR(c.text)}</span><span class="clock" id="rpClock"></span></div>
<input type="range" id="rpSeek" min="${t0}" max="${t1}" step="0.005" value="${R.t}" aria-label="Momento del replay">
<div class="ctl"><button id="rpStart" title="Dall'inizio">⏮</button><button id="rpBack" title="Indietro">⏪</button><button id="rpPrev" title="Fotogramma precedente">◀︎|</button><button id="rpPlay" title="Play o pausa">${R.playing ? '❚❚' : '▶'}</button><button id="rpNext" title="Fotogramma successivo">|▶︎</button><button id="rpFwd" title="Avanti">⏩</button>
${SPEEDS.map((s) => `<button class="rpSp ${s === R.speed ? 'on' : ''}" data-s="${s}" title="${s < 1 ? 'Rallentatore' : 'Velocità'}">${s}×</button>`).join('')}<button class="live" id="rpLive" title="Chiudi il replay e torna alla diretta">🔴 Torna in diretta</button></div>`;
    const q = (id) => bar.querySelector('#' + id);
    q('rpStart').onclick = () => { seek(t0); R.auto = false; }; q('rpBack').onclick = () => { seek(R.t - JUMP_H); R.auto = false; }; q('rpFwd').onclick = () => { seek(R.t + JUMP_H); R.auto = false; };
    q('rpPrev').onclick = () => { stepFrame(-1); R.auto = false; controls(); }; q('rpNext').onclick = () => { stepFrame(1); R.auto = false; controls(); };
    q('rpPlay').onclick = () => { if (!R.playing && R.t >= t1 - 1e-6) seek(t0); R.playing = !R.playing; R.auto = false; controls(); };
    bar.querySelectorAll('.rpSp').forEach((b) => { b.onclick = () => { R.speed = Number(b.dataset.s); R.auto = false; controls(); }; });
    q('rpSeek').oninput = (e) => { R.playing = false; R.auto = false; seek(Number(e.target.value)); q('rpPlay').textContent = '▶'; };
    q('rpLive').onclick = () => stop();
  }
  /** Starts a clip. auto: an automatic replay, which ends by itself and gives the island back. */
  function play(clip, auto) {
    if (!clip || !clip.frames || clip.frames.length < 2) return; if (R.clip) stop(true);
    R.clip = clip; R.auto = !!auto; R.speed = 1; R.playing = true; seek(clip.frames[0].t);
    if (auto) { const len = (span()[1] - span()[0]) / PACE_H_PER_S; if (len > AUTO_MAX_S) seek(span()[1] - AUTO_MAX_S * PACE_H_PER_S); R.endAt = performance.now() + AUTO_MAX_S * 1000 + 500; }
    ENG.replay.setPaused(true); window.__replayActive = true; R.cam = { x: RTS.focus.x, z: RTS.focus.z, d: RTS.dist };
    hideLive(); controls(); bar.style.display = 'flex'; const sb = document.getElementById('showBanner'); if (sb) sb.style.visibility = 'hidden'; /* the live news would talk over the replay */ list.style.display = 'none';
    const L = clip.loc || (() => { const p = clip.frames[clip.frames.length - 1].p[0]; return p ? [p[1], p[2]] : null; })(); if (L) RTS.flyTo(L[0], L[1], CAM_DIST);
  }
  /** Back to live: the replay figures go away, the live ones come back, time and answers start again. */
  function stop(keepPaused) {
    if (!R.clip) return; clearFigs(); showLive(); R.clip = null; R.playing = false; bar.style.display = 'none'; window.__replayActive = false; const sb = document.getElementById('showBanner'); if (sb) sb.style.visibility = '';
    if (R.cam) RTS.flyTo(R.cam.x, R.cam.z, R.cam.d); R.cam = null; if (!keepPaused) ENG.replay.setPaused(false);
    if (!keepPaused && R.queue.length) { const nx = R.queue.shift(); setTimeout(() => play(nx, true), 300); }
  }
  /** Called by the frame loop instead of the live sync while a replay is on. */
  function tick(dt) {
    if (!R.clip) return false; const [, t1] = span();
    if (R.playing) { R.t += dt * PACE_H_PER_S * R.speed; if (R.t >= t1) { R.t = t1; R.playing = false; if (R.auto) { stop(); return true; } controls(); } }
    if (R.auto && performance.now() > R.endAt) { stop(); return true; }
    draw(dt); const c = bar.querySelector('#rpClock'); if (c) c.textContent = `${fmt(R.t % 24)} · ${R.speed}×`; const s = bar.querySelector('#rpSeek'); if (s && R.playing) s.value = R.t; return true;
  }
  /* ---------- automatic replays and the list of moments ---------- */
  function autoCheck() {
    const G = ENG.G; if (!autoOn || R.clip || !G || !G.running || G.ended) return; const S = ENG.show && ENG.show.state ? ENG.show.state() : null; if (!S || !S.on) return;
    const clips = ENG.replay.clips(); const c = clips[clips.length - 1]; if (!c || c.id <= R.lastAutoClip || c.kind === 'manual') return;
    const t = ENG.T(); if (t - R.lastAutoT < AUTO_COOLDOWN_H || performance.now() - R.lastAutoReal < AUTO_COOLDOWN_S * 1000 || t - c.at < REPLAY_AFTER_H_UI + AUTO_QUIET_H) return;
    if (G.agents.some((a) => a.bubble && a.bubble.kind === 'speech' && a.bubble.until > performance.now())) return; /* someone is talking: do not cut away */
    R.lastAutoClip = c.id; R.lastAutoT = t; R.lastAutoReal = performance.now(); play(c, true);
  }
  /** Clips end 0.3 game hours after the moment: the quiet window is counted after that. */
  const REPLAY_AFTER_H_UI = 0.3;
  /** Morning: yesterday's strongest clips, before the day starts. */
  function morning(day) { const clips = ENG.replay.clips().filter((c) => c.day === day - 1 && c.kind !== 'manual').slice(-2); if (!clips.length || R.clip) return; R.queue = clips.slice(1); play(clips[0], true); }
  function openList() {
    const clips = ENG.replay.clips().slice().reverse();
    list.innerHTML = `<div style="display:flex;gap:6px;align-items:center;margin-bottom:6px"><b style="flex:1">⏪ Replay dei momenti</b><button id="rpClose">✕</button></div>
<div class="it"><span>Gli ultimi minuti sull'isola</span><button id="rpLast">▶</button></div>
${clips.length ? clips.map((c) => `<div class="it"><span><small>G${c.day} ${fmt(c.h)}</small> ${escR(c.text)}</span><button data-id="${c.id}">▶</button></div>`).join('') : '<p>Nessun momento forte registrato per ora: i replay si salvano da soli quando succede qualcosa di importante.</p>'}
<label style="display:flex;gap:6px;align-items:center;margin-top:8px"><input type="checkbox" id="rpAuto" ${autoOn ? 'checked' : ''}> Replay automatici nella diretta (solo con il reality acceso, nei momenti tranquilli)</label>`;
    list.style.display = 'block';
    list.querySelector('#rpClose').onclick = () => { list.style.display = 'none'; };
    list.querySelector('#rpLast').onclick = () => { const c = ENG.replay.last(1); if (c) play(c, false); };
    list.querySelectorAll('button[data-id]').forEach((b) => { b.onclick = () => play(ENG.replay.clips().find((c) => c.id === Number(b.dataset.id)), false); });
    list.querySelector('#rpAuto').onchange = (e) => { autoOn = e.target.checked; try { localStorage.setItem(AUTO_KEY, autoOn ? '1' : '0'); } catch (er) { /* not remembered */ } };
  }
  const btn = document.createElement('button'); btn.id = 'rpBtn'; btn.textContent = '⏪ Replay dei momenti'; btn.title = 'Rivedi in 3D i momenti forti, come in una partita: avanti, indietro, rallentatore';
  const fb = $('fateBtn'); fb.parentNode.insertBefore(btn, fb); btn.onclick = () => { const m = $('menu'); if (m) m.open = false; openList(); };
  let lastMorning = -1;
  setInterval(() => { const G = ENG.G; if (!G) return; autoCheck(); const S = ENG.show && ENG.show.state ? ENG.show.state() : null;
    if (autoOn && S && S.on && G.running && G.day > 1 && G.h >= 7 && G.h < 8.5 && lastMorning !== G.day) { lastMorning = G.day; morning(G.day); } }, 1000);
  return { play, stop, tick, openList, get active() { return !!R.clip; } };
})();
