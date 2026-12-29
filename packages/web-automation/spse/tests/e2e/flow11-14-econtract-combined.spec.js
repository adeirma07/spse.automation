import { test, expect } from '../../fixtures/workflow.fixture.js';
import { readPackageManifest, updatePackageManifest } from '../../utils/package-manifest.js';

// Opt-in only: ordinary suites retain their independent isolated tests.
if (process.env.SPSE_ECONTRACT_COMBINED === 'true') {
  const { runContractDraft } = await import('./flow11-contract.spec.js');
  const { runContractInvitation } = await import('./flow11-contract-invitation.spec.js');
  const { runContractSigning } = await import('./flow11-contract-signing.spec.js');
  const { runSskk } = await import('./flow12-econtract-sskk.spec.js');
  const { runSpp } = await import('./flow13-econtract-spp.spec.js');
  const { runPayment } = await import('./flow14-econtract-payment.spec.js');

  test('F11–F14 e-Kontrak: satu sesi PPK, checkpoint setiap langkah', { tag: ['@QA-T1', '@feature:e-kontrak', '@e2e'] }, async ({
    page, browser, spseBaseUrl, userPPK, packageManifest, providerActor,
  }, testInfo) => {
    test.setTimeout(2400000);
    const args = {
      page,
      browser,
      spseBaseUrl,
      userPPK,
      packageManifest,
      providerActor
    };
    const completedSteps = [];
    const ppkContext = page.context();
    const startedAt = new Date().toISOString();
    for (const [name, run] of [
      ['F11 draf kontrak', runContractDraft],
      ['F11 undangan', runContractInvitation],
      ['F12 SSKK dan cara pembayaran', runSskk],
      ['F13 SPP', runSpp],
      ['F14 Pembayaran', runPayment],
      ['F11 validasi tanda tangan PPK dan Penyedia', runContractSigning],
    ]) {
      await test.step(name, async () => {
        args.packageManifest = {
          ...packageManifest,
          manifest: readPackageManifest(packageManifest.manifestPath),
        };
        await run(args, testInfo);
        // Login SSO can return a popup. Keep the active SPSE page in the same
        // PPK context rather than opening another session for the next step.
        const activePages = page.context().pages().filter((candidate) => (
          !candidate.isClosed()
          && candidate.url().startsWith(new URL(spseBaseUrl).origin + '/spse/')
        ));
        args.page = activePages.at(-1) || args.page;
        expect(args.page.context()).toBe(ppkContext);
        await testInfo.attach(name, {
          body: await args.page.screenshot({ fullPage: true }),
          contentType: 'image/png',
        });
        completedSteps.push(name);
        updatePackageManifest(packageManifest.manifestPath, {
          flow11To14CombinedEvidence: {
            startedAt,
            lastValidatedAt: new Date().toISOString(),
            completedSteps: [...completedSteps],
            ppkContextReused: true,
            providerUsesSeparateContext: true,
          },
        });
      });
    }
  });
}
