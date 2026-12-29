import { test, expect } from '../../fixtures/base.fixture.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  buildPpSetupTime,
  ensurePpStagingLanding,
} from '../../utils/pp-workflow.js';

const actorCases = [
  {
    name: 'PPK canonical jalur PP',
    organization: 'KOTA CIREBON',
    workUnit: 'DINAS PERHUBUNGAN',
    session: 37,
  },
  {
    name: 'PPK canonical tanpa sesi pelatihan',
    organization: 'KOTA CIREBON',
    workUnit: 'DINAS PERHUBUNGAN',
    session: null,
  },
];
const routeHealthEnabled = process.env.SPSE_RUN_ROUTE_HEALTH === 'true';
const holdMs = Number(process.env.SPSE_ROUTE_HEALTH_HOLD_MS || 0);
if (!Number.isInteger(holdMs) || holdMs < 0 || holdMs > 300000) {
  throw new Error('SPSE_ROUTE_HEALTH_HOLD_MS harus 0 sampai 300000 milidetik.');
}
// eslint-disable-next-line playwright/no-skipped-test
test.skip(!routeHealthEnabled, 'Aktifkan SPSE_RUN_ROUTE_HEALTH=true untuk live diagnostic.');

for (const actorCase of actorCases) {
  test(`health route Buat Paket untuk ${actorCase.name}`, { tag: ['@QA-T1', '@feature:flow-pp'], }, async ({
    spseBaseUrl,
    userPPK,
    loginPage,
    nonTenderPage,
  }, testInfo) => {
    test.setTimeout(300000);
    const credential = userPPK;
    await loginPage.login(
      credential.username,
      credential.password,
      spseBaseUrl,
      {
        organization: actorCase.organization,
        workUnit: actorCase.workUnit,
      }
    );
    await ensurePpStagingLanding(loginPage.page);
    if (actorCase.session !== null) {
      await new TrainingSessionPage(loginPage.page).activateAndSetTime(
        actorCase.session,
        buildPpSetupTime(),
        {
          stageName: 'health check route pembuatan paket',
          returnUrl: loginPage.page.url(),
        }
      );
    }

    let routeEvidence = null;
    let failure = null;
    try {
      routeEvidence = await nonTenderPage.navigateToBuatPaket(
        credential.username,
        credential.password,
        {
          baseUrl: spseBaseUrl,
          organization: actorCase.organization,
          workUnit: actorCase.workUnit,
        }
      );
    } catch (error) {
      failure = error.message;
    }
    await testInfo.attach('non-tender-create-route-health', {
      body: JSON.stringify({
        actor: actorCase.name,
        organization: actorCase.organization,
        workUnit: actorCase.workUnit,
        session: actorCase.session,
        routeEvidence,
        failure,
      }, null, 2),
      contentType: 'application/json',
    });
    if (failure) {
      await testInfo.attach('active-route-failure-page', {
        body: await nonTenderPage.getActivePage().screenshot({ fullPage: true, }),
        contentType: 'image/png',
      });
    }
    if (failure && holdMs > 0) {
      await new Promise(resolve => setTimeout(resolve, holdMs));
    }
    expect(failure, failure || 'Route tersedia').toBeNull();
  });
}

test('health route saudara Buat Paket Tender', { tag: ['@QA-T1', '@feature:flow-pp'], }, async ({
  spseBaseUrl,
  userPPK,
  loginPage,
}, testInfo) => {
  test.setTimeout(300000);
  await loginPage.login(
    userPPK.username,
    userPPK.password,
    spseBaseUrl,
    {
      organization: 'KOTA CIREBON',
      workUnit: 'DINAS PERHUBUNGAN',
    }
  );
  await ensurePpStagingLanding(loginPage.page);
  const target = new URL('/spse/rencana', spseBaseUrl);
  const response = await loginPage.page.goto(target.href, {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  const evidence = {
    status: response?.status() || null,
    pathname: new URL(loginPage.page.url()).pathname,
    rayId: response?.headers()['cf-ray'] || null,
    requestId: response?.headers()['x-request-id'] || null,
  };
  await testInfo.attach('tender-create-route-health', {
    body: JSON.stringify(evidence, null, 2),
    contentType: 'application/json',
  });
  expect(evidence.status).toBeGreaterThanOrEqual(200);
  expect(evidence.status).toBeLessThan(500);
});
