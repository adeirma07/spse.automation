import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertTenderSigningResponse, waitForTenderOfferCompletion, tenderSigningUrl
} from '../tender/offer-signing.js';
import { tenderFailureEvidence } from '../tender/failure-evidence.js';
import { TenderOfferPage, tenderOfferTotal } from '../tender/offer.page.js';
import { assertTenderStageCompletion } from '../tender/completion.js';

test('TTE menolak HTTP 500, GraphQL errors, GenericError, dan hasil kosong', () => {
  const operation = 'procurementTenderOfferInitiateSign';
  for (const [status, payload] of [
    [500, null], [200, { errors: [{ message: 'InternalServerError' }] }],
    [200, {
      data: {
        [operation]: {
          __typename: 'GenericError',
          message: 'TTE tidak tersedia'
        }
      }
    }],
    [200, { data: {} }],
  ]) assert.throws(() => assertTenderSigningResponse(status, payload, operation), { name: 'TenderSigningServiceError' });
  const result = { signingUrl: 'https://example.test/sign' };
  assert.equal(assertTenderSigningResponse(200, { data: { [operation]: result } }, operation), result);
});

test('laporan kegagalan menyimpan request ID dan menutupi kredensial serta query autentikasi', () => {
  const error = new Error('Gagal secret-password OTP 123456 https://login.example.test/callback?token=sensitive');
  error.serviceEvidence = {
    operation: 'procurementTenderOfferInitiateSign',
    httpStatus: 200,
    code: 'InternalServerError',
    reqId: 'qa-request'
  };
  const report = tenderFailureEvidence(error, {
    SPSE_PROVIDER_PASSWORD: 'secret-password',
    SPSE_TENDER_SIGNING_OTP: '123456'
  });
  assert.doesNotMatch(JSON.stringify(report), /secret-password|123456|sensitive/);
  assert.equal(report.service.reqId, 'qa-request');
  assert.match(report.message, /https:\/\/login.example.test\/callback/);
});

test('gangguan TTE dicatat BLOCKED dan permintaan OTP dicatat PENDING_USER_ACTION', () => {
  const error = new Error('QA failure');
  for (const name of ['TenderSigningServiceError', 'TenderSigningPendingError', 'TenderSigningAccountError']) {
    error.name = name;
    assert.equal(tenderFailureEvidence(error, {}).status, 'BLOCKED');
  }
  error.name = 'TenderSigningOtpRequiredError';
  assert.equal(tenderFailureEvidence(error, {}).status, 'PENDING_USER_ACTION');
  error.name = 'Error';
  assert.equal(tenderFailureEvidence(error, {}).status, 'FAILED');
});

test('callback terlambat harus menunggu SUBMITTED dan status UI terkirim sekaligus', async () => {
  const observations = [
    {
      statusAfter: 'Status penawaran : Belum Dikirim',
      submission: {
        status: 'WAITING_ESIGN',
        submissionId: 'qa'
      }
    },
    {
      statusAfter: 'Dokumen Siap Ditandatangani',
      submission: {
        status: 'SUBMITTED',
        submissionId: 'qa'
      }
    },
    {
      statusAfter: 'Status penawaran : Sudah Dikirim',
      submission: {
        status: 'SUBMITTED',
        submissionId: 'qa'
      }
    },
  ];
  let reads = 0;
  const result = await waitForTenderOfferCompletion(async () => observations[reads++], { pollMs: 1 });
  assert.equal(reads, 3);
  assert.equal(result.verifiedAfterReload, true);
});

test('pending TTE atau SUBMITTED tanpa ID tidak boleh selesai pada batas waktu', async () => {
  for (const submission of [{
    status: 'WAITING_ESIGN',
    submissionId: 'qa'
  }, { status: 'SUBMITTED' }]) {
    await assert.rejects(waitForTenderOfferCompletion(async () => ({
      statusAfter: 'Status penawaran : Sudah Dikirim',
      submission,
    }), { timeoutMs: 0 }), { name: 'TenderSigningPendingError' });
  }
});

