# Technical Guide

**Live:** [document-intelligence-m.vercel.app](https://document-intelligence-m.vercel.app/) · **API docs:** `/api/v1/docs` (Swagger UI) · **OpenAPI:** `/api/v1/openapi.json`

| Guide | Covers |
|---|---|
| [Architecture](architecture.md) | Monorepo layout, Express API, packages, entrypoints |
| [Pipeline & Jobs](pipeline-and-jobs.md) | 8-stage document engine, job queue, retries, status rules, `NormalizedDocument` contract |
| [Generative AI Engine](ai-engine.md) | `packages/ai-engine`, providers (`@openai/agents` + mock), prompts, schemas, grounding |
| [Configurable Audit Engine](audit-engine.md) | `packages/audit-engine`, rule types, findings, outcomes, review, config versions |
| [API Reference](api-reference.md) | All `/api/v1/*` endpoints, curl examples, Zod validation, error codes |
| [Operations](operations.md) | Commands, tests, configuration, logging, Vercel deployment, limits |
