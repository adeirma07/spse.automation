import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRequiredClassifications } from '../utils/qualification-classifications.js';

test('PU auto-create requires both KBLIs and BG002 as a separate SBU source', ()=>{
  const result=loadRequiredClassifications({
    SPSE_FLOW3_KBLI_CODES:'47592,41012,47592',
    SPSE_FLOW3_SBU_CODES:'bg002'
  });
  assert.deepEqual(result.map(({ source, code })=>({
    source,
    code
  })), [{
    source:'KBLI',
    code:'47592'
  }, {
    source:'KBLI',
    code:'41012'
  }, {
    source:'SBU',
    code:'BG002'
  }]);
  assert.equal(result[0].classification.test('47592 - Uraian'), true);
  assert.equal(result[0].classification.test('147592'), false);
  assert.equal(result[2].classification.test('BG002 - Uraian SBU'), true);
});
test('rejects mixed or truncated business codes before creating requirements', ()=>{
  assert.throws(()=>loadRequiredClassifications({ SPSE_FLOW3_KBLI_CODES:'BG002' }), /tidak valid/);
  assert.throws(()=>loadRequiredClassifications({ SPSE_FLOW3_SBU_CODES:'41012' }), /tidak valid/);
  assert.deepEqual(loadRequiredClassifications({}), []);
});
