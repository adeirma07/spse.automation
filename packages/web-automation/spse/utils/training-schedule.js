const DATE_TIME_PATTERN = /^(\d{2})-(\d{2})-(\d{4})\s+(\d{2}):(\d{2})$/;

function parseWibDateTime(value, label) {
  if (typeof value !== 'string') {
    throw new Error(`${label} wajib menggunakan format DD-MM-YYYY HH:mm.`);
  }
  const match = value.trim().match(DATE_TIME_PATTERN);
  if (!match) {
    throw new Error(`${label} wajib menggunakan format DD-MM-YYYY HH:mm.`);
  }
  const [, day, month, year, hour, minute] = match.map(Number);
  const timestamp = Date.UTC(year, month - 1, day, hour, minute);
  const date = new Date(timestamp);
  if (date.getUTCFullYear() !== year
    || date.getUTCMonth() !== month - 1
    || date.getUTCDate() !== day
    || date.getUTCHours() !== hour
    || date.getUTCMinutes() !== minute) {
    throw new Error(`${label} bukan tanggal dan waktu yang valid: ${value}.`);
  }
  return timestamp;
}

function formatWibDateTime(timestamp) {
  const date = new Date(timestamp);
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const year = date.getUTCFullYear();
  const hour = String(date.getUTCHours()).padStart(2, '0');
  const minute = String(date.getUTCMinutes()).padStart(2, '0');
  return `${day}-${month}-${year} ${hour}:${minute}`;
}

export function assertDateTimeWithinStage({
  stageName,
  stageStart,
  stageEnd,
  dateTime,
}) {
  const startTimestamp = parseWibDateTime(stageStart, `Waktu mulai ${stageName || 'tahap'}`);
  const endTimestamp = parseWibDateTime(stageEnd, `Waktu selesai ${stageName || 'tahap'}`);
  const dateTimestamp = parseWibDateTime(dateTime, `Waktu sesi ${stageName || 'tahap'}`);
  if (endTimestamp <= startTimestamp) {
    throw new Error(`Rentang ${stageName || 'tahap'} tidak valid.`);
  }
  if (dateTimestamp < startTimestamp || dateTimestamp > endTimestamp) {
    throw new Error(
      `Waktu sesi ${dateTime} harus berada di dalam ${stageName || 'tahap'} `
      + `${stageStart} sampai ${stageEnd}.`
    );
  }
  return {
    stageName,
    stageStart,
    stageEnd,
    dateTime,
    withinStage: true,
  };
}

/**
 * Memilih titik tengah tahap agar waktu sesi tidak berada tepat pada batas
 * mulai/selesai. Nilai ini hanya merepresentasikan waktu simulasi WIB.
 */
export function deriveSessionTimeWithinStage(start, end) {
  const startTimestamp = parseWibDateTime(start, 'Waktu mulai tahap');
  const endTimestamp = parseWibDateTime(end, 'Waktu selesai tahap');
  if (endTimestamp <= startTimestamp) {
    throw new Error(
      `Rentang jadwal paket tidak valid: ${start} sampai ${end}.`
    );
  }
  const minute = 60 * 1000;
  const durationInMinutes = Math.floor(
    (endTimestamp - startTimestamp) / minute
  );
  const midpointInMinutes = Math.max(1, Math.floor(durationInMinutes / 2));
  const candidate = startTimestamp + (midpointInMinutes * minute);
  return formatWibDateTime(Math.min(candidate, endTimestamp - minute));
}

/**
 * Memastikan tahap berikutnya baru dimulai setelah tahap sebelumnya selesai.
 * Nilai yang sama juga ditolak karena batas yang bersinggungan belum memenuhi
 * aturan "harus setelah" dan berisiko dianggap beririsan oleh sistem.
 */
export function assertStageStartsAfterPreviousEnd({
  previousStageName,
  previousEnd,
  stageName,
  stageStart,
}) {
  const previousEndTimestamp = parseWibDateTime(
    previousEnd,
    `Waktu selesai ${previousStageName || 'tahap sebelumnya'}`
  );
  const stageStartTimestamp = parseWibDateTime(
    stageStart,
    `Waktu mulai ${stageName || 'tahap berikutnya'}`
  );
  if (stageStartTimestamp <= previousEndTimestamp) {
    throw new Error(
      `Kronologi jadwal tidak valid: ${stageName || 'Tahap berikutnya'} `
      + `dimulai ${stageStart}, harus setelah `
      + `${previousStageName || 'tahap sebelumnya'} selesai ${previousEnd} `
      + 'dan tidak boleh beririsan.'
    );
  }

  return {
    previousStageName,
    previousEnd,
    stageName,
    stageStart,
    relation: 'starts_after_previous_end',
    gapMinutes: Math.floor(
      (stageStartTimestamp - previousEndTimestamp) / (60 * 1000)
    ),
    nonOverlapping: true,
  };
}

/**
 * Memastikan undangan atau aktivitas turunan tetap berada di dalam rentang
 * tahap paket. Batas mulai dan selesai boleh sama dengan batas tahap.
 */
export function assertDateTimeRangeWithinStage({
  stageName,
  stageStart,
  stageEnd,
  rangeName,
  rangeStart,
  rangeEnd,
}) {
  const normalizedStageName = stageName || 'tahap paket';
  const normalizedRangeName = rangeName || 'rentang aktivitas';
  const stageStartTimestamp = parseWibDateTime(
    stageStart,
    `Waktu mulai ${normalizedStageName}`
  );
  const stageEndTimestamp = parseWibDateTime(
    stageEnd,
    `Waktu selesai ${normalizedStageName}`
  );
  const rangeStartTimestamp = parseWibDateTime(
    rangeStart,
    `Waktu mulai ${normalizedRangeName}`
  );
  const rangeEndTimestamp = parseWibDateTime(
    rangeEnd,
    `Waktu selesai ${normalizedRangeName}`
  );
  if (stageEndTimestamp <= stageStartTimestamp) {
    throw new Error(
      `Rentang ${normalizedStageName} tidak valid: `
      + `${stageStart} sampai ${stageEnd}.`
    );
  }
  if (rangeEndTimestamp <= rangeStartTimestamp) {
    throw new Error(
      `Rentang ${normalizedRangeName} tidak valid: `
      + `${rangeStart} sampai ${rangeEnd}.`
    );
  }
  if (rangeStartTimestamp < stageStartTimestamp
    || rangeEndTimestamp > stageEndTimestamp) {
    throw new Error(
      `${normalizedRangeName} ${rangeStart} sampai ${rangeEnd} harus berada `
      + `di dalam ${normalizedStageName} ${stageStart} sampai ${stageEnd}.`
    );
  }
  return Object.freeze({
    stageName: normalizedStageName,
    stageStart,
    stageEnd,
    rangeName: normalizedRangeName,
    rangeStart,
    rangeEnd,
    withinStage: true,
  });
}
