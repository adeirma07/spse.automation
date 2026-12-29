import { PROCUREMENT_SCHEDULE_STAGES } from './procurement-schedule-stages.js';

export class FlowIntegrityError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = 'FlowIntegrityError';
    this.details = details;
  }
}

function requireFiniteNumber(value, label) {
  const number = Number(value);
  if (!Number.isFinite(number)) {
    throw new FlowIntegrityError(`${label} wajib berupa angka yang valid.`, {
      label,
      value,
    });
  }
  return number;
}

export function validateHpsAgainstPagu({
  hps, pagu, minimumPagu = null,
}) {
  const normalizedHps = requireFiniteNumber(hps, 'HPS');
  const normalizedPagu = requireFiniteNumber(pagu, 'Pagu');
  if (normalizedHps <= 0) {
    throw new FlowIntegrityError('HPS wajib lebih besar dari nol.', { hps: normalizedHps, });
  }
  if (normalizedPagu <= 0) {
    throw new FlowIntegrityError('Pagu wajib lebih besar dari nol.', { pagu: normalizedPagu, });
  }
  if (normalizedHps > normalizedPagu) {
    throw new FlowIntegrityError('HPS tidak boleh melebihi pagu RUP.', {
      hps: normalizedHps,
      pagu: normalizedPagu,
    });
  }
  if (minimumPagu !== null) {
    const normalizedMinimum = requireFiniteNumber(minimumPagu, 'Minimum pagu');
    if (normalizedPagu <= normalizedMinimum) {
      throw new FlowIntegrityError('Pagu RUP tidak melewati batas minimum flow.', {
        pagu: normalizedPagu,
        minimumPagu: normalizedMinimum,
      });
    }
  }
  return {
    hps: normalizedHps,
    pagu: normalizedPagu,
  };
}

export function validateUniquePokjaMembers(members, { requiredCount = 3, } = {}) {
  if (!Array.isArray(members) || members.length !== requiredCount) {
    throw new FlowIntegrityError(
      `Flow membutuhkan tepat ${requiredCount} anggota Pokja.`,
      { actualCount: Array.isArray(members) ? members.length : null, }
    );
  }
  const usernames = new Set();
  const indexes = new Set();
  for (const member of members) {
    const username = String(member?.username || '').trim().toLowerCase();
    if (!username) {
      throw new FlowIntegrityError('Username anggota Pokja wajib tersedia.');
    }
    if (!Number.isInteger(member?.index) || member.index < 1) {
      throw new FlowIntegrityError('Index anggota Pokja wajib berupa bilangan positif.', { member, });
    }
    if (usernames.has(username)) {
      throw new FlowIntegrityError(
        `Akun Pokja duplikat terdeteksi: ${member.username}.`,
        { username: member.username, }
      );
    }
    if (indexes.has(member.index)) {
      throw new FlowIntegrityError(`Index Pokja duplikat: ${member.index}.`);
    }
    usernames.add(username);
    indexes.add(member.index);
  }
  return members;
}

export function assertPackageIdentity({
  expectedId, actualId, packageName,
}) {
  const expected = String(expectedId || '').trim();
  const actual = String(actualId || '').trim();
  if (!expected || !actual) {
    throw new FlowIntegrityError('Identitas paket tidak lengkap.', {
      expectedId,
      actualId,
      packageName,
    });
  }
  if (expected !== actual) {
    throw new FlowIntegrityError(
      `Paket yang terbuka tidak sama dengan manifest: ${expected} != ${actual}.`,
      {
        expectedId: expected,
        actualId: actual,
        packageName,
      }
    );
  }
  return actual;
}

