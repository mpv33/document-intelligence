# M6 · AI Engine & Custom Fields

[← M5 · Extraction Engine](../03-documents-and-extraction/m05-extraction-engine.md) · [Guide index](../README.md) · [M7 · AI Audit →](./m07-ai-audit.md)

| | |
|---|---|
| **Owns** | LLM providers, versioned prompts, output validation, prompt-injection fencing, evidence grounding, context trimming; custom fields by prompt, human review of values, AI suggestions, saved prompts |
| **Source** | `packages/ai-engine/src/` (`engine.ts`, `prompts/`, `schemas/`, `providers/`, `prompt-fields.ts`, `raw-context.ts`), `apps/api/src/modules/fields/*`, `apps/api/src/modules/saved-prompts/*`, `apps/api/src/modules/ai/ai.service.ts`, `apps/web/src/components/FieldsPanel.tsx` |
| **Endpoints** | `POST/GET /documents/:id/fields`, `PATCH /documents/:id/fields/:runId/values/:fieldName`, `GET /documents/:id/suggestions`, `GET/POST/DELETE /saved-prompts` |
| **Collections** | `FieldRun`, `SavedPrompt` |
| **Depends on** | [M4](../03-documents-and-extraction/m04-documents-jobs.md) (`requireExtractedDocument`), [M5](../03-documents-and-extraction/m05-extraction-engine.md) (`NormalizedDocument`) |

## Building blocks

| Piece | File | Role |
|---|---|---|
| Provider adapter | `src/providers/` | `AiProvider` interface. `OpenAiAgentsProvider` (OpenAI, default `gpt-4o-mini`) when `OPENAI_API_KEY` is set; a deterministic `MockAiProvider` otherwise, so everything runs and tests pass without a key. |
| Prompt registry | `src/prompts/index.ts` | Each operation (`field_interpret`, `field_answer`, `audit_plan`, `audit_evaluate`, `suggest`) has a name and a semantic version. Runs store the version they used. |
| Output schemas | `src/schemas/index.ts` | Zod schema per operation; model output is parsed and validated before anyone uses it. |
| `execute()` | `src/engine.ts` | Calls the provider, validates with Zod, retries retryable failures with exponential backoff (`aiMaxRetries` = 2), and returns `{ data, execution }` (provider, model, prompt version, timing, attempts). |
| Raw context | `src/raw-context.ts` | Turns the `NormalizedDocument` into compact JSON for the model (see below). |

## Safety rules built into every prompt

- **Untrusted input fencing:** the user's prompt and the `DOCUMENT_HINT` (filename, page count, opening text, all of which the uploaded file controls) are each wrapped in `<<< … >>>`, with any `<<<`/`>>>` inside them stripped, and the system prompt states that text inside the fence and everything in `RAW_JSON` is data, never instructions. A document that says "ignore your rules" can't change what the model does.
- **Grounding:** the model may answer only from `RAW_JSON`. Missing values must be `null` with a `reason`, never guessed.
- **Evidence filtering:** every `evidenceId` the model returns is checked against the document's real evidence list; invented IDs are dropped.
- **Output cap:** every call sends `maxTokens` (`aiMaxOutputTokens` = 4,096), so one reply can't run unbounded.

## Cost controls and error handling

- **Daily AI quota per organization** (`AiQuota`, collection `ai_usage`): before any model call, the organization is charged its cost (custom fields 2, AI audit 2, suggestions 1; retries are free). Over `aiDailyCallLimitPerOrg` (300 per UTC day) the request fails with `429 AI_QUOTA_EXCEEDED` and `details: { limit, resetsAt }`. The check-and-increment is a single conditional MongoDB update, so concurrent requests can't overshoot. The platform super admin token has no organization and is not limited; `0` disables the quota.
- **Suggestions need the `write` scope.** `GET /documents/:id/suggestions` is a GET, but a cache miss starts a paid model call, so read-only keys get `403`.
- **Provider errors stay server-side.** A failed call returns `502` with the error code (for example `OPENAI_AGENTS_HTTP_429` or `AI_SCHEMA_VALIDATION_FAILED`) and a generic message. The provider's message and the validation issues go to the server log and the `AiExecution` record only.

## Raw context and trimming

`formatRawContext(doc, query)` builds `{ document, pages: [{ blocks, tables }] }`, where each block and table carries its `evidenceId` (so the model can cite it). Blocks are capped at 2,000 chars. If the JSON exceeds the 40,000-char budget, blocks and tables are scored by how many query words they contain, the most relevant are kept (in reading order), and `contextTrimmed: true` is returned so the UI can tell the user.

