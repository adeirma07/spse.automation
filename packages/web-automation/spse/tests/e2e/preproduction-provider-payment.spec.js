import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPaymentCompletionPage } from '../../pom/paket/provider-payment-completion.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { verifyUploadDownload } from '../../utils/verify-upload-download.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

test('Preproduction: verifikasi notifikasi pembayaran paket baru pada penyedia', { tag: ['@QA-T1', '@e2e'] }, async ({
  page, spseBaseUrl, providerActor, packageManifest,
}) => {
  test.skip(process.env.SPSE_PREPROD_COMPLETION !== 'true', 'Opt-in penyelesaian preproduction.');
  test.setTimeout(600000);
  const { manifest, manifestPath } = packageManifest;
  expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');
  expect(manifest.preproductionCompletionPending?.verifiedAt).toBeTruthy();
  const activePage = await new ProviderLoginPage(page).login(providerActor, spseBaseUrl);
  const portal = new ProviderPaymentCompletionPage(activePage);
  await portal.openSellerPlatform(providerActor.displayName);
  const notification = await portal.openPackagePaymentNotification(manifest.procurementPackageId);
  const seller = portal.page;
  await seller.waitForTimeout(3000);
  const frames = [];
  for (const frame of seller.frames()) {
    const url = new URL(frame.url());
    frames.push({
      url: `${url.origin}${url.pathname}`,
      text: await frame.locator('body').innerText().catch(() => ''),
      controls: await frame.locator('button:visible,input:visible,a:visible').evaluateAll(elements => elements.map(element => ({
        tag: element.tagName,
        id: element.id,
        name: element.name,
        type: element.type,
        text: element.textContent?.trim(),
        role: element.getAttribute('role'),
        placeholder: element.getAttribute('placeholder'),
        checked: element.checked,
        href: element.getAttribute('href'),
      }))).catch(() => []),
    });
  }
  fs.writeFileSync(path.join(path.dirname(manifestPath), 'seller-payment-detail.json'), JSON.stringify({
    notification,
    frames
  }, null, 2));
  await captureGuideStep(seller, {
    instruction: 'Detail notifikasi pembayaran paket baru ditampilkan pada Penyedia056',
    action: 'Validasi',
    expected: `Detail pengajuan terkait paket ${manifest.procurementPackageId} terlihat.`,
  });
  await seller.getByText(manifest.procurementPackageId, { exact: true }).waitFor({ state: 'visible' });
  expect(new URL(seller.url()).pathname).toBe(`/payment/pos-approval/${manifest.flow14PaymentEvidence.contractId}`);
  const document = seller.getByRole('link', {
    name: 'Lihat Dokumen',
    exact: true
  });
  const viewer = new URL(await document.getAttribute('href'), seller.url());
  const documentUrl = new URL(viewer.searchParams.get('url'));
  expect(documentUrl.hostname).toBe('files-preproduction.eproc.dev');
  const documentFile = fs.existsSync(path.resolve('packages/common-module/fixtures/documents/datatest.pdf'))
    ? path.resolve('packages/common-module/fixtures/documents/datatest.pdf')
    : path.resolve('../../packages/common-module/fixtures/documents/datatest.pdf');
  const download = await verifyUploadDownload({
    request: seller.context().request,
    url: documentUrl.href,
    filePath: documentFile,
    label: 'Bukti pembayaran simulasi QA - Penyedia',
  });
  await captureGuideStep(seller, {
    instruction: 'Bukti pembayaran simulasi dapat diunduh dan sesuai file unggahan',
    action: 'Validasi',
    target: document,
    expected: 'HTTP200, ukuran dan SHA256 sama dengan datatest.pdf.',
  });
  const approve = seller.getByRole('button', {
    name: 'Menyetujui',
    exact: true
  });
  await captureGuideStep(seller, {
    instruction: `Penyedia056 menyetujui pengajuan simulasi paket ${manifest.procurementPackageId}`,
    target: approve,
    expected: 'Persetujuan pembayaran simulasi dikirim untuk paket yang benar.',
  });
  await approve.click();
  const confirm = seller.getByRole('button', {
    name: 'Konfirmasi Pembayaran',
    exact: true
  });
  await confirm.waitFor({
    state: 'visible',
    timeout: 30000
  });
  await captureGuideStep(seller, {
    instruction: 'Konfirmasi persetujuan pembayaran simulasi oleh Penyedia056',
    target: confirm,
    expected: 'Pembayaran simulasi dikonfirmasi untuk paket baru.',
  });
  const decisionResponsePromise = seller.waitForResponse(response => (
    response.request().method() === 'POST'
    && new URL(response.url()).hostname === 'seller-preproduction.eproc.dev'
    && /decidePaymentOutsideSystem/.test(response.request().postData() || '')
  ), { timeout: 60000 });
  await confirm.click();
  const decisionResponse = await decisionResponsePromise;
  const decision = await decisionResponse.json();
  expect(decisionResponse.status()).toBe(200);
  expect(decision.data?.decidePaymentOutsideSystem?.isSuccess).toBe(true);
  await seller.waitForTimeout(5000);
  const after = {
    url: seller.url(),
    text: await seller.locator('body').innerText(),
    buttons: await seller.getByRole('button').allTextContents(),
    clickedAt: new Date().toISOString(),
    decision,
  };
  fs.writeFileSync(path.join(path.dirname(manifestPath), 'seller-after-approve.json'), JSON.stringify(after, null, 2));
  updatePackageManifest(manifestPath, {
    preproductionSellerApprovalAttempt: {
      notification,
      download,
      ...after
    }
  });
  await captureGuideStep(seller, {
    instruction: 'Periksa hasil tindakan Menyetujui pada Manajemen Penyedia',
    action: 'Validasi',
    expected: 'Hasil persetujuan atau konfirmasi lanjutan ditampilkan.',
  });
  await seller.goto('https://seller-preproduction.eproc.dev/history-pnbp', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await seller.waitForTimeout(5000);
  const pnbpHistoryText = await seller.locator('body').innerText().catch(() => '');
  const pnbpScreenshotPath = path.join(path.dirname(manifestPath), 'history-pnbp.png');
  await seller.screenshot({
    path: pnbpScreenshotPath,
    fullPage: true,
  });
  fs.writeFileSync(path.join(path.dirname(manifestPath), 'history-pnbp.json'), JSON.stringify({
    url: seller.url(),
    text: pnbpHistoryText,
    capturedAt: new Date().toISOString(),
  }, null, 2));
  updatePackageManifest(manifestPath, {
    preproductionPnbpHistory: {
      url: seller.url(),
      screenshotPath: pnbpScreenshotPath,
      text: pnbpHistoryText,
      capturedAt: new Date().toISOString(),
    },
  });
  await captureGuideStep(seller, {
    instruction: 'Verifikasi Riwayat PNBP pada Manajemen Penyedia Preproduction',
    action: 'Validasi',
    expected: 'Halaman Riwayat PNBP (/history-pnbp) tampil setelah persetujuan pembayaran POS.',
  });
});
