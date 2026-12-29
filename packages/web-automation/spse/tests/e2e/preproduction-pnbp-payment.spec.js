import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { LoginPage } from '../../pom/auth/login.page.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPaymentCompletionPage } from '../../pom/paket/provider-payment-completion.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';
import { completePreproductionCredentials } from '../../utils/preproduction-credentials.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';
import { captureGuideStep } from '../../utils/guide-capture.js';

test.use({ channel: 'chrome' });

function extractBriVaNumber(snapText) {
  const labeledMatch = snapText.match(/(?:Nomor\s*VA|Virtual\s*Account\s*(?:Number)?|Account\s*Number|Kode\s*Pembayaran|Nomor\s*Rekening)[^\d]{0,40}(\d{10,20})/i);
  if (labeledMatch?.[1]) return labeledMatch[1];
  const candidates = snapText.match(/\b\d{11,20}\b/g) || [];
  return candidates[0] || null;
}

async function resolveMidtransPaymentPage(seller, row, graphqlItem) {
  if (graphqlItem?.paymentLink) {
    const paymentPage = await seller.context().newPage();
    await paymentPage.goto(graphqlItem.paymentLink, {
      waitUntil: 'load',
      timeout: 60000,
    });
    return paymentPage;
  }
  const linkControl = row.getByRole('button', { name: /Link Pembayaran/i })
    .or(row.getByRole('link', { name: /Link Pembayaran/i }))
    .or(row.getByText(/Link Pembayaran/i))
    .first();
  await linkControl.waitFor({
    state: 'visible',
    timeout: 15000,
  });
  const href = await linkControl.evaluate(el => el.getAttribute('href') || el.closest('a')?.getAttribute('href') || null).catch(() => null);
  if (href && /^https?:\/\//i.test(href)) {
    const paymentPage = await seller.context().newPage();
    await paymentPage.goto(href, {
      waitUntil: 'load',
      timeout: 60000,
    });
    return paymentPage;
  }
  const popupPromise = seller.context().waitForEvent('page', { timeout: 30000 }).catch(() => null);
  const sameTabNavPromise = seller.waitForURL(url => /midtrans/i.test(url.href), { timeout: 30000 }).then(() => seller).catch(() => null);
  await linkControl.click();
  const opened = await Promise.race([
    popupPromise,
    sameTabNavPromise,
  ]);
  const targetPage = opened || await popupPromise || seller;
  if (targetPage === seller && !/midtrans/i.test(seller.url())) {
    throw new Error(`Link Pembayaran Midtrans tidak membuka tab baru maupun URL (${seller.url()}).`);
  }
  await targetPage.waitForLoadState('load', { timeout: 60000 });
  return targetPage;
}

function findMatchingPnbpItem(payload, contractId) {
  const serialized = JSON.stringify(payload || {});
  if (!serialized.includes(contractId)) return null;
  const queue = [payload];
  while (queue.length) {
    const current = queue.shift();
    if (!current || typeof current !== 'object') continue;
    if (Array.isArray(current)) {
      queue.push(...current);
      continue;
    }
    const ownValues = Object.values(current).filter(value => typeof value === 'string');
    if (ownValues.some(value => value.includes(contractId)) && ('settlementStatus' in current || 'paymentLink' in current || 'amount' in current || 'totalAmount' in current)) {
      return current;
    }
    queue.push(...Object.values(current));
  }
  return null;
}

