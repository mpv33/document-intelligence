# M2 · Authentication, Sessions & Accounts

[← M1 · Platform Architecture](../01-architecture/m01-platform-architecture.md) · [Guide index](../README.md) · [M3 · API Keys & Access Control →](./m03-api-keys-access-control.md)

| | |
|---|---|
| **Owns** | The platform auth gate, sign-up, login, session JWTs, CSRF protection, organizations, memberships, invites, super admin |
| **Source** | `apps/api/src/middleware/auth.middleware.ts`, `apps/api/src/modules/accounts/*` (`auth.routes.ts`, `account.service.ts`, `auth.crypto.ts`, `account.mongo-repository.ts`), `apps/web/src/lib/auth.ts` |
| **Endpoints** | `POST /auth/signup`, `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`, `POST /auth/switch-org`, `POST /auth/admin/login`, `GET /orgs/current/members`, `POST /orgs/current/invites`, `DELETE /orgs/current/members/:userId` |
| **Collections** | `users`, `organizations`, `org_memberships`, `org_invites`, `revoked_sessions` |
| **Depends on** | [M3](./m03-api-keys-access-control.md) (API key lookup, rate limiter) |

## The auth gate: one place decides "who are you?"

File: `apps/api/src/middleware/auth.middleware.ts` → `createPlatformAuth()`. It runs before every `/api/v1` route.

### What it produces

It attaches a **principal** to the request:

```ts
interface PlatformPrincipal {
  kind: 'api_key' | 'admin_token' | 'user' | 'anonymous';
  keyId?: string;   userId?: string;   orgId?: string;   orgRole?: OrgRole;
  scopes: ApiKeyScope[];   // 'read' | 'write' | 'admin'
}
```

Every route after the gate reads `req.principal` instead of re-checking credentials.

### Step by step

