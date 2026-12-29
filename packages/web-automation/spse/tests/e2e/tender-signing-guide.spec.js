import { test, expect } from '@playwright/test';
import { handleTenderSigningPopup } from '../../tender/offer-signing.js';
import { TenderOfferPage } from '../../tender/offer.page.js';

// Local browser fixtures mirror the guide's visible states. No QA requests,
// real credentials, or real signature provider are used by these regressions.
const privyFixture = `<!doctype html><html><body><main></main><script>
  const screens = [
    '<button>Sign Document</button>',
    '<article>Surat Penawaran</article><button>Sign</button>',
    '<h1>Confirmation</h1><button>Back</button><button>Yes, continue</button>',
    '<h1>OTP code authorization</h1>' + Array.from({length:6}, () => '<input inputmode="numeric" maxlength="1">').join('') + '<button>Continue</button>',
    '<h1>Successful Signature Confirmation</h1><p>Your signature has been successfully verified</p>'
  ];
  let step = 0;
  function render() {
    document.querySelector('main').innerHTML = screens[step];
    for (const button of document.querySelectorAll('button,a')) button.onclick = async event => {
      event.preventDefault();
      if (button.textContent === 'Back') return;
      if (step === 3) {
        if ([...document.querySelectorAll('input')].map(el => el.value).join('') !== '246810') return;
        await fetch('https://guide.test/signed');
      }
      step++; render();
    };
  }
  render();
</script></body></html>`;

test('Privy mengikuti Sign Document, Sign, konfirmasi, OTP dan Continue hingga sukses', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.route('**/*', route => route.fulfill({ body: 'OK' }));
  await page.setContent(privyFixture);
  const result = await handleTenderSigningPopup(page, {
    otp: '246810',
    pollMs: 10
  });
  expect(result.completed).toBe(true);
  expect(result.steps).toEqual(['SIGN_DOCUMENT', 'SIGN', 'CONFIRM', 'OTP', 'VERIFY_OTP', 'SUCCESS']);
});

test('Privy berhenti meminta OTP tanpa menebak atau mengirim kode', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.setContent(privyFixture);
  await expect(handleTenderSigningPopup(page, { pollMs: 10 })).rejects.toHaveProperty('name', 'TenderSigningOtpRequiredError');
  await expect(page.locator('input').first()).toHaveValue('');
  await expect(page.getByText('Successful Signature Confirmation')).toHaveCount(0);
});

test('Sign Document dan Continue pada provider juga dapat berupa tautan', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.route('**/*', route => route.fulfill({ body: 'OK' }));
  await page.setContent(privyFixture
    .replace('<button>Sign Document</button>', '<a href="#document">Sign Document</a>')
    .replace('<button>Continue</button>', '<a href="#verify">Continue</a>'));
  const result = await handleTenderSigningPopup(page, {
    otp: '246810',
    pollMs: 10
  });
  expect(result.completed).toBe(true);
  expect(result.steps).toEqual(['SIGN_DOCUMENT', 'SIGN', 'CONFIRM', 'OTP', 'VERIFY_OTP', 'SUCCESS']);
});

test('OTP dapat diberikan kemudian tanpa menutup sesi penandatangan', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.route('**/*', route => route.fulfill({ body: 'OK' }));
  await page.setContent(privyFixture);
  let requested = 0;
  const progress = [];
  const result = await handleTenderSigningPopup(page, {
    pollMs: 10,
    requestOtp: async () => {
      requested++;
      await expect(page.getByText('OTP code authorization')).toBeVisible();
      return '246810';
    },
    onProgress: async step => progress.push(step),
  });
  expect(requested).toBe(1);
  expect(result.completed).toBe(true);
  expect(page.isClosed()).toBe(false);
  expect(progress).toEqual(['SIGN_DOCUMENT', 'SIGN', 'CONFIRM', 'VERIFY_OTP']);
  expect(JSON.stringify(progress)).not.toContain('246810');
});

test('OTP lima digit mengikuti jumlah kolom yang ditampilkan Privy QA', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.route('**/*', route => route.fulfill({ body: 'OK' }));
  await page.setContent(privyFixture.replace('length:6', 'length:5').replace("!== '246810'", "!== '24681'"));
  const result = await handleTenderSigningPopup(page, {
    pollMs: 10,
    requestOtp: async ({ length }) => {
      expect(length).toBe(5);
      return '24681';
    },
  });
  expect(result.completed).toBe(true);
  await expect(page.getByText('Successful Signature Confirmation')).toBeVisible();
});

