import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { verifyUploadDownload } from '../utils/verify-upload-download.js';

for (const [name, status, body, passes] of [
  ['identical PDF', 200, '%PDF-1.7 fixture', true],
  ['HTTP 500', 500, 'server error', false],
  ['HTTP 404 without recheck opt-in', 404, 'missing', false],
  ['HTML with HTTP 200', 200, '<html>error</html>', false],
  ['different PDF', 200, '%PDF-1.7 changed', false],
  ['empty body', 200, '', false],
]) {
  test(`upload/download roundtrip: ${name}`, async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-roundtrip-'));
    const filePath = path.join(dir, 'source.pdf');
    fs.writeFileSync(filePath, '%PDF-1.7 fixture');
    const reportPath = path.join(dir, 'evidence.jsonl');
    const request = {
      get: async () => ({
        status: () => status,
        url: () => 'https://example.test/download?token=secret',
        headers: () => ({ 'content-type': 'application/pdf' }),
        body: async () => Buffer.from(body),
      })
    };
    try {
      const task = () => verifyUploadDownload({
        request,
        url: 'https://example.test/file?token=secret',
        filePath,
        label: 'QA',
        reportPath
      });
      if (passes) assert.equal((await task()).downloadVerified, true);
      else await assert.rejects(task());
      const serialized = fs.readFileSync(reportPath, 'utf8');
      assert.equal(JSON.parse(serialized).downloadVerified, passes);
      assert.equal(serialized.includes('token=secret'), false);
    } finally {
      fs.rmSync(dir, {
        recursive: true,
        force: true
      });
    }
  });
}

test('network failures do not expose signed URLs or cookie values in evidence', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-network-download-'));
  const filePath = path.join(dir, 'source.pdf');
  const reportPath = path.join(dir, 'evidence.jsonl');
  fs.writeFileSync(filePath, '%PDF-1.7 fixture');
  try {
    await assert.rejects(verifyUploadDownload({
      request: { get: async () => { throw new Error('GET https://example.test/file?token=secret cookie: session-secret'); } },
      url: 'https://example.test/file?token=secret',
      filePath,
      label: 'QA',
      reportPath,
    }), /sebelum respons HTTP/);
    const evidence = fs.readFileSync(reportPath, 'utf8');
    assert.equal(evidence.includes('token=secret'), false);
    assert.equal(evidence.includes('session-secret'), false);
  } finally {
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});

test('opt-in recheck retains the initial 404 and verifies recovered bytes', async (t) => {
  // Clock dan timer bergerak bersama; batas 1 ms tidak bergantung pada beban mesin.
  t.mock.timers.enable({
    apis: ['Date', 'setTimeout'],
    now: 0,
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'spse-recheck-download-'));
  const filePath = path.join(dir, 'source.pdf');
  const originalSetting = process.env.SPSE_DOWNLOAD_RECHECK_404_MS;
  fs.writeFileSync(filePath, '%PDF fixture');
  process.env.SPSE_DOWNLOAD_RECHECK_404_MS = '1';
  let calls = 0;
  try {
    const verification = verifyUploadDownload({
      request: {
        get: async () => {
          const status = ++calls === 1 ? 404 : 200;
          return {
            status: () => status,
            url: () => 'https://example.test/file',
            headers: () => ({ 'content-type': 'application/pdf' }),
            body: async () => Buffer.from('%PDF fixture'),
          };
        }
      },
      url: 'https://example.test/file',
      filePath,
      label: 'Recovery',
      reportPath: path.join(dir, 'evidence.jsonl'),
    });
    // Biarkan respons pertama menjadwalkan recheck, lalu majukan timer lokal.
    await Promise.resolve();
    t.mock.timers.tick(5000);
    const evidence = await verification;
    assert.equal(evidence.downloadVerified, true);
    assert.deepEqual(evidence.attempts.map(attempt => attempt.httpStatus), [404, 200]);
    assert.equal(calls, 2);
  } finally {
    if (originalSetting === undefined) delete process.env.SPSE_DOWNLOAD_RECHECK_404_MS;
    else process.env.SPSE_DOWNLOAD_RECHECK_404_MS = originalSetting;
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});
