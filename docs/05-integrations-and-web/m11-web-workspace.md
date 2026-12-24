# M11 · Web App & Workspace

[← M10 · MCP Server](./m10-mcp.md) · [Guide index](../README.md) · [M12 · Data Model →](../06-reference/m12-data-model.md)

| | |
|---|---|
| **Owns** | The React frontend: client routing, sign-in, the workspace sections, developer console, docs, and the no-login demo |
| **Source** | `apps/web/src/` — `App.tsx`, `lib/router.ts`, `lib/auth.ts`, `api.ts`, `lib/demoApi.ts`, `components/Workspace.tsx`, `FieldsPanel.tsx`, `AiAuditPanel.tsx`, `DocumentPreviewPane.tsx`, `AuthGate.tsx`, `DeveloperConsole.tsx` |
| **Talks to** | Every API module through `/api/v1` with the session cookie from [M2](../02-auth-and-access/m02-authentication-accounts.md) |

## The web app and how the workspace talks to the backend

### Routing (`apps/web/src/lib/router.ts`)

A small client-side router built on `history.pushState` and `useSyncExternalStore`, with no router library. Plain `<a href="/…">` links are intercepted so any component can link to a page.

| Route | Page |
|---|---|
| `/` | Landing page |
| `/demo`, `/demo/:id/:tab` | No-login demo: the real workspace components on a sample resume |
| `/workspace`, `/workspace/:id/:tab` | The signed-in workspace |
| `/developers` | API / SDK / MCP overview and industry use cases |
| `/developer` | Developer console: API keys, webhooks, team, usage |
| `/docs` | Developer docs |

### Sign-in from the browser (`apps/web/src/lib/auth.ts`)

All requests use `credentials: 'include'`, so the browser sends the `di_session` cookie automatically. `useAuthSession()` calls `GET /auth/me` on load; the workspace shows the sign-in/sign-up form (`AuthGate`) until a session exists. The token itself is never touched by JavaScript.

### Workspace sections and the endpoints behind them

| Section | What the user sees | Backend calls |
|---|---|---|
| Sidebar | Upload box, document list | `POST /documents`, `GET /documents` |
| Header | Filename, status, delete | `GET /documents/:id`, `DELETE /documents/:id` |
| Preview pane | The original file, page navigation | `GET /documents/:id/file` |
| Overview | Pages, tables, evidence counts, stage timings, integrity check | `GET /documents/:id/result`, `GET /documents/:id/verify` |
| Extracted | Text, blocks, tables, evidence per page | `GET /documents/:id/result` |
| Custom fields | Suggested prompts, prompt box, values with confidence and evidence, approve/edit/reject, history, saved prompts | `GET …/suggestions`, `POST/GET …/fields`, `PATCH …/fields/:runId/values/:field`, `/saved-prompts` |
| AI audit | Templates and suggestions, checklist, findings with "Computed by code" explanations, accept/dismiss, history | `GET /audit-templates`, `POST/GET …/audits`, `PATCH /audits/:runId/findings/:id` |
| Activity | Processing jobs, attempts, errors, retry, reprocess | `GET /jobs?documentId=`, `POST /jobs/:id/retry`, `POST …/reprocess` |
| Raw JSON | The full `NormalizedDocument`, copy and download | `GET /documents/:id/result` |

While a document is `queued` or `processing`, the workspace polls every 800 ms until it reaches `completed`, `partial`, or `failed`.

### How the demo works without a backend

`apps/web/src/api.ts` sends every request through `apiFetch()`. On `/demo` routes it calls `handleDemoFetch()` (`lib/demoApi.ts`) instead of the network: an in-browser mock that answers the same paths with the same shapes (sample resume, field runs, audit runs, review updates). Uploads, reprocessing, and anything else that would need a real account return a "sign up" message. The PDF preview is a static file in `apps/web/public/demo/`. Because the real components render the demo, it stays in sync with the product automatically.

## LLD · Frontend structure

```mermaid
flowchart TB
    app["App.tsx<br/>usePath() client router"] --> landing["/ Landing<br/>Hero, Features, WorkspacePreview,<br/>Review, UseCases, Developers, CtaBand"]
    app --> devPage["/developers<br/>DevelopersPage"]
    app --> docs["/docs<br/>DeveloperDocs"]
    app --> console["/developer<br/>DeveloperConsole: keys, webhooks, team, usage"]
    app --> ws["/workspace and /demo<br/>Workspace"]

    ws --> gate{"/demo route?"}
    gate -->|no| auth["AuthGate<br/>useAuthSession: GET /auth/me"]
    gate -->|yes| demo["No sign-in<br/>demo document"]
    auth --> shell
    demo --> shell

    shell["Workspace shell"] --> sidebar["Sidebar<br/>upload, document list"]
    shell --> preview["DocumentPreviewPane<br/>/documents/:id/file"]
    shell --> tabs["Tabs"]
    tabs --> t1["Overview"]
    tabs --> t2["Extracted"]
    tabs --> t3["Custom fields<br/>FieldsPanel, 0.85 approval"]
    tabs --> t4["AI audit<br/>AiAuditPanel"]
    tabs --> t5["Activity<br/>jobs, retry, reprocess"]
    tabs --> t6["Raw JSON<br/>JsonViewer"]

    t1 & t2 & t3 & t4 & t5 & t6 --> apiTs["api.ts apiFetch()"]
    sidebar --> apiTs
    apiTs --> isDemo{"isDemoRoute()?"}
    isDemo -->|yes| mock["demoApi.ts<br/>in-browser mock, same response shapes"]
    isDemo -->|no| backend["fetch /api/v1/*<br/>credentials: include (cookie)"]
```

---

[← M10 · MCP Server](./m10-mcp.md) · [Guide index](../README.md) · [M12 · Data Model →](../06-reference/m12-data-model.md)
