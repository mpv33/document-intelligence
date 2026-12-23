# Generative AI Engine (Milestone 3)

`packages/ai-engine` is the AI layer. It has four parts:

| Part | File | Role |
|---|---|---|
| Provider adapter | `src/providers/` | `AiProvider` interface. `OpenAiAgentsProvider` runs prompts through `@openai/agents`. `MockAiProvider` is deterministic and is used when `OPENAI_API_KEY` is unset. |
| Prompts | `src/prompts/index.ts` | `PROMPT_REGISTRY` holds a name and semantic version for each operation. Prompts receive the document text and its evidence list (`ev_…` IDs). |
| Schemas | `src/schemas/index.ts` | Zod schema for each operation's output. |
| Engine | `src/engine.ts` | Calls the provider, parses and validates the JSON, retries rate limits, 5xx responses, and invalid output with exponential backoff (`aiMaxRetries`), and removes evidence IDs that are not in the document. |

## Request Flow

`POST /api/v1/ai/documents/:id/<operation>` → `AiService` loads the document's result (`409 RESULT_NOT_READY` while processing) → `AiEngine` runs the operation → response is `{ data, execution }` → one `AiExecution` record is written to MongoDB, whether the run succeeded or failed.

## Operations

- `classify` — category label, confidence, reasoning, candidate categories, evidence IDs
- `extract` — user-defined schema (1–50 typed fields: `string`, `number`, `boolean`, `date`, `string[]`) + `missingRequired`
- `summarize` — summary + key points
- `qa` — grounded answer + supporting statements
- `analyze` — overview + severity-tagged findings (`info`, `low`, `medium`, `high`)
- `compare` — similarities and differences across 2–5 documents

## Output Rules

- Every statement has a `kind`: `fact` (stated in the document) or `inference` (the model's conclusion).
- `evidenceIds` contains only IDs that exist in the document.
- `execution` records `provider`, `model`, `promptName`, `promptVersion`, `durationMs`, `attempts`, and token `usage`.
- Prompts use at most 12,000 characters of document text and 40 evidence items (`compare` splits the character budget across documents).
