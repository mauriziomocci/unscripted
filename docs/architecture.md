# Architecture

This page shows how the workspaces depend on each other and which ports connect `packages/core` to the outside world.

## Workspaces

Dependencies point one way: `core` is read by `ui`, `ui` by the apps, and the golden harness reads `core` only. ESLint enforces it (`boundaries/dependencies`).

```text
                 +-----------------------+
                 |     packages/core     |   pure TypeScript: rules, planners, prompts,
                 |   (no DOM, no Node)   |   parser, shared contract suites
                 +-----------------------+
                  ^          ^          ^
                  |          |          |
   tools/golden --+          |          +-- packages/ui   (React screens of both forms)
                             |                  ^      ^
                             |                  |      |
                       apps/server          apps/web  apps/artifact
                  (Fastify, PostgreSQL,    (Vite, the web form)   (single HTML file for claude.ai)
                   holds the API keys)
```

## Ports of core

Core owns no clock, no randomness, no network and no storage. Each effect arrives through a port that the app on top implements, and the shared suites in `@unscripted/core/testing` prove that every implementation behaves the same.

| Port | Declared in | Implemented by | Proved by |
|---|---|---|---|
| `CharacterStore` | `src/store/characterStore.ts` | the in-memory store of `@unscripted/core/testing` (exists); `PgCharacterStore` in the server (planned in T131-T132), `IndexedDbStore` in the artifact (planned in T217) | `describeCharacterStore` |
| `ArchiveClient` | `src/archive/archiveClient.ts` | `StoreArchive` (exists, over any store); `HttpStore` in the web app (planned in T206), `LocalArchive` in the artifact (planned in T219) | `describeArchiveClient` |
| `LlmClient` | `src/llm/request.ts` | `HttpLlmClient` in the web app (planned in T204), `ArtifactLlmClient` in the artifact (planned in T221); `withSharedQueue` (exists) wraps any of them for the Venture | `describeLlmClient` |
| `Clock`, `Scheduler` | `src/time/ports.ts` | the platform, or a fake in tests | unit tests |

Only `packages/core` holds game code today. The other workspaces are shells (the artifact only rebuilds the vendored legacy page) that the lint boundaries already protect; each adapter marked "planned" lands with the task named next to it in `specs/20261126-130502-wi1-foundation/tasks.md`.

Every archive rule lives in the planners under `src/archive/planners/`; `StoreArchive` is the only code that applies their batches to a store, so the server and the artifact cannot drift apart.
