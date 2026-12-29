import { expect } from '@playwright/test';
import { resolveScheduleRange } from './schedule-clock.js';
import { TrainingSessionPage } from '../pom/training/training-session.page.js';

export function addMinutesToTenderDateTime(value, minutes) {
  const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(String(value || ''));
  if (!match || !Number.isInteger(minutes)) {
    throw new Error('Waktu penjelasan harus DD-MM-YYYY HH:mm dan offset berupa menit bulat.');
  }
  const [, day, month, year, hour, minute] = match;
  const baseTime = Date.UTC(+year, +month - 1, +day, +hour, +minute);
  const parsed = new Date(baseTime);
  if (parsed.getUTCDate() !== +day || parsed.getUTCMonth() !== +month - 1
    || parsed.getUTCFullYear() !== +year || +hour > 23 || +minute > 59) {
    throw new Error('Tanggal jendela penjelasan tidak valid.');
  }
  const timestamp = baseTime + minutes * 60000;
  const date = new Date(timestamp);
  return [
    `${String(date.getUTCDate()).padStart(2, '0')}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${date.getUTCFullYear()}`,
    `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')}`,
  ].join(' ');
}

export class TenderClarificationPage {
  constructor(page, state, scenario) {
    this.page = page;
    this.state = state;
    this.scenario = scenario;
  }

  async run({
    scheduleKey = 'clarification', fallbackIndex = 2, phase = 'pengadaan'
  } = {}) {
    if (!this.state.tenderId || !this.state.packageName) {
      throw new Error('Manifest belum memiliki identitas Tender untuk verifikasi penjelasan.');
    }
    const schedule = this.scenario.packageData.preparation.schedule || {};
    const { trainingSessionId } = schedule;
    const { window } = resolveScheduleRange(schedule, scheduleKey, fallbackIndex);
    if (!trainingSessionId || !window?.start || !window?.end) {
      throw new Error('Jadwal Pemberian Penjelasan Tender belum tersedia.');
    }
    const targetTime = addMinutesToTenderDateTime(window.end, 5);
    const actorReturnUrl = new URL(
      `/spse/lelang/${this.state.tenderId}`,
      this.state.baseUrl,
    ).href;
    const detailResponse = await this.page.goto(actorReturnUrl, { waitUntil: 'domcontentloaded' });
    if (!detailResponse?.ok()) {
      throw new Error(`Detail Tender tidak tersedia: HTTP ${detailResponse?.status() || '-'}.`);
    }
    const closingTime = Date.UTC(
      +window.end.slice(6, 10),
      +window.end.slice(3, 5) - 1,
      +window.end.slice(0, 2),
      +window.end.slice(11, 13),
      +window.end.slice(14, 16),
    );
    const training = new TrainingSessionPage(this.page);
    await training.joinNamedSession(trainingSessionId, actorReturnUrl);
    let activeTime = await training.readNamedSessionClock();
    let clockAdjusted = false;
    if (!Number.isFinite(activeTime) || activeTime < closingTime + 5 * 60000) {
      const clockChange = await training.activateNamedAndSetTime(
        trainingSessionId,
        targetTime,
        actorReturnUrl,
      );
      if (clockChange?.clockUnavailable) {
        throw new Error('Jam kelas QA tidak dapat diverifikasi setelah penyesuaian.');
      }
      clockAdjusted = true;
      await training.joinNamedSession(trainingSessionId, actorReturnUrl);
      activeTime = await training.readNamedSessionClock();
    }
    if (!Number.isFinite(activeTime) || activeTime < closingTime + 5 * 60000) {
      throw new Error('Jam kelas QA belum melewati penutupan jendela Pemberian Penjelasan.');
    }
    if (this.page.url() !== actorReturnUrl) {
      await this.page.goto(actorReturnUrl, { waitUntil: 'domcontentloaded' });
    }
    const activeDate = new Date(activeTime);
    const simulatedTime = [
      `${String(activeDate.getUTCDate()).padStart(2, '0')}-${String(activeDate.getUTCMonth() + 1).padStart(2, '0')}-${activeDate.getUTCFullYear()}`,
      `${String(activeDate.getUTCHours()).padStart(2, '0')}:${String(activeDate.getUTCMinutes()).padStart(2, '0')} WIB`,
    ].join(' ');

    const bodyLocator = this.page.locator('body');
    await expect(bodyLocator).toContainText(this.state.packageName);
    await expect(bodyLocator).toContainText(this.state.tenderId);

    const forumUrl = new URL(`/spse/penjelasan/${this.state.tenderId}/${phase}`, this.state.baseUrl);
    if (forumUrl.origin !== new URL(this.state.baseUrl).origin) {
      throw new Error('Forum Pemberian Penjelasan harus berada pada host Tender yang sama.');
    }
    const response = await this.page.goto(forumUrl.href, { waitUntil: 'domcontentloaded' });
    if (!response?.ok()) throw new Error(`Forum Tender tidak tersedia: HTTP ${response?.status() || '-'}.`);
    const currentUrl = new URL(this.page.url());
    if (currentUrl.origin !== forumUrl.origin || currentUrl.pathname !== forumUrl.pathname) {
      throw new Error('Navigasi forum keluar dari paket Tender yang dimanifestkan.');
    }
    const forumBody = this.page.locator('body');
    const body = (await forumBody.innerText()).replace(/\s+/g, ' ').trim();
    expect(body).toContain(this.state.packageName);
    expect(body).toContain(this.state.tenderId);
    const counters = /Pertanyaan\s+(\d+)\s*&\s*Penjelasan\s+(\d+)/i.exec(body);
    if (!counters) throw new Error('Counter Pertanyaan dan Penjelasan tidak terlihat pada forum Tender.');
    const questions = Number(counters[1]);
    const answers = Number(counters[2]);
    if (questions !== 0 || answers !== 0) {
      throw new Error(`Forum berisi ${questions} pertanyaan dan ${answers} penjelasan; perlu tindak lanjut Pokja sebelum tahap penawaran.`);
    }
    return {
      tenderId: this.state.tenderId,
      packageId: this.state.packageId,
      forumUrl: currentUrl.origin + currentUrl.pathname,
      questions,
      answers,
      simulatedTime,
      targetTime,
      clockAdjusted,
      window: {
        start: window.start,
        end: window.end,
      },
      submittedThisRun: false,
    };
  }
}
