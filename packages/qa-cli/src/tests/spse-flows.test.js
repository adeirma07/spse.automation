import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import {
  SPSE_STAGES_BY_METHOD,
  normalizeOverrides,
  parseCustomEnvText,
  buildExecutionPlan,
} from '../data/spse-flows.js';
import { SpsePlanRunner } from '../utils/spse-runner.js';
import { createSpseUiServer } from '../ui/server.js';
import {
  classifyPaguBucket,
  saveRupEntry,
  listRupCatalog,
  deleteRupEntry,
} from '../utils/rup-catalog.js';
import {
  saveActorProfile,
  listActorProfiles,
  getRawActorProfile,
  deleteActorProfile,
  buildActorEnvOverrides,
  sanitizeEnvForPreview,
} from '../utils/actor-profiles.js';

function createFakeSpawn(exitCodes = [0]) {
  let callIndex = 0;
  const calls = [];
  const spawnImpl = (command, args, options) => {
    const code = exitCodes[callIndex] ?? 0;
    callIndex += 1;
    calls.push({
      command,
      args,
      env: options.env,
    });
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.exitCode = null;
    child.kill = () => {
      child.exitCode = 143;
      process.nextTick(() => child.emit('close', 143));
      return true;
    };
    process.nextTick(() => {
      child.stdout.emit('data', Buffer.from(`run ${command} ${args.join(' ')}\n`));
      child.exitCode = code;
      child.emit('close', code);
    });
    return child;
  };
  return {
    spawnImpl,
    calls,
  };
}

test('pl-pokja stage9 fresh run chains flow1-4 and stages1-9 with shared auto manifest', () => {
  const plan = buildExecutionPlan({
    packageType: 'non-tender',
    method: 'pl-pokja',
    stageValue: 'stage9',
    repoRoot: '/tmp/spse-repo',
  });

  assert.equal(plan.steps.length, 2);
  assert.ok(plan.manifestPath?.startsWith('/tmp/spse-repo/packages/web-automation/spse/runtime/packages/cli-pl-pokja-'));
  assert.deepEqual(plan.steps[0].args, [
    'run',
    'test:flow1-6',
    '--workspace=packages/web-automation',
    '--',
    '--from',
    '1',
    '--to',
    '4',
    '--manifest',
    plan.manifestPath,
  ]);
  assert.deepEqual(plan.steps[1].args, [
    'run',
    'test:stages1-9',
    '--workspace=packages/web-automation',
    '--',
    '--from-stage',
    '1',
    '--to-stage',
    '9',
    '--manifest',
    plan.manifestPath,
  ]);
});

test('pl-pokja stage labels match run-spse-nine-stages numbering', () => {
  const stage3 = SPSE_STAGES_BY_METHOD['pl-pokja'].find((s) => s.value === 'stage3');
  const stage6 = SPSE_STAGES_BY_METHOD['pl-pokja'].find((s) => s.value === 'stage6');
  const stage8 = SPSE_STAGES_BY_METHOD['pl-pokja'].find((s) => s.value === 'stage8');
  const stage9 = SPSE_STAGES_BY_METHOD['pl-pokja'].find((s) => s.value === 'stage9');

  assert.match(stage3.name, /Evaluasi/);
  assert.match(stage6.name, /Penetapan Pemenang/);
  assert.match(stage8.name, /SPPBJ/);
  assert.match(stage9.name, /Penandatanganan Kontrak/);
});

test('pl-pokja auto-chains missing Flow 3-4 when manifest status is SENT_TO_POKJA', () => {
  const tempFile = path.join(os.tmpdir(), `spse-test-manifest-${Date.now()}.json`);
  fs.writeFileSync(tempFile, JSON.stringify({ status: 'SENT_TO_POKJA' }));
  try {
    const plan = buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: 'stage9',
      manifestPath: tempFile,
    });
    assert.equal(plan.steps.length, 2);
    assert.equal(plan.steps[0].id, 'flow3-4');
    assert.equal(plan.steps[1].id, 'stages1-9');
  } finally {
    fs.rmSync(tempFile, { force: true });
  }
});

