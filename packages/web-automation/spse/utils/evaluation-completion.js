export const REQUIRED_EVALUATION_SECTION_KEYS = Object.freeze([
  'qualification',
  'administration',
  'technical',
  'price',
]);

function assertNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} harus berupa bilangan bulat non-negatif.`);
  }
}

/**
 * Menolak evidence evaluasi yang tidak membuktikan keempat bagian sudah
 * tersimpan. Helper ini sengaja murni agar kontrak evidence dapat diuji tanpa
 * browser dan dipakai ulang oleh runner/report.
 */
export function assertEvaluationCompleted(sectionEvidence, requiredKeys = REQUIRED_EVALUATION_SECTION_KEYS) {
  if (!Array.isArray(sectionEvidence)) {
    throw new Error('Evidence bagian evaluasi harus berupa array.');
  }

  const evidenceByKey = new Map();
  for (const evidence of sectionEvidence) {
    if (!evidence || typeof evidence !== 'object') {
      throw new Error('Setiap evidence bagian evaluasi harus berupa object.');
    }
    if (evidenceByKey.has(evidence.key)) {
      throw new Error(`Evidence evaluasi ${evidence.key} tercatat lebih dari sekali.`);
    }
    evidenceByKey.set(evidence.key, evidence);
  }

  for (const key of requiredKeys) {
    const evidence = evidenceByKey.get(key);
    if (!evidence) {
      throw new Error(`Evidence evaluasi ${key} tidak tersedia.`);
    }
    if (evidence.available !== true) {
      throw new Error(`Form evaluasi ${key} tidak tersedia.`);
    }
    assertNonNegativeInteger(
      evidence.requirementCount,
      `Jumlah persyaratan evaluasi ${key}`
    );
    if (evidence.requirementCount === 0) {
      throw new Error(`Form evaluasi ${key} tidak memiliki persyaratan.`);
    }
    assertNonNegativeInteger(
      evidence.persistedUncheckedCount,
      `Jumlah persyaratan belum terpenuhi pada evaluasi ${key}`
    );
    if (evidence.persistedUncheckedCount !== 0) {
      throw new Error(
        `Evaluasi ${key} masih memiliki `
        + `${evidence.persistedUncheckedCount} persyaratan belum terpenuhi.`
      );
    }
    if (evidence.saveSubmitted === true) {
      const responseStatus = evidence.response?.status;
      if (!Number.isInteger(responseStatus)
        || responseStatus < 200
        || responseStatus >= 400) {
        throw new Error(
          `Penyimpanan evaluasi ${key} tidak memiliki respons HTTP sukses.`
        );
      }
    } else if (evidence.alreadyPersisted !== true) {
      throw new Error(
        `Evaluasi ${key} tidak dikirim dan belum terbukti tersimpan sebelumnya.`
      );
    }
    if (evidence.persisted !== true) {
      throw new Error(`Evaluasi ${key} belum terbukti tersimpan di server.`);
    }
    if (key === 'price' && evidence.passedSelection !== true) {
      throw new Error('Evaluasi harga belum tersimpan dengan hasil Lulus.');
    }
  }

  if (evidenceByKey.size !== requiredKeys.length) {
    const unexpected = [...evidenceByKey.keys()].filter(
      (key) => !requiredKeys.includes(key)
    );
    throw new Error(
      `Evidence evaluasi memiliki bagian tidak dikenal: ${unexpected.join(', ')}.`
    );
  }

  return true;
}
