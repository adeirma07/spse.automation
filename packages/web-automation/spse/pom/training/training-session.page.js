import { expect } from '@playwright/test';
import { isNamedTrainingSession } from '../../utils/training-session-id.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { deriveSessionTimeWithinStage } from '../../utils/training-schedule.js';

export class TrainingSessionPage {
  constructor(page) {
    this.page = page;
  }

  async gotoWithServerRecovery(url, expectedLocator, description) {
    const attempts = process.env.SPSE_NO_RETRY === '1' ? 1 : 3;
    const failures = [];
    const recoverOptionalSecurityKey = async () => {
      const current = new URL(this.page.url());
      if (current.hostname !== 'account.eproc.dev'
        || current.pathname.replace(/\/$/, '') !== '/redirect/security-key') return false;
      const skip = this.page.getByRole('button', { name: /Lanjutkan tanpa Security Key/i });
      await skip.waitFor({
        state: 'visible',
        timeout: 10000
      });
      await skip.click({ noWaitAfter: true });
      const continued = await this.page.waitForURL(next => next.hostname !== 'account.eproc.dev', {
        timeout: 30000,
        waitUntil: 'domcontentloaded',
      }).then(() => true).catch(() => false);
      if (!continued) {
        failures.push('Callback SSO setelah opsi tanpa Security Key belum selesai.');
        return false;
      }
      if (new URL(this.page.url()).origin === new URL(url).origin) {
        await this.page.reload({ waitUntil: 'domcontentloaded' });
      }
      return true;
    };
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const response = await this.page.goto(url, { waitUntil: 'domcontentloaded', }).catch((error) => {
        failures.push(`percobaan ${attempt}: ${error.message}`);
        return null;
      });
      if (await recoverOptionalSecurityKey()) continue;
      const serverError = await this.page.getByRole('heading', { name: /Ups! Ada yang Tidak Beres di Pihak Kami/i, }).isVisible({ timeout: 1000 }).catch(() => false);
      const expectedVisible = response?.ok() && !serverError
        && await expectedLocator.waitFor({
          state: 'visible',
          timeout: 5000,
        })
          .then(() => true).catch(() => false);
      if (expectedVisible) {
        return;
      }
      // The account redirect can be client-side, after DOMContentLoaded.
      if (await recoverOptionalSecurityKey()) continue;
      const bodyText = (await this.page.locator('body').innerText()
        .catch(() => '')).replace(/\s+/g, ' ').trim();
      failures.push(
        `percobaan ${attempt}: HTTP ${response?.status() || '-'}, `
        + `url ${new URL(this.page.url()).origin}${new URL(this.page.url()).pathname}, ${bodyText.slice(0, 240)}`
      );
      if (attempt < attempts) {
        await this.page.waitForTimeout(attempt * 1000);
      }
    }
    throw new Error(
      `${description} tidak tersedia setelah ${attempts} percobaan. `
      + failures.join(' | ')
    );
  }

  async activateAndSetTime(sessionNumber, dateTime, {
    stageName = 'tahap pengadaan yang sedang diuji',
    returnUrl = this.page.url(),
  } = {}) {
    if (isNamedTrainingSession(sessionNumber)) {
      return this.activateNamedAndSetTime(sessionNumber, dateTime, returnUrl);
    }
    if (!Number.isInteger(sessionNumber) || sessionNumber <= 0) {
      throw new Error('Nomor sesi pelatihan harus berupa bilangan bulat positif.');
    }
    if (!/^\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2}$/.test(dateTime)) {
      throw new Error(
        `Format waktu sesi tidak valid: "${dateTime}". Gunakan DD-MM-YYYY HH:mm.`
      );
    }

    const baseUrl = new URL(returnUrl).origin;
    const sessionLabel = `Sesi #${sessionNumber}`;
    const sessionSelect = this.page.locator('select').filter({ has: this.page.locator('option', { hasText: sessionLabel }), }).first();
    await this.gotoWithServerRecovery(
      `${baseUrl}/spse/training/sesipelatihanpilih`,
      sessionSelect,
      'Halaman pemilihan sesi pelatihan'
    );
    await captureGuideStep(this.page, {
      instruction: `Pilih ${sessionLabel}`,
      action: 'Pilih',
      target: sessionSelect,
      expected: `${sessionLabel} menjadi sesi pelatihan aktif.`,
    });
    await sessionSelect.selectOption({ label: sessionLabel });
    const selectedSession = (await sessionSelect.locator(
      'option:checked'
    ).textContent())?.trim();
    if (selectedSession !== sessionLabel) {
      throw new Error(
        `Sesi pelatihan gagal dipilih. Aktual: ${selectedSession || '-'}.`
      );
    }
    const [selectionResponse] = await Promise.all([
      this.page.waitForResponse(response => response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/spse/training/sesipelatihanpilihsubmit'),
      this.page.getByRole('button', {
        name: 'Pilih',
        exact: true,
      }).click(),
    ]);
    await selectionResponse.finished();
    if (selectionResponse.status() >= 400) {
      throw new Error(`Pemilihan sesi ditolak: HTTP ${selectionResponse.status()}.`);
    }
    const activeSessionLink = this.page.getByRole('link', {
      name: `Sesi Pelatihan: ${sessionLabel}`,
      exact: true,
    });
    await this.gotoWithServerRecovery(
      returnUrl, activeSessionLink, `Validasi pilihan sesi ${sessionLabel}`
    );

    const changeTimeUrl = `${baseUrl}/spse/training/ubahwaktu?id=${sessionNumber}`;
    const dateInput = this.page.locator('#trainer-date-input');
    await this.gotoWithServerRecovery(
      changeTimeUrl,
      dateInput,
      `Form waktu Sesi #${sessionNumber}`
    );
    const currentDateTime = (await dateInput.inputValue()).trim();
    if (currentDateTime !== dateTime) {
      await captureGuideStep(this.page, {
        instruction: `Ubah waktu Sesi #${sessionNumber} menjadi ${dateTime} WIB`,
        action: 'Isi',
        target: dateInput,
        expected: `Waktu sesi berada dalam ${stageName}.`,
      });
      await dateInput.fill(dateTime);
      await this.page.getByRole('button', {
        name: 'Ubah',
        exact: true,
      }).click();
    }

    // Muat ulang form dari server agar validasi tidak hanya membaca nilai
    // lokal yang baru saja diisikan oleh Playwright.
    await this.gotoWithServerRecovery(
      changeTimeUrl,
      dateInput,
      `Validasi waktu Sesi #${sessionNumber}`
    );
    const storedDateTime = (await this.page.locator(
      '#trainer-date-input'
    ).inputValue()).trim();
    if (storedDateTime !== dateTime) {
      throw new Error(
        `Waktu Sesi #${sessionNumber} belum tersimpan. `
        + `Diharapkan ${dateTime}, aktual ${storedDateTime || '-'}.`
      );
    }

    // The time form is a standalone view without the application footer.
    // Return to the actor's original authenticated page to verify the session.
    await this.gotoWithServerRecovery(
      returnUrl,
      activeSessionLink,
      `Validasi sesi aktif ${sessionLabel}`
    );
  }

  async joinNamedSession(sessionId, returnUrl = this.page.url()) {
    if (!isNamedTrainingSession(sessionId)) throw new Error('ID kelas tidak valid.');
    const url = new URL('/spse/training-session', returnUrl).href;
    await this.gotoWithServerRecovery(url,
      this.page.getByRole('heading', {
        name: 'Sesi Pelatihan',
        exact: true,
        level: 1
      }),
      'Halaman kelas pelatihan');
    const trainingMode = this.page.getByRole('checkbox', {
      name: 'Aktifkan mode pelatihan',
      exact: true
    });
    const active = this.page.getByRole('link', {
      name: `Sesi Pelatihan: ${sessionId}`,
      exact: true
    });
    if (!await active.isVisible()) {
      const joinInput = this.page.getByRole('textbox', { name: /Gabung dengan id kelas/i });
      let joinSubmitted = false;
      for (let attempt = 1; attempt <= (process.env.SPSE_NO_RETRY === '1' ? 1 : 3); attempt++) {
        if (!await trainingMode.isChecked()) {
          await trainingMode.click();
        }
        const controlsReady = await joinInput.waitFor({
          state: 'visible',
          timeout: 10000
        }).then(async () => trainingMode.isChecked()).catch(() => false);
        if (!controlsReady) continue;
        await joinInput.fill(sessionId);
        const joinButton = joinInput.locator('xpath=ancestor::form')
          .getByRole('button', {
            name: 'Gabung',
            exact: true
          });
        joinSubmitted = await joinButton.click({ timeout: 5000 })
          .then(() => true).catch(() => false);
        if (joinSubmitted) break;
      }
      if (!joinSubmitted) {
        throw new Error(
          'Mode pelatihan aktif tetapi form bergabung tidak stabil.'
        );
      }
      const joined = await active.waitFor({
        state: 'visible',
        timeout: 10000
      }).then(() => true).catch(() => false);
      if (!joined) {
        // Named classrooms expire after 12 hours. Recreate the same logical
        // classroom ID so tomorrow's run keeps the same CLI configuration.
        await this.page.getByRole('region', {
          name: 'Sesi Pelatihan',
          exact: true
        }).getByRole('button', {
          name: 'Mulai Kelas Baru',
          exact: true
        }).first().click();
        const createDialog = this.page.getByRole('dialog', {
          name: 'Mulai Kelas Baru',
          exact: true
        });
        await createDialog.getByRole('textbox', { name: /ID kelas/i }).fill(sessionId);
        await createDialog.getByRole('button', {
          name: 'Mulai Kelas',
          exact: true
        }).click();
      }
      await expect(active).toBeVisible();
    }
    await expect(trainingMode).toBeChecked();
    return url;
  }

  async activateNamedAndSetTime(sessionId, dateTime, returnUrl) {
    const match = /^(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2})$/.exec(dateTime);
    if (!match) throw new Error('Waktu kelas harus DD-MM-YYYY HH:mm.');
    const [, day, month, year, hour, minute] = match;
    const target = Date.UTC(+year, +month - 1, +day, +hour, +minute);
    const date = new Date(target);
    if (date.getUTCDate() !== +day || date.getUTCMonth() !== +month - 1
      || +hour > 23 || +minute > 59) throw new Error('Tanggal kelas tidak valid.');
    const sessionUrl = await this.joinNamedSession(sessionId, returnUrl);
    const runningTime = await this.readNamedSessionClock();
    if (!Number.isNaN(runningTime) && runningTime >= target - 60000 && runningTime <= target + 30 * 60000) {
      await this.gotoWithServerRecovery(returnUrl,
        this.page.getByRole('link', {
          name: `Sesi Pelatihan: ${sessionId}`,
          exact: true
        }),
        `Validasi kelas aktif ${sessionId}`);
      return;
    }
    const modal = this.page.getByRole('dialog', {
      name: 'Ubah Jam Sesi',
      exact: true
    });
    await this.openNamedSessionTimeDialog(modal);
    await expect(modal.locator('code')).toHaveText(sessionId);
    await modal.getByRole('textbox', {
      name: 'Tanggal dan jam simulasi',
      exact: true
    }).click();
    const picker = this.page.getByRole('dialog', {
      name: 'Pilih tanggal dan jam',
      exact: true
    });
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const targetMonth = `${months[+month - 1]} ${year}`;
    for (let attempt = 0; attempt < 120; attempt++) {
      const current = await picker.getByRole('grid').getAttribute('aria-label');
      if (current === targetMonth) break;
      const parts = /^(\S+) (\d{4})$/.exec(current || '');
      if (!parts || !months.includes(parts[1])) throw new Error(`Bulan kalender tidak dikenal: ${current}`);
      const offset = (+year * 12 + +month - 1) - (+parts[2] * 12 + months.indexOf(parts[1]));
      await picker.getByRole('button', {
        name: offset > 0 ? 'Go to the Next Month' : 'Go to the Previous Month',
        exact: true
      }).click();
      await expect(picker.getByRole('grid')).not.toHaveAttribute('aria-label', current);
    }
    await expect(picker.getByRole('grid')).toHaveAttribute('aria-label', targetMonth);
    await picker.getByRole('button', { name: new RegExp(`, ${+day} ${targetMonth}(?:,|$)`) }).click();
    // The current training-session UI closes the calendar popover after a
    // date selection. Reopen the same date/time control before selecting the
    // hour and minute; older UI builds kept the popover open.
    if (!await picker.isVisible({ timeout: 1000 }).catch(() => false)) {
      await modal.getByRole('textbox', {
        name: 'Tanggal dan jam simulasi',
        exact: true,
      }).click();
      await picker.waitFor({
        state: 'visible',
        timeout: 10000,
      });
    }
    await picker.getByRole('option', {
      name: `Jam ${hour}`,
      exact: true
    }).click();
    await picker.getByRole('option', {
      name: `Menit ${minute}`,
      exact: true
    }).click();
    await picker.getByRole('button', {
      name: 'Terapkan',
      exact: true
    }).click();
    const savedAt = Date.now();
    await this.saveNamedSessionTimeDialog(modal);
    // Read the server-backed clock after reload; it advances with real time.
    await this.page.goto(sessionUrl, { waitUntil: 'domcontentloaded' });
    await expect(this.page.getByRole('link', {
      name: `Sesi Pelatihan: ${sessionId}`,
      exact: true
    })).toBeVisible();
    await this.openNamedSessionTimeDialog(modal);
    const stored = await modal.getByRole('textbox', {
      name: 'Tanggal dan jam simulasi',
      exact: true
    }).inputValue();
    const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agt', 'Sep', 'Okt', 'Nov', 'Des'];
    const parts = /^(\d{1,2}) (\S+) (\d{4}) (\d{2}):(\d{2})$/.exec(stored);
    const actual = parts && Date.UTC(+parts[3], shortMonths.indexOf(parts[2]), +parts[1], +parts[4], +parts[5]);
    const elapsed = Date.now() - savedAt;
    if (!parts || !shortMonths.includes(parts[2]) || actual < target - 60000 || actual > target + elapsed + 60000) {
      throw new Error(`Jam kelas ${sessionId} gagal tersimpan: ${stored}; target ${dateTime}.`);
    }
    await modal.getByRole('button', {
      name: 'Batal',
      exact: true
    }).click();
    await this.gotoWithServerRecovery(returnUrl,
      this.page.getByRole('link', {
        name: `Sesi Pelatihan: ${sessionId}`,
        exact: true
      }),
      `Validasi kelas aktif ${sessionId}`);
    return { clockUnavailable: false };
  }

  async openNamedSessionTimeDialog(modal) {
    const button = this.page.getByRole('region', {
      name: 'Jam Sesi Pelatihan',
      exact: true
    }).getByRole('button', {
      name: 'Ubah Jam',
      exact: true
    });
    for (let attempt = 1; attempt <= (process.env.SPSE_NO_RETRY === '1' ? 1 : 3); attempt++) {
      await button.click();
      const opened = await modal.waitFor({
        state: 'visible',
        timeout: 5000
      }).then(() => true).catch(() => false);
      if (opened) return;
      // The training page is server-rendered before React hydrates its action
      // handlers. A short retry avoids accepting an inert SSR-only click.
      await this.page.waitForTimeout(attempt * 500);
    }
    throw new Error('Dialog Ubah Jam Sesi tidak terbuka setelah 3 percobaan.');
  }

  async saveNamedSessionTimeDialog(modal) {
    const button = modal.getByRole('button', {
      name: 'Ya, Ubah Jam',
      exact: true
    });
    for (let attempt = 1; attempt <= (process.env.SPSE_NO_RETRY === '1' ? 1 : 3); attempt++) {
      await button.click();
      const closed = await modal.waitFor({
        state: 'hidden',
        timeout: 5000
      }).then(() => true).catch(() => false);
      if (closed) return;
      await this.page.waitForTimeout(attempt * 500);
    }
    throw new Error('Dialog Ubah Jam Sesi tidak tertutup setelah 3 percobaan.');
  }

  async readNamedSessionClock() {
    const region = this.page.getByRole('region', {
      name: 'Jam Sesi Pelatihan',
      exact: true
    });
    const months = [
      'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
      'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
    ];
    const datePattern = new RegExp(
      `(\\d{1,2}) (${months.join('|')}) (\\d{4})`
    );
    let regionText = '';
    // The region is rendered before its server clock has finished loading.
    // Wait for the actual timestamp rather than parsing the loading skeleton.
    await expect.poll(async () => {
      regionText = await region.innerText();
      return datePattern.test(regionText) && /\d{2}:\d{2}:\d{2}/.test(regionText);
    }, {
      timeout: 20000,
      intervals: [250, 500, 1000]
    }).toBe(true).catch(() => {});
    const dateMatch = datePattern.exec(regionText);
    const timeMatch = /(\d{2}):(\d{2}):(\d{2})/.exec(regionText);
    if (!dateMatch || !timeMatch) return Number.NaN;
    return Date.UTC(
      +dateMatch[3],
      months.indexOf(dateMatch[2]),
      +dateMatch[1],
      +timeMatch[1],
      +timeMatch[2],
      +timeMatch[3]
    );
  }

  async readPackageStageSchedule(packageId, stageName) {
    if (typeof packageId !== 'string' || !packageId.trim()) {
      throw new Error(
        'ID paket pengadaan wajib tersedia untuk membaca jadwal paket.'
      );
    }
    if (typeof stageName !== 'string' || !stageName.trim()) {
      throw new Error('Nama tahap paket wajib tersedia untuk membaca jadwal.');
    }

    const normalizedStageName = stageName.replace(/\s+/g, ' ').trim();
    const baseUrl = new URL(this.page.url()).origin;
    const scheduleUrl = `${baseUrl}/spse/nontender/`
      + `${encodeURIComponent(packageId.trim())}/jadwal`;
    const scheduleTable = this.page.locator(
      'table:has(th:has-text("Tahap")):has(th:has-text("Mulai"))'
    ).first();
    await this.gotoWithServerRecovery(
      scheduleUrl,
      scheduleTable,
      `Jadwal paket ${packageId}`
    );

    let effectiveStageName = normalizedStageName;
    let stageRow = scheduleTable.locator('tr').filter({ hasText: effectiveStageName }).first();
    if (await stageRow.count() === 0) {
      const fiveStageFallbacks = {
        'Pemberian Penjelasan': 'Upload Dokumen Penawaran',
        'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga': 'Evaluasi Penawaran',
        'Pembuktian Kualifikasi': 'Evaluasi Penawaran',
        'Klarifikasi dan Negosiasi Teknis dan Harga': 'Klarifikasi Teknis dan Negosiasi',
        'Penetapan Pemenang': 'Klarifikasi Teknis dan Negosiasi',
        'Pengumuman Pemenang': 'Penandatanganan Kontrak',
        'Surat Penunjukan Penyedia Barang/Jasa': 'Penandatanganan Kontrak',
      };
      if (fiveStageFallbacks[normalizedStageName]) {
        const candidate = scheduleTable.locator('tr').filter({ hasText: fiveStageFallbacks[normalizedStageName] }).first();
        if (await candidate.count() > 0) {
          effectiveStageName = fiveStageFallbacks[normalizedStageName];
          stageRow = candidate;
        }
      }
    }
    await stageRow.waitFor({
      state: 'visible',
      timeout: 15000,
    });
    const cells = stageRow.locator('td');
    if (await cells.count() < 4) {
      throw new Error(
        `Baris jadwal ${effectiveStageName} tidak memiliki kolom yang lengkap.`
      );
    }
    const actualStageName = (await cells.nth(1).innerText())
      .replace(/\s+/g, ' ')
      .trim();
    if (actualStageName !== effectiveStageName) {
      throw new Error(
        `Tahap jadwal tidak cocok. Diharapkan "${effectiveStageName}", `
        + `aktual "${actualStageName || '-'}".`
      );
    }

    const start = await this.readScheduleDateTimeCell(
      cells.nth(2),
      `Waktu mulai ${effectiveStageName}`
    );
    const end = await this.readScheduleDateTimeCell(
      cells.nth(3),
      `Waktu selesai ${effectiveStageName}`
    );
    const sessionTime = deriveSessionTimeWithinStage(start, end);

    await captureGuideStep(this.page, {
      instruction: `Baca jadwal ${normalizedStageName} dari paket yang dipilih`,
      action: 'Validasi',
      target: stageRow,
      expected: `Waktu sesi akan mengikuti rentang ${start}–${end} WIB.`,
    });

    return {
      packageId: packageId.trim(),
      stageName: actualStageName,
      start,
      end,
      sessionTime,
      scheduleUrl,
    };
  }

  async readScheduleDateTimeCell(cell, label) {
    const display = cell.locator('.datetime-display').first();
    let rawValue = '';
    if (await display.count() > 0) {
      rawValue = (await display.getAttribute('data-wib'))
        || await display.innerText();
    }
    if (!rawValue.trim()) {
      rawValue = await cell.innerText();
    }
    const match = rawValue.replace(/\s+/g, ' ').match(
      /(\d{2}-\d{2}-\d{4}\s+\d{2}:\d{2})/
    );
    if (!match) {
      throw new Error(
        `${label} tidak ditemukan pada jadwal paket. Aktual: ${rawValue || '-'}.`
      );
    }
    return match[1];
  }

  async activateForPackageStage(sessionNumber, packageId, stageName) {
    const returnUrl = this.page.url();
    const schedule = await this.readPackageStageSchedule(
      packageId,
      stageName
    );
    const activation = await this.activateAndSetTime(sessionNumber, schedule.sessionTime, {
      stageName: `tahap ${schedule.stageName} paket yang dipilih`,
      returnUrl,
    });
    return {
      ...schedule,
      sessionNumber,
      clockUnavailable: Boolean(activation?.clockUnavailable),
    };
  }
}
