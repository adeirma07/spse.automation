import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { FormPaketPage } from '../pom/paket/form-paket.page.js';

for (const failedScan of [false, true]) {
  test(`prepare signed upload waits for scan without saving metadata; failed=${failedScan}`, async () => {
    const calls = [];
    const response = body => ({
      ok: () => true,
      status: () => 200,
      json: async () => body
    });
    const page = {
      url: () => 'https://example.test/spse/nontender/QA/uploadbareviu',
      request: {
        get: async () => response({
          result: {
            data: {
              signedUrl: 'https://storage.example.test/upload',
              fileId: 'test-file'
            }
          },
          path: 'test-path'
        }),
        put: async () => {
          calls.push('storage');
          return response({});
        },
        post: async url => {
          assert.ok(url.endsWith('/uploadCheckStatus'), 'prepare must not save metadata');
          calls.push('scan');
          return response({ data: { status: failedScan ? 'UPLOAD_FAILED' : 'UPLOAD_SUCCESS' } });
        },
      },
    };
    const operation = new FormPaketPage(page).uploadSignedFile({
      page,
      packageId: 'QA',
      absPath: fileURLToPath(import.meta.url),
      prepareOnly: true
    });
    if (failedScan) await assert.rejects(operation, /Validasi upload gagal/);
    else assert.deepEqual(await operation, {
      fileId: 'test-file',
      path: 'test-path'
    });
    assert.deepEqual(calls, ['storage', 'scan']);
  });
}
