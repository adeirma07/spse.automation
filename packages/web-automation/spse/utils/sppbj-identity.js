const SPPBJ_ID_PATTERN = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

export function normalizeSppbjId(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const normalized = value.trim();
  return SPPBJ_ID_PATTERN.test(normalized) ? normalized : null;
}

export function extractSppbjIdFromUrl(value, baseUrl = 'https://spse.local') {
  if (typeof value !== 'string' || !value.trim()) {
    return null;
  }
  try {
    const url = new URL(value.trim(), baseUrl);
    return normalizeSppbjId(
      url.searchParams.get('sppbjId')
        || url.searchParams.get('sppbj_id')
    );
  } catch {
    return null;
  }
}

/**
 * Mengambil ID hanya dari field yang secara eksplisit bernama SPPBJ. Generic
 * `id` sengaja tidak diterima agar ID paket/akun dari payload tidak keliru
 * dianggap sebagai ID SPPBJ.
 */
export function extractSppbjIdFromPayload(value) {
  if (typeof value === 'string') {
    const fromUrl = extractSppbjIdFromUrl(value);
    if (fromUrl) {
      return fromUrl;
    }
    try {
      return extractSppbjIdFromPayload(JSON.parse(value));
    } catch {
      const match = value.match(
        /(?:sppbjId|sppbj_id)["'\s:=]+([0-9A-HJKMNP-TV-Z]{26})/i
      );
      return normalizeSppbjId(match?.[1]);
    }
  }
  if (!value || typeof value !== 'object') {
    return null;
  }
  for (const key of ['sppbjId', 'sppbj_id']) {
    const id = normalizeSppbjId(value[key]);
    if (id) {
      return id;
    }
  }
  for (const key of ['data', 'result', 'payload']) {
    const id = extractSppbjIdFromPayload(value[key]);
    if (id) {
      return id;
    }
  }
  return null;
}
