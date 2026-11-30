# Plan — 30 November

Seven days, from 23 November to 30 November, four people part-time, one day lost to an exam on 26 November. Roughly 50 useful hours.

Re-baselined on 23 November. The earlier version of this plan assumed a ten-day run starting on the 20th; that start did not happen, so everything moved and the cut list moved up. The per-person sequence lives in [07-workstreams](./07-workstreams.md).

The plan is ordered so that the demo is *recordable* as early as possible. A feature that is not in the five-minute video did not ship, regardless of how much of it works.

## Sequencing principle

Build the spine first, in the order the recording visits it, and skip anything that is not on the spine until the spine is finished. The spine is:

```
3 PDFs → claims with quotes → graph → plan → approve → run → verdict → what-if → compare
```

If everything else is missing and that spine works, the submission succeeds. If everything else works and the spine does not, it fails.

## Days

| Date | Milestone across all four streams |
|---|---|
| **Mon 23** | Contracts frozen — types, events, runner interface, schema, scaffold, workspace fixture. Everything else can start |
| **Tue 24** | Ingestion runs on the three PDFs; canvas renders the fixture; auth works; E2B runs a script |
| **Wed 25** | Claims extracted with quotes; runner returns an `ExperimentResult`; SSE endpoint exists |
| **Thu 26** | *Exam day.* Deck outline only |
| **Fri 27** | **The pipeline is wired end to end.** Run A produces a verdict on screen. This is the pivot |
| **Sat 28** | Run B beside Run A; retry loop; notebook export; dashboard. **Segments recorded** |
| **Sun 29** | Video assembled, deck finished, deploy checked, what the recording exposed gets fixed |
| **Mon 30** | Submitted |

Friday 27 is the compression point. If the pipeline is not wired by end of Friday, cut in this order: scoring dashboard → Firecrawl → notebook export → retry loop. Do not cut what-if, and do not cut the comparison view.

## Landed

The plan above is intent; this table is what is on `main`. Updated as PRs merge.

