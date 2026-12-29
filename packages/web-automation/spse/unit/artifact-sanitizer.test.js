import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertArtifactTextSafe,
  findSensitiveArtifactValues,
  sanitizeArtifactText,
} from '../utils/artifact-sanitizer.js';

test('sanitizer meredaksi email, cookie, token, dan ULID', () => {
  const unsafe = [
    'qa@example.test',
    'SPSE_SESSION=secret-session',
    'Authorization: Bearer secret.token',
    'authenticityToken="0123456789abcdef0123456789abcdef"',
    '01M1G5WJZ2EJ1FNY4B5VFVJSC2',
  ].join('\n');
  assert.deepEqual(findSensitiveArtifactValues(unsafe), [
    'email',
    'authorization bearer',
    'SPSE cookie',
    'authenticity token',
    'ULID',
  ]);
  const sanitized = sanitizeArtifactText(unsafe);
  assert.equal(findSensitiveArtifactValues(sanitized).length, 0);
  assert.equal(assertArtifactTextSafe(sanitized), true);
});

test('safe artifact gagal cepat ketika secret masih ditemukan', () => {
  assert.throws(
    () => assertArtifactTextSafe('user@example.test', 'QA report'),
    /QA report masih memuat data sensitif: email/
  );
});
