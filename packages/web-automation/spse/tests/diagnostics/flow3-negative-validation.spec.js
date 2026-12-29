import { test, expect } from '../../fixtures/base.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test.describe('Validasi negatif Flow 3 Pokja', () => {
  test('SPSE-F03-014 validasi urutan dan rentang sembilan jadwal', { tag: ['@QA-T1', '@feature:flow3-schedule-negative'], }, async ({
    browser, spseBaseUrl, pokjaApprovalData,
  }, testInfo) => {
    test.setTimeout(600000);
    const {
      manifest, members, schedule,
    } = pokjaApprovalData;
    const context = await browser.newContext();
    try {
      const initialPage = await context.newPage();
      const loginPage = new PokjaLoginPage(initialPage);
      const activePage = await loginPage.login(members[0], spseBaseUrl);
      const approvalPage = new PokjaApprovalPage(activePage);
      await approvalPage.openAssignedPackage(manifest);
      await approvalPage.configureSchedule(schedule);
      const scheduleLink = activePage.locator(
        '#main tr:has(th:has-text("Jadwal Paket")) a'
      ).first();
      await scheduleLink.click();
      const scheduleUrl = activePage.url();
      const baseDate = await approvalPage.getDefaultTrainingSessionDate();
      const firstStageDate = approvalPage.addDays(
        baseDate,
        schedule.firstDayOffset
      );
      const original = [];
      const stageNames = [];
      for (let index = 0; index < schedule.stageCount; index++) {
        stageNames.push(await approvalPage.readScheduleStageName(index));
        original.push({
          start: await activePage.locator(`#mulai${index}`).inputValue(),
          end: await activePage.locator(`#akhir${index}`).inputValue(),
        });
      }
      const determination = stageNames.findIndex(name => name === 'Penetapan Pemenang');
      const announcement = stageNames.findIndex(name => name === 'Pengumuman Pemenang');
      expect(determination).toBeGreaterThanOrEqual(0);
      expect(announcement).toBeGreaterThanOrEqual(0);
      const sameTimeStages = [
        'Pembukaan Dokumen Penawaran',
        'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
        'Pembuktian Kualifikasi',
        'Klarifikasi dan Negosiasi Teknis dan Harga',
        'Penetapan Pemenang',
      ];
      await testInfo.attach('schedule-stage-coverage', {
        body: JSON.stringify({
          stageNames,
          unavailableStages: sameTimeStages.filter(name => !stageNames.includes(name))
        }),
        contentType: 'application/json',
      });

      const cases = [
        {
          id: 'start-equals-end',
          apply: async () => {
            await approvalPage.setDateTime(
              activePage.locator('#mulai0'),
              firstStageDate,
              8
            );
            await approvalPage.setDateTime(
              activePage.locator('#akhir0'),
              firstStageDate,
              8
            );
          },
        },
        {
          id: 'start-after-end',
          apply: async () => {
            await approvalPage.setDateTime(
              activePage.locator('#mulai0'),
              firstStageDate,
              17
            );
            await approvalPage.setDateTime(
              activePage.locator('#akhir0'),
              firstStageDate,
              16
            );
          },
        },
        {
          id: 'all-stages-equal',
          apply: async () => {
            for (let index = 0; index < schedule.stageCount; index++) {
              await approvalPage.setDateTime(
                activePage.locator(`#mulai${index}`),
                firstStageDate,
                8
              );
              await approvalPage.setDateTime(
                activePage.locator(`#akhir${index}`),
                firstStageDate,
                8
              );
            }
          },
        },
        {
          id: 'shared-stage-ranges-accepted',
          expectedPersisted: true,
          apply: async () => {
            const sharedDate = approvalPage.addDays(firstStageDate, determination);
            for (let index = 0; index < stageNames.length; index++) {
              if (!sameTimeStages.includes(stageNames[index])) continue;
              await approvalPage.setDateTime(activePage.locator(`#mulai${index}`), sharedDate, 8);
              await approvalPage.setDateTime(activePage.locator(`#akhir${index}`), sharedDate, 16);
            }
          },
        },
        ...[15, 16, 17].map(hour => ({
          id: `announcement-start-${hour}-determination-end-16`,
          expectedPersisted: hour > 16,
          apply: async () => {
            const date = approvalPage.addDays(firstStageDate, determination);
            await approvalPage.setDateTime(activePage.locator(`#mulai${announcement}`), date, hour);
            await approvalPage.setDateTime(activePage.locator(`#akhir${announcement}`), date, 18);
          },
        })),
      ];
      const results = [];
      for (const scenario of cases) {
        try {
          await activePage.goto(scheduleUrl, { waitUntil: 'domcontentloaded', });
          await scenario.apply();
          const attempted = [];
          for (let index = 0; index < schedule.stageCount; index++) {
            attempted.push({
              start: await activePage.locator(`#mulai${index}`).inputValue(),
              end: await activePage.locator(`#akhir${index}`).inputValue(),
            });
          }
          let completedRequest;
          const onFinished = request => {
            if (request.method() === 'POST'
              && new URL(request.url()).origin === new URL(scheduleUrl).origin) {
              completedRequest = request;
            }
          };
          activePage.on('requestfinished', onFinished);
          try {
            await activePage.getByRole('button', { name: /Simpan/ }).first().click();
            await expect.poll(async () => Boolean(completedRequest)
              || await activePage.locator(
                '.invalid-feedback:visible, .alert-danger:visible, label.error:visible'
              ).count() > 0, { timeout: 30000 }).toBe(true);
            if (completedRequest) {
              const response = await completedRequest.response();
              if (!response || response.status() >= 500) {
                throw new Error('Server error bukan bukti validasi bisnis.');
              }
            }
          } finally {
            activePage.off('requestfinished', onFinished);
          }
          const feedback = await activePage.locator(
            '.alert:visible, .invalid-feedback:visible, .help-block:visible, '
          + '.modal-dialog:visible'
          ).allTextContents().catch(() => []);
          await activePage.goto(scheduleUrl, { waitUntil: 'domcontentloaded', });
          const persisted = [];
          for (let index = 0; index < schedule.stageCount; index++) {
            persisted.push({
              start: await activePage.locator(`#mulai${index}`).inputValue(),
              end: await activePage.locator(`#akhir${index}`).inputValue(),
            });
          }
          const invalidPersisted = JSON.stringify(persisted)
          === JSON.stringify(attempted);
          const expectedPersisted = scenario.expectedPersisted === true;
          const passed = expectedPersisted ? invalidPersisted
            : JSON.stringify(persisted) === JSON.stringify(original);
          await captureGuideStep(activePage, {
            action: 'Validasi',
            instruction: `Periksa hasil edge case jadwal: ${scenario.id}`,
            target: activePage.locator('#main').first(),
            expected: expectedPersisted
              ? 'Jadwal yang diizinkan AC tersimpan setelah reload.'
              : 'Jadwal invalid ditolak tanpa mengubah nilai tersimpan.',
          });
          results.push({
            id: scenario.id,
            invalidPersisted,
            expectedPersisted,
            passed,
            feedback,
            attempted,
            persisted,
          });

        } finally {
          // Restore the exact snapshot even when submit/readback/evidence fails.
          await activePage.goto(scheduleUrl, { waitUntil: 'domcontentloaded' });
          for (let index = 0; index < original.length; index++) {
            for (const [prefix, value] of [
              ['mulai', original[index].start], ['akhir', original[index].end],
            ]) {
              const input = activePage.locator(`#${prefix}${index}`);
              await approvalPage.setDateTimeValue(input, value);
            }
          }
          await activePage.getByRole('button', { name: /Simpan/ }).first().click();
          await activePage.getByText('Data jadwal Non Tender telah tersimpan', { exact: false, }).waitFor({
            state: 'visible',
            timeout: 30000
          });
          await activePage.goto(scheduleUrl, { waitUntil: 'domcontentloaded' });
          for (let index = 0; index < original.length; index++) {
            await expect(activePage.locator(`#mulai${index}`)).toHaveValue(original[index].start);
            await expect(activePage.locator(`#akhir${index}`)).toHaveValue(original[index].end);
          }
        }
      }

      await activePage.goto(scheduleUrl, { waitUntil: 'domcontentloaded', });
      const restored = [];
      const expectedRestored = [];
      for (let index = 0; index < schedule.stageCount; index++) {
        const validDate = approvalPage.addDays(
          baseDate,
          schedule.firstDayOffset + index
        );
        expectedRestored.push({
          start: approvalPage.formatDateTime(validDate, schedule.startHour),
          end: approvalPage.formatDateTime(validDate, schedule.endHour),
        });
        restored.push({
          start: await activePage.locator(`#mulai${index}`).inputValue(),
          end: await activePage.locator(`#akhir${index}`).inputValue(),
        });
      }
      await testInfo.attach('schedule-restoration', {
        body: JSON.stringify({
          expectedRestored,
          restored,
        }, null, 2),
        contentType: 'application/json',
      });
      expect(restored, 'Cleanup gagal memulihkan jadwal valid setelah diagnostic')
        .toEqual(expectedRestored);

      await captureGuideStep(activePage, {
        action: 'Validasi',
        instruction: 'Periksa hasil validasi seluruh edge case jadwal',
        target: activePage.locator('#main').first(),
        expected: 'Tidak ada rentang atau urutan jadwal invalid yang tersimpan.',
      });
      await testInfo.attach('schedule-validation-results', {
        body: JSON.stringify(results, null, 2),
        contentType: 'application/json',
      });
      expect(
        results.filter(({ passed, }) => !passed),
        `DEFECT jadwal: ${JSON.stringify(results, null, 2)}`
      ).toHaveLength(0);
    } finally {
      await context.close();
    }
  });

  test('SPSE-F03-003 tiga persetujuan tersimpan pada halaman paket', { tag: ['@QA-T1', '@feature:flow3-persistence'], }, async ({
    browser, spseBaseUrl, pokjaApprovalData,
  }, testInfo) => {
    test.setTimeout(300000);
    const { manifest, members, } = pokjaApprovalData;
    const context = await browser.newContext();
    try {
      const initialPage = await context.newPage();
      const loginPage = new PokjaLoginPage(initialPage);
      const activePage = await loginPage.login(members[0], spseBaseUrl);
      const approvalPage = new PokjaApprovalPage(activePage);
      await approvalPage.openAssignedPackage(manifest);

      const statusTable = activePage.getByText(
        'Status Persetujuan',
        { exact: true, }
      ).locator('xpath=following::table[1]');
      const statusRows = statusTable.locator('tr');
      const rowTexts = await statusRows.allTextContents();
      const approvedRows = rowTexts.filter((text) => (
        /\d{1,2}\s+\p{L}+\s+\d{4}/u.test(text.replace(/\s+/g, ' '))
      ));
      await captureGuideStep(activePage, {
        action: 'Validasi',
        instruction: 'Verifikasi tiga persetujuan Pokja tersimpan setelah login ulang',
        target: statusTable,
        expected: 'Ketiga anggota memiliki status dan tanggal persetujuan.',
      });
      await testInfo.attach('approval-rows', {
        body: JSON.stringify({
          approvedRows,
          rowTexts,
        }, null, 2),
        contentType: 'application/json',
      });
      expect(approvedRows).toHaveLength(3);
    } finally {
      await context.close();
    }
  });

  test('SPSE-F03-010 anggota kedua tidak dapat menyetujui sebelum anggota pertama', { tag: ['@QA-T1', '@feature:flow3-negative'], }, async ({
    browser, spseBaseUrl, pokjaApprovalData,
  }, testInfo) => {
    test.setTimeout(600000);
    const { manifest, members, } = pokjaApprovalData;

    const setupContext = await browser.newContext();
    try {
      const initialPage = await setupContext.newPage();
      const loginPage = new PokjaLoginPage(initialPage);
      const activePage = await loginPage.login(members[0], spseBaseUrl);
      const approvalPage = new PokjaApprovalPage(activePage);
      await approvalPage.openAssignedPackage(manifest);
      await approvalPage.configurePackage(pokjaApprovalData);
      // Intentionally do not approve member 1.
    } finally {
      await setupContext.close();
    }

    const memberTwoContext = await browser.newContext();
    try {
      const initialPage = await memberTwoContext.newPage();
      const loginPage = new PokjaLoginPage(initialPage);
      const activePage = await loginPage.login(members[1], spseBaseUrl);
      const approvalPage = new PokjaApprovalPage(activePage);
      await approvalPage.openAssignedPackage(manifest);

      let approvalError = null;
      try {
        await approvalPage.approveIntegrityPact();
      } catch (error) {
        approvalError = error;
      }
      const agreementVisible = await activePage.locator('#form-persetujuan')
        .isVisible().catch(() => false);

      await captureGuideStep(activePage, {
        action: 'Validasi',
        instruction: 'Periksa persetujuan Pokja 2 sebelum Pokja 1 menyetujui',
        target: activePage.locator('#main').first(),
        expected: 'Pakta Integritas tidak dapat disetujui di luar urutan.',
      });
      await testInfo.attach('diagnostic', {
        body: JSON.stringify({
          packageId: manifest.packageId,
          agreementVisible,
          approvalError: approvalError?.message,
          url: activePage.url(),
        }, null, 2),
        contentType: 'application/json',
      });

      expect(
        approvalError,
        'DEFECT: Pokja 2 dapat menyetujui sebelum Pokja 1.'
      ).not.toBeNull();
    } finally {
      await memberTwoContext.close();
    }
  });
});
