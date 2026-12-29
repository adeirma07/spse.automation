import fs from 'node:fs';
import path from 'node:path';

export const RUP_PAGU_BUCKETS = Object.freeze([
  {
    value: 'all',
    label: 'Semua Pagu',
    shortLabel: 'Semua',
  },
  {
    value: 'around-1m',
    label: 'Sekitar 1 jt (≤ Rp 10 jt)',
    shortLabel: '~1 jt',
    max: 10_000_000,
  },
  {
    value: 'under-100m',
    label: 'Di bawah 100 jt (10–100 jt)',
    shortLabel: '< 100 jt',
    min: 10_000_001,
    max: 99_999_999,
  },
  {
    value: 'under-250m',
    label: 'Di bawah 250 jt (100–250 jt)',
    shortLabel: '< 250 jt',
    min: 100_000_000,
    max: 249_999_999,
  },
  {
    value: 'under-1b',
    label: 'Di bawah 1 M (250 jt–1 M)',
    shortLabel: '< 1 M',
    min: 250_000_000,
    max: 999_999_999,
  },
  {
    value: 'over-1b',
    label: 'Di atas / sama dengan 1 M (≥ Rp 1 M)',
    shortLabel: '≥ 1 M',
    min: 1_000_000_000,
  },
]);

export function classifyPaguBucket(pagu) {
  const value = Number(pagu);
  if (!Number.isFinite(value) || value <= 0) return 'unknown';
  if (value <= 10_000_000) return 'around-1m';
  if (value < 100_000_000) return 'under-100m';
  if (value < 250_000_000) return 'under-250m';
  if (value < 1_000_000_000) return 'under-1b';
  return 'over-1b';
}

export function getRupCatalogFilePath(repoRoot) {
  return path.resolve(repoRoot, 'packages/qa-cli/src/data/rup-catalog.json');
}

function normalizeMethodKey(rawMethod, packageType) {
  const text = String(rawMethod || '').toLowerCase();
  if (text.includes('seleksi')) return 'seleksi';
  if (text.includes('tender')) return 'tender';
  if (text.includes('pengadaan langsung')) return 'pengadaan-langsung';
  if (text.includes('penunjukan langsung')) return 'penunjukan-langsung';
  return packageType === 'tender' ? 'tender' : 'penunjukan-langsung';
}

export function methodToRupGroup(method, packageType) {
  if (method === 'cirebon-seleksi-2file') return 'seleksi';
  if (method === 'pengadaan-langsung') return 'pengadaan-langsung';
  if (method === 'pl-pokja' || method === 'pl-pp') return 'penunjukan-langsung';
  if (packageType === 'tender' || String(method || '').startsWith('cirebon-') || method === 'legacy') {
    return 'tender';
  }
  return 'penunjukan-langsung';
}

function extractLeadingRupId(rupName) {
  const match = String(rupName || '').trim().match(/^(\d{6,12})\b/);
  return match ? match[1] : null;
}

function cleanRupName(rupName, rupId) {
  let text = String(rupName || '').replace(/\s+/g, ' ').trim();
  if (rupId && text.startsWith(rupId)) {
    text = text.slice(rupId.length).trim();
  }
  return text.replace(/\s+Tambah$/i, '').trim() || `RUP ${rupId || '-'}`;
}

export function harvestManifestRups(repoRoot) {
  const entries = [];
  const seen = new Set();
  const sources = [
    path.resolve(repoRoot, 'packages/web-automation/spse/runtime/packages'),
    path.resolve(repoRoot, 'packages/web-automation/spse/runtime/tender'),
  ];

  for (const dir of sources) {
    if (!fs.existsSync(dir)) continue;
    let files = [];
    try {
      files = fs.readdirSync(dir).filter((name) => name.endsWith('.json'));
    } catch {
      continue;
    }

    for (const file of files) {
      try {
        const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
        const rupId = String(data.rupId || extractLeadingRupId(data.rupName) || '').trim();
        const pagu = Number(data.rupPagu || data.pagu || 0);
        if (!rupId || !Number.isFinite(pagu) || pagu <= 0) continue;

        const packageType = String(data.packageType || '').toLowerCase() === 'tender' ? 'tender' : 'non-tender';
        const rawMethodHint = data.metodePemilihan
          || data.selection?.metodeLabel
          || data.scenarioKey
          || (file.includes('seleksi') ? 'seleksi' : '');
        const methodGroup = normalizeMethodKey(rawMethodHint, packageType);
        const key = `${methodGroup}:${rupId}`;
        if (seen.has(key)) continue;
        seen.add(key);

        entries.push({
          rupId,
          name: cleanRupName(data.rupName, rupId),
          methodGroup,
          packageType,
          jenisPengadaan: data.jenisPengadaan || data.procurementType || null,
          satker: data.satker || data.rupWorkUnit || data.workUnit || null,
          year: String(data.year || '2026'),
          pagu,
          bucket: classifyPaguBucket(pagu),
          source: 'manifest',
          sourceFile: file,
        });
      } catch {
        // Abaikan file manifest yang rusak atau sedang ditulis
      }
    }
  }

  return entries;
}

export function readStoredRupEntries(repoRoot) {
  const filePath = getRupCatalogFilePath(repoRoot);
  if (!fs.existsSync(filePath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (!Array.isArray(raw?.entries)) return [];
    return raw.entries
      .filter((item) => item && item.rupId)
      .map((item) => ({
        ...item,
        pagu: Number(item.pagu) || 0,
        bucket: classifyPaguBucket(item.pagu),
        source: item.source || 'manual',
      }));
  } catch {
    return [];
  }
}

function writeStoredRupEntries(repoRoot, entries) {
  const filePath = getRupCatalogFilePath(repoRoot);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const payload = {
    updatedAt: new Date().toISOString(),
    entries,
  };
  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, `${JSON.stringify(payload, null, 2)}\n`);
  fs.renameSync(tempPath, filePath);
  return filePath;
}

