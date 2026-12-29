import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  SPSE_UI_MODES,
  resolveSpseUiMode,
  usesNewSpseUi,
} from '../../utils/ui-mode.js';

describe('SPSE UI mode', () => {
  it('defaults to legacy so existing automation is not impacted', () => {
    assert.equal(resolveSpseUiMode(undefined), SPSE_UI_MODES.LEGACY);
    assert.equal(usesNewSpseUi(undefined), false);
  });

  it('enables New UI only through an explicit value', () => {
    assert.equal(resolveSpseUiMode('new'), SPSE_UI_MODES.NEW);
    assert.equal(usesNewSpseUi('new'), true);
  });

  it('rejects a typo instead of silently mixing UI implementations', () => {
    assert.throws(() => resolveSpseUiMode('modern'), /tidak valid/);
  });
});
