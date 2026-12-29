import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setUploadFileWithoutManualDialog } from '../utils/upload-file-input.js';

test('intercept picker before click; select file exactly once', async () => {
  const calls = [];
  const page = {
    waitForEvent: () => {
      calls.push('listen');
      return Promise.resolve({ setFiles: async path => calls.push(`choose:${path}`) });
    }
  };
  const input = {
    dispatchEvent: async () => calls.push('click'),
    setInputFiles: async () => calls.push('unexpected-direct-input'),
  };
  assert.equal(await setUploadFileWithoutManualDialog(page, input, 'test.pdf'), 'filechooser');
  assert.deepEqual(calls, ['listen', 'click', 'choose:test.pdf']);
});

test('no native picker: use direct file input exactly once', async () => {
  const calls = [];
  const page = { waitForEvent: () => Promise.reject(Object.assign(new Error(), { name: 'TimeoutError' })) };
  const input = {
    dispatchEvent: async () => calls.push('click'),
    setInputFiles: async path => calls.push(`input:${path}`),
  };
  assert.equal(await setUploadFileWithoutManualDialog(page, input, 'test.pdf'), 'input');
  assert.deepEqual(calls, ['click', 'input:test.pdf']);
});

test('do not swallow browser errors as a picker timeout', async () => {
  const failure = new Error('page closed');
  const page = { waitForEvent: () => Promise.reject(failure) };
  const input = {
    dispatchEvent: async () => {},
    setInputFiles: async () => assert.fail('must not set files')
  };
  await assert.rejects(setUploadFileWithoutManualDialog(page, input, 'test.pdf'), failure);
});