1. **CSRF check** (only for state-changing methods). If the request carries the `di_session` cookie, or is a sign-in/sign-up/logout call, its `Origin` (or `Referer`) must be the API's own host or listed in `trustedWebOrigins` (`config/index.ts`). Otherwise `403 CSRF_ORIGIN_REJECTED`. Requests with no Origin are non-browser clients and can't ride a victim's cookie, so they pass.
2. **Public paths** (`/health`, `/openapi.json`, `/docs`, `/auth/signup`, `/auth/login`, `/auth/admin/login`, `/auth/logout`) skip authentication. The credential paths are still rate limited per IP (`auth:<ip>`) to slow down password guessing.
3. **Identify the caller**, in this order:
   1. Super admin token (`X-Admin-Token` or Bearer) compared with `timingSafeEqual` → `admin_token` with all scopes.
   2. API key (`X-API-Key`, or `Authorization: Bearer dik_…`) → looked up by hash → `api_key` with the key's scopes and `orgId`.
   3. Session JWT (cookie `di_session`, or a Bearer token that doesn't start with `dik_`) → verified and checked for revocation → `user` with all three scopes inside their active org. A super admin session JWT becomes `admin_token`.
4. **Rate limit** the identity: `keyId`, else `usr:<userId>`, else `ip:<ip>`. Sets `X-RateLimit-Limit` / `X-RateLimit-Remaining`; over the limit → `429 RATE_LIMITED` with `Retry-After`.
5. **Reject** bad or missing credentials:
   - An unknown or revoked key → `401 INVALID_API_KEY`.
   - `/admin/*` needs the super admin → `401 SUPER_ADMIN_REQUIRED` (or `503 ADMIN_DISABLED` if no key is configured).
   - `/developer/*` needs any signed-in identity → `401 AUTH_REQUIRED`.
   - Everything else needs an identity when `authEnabled` is true → `401 API_KEY_REQUIRED`.
6. **Scope check**: the required scope is decided by the request:

   | Request | Required scope |
   |---|---|
   | `/developer/*`, `/admin/*` | `admin` |
   | `/mcp` | `read` (each tool call is checked again as its own request) |
   | `GET /documents/:id/suggestions` | `write` (a cache miss starts a paid model call) |
   | `GET` / `HEAD` | `read` |
   | anything else | `write` |

   Missing scope → `403 INSUFFICIENT_SCOPE`. A key with `admin` passes every check.
7. **Usage metering**: when the response finishes, API-key requests are counted per key per day (read/write/error) in `api_key_usage`.

## LLD · Request pipeline and auth gate

Middleware order for every request:

```mermaid
flowchart LR
    req(["HTTP request"]) --> cors["cors<br/>credentials: true"]
    cors --> json["express.json<br/>1 MB limit"]
    json --> log["requestLogger"]
    log --> gate["Platform auth gate<br/>sets req.principal"]
    gate --> router["Matching router<br/>Zod validation"]
    router --> svc["Service + repository"]
    svc --> ok(["200/201 { success, data }"])
    router -.->|"throws HttpError"| err["errorHandler"]
    gate -.->|"401 / 403 / 429"| err
    err --> fail(["{ success: false, error }"])
```

Decision logic inside the auth gate (`middleware/auth.middleware.ts`):

```mermaid
flowchart TD
    start(["Request on /api/v1"]) --> unsafe{"Unsafe method AND<br/>cookie or auth path?"}
    unsafe -->|yes| csrf{"Origin is API host<br/>or trusted origin?"}
    csrf -->|no| e403c["403 CSRF_ORIGIN_REJECTED"]
    csrf -->|yes| pub
    unsafe -->|no| pub{"Public path?<br/>health, docs, signup, login, logout"}
    pub -->|yes| iprl{"Credential path and<br/>IP over limit?"}
    iprl -->|yes| e429a["429 RATE_LIMITED"]
    iprl -->|no| next1(["next()"])

    pub -->|no| admin{"Valid X-Admin-Token?<br/>timingSafeEqual"}
    admin -->|yes| pAdmin["principal = admin_token<br/>all scopes"]
    admin -->|no| key{"X-API-Key or<br/>Bearer dik_... ?"}
    key -->|yes| lookup{"sha256 lookup:<br/>found and not revoked?"}
    lookup -->|yes| pKey["principal = api_key<br/>key scopes + orgId"]
    lookup -->|no| e401k["401 INVALID_API_KEY"]
    key -->|no| jwt{"di_session cookie or<br/>other Bearer token?"}
    jwt -->|"valid, not revoked,<br/>still a member"| pUser["principal = user<br/>read+write+admin in org"]
    jwt -->|"missing / invalid"| pAnon["principal = anonymous"]

    pAdmin --> rl
    pKey --> rl
    pUser --> rl
    pAnon --> rl
    rl{"Rate limit per key,<br/>user, or IP"} -->|exceeded| e429b["429 + Retry-After"]
    rl -->|ok| path{"Path rules"}
    path -->|"/admin and not admin"| e401a["401 SUPER_ADMIN_REQUIRED"]
    path -->|"/developer and anonymous"| e401d["401 AUTH_REQUIRED"]
    path -->|"other and anonymous"| e401r["401 API_KEY_REQUIRED"]
    path -->|ok| scope{"Has required scope?<br/>GET=read, write=write,<br/>/developer /admin=admin"}
    scope -->|no| e403s["403 INSUFFICIENT_SCOPE"]
    scope -->|yes| meter["On finish: record<br/>per-key usage"]
    meter --> next2(["next()"])
```

## Sign-up, login, and sessions (module `accounts`)

Files: `modules/accounts/auth.routes.ts`, `account.service.ts`, `auth.crypto.ts`, `account.mongo-repository.ts`.

### Data model

| Collection | Holds |
|---|---|
| `users` | `id` (`usr_…`), `email` (unique), `name`, `passwordHash` |
| `organizations` | `id` (`org_…`), `name`, `slug` |
| `org_memberships` | `orgId` + `userId` (unique pair), `role`: `org_admin` or `developer` |
| `org_invites` | `email`, `role`, single-use `token`, `acceptedAt` |
| `revoked_sessions` | `jti` of logged-out tokens, with a **TTL index** on `expiresAt` so MongoDB deletes them automatically once they would have expired anyway |

A user can belong to several organizations; the session carries one **active** org.

### Sign-up: `POST /auth/signup`

```text
body { email, password (8–128), name, orgName?, inviteToken? }   ← Zod
  1. normalize email (trim + lowercase); 409 EMAIL_TAKEN if it exists
  2. hash password with scrypt + random 16-byte salt → "salt:hash"
  3. create user  usr_<uuid>
  4a. with inviteToken → join that org with the invited role, mark invite accepted
  4b. without         → create a new org ("<name>'s Workspace"), user becomes org_admin
  5. sign a session JWT { sub: userId, orgId, jti, iat, exp = now + 7 days }
  6. set cookie di_session (HttpOnly, SameSite=Strict, Secure in production, 7-day maxAge)
  7. 201 { session, token }
```

**Why scrypt?** Passwords are low-entropy, so they need a slow, salted hash. Verification uses `timingSafeEqual` so response time doesn't leak how many bytes matched.

### Login: `POST /auth/login`

Look up the user by email, verify scrypt, require at least one membership (`403 NO_ORGANIZATION`), make the first org active, sign a new JWT, set the cookie. Wrong email and wrong password both return the same `401 INVALID_CREDENTIALS`, so attackers can't discover which emails exist.

### The session JWT (`auth.crypto.ts`)

It's a hand-written HS256 JWT: `base64url(header).base64url(payload).HMAC-SHA256(secret)`.

- **Verify:** recompute the signature, compare with `timingSafeEqual`, check that `sub`, `orgId`, `exp`, `jti` exist and `exp` is in the future.
- **Then** `AccountService.activeSession()` checks that the `jti` isn't in `revoked_sessions`, and `authenticateToken()` reloads the user and confirms they're still a member of `orgId`. Removing someone from an org therefore cuts off their access on the next request.
- **Secret:** `jwtSecret` is derived from `PLATFORM_SUPER_ADMIN_KEY` (`session:<key>`), with a dev fallback when unset.
- **Lifetime:** 7 days for users, 12 hours for super admin, no sliding renewal.

**Why a cookie and not localStorage?** `HttpOnly` means page JavaScript (and any XSS) can't read the token. `SameSite=Strict` stops browsers sending it on cross-site requests, and the Origin check in the auth gate is a second CSRF defense.

### Other account routes

| Route | What happens |
|---|---|
| `POST /auth/logout` | Stores the token's `jti` in `revoked_sessions`, clears the cookie. A copied token stops working immediately. |
| `GET /auth/me` | Returns `{ authenticated, session }`. The web app calls this on load to know whether to show the workspace or the sign-in screen. |
| `POST /auth/switch-org` | Confirms membership, issues a new JWT for the target org, revokes the old one. |
| `GET /orgs/current/members` | Members and pending invites of the active org. |
| `POST /orgs/current/invites` | `org_admin` only. Existing user → added directly; new email → invite with a random token. |
| `DELETE /orgs/current/members/:userId` | `org_admin` only; you can't remove yourself. |
| `POST /auth/admin/login` | Body `{ key }` compared with `PLATFORM_SUPER_ADMIN_KEY`; issues a 12-hour super admin session that can see every org. |

## LLD · Sign-up, login, and session

```mermaid
sequenceDiagram
    autonumber
    actor U as User (browser)
    participant W as Web app
    participant G as Auth gate
    participant R as auth.routes
    participant A as AccountService
    participant DB as MongoDB

    U->>W: Fill sign-up form
    W->>G: POST /auth/signup (Origin header)
    G->>G: CSRF origin check + IP rate limit
    G->>R: public path, next()
    R->>R: Zod validate email, password 8-128, name
    R->>A: signup(input)
    A->>DB: find user by email
    alt email exists
        A-->>R: 409 EMAIL_TAKEN
    else new email
        A->>A: scrypt(password, 16-byte salt)
        A->>DB: insert users (usr_...)
        alt inviteToken present
            A->>DB: insert org_memberships (invited role), mark invite accepted
        else no invite
            A->>DB: insert organizations (org_...) + membership org_admin
        end
        A->>A: sign HS256 JWT {sub, orgId, jti, exp = 7 days}
        A-->>R: session + token
        R-->>W: 201 + Set-Cookie di_session (HttpOnly, SameSite=Strict)
    end

    Note over W,DB: Every later request
    W->>G: GET /documents (cookie sent automatically)
    G->>A: authenticateToken(jwt)
    A->>A: verify signature (timingSafeEqual) and exp
    A->>DB: jti in revoked_sessions?
    A->>DB: user exists and member of orgId?
    A-->>G: principal = user, orgId, scopes
    G->>R: next() with req.principal

    Note over W,DB: Logout
    W->>G: POST /auth/logout
    G->>A: revokeSession(jwt)
    A->>DB: insert revoked_sessions {jti, expiresAt} (TTL index cleans up)
    R-->>W: clear cookie
```

---

[← M1 · Platform Architecture](../01-architecture/m01-platform-architecture.md) · [Guide index](../README.md) · [M3 · API Keys & Access Control →](./m03-api-keys-access-control.md)
