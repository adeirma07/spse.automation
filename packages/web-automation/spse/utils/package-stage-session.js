import { assertDateTimeWithinStage } from './training-schedule.js';

function normalizeRequiredString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} wajib diisi.`);
  }
  return value.trim();
}

/**
 * Mengaktifkan sesi pelatihan berdasarkan jadwal paket yang benar-benar
 * dipilih. Override waktu tetap didukung untuk kebutuhan diagnostik QA, tetapi
 * rentang jadwal paket selalu dibaca dan direkam sebagai bukti.
 */
export async function activatePackageStageSession({
  sessionPage,
  sessionNumber,
  packageId,
  stageName,
  timeOverride,
}) {
  if (!sessionPage
    || typeof sessionPage.activateForPackageStage !== 'function'
    || typeof sessionPage.readPackageStageSchedule !== 'function'
    || typeof sessionPage.activateAndSetTime !== 'function') {
    throw new Error('TrainingSessionPage wajib tersedia.');
  }
  const normalizedPackageId = normalizeRequiredString(
    packageId,
    'ID paket pengadaan'
  );
  const normalizedStageName = normalizeRequiredString(
    stageName,
    'Nama tahap jadwal'
  );
  const normalizedOverride = timeOverride === undefined
    ? undefined
    : normalizeRequiredString(timeOverride, 'Override waktu sesi');

  if (normalizedOverride === undefined) {
    const schedule = await sessionPage.activateForPackageStage(
      sessionNumber,
      normalizedPackageId,
      normalizedStageName
    );
    return {
      ...schedule,
      derivedSessionTime: schedule.sessionTime,
      appliedSessionTime: schedule.sessionTime,
      timeSource: schedule.clockUnavailable
        ? 'named_session_existing_clock_unavailable'
        : 'package_schedule',
    };
  }

  const returnUrl = sessionPage.page?.url();
  const schedule = await sessionPage.readPackageStageSchedule(
    normalizedPackageId,
    normalizedStageName
  );
  assertDateTimeWithinStage({
    stageName: schedule.stageName,
    stageStart: schedule.start,
    stageEnd: schedule.end,
    dateTime: normalizedOverride,
  });
  await sessionPage.activateAndSetTime(
    sessionNumber,
    normalizedOverride,
    {
      stageName: `tahap ${schedule.stageName} paket yang dipilih`,
      ...(returnUrl ? { returnUrl } : {}),
    }
  );
  return {
    ...schedule,
    sessionNumber,
    derivedSessionTime: schedule.sessionTime,
    appliedSessionTime: normalizedOverride,
    timeSource: 'explicit_override',
  };
}

/**
 * Mengubah hasil aktivasi menjadi field manifest yang konsisten antar-flow.
 */
export function buildPackageStageScheduleEvidence(
  flowKey,
  activation,
  alignedAt = new Date().toISOString()
) {
  const normalizedFlowKey = normalizeRequiredString(flowKey, 'Key flow');
  if (!/^flow\d+$/i.test(normalizedFlowKey)) {
    throw new Error(`Key flow tidak valid: ${normalizedFlowKey}.`);
  }
  if (!activation || typeof activation !== 'object') {
    throw new Error('Hasil aktivasi jadwal paket wajib tersedia.');
  }
  const prefix = normalizedFlowKey.toLowerCase();
  return {
    [`${prefix}Session`]: activation.sessionNumber,
    [`${prefix}SchedulePackageId`]: activation.packageId,
    [`${prefix}ScheduleStage`]: activation.stageName,
    [`${prefix}ScheduleStart`]: activation.start,
    [`${prefix}ScheduleEnd`]: activation.end,
    [`${prefix}ScheduleDerivedSessionTime`]: activation.derivedSessionTime,
    [`${prefix}SessionTime`]: activation.appliedSessionTime,
    [`${prefix}SessionTimeSource`]: activation.timeSource,
    [`${prefix}ScheduleUrl`]: activation.scheduleUrl,
    [`${prefix}ScheduleAlignedAt`]: alignedAt,
  };
}
