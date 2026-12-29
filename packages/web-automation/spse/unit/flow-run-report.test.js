import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  createFlowRunReport,
  finalizeFlowRunReport,
  updateFlowRunReport,
} from '../utils/flow-run-report.js';

function clock(...timestamps) {
  let index = 0;
  return () => new Date(timestamps[Math.min(index++, timestamps.length - 1)]);
}

test('report run menyatukan flow, summary, dan snapshot manifest', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-report-'));
  const manifestPath = path.join(directory, 'source-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify({
    status: 'SENT_TO_POKJA',
    packageId: 'PACKAGE-1',
  }));
  const report = createFlowRunReport({
    directory: path.join(directory, 'run-1'),
    runId: 'run-1',
    baseUrl: 'https://spse.example.test/',
    manifestPath,
    initialManifest: {
      status: 'SENT_TO_UKPBJ',
      packageId: 'PACKAGE-1',
    },
    options: {
      from: 2,
      to: 2,
      session: 30,
      headed: false,
      resume: true,
    },
    flows: [{
      number: 2,
      name: 'UKPBJ',
      specs: ['flow2.spec.js'],
    }],
    now: clock('2026-09-02T00:00:00.000Z'),
  });
  const runningAt = clock('2026-09-02T00:00:01.000Z');
  const passedAt = clock('2026-09-02T00:00:03.000Z');
  updateFlowRunReport(report, 2, 'RUNNING', { now: runningAt, });
  updateFlowRunReport(report, 2, 'PASSED', { now: passedAt, });
  finalizeFlowRunReport(report, {
    status: 'PASSED',
    manifest: {
      status: 'SENT_TO_POKJA',
      packageId: 'PACKAGE-1',
    },
    now: clock('2026-09-02T00:00:04.000Z'),
  });
  assert.equal(report.flows[0].durationMs, 2000);
  assert.ok(fs.existsSync(path.join(report.directory, 'summary.json')));
  assert.ok(fs.existsSync(path.join(report.directory, 'summary.md')));
  assert.ok(fs.existsSync(path.join(
    report.directory,
    'manifest/package-manifest.json'
  )));
});

test('report tetap mencatat flow dan run yang gagal', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-report-'));
  const report = createFlowRunReport({
    directory,
    runId: 'failed-run',
    baseUrl: 'https://spse.example.test/',
    manifestPath: path.join(directory, 'missing.json'),
    initialManifest: null,
    options: {
      from: 1,
      to: 1,
      session: 30,
      headed: false,
      resume: false,
    },
    flows: [{
      number: 1,
      name: 'PPK',
      specs: ['flow1.spec.js'],
    }],
  });
  updateFlowRunReport(report, 1, 'RUNNING');
  updateFlowRunReport(report, 1, 'FAILED', { error: new Error('boom'), });
  finalizeFlowRunReport(report, {
    status: 'FAILED',
    manifest: null,
    error: new Error('boom'),
  });
  const persisted = JSON.parse(fs.readFileSync(
    path.join(directory, 'summary.json'),
    'utf8'
  ));
  assert.equal(persisted.status, 'FAILED');
  assert.equal(persisted.flows[0].error, 'boom');
});
