const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/,
  /^\[?fc00:/i,
  /^\[?fe80:/i,
];

export interface UrlPolicyOptions {
  /** Allow loopback and private-network targets. Keep `false` in production. */
  allowPrivateNetworks?: boolean;
}

/**
 * Basic SSRF guard for webhook targets: only http(s), no credentials, and no private or
 * loopback hosts unless explicitly allowed. Hostnames are checked literally; DNS rebinding
 * protection needs a resolver-level check in production.
 */
export function checkWebhookUrl(raw: string, options: UrlPolicyOptions = {}): { ok: true; url: URL } | { ok: false; reason: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, reason: 'URL is not valid.' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { ok: false, reason: 'Only http and https URLs are allowed.' };
  if (url.username || url.password) return { ok: false, reason: 'URLs with embedded credentials are not allowed.' };
  if (!options.allowPrivateNetworks && PRIVATE_HOST_PATTERNS.some((re) => re.test(url.hostname))) {
    return { ok: false, reason: 'Private or loopback hosts are not allowed as webhook targets.' };
  }
  return { ok: true, url };
}