test('pl-pokja full combination matrix covers fresh, resume, evidence gates, and invalid targets', () => {
  const withManifest = (manifestObj, fn) => {
    const tempFile = path.join(
      os.tmpdir(),
      `spse-matrix-${Date.now()}-${Math.random().toString(16).slice(2)}.json`
    );
    fs.writeFileSync(tempFile, JSON.stringify(manifestObj));
    try {
      fn(tempFile);
    } finally {
      fs.rmSync(tempFile, { force: true });
    }
  };

  // Fresh combinations
  const freshCases = [
    ['flow1', ['flow1-1']],
    ['flow2', ['flow1-2']],
    ['flow4', ['flow1-4']],
    ['flow6', ['flow1-6']],
    ['stage3', ['flow1-4', 'stages1-3']],
    ['stage9', ['flow1-4', 'stages1-9']],
  ];
  for (const [targetStage, expectedIds] of freshCases) {
    const plan = buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: targetStage,
      repoRoot: '/tmp/spse-repo',
    });
    assert.deepEqual(plan.steps.map((s) => s.id), expectedIds, `fresh → ${targetStage}`);
  }

  // Resume combinations across every real status & evidence gate
  const resumeCases = [
    [{ status: 'SENT_TO_UKPBJ' }, 'flow4', ['flow2-4']],
    [{ status: 'SENT_TO_UKPBJ' }, 'stage9', ['flow2-4', 'stages1-9']],
    [{ status: 'SENT_TO_POKJA' }, 'flow3', ['flow3-3']],
    [{ status: 'SENT_TO_POKJA' }, 'flow4', ['flow3-4']],
    [{ status: 'SENT_TO_POKJA' }, 'stage9', ['flow3-4', 'stages1-9']],
    [{ status: 'POKJA_1_APPROVED' }, 'flow3', ['flow3-3']],
    [{ status: 'POKJA_2_APPROVED' }, 'stage9', ['flow3-4', 'stages1-9']],
    [{ status: 'POKJA_APPROVED' }, 'flow4', ['flow4-4']],
    [{ status: 'POKJA_APPROVED' }, 'flow6', ['flow4-6']],
    [{ status: 'POKJA_APPROVED' }, 'stage9', ['flow4-4', 'stages1-9']],
    [{ status: 'ACCEPTED_BY_PROVIDER' }, 'flow5', ['flow5-5']],
    [{ status: 'ACCEPTED_BY_PROVIDER' }, 'stage9', ['stages1-9']],
    [{ status: 'FLOW5_PROVIDER_QUESTIONS_SENT' }, 'stage9', ['stages1-9']],
    [{ status: 'FLOW5_EXPLANATION_COMPLETED' }, 'flow6', ['flow6-6']],
    [{ status: 'FLOW5_EXPLANATION_COMPLETED' }, 'stage9', ['stages2-9']],
    [{ status: 'FLOW6_QUALIFICATION_SENT' }, 'flow6', ['flow6-6']],
    [{ status: 'FLOW6_OFFER_LETTER_SENT' }, 'stage9', ['stages2-9']],
    [{ status: 'FLOW6_TECHNICAL_SENT' }, 'stage9', ['stages2-9']],
    [{ status: 'FLOW6_PRICE_SAVED' }, 'stage9', ['stages2-9']],
    [{ status: 'FLOW6_SUBMISSION_COMPLETED' }, 'stage9', ['stages3-9']],
    [{
      status: 'FLOW6_SUBMISSION_COMPLETED',
      flow7EvaluationValidatedAt: '2026-12-22T00:00:00Z',
    }, 'stage9', ['stages4-9']],
    [{ status: 'FLOW7_QUALIFICATION_PROVEN' }, 'stage9', ['stages5-9']],
    [{ status: 'FLOW8_NEGOTIATION_COMPLETED' }, 'stage9', ['stages6-9']],
    [{ status: 'FLOW9_WINNER_SET' }, 'stage9', ['stages7-9']],
    [{
      status: 'FLOW9_WINNER_SET',
      flow10WinnerAnnouncementValidatedAt: '2026-12-22T00:00:00Z',
    }, 'stage9', ['stages8-9']],
    [{ status: 'FLOW10_SPPBJ_COMPLETED' }, 'stage9', ['stages9-9']],
    [{ status: 'FLOW11_CONTRACT_DRAFT_SAVED' }, 'stage9', ['stages9-9']],
    [{ status: 'FLOW11_CONTRACT_INVITATION_SENT' }, 'stage9', ['stages9-9']],
  ];
  for (const [manifestObj, targetStage, expectedIds] of resumeCases) {
    withManifest(manifestObj, (tempFile) => {
      const plan = buildExecutionPlan({
        packageType: 'non-tender',
        method: 'pl-pokja',
        stageValue: targetStage,
        manifestPath: tempFile,
      });
      assert.deepEqual(
        plan.steps.map((s) => s.id),
        expectedIds,
        `${manifestObj.status} → ${targetStage}`
      );
    });
  }

  // Backward / completed error guards
  withManifest({ status: 'SENT_TO_POKJA' }, (tempFile) => {
    assert.throws(() => buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: 'flow2',
      manifestPath: tempFile,
    }), /melewati Flow 2/);
  });
  withManifest({ status: 'FLOW6_SUBMISSION_COMPLETED' }, (tempFile) => {
    assert.throws(() => buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: 'flow6',
      manifestPath: tempFile,
    }), /melewati Flow 6/);
  });
  withManifest({ status: 'FLOW11_CONTRACT_SIGNED' }, (tempFile) => {
    assert.throws(() => buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: 'stage9',
      manifestPath: tempFile,
    }), /selesai penuh/);
  });

  // Explicit fromStage override when repeating a stage
  withManifest({ status: 'POKJA_APPROVED' }, (tempFile) => {
    const plan = buildExecutionPlan({
      packageType: 'non-tender',
      method: 'pl-pokja',
      stageValue: 'stage9',
      fromStage: 'flow3',
      manifestPath: tempFile,
    });
    assert.deepEqual(plan.steps.map((s) => s.id), ['flow3-4', 'stages1-9']);
  });
});

