import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PokjaApprovalPage } from '../pom/paket/pokja-approval.page.js';

for (const needsReload of [false, true]) {
  test(`BA upload waits for public dependencies before selecting file; reload=${needsReload}`, async t => {
    const previous = process.env.SPSE_UI_MODE;
    const previousWindow = globalThis.window;
    globalThis.window = {
      uploadFlowFormNoACL: () => {},
      checkUploadStatusForm: () => {},
      jQuery: { ajax: () => {} },
    };
    process.env.SPSE_UI_MODE = 'legacy';
    t.after(() => {
      if (previous === undefined) delete process.env.SPSE_UI_MODE;
      else process.env.SPSE_UI_MODE = previous;
      if (previousWindow === undefined) delete globalThis.window;
      else globalThis.window = previousWindow;
    });
    const events = [];
    let waits = 0;
    const input = {
      waitFor: async () => {},
      getAttribute: async () => 'dok',
      setInputFiles: async () => { events.push('file'); },
    };
    const page = {
      locator: selector => selector === 'input[type="file"]'
        ? { first: () => input } : { first: () => ({ count: async () => 0 }) },
      waitForFunction: async predicate => {
        assert.equal(predicate(), true, 'upload does not require private event cache or fileupload plugin');
        waits++;
        if (needsReload && waits === 1) {
          const error = new Error('handler pending');
          error.name = 'TimeoutError';
          throw error;
        }
        events.push('ready');
      },
      reload: async () => { events.push('reload'); },
    };
    await new PokjaApprovalPage(page).setVisibleFileInput(fileURLToPath(import.meta.url));
    assert.deepEqual(events, needsReload ? ['reload', 'ready', 'file'] : ['ready', 'file']);
  });
}
