import { TrainingSessionPage } from '../pom/training/training-session.page.js';

export function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export function addMinutesToTenderDateTime(value, minutes) {
  const date = new Date(parseTenderDateTimeUtc(value) + (minutes * 60000));
  return [
    String(date.getUTCDate()).padStart(2, '0'),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    date.getUTCFullYear(),
  ].join('-') + ` ${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`;
}

export function formatTenderClockWib(timestampMs) {
  const date = new Date(timestampMs);
  return [
    `${String(date.getUTCDate()).padStart(2, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${date.getUTCFullYear()}`,
    `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} WIB`,
  ].join(' ');
}

/**
 * Resolves a named schedule stage (e.g. `offerSubmission`, `objection`, `sppbj`)
 * to its numeric index inside `schedule.ranges`, falling back to legacy 12-row
 * indexing when `schedule.scheduleMap` does not define an override.
 */
export function resolveScheduleRange(schedule, scheduleKey, fallbackIndex) {
  const mappedIndex = scheduleKey != null ? schedule?.scheduleMap?.[scheduleKey] : undefined;
  const rangeIndex = Number.isInteger(mappedIndex) ? mappedIndex : fallbackIndex;
  const window = Number.isInteger(rangeIndex) ? schedule?.ranges?.[rangeIndex] : undefined;
  return {
    rangeIndex,
    window
  };
}

/**
 * Advances or aligns the SPSE QA training session clock to a target schedule stage.
 * Shared across all Tender / Seleksi stage pages so 12-, 21-, and 22-row
 * schedules map cleanly via `scheduleKey`.
 */
export async function alignTenderScheduleClock(page, schedule, {
  scheduleKey,
  fallbackIndex,
  boundary = 'start',
  offsetMinutes = 5,
  returnUrl,
  upperBoundEnd = false,
  strictAfterBoundary = false,
  missingMessage = 'Jadwal tahap Tender belum tersedia.',
  unavailableMessage = 'Jam kelas QA tidak dapat diverifikasi setelah penyesuaian jadwal.',
  notReachedMessage = 'Jam kelas QA belum selaras dengan jadwal tahap Tender.',
} = {}) {
  const trainingSessionId = schedule?.trainingSessionId;
  const { rangeIndex, window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
  if (!trainingSessionId || !window?.start || !window?.end) {
    throw new Error(missingMessage);
  }

  const startTime = parseTenderDateTimeUtc(window.start);
  const endTime = parseTenderDateTimeUtc(window.end);
  const anchorValue = boundary === 'end' ? window.end : window.start;
  const anchorTime = boundary === 'end' ? endTime : startTime;
  const targetTime = addMinutesToTenderDateTime(anchorValue, offsetMinutes);

  const needsAdjustment = time => {
    if (!Number.isFinite(time)) return true;
    if (boundary === 'end') return strictAfterBoundary ? time <= endTime : time < endTime;
    if (upperBoundEnd) return time < startTime || time > endTime;
    return strictAfterBoundary ? time <= startTime : time < startTime;
  };

  const training = new TrainingSessionPage(page);
  await training.joinNamedSession(trainingSessionId, returnUrl);
  let activeTime = await training.readNamedSessionClock();
  let clockAdjusted = false;
  if (needsAdjustment(activeTime)) {
    const clockChange = await training.activateNamedAndSetTime(
      trainingSessionId,
      targetTime,
      returnUrl,
    );
    if (clockChange?.clockUnavailable) {
      throw new Error(unavailableMessage);
    }
    clockAdjusted = true;
    await training.joinNamedSession(trainingSessionId, returnUrl);
    activeTime = await training.readNamedSessionClock();
  }
  if (needsAdjustment(activeTime) || (boundary === 'end' && activeTime <= anchorTime && strictAfterBoundary)) {
    throw new Error(notReachedMessage);
  }

  return {
    trainingSessionId,
    scheduleKey,
    rangeIndex,
    window,
    targetTime,
    activeTime,
    simulatedTime: formatTenderClockWib(activeTime),
    clockAdjusted,
  };
}
