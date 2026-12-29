import assert from 'node:assert/strict';
import test from 'node:test';
import { isSsoConnectionFailure } from '../pom/auth/pokja-login.page.js';

test('SSO connection error after credentials is recognized before persona selection', () => {
  assert.equal(isSsoConnectionFailure('Duh, Halaman Ini Tidak Dapat Dimuat! Sistem kami sedang mengalami kendala koneksi dengan server.'), true);
  assert.equal(isSsoConnectionFailure('Selamat Datang Di SPSE Staging'), false);
});
