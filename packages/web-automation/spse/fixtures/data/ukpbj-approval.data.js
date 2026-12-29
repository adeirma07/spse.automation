import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { readPackageManifest } from '../../utils/package-manifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const documentPath = path.resolve(
  __dirname,
  '../../../../common-module/fixtures/documents/datatest.pdf'
);

export function loadUkpbjApprovalData({
  manifestPath,
  pokjaName,
  pokjaIndex = 1,
} = {}) {
  if (!manifestPath) {
    throw new Error(
      'SPSE_PACKAGE_MANIFEST wajib menunjuk manifest Flow 1 secara eksplisit.'
    );
  }

  const resolvedManifestPath = path.resolve(manifestPath);
  if (!fs.existsSync(resolvedManifestPath)) {
    throw new Error(
      `Manifest Flow 1 tidak ditemukan: ${resolvedManifestPath}`
    );
  }
  const manifest = readPackageManifest(resolvedManifestPath, {
    allowedStatuses: ['SENT_TO_UKPBJ', 'SENT_TO_POKJA'],
    requiredFields: ['packageUrl'],
  });
  const expectedValues = {
    packageType: 'Non-Tender',
    metodePemilihan: 'Penunjukan Langsung',
    assignedRole: 'Kepala UKPBJ',
  };
  for (const [field, expected] of Object.entries(expectedValues)) {
    if (manifest[field] !== expected) {
      throw new Error(
        `Manifest tidak dapat dipakai Flow 2. ${field} diharapkan "${expected}", aktual "${manifest[field]}".`
      );
    }
  }
  const expectedOrganization = process.env.SPSE_UKPBJ_ORGANIZATION?.trim()
    || 'KOTA CIREBON';
  if (manifest.assignedOrganization
    && manifest.assignedOrganization !== expectedOrganization) {
    throw new Error(
      `Manifest ditujukan ke ${manifest.assignedOrganization}, bukan `
      + `${expectedOrganization}.`
    );
  }
  if (!fs.existsSync(documentPath)) {
    throw new Error(`Dokumen penugasan Pokja tidak ditemukan: ${documentPath}`);
  }
  if (!Number.isInteger(Number(pokjaIndex)) || Number(pokjaIndex) < 1) {
    throw new Error('Index Pokja harus bilangan bulat positif.');
  }

  return {
    manifest,
    manifestPath: resolvedManifestPath,
    pokja: {
      name: pokjaName || null,
      index: Number(pokjaIndex),
    },
    documents: { assignment: documentPath, },
  };
}
