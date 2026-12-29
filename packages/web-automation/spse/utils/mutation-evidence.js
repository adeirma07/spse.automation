function readResponseStatus(response) {
  if (!response) return null;
  if (typeof response.status === 'function') return response.status();
  if (Number.isInteger(response.status)) return response.status;
  return null;
}

export function normalizeUiText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export function assertSuccessfulMutationResponse(response, actionLabel) {
  const status = readResponseStatus(response);
  if (status === null) {
    throw new Error(`${actionLabel} tidak menghasilkan respons HTTP.`);
  }
  if (status < 200 || status >= 400) {
    throw new Error(`${actionLabel} gagal. HTTP ${status}.`);
  }
  return status;
}

export function assertExactUiMessage(bodyText, exactMessage, actionLabel) {
  const normalizedBody = normalizeUiText(bodyText);
  const normalizedMessage = normalizeUiText(exactMessage);
  if (!normalizedMessage || !normalizedBody.includes(normalizedMessage)) {
    throw new Error(
      `${actionLabel} belum menampilkan pesan sukses persis: `
      + `"${normalizedMessage}".`
    );
  }
  return normalizedMessage;
}

export function assertPersistedText(actualValue, expectedValue, fieldLabel) {
  const actual = normalizeUiText(actualValue);
  const expected = normalizeUiText(expectedValue);
  if (!expected || actual !== expected) {
    throw new Error(
      `${fieldLabel} belum tersimpan. Diharapkan "${expected}", `
      + `ditemukan "${actual}".`
    );
  }
  return actual;
}

export function assertPersistedActionLabel(actualLabel, expectedPattern, actionLabel) {
  const actual = normalizeUiText(actualLabel);
  if (!(expectedPattern instanceof RegExp) || !expectedPattern.test(actual)) {
    throw new Error(
      `${actionLabel} belum terbukti tersimpan. Label saat ini: "${actual}".`
    );
  }
  return actual;
}

export function buildHttpMutationEvidence(response) {
  const status = readResponseStatus(response);
  return {
    status,
    url: typeof response?.url === 'function' ? response.url() : null,
    method: typeof response?.request === 'function'
      ? response.request().method()
      : null,
  };
}
