import { normalizeUiText } from './mutation-evidence.js';

export const qualificationProofResult = Object.freeze({
  proven: 'TERBUKTI',
  notProven: 'TIDAK TERBUKTI',
});

function collectSnapshotValues(value, result = []) {
  if (typeof value === 'string') {
    result.push(value);
    return result;
  }
  if (Array.isArray(value)) {
    value.forEach((entry) => collectSnapshotValues(entry, result));
    return result;
  }
  if (value && typeof value === 'object') {
    Object.values(value).forEach(
      (entry) => collectSnapshotValues(entry, result)
    );
  }
  return result;
}

function buildMarker(snapshot) {
  return normalizeUiText(collectSnapshotValues(snapshot).join(' '))
    .toLowerCase();
}

function normalizedHeaderText(header) {
  return normalizeUiText(header?.text).toUpperCase();
}

export function findQualificationProofColumn(headers) {
  if (!Array.isArray(headers) || headers.length === 0) {
    throw new Error(
      'Header tabel Hasil Evaluasi tidak tersedia untuk membaca '
      + 'Pembuktian Kualifikasi.'
    );
  }

  const semanticMatches = headers
    .map((header, index) => ({
      header,
      index,
    }))
    .filter(({ header, }) => (
      buildMarker(header).includes('pembuktian kualifikasi')
    ));
  const abbreviationMatches = headers
    .map((header, index) => ({
      header,
      index,
    }))
    .filter(({ header, }) => normalizedHeaderText(header) === 'B');
  const fallbackQualificationMatches = headers
    .map((header, index) => ({
      header,
      index,
    }))
    .filter(({ header, }) => (
      normalizedHeaderText(header) === 'K'
      || buildMarker(header).includes('evaluasi kualifikasi')
    ));
  const matches = semanticMatches.length > 0
    ? semanticMatches
    : abbreviationMatches.length > 0
      ? abbreviationMatches
      : fallbackQualificationMatches;

  if (matches.length !== 1) {
    throw new Error(
      'Kolom Pembuktian Kualifikasi harus ditemukan tepat satu kali; '
      + `ditemukan ${matches.length}.`
    );
  }

  return Object.freeze({
    index: matches[0].index,
    header: matches[0].header,
  });
}

export function readQualificationProofResult(cellSnapshot) {
  const marker = buildMarker(cellSnapshot);
  if (!marker) {
    throw new Error('Sel Pembuktian Kualifikasi tidak memiliki status.');
  }

  const negativeText = /\b(?:tidak\s+terbukti|tidak\s+lulus|tidak\s+memenuhi)\b/i
    .test(marker);
  const negativeIcon = /\b(?:fa-(?:times|close|xmark)|glyphicon-remove|bi-x(?:-circle)?|icon-(?:times|close|x))\b/i
    .test(marker)
    || /[✗✕×\uf00d]/u.test(marker);
  const positiveText = !negativeText
    && /\b(?:terbukti|lulus|memenuhi|terverifikasi)\b/i.test(marker);
  const positiveIcon = /\b(?:fa-check|glyphicon-ok|bi-check(?:-circle)?|icon-check)\b/i
    .test(marker)
    || /[✓✔\uf00c]/u.test(marker);
  const negative = negativeText || negativeIcon;
  const positive = positiveText || positiveIcon;

  if (positive && negative) {
    throw new Error(
      'Sel Pembuktian Kualifikasi memuat penanda positif dan negatif '
      + 'secara bersamaan.'
    );
  }
  if (positive) return qualificationProofResult.proven;
  if (negative) return qualificationProofResult.notProven;
  throw new Error(
    `Status Pembuktian Kualifikasi tidak dikenali dari marker "${marker}".`
  );
}

export function buildQualificationProofEvidence({ headers, cells, }) {
  if (!Array.isArray(cells)) {
    throw new Error('Sel tabel Hasil Evaluasi wajib berupa array.');
  }
  const proofColumn = findQualificationProofColumn(headers);
  const proofCell = cells[proofColumn.index];
  if (!proofCell) {
    throw new Error(
      `Sel Pembuktian Kualifikasi pada kolom ${proofColumn.index} `
      + 'tidak tersedia.'
    );
  }
  const vmsResult = readQualificationProofResult(proofCell);

  return Object.freeze({
    persisted: true,
    source: 'evaluation-overview:hasil-evaluasi',
    vmsResult,
    proofColumnIndex: proofColumn.index,
    proofColumnHeader: normalizeUiText(proofColumn.header?.text),
    proofCell,
  });
}
