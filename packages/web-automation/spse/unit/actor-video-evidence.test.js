import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createActorEvidenceContext, closeActorEvidenceContext } from '../utils/actor-video-evidence.js';

function configure(t, value) {
  const previous = process.env.SPSE_RECORD_ACTOR_VIDEOS;
  process.env.SPSE_RECORD_ACTOR_VIDEOS = value;
  t.after(() => {
    if (previous === undefined) delete process.env.SPSE_RECORD_ACTOR_VIDEOS;
    else process.env.SPSE_RECORD_ACTOR_VIDEOS = previous;
  });
}

test('isolated actor evidence retains videos from both the main page and popup', async t => {
  configure(t, 'true');
  let options;
  let listener;
  let closed = false;
  const attachments = [];
  const context = {
    on(event, callback) {
      assert.equal(event, 'page');
      listener = callback;
    },
    async close() { closed = true; },
  };
  const browser = {
    async newContext(value) {
      options = value;
      return context;
    }
  };
  const info = {
    outputPath: value => `/tmp/${value}`,
    async attach(name, attachment) {
      attachments.push({
        name,
        ...attachment
      });
    },
  };
  await createActorEvidenceContext(browser, info, 'pokja-2', { timezoneId: 'Asia/Jakarta' });
  for (const name of ['main', 'popup']) listener({
    video: () => ({
      async path() {
        assert.equal(closed, true);
        return `/tmp/${name}.webm`;
      }
    }),
  });
  await closeActorEvidenceContext(context, info);
  assert.equal(options.timezoneId, 'Asia/Jakarta');
  assert.equal(options.recordVideo.dir, '/tmp/actor-video-pokja-2');
  assert.deepEqual(attachments.map(item => item.path), ['/tmp/main.webm', '/tmp/popup.webm']);
});

test('ordinary contexts are unchanged when actor video capture is disabled', async t => {
  configure(t, 'false');
  const expected = { timezoneId: 'Asia/Jakarta' };
  const context = { async close() {} };
  const browser = {
    async newContext(options) {
      assert.deepEqual(options, expected);
      return context;
    }
  };
  await createActorEvidenceContext(browser, null, 'pokja-1', expected);
  await closeActorEvidenceContext(context, null);
});
