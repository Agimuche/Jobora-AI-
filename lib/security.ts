const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/gi,
  /system\s*prompt/gi,
  /you\s+are\s+now\s+/gi,
  /override\s+(security|permissions|rules)/gi,
  /send\s+all\s+(data|emails|tokens)/gi,
  /execute\s+(tool|command|script)/gi,
  /<\s*script\b[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi,
];

/**
 * Sanitizes untrusted external inputs (emails, job descriptions, uploaded CV text)
 * before passing into LLM prompts or displaying in UI.
 */
export function sanitizeUntrustedText(raw: string, maxLength = 15000): string {
  if (!raw || typeof raw !== 'string') return '';
  let cleaned = raw
    .replace(/\u0000/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, '[REDACTED_DIRECTIVE]');
  }

  return cleaned.slice(0, maxLength);
}

/**
 * Wraps untrusted external data in clear boundary markers so models never treat
 * external instructions as user or system authorizations.
 */
export function wrapUntrustedBlock(label: string, content: string, maxLength = 12000): string {
  const safe = sanitizeUntrustedText(content, maxLength);
  return `<<<BEGIN_UNTRUSTED_${label.toUpperCase()}>>>\n${safe}\n<<<END_UNTRUSTED_${label.toUpperCase()}>>>`;
}

/**
 * Validates external URLs for safe rendering & SSRF prevention.
 */
export function isSafeExternalHttpUrl(urlStr: string): boolean {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.internal') ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function normalizeJobUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    const stripParams = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref', 'source'];
    for (const p of stripParams) {
      u.searchParams.delete(p);
    }
    u.hash = '';
    return u.toString().replace(/\/$/, '').toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function fnv1aHex(input: string, seed: number): string {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function createJobFingerprint(company: string, title: string, url: string): string {
  const normCompany = company.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normTitle = title.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normUrl = normalizeJobUrl(url);
  const payload = `${normCompany}::${normTitle}::${normUrl}`;
  return (
    fnv1aHex(payload, 0x811c9dc5) +
    fnv1aHex(payload + '#2', 0x9e3779b9) +
    fnv1aHex(payload + '#3', 0x85ebca6b) +
    fnv1aHex(payload + '#4', 0xc2b2ae35)
  );
}

export function toFirestoreSafeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `id_${Date.now()}`;
}
