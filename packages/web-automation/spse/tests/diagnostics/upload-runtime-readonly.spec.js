import { test } from '../../fixtures/base.fixture.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';

test('BA upload runtime read-only', { tag: ['@QA-T1'] }, async ({ page, spseBaseUrl }, testInfo) => {
  test.setTimeout(240000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message.replace(/https?:\/\/\S+/g, '[url]')));
  const login = new PokjaLoginPage(page);
  const active = await login.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD
  }, spseBaseUrl);
  await active.goto('https://pengadaan.eproc.dev/spse/nontender/01M4WM2NA8PG3WQ1QBZHPTE6N4/uploadbareviu');
  await active.locator('#dok').waitFor({
    state:'attached',
    timeout:60000
  });
  await active.waitForLoadState('load');
  const state = () => ({
    upload: typeof window.uploadFlowFormNoACL,
    check: typeof window.checkUploadStatusForm,
    jquery: typeof window.jQuery,
    ajax: typeof window.jQuery?.ajax,
    lexicalUpload: typeof uploadFlowFormNoACL,
    scripts: [...document.scripts].map(script => ({
      src:script.src ? new URL(script.src).pathname : '',
      type:script.type
    })),
    changeHandlers: window.jQuery?._data(document, 'events')?.change?.map(handler=>handler.selector) || [],
  });
  const initial = await active.evaluate(state);
  await active.waitForTimeout(5000);
  await testInfo.attach('upload-runtime', {
    body: JSON.stringify({
      initial,
      settled: await active.evaluate(state),
      errors
    }),
    contentType: 'application/json',
  });
  await active.screenshot({
    path:testInfo.outputPath('upload-runtime.png'),
    fullPage:true
  });
});
