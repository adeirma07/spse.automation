import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  formatPackageSequence,
  nextPackageSequence,
} from '../utils/package-name-sequence.js';

test('counter paket melanjutkan nomor dan menyimpannya secara atomik', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'package-counter-'));
  const counterPath = path.join(directory, '.counter.json');
  fs.writeFileSync(counterPath, JSON.stringify({ paketCount: 70, }));
  assert.equal(nextPackageSequence(counterPath), 71);
  assert.equal(nextPackageSequence(counterPath), 72);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(counterPath, 'utf8')),
    { paketCount: 72, }
  );
  assert.equal(fs.existsSync(`${counterPath}.lock`), false);
});

test('format sequence menggunakan minimal tiga digit', () => {
  assert.equal(formatPackageSequence(1), '001');
  assert.equal(formatPackageSequence(71), '071');
  assert.equal(formatPackageSequence(1000), '1000');
  assert.throws(() => formatPackageSequence(0), /bilangan bulat positif/);
});