test('pl-pokja resume with manifest skips flow1-4', () => {
  const plan = buildExecutionPlan({
    packageType: 'non-tender',
    method: 'pl-pokja',
    stageValue: 'stage9',
    fromStage: 'stage5',
    manifestPath: '/tmp/existing.json',
    sessionId: '33',
  });

  assert.equal(plan.steps.length, 1);
  assert.equal(plan.manifestPath, '/tmp/existing.json');
  assert.ok(plan.steps[0].args.includes('--from-stage'));
  assert.ok(plan.steps[0].args.includes('5'));
  assert.ok(plan.steps[0].args.includes('--session'));
  assert.ok(plan.steps[0].args.includes('33'));
});

test('pl-pp chains specs sequentially up to selected stage', () => {
  const plan = buildExecutionPlan({
    packageType: 'non-tender',
    method: 'pl-pp',
    stageValue: 'accept',
  });

  assert.deepEqual(plan.steps.map((s) => s.id), ['assign', 'prepare', 'accept']);
});

test('tender uses scenario-specific stage counts and chains --stage sequentially', () => {
  const stdStages = SPSE_STAGES_BY_METHOD['cirebon-dishub'].filter((s) => s.runner === 'tender');
  const twoStage = SPSE_STAGES_BY_METHOD['cirebon-2tahap'].filter((s) => s.runner === 'tender');
  const seleksi = SPSE_STAGES_BY_METHOD['cirebon-seleksi-2file'].filter((s) => s.runner === 'tender');

  assert.equal(stdStages.length, 22);
  assert.equal(twoStage.length, 30);
  assert.equal(seleksi.length, 31);

  const plan = buildExecutionPlan({
    packageType: 'tender',
    method: 'cirebon-dishub',
    stageValue: 'preparation',
  });
  assert.deepEqual(plan.steps.map((s) => s.id), ['ppk', 'assignment', 'preparation']);
  assert.equal(plan.steps[0].env.SPSE_TENDER_SCENARIO, 'cirebon-dishub');
});

test('normalizeOverrides sets tender provider & rup keys and validates HPS', () => {
  const overrides = normalizeOverrides({
    packageType: 'tender',
    method: 'cirebon-dishub',
    providerName: 'PT Contoh Jaya',
    hpsValue: '500000000',
    rupId: '66517344',
    customEnv: parseCustomEnvText('# comment\nSPSE_TENDER_YEAR=2026'),
  });

  assert.equal(overrides.SPSE_PROVIDER_DISPLAY_NAME, 'PT Contoh Jaya');
  assert.equal(overrides.SPSE_TENDER_PROVIDER_DISPLAY_NAME, 'PT Contoh Jaya');
  assert.equal(overrides.SPSE_FLOW3_PROVIDER_QUERY, 'PT Contoh Jaya');
  assert.equal(overrides.SPSE_HPS_VALUE, '500000000');
  assert.equal(overrides.SPSE_RUP_ID, '66517344');
  assert.equal(overrides.SPSE_TENDER_RUP_ID, '66517344');
  assert.equal(overrides.SPSE_TENDER_YEAR, '2026');

  assert.throws(() => normalizeOverrides({
    packageType: 'non-tender',
    method: 'pl-pokja',
    hpsValue: '300.000',
  }), /angka saja/);
});