test('konfirmasi sukses yang muncul saat menunggu OTP tidak mengisi ulang form yang sudah hilang', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.setContent(privyFixture);
  const result = await handleTenderSigningPopup(page, {
    pollMs: 10,
    requestOtp: async () => {
      await page.setContent('<h1>Successful Signature Confirmation</h1>');
      return '246810';
    },
  });
  expect(result.completed).toBe(true);
  expect(result.reconciledAfterOtpPrompt).toBe(true);
  expect(result.steps).not.toContain('OTP');
});

test('GenericError saat Ajukan Penawaran menghentikan alur sebelum membuka Privy', { tag: ['@QA-T2'] }, async ({ page }) => {
  await page.route('https://guide.test/**', async route => {
    if (new URL(route.request().url()).pathname === '/graphql') {
      return route.fulfill({
        json: {
          data: {
            procurementTenderOfferProcess: {
              __typename: 'GenericError',
              code: 'InternalServerError',
              reqId: 'qa-guide-failure',
              message: 'QA service failure',
            }
          }
        }
      });
    }
    return route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><main><button id="submit">Ajukan Penawaran</button></main><script>
      document.querySelector('#submit').onclick = () => {
        document.querySelector('main').innerHTML = '<button id="confirm">Ya, Konfirmasi</button>';
        document.querySelector('#confirm').onclick = () => fetch('/graphql', {
          method: 'POST', body: JSON.stringify({query: 'procurementTenderOfferProcess'})
        });
      };
    </script>`
    });
  });
  await page.goto('https://guide.test/uploader');
  const tabs = new Set();
  page.on('popup', tab => tabs.add(tab));
  const adapter = new TenderOfferPage(page, { tenderId: 'qa' }, {}, 'provider');
  await expect(adapter.signOffer(async () => {}, tabs)).rejects.toMatchObject({
    name: 'TenderSigningServiceError',
    serviceEvidence: {
      operation: 'procurementTenderOfferProcess',
      reqId: 'qa-guide-failure'
    },
  });
  expect(tabs.size).toBe(0);
});

for (const submitted of [true, false]) test(`kesalahan UI OTP hanya dipulihkan jika server ${submitted ? 'sudah' : 'belum'} SUBMITTED`, { tag: ['@QA-T2'] }, async ({ page, context }) => {
  const previousOtp = process.env.SPSE_TENDER_SIGNING_OTP;
  delete process.env.SPSE_TENDER_SIGNING_OTP;
  let providerOpened = false;
  try {
    await context.route('https://guide.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/privy') {
        providerOpened = true;
        return route.fulfill({
          contentType: 'text/html',
          body: '<h1>OTP code authorization</h1><input name="otp" maxlength="5"><button>Continue</button>'
        });
      }
      if (path === '/graphql') {
        const query = route.request().postDataJSON().query;
        const operation = query.includes('procurementTenderOfferSubmissionStatus') ? 'procurementTenderOfferSubmissionStatus' : 'procurementTenderOfferInitiateSign';
        const done = providerOpened && submitted;
        return route.fulfill({
          json: {
            data: {
              [operation]: {
                __typename: 'SubmissionStatusResponse',
                status: done ? 'SUBMITTED' : 'WAITING_ESIGN',
                submissionId: done ? null : 'qa',
                signingUrl: 'https://guide.test/privy',
              }
            }
          }
        });
      }
      if (path === '/spse/lelang/qa') return route.fulfill({
        contentType: 'text/html',
        body: '<h1>Paket QA</h1><section id="penawaran-info">Status penawaran : Sudah dikirim</section><a href="/receipt">Lihat Penawaran</a>'
      });
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><main><button id="consent">Setuju & Lanjut Tanda Tangan</button></main><script>
        document.querySelector('#consent').onclick = async () => {
          await fetch('/graphql', {method:'POST',body:JSON.stringify({query:'procurementTenderOfferInitiateSign'})});
          window.open('/privy');
          document.querySelector('main').innerHTML = '<h1>Dokumen Siap Ditandatangani</h1><button>Kembali ke SPSE</button>';
        };
      </script>`
      });
    });
    const popups = new Set();
    page.on('popup', popup => popups.add(popup));
    await page.goto('https://guide.test/uploader');
    const adapter = new TenderOfferPage(page, {
      tenderId: 'qa',
      packageName: 'Paket QA'
    }, {}, 'provider');
    const observed = await adapter.signOffer(async () => {}, popups)
      .then(result => ({ result }), error => ({ error }));
    expect(Boolean(observed.result?.providerResult.serverConfirmed)).toBe(submitted);
    expect(observed.result?.providerResult.providerUiError || observed.error?.name).toBe('TenderSigningOtpRequiredError');
    const final = submitted ? await adapter.verifyFinalSubmission('https://guide.test/spse/lelang/qa') : null;
    expect(final?.submission.status || 'WAITING_ESIGN').toBe(submitted ? 'SUBMITTED' : 'WAITING_ESIGN');
    expect(final?.submission.submissionId ?? null).toBeNull();
    expect(Boolean(final?.signedOfferAvailable)).toBe(submitted);
  } finally {
    if (previousOtp === undefined) delete process.env.SPSE_TENDER_SIGNING_OTP;
    else process.env.SPSE_TENDER_SIGNING_OTP = previousOtp;
  }
});

