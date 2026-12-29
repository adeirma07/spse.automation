import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { ProviderPaymentCompletionPage } from '../../pom/paket/provider-payment-completion.page.js';
import { captureGuideStep } from '../../utils/guide-capture.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';

test('OAP: penyedia menyetujui pembayaran paket baru', { tag: ['@QA-T1', '@e2e'], }, async ({
  page, spseBaseUrl, providerActor, packageManifest
}, testInfo) => {
  test.skip(process.env.SPSE_OAP_COMPLETION !== 'true', 'Opt-in persetujuan pembayaran OAP.');
  test.setTimeout(600000);
  expect(packageManifest.manifest.oapCompletionSubmission?.persistedStatus.text).toBe('Menunggu');
  expect(packageManifest.manifest.oapSellerApproval, 'Persetujuan yang sudah tercatat tidak boleh dikirim ulang.').toBeFalsy();
  let active = await new ProviderLoginPage(page).login(providerActor, spseBaseUrl);
  const portal = new ProviderPaymentCompletionPage(active);
  active = await portal.openStagingSellerPlatform(providerActor.displayName);
  const contractId = packageManifest.manifest.flow14PaymentEvidence.contractId;
  const notification = await portal.openPackagePaymentNotification(
    packageManifest.manifest.procurementPackageId,
    {
      fallbackIds: [packageManifest.manifest.packageId],
      contractId,
    },
  );
  await expect(
    active.getByText(
      new RegExp(`${packageManifest.manifest.procurementPackageId}|${packageManifest.manifest.packageId}`),
    ).first(),
  ).toBeVisible({ timeout: 30000 });
  expect(new URL(active.url()).pathname).toBe(`/payment/pos-approval/${contractId}`);
  const evidence = {
    notification,
    body: await active.locator('body').innerText(),
    url: new URL(active.url()).origin + new URL(active.url()).pathname,
    links: await active.locator('a[href]').evaluateAll(elements => elements.map(e => ({
      text: e.innerText,
      href: e.href
    }))),
    buttons: await active.getByRole('button').allTextContents(),
  };
  fs.writeFileSync(path.join(path.dirname(packageManifest.manifestPath), 'seller-access-discovery.json'), JSON.stringify(evidence, null, 2));
  await testInfo.attach('seller-access', {
    body: await active.screenshot({ fullPage: true }),
    contentType: 'image/png'
  });
  await captureGuideStep(active, {
    instruction: 'Verifikasi detail pembayaran paket OAP baru pada penyedia',
    action: 'Validasi',
    expected: 'ID paket dan kontrak cocok sebelum persetujuan.'
  });
  const approve = active.getByRole('button', {
    name: 'Menyetujui',
    exact: true
  });
  await approve.click();
  const confirm = active.getByRole('button', {
    name: 'Konfirmasi Pembayaran',
    exact: true
  });
  await expect(confirm).toBeVisible();
  await captureGuideStep(active, {
    instruction: 'Konfirmasi pembayaran simulasi paket OAP oleh penyedia',
    action: 'Klik',
    target: confirm,
    expected: 'Persetujuan dikirim untuk paket yang benar.'
  });
  const responsePromise = active.waitForResponse(r => r.request().method() === 'POST' && new URL(r.url()).hostname === 'seller.eproc.dev' && /decidePaymentOutsideSystem/.test(r.request().postData() || ''), { timeout: 60000 });
  await confirm.click();
  const response = await responsePromise;
  const decision = await response.json();
  expect(response.status()).toBe(200);
  expect(decision.data?.decidePaymentOutsideSystem?.isSuccess).toBe(true);
  updatePackageManifest(packageManifest.manifestPath, {
    oapSellerApproval: {
      notification,
      decision,
      approvedAt: new Date().toISOString()
    }
  });
  await captureGuideStep(active, {
    instruction: 'Persetujuan pembayaran penyedia diterima server',
    action: 'Validasi',
    expected: 'Respons persetujuan isSuccess=true.'
  });
});
