import { describe, expect, it } from 'vitest';
import { checkWebhookUrl, signWebhookPayload, verifyWebhookSignature, SIGNATURE_HEADER } from 'webhook-engine';

const secret = 'whsec_test_secret';
const body = JSON.stringify({ id: 'evt_1', type: 'document.processed', data: { documentId: 'doc_1' } });

describe('webhook signatures', () => {
  it('signs a payload and verifies it', () => {
    const now = 1_800_000_000;
    const header = signWebhookPayload(secret, body, now);
    expect(header).toMatch(/^t=1800000000,v1=[a-f0-9]{64}$/);
    expect(verifyWebhookSignature(secret, body, header, { nowSeconds: now })).toEqual({ valid: true });
  });

  it('rejects a tampered body', () => {
    const now = 1_800_000_000;
    const header = signWebhookPayload(secret, body, now);
    const result = verifyWebhookSignature(secret, body.replace('doc_1', 'doc_2'), header, { nowSeconds: now });
    expect(result.valid).toBe(false);
  });

  it('rejects a wrong secret', () => {
    const now = 1_800_000_000;
    const header = signWebhookPayload(secret, body, now);
    expect(verifyWebhookSignature('whsec_other', body, header, { nowSeconds: now }).valid).toBe(false);
  });

  it('rejects timestamps outside the tolerance window (replay protection)', () => {
    const signedAt = 1_800_000_000;
    const header = signWebhookPayload(secret, body, signedAt);
    expect(verifyWebhookSignature(secret, body, header, { nowSeconds: signedAt + 301 }).valid).toBe(false);
    expect(verifyWebhookSignature(secret, body, header, { nowSeconds: signedAt + 299 }).valid).toBe(true);
  });

  it('rejects malformed headers', () => {
    expect(verifyWebhookSignature(secret, body, 'garbage', { nowSeconds: 1 }).valid).toBe(false);
    expect(verifyWebhookSignature(secret, body, undefined, { nowSeconds: 1 }).valid).toBe(false);
    expect(SIGNATURE_HEADER).toBe('DI-Signature');
  });
});

describe('webhook URL policy', () => {
  it('accepts public https URLs', () => {
    expect(checkWebhookUrl('https://example.com/hooks/di').ok).toBe(true);
  });

  it('rejects non-http schemes, credentials, and private hosts by default', () => {
    expect(checkWebhookUrl('ftp://example.com/x').ok).toBe(false);
    expect(checkWebhookUrl('https://user:pass@example.com/x').ok).toBe(false);
    expect(checkWebhookUrl('http://localhost:4000/x').ok).toBe(false);
    expect(checkWebhookUrl('http://127.0.0.1/x').ok).toBe(false);
    expect(checkWebhookUrl('http://10.0.0.5/x').ok).toBe(false);
    expect(checkWebhookUrl('http://169.254.169.254/latest').ok).toBe(false);
    expect(checkWebhookUrl('not a url').ok).toBe(false);
  });

  it('allows private hosts only when explicitly enabled', () => {
    expect(checkWebhookUrl('http://127.0.0.1:4000/x', { allowPrivateNetworks: true }).ok).toBe(true);
  });
});
