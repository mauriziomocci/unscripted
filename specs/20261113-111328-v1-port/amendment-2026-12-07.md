# Amendment 3 to the umbrella spec and WI-1: the 6 December reference (narrow)

Status: three-step design written; round 1 NOT CONVERGED (0/3/6, COVERAGE full); verification round CONVERGED (0/0/2, COVERAGE full), both minors applied; approved provisionally by the Trinity (D-07-1).

**API contract of WI-1 (not delivered yet):** the request enum `kind` of `POST /api/llm` gains 6 values (AM3-03), before the freeze, as Amendments 1 and 2 did. No other route, field, value, status or error code changes. No new planned addition in section 2.9.

Input: the reference folder `unscripted-reference/2026-11-17/`, refreshed in place on 6 December; the owner's addenda of 29 November to 6 December in `docs/handoff/claude-code-v1-update-2026-11-17.md`; decision D-07-0, which narrows this amendment to what WI-1 touches. The owner's decision «deve entrare tutto» stands: every new feature has a place in v1, in the work item that owns it.

Steps 1 and 2 are kept as a record; step 3 is the consolidated amendment, applied to `spec.md` only after the review converges. Amendment 3 prevails over Amendments 2 and 1 inside `spec.md`.

## 0. Facts verified (2026-12-07)

The factual inventory is kept outside the repository; the facts below were obtained by commands run today in a scratch copy of the reference.

- **Build and oracle.** `python3 -I build.py x` writes `live.html` of 1,878,059 bytes, md5 `cb9adc5b6fda57cd38bec1123dfc733d`, and `test.html` of 1,908,146 bytes, md5 `7be3eb4b8c92dbd059329fcb5859efac`. The live page is byte-identical to `live_pub.html` in the reference folder and to `Diario/docs/esperimento-sociale/2026-12-06/artefatto/index.html`, the last page the owner saved on 6 December. No file names its version id; the last version in the owner's diary and addenda is `1796568664-ec0a` (inferred, not verified). The three reference tests (`venture`, `romanzo`, `quality`) print `ALL OK`.
- **Size.** 1,878,059 bytes: 178,059 above the FR-084 ceiling of 1,700,000, and 348,573 above the 23 November page.
- **Files.** None removed. Changed since the 23 November manifest: `build.py`, `engine.js`, `env.js`, `features.js`, `fun.js`, `mock.js`, `scene.js`, `shell.html`, `talk.js`, `talkfun.js`, `ui.js`, `ventbridge.js`, `venture.js`, `ventureui.js`. New and pulled in by `build.py`: `backup.js`, `showui.js`, `replayui.js`, `comedyui.js` in the UI slot (now 19 files), and `mind.js`, `nature.js`, `combat.js`, `society.js`, `polis.js`, `show.js`, `replay.js`, `arrivals.js`, `tools.js`, `comedy.js` in the ENV slot (now 13 files). Five PNG images in the folder are not used by the page. `shell.html` keeps its slots and external scripts; no new library, so `LICENSES` does not change.
- **Unchanged:** `archui.js`, `archfuturo.js`, `archpack.js`, `archpack-futuro.js`, `llm.js`, `qualita.js`, `romanzo.js`, `romanzoui.js`, the tests. The character record, the parser, the serializer, the editor, the eras and the archive write-backs are as Amendment 2 left them. The new look of the characters is stored on the game agent, not in the archive record.
- **Call kinds.** Six new literal kinds, all light tier, none removed or renamed: `oggetti da disegnare` (with spaces, like `god mode`), `animale` and `aspetto` (`features.js`), `confessionale` (`show.js`), `talento` and `giudice` (`comedy.js`). The talk show still has 8 `tsAsk(` sites, the Venture 17, the novel 22; many line citations moved (for example `tsAsk` now at `talk.js:82`, god mode at `engine.js:1840`, the permission codes at `engine.js:545`).
- **Backup.** `backup.js` writes `esperimento-sociale/backup-1` = `{ format, at, chars, storage }`: the whole character archive plus every localStorage key that starts with `isola-`, `talk-`, `venture-` or `romanzo-`, validated on import. The cloud copy uses the artifact's `db` and `user` capabilities, under `data/users/<id>/`, in pieces of 60,000 characters with a `backup-meta` index. Three new localStorage keys hold display preferences: `isola-stile`, `isola-sottopancia`, `isola-replay-auto`.
- **Real names.** A scan of the new and changed sources for the first names of the owner's colleagues and the workplace finds only `engine.js:639`, a pool of common first names used for generated characters, unchanged in kind from before. `qualita.js` still carries the names of D-26-8, to be redacted when vendored.
- **What this makes false in WI-1:** FR-080 and the manifest (old state), FR-081 ("15 files"), SC-003 (old md5), FR-084 (ceiling exceeded), FR-011 (6 kinds missing, stale lines), FR-083 (new mock; reality mode on by default).

