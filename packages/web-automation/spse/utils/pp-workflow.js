import { buildScheduleAnchoredAtEvaluation } from './flow-integrity.js';

export const PP_STAGING_ORIGIN = 'https://pengadaan-stg-2.eproc.dev';

// Observed on the PP Pengadaan Barang / Pengadaan Langsung baseline.
// Do not reuse the nine Pokja stages for this method.
export const PP_SCHEDULE_STAGES = Object.freeze([
  'Upload Dokumen Penawaran',
  'Pembukaan Dokumen Penawaran',
  'Evaluasi Penawaran',
  'Klarifikasi Teknis dan Negosiasi',
  'Penandatanganan Kontrak',
]);

const normalize = value => String(value || '').trim().replace(/\s+/g, ' ');

export function assertPpStagingUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('URL workflow PP tidak valid.');
  }
  if (url.origin !== PP_STAGING_ORIGIN || url.username || url.password
    || !/^\/spse(?:\/|$)/.test(url.pathname)) {
    // Never print query strings: SSO redirects can contain authentication data.
    throw new Error('Workflow PP hanya diizinkan pada staging-2 /spse.');
  }
  return url;
}

export async function ensurePpStagingLanding(page) {
  const current = new URL(page.url());
  // Known SSO mapping defect. Only move from a read-only home landing,
  // never replay a mutation/action path or authentication query on another host.
  if (current.origin === 'https://pengadaan.eproc.dev'
    && current.pathname === '/spse/home'
    && !current.username && !current.password) {
    await page.goto(`${PP_STAGING_ORIGIN}/spse/home`, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
  }
  const verified = assertPpStagingUrl(page.url());
  return {
    origin: verified.origin,
    pathname: verified.pathname
  };
}

export function assertPpIdentity(header, {
  displayName,
  organization = 'KOTA CIREBON',
  workUnit = 'DINAS PERHUBUNGAN',
}) {
  if (![displayName, organization, workUnit].every(value => normalize(value))) {
    throw new Error('Identitas PP, organisasi, dan satuan kerja wajib diisi.');
  }
  // The display name itself contains "Pokja Pemilihan" on the test account.
  // Compare the entire expected header instead of searching for PP or Pokja.
  const expected = `${displayName} - PP - ${organization} - ${workUnit}`;
  if (normalize(header).toLowerCase() !== normalize(expected).toLowerCase()) {
    throw new Error('Role/identitas PP aktif tidak sesuai konfigurasi.');
  }
  return {
    role: 'PP',
    displayName,
    organization,
    workUnit,
    verified: true
  };
}

export function assertPpScheduleStages(names) {
  if (!Array.isArray(names) || names.length !== PP_SCHEDULE_STAGES.length
    || names.some((name, index) => normalize(name) !== PP_SCHEDULE_STAGES[index])) {
    throw new Error('Tahapan jadwal PP berbeda dari baseline lima tahap; discovery diperlukan.');
  }
  return true;
}

export function buildPpSchedule({ now = new Date() } = {}) {
  return buildScheduleAnchoredAtEvaluation({
    now,
    timeZone: 'Asia/Jakarta',
    evaluationStageIndex: 2,
    stageCount: PP_SCHEDULE_STAGES.length,
    startHour: 8,
    endHour: 16,
  }).map((range, index) => ({
    ...range,
    stageName: PP_SCHEDULE_STAGES[index]
  }));
}

export function assertPpPrivateSession(value) {
  const session = Number(value);
  if (!Number.isInteger(session) || session < 30 || session > 39) {
    throw new Error('Sesi workflow PP harus berupa bilangan bulat 30 sampai 39.');
  }
  return session;
}

export function buildPpSetupTime({ now = new Date() } = {}) {
  const firstStage = buildPpSchedule({ now, })[0];
  const setup = new Date(firstStage.start.getTime() - 60 * 60 * 1000);
  const day = String(setup.getDate()).padStart(2, '0');
  const month = String(setup.getMonth() + 1).padStart(2, '0');
  const year = setup.getFullYear();
  const hour = String(setup.getHours()).padStart(2, '0');
  const minute = String(setup.getMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hour}:${minute}`;
}
