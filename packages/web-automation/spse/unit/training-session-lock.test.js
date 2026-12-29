import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  acquireTrainingSessionLock,
  releaseTrainingSessionLock,
} from '../utils/training-session-lock.js';

function temporaryDirectory() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'spse-session-lock-'));
}

test('lock atomik menolak proses aktif pada sesi yang sama', () => {
  const lockDir = temporaryDirectory();
  const input = {
    lockDir,
    baseUrl: 'https://spse.example.test/',
    sessionNumber: 30,
    manifestPath: '/tmp/package-a.json',
    pid: 123,
    kill: () => undefined,
  };
  const first = acquireTrainingSessionLock(input);
  assert.throws(
    () => acquireTrainingSessionLock({
      ...input,
      manifestPath: '/tmp/package-b.json',
      pid: 456,
    }),
    /sedang dipakai PID 123/
  );
  assert.equal(releaseTrainingSessionLock(first), true);
});

test('stale lock dipulihkan dan hanya pemilik dapat melepas lock', () => {
  const lockDir = temporaryDirectory();
  const input = {
    lockDir,
    baseUrl: 'https://spse.example.test/',
    sessionNumber: 39,
    manifestPath: '/tmp/package.json',
    pid: 321,
    kill: () => {
      const error = new Error('not found');
      error.code = 'ESRCH';
      throw error;
    },
  };
  const stale = acquireTrainingSessionLock(input);
  const replacement = acquireTrainingSessionLock({
    ...input,
    pid: 654,
  });
  assert.equal(releaseTrainingSessionLock(stale), false);
  assert.equal(releaseTrainingSessionLock(replacement), true);
});
