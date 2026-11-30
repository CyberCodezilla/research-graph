# Documentation maintenance

The docs are a manually refreshed snapshot of `main`. There is deliberately no CI gate that forces a docs update, decided on 25 November 2026. That means drift is a process risk, not a build failure; this page is the process.

## Source of truth

`main` is the source of truth for code and docs, and is the base for the next refresh. The 25 November snapshot (`docs/current-state-25-nov`) was merged into `main` as `eab8512` and is kept as history.

For the next refresh:

- Branch from `main` as `docs/current-state-<date>`, or make a single handed-off pass directly on `main` in the working tree.
- Rebase onto `main` before editing if the branch lives for more than a day, so the diff stays reviewable.
- Write status sections in undated, current-state phrasing. The README carries no dates at all — no month names, no years, no "as of" — so it does not rot between refreshes. Dates belong only in genuine historical records: the landed-PR table, a dated live-verification record, or this page's record of a past merge.
- Do not create a pull request unless asked; the branch, or the working tree, is the handoff.

The latest refresh was committed directly to `main`; no `docs/current-state-*` branch exists for it. A docs branch that is not merged is not a source of truth; it will drift.

## When to refresh

Refresh after any merge that changes one of these, and before the recording or a milestone:

| Change | Documents to re-check |
|---|---|
| Tables, enums, constraints, new migration files | `02-data-model.md`, `03-agent-pipeline.md` |
| Pipeline stage behaviour, model pins, pricing | `03-agent-pipeline.md`, `04-experiment-runtime.md`, `CLAUDE.md` |
| Routes, SSE events, approval flow | `01-architecture.md`, `09-pipeline-delivery-handoff.md` |
| Notes, tags, and edge review, including `POST /api/nodes`, `PATCH /api/nodes/:nodeId`, `PATCH /api/edges/:edgeId` | `01-architecture.md`, `02-data-model.md`, `README.md` |
| Landing page, UI primitives (`src/components/ui/*`, `src/components/landing/*`, `src/components/dither-kit/*`), screenshots | `README.md`, `01-architecture.md`, `07-workstreams.md` |
| Commands, dependencies, `pnpm lint`, CI | `README.md`, `CLAUDE.md`, `01-architecture.md`, `08-auth.md` |
| Deploy target, Vercel project, env vars, function limits | `11-deploy.md`, `README.md` |
| Auth, workspace membership | `08-auth.md`, `02-data-model.md` |
| Ownership or file layout | `07-workstreams.md`, `.github/CODEOWNERS` |
| A new surprising decision | a new ADR in `docs/adr/`, plus an update note in the ADR it changes |
| Anything that changes "what works on main" | the status section of `README.md`, `00-scope.md`, `05-plan.md`, `06-risks.md` |

## Refresh procedure

1. `git fetch origin` and fast-forward `main`.
2. Switch to the newest `docs/current-state-*` branch, or create one from `main`: `git switch -c docs/current-state-<date>`. A single handed-off pass may instead be made on `main` in the working tree.
3. Rebase onto `main` before editing.
4. Run `pnpm typecheck`, `pnpm lint`, `pnpm test`, and `pnpm db:check`; record the result in the branch description or a dated verification record in a document other than the README. The README status section stays undated.
5. Walk the trigger table above. Update every claim that is now false.
6. Re-check every relative link and every ADR reference.
7. Commit with a `docs:` message and push the branch, or leave the change uncommitted for handoff on `main` when that is the requested mode. Do not open a PR unless asked.

## What "manual" costs

This process cannot guarantee that another developer updates the docs. It only makes the obligation visible and cheap to perform. The failure mode is a stale status section that still says a feature is missing after it lands, or still says it works after it is removed.

If drift becomes a recurring problem, the cheapest upgrade is a CI job that fails a PR touching `src/`, the schema, `scripts/` or `package.json` unless it also touches `docs/`, or carries a `docs:not-needed` label. That is a deliberate deferred decision, not an oversight.

## Merged docs branches

These are fully merged into `main` (zero commits ahead) and are kept as history. Do not reopen them or base new work on them:

- `docs/merged-state-31-32`
- `docs/merged-state-34-38`
- `docs/29-demo-deck`
- `docs/30-demo-recording`
- `docs/current-state-25-nov`

The latest refresh is not on this list: it was committed directly to `main`, not kept as a docs branch.
