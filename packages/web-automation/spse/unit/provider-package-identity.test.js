import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProviderPackageLinkId } from '../pom/paket/provider-package.page.js';

const id = '01M1B7SVBQAX6XFQV7AYXBT2A3';
const base = 'https://example.test/spse/';
test('provider identity supports detail, registration path and query handoffs', () => {
  for (const href of [`/spse/nontender/${id}`,
    `/spse/nontender/pendaftaran/${id}`, `/spse/nontender/pendaftaran?id=${id}`]) {
    assert.equal(resolveProviderPackageLinkId(href, id, base), id);
  }
});
test('provider identity refuses action names, foreign origins and wrong IDs', () => {
  for (const href of ['/spse/nontender/pendaftaran', '/spse/nontender/WRONG',
    `https://other.test/spse/nontender/${id}`, `/spse/paketnontender/${id}`,
    `/spse/nontender/${id}-suffix`]) {
    assert.throws(() => resolveProviderPackageLinkId(href, id, base));
  }
  assert.throws(() => resolveProviderPackageLinkId(`/spse/nontender/${id}`, undefined, base));
});
