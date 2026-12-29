import { expect } from '@playwright/test';
import { submittedTenderParticipants } from './evaluation.page.js';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';
import { addMinutesToTenderDateTime } from './clarification.page.js';
import { EvaluationPage } from '../pom/paket/evaluation.page.js';

function parseTenderDateTimeUtc(value) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || '').trim());
  if (!match) {
    throw new Error(`Format tanggal jadwal Tender tidak valid: ${value}`);
  }
  const [, day, month, year, hour, minute] = match;
  return Date.UTC(+year, +month - 1, +day, +hour, +minute);
}

export class TenderQualificationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async alignQualificationScheduleClock(actorReturnUrl, scheduleKeyOrOptions = 'qualification', fallbackIndexArg = 6) {
    const scheduleKey = typeof scheduleKeyOrOptions === 'string' ? scheduleKeyOrOptions : (scheduleKeyOrOptions?.scheduleKey || 'qualification');
    const fallbackIndex = typeof scheduleKeyOrOptions === 'object' && scheduleKeyOrOptions !== null
      ? (scheduleKeyOrOptions.fallbackIndex ?? fallbackIndexArg)
      : fallbackIndexArg;
    const schedule = this.scenario.packageData?.preparation?.schedule || {};
    const { trainingSessionId } = schedule;
    // Range index 6 is "Pembuktian Kualifikasi" in 12-row schedule
    const { window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Pembuktian Kualifikasi Tender belum tersedia.');
    }
    const startTime = parseTenderDateTimeUtc(window.start);
    const endTime = parseTenderDateTimeUtc(window.end);
    const targetTime = addMinutesToTenderDateTime(window.start, 30);

    const training = new TrainingSessionPage(this.page);
    await training.joinNamedSession(trainingSessionId, actorReturnUrl);
    let activeTime = await training.readNamedSessionClock();
    let clockAdjusted = false;
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      const clockChange = await training.activateNamedAndSetTime(
        trainingSessionId,
        targetTime,
        actorReturnUrl,
      );
      if (clockChange?.clockUnavailable) {
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian tahap pembuktian kualifikasi.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < startTime || activeTime > endTime) {
      throw new Error('Jam kelas QA belum berada di dalam jendela Pembuktian Kualifikasi.');
    }
    const activeDate = new Date(activeTime);
    const simulatedTime = [
      `${String(activeDate.getUTCDate()).padStart(2, '0')}-${String(activeDate.getUTCMonth() + 1).padStart(2, '0')}-${activeDate.getUTCFullYear()}`,
      `${String(activeDate.getUTCHours()).padStart(2, '0')}:${String(activeDate.getUTCMinutes()).padStart(2, '0')} WIB`,
    ].join(' ');
    return {
      trainingSessionId,
      window,
      targetTime,
      activeTime,
      simulatedTime,
      clockAdjusted,
    };
  }

  async run(onBeforeMutation, { scheduleKey = 'qualification', fallbackIndex = 6 } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk pembuktian kualifikasi.');
    }

    this.page.on('dialog', dialog => dialog.accept().catch(() => null));

    const evalUrl = new URL(`/spse/evaluasi/${this.state.tenderId}`, this.state.baseUrl).href;
    const scheduleEvidence = await this.alignQualificationScheduleClock(evalUrl, {
      scheduleKey,
      fallbackIndex
    });

    await this.page.goto(evalUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.locator('body')).toContainText('Hasil Evaluasi');

    // Read participant rows
    const participantRows = await this.page.locator('table tr').evaluateAll(rows => rows.map(r => {
      const link = r.querySelector('a[href*="/detail"]');
      return {
        text: r.innerText.replace(/\s+/g, ' ').trim(),
        participantName: link ? link.textContent?.trim() : null,
        detailHref: link ? link.getAttribute('href') : null,
      };
    })).then(rows => rows.filter(r => r.participantName));
    const { submitted: tableRows, excluded: excludedParticipants } = submittedTenderParticipants(participantRows, this.scenario.providerAccounts);

    if (!tableRows.length) {
      throw new Error('Tabel Hasil Evaluasi tidak memuat baris peserta.');
    }

    const evaluation = new EvaluationPage(this.page);
    evaluation.evaluationUrl = evalUrl;
    const defaultInvitationStart = addMinutesToTenderDateTime(scheduleEvidence.window.start, 45);
    const invitation = {
      start: this.scenario.qualificationProof?.invitation?.start || defaultInvitationStart,
      end: this.scenario.qualificationProof?.invitation?.end || scheduleEvidence.window.end,
      place: this.scenario.qualificationProof?.invitation?.place || 'Ruang verifikasi QA - Kota Cirebon',
      mechanism: this.scenario.qualificationProof?.invitation?.mechanism || 'false',
      documents: this.scenario.qualificationProof?.invitation?.documents || 'Dokumen kualifikasi dan penawaran simulasi QA.',
      attendees: this.scenario.qualificationProof?.invitation?.attendees || 'Penanggung jawab penyedia simulasi QA.',
    };
    const results = [];
    for (const participant of tableRows) {
      const detailUrl = new URL(participant.detailHref, evalUrl);
      if (detailUrl.origin !== new URL(this.state.baseUrl).origin || !detailUrl.pathname.startsWith('/spse/evaluasi/')) {
        throw new Error('Detail peserta bukan rute pembuktian Tender QA.');
      }
      if (onBeforeMutation) await onBeforeMutation();
      const sentInvitation = await evaluation.sendVerificationInvitation(evalUrl, participant.participantName, invitation);
      const verification = await evaluation.confirmVmsVerification(evalUrl, participant.participantName);
      const checklist = await evaluation.completeQualificationProof(evalUrl, participant.participantName);
      const proof = await evaluation.readQualificationProofState(evalUrl, participant.participantName);
      if (!sentInvitation.persisted || !verification.persisted || !checklist.persisted || !proof.persisted) {
        throw new Error(`Pembuktian ${participant.participantName} belum terverifikasi setelah reload.`);
      }
      results.push({
        participantName: participant.participantName,
        invitation: sentInvitation,
        verification,
        checklist,
        proof,
        persisted: true
      });
    }
    const proofTabEvidence = {
      results,
      persisted: results.length === tableRows.length && results.every(result => result.persisted)
    };

    return {
      tenderId: this.state.tenderId,
      packageName: this.state.packageName,
      schedule: scheduleEvidence,
      evaluationUrl: evalUrl,
      participants: tableRows,
      proofTabEvidence,
      excludedParticipants,
      verifiedAfterReload: true,
    };
  }
}