export function validateScheduleRanges(ranges, { expectedCount = 9, } = {}) {
  if (!Number.isInteger(expectedCount) || expectedCount < 1) {
    throw new FlowIntegrityError('Jumlah tahap jadwal harus positif.');
  }
  if (!Array.isArray(ranges) || ranges.length !== expectedCount) {
    throw new FlowIntegrityError(
      `Jadwal wajib memiliki tepat ${expectedCount} tahap.`,
      { actualCount: Array.isArray(ranges) ? ranges.length : null, }
    );
  }
  const normalized = ranges.map((range, index) => {
    if (range?.start == null || range?.end == null
      || range.start === '' || range.end === '') {
      throw new FlowIntegrityError(`Tanggal tahap ${index + 1} wajib terisi.`);
    }
    const start = range?.start instanceof Date
      ? new Date(range.start)
      : new Date(range?.start);
    const end = range?.end instanceof Date
      ? new Date(range.end)
      : new Date(range?.end);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
      throw new FlowIntegrityError(`Tanggal tahap ${index + 1} tidak valid.`, {
        index,
        range,
      });
    }
    if (start.getTime() >= end.getTime()) {
      throw new FlowIntegrityError(
        `Waktu mulai tahap ${index + 1} harus sebelum waktu selesai.`,
        {
          index,
          start: start.toISOString(),
          end: end.toISOString(),
        }
      );
    }
    return {
      start,
      end,
      stageName: range.stageName || (ranges.length === 9
        ? PROCUREMENT_SCHEDULE_STAGES[index].name : `Tahap ${index + 1}`),
    };
  });
  // AC: tidak ada larangan overlap global. Pembukaan, Evaluasi,
  // Pembuktian, Negosiasi, dan Penetapan boleh memiliki rentang yang sama.
  const byName = new Map();
  for (const range of normalized) {
    const name = range.stageName.trim().replace(/\s+/g, ' ').toLowerCase();
    if (byName.has(name)) throw new FlowIntegrityError(`Tahap duplikat: ${range.stageName}`);
    byName.set(name, range);
  }
  const announcement = byName.get('pengumuman pemenang');
  const determination = byName.get('penetapan pemenang');
  if (announcement && (!determination || announcement.start <= determination.end)) {
    throw new FlowIntegrityError(
      'Pengumuman Pemenang harus setelah waktu selesai Penetapan Pemenang.'
    );
  }
  return normalized;
}

export function buildSequentialSchedule({
  baseDate,
  firstDayOffset,
  stageCount,
  startHour,
  endHour,
}) {
  if (!(baseDate instanceof Date) || Number.isNaN(baseDate.getTime())) {
    throw new FlowIntegrityError('Tanggal dasar jadwal tidak valid.');
  }
  if (!Number.isInteger(stageCount) || stageCount < 1
    || !Number.isInteger(firstDayOffset)
    || ![startHour, endHour].every(hour => Number.isInteger(hour) && hour >= 0 && hour <= 23)) {
    throw new FlowIntegrityError('Jumlah tahap, offset hari, atau jam jadwal tidak valid.');
  }
  const ranges = [];
  for (let index = 0; index < stageCount; index++) {
    const date = new Date(baseDate);
    date.setDate(date.getDate() + firstDayOffset + index);
    const start = new Date(date);
    start.setHours(startHour, 0, 0, 0);
    const end = new Date(date);
    end.setHours(endHour, 0, 0, 0);
    ranges.push({
      start,
      end,
    });
  }
  validateScheduleRanges(ranges, { expectedCount: stageCount, });
  return ranges;
}

/**
 * Membuat jadwal dengan tahap Evaluasi selalu jatuh pada tanggal kalender
 * hari ini di zona waktu bisnis, terlepas dari tanggal Sesi Default SPSE.
 */
export function buildScheduleAnchoredAtEvaluation({
  now = new Date(),
  timeZone = 'Asia/Jakarta',
  evaluationStageIndex = 2,
  stageCount = 9,
  startHour = 8,
  endHour = 16,
} = {}) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new FlowIntegrityError('Waktu acuan jadwal tidak valid.');
  }
  if (!Number.isInteger(evaluationStageIndex)
    || evaluationStageIndex < 0
    || evaluationStageIndex >= stageCount) {
    throw new FlowIntegrityError(
      'Index tahap Evaluasi harus berada dalam rentang tahap jadwal.'
    );
  }

  let calendarParts;
  try {
    calendarParts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now).map(({ type, value }) => [type, value])
    );
  } catch (error) {
    throw new FlowIntegrityError(`Zona waktu jadwal tidak valid: ${timeZone}`, { cause: error, });
  }
  const today = new Date(
    Number(calendarParts.year),
    Number(calendarParts.month) - 1,
    Number(calendarParts.day)
  );
  return buildSequentialSchedule({
    baseDate: today,
    firstDayOffset: -evaluationStageIndex,
    stageCount,
    startHour,
    endHour,
  });
}
