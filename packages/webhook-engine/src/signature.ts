import { createHmac, timingSafeEqual } from 'node:crypto';

/** Header carrying the signature, e.g. `t=1735000000,v1=5f2c...`. */
export const SIGNATURE_HEADER = 'DI-Signature';

/** Default acceptable clock skew between the sender and the receiver (seconds). */
export const DEFAULT_TOLERANCE_SECONDS = 300;

/**
 * Signs a webhook body. The signed string is `${timestamp}.${rawBody}`, so a captured
 * signature cannot be replayed with a different body or after the tolerance window.
 */
export function signWebhookPayload(secret: string, rawBody: string, timestampSeconds: number): string {
  const digest = createHmac('sha256', secret).update(`${timestampSeconds}.${rawBody}`).digest('hex');
  return `t=${timestampSeconds},v1=${digest}`;
}

export interface VerifyOptions {
  toleranceSeconds?: number;
  /** Current time in seconds. Defaults to `Date.now() / 1000`. Exposed for tests. */
  nowSeconds?: number;
}

export type VerifyResult = { valid: true } | { valid: false; reason: string };

/** Verifies a `DI-Signature` header against the raw request body. Use the raw body, not re-serialized JSON. */
export function verifyWebhookSignature(
  secret: string,
  rawBody: string,
  header: string | undefined | null,
  options: VerifyOptions = {},
): VerifyResult {
  if (!header) return { valid: false, reason: 'Missing signature header.' };

  const parts = Object.fromEntries(
    header.split(',').map((part) => {
      const idx = part.indexOf('=');
      return [part.slice(0, idx).trim(), part.slice(idx + 1).trim()];
    }),
  );
  const timestamp = Number(parts.t);
  const provided = parts.v1;
  if (!Number.isFinite(timestamp) || !provided) return { valid: false, reason: 'Malformed signature header.' };

  const now = options.nowSeconds ?? Date.now() / 1000;
  const tolerance = options.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(now - timestamp) > tolerance) return { valid: false, reason: 'Timestamp outside tolerance window.' };

  const expected = createHmac('sha256', secret).update(`${timestamp}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { valid: false, reason: 'Signature mismatch.' };
  return { valid: true };
}
