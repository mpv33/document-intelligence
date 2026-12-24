# Configurable Audit Engine (Milestone 4)

Audits check a processed document against rules you configure as JSON. No code changes are needed. Deterministic rules and AI-assisted checks run together. Each finding links to evidence and can be reviewed by a person.

## Parts

| Part | Where | Role |
|---|---|---|
| Rule engine | `packages/audit-engine/src/rules/` | One evaluator per rule type, plus field resolution, value parsing (`"$4,500.00"` → 4500, dates), and comparison. |
| Config | `packages/audit-engine/src/config/` | Zod schema that validates configs, rule versioning, and built-in templates. |
| Engine | `packages/audit-engine/src/engine.ts` | `evaluateAudit()` runs every rule in config order and builds findings. It is a pure function with no I/O and no AI calls. |
| Summary and review | `packages/audit-engine/src/summary.ts`, `review.ts` | Combines results into an outcome. Applies review decisions and recomputes the outcome. |
| API | `apps/api/src/modules/audit/` | `AuditService` loads the config and document, calls AI through `AiService` (so every call is logged to `AiExecution`), runs the engine, and stores the run. |
| UI | — | The workspace now uses the AI audit (`apps/web/src/components/AiAuditPanel.tsx`, BRD v4). This rule-based engine remains available through `/audit/*`, but it no longer has a workspace screen. |

## Run Flow

```text
POST /api/v1/audit/runs { documentId, configId, configVersion?, fields?, skipAi? }
  1. load config (latest or pinned version) and the document's NormalizedDocument
  2. fields: values you pass in `fields` are used as-is; the rest of extractionSchema
     is extracted with one AI call (skipped when skipAi = true)
  3. for each enabled ai_anomaly rule whose `when` condition holds: one AI analyze call
  4. evaluateAudit(): run every rule in order → ruleResults + findings + summary
  5. store AuditRun with the config snapshot, rule versions, fields, and AI execution IDs
```

AI failures never fail the request. If extraction fails, rules that need those fields report `error`. If an AI anomaly check fails, its rule reports `error`. In both cases the outcome is `incomplete`.

## Fields

Rules reference two kinds of fields:

- **Extracted fields:** names from the config's `extractionSchema`, extracted by AI or passed in `fields`. AI-extracted values carry evidence IDs.
- **Built-in facts:** `$pageCount`, `$tableCount`, `$sizeBytes`, `$filename`, `$mimeType`, `$title`, `$status`, `$textLength`, `$warningCount`, `$errorCount`, `$ocrPageCount`. These are read directly from the document and are always deterministic.

Config validation rejects rules that reference any other field.

## Rule Types

| Type | Settings | Fails when |
|---|---|---|
| `required_field` | `field` | The field is missing or empty. |
| `completeness` | `fields`, `minRatio` (0–1) | Too small a share of `fields` is present. |
| `cross_field` | `left`, `operator` (`eq`, `neq`, `lt`, `lte`, `gt`, `gte`), `right`, `tolerance?` | The comparison is false. It is skipped if either side is missing. Numbers and dates support every operator; text supports `eq`/`neq`. |
| `numeric_range` | `field`, `min?`, `max?` | The value is outside the range or is not a number. |
| `date_range` | `field`, `notBefore?`, `notAfter?` (YYYY-MM-DD) | The date is outside the range or is not a date. |
| `text_pattern` | `pattern` (regex), `flags?`, `mustMatch` | Required text is absent (`mustMatch: true`), or prohibited text is present (`false`). Prohibited matches link to the matching evidence. |
| `field_format` | `field`, `pattern?`, `flags?`, `allowedValues?` | The field's value does not match the regex, or is not one of `allowedValues` (case-insensitive). Skipped when the field is missing. |
| `ai_anomaly` | `instructions`, `minSeverity?` (default `low`) | The model reports findings at or above `minSeverity`. |

Every rule has an `id`, a `name`, and an optional `enabled` and `when` condition (`{ field, operator, value }`, where operator can also be `exists` or `not_exists`). Rules that are disabled, or whose condition is not met, are `skipped`. Deterministic rules also need a `severity` (`info`, `low`, `medium`, `high`, `critical`).

Templates: `GET /api/v1/audit/templates` returns three starting configs. **Document quality** uses built-ins only, with no AI. **Invoice audit** and **Contract audit** combine extraction, rules, and AI review.

## How Values Are Read

The checks never compare raw text directly. Each value is read first:

