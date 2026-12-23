import type { AuditReviewStatus, AuditRun } from 'shared-types';
import { summarizeAudit } from './summary';

export class AuditReviewError extends Error {
  constructor(
    readonly code: 'FINDING_NOT_FOUND',
    message: string,
  ) {
    super(message);
    this.name = 'AuditReviewError';
  }
}

export interface ReviewUpdate {
  status: AuditReviewStatus;
  reviewer?: string;
  note?: string;
}

/** Returns a new run with the finding's review updated, history appended, and summary recomputed. */
export function applyReview(run: AuditRun, findingId: string, update: ReviewUpdate, at = new Date().toISOString()): AuditRun {
  const target = run.findings.find((finding) => finding.id === findingId);
  if (!target) {
    throw new AuditReviewError('FINDING_NOT_FOUND', `Finding ${findingId} was not found in audit run ${run.id}.`);
  }

  const findings = run.findings.map((finding) =>
    finding.id === findingId
      ? {
          ...finding,
          review: {
            status: update.status,
            ...(update.reviewer ? { reviewer: update.reviewer } : {}),
            ...(update.note ? { note: update.note } : {}),
            updatedAt: at,
          },
        }
      : finding,
  );

  return {
    ...run,
    findings,
    summary: summarizeAudit(run.ruleResults, findings, run.configSnapshot.thresholds, run.fields),
    history: [
      ...run.history,
      {
        at,
        type: 'finding_reviewed',
        findingId,
        fromStatus: target.review.status,
        toStatus: update.status,
        ...(update.reviewer ? { reviewer: update.reviewer } : {}),
        ...(update.note ? { note: update.note } : {}),
      },
    ],
    updatedAt: at,
  };
}
