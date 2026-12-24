# M7 · AI Audit

[← M6 · AI Engine & Custom Fields](./m06-ai-engine-custom-fields.md) · [Guide index](../README.md) · [M8 · Events & Webhooks →](../05-integrations-and-web/m08-events-webhooks.md)

| | |
|---|---|
| **Owns** | Plain-language audits: checklist planning, value reading, code-computed comparisons, judgement checks, outcome rules, reviewer decisions, starter templates |
| **Source** | `packages/ai-engine/src/ai-audit.ts` (`AI_AUDIT_TEMPLATES`, `evaluateComparison`, `deriveAiAuditOutcome`), `packages/ai-engine/src/engine.ts` (`runAudit`), `apps/api/src/modules/ai-audits/*`, `apps/web/src/components/AiAuditPanel.tsx` |
| **Endpoints** | `GET /audit-templates`, `POST/GET /documents/:id/audits`, `GET /audits/:runId`, `PATCH /audits/:runId/findings/:findingId` |
| **Collections** | `AiAuditRun` |
| **Depends on** | [M6](./m06-ai-engine-custom-fields.md) (`execute()`, raw context, grounding, field coercion) |

## AI audit (module `ai-audits`)

`POST /documents/:id/audits` with `{ instructions }` or `{ templateId: 'invoice' | 'contract' | 'document-quality' }` → `AiAuditService.run()` → `AiEngine.runAudit()`.

```text
LLM call 1  audit_plan       instructions → checklist (max 25 checks)
            each check: description, severity (low|medium|high|critical),
            kind 'compare'  → { valueType: number|date, left: [fields], operator, right: [fields] }
            kind 'judgement' → everything else
            plus the list of fields the compare checks need

LLM call 2  audit_evaluate   read those field VALUES from RAW_JSON (no computing)
                             and judge the 'judgement' checks: passed | failed | not_applicable

In code     evaluateComparison()   for every compare check:
              number: sum each side, compare with ±0.01 tolerance  (e.g. subtotal + tax = total)
              date:   parse both, compare                         (e.g. due date > invoice date)
              missing or unreadable value → not_applicable, with the reason
            explanation says "Computed by code: …" and stores computed { values, left, right }
```

**Why compute in code?** LLMs are unreliable at arithmetic and date comparisons. Letting the model only *read* values and doing the math in code makes those checks exact and reproducible.

**Outcome** (`deriveAiAuditOutcome`), ignoring dismissed findings:

| Outcome | When |
|---|---|
| `failed` | A failed finding the reviewer accepted, or an unreviewed failed finding with severity `high` or `critical`. |
| `needs_review` | Any other failed finding, or nothing could be checked (all `not_applicable`). |
| `passed` | Otherwise. |

**Review:** `PATCH /audits/:runId/findings/:findingId` with `{ status: 'accepted' | 'dismissed', note? }` stores the decision and recomputes the outcome. Runs live in `AiAuditRun`.

## LLD · AI audit (LLM plan, code compute)

```mermaid
sequenceDiagram
    autonumber
    participant Cl as Client
    participant AS as AiAuditService
    participant AE as AiEngine
    participant LLM as LLM provider
    participant Code as evaluateComparison
    participant DB as AiAuditRun collection

    Cl->>AS: POST /documents/:id/audits {instructions or templateId}
    AS->>AS: resolve template, require extracted document
    AS->>AE: runAudit(doc, instructions)

    Note over AE,LLM: Call 1 - audit_plan
    AE->>LLM: instructions (fenced) + document summary
    LLM-->>AE: checks [compare or judgement] + fields needed
    AE->>AE: keep compare checks only if all fields exist

    Note over AE,LLM: Call 2 - audit_evaluate
    AE->>LLM: judgement checks + field list + RAW_JSON
    LLM-->>AE: field values (read only) + judgement results + summary

    loop each compare check
        AE->>Code: comparison + values
        Code->>Code: number: sum sides, tolerance 0.01<br/>date: parse and compare<br/>missing: not_applicable
        Code-->>AE: passed / failed + "Computed by code: ..."
    end

    AE->>AE: deriveAiAuditOutcome(findings)
    AE-->>AS: checks, findings, outcome, summary
    AS->>DB: insert AiAuditRun {aud_..., orgId, findings, outcome}
    AS-->>Cl: 200 AiAuditRun

    Cl->>AS: PATCH /audits/:runId/findings/:id {accepted or dismissed}
    AS->>AS: set review, recompute outcome
    AS->>DB: update run
    AS-->>Cl: updated run
```

Audit outcome rules:

```mermaid
flowchart TD
    f(["Findings, minus dismissed ones"]) --> a{"Any failed finding that is<br/>reviewer-accepted OR severity high/critical?"}
    a -->|yes| failed["outcome = failed"]
    a -->|no| b{"Any other failed finding?"}
    b -->|yes| nr1["outcome = needs_review"]
    b -->|no| c{"All findings not_applicable?"}
    c -->|yes| nr2["outcome = needs_review"]
    c -->|no| passed["outcome = passed"]
```

---

[← M6 · AI Engine & Custom Fields](./m06-ai-engine-custom-fields.md) · [Guide index](../README.md) · [M8 · Events & Webhooks →](../05-integrations-and-web/m08-events-webhooks.md)
