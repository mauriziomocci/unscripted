/* ---------- replay recorder (engine side) ----------
 * Keeps a rolling buffer of what could be seen on the island (people, animals, speech bubbles) and cuts a clip
 * around every strong moment. Clips are plain versioned data (a cast table plus frames) saved with the game; the
 * renderer plays them back on its own figures and never touches the live state. While a replay plays, one switch
 * stops both the simulation and the application of model answers, so nothing old lands on a frozen island.
 * In the web port a clip is a view over the append-only event log; the frame format below is what both forms share.
 */
/** Clip format version: bump when the frame layout changes, old clips are then dropped on load. */
const REPLAY_V = 1;
/** One frame every 0.04 game hours (2.4 game minutes): smooth enough once interpolated, small in memory. */
const REPLAY_STEP_H = 0.04;
/** The rolling buffer covers the last 3 game hours (about 75 frames). */
const REPLAY_BUFFER_H = 3;
/** A clip starts 1 game hour before the moment and ends 0.3 game hours after it. */
const REPLAY_BEFORE_H = 1, REPLAY_AFTER_H = 0.3;
/** Two moments closer than half a game hour share one clip. */
const REPLAY_MERGE_H = 0.5;
/** Clips kept in the save: the oldest go first. 12 clips are about 150-250 KB. */
const REPLAY_MAX_CLIPS = 12;
/** Highlight kinds that are commentary, not something that happened on the ground: never clipped. */
const REPLAY_SKIP_KINDS = ['show', 'confessional'];

const RP = { buf: [], lastT: -9, seenHl: -1, pending: null, paused: false };
/** Clip store inside the save, created on demand and reset if its version is old. */
function rpStore() { const W = G.world; if (!W.replay || W.replay.v !== REPLAY_V) W.replay = { v: REPLAY_V, clips: [], nextId: 1 }; return W.replay; }
const rpRound = (n) => Math.round(n * 100) / 100;
/** What a person is visibly doing, in the renderer's animation vocabulary. */
function rpAnim(a) { if (!a.alive) return 'dead'; if (a.asleep) return 'sleep'; if (a.thinking) return 'think'; const c = a.cur; if (!c) return 'idle'; return c.walking ? (c.anim === 'run' ? 'run' : 'walk') : (c.anim || 'idle'); }
function rpHeading(a) { const c = a.cur; return c && c.walking && c.to && c.from ? rpRound(Math.atan2(c.to[0] - c.from[0], c.to[1] - c.from[1])) : null; }
/** One frame of the island as plain data. */
function rpFrame() {
  const t = T(); const f = { t: rpRound(t), p: [], a: [], b: [] };
  G.agents.forEach((a) => { if (a.departed || !a.pos) return; const body = (G.world.bodies || []).find((b) => b.id === a.id); if (body && (body.buried || body.gone)) return; const pos = body ? body.loc : a.pos;
    f.p.push([a.id, rpRound(pos[0]), rpRound(pos[1]), rpAnim(a), rpHeading(a)]);
    if (a.bubble && a.bubble !== a._rpBubble) { a._rpBubble = a.bubble; f.b.push([a.id, a.bubble.kind, String(a.bubble.text).slice(0, 220), a.bubble.to || null]); } });
  (G.world.custom || []).forEach((c) => { if (c.animal && c.loc && !c.leaving) f.a.push([c.id, rpRound(c.loc[0]), rpRound(c.loc[1]), c.dead ? 1 : 0]); });
  return f;
}
/** Called by the engine after time advances: samples the buffer, notices strong moments and cuts their clips. */
function replayRecord() {
  if (RP.paused) return; const t = T();
  if (t - RP.lastT >= REPLAY_STEP_H) { RP.lastT = t; RP.buf.push(rpFrame()); while (RP.buf.length && RP.buf[0].t < t - REPLAY_BUFFER_H) RP.buf.shift(); }
  const hl = G.highlights || []; if (RP.seenHl < 0 || RP.seenHl > hl.length) RP.seenHl = hl.length;
  for (; RP.seenHl < hl.length; RP.seenHl++) { const x = hl[RP.seenHl]; if (REPLAY_SKIP_KINDS.includes(x.kind)) continue;
    if (RP.pending && t - RP.pending.t < REPLAY_MERGE_H) { RP.pending.texts.push(x.text); continue; }
    if (RP.pending) rpCut(); RP.pending = { t, texts: [x.text], kind: x.kind, loc: x.loc, day: G.day, h: G.h }; }
  if (RP.pending && t >= RP.pending.t + REPLAY_AFTER_H) rpCut();
}
/** Turns the buffer around the pending moment into a stored clip. */
function rpCut() {
  const m = RP.pending; RP.pending = null; if (!m) return null;
  const frames = RP.buf.filter((f) => f.t >= m.t - REPLAY_BEFORE_H && f.t <= m.t + REPLAY_AFTER_H); if (frames.length < 3) return null;
  return rpSave(frames, { text: m.texts.join(' · ').slice(0, 300), kind: m.kind, loc: m.loc, day: m.day, h: m.h, at: m.t });
}
function rpSave(frames, meta) {
  const S = rpStore(); const people = new Set(), animals = {};
  frames.forEach((f) => { f.p.forEach(([id]) => { people.add(id); }); f.a.forEach(([id]) => { animals[id] = 1; }); });
  const cast = { people: [...people], animals: {} };
  Object.keys(animals).forEach((id) => { const c = (G.world.custom || []).find((x) => String(x.id) === id); if (c) cast.animals[id] = [c.name, c.kind || null, c.parts || null, c.size || 1]; });
  const clip = Object.assign({ v: REPLAY_V, id: S.nextId++, cast, frames: JSON.parse(JSON.stringify(frames)) }, meta);
  S.clips.push(clip); while (S.clips.length > REPLAY_MAX_CLIPS) S.clips.shift();
  return clip;
}
/** A clip of the last minutes on demand ("rivedi gli ultimi minuti"), not tied to a highlight. */
function replayLast(hours) {
  const t = T(); const frames = RP.buf.filter((f) => f.t >= t - (hours || REPLAY_BEFORE_H)); if (frames.length < 3) return null;
  return rpSave(frames, { text: 'Gli ultimi minuti sull\'isola', kind: 'manual', loc: null, day: G.day, h: G.h, at: t });
}
/** The single pause switch for replays: stops time and holds model answers until the replay ends. */
function replaySetPaused(on) { RP.paused = !!on; }
function replayPaused() { return RP.paused; }
/** A new game or a loaded save starts with an empty buffer. */
function replayReset() { RP.buf = []; RP.lastT = -9; RP.seenHl = -1; RP.pending = null; RP.paused = false; }
