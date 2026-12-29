const sensitivePatterns = Object.freeze([
  Object.freeze({
    label: 'email',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    replacement: '<REDACTED_EMAIL>',
  }),
  Object.freeze({
    label: 'authorization bearer',
    pattern: /\bBearer\s+(?:[A-Za-z0-9_-]{16,}|[A-Za-z0-9_-]+\.[A-Za-z0-9._~+/=-]+)/gi,
    replacement: 'Bearer <REDACTED_TOKEN>',
  }),
  Object.freeze({
    label: 'SPSE cookie',
    pattern: /\bSPSE_(?:SESSION|ERRORS)=[^\s;"']+/gi,
    replacement: 'SPSE_COOKIE=<REDACTED>',
  }),
  Object.freeze({
    label: 'authenticity token',
    pattern: /(authenticityToken["'=:\s]+)[A-Za-z0-9_-]{16,}/gi,
    replacement: '$1<REDACTED_TOKEN>',
  }),
  Object.freeze({
    label: 'ULID',
    pattern: /\b[0-9A-HJKMNP-TV-Z]{26}\b/g,
    replacement: '<REDACTED_ULID>',
  }),
]);

export function findSensitiveArtifactValues(value) {
  const text = String(value ?? '');
  return sensitivePatterns.flatMap(({ label, pattern, }) => {
    pattern.lastIndex = 0;
    return pattern.test(text) ? [label] : [];
  });
}

export function sanitizeArtifactText(value) {
  let sanitized = String(value ?? '');
  for (const { pattern, replacement, } of sensitivePatterns) {
    pattern.lastIndex = 0;
    sanitized = sanitized.replace(pattern, replacement);
  }
  return sanitized;
}

export function assertArtifactTextSafe(value, label = 'Artefak') {
  const findings = findSensitiveArtifactValues(value);
  if (findings.length > 0) {
    throw new Error(
      `${label} masih memuat data sensitif: ${findings.join(', ')}.`
    );
  }
  return true;
}
