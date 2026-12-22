# Architecture Decisions

## ADR-001: MongoDB Atlas (replaces PostgreSQL)

- **Status:** Accepted (2026-12-23). Reflected in BRD §4 Database (originally PostgreSQL).
- **Decision:** Use MongoDB Atlas through the official `mongodb` v7 driver.
- **Why:** Docker is unavailable on the dev machine, and the normalized result is JSON-shaped.
- **How:** `apps/api/src/db.ts` connects with `MONGO_URI`. `DocumentRepository` is the interface. `DocumentStore` implements it on collection `Document`, with indexes `Document_createdAt_idx` and `Document_status_idx`. Tests use `InMemoryDocumentRepository`.

## ADR-002: Express 5 (replaces NestJS)

- **Status:** Accepted (2026-12-23). Reflected in BRD §4 Framework (originally NestJS).
- **Decision:** Use Express 5 with TypeScript for `apps/api`.
- **Why:** Milestone 1 has six routes. NestJS decorators and DI added setup cost, and the decorator metadata did not work under `tsx`.
- **How:** `createApp(documents)` in `apps/api/src/app.ts` takes the service as a parameter, so tests can inject a fake. `multer` handles uploads. One error handler returns the standard envelope. All document logic lives in `packages/*` and does not depend on Express.

## ADR-003: npm Workspaces (replaces pnpm)

- **Status:** Accepted (2026-12-23). Supersedes BRD §5 `pnpm-workspace.yaml`.
- **Decision:** Use npm workspaces (`apps/*`, `packages/*`) with `package-lock.json`.
- **Why:** Works with the Node.js that is already installed. No pnpm install needed.
- **How:** The root `package.json` defines the workspaces and the scripts `setup`, `dev`, `build`, `start`, `test`, `build:packages`.
