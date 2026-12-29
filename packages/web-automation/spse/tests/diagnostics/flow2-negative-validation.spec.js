import { test, expect } from '../../fixtures/base.fixture.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test.describe('Validasi negatif Flow 2 Kepala UKPBJ', () => {
  test.describe.configure({ mode: 'serial', });
  test('SPSE-F02-006 menolak penerusan tanpa Pokja, Nota Dinas, dan email', {
    tag: ['@QA-T1', '@feature:flow2-negative'],
  }, async ({
    spseBaseUrl,
    userUKPBJ,
    ukpbjApprovalData,
    ukpbjLoginPage,
    ukpbjApprovalPage,
  }, testInfo) => {
    test.setTimeout(300000);
    const { manifest, } = ukpbjApprovalData;

    await ukpbjLoginPage.login(
      userUKPBJ.username,
      userUKPBJ.password,
      spseBaseUrl
    );
    await ukpbjApprovalPage.openPackage(manifest);
    await ukpbjApprovalPage.reviewAndMarkComplete();

    const activePage = ukpbjApprovalPage.getActivePage();
    const saveButton = activePage.getByRole('button', {
      name: /Simpan$/,
    }).first();
    const saveVisible = await saveButton.isVisible({ timeout: 3000, })
      .catch(() => false);
    const initiallyEnabled = saveVisible && await saveButton.isEnabled();
    if (saveVisible && initiallyEnabled) {
      await saveButton.click();
      const confirmation = activePage.getByRole('button', {
        name: /^(OK|Ya|Simpan)$/,
      }).first();
      if (await confirmation.isVisible({ timeout: 2000 }).catch(() => false)) {
        await confirmation.click();
      }
      await activePage.waitForTimeout(1500);
    }

    const mainText = (await activePage.locator('#main, #formTambahPaket')
      .first().innerText()).replace(/\s+/g, ' ');
    const persisted = /Data paket telah tersimpan/i.test(mainText);
    const feedback = await activePage.locator(
      '.alert:visible, .invalid-feedback:visible, .help-block:visible, '
      + '.modal-dialog:visible'
    ).allTextContents().catch(() => []);
    const prerequisiteWarning = activePage.getByText(
      /Silakan pilih Pokja Pemilihan terlebih dahulu/i
    ).first();

    await captureGuideStep(activePage, {
      action: 'Validasi',
      instruction: 'Coba simpan tanpa Pokja, Nota Dinas, dan kirim email',
      target: saveVisible ? saveButton : prerequisiteWarning,
      expected: 'Paket tidak diteruskan ke Pokja.',
    });
    await testInfo.attach('diagnostic', {
      body: JSON.stringify({
        packageId: manifest.packageId,
        saveVisible,
        initiallyEnabled,
        persisted,
        feedback,
        url: activePage.url(),
      }, null, 2),
      contentType: 'application/json',
    });

    expect(persisted, [
      'DEFECT: paket Flow 2 tersimpan tanpa Pokja, Nota Dinas, dan email.',
      `Feedback: ${feedback.join(' | ')}`,
    ].join(' ')).toBe(false);
    await expect(activePage.locator('body')).not.toContainText(
      'Data paket telah tersimpan'
    );
  });

  test('SPSE-F02-007 menolak penerusan tanpa Nota Dinas dan email', {
    tag: ['@QA-T1', '@feature:flow2-negative'],
  }, async ({
    spseBaseUrl,
    userUKPBJ,
    ukpbjApprovalData,
    ukpbjLoginPage,
    ukpbjApprovalPage,
  }, testInfo) => {
    test.setTimeout(300000);
    const { manifest, pokja, } = ukpbjApprovalData;
    await ukpbjLoginPage.login(
      userUKPBJ.username,
      userUKPBJ.password,
      spseBaseUrl
    );
    await ukpbjApprovalPage.openPackage(manifest);
    await ukpbjApprovalPage.reviewAndMarkComplete();
    const activePage = ukpbjApprovalPage.getActivePage();

    const choosePokja = activePage.getByRole('link', {
      name: /Pilih Pokja Pemilihan/,
    }).or(activePage.getByRole('button', {
      name: /Pilih Pokja Pemilihan/,
    })).first();
    if (await choosePokja.isVisible({ timeout: 5000, }).catch(() => false)) {
      await choosePokja.click();
      const rows = activePage.locator('table tbody tr').filter({
        has: activePage.getByRole('link', { name: 'Pilih', exact: true, }),
      });
      const target = pokja?.name
        ? rows.filter({ hasText: pokja.name, }).first()
        : rows.nth(Math.max(0, Number(pokja?.index || 1) - 1));
      await target.getByRole('link', { name: 'Pilih', exact: true, }).click();
      await activePage.waitForLoadState('domcontentloaded').catch(() => null);
    }

    const saveButton = activePage.getByRole('button', {
      name: /Simpan$/,
    }).first();
    const saveVisible = await saveButton.isVisible({ timeout: 3000, })
      .catch(() => false);
    const saveEnabled = saveVisible && await saveButton.isEnabled();
    const mainText = (await activePage.locator('#main, #formTambahPaket')
      .first().innerText()).replace(/\s+/g, ' ');

    await captureGuideStep(activePage, {
      action: 'Validasi',
      instruction: 'Periksa penerusan setelah Pokja dipilih tanpa Nota Dinas dan email',
      target: saveVisible
        ? saveButton
        : activePage.locator('#main, #formTambahPaket').first(),
      expected: 'Paket belum dapat diteruskan.',
    });
    await testInfo.attach('diagnostic', {
      body: JSON.stringify({ saveVisible, saveEnabled, mainText, }, null, 2),
      contentType: 'application/json',
    });

    expect(saveEnabled, 'DEFECT: Simpan aktif tanpa Nota Dinas dan email.').toBe(false);
    expect(mainText).not.toMatch(/Data paket telah tersimpan/i);
  });

  test('SPSE-F02-008 menolak penerusan sebelum email dikirim', {
    tag: ['@QA-T1', '@feature:flow2-negative'],
  }, async ({
    spseBaseUrl,
    userUKPBJ,
    ukpbjApprovalData,
    ukpbjLoginPage,
    ukpbjApprovalPage,
  }, testInfo) => {
    test.setTimeout(300000);
    const { manifest, documents, } = ukpbjApprovalData;
    await ukpbjLoginPage.login(
      userUKPBJ.username,
      userUKPBJ.password,
      spseBaseUrl
    );
    await ukpbjApprovalPage.openPackage(manifest);
    await ukpbjApprovalPage.reviewAndMarkComplete();
    let activePage = ukpbjApprovalPage.getActivePage();
    await ukpbjApprovalPage.uploadSignedFile({
      page: activePage,
      packageId: manifest.packageId,
      absPath: documents.assignment,
      saveUrl: `${new URL(activePage.url()).origin}`
        + `/spse/paketnontender/${manifest.packageId}/uploadAttachment`,
      extraForm: { step: 3, },
    });
    await activePage.reload({ waitUntil: 'domcontentloaded', });
    activePage = ukpbjApprovalPage.getActivePage();
    const saveButton = activePage.getByRole('button', {
      name: /Simpan$/,
    }).first();
    const saveVisible = await saveButton.isVisible({ timeout: 3000, })
      .catch(() => false);
    const saveEnabled = saveVisible && await saveButton.isEnabled();
    const mainText = (await activePage.locator('#main, #formTambahPaket')
      .first().innerText()).replace(/\s+/g, ' ');

    await captureGuideStep(activePage, {
      action: 'Validasi',
      instruction: 'Periksa penerusan setelah Pokja dan Nota Dinas terisi tetapi email belum dikirim',
      target: saveVisible
        ? saveButton
        : activePage.locator('#main, #formTambahPaket').first(),
      expected: 'Paket belum dapat diteruskan sebelum email dikirim.',
    });
    await testInfo.attach('diagnostic', {
      body: JSON.stringify({ saveVisible, saveEnabled, mainText, }, null, 2),
      contentType: 'application/json',
    });

    expect(saveEnabled, 'DEFECT: Simpan aktif sebelum email dikirim.').toBe(false);
    expect(mainText).not.toMatch(/Data paket telah tersimpan/i);
  });
});
