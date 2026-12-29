import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ExplanationPage } from '../pom/paket/explanation.page.js';

test('resume reconciles refreshed questions without duplicate writes', async t => {
  let reloads = 0;
  const forum = new ExplanationPage({
    reload: async () => {
      reloads++;
    }
  });
  let checks = 0;
  t.mock.method(forum, 'hasStoredQuestion', async () => ++checks > 1);
  t.mock.method(forum, 'readCounters', async () => ({
    questions: 1,
    explanations: 0
  }));
  t.mock.method(forum, 'sendQuestion', async () => assert.fail('duplicate submission'));
  const result = await forum.ensureQuestion({ text: 'QA question' }, 1);
  assert.equal(result.created, false);
  assert.equal(reloads, 1);
});

test('question lookup propagates browser failures instead of treating them as absent', async t => {
  const forum = new ExplanationPage({});
  t.mock.method(forum, 'getQuestionPanel', () => ({
    waitFor: async () => {
      throw new Error('page closed');
    }
  }));
  await assert.rejects(forum.hasStoredQuestion({ text: 'QA question' }), /page closed/);
});

test('confirmed absence permits exactly one submission', async t => {
  const forum = new ExplanationPage({ reload: async () => {} });
  t.mock.method(forum, 'hasStoredQuestion', async () => false);
  t.mock.method(forum, 'readCounters', async () => ({
    questions: 0,
    explanations: 0
  }));
  const send = t.mock.method(forum, 'sendQuestion', async () => ({
    questions: 1,
    explanations: 0
  }));
  assert.equal((await forum.ensureQuestion({ text: 'QA question' }, 1)).created, true);
  assert.equal(send.mock.callCount(), 1);
});
