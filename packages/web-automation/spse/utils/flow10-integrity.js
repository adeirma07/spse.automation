import { normalizeSppbjId } from './sppbj-identity.js';

function requiredText(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib tersedia untuk Flow 10.`);
  }
  return value.trim();
}

function normalize(value) {
  return requiredText(value, 'Teks').toLocaleLowerCase('id-ID');
}

export function resolveFlow10Winner(manifest) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib tersedia untuk menentukan pemenang Flow 10.');
  }
  const winner = requiredText(manifest.flow9Provider, 'Pemenang Flow 9');
  for (const [label, value] of [
    ['Penyedia penerima paket', manifest.acceptedByProvider],
    ['Penyedia Flow 7', manifest.flow7Provider],
    ['Penyedia Flow 8', manifest.flow8Provider],
  ]) {
    const identity = requiredText(value, label);
    if (normalize(identity) !== normalize(winner)) {
      throw new Error(`${label} "${identity}" berbeda dari pemenang "${winner}".`);
    }
  }
  const persisted = manifest.flow9Evidence?.persisted;
  const winnerSelected = persisted?.winnerCandidateSelected ?? true;
  const approvalsComplete = persisted?.allApprovalsApproved ?? true;
  const pp = manifest.assignedRole === 'Pejabat Pengadaan' && manifest.selectionOfficerType === 'PP';
  if (pp && persisted?.approvalMode === 'PP_DIRECT_DETERMINATION') {
    const submission = persisted.directSubmission;
    const expectedPath = `/spse/evaluasinontender/${manifest.procurementPackageId}/submit_penetapan`;
    if (manifest.ppApproval?.verifiedFromServerPage !== true
      || persisted.persisted !== true || winnerSelected !== true
      || persisted.winnerAnnouncement?.published !== true
      || normalize(persisted.performedBy) !== normalize(manifest.assignedOfficer)
      || persisted.performedWorkUnit !== manifest.assignedWorkUnit
      || persisted.approvals?.length !== 0 || persisted.approvedCount !== 0
      || submission?.method !== 'POST' || !(submission.status >= 200 && submission.status < 400)
      || new URL(submission.url).pathname !== expectedPath) {
      throw new Error('Bukti penetapan langsung PP dan pengumuman belum lengkap untuk Flow 10.');
    }
    return winner;
  }
  const expectedApprovals = pp ? 1 : 3;
  if (pp && (manifest.ppApproval?.verifiedFromServerPage !== true
    || persisted?.approvals?.length !== 1
    || persisted.approvals[0].approved !== true
    || persisted.approvals[0].rejected === true
    || normalize(persisted.approvals[0].memberName) !== normalize(manifest.assignedOfficer))) {
    throw new Error('Evidence persetujuan tunggal PP belum lengkap untuk Flow 10.');
  }
  if (persisted?.persisted !== true
    || winnerSelected !== true
    || approvalsComplete !== true
    || persisted?.approvedCount !== expectedApprovals) {
    throw new Error('Evidence terminal Flow 9 belum lengkap untuk Flow 10.');
  }
  return winner;
}

function extractScheduleDate(scheduleActivation) {
  const value = requiredText(
    scheduleActivation?.start,
    'Waktu mulai jadwal SPPBJ'
  );
  const match = /^(\d{2})-(\d{2})-(\d{4})\s+\d{2}:\d{2}$/.exec(value);
  if (!match) throw new Error(`Format jadwal SPPBJ tidak valid: ${value}.`);
  return {
    date: `${match[1]}-${match[2]}-${match[3]}`,
    month: Number(match[2]),
    year: Number(match[3]),
  };
}

function romanMonth(month) {
  const months = [
    'I', 'II', 'III', 'IV', 'V', 'VI',
    'VII', 'VIII', 'IX', 'X', 'XI', 'XII',
  ];
  if (!Number.isInteger(month) || !months[month - 1]) {
    throw new Error(`Bulan SPPBJ tidak valid: ${month}.`);
  }
  return months[month - 1];
}

function packageSequence(manifest) {
  const fromName = /^\s*\[(\d+)]/.exec(manifest.packageName || '')?.[1];
  if (fromName) return fromName.padStart(3, '0');
  const identity = requiredText(
    manifest.procurementPackageId,
    'ID paket pengadaan'
  );
  let hash = 0;
  for (const character of identity) {
    hash = ((hash * 31) + character.charCodeAt(0)) % 1_000_000;
  }
  return String(hash).padStart(6, '0');
}

export function resolveFlow10SppbjData(manifest, baseData, scheduleActivation) {
  const schedule = extractScheduleDate(scheduleActivation);
  const expectedDate = baseData.date || schedule.date;
  if (expectedDate !== schedule.date) {
    throw new Error(
      `Tanggal SPPBJ ${expectedDate} harus sama dengan tanggal jadwal `
      + `${schedule.date}.`
    );
  }
  const sppbjNumber = baseData.sppbjNumber
    || `SPPBJ/PL/${packageSequence(manifest)}/${romanMonth(schedule.month)}`
      + `/${schedule.year}`;
  return Object.freeze({
    ...baseData,
    jenisPengadaan: manifest.jenisPengadaan,
    providerQuery: resolveFlow10Winner(manifest),
    sppbjNumber,
    date: schedule.date,
  });
}

export function isWinnerAnnouncementUnchanged(manifest, {
  schedule,
  evidence,
}) {
  return manifest.flow10WinnerAnnouncementValidatedAt
    && manifest.flow10WinnerAnnouncementSchedule?.packageId === schedule.packageId
    && manifest.flow10WinnerAnnouncementSchedule?.stageNumber
      === schedule.stageNumber
    && manifest.flow10WinnerAnnouncementSchedule?.sessionTime
      === schedule.sessionTime
    && manifest.flow10WinnerAnnouncementSchedule?.chronology
      ?.nonOverlapping === true
    && manifest.flow10WinnerAnnouncementEvidence?.published === true
    && normalize(manifest.flow10WinnerAnnouncementEvidence.winner)
      === normalize(evidence.winner)
    && manifest.flow10WinnerAnnouncementEvidence.rowText === evidence.rowText;
}

export function assertSppbjPersistence(evidence, expectedData) {
  if (evidence?.saved !== true || evidence?.persisted?.persisted !== true) {
    throw new Error('SPPBJ belum terbukti tersimpan setelah reload.');
  }
  if (!normalizeSppbjId(evidence.flow10SppbjId)) {
    throw new Error('ID SPPBJ hasil server tidak valid.');
  }
  const fields = evidence.persisted.fields;
  for (const [field, expected] of Object.entries({
    sppbjNumber: expectedData.sppbjNumber,
    attachmentDescription: expectedData.attachmentDescription,
    date: expectedData.date,
    city: expectedData.city,
    ppkTitle: expectedData.ppkTitle,
    satkerAddress: expectedData.satkerAddress,
    guaranteeValue: expectedData.guaranteeValue,
    guaranteeDays: expectedData.guaranteeDays,
  })) {
    if (/Jasa Konsultansi/i.test(expectedData.jenisPengadaan || '')
      && evidence.persisted.guaranteeFieldsNotRendered === true
      && ['guaranteeValue', 'guaranteeDays'].includes(field)
      && fields?.[field] === null) continue;
    if (String(fields?.[field] ?? '').trim() !== String(expected).trim()) {
      throw new Error(`Field SPPBJ ${field} berbeda setelah reload.`);
    }
  }
  return true;
}

export function isFlow10SppbjUnchanged(manifest, current) {
  if (manifest.status !== 'FLOW10_SPPBJ_COMPLETED') return false;
  try {
    assertSppbjPersistence(current.evidence, current.data);
  } catch {
    return false;
  }
  return manifest.procurementPackageId === current.procurementPackageId
    && manifest.flow10SppbjId === current.evidence.flow10SppbjId
    && manifest.flow10SppbjNumber === current.data.sppbjNumber
    && manifest.flow10Evidence?.persisted?.persisted === true;
}
