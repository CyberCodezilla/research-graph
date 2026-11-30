# ResearchGraph

An AI research workspace that turns a paper's claim into a connected, executable and auditable experiment.

Drop in a paper. The system extracts what it asserts, cites the passage, plans a minimal reproduction, runs it in an isolated sandbox, and tells you how far your result is from theirs — then lets you change one parameter and see what moves.

## Demo

[![The evidence graph with its citation inspector](docs/screenshots/demo/01-graph.png)](docs/media/researchgraph-demo.mp4)

[Watch the demo](docs/media/researchgraph-demo.mp4) (MP4, 3:17, 9.6 MB).

| Public landing | Workspace overview |
|---|---|
| ![The public landing page](docs/screenshots/pr-79/landing-desktop.png) | ![The workspace overview](docs/screenshots/pr-79/workspace-overview.png) |

More screenshots: [graph inspector](docs/screenshots/pr-79/graph-inspector.png), [note composer](docs/screenshots/issue-74/02-note-composer-modal.png), [tags and topic focus](docs/screenshots/issue-74/03-canvas-note-and-tag-categories.png), [persisted edge review](docs/screenshots/issue-74/06-persisted-edge-review.png).

## Why this is not another research chatbot

The graph is the presentation, not the product. The product is the claim:

- every relationship in the workspace carries the quote that justifies it
- every result is compared against the number the paper reported, under a declared reproduction mode
- the verdict is computed by code, not written by a model

## Current state

`main` implements the full spine end to end: a paper claim becomes an evidence-backed graph, the experiment is generated and approved, the run executes in the E2B sandbox, the verdict is computed by code, and `projectRunToGraph` writes the run and result nodes back into the graph on every terminal run. The eight stages run through the production pipeline provider.

The workstation renders a live database workspace when a workspace UUID is active and falls back to `fixtures/workspace.json` otherwise. `/` serves a public landing page to signed-out visitors; signed-in visitors land in the workspace overview.

**Built**