| Date | Landed | PR |
|---|---|---|
| 23 Nov | TanStack Start scaffold, shared contracts, `ExperimentRunner` interface | [#31](https://github.com/ivory-26/research-graph/pull/31) |
| 23 Nov | Drizzle schema, evidence and self-loop checks, pgvector migration, Neon client | [#32](https://github.com/ivory-26/research-graph/pull/32) |
| 23 Nov | SSE transport primitives: framing and `Last-Event-ID` parsing, 15 s heartbeat, abort-aware 500 ms approval polling, 240 s stream budget | [#33](https://github.com/ivory-26/research-graph/pull/33) |
| 23 Nov | Gemini `callModel` wrapper: sequential queue, bounded 429 backoff, Zod validation, one `agent_tasks` row per physical attempt with latency, tokens and cost | [#34](https://github.com/ivory-26/research-graph/pull/34) |
| 23 Nov | Neon Auth session verification, workspace membership guard and same-origin `/api/auth/$` proxy, with auth docs and a live-branch harness | [#36](https://github.com/ivory-26/research-graph/pull/36) |
| 23 Nov | Pipeline runtime persistence: ordered event log and replay, one execution claim per experiment, and compare-and-set approval gates | [#37](https://github.com/ivory-26/research-graph/pull/37) |
| 23 Nov | Dependency refresh: pnpm 12.23.0, `@xyflow/react` 13.0.3, `unpdf` 2.2.2; declared Node floor raised | [#38](https://github.com/ivory-26/research-graph/pull/38) |
| 23 Nov | Runtime moved to Node 26 LTS (`26.x`); `.nvmrc` and `.node-version` pin 26.13.1 | [#41](https://github.com/ivory-26/research-graph/pull/41) |
| 24 Nov | PDF coordinate reading order and ~800-token chunking (#10) | [#44](https://github.com/ivory-26/research-graph/pull/44) |
| 24 Nov | Batch embeddings on `gemini-embedding-2` and pgvector storage (#11) | [#45](https://github.com/ivory-26/research-graph/pull/45) |
| 24 Nov | `EXTRACT_CLAIMS` with verbatim quote validation (#12) | [#46](https://github.com/ivory-26/research-graph/pull/46) |
| 24 Nov | `PROPOSE_EDGES` with evidence validation (#13) | [#47](https://github.com/ivory-26/research-graph/pull/47) |
| 24 Nov | Cross-source retrieval and "ask across sources" with verified citations (#14) | [#48](https://github.com/ivory-26/research-graph/pull/48) |
| 24 Nov | Firecrawl ingestion for project pages and repo READMEs (#15) | [#49](https://github.com/ivory-26/research-graph/pull/49) |
| 24 Nov | `ExperimentSpec` rework, hero spec, E2B runner and `EVALUATE` (#23, #25); replaces the reverted #40 | [#43](https://github.com/ivory-26/research-graph/pull/43) |
| 24 Nov | UI workstation: canvas, evidence, approval, comparison, dashboard, exports | [#51](https://github.com/ivory-26/research-graph/pull/51) |
| 24 Nov | Pinned-environment verification and the real hero run (#24) | [#54](https://github.com/ivory-26/research-graph/pull/54) |
| 24 Nov | Read-only OpenCode PR reviewer in GitHub Actions | [#50](https://github.com/ivory-26/research-graph/pull/50) |
| 25 Nov | SSE delivery and cross-request approval: both routes mounted, real plan/execute/evaluate provider (#6) | [#52](https://github.com/ivory-26/research-graph/pull/52) |
| 25 Nov | Guard against `NaN` embedding token usage from the AI SDK | [#55](https://github.com/ivory-26/research-graph/pull/55) |
| 25 Nov | Review nits from #44–#49, including workspace isolation in `storeEdges` | [#56](https://github.com/ivory-26/research-graph/pull/56) |
| 25 Nov | Review pull requests from the approved fork without executing fork code | [#60](https://github.com/ivory-26/research-graph/pull/60) |
| 25 Nov | Completed extraction strategies (`single_pass`, `sectioned`, `table_first`), workspace pipeline and #13 contracts | [#61](https://github.com/ivory-26/research-graph/pull/61) |
| 27 Nov | EXECUTE adopts the queued what-if child Run B, keeping its run id and lineage | [#62](https://github.com/ivory-26/research-graph/pull/62) |
| 27 Nov | Retry/repair loop wired into EXECUTE (#26) | [#65](https://github.com/ivory-26/research-graph/pull/65) |
| 27 Nov | What-if branch with a one-parameter diff and `parentRunId` lineage (#27) | [#66](https://github.com/ivory-26/research-graph/pull/66) |
| 27 Nov | Server-side notebook export persisted in `run_artifacts` (#28) | [#67](https://github.com/ivory-26/research-graph/pull/67) |
| 27 Nov | Graph write-back: `projectRunToGraph` projects terminal runs into the graph (#7) | [#69](https://github.com/ivory-26/research-graph/pull/69) |
| 27 Nov | Seed rebuilds the recorded workspace through production workflows (#8) | [#70](https://github.com/ivory-26/research-graph/pull/70) |
| 28 Nov | Optional Meta `muse-spark-1.3-contributor` text provider (ADR 0014) | [#71](https://github.com/ivory-26/research-graph/pull/71) |
| 28 Nov | Workspace evidence, extraction-run attribution and strategy metrics | [#72](https://github.com/ivory-26/research-graph/pull/72) |
| 28 Nov | Pre-deploy live-workflow fixes: ingestion attribution, sandbox ids on failures, template labels | [#73](https://github.com/ivory-26/research-graph/pull/73) |
| 29 Nov | Live per-experiment pipeline timeline with inline approval and replay (#75) | [#76](https://github.com/ivory-26/research-graph/pull/76) |
| 29 Nov | Auditor note nodes, tag categories and persisted edge review (#74) | [#77](https://github.com/ivory-26/research-graph/pull/77) |
| 30 Nov | Editorial UI overhaul, UI primitives and public landing page | [#79](https://github.com/ivory-26/research-graph/pull/79) |

#33 is transport only and #37 is the persistence layer. #52 mounts them: `GET /api/pipeline/:experimentId`, the route adapters, #4 authorization at the route boundary, the approval write path wired to the verified actor, and the database-backed approval read. What #52 deliberately did not do was #7's graph write-back; #69 landed that later, and `projectRunToGraph` now runs on every terminal run.

### Added after 25 November (PR #68)

| Piece | Owner issue | Notes |
|---|---|---|
| Sign-in / sign-up screens & route gate | #16 | `src/routes/sign-in.tsx`, `sign-up.tsx`, `index.tsx` `beforeLoad`, `src/utils/authClient.ts`. Signed-out visitors see the public landing page at `/`; signed-in visitors default to the workspace overview. Sign-in and sign-up forms remain available during a session lookup outage. |
| Browser→pipeline SSE & approval client | #20 | `src/utils/pipelineClient.ts`, `ApprovalModal.tsx`, `src/routes/index.tsx` |
| Guarded graph and workspace routes | #18 | `src/routes/api/graph.ts`, `src/routes/api/workspaces.ts`, `src/utils/graphClient.ts`. The canvas fits the workspace overview with 10% padding for cards and 18% for memory, within a 0.2×–2.4× zoom range. **Jump to node** focuses a card at 1.35× for reading. |
| Fixture run comparison | #21 | `src/components/panels/ComparisonView.tsx` shows the changed importance method and signed rank delta. |
| Guarded strategy dashboard data | Related to #22 | `src/routes/api/strategies.ts` reads workspace tasks, and `src/utils/strategyClient.ts` aggregates them per `(run, task_kind, strategy_id)` for the dashboard. Extraction and edge calls write a stable `input_ref.extractionRunId`; rows without one remain in the unattributed bucket. |

### Remaining

| Gap | Owner issue | Status |
|---|---|---|
| Automated strategy selection | #26 | Unbuilt. `agent_strategies` and `agent_tasks` exist and the dashboard ranks strategies per extraction run, but nothing chooses a strategy automatically; `pickStrategy` does not exist. Issue #26 is the retry/repair loop, which is built (#65) — not selection. |
| Deck | #29 | Remaining deliverable. |
| Final recording | #30 | Issue open. A 3:17 demo cut (9.6 MB) is committed at `docs/media/researchgraph-demo.mp4` and linked from the README. |
| Seed issue closure | #8 | Built in #70; `pnpm seed` and `pnpm seed:compare` exist. The issue remains open administratively. |

Production is live at <https://research-graph-sage.vercel.app> (Vercel project `research-graph`, team `sahil-64d5`); configuration and the environment-variable list are in [11-deploy](./11-deploy.md).

`pnpm typecheck`, `pnpm lint` and `pnpm test` pass on `main`. The default `pnpm test` run passes 27 transport checks, 607 app tests across 49 files, and 93 seed tests. It skips 87 opt-in integration tests that need a disposable Postgres, a real Neon branch, or live Gemini/Meta/E2B credentials.

## Workstreams

Not assigned to people — assign on the day, by who is free. The seams are chosen so that any stream can stall for a day without blocking the others.

| Stream | Owns | Talks to |
|---|---|---|
| A. Ingest + extract | `INGEST_SOURCE`, `EXTRACT_CLAIMS`, quote validation, embeddings | writes `sources`, `source_chunks`, `nodes` |
| B. Canvas | React Flow, node cards, evidence panel, graph queries | reads `nodes`, `edges`; writes positions only |
| C. Runtime | `PLAN_EXPERIMENT`, `EXECUTE`, `EVALUATE`, notebook export | writes `experiments`, `runs`, `run_artifacts` |
| D. Demo | seed script, video, deck, deploy | reads everything |

The integration seam — the point where four streams collide — is the write path from a completed run to its `result` node and `produced` edge. It is landed: `projectRunToGraph` in `src/server/pipeline.ts` (#7, #69, ivory-26) is called by the production stage provider on every terminal run.

## The seed script

**Built (#8).** `pnpm seed` rebuilds the recorded workspace from an empty database: three sources, their chunks, the claim and method nodes, the accepted edges, and both runs with their artifacts. Everything in the video is reproducible by running one command, which is also the honest answer to "is this real?". The original "under a minute" target is deferred by the recorded amendment on #8: free-tier replay completes within five minutes (3m07s measured), and a billed Gemini embedding key or recorded embeddings is the one-minute follow-up.

The seed is not a mock. It runs the real ingestion and the real pipeline; it just does it ahead of time so the recording does not depend on a live network.

## The recording

Five minutes, one take per section, assembled. Sections are recorded separately so a failure costs thirty seconds rather than the whole video.

| Time | Shot |
|---|---|
| 0:00–0:25 | Problem: a claim in a paper, and no way to know if it holds |
| 0:25–1:05 | Drop the hero PDF; Firecrawl pulls the project page; chunks appear with page anchors |
| 1:05–1:40 | "Ask across sources" — a question answered from all three papers with citations |
| 1:40–2:10 | The graph: claim, method, dataset, and edges that open to their evidence |
| 2:10–2:45 | The plan: generated script on screen, dataset and network policy shown, approve |
| 2:45–3:25 | Run A: noise feature at the top of the impurity ranking — the paper's bias, reproduced |
| 3:25–4:05 | What-if: switch to permutation importance; Run B; the comparison view |
| 4:05–4:35 | Dashboard: strategy success rates and cost; notebook export opened in Colab |
| 4:35–5:00 | What it means: reproducible, traceable, and honest about its mode |

The failure beat is recorded on day 6 or 7 from a **real** error encountered during development, not staged. If no real failure has occurred by day 7, that is itself a finding worth saying out loud in the deck.

Two things in the recording are not generated end to end. The plan is the hand-written `HERO_EXPERIMENT_SPEC_RUN_A`; the planner validates a spec but does not generate one. The what-if branch and its execution are built (#66, #62), but the comparison view still reads the recorded fixture rather than the Run A and Run B rows. Say on camera what each is.

## Rules

1. Nothing merges without being reachable from the demo flow.
2. Every number rendered as measured comes from a `runs` row. No hardcoded metrics, anywhere, including in the seed.
3. The deck is written on day 4 and day 6, not on day 8.
4. If a stream is blocked, its owner writes the seed data or the deck section instead of waiting.
