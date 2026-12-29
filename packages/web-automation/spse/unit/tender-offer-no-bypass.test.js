import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { TenderOfferPage } from '../tender/offer.page.js';

test('adapter Cirebon tetap menjalankan UI untuk penyedia utama dan penyedia kedua', async t => {
  const previousScenario = process.env.SPSE_TENDER_SCENARIO;
  const previousFlag = process.env.SPSE_TENDER_OPSI_B;
  process.env.SPSE_TENDER_SCENARIO = 'cirebon-dishub';
  process.env.SPSE_TENDER_OPSI_B = 'true';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tender-no-bypass-'));
  const file = path.join(dir, 'fixture.pdf');
  fs.writeFileSync(file, 'fixture used before UI upload');
  t.after(() => {
    fs.rmSync(dir, {
      recursive: true,
      force: true
    });
    if (previousScenario === undefined) delete process.env.SPSE_TENDER_SCENARIO;
    else process.env.SPSE_TENDER_SCENARIO = previousScenario;
    if (previousFlag === undefined) delete process.env.SPSE_TENDER_OPSI_B;
    else process.env.SPSE_TENDER_OPSI_B = previousFlag;
  });
  for (const actor of ['provider', 'provider2', 'provider3']) {
    const page = {
      async goto() {},
      locator() {
        return {
          async innerText() {
            return 'Paket QA';
          }
        };
      },
      getByRole() { throw new Error('UI uploader reached'); },
      async evaluate() {
        return {
          status: 200,
          payload: {
            data: {
              procurementTenderOfferSubmissionStatus: {
                __typename: 'SubmissionStatusResponse',
                status: 'WAITING_ESIGN',
                submissionId: 'qa-pending',
              }
            }
          }
        };
      },
    };
    const adapter = new TenderOfferPage(page, {
      tenderId: 'qa',
      packageName: 'Paket QA',
      baseUrl: 'https://qa.example.test/spse/'
    }, {
      offer: { prices: { [actor]: 100 } },
      providerQualification: { otherRequirementFile: file },
    }, actor);
    adapter.alignOfferScheduleClock = async () => ({});
    adapter.readOfferInfoText = async () => 'Status penawaran : Belum Dikirim';
    await assert.rejects(adapter.run(), /UI uploader reached/, actor);
  }
});

test('server SUBMITTED menghentikan unggah ulang meski status UI belum diperbarui', async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tender-submitted-'));
  const file = path.join(directory, 'fixture.pdf');
  fs.writeFileSync(file, 'QA fixture');
  t.after(() => fs.rmSync(directory, {
    recursive: true,
    force: true
  }));
  const page = {
    async goto() {},
    locator() {
      const innerText = async () => 'Paket QA';
      return { innerText };
    },
    getByRole() { throw new Error('Unggah ulang tidak boleh dicapai'); },
    async evaluate() {
      return {
        status: 200,
        payload: {
          data: {
            procurementTenderOfferSubmissionStatus: {
              __typename: 'SubmissionStatusResponse',
              status: 'SUBMITTED',
              submissionId: null,
            }
          }
        }
      };
    },
  };
  const adapter = new TenderOfferPage(page, {
    tenderId: 'qa',
    packageName: 'Paket QA',
    baseUrl: 'https://qa.example.test/spse/'
  }, {
    offer: { prices: { provider: 100 } },
    providerQualification: { otherRequirementFile: file },
  }, 'provider');
  adapter.alignOfferScheduleClock = async () => ({});
  adapter.readOfferInfoText = async () => 'Status penawaran : Belum Dikirim';
  adapter.verifyFinalSubmission = async () => {
    throw new Error('Verifikasi tanpa upload');
  };
  await assert.rejects(adapter.run(), /Verifikasi tanpa upload/);
});
