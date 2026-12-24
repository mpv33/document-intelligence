# M15 · Design Decisions, Trade-offs & Interview Guide

[← M14 · Operations & Deployment](./m14-operations-deployment.md) · [Guide index](../README.md)

Why the platform is built the way it is, what it deliberately doesn't do yet, and short answers to the questions reviewers and interviewers ask most.

## Key decisions

The reasoning behind each major choice is explained in the module that owns it (for example, why sessions use cookies in [M2](../02-auth-and-access/m02-authentication-accounts.md), why the job queue lives in MongoDB in [M4](../03-documents-and-extraction/m04-documents-jobs.md), and why audit math runs in code in [M7](../04-ai-and-audit/m07-ai-audit.md)). This module collects the trade-offs and the interview questions.

## Interview cheat sheet

**"Walk me through what happens when I upload a file."**
Multer reads it into memory → the auth gate identifies the caller and org → SHA-256 dedupe within the org → the original goes to GridFS → a `Document` (`queued`) and a `Job` are inserted → the worker atomically claims the job, runs the 8-stage engine, saves the `NormalizedDocument`, and publishes `document.processed` → the client polls (or the SDK's `waitForDocument`) until it's done.

**"How do you stop users from seeing each other's data?"**
One auth gate turns every credential into a principal with an `orgId`; every service filters by it; cross-org lookups return 404 so existence isn't leaked; API keys carry their org too, so SDK and MCP are scoped the same way.

**"How is the LLM kept honest?"**
It only sees the document's own extracted JSON, user text is fenced as untrusted, output is Zod-validated and retried, evidence IDs are checked against the document, missing values are `null` with a reason, and arithmetic/date checks are computed in code.

**"How does MCP reuse your security?"**
Hosted MCP tools call the same REST API with the caller's API key, so scopes, rate limits, org isolation, and metering apply to every tool call without duplicating logic.

**"Why a MongoDB job queue instead of Redis/BullMQ?"**
One less piece of infrastructure. An atomic `findOneAndUpdate` with a lease gives safe claiming, crash recovery, and backoff. BullMQ is the upgrade path if throughput grows.

**Honest limitations (good to raise yourself):**
- Rate-limit counters, the suggestion cache, and webhook retry timers are in-process; multiple instances need Redis or a durable queue.
- On Vercel there's no background worker: processing runs inside the upload request, and scheduled retries only run when another request triggers the worker.
- The 85% approval threshold is enforced by clients, not the API.
- CORS allows all origins (cookie writes are still protected by SameSite=Strict and the Origin check).
- The JWT secret is derived from the super admin key; a dedicated secret would allow rotating them separately.

---

[← M14 · Operations & Deployment](./m14-operations-deployment.md) · [Guide index](../README.md)