test('SUBMITTED dengan ID null memerlukan UI terkirim dan Lihat Penawaran setelah reload', async () => {
  const evidence = {
    statusAfter: 'Status penawaran : Sudah dikirim',
    submission: {
      status: 'SUBMITTED',
      submissionId: null
    },
    signedOfferAvailable: true,
    verifiedAfterReload: true,
  };
  assert.equal(assertTenderStageCompletion('offer2', evidence), evidence);
  const read = await waitForTenderOfferCompletion(async () => evidence, { timeoutMs: 0 });
  assert.equal(read.submission.submissionId, null);
  assert.throws(() => assertTenderStageCompletion('offer2', {
    ...evidence,
    signedOfferAvailable: false
  }));
  assert.throws(() => assertTenderStageCompletion('offer2', {
    ...evidence,
    statusAfter: 'Belum Dikirim'
  }));
  assert.throws(() => assertTenderStageCompletion('offer2', {
    ...evidence,
    submission: { status: 'WAITING_ESIGN' }
  }));
});

test('total Excel dibaca dalam format rupiah dan tidak mengambil subtotal lain', () => {
  assert.equal(tenderOfferTotal('Harga Satuan Rp 5.000 Total (Termasuk Pajak): Rp 1.900.000,00'), 1900000);
  assert.equal(tenderOfferTotal('Total (Termasuk Pajak) : Rp 1.234,56'), 1234.56);
  assert.equal(tenderOfferTotal('Harga Satuan Rp 5.000'), null);
});

test('Privy hanya dibuka dari URL HTTPS yang diberikan server, bukan URL contoh atau kosong', () => {
  for (const signingUrl of [undefined, '', 'javascript:alert(1)', 'http://sign.example.test/', 'https://user:password@sign.example.test/']) {
    assert.throws(() => tenderSigningUrl({ signingUrl }), { name: 'TenderSigningServiceError' });
  }
  assert.equal(tenderSigningUrl({ signingUrl: 'https://sign.example.test/session?token=private' }), 'https://sign.example.test/session?token=private');
});

test('laporan navigasi Privy hanya menyimpan origin tanpa token sesi', () => {
  const error = new Error('Provider tidak dapat dimuat');
  error.name = 'TenderSigningNavigationError';
  error.providerEvidence = {
    opened: false,
    origin: 'https://sign.example.test/session?token=private'
  };
  const report = tenderFailureEvidence(error, {});
  assert.equal(report.status, 'BLOCKED');
  assert.deepEqual(report.provider, {
    opened: false,
    origin: 'https://sign.example.test'
  });
  assert.doesNotMatch(JSON.stringify(report), /private|session\?/);
  error.providerEvidence.origin = 'null';
  assert.equal(tenderFailureEvidence(error, {}).provider.origin, null);
});

test('verifyFinalSubmission memulihkan sesi penyedia otomatis ketika GraphQL mengembalikan HTTP 401 pasca-TTE', async () => {
  let evaluateCalls = 0;
  let reauthCalls = 0;
  const mockPage = {
    async goto() {},
    async reload() {},
    getByRole() {
      return {
        or() {
          return {
            first() {
              return {
                async isVisible() {
                  return true;
                },
              };
            },
          };
        },
      };
    },
    async evaluate() {
      evaluateCalls += 1;
      if (evaluateCalls === 1) {
        return {
          status: 401,
          payload: {
            errors: [{
              message: 'ERR_UNAUTHORIZED',
              extensions: { code: 'ERR_UNAUTHORIZED' },
            }],
          },
        };
      }
      return {
        status: 200,
        payload: {
          data: {
            procurementTenderOfferSubmissionStatus: {
              __typename: 'SubmissionStatusResponse',
              status: 'SUBMITTED',
              submissionId: 'qa-submission-1',
            },
          },
        },
      };
    },
  };
  const offerPage = new TenderOfferPage(
    mockPage,
    { tenderId: 'qa-tender-1' },
    {},
    'provider',
  );
  offerPage.readOfferInfoText = async () => 'Status penawaran : Sudah Dikirim';
  const result = await offerPage.verifyFinalSubmission('https://qa.example.test/spse/lelang/qa-tender-1', {
    reauthenticate: async currentPage => {
      reauthCalls += 1;
      return currentPage;
    },
  });
  assert.equal(reauthCalls, 1);
  assert.equal(evaluateCalls, 2);
  assert.equal(result.verifiedAfterReload, true);
  assert.equal(result.submission.status, 'SUBMITTED');
});

test('tenderOfferTotal membaca format Rp dengan maupun tanpa titik', () => {
  assert.equal(tenderOfferTotal('Total (Termasuk Pajak) : Rp 1.850.000,00'), 1850000);
  assert.equal(tenderOfferTotal('Total (Termasuk Pajak) : Rp. 1.850.000,00'), 1850000);
});
