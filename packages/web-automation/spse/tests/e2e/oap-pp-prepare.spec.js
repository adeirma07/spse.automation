/* eslint-disable playwright/no-conditional-expect */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { OapPpLoginPage } from '../../pom/auth/oap-pp-login.page.js';
import { OapPpPreparationPage } from '../../pom/paket/oap-pp-preparation.page.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { loadRequiredClassifications } from '../../utils/qualification-classifications.js';
import { updatePackageManifest } from '../../utils/package-manifest.js';

function parseIndexes(rawValue, fallback) {
  if (rawValue === undefined) return fallback;
  return rawValue
    .split(',')
    .filter(value => value.trim())
    .map(Number);
}

test('OAP PP: persiapan dan persetujuan tunggal paket oleh Pejabat Pengadaan', { tag: ['@QA-T1', '@e2e'] }, async ({ page, spseBaseUrl }) => {
  test.skip(process.env.SPSE_OAP_PP_E2E !== 'true', 'Opt-in E2E PP.');
  test.setTimeout(600000);
  const runDir = process.env.SPSE_OAP_PP_RUN_DIR
    || (process.env.SPSE_PACKAGE_MANIFEST ? path.dirname(path.resolve(process.env.SPSE_PACKAGE_MANIFEST)) : '');
  const file = process.env.SPSE_PACKAGE_MANIFEST
    ? path.resolve(process.env.SPSE_PACKAGE_MANIFEST)
    : path.join(runDir, 'package.json');
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  const isGoods = manifest.jenisPengadaan === 'Pengadaan Barang';
  const requiresKbki = manifest.requiresKbki === true;
  const active = await new OapPpLoginPage(page).loginActor(loadActorConfig('procurementOfficer'), spseBaseUrl);
  const prep = new OapPpPreparationPage(active);
  await prep.openAssignedPackage(manifest);
  if (prep.activePackageId && manifest.procurementPackageId !== prep.activePackageId) {
    manifest.procurementPackageId = prep.activePackageId;
    updatePackageManifest(file, { procurementPackageId: prep.activePackageId });
  }
  const document = path.resolve('../../packages/common-module/fixtures/documents/datatest.pdf');
  const data = {
    businessQualification: process.env.SPSE_FLOW3_BUSINESS_QUALIFICATION || 'Kecil',
    schedule: {
      trainingSessionId: process.env.SPSE_TRAINING_SESSION_ID,
      sessionLeadMinutes: 60,
      evaluationStageIndex: Number(process.env.SPSE_FLOW3_SCHEDULE_ANCHOR_INDEX || 2),
      anchorDate: process.env.SPSE_FLOW3_SCHEDULE_ANCHOR_DATE || null,
      stageCount: 9,
      startHour: 8,
      endHour: 16,
      timeZone: 'Asia/Jakarta'
    },
    qualification: {
      source: 'KBLI',
      classifications: loadRequiredClassifications(),
      explicitClassification: Boolean(process.env.SPSE_FLOW3_CLASSIFICATION),
      query: process.env.SPSE_FLOW3_CLASSIFICATION_QUERY || 'makan',
      classification: process.env.SPSE_FLOW3_CLASSIFICATION || /10750\s*-\s*Industri Makanan/i,
      administrativeIndexes: parseIndexes(
        process.env.SPSE_FLOW3_ADMINISTRATIVE_INDEXES,
        isGoods ? [4] : [4, 5]
      ),
      technicalIndexes: parseIndexes(
        process.env.SPSE_FLOW3_TECHNICAL_INDEXES,
        isGoods ? [] : [0, 1, 2, 3, 4]
      ),
      kbkiQuery: process.env.SPSE_FLOW3_QUALIFICATION_KBKI_QUERY !== undefined
        ? (process.env.SPSE_FLOW3_QUALIFICATION_KBKI_QUERY.trim() || null)
        : (isGoods && requiresKbki ? 'pipa' : null)
    },
    offerValidityDays: 90,
    offerDocument: {
      administrativeIndexes: [2],
      requirementIndexes: [0, 1, 3, 4, 5, 6],
      priceIndexes: [0, 1]
    },
    sdpNumber: process.env.SPSE_FLOW3_SDP_NUMBER || 'QA/PP-PREPROD/2026',
    invitation: {
      place: process.env.SPSE_FLOW7_INVITATION_PLACE || 'Ruang Rapat Pengadaan',
      equipment: 'LAPTOP',
      attendees: 'PP dan PPK'
    },
    provider: {
      query: process.env.SPSE_FLOW3_PROVIDER_QUERY || process.env.SPSE_PROVIDER_DISPLAY_NAME,
      index: Number(process.env.SPSE_FLOW3_PROVIDER_INDEX || 0)
    },
    documents: {
      sdp: document,
      invitation: document,
      minutes: document
    },
  };
  if (!manifest.ppPreparationCompletedAt) {
    if (!manifest.ppPreparationConfiguredAt) {
      await prep.configurePackage(data);
      updatePackageManifest(file, { ppPreparationConfiguredAt: new Date().toISOString() });
    }
    const approval = await prep.approveIntegrityPact();
    expect(approval.verifiedFromServerPage).toBe(true);
    updatePackageManifest(file, {
      ppPreparationCompletedAt: new Date().toISOString(),
      ppApproval: approval,
      providerPlan: {
        displayName: process.env.SPSE_PROVIDER_DISPLAY_NAME,
        selected: true
      },
      selectionOfficerType: 'PP',
      requiresKbki,
      status: 'PP_APPROVED'
    });
  } else {
    await prep.verifyCurrentMemberAlreadyApproved();
  }
  if (runDir) {
    await active.screenshot({
      path: path.join(runDir, 'pp-preparation-completed.png'),
      fullPage: true
    });
  }
  const { runOptionalPostalEmailValidation } = await import('../../utils/postal-email-validator.js');
  await runOptionalPostalEmailValidation({
    manifestPath: file,
    stages: ['flow3'],
    fallbackPpkUsername: process.env.SPSE_PPK_USERNAME || null,
  });
});