test('SpsePlanRunner stops on failed step and provides resume hint', async () => {
  const plan = buildExecutionPlan({
    packageType: 'non-tender',
    method: 'pl-pp',
    stageValue: 'accept',
  });
  const fake = createFakeSpawn([0, 2, 0]);
  const runner = new SpsePlanRunner(plan, {
    repoRoot: '/tmp/spse-repo',
    spawnImpl: fake.spawnImpl,
  });

  const result = await runner.run();
  assert.equal(result.status, 'failed');
  assert.equal(result.failedStepIndex, 1);
  assert.equal(result.steps[0].status, 'passed');
  assert.equal(result.steps[1].status, 'failed');
  assert.equal(result.steps[2].status, 'skipped');
  assert.equal(fake.calls.length, 2);
  assert.ok(result.resumeHint?.includes('oap-pp-prepare.spec.js'));
});

test('rup-catalog classifies pagu buckets and supports save/list/delete', () => {
  assert.equal(classifyPaguBucket(1_000_000), 'around-1m');
  assert.equal(classifyPaguBucket(50_000_000), 'under-100m');
  assert.equal(classifyPaguBucket(200_000_000), 'under-250m');
  assert.equal(classifyPaguBucket(500_000_000), 'under-1b');
  assert.equal(classifyPaguBucket(1_500_000_000), 'over-1b');

  const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-rup-test-'));
  try {
    const saved = saveRupEntry(tempRepo, {
      rupId: '99887766',
      name: 'Pengadaan Alat Tulis Kantor 1 Juta',
      pagu: 1_000_000,
      satker: 'DINAS CONTOH',
      method: 'pl-pokja',
      packageType: 'non-tender',
    });
    assert.equal(saved.bucket, 'around-1m');
    assert.equal(saved.methodGroup, 'penunjukan-langsung');

    const listed = listRupCatalog(tempRepo, {
      method: 'pl-pokja',
      bucket: 'around-1m',
    });
    assert.equal(listed.total, 1);
    assert.equal(listed.entries[0].rupId, '99887766');

    assert.equal(deleteRupEntry(tempRepo, '99887766', 'penunjukan-langsung'), true);
    assert.equal(listRupCatalog(tempRepo, { method: 'pl-pokja' }).total, 0);
  } finally {
    fs.rmSync(tempRepo, {
      recursive: true,
      force: true,
    });
  }
});

