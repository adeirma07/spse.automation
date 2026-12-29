import { createFlow5Data } from '../../fixtures/data/flow5.data.js';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { ProviderLoginPage } from '../../pom/auth/provider-login.page.js';
import { ProviderPackagePage } from '../../pom/paket/provider-package.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { ExplanationPage } from '../../pom/paket/explanation.page.js';
import { SelectionOfficerLoginPage as PokjaLoginPage } from '../../pom/auth/selection-officer-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import {
  PACKAGE_STATUS,
  readPackageManifest,
  transitionPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';
import {
  activatePackageStageSession,
  buildPackageStageScheduleEvidence,
} from '../../utils/package-stage-session.js';

// Explicit, package-scoped exception authorized for the preproduction HTTP 500 defect.
function attachmentException(manifest, baseUrl) {
  return process.env.SPSE_FLOW5_KNOWN_ATTACHMENT_500 === 'true'
    && new URL(baseUrl).hostname === 'pengadaan-preproduction.eproc.dev'
    && manifest.procurementPackageId === '01M4YTD8P0NK56DBE1XK5R2X98';
}

function reconcileExistingQuestions(scenario, manifest, baseUrl) {
  if (!attachmentException(manifest, baseUrl)) return;
  // Resume the six server-persisted questions, including historical reagent
  // fixture data. Never manufacture a clean five-question result or delete evidence.
  const legacy = createFlow5Data({}, { SPSE_FLOW5_SESSION_NUMBER: '30' });
  const pu = createFlow5Data({}, {
    SPSE_RUP_ID: '66836962',
    SPSE_FLOW5_SESSION_NUMBER: '30',
  });
  scenario.questions = [...legacy.questions, pu.questions[0]];
  scenario.answers = [
    ...legacy.questions.map(() => '[QA] Pertanyaan ini berasal dari data contoh pengujian barang dan tidak sesuai dengan paket supervisi Bendungan Bener. Untuk pengujian alur, jawaban dicatat sebagai klarifikasi ketidaksesuaian data uji; persyaratan pekerjaan tetap mengacu pada KAK dan dokumen pemilihan paket.'),
    pu.answers[0],
  ];
  test.info().annotations.push({
    type: 'test-data-issue',
    description: 'Five historical reagent questions and one PU question persisted; six answers required.',
  });
}

async function verifyDownloadsOrRecordException(pom, questions, role, manifest, baseUrl) {
  if (!attachmentException(manifest, baseUrl)) {
    return pom.verifyAttachmentDownloads(questions, role);
  }
  const exception = {
    status: 'NOT_RETESTED_KNOWN_DEFECT',
    defect: 'Preproduction attachment download HTTP 500',
    role,
    recordedAt: new Date().toISOString(),
    reason: 'User authorized continuing Flow 5 while engineer fixes attachment downloads.',
  };
  test.info().annotations.push({
    type: 'known-issue',
    description: exception.defect
  });
  await test.info().attach('attachment-download-known-issue', {
    body: JSON.stringify(exception, null, 2),
    contentType: 'application/json',
  });
  return exception;
}

function scheduleEvidenceChanged(manifest, evidence) {
  return Object.entries(evidence).some(
    ([key, value]) => manifest[key] !== value
  );
}

