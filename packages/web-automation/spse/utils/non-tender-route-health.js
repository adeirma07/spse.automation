const RETRYABLE_STATUS = new Set([502, 503, 504]);

function safePath(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('URL route pembuatan paket tidak valid.');
  }
  return `${url.origin}${url.pathname}`;
}

export function assessNonTenderCreateRoute({
  status,
  url,
  headers = {},
}) {
  if (!Number.isInteger(status) || status < 100 || status > 599) {
    throw new Error('Status HTTP route pembuatan paket tidak valid.');
  }
  const normalizedHeaders = Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [
      key.toLowerCase(),
      String(value || '').trim(),
    ])
  );
  const evidence = {
    status,
    url: safePath(url),
    rayId: normalizedHeaders['cf-ray'] || null,
    requestId: normalizedHeaders['x-request-id'] || null,
  };

  if (status >= 200 && status < 400) {
    return {
      ...evidence,
      available: true,
      retryable: false,
      category: status >= 300 ? 'REDIRECT' : 'AVAILABLE',
    };
  }
  if (RETRYABLE_STATUS.has(status)) {
    return {
      ...evidence,
      available: false,
      retryable: true,
      category: 'UPSTREAM_GATEWAY',
    };
  }
  const category = status === 401 || status === 403
    ? 'AUTHORIZATION'
    : status === 404
      ? 'ROUTE_NOT_FOUND'
      : 'HTTP_ERROR';
  return {
    ...evidence,
    available: false,
    retryable: false,
    category,
  };
}

export function formatNonTenderRouteFailure(attempts) {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    throw new Error('Evidence route pembuatan paket wajib tersedia.');
  }
  return attempts.map((attempt, index) => {
    const identifiers = [
      attempt.rayId && `ray ${attempt.rayId}`,
      attempt.requestId && `request ${attempt.requestId}`,
    ].filter(Boolean).join(', ');
    return `#${index + 1} HTTP ${attempt.status} ${attempt.category}`
      + `${identifiers ? ` (${identifiers})` : ''}`;
  }).join(' | ');
}