for (const blockPopup of [false, true]) test(`Privy terbuka saat popup ${blockPopup ? 'diblokir' : 'normal'}; completion diverifikasi di SPSE`, { tag: ['@QA-T2'] }, async ({ page, context }) => {
  let submitted = false;
  let providerVisits = 0;
  const oldOtp = process.env.SPSE_TENDER_SIGNING_OTP;
  process.env.SPSE_TENDER_SIGNING_OTP = '246810';
  try {
    await context.route('https://guide.test/**', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/privy') {
        providerVisits++;
        return route.fulfill({
          contentType: 'text/html',
          body: privyFixture
        });
      }
      if (url.pathname === '/signed') {
        submitted = true;
        return route.fulfill({ body: 'OK' });
      }
      if (url.pathname === '/graphql') {
        const query = route.request().postDataJSON().query;
        const operation = query.includes('procurementTenderOfferSubmissionStatus') ? 'procurementTenderOfferSubmissionStatus'
          : query.includes('procurementTenderOfferInitiateSign') ? 'procurementTenderOfferInitiateSign' : 'procurementTenderOfferProcess';
        return route.fulfill({
          json: {
            data: {
              [operation]: {
                __typename: 'SubmissionStatusResponse',
                status: submitted ? 'SUBMITTED' : 'WAITING_ESIGN',
                submissionId: 'qa-guide',
                signingUrl: 'https://guide.test/privy?token=private-session',
              }
            }
          }
        });
      }
      if (url.pathname === '/spse/lelang/qa') return route.fulfill({
        contentType: 'text/html',
        body: `<h1>Paket QA Guide</h1><section id="penawaran-info">Status penawaran : ${submitted ? 'Sudah Dikirim' : 'Belum Dikirim'}</section>`
      });
      return route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><main><button id="submit">Ajukan Penawaran</button></main><script>
        if (${blockPopup}) window.open = () => null;
        const root = document.querySelector('main');
        const request = name => fetch('/graphql', { method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify({query: name}) });
        document.querySelector('#submit').onclick = () => {
          root.innerHTML = '<button id="confirm">Ya, Konfirmasi</button>';
          document.querySelector('#confirm').onclick = async () => {
            await request('procurementTenderOfferProcess');
            root.innerHTML = '<button id="consent">Setuju & Lanjut Tanda Tangan</button>';
            document.querySelector('#consent').onclick = async () => {
              await request('procurementTenderOfferInitiateSign');
              window.open('/privy?token=private-session');
              root.innerHTML = '<h1>Dokumen Siap Ditandatangani</h1><button id="back">Kembali ke SPSE</button>';
              document.querySelector('#back').onclick = () => location.href = '/spse/lelang/qa';
            };
          };
        };
      </script>`
      });
    });
    const tabs = new Set();
    page.on('popup', tab => tabs.add(tab));
    await page.goto('https://guide.test/uploader');
    const adapter = new TenderOfferPage(page, {
      tenderId: 'qa',
      packageName: 'Paket QA Guide'
    }, {}, 'provider');
    const signing = await adapter.signOffer(async () => {}, tabs);
    expect(signing.providerResult.completed).toBe(true);
    expect(signing.providerOpened).toBe(true);
    expect(providerVisits).toBe(1);
    await expect(page.getByText('Dokumen Siap Ditandatangani')).toBeVisible();
    await expect(page.getByText('Dokumen Terkirim', { exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Kembali ke SPSE' }).click();
    const evidence = await adapter.verifyFinalSubmission('https://guide.test/spse/lelang/qa');
    expect(evidence.submission.status).toBe('SUBMITTED');
    expect(evidence.verifiedAfterReload).toBe(true);
  } finally {
    if (oldOtp === undefined) delete process.env.SPSE_TENDER_SIGNING_OTP;
    else process.env.SPSE_TENDER_SIGNING_OTP = oldOtp;
  }
});
