import { test, expect } from '../../fixtures/base.fixture.js';
import crypto from 'crypto';
import {
  PACKAGE_STATUS,
  transitionPackageManifest,
} from '../../utils/package-manifest.js';
import { runOptionalPostalEmailValidation } from '../../utils/postal-email-validator.js';

test.describe('Flow 2 Dinas Kesehatan Pengadaan Barang Penunjukan Langsung', () => {
  test('Kepala UKPBJ meneruskan paket barang kepada Pokja', { tag: ['@QA-T1', '@feature:health-goods', '@e2e'], }, async ({
    page,
    spseBaseUrl,
    userUKPBJ,
    ukpbjApprovalData,
    ukpbjLoginPage,
    ukpbjApprovalPage,
    healthGoodsDirectAppointmentData: data,
  }) => {
    test.setTimeout(300000);
    const {
      manifest, manifestPath, pokja, documents,
    } = ukpbjApprovalData;
    expect(manifest.flowName).toBe(
      `Flow 1 Dinas Kesehatan ${data.selection.jenisPengadaanLabel} ${data.selection.metodeLabel}`
    );
    expect(manifest.rupPagu).toBeGreaterThan(data.selection.minimumPagu);
    const expectedFinancials = { hps: data.package.kbkiItems.reduce((total, item) => total + Number(item.harga), 0), };
    if (process.env.SPSE_RUP_EXACT_PAGU) {
      expectedFinancials.rupPagu = Number(process.env.SPSE_RUP_EXACT_PAGU);
    }
    expect(manifest).toMatchObject(expectedFinancials);

    await ukpbjLoginPage.login(
      userUKPBJ.username,
      userUKPBJ.password,
      spseBaseUrl
    );
    if (manifest.status === PACKAGE_STATUS.SENT_TO_POKJA) {
      // A checkpoint permits verification only; never resend a notification.
      const evidence = await ukpbjApprovalPage.verifyForwardedPackage({
        manifest,
        pokja,
        documentPath: documents.assignment,
      });
      transitionPackageManifest(manifestPath, {
        from: manifest.status,
        to: manifest.status,
        expectedRevision: manifest.revision,
        actor: 'Kepala UKPBJ',
        reason: 'Resume read-only: penugasan diverifikasi ulang tanpa kirim email.',
        updates: { flow2Evidence: evidence },
      });
      return;
    }
    await ukpbjApprovalPage.openPackage(manifest);
    await expect(page.locator('main, #formTambahPaket').first()).toContainText(
      manifest.packageName
    );
    await ukpbjApprovalPage.reviewAndMarkComplete();
    await ukpbjApprovalPage.selectPokjaAndUpload({
      pokja,
      documentPath: documents.assignment,
    });
    await ukpbjApprovalPage.sendNotificationAndSave();
    await expect(page.locator('main, #main').first()).toContainText(
      process.env.SPSE_UI_MODE === 'new' ? 'Sudah dikirim' : 'Data paket telah tersimpan'
    );
    const evidence = await ukpbjApprovalPage.verifyForwardedPackage({
      manifest,
      pokja,
      documentPath: documents.assignment,
    });
    const notificationFingerprint = crypto.createHash('sha256').update([
      manifest.packageId,
      evidence.pokja,
      evidence.documentSha256,
    ].join(':')).digest('hex');
    transitionPackageManifest(manifestPath, {
      from: PACKAGE_STATUS.SENT_TO_UKPBJ,
      to: PACKAGE_STATUS.SENT_TO_POKJA,
      expectedRevision: manifest.revision,
      actor: 'Kepala UKPBJ',
      reason: 'Paket, Pokja, email, dan dokumen penugasan tervalidasi ulang.',
      updates: {
        approvedBy: 'Kepala UKPBJ',
        approvedAt: new Date().toISOString(),
        flow2Evidence: evidence,
        flow2NotificationFingerprint: notificationFingerprint,
      },
    });
    await runOptionalPostalEmailValidation({
      manifestPath,
      stages: ['flow2'],
      fallbackPpkUsername: manifest.ppkUsername || process.env.SPSE_PPK_USERNAME || null,
    });
  });
});