- Data model: Drizzle schema and migrations with 15 tables, pgvector, the `edges_have_evidence` check, durable `pipeline_events`, `execution_claims`, `approval_gates`, and `node_tags` with a `tag_category` (`topic`, `source_type`, `importance`). Migration `0003_loving_human_fly` adds tags and edge review tracking.
- Ingestion: coordinate-based PDF reading order, ~800-token chunks with 15% overlap, `gemini-embedding-2` at 768 dimensions, pgvector storage, Firecrawl project pages and repo READMEs.
- Extraction: all three strategies in `src/server/extract/claims.ts` — `single_pass`, `sectioned`, `table_first` — with claims validated against verbatim quotes, proposed edges with evidence, and workspace-scoped edge storage.
- Retrieval: cross-source passages and "ask across sources" with verified citations.
- Runtime: planner validation (no model-generated plan), the real E2B runner with pinned-package verification, the deterministic evaluator, a `gemini-4-hydrogen` `explain_gap` explanation that cannot change the verdict, the retry/repair loop, the what-if branch, queued Run B adoption, and notebook export.
- Delivery: `GET /api/pipeline/:experimentId` SSE, `POST /api/pipeline/:experimentId/approve`, a 240 s budget, a 15 s heartbeat, cross-request approval polling and `Last-Event-ID` replay, plus the live per-experiment pipeline timeline with inline approval and replay in Agent Monitor (#75).
- Auth: Neon Auth session verification, the same-origin `/api/auth/$` proxy, the workspace-membership guard, `/sign-in` and `/sign-up` screens (#16), and the `/` gate that serves the landing page to signed-out visitors and redirects workspace intent to sign-in.
- Seed: `pnpm seed` rebuilds the recorded workspace from an empty database through production ingestion, approval gates, E2B runs, evaluation and graph projection; `pnpm seed:compare` checks two fresh databases as one logical workspace (#8, complete in code although the issue remains open).
- Notes and review: auditor note nodes created through `POST /api/nodes` and updated through `PATCH /api/nodes/:nodeId`, category-grouped tags, topic focus in the canvas, and persisted edge review through `PATCH /api/edges/:edgeId`. No route permits manual edge creation or editing of edge evidence.
- UI: the React Flow canvas, evidence panel, approval modal, comparison view, strategy dashboard, notebook export, and an editorial public landing page with an overhauled workspace UI (#79). Primitives live in `src/components/ui`, charts in `src/components/dither-kit`, landing components in `src/components/landing`, and landing assets in `public/assets/landing/`; screenshots are in `docs/screenshots/pr-79/`. The app reads `GET /api/graph`, `/api/workspaces`, `/api/strategies`, `/api/experiments` and `/api/pipeline/:experimentId` when a database workspace/experiment UUID is active.
- Run artifacts: a successful run (including a successful repaired run) persists its reproducibility notebook; `GET /api/runs/:runId/artifacts` returns an authenticated manifest and `?artifact=<id>` / `?artifact=notebook` downloads the verified bytes. `ExportModal` uses it when a live run is supplied and stays explicitly in demo-fixture mode otherwise.
- CI: typecheck, tests and `db:check` on same-repository PRs, plus a read-only OpenCode reviewer that also covers the approved fork (fork checks report `NOT RUN`).

**Not built**

- Automated strategy selection (`pickStrategy`). `agent_strategies` and `agent_tasks` exist and the dashboard aggregates them. The repair loop and what-if branch are built; neither is strategy selection.

The deck (#29) remains, and issue #30 tracks the final recording; the demo cut above is committed in `docs/media/researchgraph-demo.mp4`.

**Deployed**

Production is live at <https://research-graph-sage.vercel.app> (Vercel project `research-graph`, team `sahil-64d5`; #9 closed). The current production deployment is Ready and aliased to that URL, created from the `c36f242` merge. The Nitro preset, Node 26 pin, 300 s function duration and environment-variable list are configured in [`docs/11-deploy.md`](./docs/11-deploy.md).

**Checks:** `pnpm typecheck`, `pnpm lint` and `pnpm test` pass: 27 transport checks, 607 app tests across 49 files, and 93 seed tests. The 87 opt-in integration tests that need external services skip without them.

| Document | Contents |
|---|---|
| [00-scope](./docs/00-scope.md) | product brief, the demo, non-goals, success criteria |
| [01-architecture](./docs/01-architecture.md) | system shape, trust boundary, what is built |
| [02-data-model](./docs/02-data-model.md) | schema, and the rules the database enforces |
| [03-agent-pipeline](./docs/03-agent-pipeline.md) | the eight stages and how they run |
| [04-experiment-runtime](./docs/04-experiment-runtime.md) | spec, result, E2B adapter, notebook export |
| [05-plan](./docs/05-plan.md) | the plan and what landed |
| [06-risks](./docs/06-risks.md) | what breaks, and the honest answers |
| [07-workstreams](./docs/07-workstreams.md) | the four-way split and file ownership |
| [08-auth](./docs/08-auth.md) | Neon Auth setup, proxy, workspace guard |
| [09-pipeline-delivery](./docs/09-pipeline-delivery-handoff.md) | SSE delivery, approval path, test and live-run record |
| [10-docs-maintenance](./docs/10-docs-maintenance.md) | the manual refresh process and when each doc must change |
| [11-deploy](./docs/11-deploy.md) | current deployment configuration: Vercel/Nitro, environment variables |
| [GLOSSARY](./GLOSSARY.md) | the vocabulary |
| [ADRs](./docs/adr/) | why the surprising decisions were made |

## Commands

```bash
pnpm dev            # TanStack Start dev server on :3000
pnpm build          # Vite client + SSR
pnpm start          # run the built Nitro server
pnpm typecheck      # tsc --noEmit, then the seed tsconfig
pnpm lint           # oxlint src
pnpm test           # node:test transport files, then the Vitest app and seed suites
pnpm verify:hero    # Docker-only hero-spec verification; needs a running daemon
pnpm db:generate    # after editing src/db/schema.ts
pnpm db:migrate     # apply committed migrations
pnpm db:push        # disposable branch only: pgvector bootstrap, then push
pnpm db:check       # validate the migration journal and snapshots
pnpm db:studio      # inspect the public schema
pnpm seed           # rebuild the recorded workspace from an empty database (#8)
pnpm seed:compare   # compare two seeded databases as one logical workspace
pnpm seed:check     # typecheck the seed scripts
pnpm seed:test      # run the seed Vitest suite
```

## Stack

TanStack Start 1.169.7 (`@tanstack/react-router` 1.170.46) · React 19.3.1 · TypeScript 7.0.2 · Tailwind CSS 4.1.18 · Neon Postgres (pgvector) · Drizzle 0.45.4 · Vercel AI SDK 7 (`ai` 7.0.179, `@ai-sdk/google` 4.0.124, `@ai-sdk/react` 4.0.184) · Google Gemini (`gemini-3.8-flash`, `gemini-4-hydrogen` for `explain_gap`, `gemini-embedding-2`) · optional Meta Model API (`muse-spark-1.3-contributor` via `META_API_KEY`) · E2B 2.64.0 · Firecrawl · `unpdf` 2.2.2 · Zod 4.6.7 · `@xyflow/react` 13.0.3

UI dependencies: `motion` ^14.14.0 · `radix-ui` ^1.8.1 · `class-variance-authority` ^0.7.1 · `d3-scale` ^4.0.3 · `d3-shape` ^3.2.1 · `@number-flow/react` ^0.6.2 · `lucide-react` 1.77.0

Text calls use Meta Model API's `muse-spark-1.3-contributor` (Contributor mode) when `META_API_KEY` is set; otherwise they use `gemini-3.8-flash`. The evaluator's `explain_gap` stays on `gemini-4-hydrogen`, embeddings stay on `gemini-embedding-2`, and the seed pins Meta for its recording.

Node 26.x, ESM only. `.nvmrc` and `.node-version` pin 26.13.1.

## Experiment runtime

Generated Python experiments execute in an isolated E2B sandbox (`researchgraph-python:locked`, 1 vCPU, 2048 MB RAM, networking disabled at run time). The runner verifies the pinned package versions (`numpy==2.5.5`, `pandas==2.3.3`, `scikit-learn==1.9.1`, `scipy==1.17.1`, `matplotlib==3.10.0`) before accepting a result. The same environment is available through `Dockerfile.template` and the hardening flags in [docs/04](./docs/04-experiment-runtime.md); `pnpm verify:hero` reproduces the hero run through Docker and checks its metrics against `HERO_RECORDED_RUN_RESULT`. The demo path uses E2B.

## Credit

The node/edge vocabulary and the `command_receipts` idea are borrowed from [FOREST](https://github.com/mikamikasuki/FOREST) (Apache-2.0). No code is copied.
