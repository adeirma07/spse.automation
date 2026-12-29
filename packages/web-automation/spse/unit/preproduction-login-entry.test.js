import assert from 'node:assert/strict';
import test from 'node:test';
import { usesMasukLoginEntry } from '../utils/ui-mode.js';

test('preproduction uses the Masuk entry even when its package UI is legacy', () => {
  assert.equal(usesMasukLoginEntry({
    ENV: 'PREPRODUCTION',
    SPSE_UI_MODE: 'legacy',
  }), true);
  assert.equal(usesMasukLoginEntry({
    ENV: 'sit',
    SPSE_UI_MODE: 'legacy',
  }), false);
  assert.equal(usesMasukLoginEntry({
    ENV: 'sit',
    SPSE_UI_MODE: 'new',
  }), true);
  assert.equal(usesMasukLoginEntry({
    ENV: 'preproduction',
    SPSE_UI_MODE: 'legacy',
  }), true);
});