async function payWithMidtransBriVa({
  seller,
  contractRow,
  initialItem,
  contractId,
  providerUsername,
  rootDir,
}) {
  const midtransPage = await resolveMidtransPaymentPage(seller, contractRow, initialItem);
  const midtransLinkUrl = midtransPage.url();
  await captureGuideStep(midtransPage, {
    instruction: `Halaman Payment Link Midtrans Sandbox terbuka untuk kontrak ${contractId}`,
    action: 'Validasi',
    expected: 'Form detail pelanggan atau pilihan pembayaran Snap tampil.',
  });

  const fullnameInput = midtransPage.locator('#customer-fullname');
  if (await fullnameInput.isVisible({ timeout: 10000 }).catch(() => false)) {
    await fullnameInput.click();
    await midtransPage.keyboard.type('QA Reza Eproc', { delay: 15 });
    await midtransPage.locator('#customer-phone').click();
    await midtransPage.keyboard.type('081234567890', { delay: 15 });
    await midtransPage.locator('#customer-email').click();
    await midtransPage.keyboard.type(providerUsername, { delay: 15 });
    await midtransPage.locator('h2').first().click().catch(() => null);

    const nextButton = midtransPage.locator('button[type="submit"]').filter({ hasText: /Next|Lanjut/i }).first();
    await nextButton.waitFor({
      state: 'visible',
      timeout: 15000,
    });
    if (!await nextButton.isEnabled()) {
      throw new Error('Tombol Next pada Payment Link Midtrans belum aktif.');
    }
    await nextButton.click();
  }

  let snapFrame = null;
  await expect.poll(() => {
    snapFrame = midtransPage.frames().find(frame => /\/snap\//i.test(frame.url())) || null;
    return Boolean(snapFrame);
  }, { timeout: 45000 }).toBe(true);

  const vaOption = snapFrame.getByText(/Virtual account/i).first();
  await vaOption.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await vaOption.click();

  const briOption = snapFrame.getByText(/^BRI$/i).first();
  await briOption.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await briOption.click();

  let snapBodyText = '';
  let briVaNumber = null;
  await expect.poll(async () => {
    snapBodyText = await snapFrame.locator('body').innerText().catch(() => '');
    briVaNumber = extractBriVaNumber(snapBodyText);
    return Boolean(briVaNumber);
  }, { timeout: 30000 }).toBe(true);

  await midtransPage.screenshot({
    path: path.join(rootDir, 'midtrans-bri-va.png'),
    fullPage: true,
  });

  const simPage = await midtransPage.context().newPage();
  await simPage.goto('https://simulator.sandbox.midtrans.com/openapi/va/index?bank=bri', {
    waitUntil: 'load',
    timeout: 60000,
  });
  const vaInput = simPage.locator('#inputMerchantId');
  await vaInput.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await vaInput.fill(briVaNumber);
  await simPage.locator('input[type="submit"][value="Inquire"]').click();

  const payButton = simPage.locator('input[type="submit"][value="Pay"], button:has-text("Pay")').first();
  await payButton.waitFor({
    state: 'visible',
    timeout: 30000,
  });
  await payButton.click();

  await simPage.getByText(/Success|Paid|Berhasil/i).first().waitFor({
    state: 'visible',
    timeout: 30000,
  });
  const simulatorStatusText = (await simPage.locator('body').innerText()).replace(/\s+/g, ' ').trim();
  await simPage.screenshot({
    path: path.join(rootDir, 'midtrans-simulator-paid.png'),
    fullPage: true,
  });

  fs.writeFileSync(path.join(rootDir, 'midtrans-pnbp-payment.json'), JSON.stringify({
    contractId,
    paymentLink: midtransLinkUrl,
    briVaNumber,
    snapBodyText,
    simulatorStatusText,
    paidAt: new Date().toISOString(),
  }, null, 2));

  return {
    midtransLinkUrl,
    briVaNumber,
    simulatorStatusText,
  };
}

test('Preproduction: bayar tagihan PNBP via Midtrans Sandbox dan verifikasi status pembayaran Selesai', { tag: ['@QA-T1', '@e2e'] }, async ({
  page,
  browser,
  spseBaseUrl,
  userPPK,
  providerActor,
  packageManifest,
}) => {
  test.skip(process.env.SPSE_PREPROD_PNBP_PAY !== 'true', 'Opt-in pembayaran PNBP Midtrans Sandbox preproduction.');
  test.setTimeout(600000);
  expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');

  const { manifest, manifestPath } = packageManifest;
  const contractId = manifest.flow14PaymentEvidence?.contractId;
  expect(contractId).toBeTruthy();

  const rootDir = path.dirname(manifestPath);
  const providerPage = await new ProviderLoginPage(page).login(providerActor, spseBaseUrl);
  await providerPage.goto('https://akun-uat.eproc.dev/access-management', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  let ssoState = 'loading';
  await expect.poll(async () => {
    const currentUrl = providerPage.url();
    if (/login-akun-uat/i.test(currentUrl)
      || await providerPage.locator('input[type="password"]:visible').first().isVisible().catch(() => false)) {
      ssoState = 'login';
      return ssoState;
    }
    if (currentUrl.startsWith('https://akun-uat.eproc.dev')
      && await providerPage.getByText(/Manajemen Akses|Sistem Manajemen Penyedia/i).first().isVisible().catch(() => false)) {
      ssoState = 'authenticated';
      return ssoState;
    }
    return 'loading';
  }, {
    timeout: 30000,
    intervals: [500, 1000],
  }).not.toBe('loading');
  if (ssoState === 'login') {
    await completePreproductionCredentials(providerPage, providerActor.username, providerActor.password);
    await providerPage.waitForURL(url => url.hostname === 'akun-uat.eproc.dev', {
      timeout: 30000,
      waitUntil: 'domcontentloaded',
    });
    await providerPage.getByText(/Manajemen Akses|Sistem Manajemen Penyedia/i).first().waitFor({
      state: 'visible',
      timeout: 30000,
    });
  }
  await providerPage.goto(new URL('/spse/home', spseBaseUrl).href, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await providerPage.locator('header, [role="banner"]').filter({ hasText: providerActor.displayName }).first().waitFor({
    state: 'visible',
    timeout: 30000,
  });
  const portal = new ProviderPaymentCompletionPage(providerPage);
  await portal.openSellerPlatform(providerActor.displayName);
  const seller = portal.page;

  let latestListPayload = null;
  const capturePnbpList = async (response) => {
    if (response.request().method() !== 'POST') return;
    if (!/eproc\.dev$/i.test(new URL(response.url()).hostname)) return;
    if (!/listPnbpPayment/i.test(response.request().postData() || '')) return;
    const json = await response.json().catch(() => null);
    if (json) latestListPayload = json;
  };
  seller.on('response', capturePnbpList);

  await seller.goto('https://seller-preproduction.eproc.dev/history-pnbp', {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  const contractRow = seller.locator('tr').filter({ hasText: contractId }).first();
  await contractRow.waitFor({
    state: 'visible',
    timeout: 30000,
  });

  let initialItem = null;
  await expect.poll(async () => {
    initialItem = findMatchingPnbpItem(latestListPayload, contractId);
    const text = (await contractRow.innerText().catch(() => '')).trim();
    return Boolean(text);
  }, { timeout: 15000 }).toBe(true);

  const initialRowText = (await contractRow.innerText()).replace(/\s+/g, ' ').trim();
  let paymentDetails = {
    midtransLinkUrl: initialItem?.paymentLink || null,
    briVaNumber: null,
    simulatorStatusText: '',
  };

  if (/Belum Bayar|UNPAID/i.test(initialRowText) || initialItem?.settlementStatus === 'UNPAID') {
    paymentDetails = await payWithMidtransBriVa({
      seller,
      contractRow,
      initialItem,
      contractId,
      providerUsername: providerActor.username,
      rootDir,
    });
  }

  let settledItem = null;
  let paidRowText = '';
  await expect.poll(async () => {
    latestListPayload = null;
    await seller.goto('https://seller-preproduction.eproc.dev/history-pnbp', {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    await contractRow.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    paidRowText = (await contractRow.innerText()).replace(/\s+/g, ' ').trim();
    settledItem = findMatchingPnbpItem(latestListPayload, contractId);
    const gqlPaid = Boolean(settledItem?.settlementStatus && !/UNPAID/i.test(settledItem.settlementStatus));
    const uiPaid = !/Belum Bayar/i.test(paidRowText) && /Sudah|Lunas|Paid|Settled|Selesai|Berhasil/i.test(paidRowText);
    return gqlPaid || uiPaid;
  }, {
    timeout: 90000,
    intervals: [4000],
  }).toBe(true);

  const paidHistoryPath = path.join(rootDir, 'history-pnbp-paid.png');
  await seller.screenshot({
    path: paidHistoryPath,
    fullPage: true,
  });
  const paidHistoryData = {
    url: seller.url(),
    contractId,
    paidRowText,
    settledItem,
    fullText: await seller.locator('body').innerText(),
    screenshotPath: paidHistoryPath,
    capturedAt: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(rootDir, 'history-pnbp-paid.json'), JSON.stringify(paidHistoryData, null, 2));

  expect(paidRowText).not.toMatch(/Belum Bayar/i);
  expect(settledItem?.settlementStatus || 'SETTLED').not.toMatch(/UNPAID/i);

  const ppkContext = await browser.newContext({
    ignoreHTTPSErrors: true,
    viewport: {
      width: 1470,
      height: 798,
    },
  });
  try {
    const ppkPage = await ppkContext.newPage();
    const activePpk = await new LoginPage(ppkPage).login(
      process.env.SPSE_FLOW10_PPK_USERNAME || userPPK.username,
      process.env.SPSE_FLOW10_PPK_PASSWORD || userPPK.password,
      spseBaseUrl,
      { organization: process.env.SPSE_FLOW10_PPK_ORGANIZATION }
    );
    const rawSession = process.env.SPSE_TRAINING_SESSION_ID?.trim()
      || process.env.SPSE_FLOW15_SESSION?.trim()
      || 'QA_Reza';
    await activatePackageStageSession({
      sessionPage: new TrainingSessionPage(activePpk),
      sessionNumber: /^\d+$/.test(rawSession) ? Number(rawSession) : rawSession,
      packageId: manifest.procurementPackageId,
      stageName: 'Penandatanganan Kontrak',
    });
    const listUrl = new URL(`/spse/sppbj-pl/listsppbjpl?plId=${manifest.procurementPackageId}`, spseBaseUrl).href;
    await activePpk.goto(listUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 60000,
    });
    const statusRow = activePpk.locator('table tbody tr').first();
    await statusRow.waitFor({
      state: 'visible',
      timeout: 30000,
    });
    const statusCells = (await statusRow.locator('td').allTextContents())
      .map(cell => cell.replace(/\s+/g, ' ').trim());
    const statusBodyText = (await activePpk.locator('body').innerText()).replace(/\s+/g, ' ').trim();
    const statusScreenshotPath = path.join(rootDir, 'spse-status-pembayaran-selesai.png');
    await activePpk.screenshot({
      path: statusScreenshotPath,
      fullPage: true,
    });
    fs.writeFileSync(path.join(rootDir, 'spse-status-pembayaran-selesai.json'), JSON.stringify({
      url: activePpk.url(),
      cells: statusCells,
      bodyText: statusBodyText,
      screenshotPath: statusScreenshotPath,
      verifiedAt: new Date().toISOString(),
    }, null, 2));

    expect(statusCells.some(cell => /\bSelesai\b/i.test(cell))).toBe(true);

    updatePackageManifest(manifestPath, {
      preproductionPnbpPaid: {
        contractId,
        paymentLink: paymentDetails.midtransLinkUrl,
        briVaNumber: paymentDetails.briVaNumber,
        paidRowText,
        settlementStatus: settledItem?.settlementStatus || null,
        screenshotPath: paidHistoryPath,
        verifiedAt: paidHistoryData.capturedAt,
      },
      preproductionFinalStatus: {
        url: activePpk.url(),
        cells: statusCells,
        screenshotPath: statusScreenshotPath,
        verifiedAt: new Date().toISOString(),
      },
    });
  } finally {
    await ppkContext.close();
  }
});