## 1. Step 1: initial proposal

1. Rebase the reference on the 6 December state with a new manifest; the oracle is the page saved on 6 December.
2. Add the six kinds to FR-011.
3. Raise the FR-084 ceiling.
4. Add the backup file format to WI-1 as an archive feature.
5. Design the new game features into the work items now.

## 2. Step 2: first critical self-review

- **K1. Designing the new game features now (item 5) contradicts D-07-0.** The artifact changes by dozens of versions a day; a design made today would be redone at the next refresh, and WI-1 has no game. *Fix:* list the feature areas with their sources as input of the work items that own them; design them when those work items start, against the reference of that day.
- **K2. The backup format in WI-1 (item 4) has nothing to restore.** Its `storage` part holds the game keys of the island, talk show, Venture and novel, which WI-1 does not persist; only its `chars` part is the archive, which `archivio/1` already exports. Importing `backup-1` in WI-1 would half-work. *Fix:* the backup file belongs to the work item that persists the last of those games (WI-6, when the forms switch over), with a parity row now; the cloud copy is artifact-only (alignment).
- **I1. The oracle has no verified version id.** *Fix:* pin it by md5 and by the path of the saved page; the version id is recorded as inferred.
- **I2. The ceiling.** The legacy page grew 23% in two weeks. A fixed ceiling chases a moving target; but the legacy is frozen after WI-1 (A-06), so the ceiling only guards against a wrong build. *Fix:* 2,100,000 bytes (11.8% headroom on 1,878,059), re-decided by any later refresh before WI-1 lands, as AM2-02 already says.
- **I3. The vendoring of B3 is stale** (committed from the 23 November state). *Fix:* the B3 steps are re-run against the new manifest as new task steps; the old vendored copies are replaced, the manifest test proves the new state.
- **I4. Reality mode on by default** changes what the FR-083 smoke sees on the island. *Fix:* the smoke plays with the default; its pass condition stays "at least one game hour, no console error".

## 3. Step 3: consolidation

Review of the fixes: K1 and K2 move work to later items without losing it, because each feature area is listed with its sources and its owner work item. I2 is superseded by the review (M-1): FR-084 is removed from WI-1. Nothing in step 3 adds an API field.

### 3.0 Rounds of the adversarial review

- Round 1: `VERDICT: NOT CONVERGED`, `FINDINGS: 0/3/6`, `COVERAGE: full`. Every fact of section 0 re-measured and true; the gaps were the golden harness (instant-replay pauses, `reality` setup key, AM3-08), the six kinds as ENGINE kinds in the long run and fixtures, and the committed code that encodes 59 kinds (AM3-03, AM3-07). The review also removed FR-084 (M-1).
- Verification round (closes the cycle): `VERDICT: CONVERGED`, `FINDINGS: 0/0/2`, `COVERAGE: full`. The two minors (FAQ and step 3 still defending the ceiling; the FR-084 tasks not struck) were applied at once.

### 3.1 Consolidated amendments to `spec.md`