test('actor-profiles stores securely without leaking passwords in list/preview', () => {
  const tempRepo = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-actor-test-'));
  try {
    const saved = saveActorProfile(tempRepo, {
      name: 'Tim Cirebon 2',
      actors: {
        ppk: {
          username: 'ppk2@example.com',
          password: 'secret-ppk-password',
          organization: 'KOTA CIREBON',
          workUnit: 'DINAS KESEHATAN',
        },
        ukpbj: {
          username: 'ukpbj2@example.com',
          password: 'secret-ukpbj-password',
          displayName: 'Kepala UKPBJ 2',
        },
        pokja: {
          teamName: 'Pokja Trial 2',
          pokja1: {
            username: 'pokja1@example.com',
            password: 'p1',
          },
          pokja2: {
            username: 'pokja2@example.com',
            password: 'p2',
          },
          pokja3: {
            username: 'pokja3@example.com',
            password: 'p3',
          },
        },
        provider: {
          username: 'vendor@example.com',
          password: 'secret-vendor-password',
          displayName: 'PT Vendor Jaya',
        },
      },
    });

    assert.equal(saved.actors.ppk.hasPassword, true);
    assert.equal(saved.actors.ppk.password, undefined);
    assert.equal(listActorProfiles(tempRepo).length, 1);

    // Updating without password preserves existing saved password
    const updated = saveActorProfile(tempRepo, {
      id: saved.id,
      name: 'Tim Cirebon 2',
      actors: {
        ppk: {
          username: 'ppk2-new@example.com',
          password: '',
          organization: 'KOTA CIREBON',
          workUnit: 'DINAS KESEHATAN',
        },
      },
    });
    assert.equal(updated.actors.ppk.hasPassword, true);
    const raw = getRawActorProfile(tempRepo, saved.id);
    assert.equal(raw.actors.ppk.password, 'secret-ppk-password');

    const env = buildActorEnvOverrides({
      profileActors: raw.actors,
      inlineActors: { provider: { displayName: 'PT Override' } },
      packageType: 'tender',
    });
    assert.equal(env.SPSE_PPK_USERNAME, 'ppk2-new@example.com');
    assert.equal(env.SPSE_PPK_PASSWORD, 'secret-ppk-password');
    assert.equal(env.SPSE_PROVIDER_DISPLAY_NAME, 'PT Override');
    assert.equal(env.SPSE_TENDER_PROVIDER_DISPLAY_NAME, 'PT Override');

    const masked = sanitizeEnvForPreview(env);
    assert.equal(masked.SPSE_PPK_PASSWORD, '••••••••');
    assert.equal(masked.SPSE_PPK_USERNAME, 'ppk2-new@example.com');

    assert.equal(deleteActorProfile(tempRepo, saved.id), true);
    assert.equal(listActorProfiles(tempRepo).length, 0);
  } finally {
    fs.rmSync(tempRepo, {
      recursive: true,
      force: true,
    });
  }
});

test('UI server serves static assets, catalog, plan preview, and run lifecycle', async () => {
  const server = createSpseUiServer({
    repoRoot: process.cwd(),
    runnerFactory: (plan, opts) => new SpsePlanRunner(plan, {
      ...opts,
      spawnImpl: createFakeSpawn([0, 0]).spawnImpl,
    }),
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(await htmlRes.text(), /SPSE Buat Paket Studio/);

    const catalogRes = await fetch(`${baseUrl}/api/catalog`);
    assert.equal(catalogRes.status, 200);
    const catalog = await catalogRes.json();
    assert.equal(catalog.packageTypes.length, 2);
    assert.ok(catalog.stagesByMethod['cirebon-2tahap'].length >= 30);

    const rupRes = await fetch(`${baseUrl}/api/rups?method=cirebon-dishub`);
    assert.equal(rupRes.status, 200);
    const rupData = await rupRes.json();
    assert.ok(Array.isArray(rupData.buckets));
    assert.ok(Array.isArray(rupData.entries));

    // Regression: switching back to Buat Paket Baru must ignore stale manifestPath
    const freshCustomRes = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runMode: 'new',
        packageType: 'non-tender',
        method: 'pl-pokja',
        targetStage: 'flow1',
        configMode: 'custom',
        manifestPath: '/tmp/stale-pokja-approved.json',
        rupId: '65922139',
        hpsValue: '1005000000',
      }),
    });
    assert.equal(freshCustomRes.status, 200);
    const freshCustom = await freshCustomRes.json();
    assert.equal(freshCustom.plan.steps[0].id, 'flow1-1');
    assert.notEqual(freshCustom.plan.manifestPath, '/tmp/stale-pokja-approved.json');

    const planRes = await fetch(`${baseUrl}/api/plan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageType: 'non-tender',
        method: 'pl-pokja',
        targetStage: 'stage9',
        configMode: 'custom',
        providerName: 'PT Demo',
        hpsValue: '250000000',
      }),
    });
    assert.equal(planRes.status, 200);
    const { plan } = await planRes.json();
    assert.equal(plan.steps.length, 2);
    assert.ok(plan.warnings.length >= 1);

    const runRes = await fetch(`${baseUrl}/api/runs`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packageType: 'non-tender',
        method: 'pl-pokja',
        targetStage: 'stage9',
      }),
    });
    assert.equal(runRes.status, 201);
    const created = await runRes.json();

    await new Promise((resolve) => setTimeout(resolve, 60));
    const statusRes = await fetch(`${baseUrl}/api/runs/${created.run.id}`);
    assert.equal(statusRes.status, 200);
    const { run } = await statusRes.json();
    assert.equal(run.status, 'passed');
    assert.equal(run.steps.every((s) => s.status === 'passed'), true);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
