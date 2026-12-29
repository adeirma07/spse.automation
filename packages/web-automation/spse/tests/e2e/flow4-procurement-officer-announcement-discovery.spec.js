import { test } from '../../fixtures/base.fixture.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { readPackageManifest } from '../../utils/package-manifest.js';
import { ProcurementOfficerPage } from '../../pom/paket/procurement-officer.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import {
  assertPpPrivateSession,
  buildPpSetupTime,
} from '../../utils/pp-workflow.js';

test('Flow PP 4 memetakan gate pengumuman paket', { tag: ['@QA-T1', '@feature:flow-pp', '@e2e'], }, async ({ spseBaseUrl, procurementOfficerLoginPage, }, testInfo) => {
  test.setTimeout(300000);
  const actor = loadActorConfig('procurementOfficer');
  const manifest = readPackageManifest(process.env.SPSE_PACKAGE_MANIFEST, {
    allowedStatuses: ['SENT_TO_PROCUREMENT_OFFICER'],
    requiredFields: ['procurementPackageId'],
  });
  if (!manifest.ppConfigurationEvidence?.configured) {
    throw new Error('Gate pengumuman membutuhkan konfigurasi PP lengkap.');
  }

  const activePage = await procurementOfficerLoginPage.login(actor, spseBaseUrl);
  await new TrainingSessionPage(activePage).activateAndSetTime(
    assertPpPrivateSession(process.env.SPSE_TRAINING_SESSION || 33),
    process.env.SPSE_PP_SETUP_TIME || buildPpSetupTime(),
    {
      returnUrl: activePage.url(),
      stageName: 'pengumuman paket PP',
    }
  );
  const procurementOfficerPage = new ProcurementOfficerPage(activePage, actor);
  const listEntry = await procurementOfficerPage.openAssignedPackage(manifest);
  const packageDetail = await procurementOfficerPage.inspectPage();
  const draftDetail = await procurementOfficerPage.openDraftConfiguration(manifest);
  await activePage.goto(
    new URL(`/spse/nontender/${manifest.procurementPackageId}/edit`, activePage.url()).href,
    { waitUntil: 'domcontentloaded' }
  );
  const packageEdit = await procurementOfficerPage.inspectPage();
  const gateEvidence = await activePage.locator('main').evaluate(main => {
    const normalize = value => String(value || '').replace(/\s+/g, ' ').trim();
    const targets = [
      'Persyaratan Kualifikasi',
      'Masa Berlaku Penawaran',
      'Dokumen Penawaran',
      'Survey Harga Pembanding Pejabat Pengadaan',
      'Data Dukung HPS',
    ];
    const targetRows = [...main.querySelectorAll('a')]
      .filter(link => targets.some(target => normalize(link.textContent).includes(target)))
      .map(link => {
        const container = link.closest('tr, li, .list-group-item') || link.parentElement;
        return {
          label: normalize(link.textContent),
          containerTag: container?.tagName?.toLowerCase() || '',
          containerClass: container?.className || '',
          containerText: normalize(container?.textContent).slice(0, 300),
          iconClasses: [...(container?.querySelectorAll('i, .fa, .fas') || [])]
            .map(icon => icon.className),
        };
      });
    const submitControls = [...main.querySelectorAll(
      'button, input[type="submit"], input[type="button"], a.btn'
    )].filter(element => element.getClientRects().length > 0).map(element => ({
      tag: element.tagName.toLowerCase(),
      id: element.id,
      name: element.getAttribute('name'),
      type: element.getAttribute('type'),
      label: normalize(element.textContent || element.getAttribute('value')),
      disabled: Boolean(element.disabled),
    }));
    const approvalHeading = [...main.querySelectorAll('th, td')]
      .find(element => normalize(element.textContent) === 'Pejabat Pengadaan');
    const approvalTable = approvalHeading?.closest('table');
    return {
      targetRows,
      submitControls,
      approvalRows: [...(approvalTable?.querySelectorAll('tr') || [])]
        .map(row => normalize(row.textContent)).filter(Boolean),
    };
  });
  await testInfo.attach('pp-announcement-gate', {
    body: JSON.stringify({
      listEntry,
      packageDetail,
      draftDetail,
      packageEdit,
      gateEvidence,
    }, null, 2),
    contentType: 'application/json',
  });
});