- **Placeholders are missing.** `N/A`, `none`, `null`, `-`, `not specified`, and blank text count as absent, so a required field fails and a format check is skipped.
- **Whitespace and case are ignored** for text comparisons. `"Acme   Corp"` equals `"acme corp"`.
- **Numbers** accept currency symbols, codes, and thousands separators (`$4,500.00`, `USD 120`).
- **Dates** accept ISO (`2026-02-15`), named months (`15 Feb 2026`, `February 15, 2026`), and numeric forms (`03/04/2026`). For numeric forms, the config's `dateOrder` decides the order:

| `dateOrder` | `03/04/2026` means | Use for |
|---|---|---|
| `auto` (default) | 3 April, unless the second part is above 12 (then month first) | Mixed input |
| `dmy` | 3 April 2026 | India, UK, most of Europe |
| `mdy` | 4 March 2026 | United States |

Impossible dates such as `31/02/2026` are not dates.

Every run stores `fields[name].normalized` next to the raw `value`: a number, an ISO date (`YYYY-MM-DD`), a boolean, trimmed text, or a list. `null` means missing or a placeholder. The field is omitted when the raw value cannot be read as its type. The web report shows the raw value with the normalized value after it (for example `03/04/2026 → 2026-04-03`).

## Findings and Outcome

A finding has a `severity`, a `title`, an `explanation`, `fields`, `evidenceIds`, and a `review.status`. `source: "rule"` marks a deterministic check, and `source: "ai"` marks an AI-assisted one. AI findings also carry `aiKind` (`fact` or `inference`). Evidence IDs are checked against the document, and invented IDs are removed.

Finding IDs come from the rule: `fnd_<ruleId>` for rule findings and `fnd_<ruleId>_<n>` for AI findings. With the same config, document, and field values, deterministic rules return identical results.

| Outcome | When |
|---|---|
| `failed` | An active finding (`open` or `confirmed`) is at or above `thresholds.failOnSeverity` (default `high`). |
| `incomplete` | Nothing fails, but at least one rule reported `error`. |
| `passed_with_findings` | Active findings exist, all below the threshold. |
| `passed` | No active findings and no errors. |

## Review

`PATCH /api/v1/audit/runs/{id}/findings/{findingId}` with `{ status, reviewer?, note? }`. The status is one of `open`, `confirmed`, `dismissed`, or `resolved`. Dismissed and resolved findings stop counting toward the outcome, so the summary is recomputed. Every change is appended to the run's `history`. `summary.reviewState` is `pending` while any finding is open.

## Versions and History

- Creating a config sets `version: 1`. Each `PUT` stores a new version, and `GET /audit/configs/{id}/versions` lists them all.
- Each rule has its own `version`. It increases only when that rule's definition changes, so unchanged rules keep their number.
- `PUT` accepts `expectedVersion`. If the config has moved on, it returns `409 AUDIT_CONFIG_VERSION_CONFLICT` instead of overwriting someone else's change.
- Every run stores `configSnapshot`, the exact config and rule versions it ran with. Runs survive config edits and deletion. `configVersion` on a run request re-runs an older version.

MongoDB collections: `AuditConfig` (latest version), `AuditConfigVersion` (one document per version), and `AuditRun`.

## Audit Schema (Web UI)

The former Audit tab (removed in BRD v4) edited a field-centric schema and compiled it into an engine config like this:

```json
{
  "name": "Invoice – AP audit",
  "fields": [
    { "name": "invoiceDate", "type": "date", "description": "Invoice issue date", "required": true, "notAfter": "2026-12-23", "severity": "high" },
    { "name": "vendorGstin", "type": "string", "pattern": "^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$", "severity": "medium" },
    { "name": "poNumber", "type": "string", "required": true, "when": { "field": "totalAmount", "op": ">", "value": 100000 } }
  ],
  "crossChecks": [{ "left": "dueDate", "op": ">=", "right": "invoiceDate", "severity": "high" }],
  "textMustContain": ["invoice"],
  "textMustNotContain": [],
  "aiCheck": "Flag duplicate line items or changed bank details.",
  "failOn": "high",
  "dateOrder": "dmy"
}
```

`dateOrder` (`auto`, `dmy`, or `mdy`) is set in the header next to "Fail audit on". It is stored on the config as `dateOrder`.

Each field becomes an `extractionSchema` entry, plus `required_field`, `numeric_range`, `date_range`, or `field_format` rules. `when` applies to all of that field's rules. `crossChecks` become `cross_field` rules, the text lists become `text_pattern`, and `aiCheck` becomes `ai_anomaly`. The JSON editor also accepts a raw engine config with `rules`.

Use-case presets load into the editor without being saved: invoice (accounts payable), KYC identity, bank statement (underwriting), contract review, resume screening, insurance claim, and purchase order. `tests/unit/audit-presets.test.ts` checks that each one compiles to a valid config and round-trips through the form.
