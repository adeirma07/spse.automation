import assert from 'node:assert/strict';
import test from 'node:test';
import { ContractPage } from '../pom/paket/contract.page.js';

function createPersistedContractPage({ contractNumber, scope, }) {
  const values = new Map([
    ['input[name="kontrak.kontrak_no"]', contractNumber],
    ['textarea[name="kontrak.kontrak_lingkup_pekerjaan"]', scope],
  ]);
  const form = {
    async waitFor() {},
    locator(selector) {
      return {
        async inputValue() {
          return values.get(selector) || '';
        },
      };
    },
  };
  return {
    url() {
      return 'https://example.test/spse/contract/detail';
    },
    async goto() {},
    locator(selector) {
      assert.equal(selector, '#formPerjanjian');
      return form;
    },
  };
}

test('validasi kontrak menerima nomor dan lingkup yang terbaca ulang', async () => {
  const data = {
    contractNumber: 'KONTRAK/PL/070/VIII/2026',
    scope: 'Pengadaan bahan kesehatan.',
  };
  const contractPage = new ContractPage(createPersistedContractPage({
    contractNumber: data.contractNumber,
    scope: data.scope,
  }));
  contractPage.detailUrl = 'https://example.test/spse/contract/detail';

  const evidence = await contractPage.validatePersisted(data);

  assert.equal(evidence.persisted, true);
  assert.equal(evidence.contractNumber, data.contractNumber);
});

test('validasi kontrak menolak nomor berbeda setelah reload', async () => {
  const contractPage = new ContractPage(createPersistedContractPage({
    contractNumber: 'KONTRAK/YANG-BERBEDA',
    scope: 'Pengadaan bahan kesehatan.',
  }));
  contractPage.detailUrl = 'https://example.test/spse/contract/detail';

  await assert.rejects(
    contractPage.validatePersisted({
      contractNumber: 'KONTRAK/PL/070/VIII/2026',
      scope: 'Pengadaan bahan kesehatan.',
    }),
    /Nomor Surat Perjanjian belum tersimpan/
  );
});
