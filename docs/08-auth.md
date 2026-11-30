# Authentication

Neon Auth (managed Better Auth) owns identities and sessions. The application's `workspace_members` table grants workspace access through explicit rows keyed by Neon Auth user ID and workspace ID. See [ADR 0008](./adr/0008-neon-auth.md).

## App authentication flows

| Piece | State |
|---|---|
| Server-side session verification (`getCurrentUser`, `requireUser`) | Built |
| Same-origin `/api/auth/$` proxy | Built |
| Workspace membership guard (`requireWorkspaceAccess`, `enforceWorkspaceMembership`) | Built; the approval POST and the node/edge routes use it |
| Local and production-build harness (`scripts/auth-harness.mjs`) | Built |
| Sign-in / sign-up screens, route protection, sign-out UI | Built (`src/routes/sign-in.tsx`, `src/routes/sign-up.tsx`, `src/routes/index.tsx` `beforeLoad`, `Navbar` Sign Out) (#16) |
| Public landing page for signed-out visitors | Built (#79): `src/routes/index.tsx` renders `src/components/landing/LandingPage.tsx` for a signed-out visitor at a bare `/` |
| User-facing session state | Built via `getCurrentUser()` and `getCurrentUserForAuthPage()` in `beforeLoad` plus `src/utils/authClient.ts` against the `/api/auth/*` proxy |
| Google OAuth | Sign-in and sign-up start the Neon Google flow. Request middleware completes the verifier exchange before the route guard reads the session. |
| First-use workspace | The authenticated workspace list creates a personal workspace and owner membership together if the user has no memberships. |

## Routing

`src/routes/index.tsx` decides what `/` renders from the verified session:

- **Signed in.** The workspace page renders, defaulting to the overview page (`?page=overview`). `/sign-in` and `/sign-up` redirect a signed-in visitor to `/?page=overview`.
- **Signed out, bare `/`.** `LandingPage` renders. It is public UI only: the landing page reads no workspace data and every workspace API still enforces the session and membership guard below. A signed-out visitor is not granted workspace access by reaching it.
- **Signed out, workspace intent.** A `/` URL carrying `page`, `workspace`, `experimentId` or `monitorExperiment` redirects to `/sign-in` with `redirect` set to the original URL, so the sign-in screen returns the visitor to the requested view.
- **Sign-in and sign-up stay reachable.** Their `beforeLoad` uses `getCurrentUserForAuthPage()`, which treats an auth-service outage as signed out instead of throwing. The forms therefore still render during a session-lookup outage; a verified user is redirected to the overview. Protected routes use `getCurrentUser()`, which fails closed on an outage rather than presenting the visitor as signed out.
- **Development preview.** In a dev build only, `?preview=true` renders the fixture workspace without a session (`import.meta.env.DEV`). It is not present in a production build.

## Setup

Set the server environment variables listed in `.env.example`.

| Variable | Value |
| --- | --- |
| `NEON_AUTH_BASE_URL` | The managed Auth endpoint for the Neon branch, including its database path. It must be an absolute HTTPS URL; plain HTTP is accepted only for loopback development. |
| `NEON_AUTH_COOKIE_SECRET` | A persistent random secret of at least 32 characters. Generate one with `openssl rand -base64 32`. |
| `DATABASE_URL` | The application Postgres connection string for the branch with the committed migrations applied |

Enable the Google provider in Neon Auth and allow the application origin as a trusted domain. Configure the exact local or deployed origin used for the sign-in test.

## Sign-in and session

The TanStack route at `src/routes/api/auth/$.ts` forwards same-origin auth requests through the official `@neon/auth/server` proxy. When Google sign-in returns a Neon session verifier, the request middleware in `src/start.ts` exchanges it for session cookies before the route guard runs. It redirects to the callback URL with the verifier removed.

Use `authClient` in `src/utils/authClient.ts` against the same-origin route (`src/routes/sign-in.tsx` and `src/routes/sign-up.tsx`).

```ts
import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'

export const authClient = createAuthClient('', {
  adapter: BetterAuthReactAdapter(),
})
```

`src/utils/authClient.ts` configures this client and exports `signIn`, `signUp`, `signInWithGoogle`, `signOut`, and `sameOriginPath` for `src/routes/sign-in.tsx`, `src/routes/sign-up.tsx`, and `Navbar`. Route loaders call `getCurrentUser()` from `src/server/auth.ts`. It returns `{ id, email, name }` for a verified session and `null` for an anonymous request. The server verifies the session directly with Neon and forwards any refreshed cookies. An expired or revoked session (`401`/`403`) is signed out; any other auth-service failure throws rather than pretending the visitor is anonymous. `getCurrentUserForAuthPage()` is the outage-tolerant variant the public auth screens use, and `requireUser` middleware supplies the same identity as `context.user` for server functions that only require sign-in.

## Workspace authorization

On first use, `GET /api/workspaces` provisions a personal workspace and its `owner` membership in one transaction using the verified Neon user ID. Concurrent requests converge on the same workspace and membership. Users with existing memberships keep their assigned workspace roles.

```ts
import { requireWorkspaceAccess } from '../server/auth/workspace.server'

const { userId, workspaceId, role } = await requireWorkspaceAccess(
  request,
  experiment.workspaceId,
)
```

Pass the raw TanStack server route `Request` and resolve the experiment's workspace ID on the server. The guard verifies the request's session and reads the matching row through the Drizzle schema. It returns the verified actor ID, the authorized workspace ID, and the stored role. Use the returned `userId` for the approval decision.

The guard throws an error with status 401 for an anonymous request or 403 if membership cannot be confirmed. An auth service failure throws with status 502 and configuration errors use 500. Handle errors at the route boundary and send a private, uncached response. Same-origin checks for the approval POST and for an SSE GET that starts work are implemented in `src/server/pipeline-delivery/authorization.ts`.

## Verification

Run `pnpm test`, `pnpm typecheck`, `pnpm build`, and `node scripts/auth-harness.mjs --build`. The harness runs the app's auth route in a temporary copy with a smoke page. With its local upstream it checks sign-in, server identity, refreshed cookies, and cookie-less requests, then checks that the production build keeps the SDK server-side.

For a live identity check set `NEON_AUTH_BASE_URL`, `AUTH_HARNESS_EMAIL`, and `AUTH_HARNESS_PASSWORD` securely for an existing developer test account on a disposable Neon branch, then run `node scripts/auth-harness.mjs --real`. The harness signs in with that account and exercises the server user lookup and refresh.

The #4 live membership check used the #3 migration on an expiring Neon branch. It verified that a signed-in user is denied before assignment, gets access as the same actor after an explicit row is inserted, is denied for another workspace, and loses access when the row is removed. An anonymous request received 401.

`pnpm typecheck` and `pnpm test` verify the auth types and unit tests. The harness and the live membership check require Neon credentials and run separately from CI. The approval POST, `GET /api/graph`, `GET /api/workspaces`, `GET`/`POST /api/experiments`, `GET`/`POST /api/sources`, `GET /api/strategies`, `POST /api/nodes`, `PATCH /api/nodes/:nodeId`, and `PATCH /api/edges/:edgeId` use the auth and workspace guards, and the `/` route `beforeLoad` gate uses the session reader. The node and edge writes additionally require a same-origin `Origin` header. The public landing page is not one of these: it is rendered before any workspace request and gives a signed-out visitor no workspace data.