- **AM3-01 Reference** (header precedence paragraph, section 1, A-06). The binding reference is the 6 December state, pinned by `specs/20261113-111328-v1-port/reference-2026-12-06.md5` (every file of `island/` and `HANDOFF.md`, `design/` excluded as before); the oracle is `island/live/live_pub.html` of the pinned reference (md5 `cb9adc5b6fda57cd38bec1123dfc733d`, 1,878,059 bytes), byte-identical to the page the owner saved on 6 December in the diary folder (`Diario/docs/esperimento-sociale/2026-12-06/artefatto/index.html`; version inferred `1796568664-ec0a`). The folder's own `island/live/live.html` is a stale earlier build (md5 `a90a8f5a635e238cd6df1764dbb56553`, 1,615,851 bytes) and never an oracle. Precedence: Amendment 3, then 2, then 1, then the spec text.
- **AM3-02 Build** (FR-080, FR-081, FR-084, SC-003, FR-083).
  - FR-080 adds the 14 new sources listed in section 0; the PNG images, `diario-esperimento-isola.md` and `live_src.tgz` are not vendored.
  - FR-081: the UI slot inserts 19 files and the ENV slot 13, in the order of the current `build.py`.
  - FR-084: removed from WI-1. The page is fully determined by the vendored inputs, which FR-080's manifest pins, and FR-082 compares it byte for byte with `build.py`, so no input can change its size without one of them failing first; a fixed ceiling would only be reopened by every refresh. WI-6 sets its own ceiling for the core-built page.
  - SC-003: the md5 of the page built from the vendored sources (with `qualita.js` redacted, D-26-8), recorded at vendoring, plus the one-time local check that the only difference from the oracle page is that comment.
  - FR-083: the smoke uses the new `mock.js`; the island plays with reality mode on, as by default.
- **AM3-03 Call kinds** (FR-011). Adds `oggetti da disegnare`, `animale`, `aspetto`, `confessionale`, `talento`, `giudice`, all light tier, with their sites in `features.js`, `show.js`, `comedy.js`; the guard test covers them. Every line citation of FR-011 and AM2-04 into the changed files is re-based to the current lines. FR-097 and SC-004a: the six kinds are ENGINE kinds (`features.js`, `show.js` and `comedy.js` are in the ENV slot inside `engine.js`, `engine.js:1875`). The long run must show `confessionale` and `talento` without help (show on, day 8 reached); the director script adds one god-mode text that adds a person and an animal (which yields `oggetti da disegnare`, `aspetto`, `animale`) and one challenge (`giudice`); any kind the run still lacks goes on the exemption list with its reason. FR-094: one fixture file and one fixed latency per new kind, with an answer the legacy accepts.
- **AM3-04 Citations** (every section of `spec.md` and every TSDoc or test comment in the repository). Every `file:line` into the 14 changed files is re-based to the 6 December state; a changed claim is re-worded. Known committed stale citations: `packages/core/src/llm/kinds.ts:7,10`, `packages/core/src/llm/backoff.ts:43-45`, `packages/core/test/llm/backoff.test.ts:9`, `packages/core/src/archive/character.ts:60`, `packages/core/src/archive/filters.ts:45`, `packages/core/test/archive/filters.test.ts:65`.
- **AM3-05 Backup and preferences** (FR-100, `docs/alignment.md`). The `backup-1` file (archive plus game keys) is ported with WI-6, when the last game persists in both forms; a parity row records it now. The cloud copy through the artifact's `db` capability is artifact-only (alignment entry). The three display-preference keys belong to the island's UI work item.
- **AM3-06 Work items** (FR-100, section 3). The new game feature areas are inputs of the work items that own them, to be designed when each starts against the reference of that day; each area gets one row in `docs/parity.md` (feature, sources, target WI, status pending in both forms), and the WI table points to those rows instead of repeating them: island (WI-2 core, WI-3 UI): mind, nature, combat, society, polis, arrivals, tools, staged scenes, visible effects, materialize, described looks, survival overrides, anti-repetition, character style; island and talk show and Venture: the reality show format (`show.js`, `showui.js`), the instant replay (`replay.js`, `replayui.js`), the comedy and production games (`comedy.js`, `comedyui.js`, studio and ship gags). The WI table notes "Amendment 3: the new feature areas are rows of `docs/parity.md` (AM3-06)".
- **AM3-07 Tasks of WI-1.** The B3 vendoring steps are repeated against the new manifest as new steps (the old vendored copies replaced). Red first: `kinds.test.ts` asserts 65 strings with the six new island kinds appended after `god mode`, in the order `oggetti da disegnare`, `animale`, `aspetto`, `confessionale`, `talento`, `giudice`; then `kinds.ts`. `kinds-guard.test.ts` gets the new per-file counts (`features.js` 8, `comedy.js` 3, `show.js` 2) and the re-based Venture and talk-show lines. `openapi.yaml`, `core-ports.d.ts` and `plan.md` say 65. The rng cross-check is re-run unchanged (`sim.js` identical). One step re-bases the committed citations of AM3-04. T247, T248 and T278 are struck, with the reason AM3-02 (FR-084 removed). The FR-084 rows of `tasks.md:573` and `plan.md:269` and the R-14 title are updated. `plan.md:33` gets the SC-003 md5 recorded at vendoring. The B2 work is otherwise unaffected (archive files unchanged).
- **AM3-08 Golden harness** (FR-095, FR-096, FAQ). FR-095, Excluded on purpose, adds: the instant-replay interval of `replayui.js:151`. In the browser it pauses the engine (`engine.js:537, 1354`) on a real-time cooldown (`replayui.js:128`), which no fake clock reproduces; the harness never pauses, and the header records `replay pauses: excluded`. The other new UI intervals (`ui.js:150`, `showui.js:89`) only read `G`, which a test asserts by grep on the vendored slices. FR-096: the setup fixture states `reality` as the browser passes it (absent, so the show is on, `engine.js:167`), and the header records `show on`.

