import assert from 'node:assert/strict';
import test from 'node:test';
import {
  extractSppbjIdFromPayload,
  extractSppbjIdFromUrl,
  normalizeSppbjId,
} from '../utils/sppbj-identity.js';

const SPPBJ_ID = '01M0JSP7MAEH2738S3E9BH9P76';

test('ID SPPBJ diambil dari URL absolut maupun Location relatif', () => {
  assert.equal(
    extractSppbjIdFromUrl(
      `https://example.test/spse/sppbj?sppbjId=${SPPBJ_ID}`
    ),
    SPPBJ_ID
  );
  assert.equal(
    extractSppbjIdFromUrl(`/detail?plId=PACKAGE&sppbjId=${SPPBJ_ID}`),
    SPPBJ_ID
  );
});

test('ID SPPBJ diambil dari response JSON atau payload berlabel eksplisit', () => {
  assert.equal(
    extractSppbjIdFromPayload(JSON.stringify({ data: { sppbjId: SPPBJ_ID, }, })),
    SPPBJ_ID
  );
  assert.equal(
    extractSppbjIdFromPayload(`sppbj_id=${SPPBJ_ID}`),
    SPPBJ_ID
  );
});

test('ID paket atau format ID yang tidak valid tidak diterima sebagai SPPBJ', () => {
  assert.equal(
    extractSppbjIdFromPayload({ id: SPPBJ_ID, }),
    null
  );
  assert.equal(normalizeSppbjId('PACKAGE-123'), null);
  assert.equal(extractSppbjIdFromUrl('/detail?plId=' + SPPBJ_ID), null);
});