export function listRupCatalog(repoRoot, {
  method = '',
  packageType = '',
  bucket = 'all',
  query = '',
} = {}) {
  const harvested = harvestManifestRups(repoRoot);
  const stored = readStoredRupEntries(repoRoot);

  // Merge: entry manual/scanned menimpa entry hasil harvest jika key sama
  const mergedMap = new Map();
  for (const item of harvested) {
    mergedMap.set(`${item.methodGroup}:${item.rupId}`, item);
  }
  for (const item of stored) {
    mergedMap.set(`${item.methodGroup}:${item.rupId}`, item);
  }

  let items = [...mergedMap.values()];
  if (method) {
    const targetGroup = methodToRupGroup(method, packageType);
    items = items.filter((item) => item.methodGroup === targetGroup);
  } else if (packageType) {
    items = items.filter((item) => item.packageType === packageType);
  }

  // Hitung jumlah per bucket sebelum filter bucket diterapkan
  const bucketCounts = { all: items.length };
  for (const b of RUP_PAGU_BUCKETS) {
    if (b.value !== 'all') bucketCounts[b.value] = 0;
  }
  for (const item of items) {
    if (bucketCounts[item.bucket] !== undefined) {
      bucketCounts[item.bucket] += 1;
    }
  }

  if (bucket && bucket !== 'all') {
    items = items.filter((item) => item.bucket === bucket);
  }

  const q = String(query || '').trim().toLowerCase();
  if (q) {
    items = items.filter((item) => (
      String(item.rupId).toLowerCase().includes(q)
      || String(item.name || '').toLowerCase().includes(q)
      || String(item.satker || '').toLowerCase().includes(q)
      || String(item.jenisPengadaan || '').toLowerCase().includes(q)
    ));
  }

  items.sort((a, b) => (a.pagu || 0) - (b.pagu || 0));

  return {
    buckets: RUP_PAGU_BUCKETS.map((b) => ({
      ...b,
      count: bucketCounts[b.value] || 0,
    })),
    entries: items,
    total: items.length,
  };
}

export function saveRupEntry(repoRoot, input) {
  const rupId = String(input?.rupId || '').trim();
  const name = String(input?.name || '').trim();
  const pagu = Number(String(input?.pagu ?? '').replace(/[.,\s]/g, ''));
  const methodGroup = String(input?.methodGroup || '').trim()
    || methodToRupGroup(input?.method, input?.packageType);
  const packageType = ['tender', 'seleksi'].includes(methodGroup) ? 'tender' : 'non-tender';

  if (!/^\d{4,16}$/.test(rupId)) {
    throw new Error('Kode RUP harus berupa angka (4–16 digit).');
  }
  if (!name) {
    throw new Error('Nama paket RUP wajib diisi.');
  }
  if (!Number.isFinite(pagu) || pagu <= 0) {
    throw new Error('Pagu RUP harus berupa angka lebih dari 0.');
  }

  const entry = {
    rupId,
    name,
    methodGroup,
    packageType,
    jenisPengadaan: String(input?.jenisPengadaan || '').trim() || null,
    satker: String(input?.satker || '').trim() || null,
    year: String(input?.year || '2026').trim(),
    pagu,
    bucket: classifyPaguBucket(pagu),
    source: input?.source === 'scan' ? 'scan' : 'manual',
    updatedAt: new Date().toISOString(),
  };

  const stored = readStoredRupEntries(repoRoot);
  const next = stored.filter((item) => !(item.rupId === rupId && item.methodGroup === methodGroup));
  next.push(entry);
  writeStoredRupEntries(repoRoot, next);
  return entry;
}

export function deleteRupEntry(repoRoot, rupId, methodGroup = '') {
  const cleanId = String(rupId || '').trim();
  const stored = readStoredRupEntries(repoRoot);
  const next = stored.filter((item) => {
    if (item.rupId !== cleanId) return true;
    if (methodGroup && item.methodGroup !== methodGroup) return true;
    return false;
  });
  if (next.length === stored.length) {
    return false;
  }
  writeStoredRupEntries(repoRoot, next);
  return true;
}

export function mergeScannedRupEntries(repoRoot, scannedEntries = []) {
  const stored = readStoredRupEntries(repoRoot);
  const map = new Map(stored.map((item) => [`${item.methodGroup}:${item.rupId}`, item]));
  let added = 0;

  for (const raw of scannedEntries) {
    const rupId = String(raw?.rupId || '').trim();
    const pagu = Number(raw?.pagu);
    if (!rupId || !Number.isFinite(pagu) || pagu <= 0) continue;
    const methodGroup = String(raw.methodGroup || normalizeMethodKey(raw.metode, raw.packageType));
    const key = `${methodGroup}:${rupId}`;
    if (!map.has(key)) added += 1;
    map.set(key, {
      rupId,
      name: cleanRupName(raw.name, rupId),
      methodGroup,
      packageType: ['tender', 'seleksi'].includes(methodGroup) ? 'tender' : 'non-tender',
      jenisPengadaan: raw.jenisPengadaan || null,
      satker: raw.satker || null,
      year: String(raw.year || '2026'),
      pagu,
      bucket: classifyPaguBucket(pagu),
      source: 'scan',
      updatedAt: new Date().toISOString(),
    });
  }

  const merged = [...map.values()].sort((a, b) => (a.pagu || 0) - (b.pagu || 0));
  const filePath = writeStoredRupEntries(repoRoot, merged);
  return {
    filePath,
    total: merged.length,
    added,
  };
}