### 3.2 Open, reserved to the owner

- A way to stop chasing a moving reference: for example, an artifact snapshot fixed per work item, or a weekly cut-off for changes that must enter the port.

## 4. FAQ

**Why not design the new features now?**
They are game features of later work items, and the artifact still changes daily; a design made now would be redone. Each area is listed with its sources and its owner work item, so nothing is lost.

**Why not port the backup file in WI-1?**
Its game part has nothing to restore in WI-1, and its archive part is already covered by `archivio/1`. It lands when both forms persist every game.

**Why remove the size ceiling?**
The page is fully determined by the vendored inputs that the FR-080 manifest pins, and FR-082 compares it byte for byte with `build.py`, so a ceiling could never fail first. Every refresh would reopen its number for nothing. WI-6 sets a ceiling for the core-built page.

**Performance and cost?**
WI-1 makes LLM calls only for the settings test. The six new kinds add light calls per game day in the island (a confessional every night with the show on, talent nights, judgements of challenges and bets, looks of added people and animals); their cost is measured in WI-2.

**Determinism?**
The browser is no longer exactly reproducible by the golden harness: the instant replay, on by default, pauses the engine on a real-time cooldown that no fake clock reproduces. The harness excludes those pauses on purpose and records it in its header (AM3-08); everything else stays deterministic under the fake clocks, and the goldens are recorded from the new page.

**Integration with what is already built?**
The kinds list, its guard test, the OpenAPI enum and the core contract already encode 59 kinds; AM3-07 grows them to 65 red-first, with a fixed order. The archive and the B2 core are untouched, because the archive files did not change.

**Operations and privacy?**
At the next refresh before WI-1 lands, the local manifest check fails and a new amendment records it, as A-06 says. The artifact's cloud copy stores the whole archive under the claude.ai user id (`backup.js:90`); it is artifact-only and stays out of the web form. No new secret, route or field.

**Alternatives considered.**
A full amendment on all 30 addenda (rejected: cost and churn, D-07-0); freezing on the 23 November page (rejected: «deve entrare tutto» and the folder no longer builds it).