test.describe('Flow 5 Pemberian Penjelasan Penunjukan Langsung', () => {
  test.describe.configure({ mode: 'serial' });

  test('Penyedia mengirim pertanyaan yang dikonfigurasi', { tag: ['@QA-T1', '@feature:flow5', '@e2e'], }, async ({
    page,
    spseBaseUrl,
    packageManifest,
    providerActor,
    flow5Scenario,
  }) => {
    test.setTimeout(600000);
    const { manifestPath, manifest } = packageManifest;
    expect([
      PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
      PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT,
      PACKAGE_STATUS.FLOW5_EXPLANATION_COMPLETED,
    ]).toContain(manifest.status);
    expect(manifest.jenisPengadaan).toBe(process.env.SPSE_JENIS_PENGADAAN || 'Pengadaan Barang');
    reconcileExistingQuestions(flow5Scenario, manifest, spseBaseUrl);
    const attachmentQuestions = flow5Scenario.questions.filter(
      (question) => question.attachment
    );

    const loginPage = new ProviderLoginPage(page);
    const activePage = await loginPage.login(providerActor, spseBaseUrl);
    const sessionPage = new TrainingSessionPage(activePage);
    const scheduleActivation = await activatePackageStageSession({
      sessionPage,
      sessionNumber: flow5Scenario.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow5Scenario.stageName,
      timeOverride: flow5Scenario.explanationTime,
    });
    const scheduleEvidence = buildPackageStageScheduleEvidence(
      'flow5',
      scheduleActivation,
      manifest.flow5ScheduleAlignedAt || new Date().toISOString()
    );
    const packagePage = new ProviderPackagePage(activePage);
    await packagePage.openAcceptedNonTenderPackageFromHome(manifest);
    const explanationPage = new ExplanationPage(activePage);
    await explanationPage.openFromPackage();

    if (attachmentException(manifest, spseBaseUrl)) {
      const existing = await explanationPage.readCounters();
      // eslint-disable-next-line playwright/no-conditional-expect -- Guard scoped resume before any new write.
      expect(existing.questions, 'Known-issue continuation must reuse exactly six stored questions').toBe(6);
      await explanationPage.verifyStoredQuestions(flow5Scenario.questions);
    }
    let counters;
    for (const [index, question] of flow5Scenario.questions.entries()) {
      const result = await explanationPage.ensureQuestion(
        question,
        index + 1
      );
      counters = result.counters;
      if (result.created) {
        updatePackageManifest(manifestPath, {
          flow5ProviderQuestionCount: index + 1,
          flow5UiQuestionCount: counters.questions,
        });
      }
    }
    await activePage.reload({ waitUntil: 'domcontentloaded' });
    counters = await explanationPage.readCounters();
    expect(counters.questions, 'Counter pertanyaan harus tepat; kelebihan dapat menandakan duplikasi').toBe(
      flow5Scenario.questions.length
    );
    await explanationPage.verifyStoredQuestions(flow5Scenario.questions);
    const providerDownloads = await verifyDownloadsOrRecordException(
      explanationPage, attachmentQuestions, 'Penyedia', manifest, spseBaseUrl
    );
    const latestManifest = readPackageManifest(manifestPath);
    if (latestManifest.status === PACKAGE_STATUS.ACCEPTED_BY_PROVIDER) {
      transitionPackageManifest(manifestPath, {
        from: PACKAGE_STATUS.ACCEPTED_BY_PROVIDER,
        to: PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT,
        expectedRevision: latestManifest.revision,
        actor: providerActor.displayName,
        reason: attachmentException(manifest, spseBaseUrl)
          ? 'Pertanyaan tersimpan; verifikasi unduhan dikecualikan dengan catatan bug HTTP 500.'
          : 'Seluruh pertanyaan Flow 5 tersimpan dan lampiran dapat diunduh.',
        updates: {
          ...scheduleEvidence,
          flow5ExplanationTime: scheduleActivation.appliedSessionTime,
          flow5ProviderQuestionCount: flow5Scenario.questions.length,
          flow5UiQuestionCount: counters.questions,
          flow5ProviderQuestionsSentAt: new Date().toISOString(),
          flow5ProviderAttachmentDownloads: providerDownloads,
          flow5ProviderDownloadsValidatedAt: attachmentException(manifest, spseBaseUrl)
            ? null : new Date().toISOString(),
          flow5Result: attachmentException(manifest, spseBaseUrl)
            ? 'PASSED_WITH_KNOWN_ISSUE' : 'PASSED',
        },
      });
    } else if (scheduleEvidenceChanged(latestManifest, scheduleEvidence)) {
      updatePackageManifest(manifestPath, {
        ...scheduleEvidence,
        flow5ExplanationTime: scheduleActivation.appliedSessionTime,
      });
    }
  });

  test('Pokja menjawab seluruh pertanyaan Penyedia', { tag: ['@QA-T1', '@feature:flow5', '@e2e'], }, async ({
    page,
    spseBaseUrl,
    packageManifest,
    pokjaOneActor,
    flow5Scenario,
  }) => {
    test.setTimeout(600000);
    const { manifestPath, manifest } = packageManifest;
    expect([
      PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT,
      PACKAGE_STATUS.FLOW5_EXPLANATION_COMPLETED,
    ]).toContain(manifest.status);
    expect(manifest.jenisPengadaan).toBe(process.env.SPSE_JENIS_PENGADAAN || 'Pengadaan Barang');
    reconcileExistingQuestions(flow5Scenario, manifest, spseBaseUrl);
    const attachmentQuestions = flow5Scenario.questions.filter(
      (question) => question.attachment
    );

    const loginPage = new PokjaLoginPage(page);
    const activePage = await loginPage.login(pokjaOneActor, spseBaseUrl);
    const sessionPage = new TrainingSessionPage(activePage);
    const scheduleActivation = await activatePackageStageSession({
      sessionPage,
      sessionNumber: flow5Scenario.sessionNumber,
      packageId: manifest.procurementPackageId,
      stageName: flow5Scenario.stageName,
      timeOverride: flow5Scenario.explanationTime,
    });
    const scheduleEvidence = buildPackageStageScheduleEvidence(
      'flow5',
      scheduleActivation,
      manifest.flow5ScheduleAlignedAt || new Date().toISOString()
    );

    const packagePage = new PokjaApprovalPage(activePage);
    await packagePage.openAssignedPackage(manifest);
    await activePage.goto(new URL(
      `/spse/nontender/${manifest.procurementPackageId}`,
      activePage.url()
    ).href);
    const explanationPage = new ExplanationPage(activePage);
    await explanationPage.openFromPackage();
    let counters = await explanationPage.readCounters();
    expect(counters.questions, 'Counter pertanyaan harus tepat sebelum menjawab').toBe(
      flow5Scenario.questions.length
    );
    await explanationPage.verifyStoredQuestions(flow5Scenario.questions);

    for (const [index, question] of flow5Scenario.questions.entries()) {
      const result = await explanationPage.ensureAnswer(
        question,
        flow5Scenario.answers[index],
        index + 1
      );
      counters = result.counters;
      if (result.created) {
        updatePackageManifest(manifestPath, {
          flow5PokjaAnswerCount: index + 1,
          flow5UiExplanationCount: counters.explanations,
        });
      }
    }
    await activePage.reload({ waitUntil: 'domcontentloaded' });
    counters = await explanationPage.readCounters();
    expect(counters.questions, 'Counter pertanyaan harus tetap tepat setelah jawaban tersimpan').toBe(
      flow5Scenario.questions.length
    );
    expect(counters.explanations, 'Counter penjelasan harus tepat; jangan menerima jawaban ganda').toBe(
      flow5Scenario.answers.length
    );
    await explanationPage.verifyStoredAnswers(
      flow5Scenario.questions,
      flow5Scenario.answers,
      flow5Scenario.answers.length
    );
    const pokjaDownloads = await verifyDownloadsOrRecordException(
      explanationPage, attachmentQuestions, 'Pokja', manifest, spseBaseUrl
    );
    const latestManifest = readPackageManifest(manifestPath);
    if (latestManifest.status
      === PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT) {
      transitionPackageManifest(manifestPath, {
        from: PACKAGE_STATUS.FLOW5_PROVIDER_QUESTIONS_SENT,
        to: PACKAGE_STATUS.FLOW5_EXPLANATION_COMPLETED,
        expectedRevision: latestManifest.revision,
        actor: pokjaOneActor.displayName,
        reason: attachmentException(manifest, spseBaseUrl)
          ? 'Jawaban tersimpan; verifikasi unduhan dikecualikan dengan catatan bug HTTP 500.'
          : 'Seluruh jawaban Flow 5 tersimpan dan lampiran dapat diunduh.',
        updates: {
          ...scheduleEvidence,
          flow5ProviderQuestionCount: flow5Scenario.questions.length,
          flow5PokjaAnswerCount: flow5Scenario.answers.length,
          flow5UiQuestionCount: counters.questions,
          flow5UiExplanationCount: counters.explanations,
          flow5ExplanationTime: scheduleActivation.appliedSessionTime,
          flow5PokjaAttachmentDownloads: pokjaDownloads,
          flow5PokjaDownloadsValidatedAt: attachmentException(manifest, spseBaseUrl)
            ? null : new Date().toISOString(),
          flow5Result: attachmentException(manifest, spseBaseUrl)
            ? 'PASSED_WITH_KNOWN_ISSUE' : 'PASSED',
          flow5CompletedAt: new Date().toISOString(),
        },
      });
    } else if (scheduleEvidenceChanged(latestManifest, scheduleEvidence)) {
      updatePackageManifest(manifestPath, {
        ...scheduleEvidence,
        flow5ExplanationTime: scheduleActivation.appliedSessionTime,
      });
    }
  });
});
