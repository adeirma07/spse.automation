const semanticSigningPatterns = Object.freeze([
  /\bsetuju\s*(?:&|dan)\s*(?:tanda\s*tangan|ttd)\b/i,
  /\b(?:tanda\s*tangan|ttd)\s*(?:digital)?\b/i,
  /\btandatangani\b/i,
  /\bprivy\b/i,
  /\bsign\s+(?:the\s+)?contract\b/i,
  /\bdigital\s+signature\b/i,
]);

const terminalStatusPatterns = Object.freeze([
  /^signed$/i,
  /^selesai$/i,
  /^signed\s*\/\s*selesai$/i,
  /^status(?:\s+(?:kontrak|transaksi|paket))?\s*:\s*(?:signed|selesai)$/i,
  /^contract\s+signed$/i,
  /^paket\s+selesai$/i,
  /^paket\s+(?:sudah|telah)\s+selesai$/i,
  /^kontrak\s+(?:sudah|telah)\s+ditandatangani$/i,
  /^penandatanganan\s+kontrak\s+(?:selesai|berhasil)$/i,
]);

const negativeTerminalStatusPatterns = Object.freeze([
  /\bbelum\s+(?:signed|selesai|ditandatangani)\b/i,
  /\btidak\s+(?:signed|selesai|ditandatangani)\b/i,
  /\bgagal\s+(?:signed|ditandatangani|menandatangani)\b/i,
  /\bnot\s+(?:signed|completed)\b/i,
]);

export function normalizeSigningText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export function isSemanticSigningAction(label) {
  const normalized = normalizeSigningText(label);
  return normalized.length > 0 && semanticSigningPatterns.some(
    (pattern) => pattern.test(normalized)
  );
}

export function isFinalContractStatus(label) {
  const normalized = normalizeSigningText(label);
  if (!normalized || negativeTerminalStatusPatterns.some(
    (pattern) => pattern.test(normalized)
  )) {
    return false;
  }
  return terminalStatusPatterns.some((pattern) => pattern.test(normalized));
}

function normalizeDiscoveryEvidence(evidence) {
  return {
    actor: normalizeSigningText(evidence?.actor) || 'Aktor tidak diketahui',
    url: normalizeSigningText(evidence?.url) || '-',
    semanticControls: Array.isArray(evidence?.semanticControls)
      ? evidence.semanticControls.map((control) => ({
        label: normalizeSigningText(control?.label) || '-',
        disabled: Boolean(control?.disabled),
      }))
      : [],
    visibleActionLabels: Array.isArray(evidence?.visibleActionLabels)
      ? evidence.visibleActionLabels
        .map(normalizeSigningText)
        .filter(Boolean)
        .slice(0, 40)
      : [],
  };
}

export function assertSigningSurfacesAvailable(discoveries) {
  if (!Array.isArray(discoveries) || discoveries.length === 0) {
    throw new Error('Evidence discovery penandatanganan wajib tersedia.');
  }
  const normalized = discoveries.map(normalizeDiscoveryEvidence);
  const unavailable = normalized.filter(({ semanticControls }) => (
    !semanticControls.some(({ disabled }) => !disabled)
  ));
  if (unavailable.length > 0) {
    const error = new Error(
      'Kontrol penandatanganan kontrak tidak tersedia untuk: '
      + unavailable.map(({ actor }) => actor).join(', ')
      + `. Evidence discovery: ${JSON.stringify(normalized)}`
    );
    error.name = 'ContractSigningUnavailableError';
    error.evidence = normalized;
    throw error;
  }
  return normalized;
}

export function assertFinalContractStatus(evidence) {
  const candidates = [
    ...(Array.isArray(evidence?.statusCandidates)
      ? evidence.statusCandidates
      : []),
    evidence?.packageRowText,
  ].map(normalizeSigningText).filter(Boolean);
  const matchedStatus = candidates.find(isFinalContractStatus);
  if (!matchedStatus) {
    const error = new Error(
      'Status akhir kontrak belum tervalidasi sebagai SIGNED/SELESAI. '
      + `Evidence status server: ${JSON.stringify({
        url: normalizeSigningText(evidence?.url) || '-',
        candidates,
      })}`
    );
    error.name = 'ContractFinalStatusValidationError';
    error.evidence = {
      url: normalizeSigningText(evidence?.url) || '-',
      candidates,
    };
    throw error;
  }
  return {
    url: normalizeSigningText(evidence?.url) || '-',
    matchedStatus,
    statusCandidates: candidates,
  };
}