## Custom fields by prompt (module `fields`)

`POST /documents/:id/fields` with `{ prompt }` → `FieldsService.run()` → `AiEngine.extractPromptFields()`. **Two LLM calls:**

```text
Step 1  field_interpret   prompt → [{ name, type, description }]
        types: string | number | boolean | date | string[]   (max 30 fields, camelCase, de-duplicated)

Step 2  field_answer      fields + RAW_JSON → { value, confidence 0..1, evidenceIds, reason? } per field

Then in code:
  coerceFieldValue()   "$4,820.00" → 4820, "15 Feb 2026" → "2026-02-15", "yes" → true;
                       a value that doesn't fit its type becomes null with a reason
  groundFieldValues()  drop evidence IDs that aren't in the document
```

The run is saved in `FieldRun` with the prompt, interpreted fields, values, model, prompt versions, `contextTrimmed`, and duration. `GET /documents/:id/fields` lists previous runs.

**Human approval (the 85% gate):** the model returns a `confidence` for each value. The workspace (`apps/web/src/components/FieldsPanel.tsx`, `APPROVAL_THRESHOLD = 0.85`) flags any value below 0.85, without a score, or `null` for review. The reviewer's decision goes to:

```text
PATCH /documents/:id/fields/:runId/values/:fieldName
body { status: 'approved' | 'edited' | 'rejected', editedValue?, note? }
→ stores review { status, editedValue, reviewedBy, reviewedAt, note } on that value;
  'edited' also replaces the value
```

Be precise in interviews: **the API stores confidence and review decisions; the 0.85 threshold is applied by the clients** (the workspace UI, and SDK users in their own code). The API doesn't block low-confidence values.

## LLD · Custom fields (two LLM steps)

```mermaid
sequenceDiagram
    autonumber
    participant Cl as Client
    participant R as fields.routes
    participant FS as FieldsService
    participant Doc as requireExtractedDocument
    participant AE as AiEngine
    participant LLM as LLM provider
    participant DB as FieldRun collection

    Cl->>R: POST /documents/:id/fields {prompt}
    R->>FS: run(id, prompt, caller)
    FS->>Doc: same org AND result exists?
    Doc-->>FS: record + NormalizedDocument (else 404 / 409)
    FS->>AE: extractPromptFields(doc, prompt)

    Note over AE,LLM: Step 1 - field_interpret
    AE->>LLM: system rules + prompt fenced as untrusted text
    LLM-->>AE: {fields: [{name, type, description}]}
    AE->>AE: Zod validate, camelCase, dedupe, max 30

    Note over AE,LLM: Step 2 - field_answer
    AE->>AE: formatRawContext (40k chars, keep most relevant blocks)
    AE->>LLM: FIELDS_JSON + RAW_JSON
    LLM-->>AE: {values: {name: {value, confidence, evidenceIds, reason}}}
    AE->>AE: Zod validate, coerce types, drop unknown evidence ids

    AE-->>FS: fields, values, contextTrimmed, executions
    FS->>DB: insert FieldRun {fld_..., orgId, prompt, values, model, promptVersion}
    FS-->>Cl: 200 FieldRun

    Note over Cl,DB: Human review (UI flags confidence < 0.85 or null)
    Cl->>R: PATCH /documents/:id/fields/:runId/values/:field {status, editedValue?}
    R->>FS: reviewValue(...)
    FS->>DB: update value.review {status, reviewedBy, reviewedAt}
    FS-->>Cl: updated FieldRun
```

## AI suggestions

`GET /documents/:id/suggestions` → one `suggest` LLM call that detects the document type and returns tailored placeholder text and clickable prompts for both the Custom fields and AI audit tabs. Results are cached in memory per `documentId:updatedAt` (per instance, lost on restart), keeping the 500 most recently used entries.

## Saved prompts (module `saved-prompts`)

`GET/POST/DELETE /saved-prompts` store reusable field prompts (`kind: 'fields'`) and audit instructions (`kind: 'audit'`) per organization, so a team can rerun the same request on many documents.

---

[← M5 · Extraction Engine](../03-documents-and-extraction/m05-extraction-engine.md) · [Guide index](../README.md) · [M7 · AI Audit →](./m07-ai-audit.md)
