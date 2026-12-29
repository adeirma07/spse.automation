import fs from 'node:fs';
import path from 'node:path';
import { test } from '../../fixtures/base.fixture.js';
import { OapPpLoginPage } from '../../pom/auth/oap-pp-login.page.js';
import { OapPpEvaluationPage } from '../../pom/paket/oap-pp-evaluation.page.js';
import { loadActorConfig } from '../../config/runtime-config.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';

test('OAP PP: verifikasi hasil penetapan melalui pengumuman resmi', { tag: ['@QA-T1', '@e2e'] }, async ({ page, spseBaseUrl }) => {
  test.skip(process.env.SPSE_OAP_PP_E2E !== 'true', 'Opt-in PP.');
  test.setTimeout(300000);
  const dir = process.env.SPSE_OAP_PP_RUN_DIR;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'package.json')));
  const active = await new OapPpLoginPage(page).loginActor(loadActorConfig('procurementOfficer'), spseBaseUrl);
  const evaluation = new OapPpEvaluationPage(active);
  const url = await evaluation.open(manifest);
  const state = await evaluation.readWinnerState(url, process.env.SPSE_PROVIDER_DISPLAY_NAME);
  fs.writeFileSync(path.join(dir, 'pp-winner-state.json'), JSON.stringify(state, null, 2));
  await activatePackageStageSession({
    sessionPage: new TrainingSessionPage(active),
    sessionNumber: process.env.SPSE_TRAINING_SESSION_ID,
    packageId: manifest.procurementPackageId,
    stageName: 'Pengumuman Pemenang'
  });
  const announcement = await evaluation.validateWinnerAnnouncement(manifest, process.env.SPSE_PROVIDER_DISPLAY_NAME);
  fs.writeFileSync(path.join(dir, 'pp-winner-announcement.json'), JSON.stringify(announcement, null, 2));
  await active.screenshot({
    path: path.join(dir, 'pp-winner-announcement.png'),
    fullPage: true
  });
});
