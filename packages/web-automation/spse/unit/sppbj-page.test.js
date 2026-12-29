import assert from 'node:assert/strict';
import test from 'node:test';
import { SppbjPage } from '../pom/paket/sppbj.page.js';

const SPPBJ_ID = '01M0JSP7MAEH2738S3E9BH9P76';
const OTHER_SPPBJ_ID = '01M0JSP7MAEH2738S3E9BH9P77';

function createPageWithSavedSppbj(sppbjId) {
  const navigations = [];
  const numberLink = {
    async isVisible() {
      return true;
    },
    async count() {
      return 1;
    },
    nth() {
      return this;
    },
    async getAttribute(name) {
      return name === 'href'
        ? `/spse/sppbj-pl/sppbjppkpl?sppbjId=${sppbjId}`
        : null;
    },
  };
  const invisibleCandidate = {
    first() {
      return this;
    },
    async isVisible() {
      return false;
    },
  };
  return {
    navigations,
    page: {
      url() {
        return 'https://example.test/spse/';
      },
      async goto(url) {
        navigations.push(url);
      },
      getByRole() {
        return numberLink;
      },
      locator() {
        return invisibleCandidate;
      },
    },
  };
}

test('Daftar SPPBJ memvalidasi ID handoff untuk paket yang sama', async () => {
  const { page, navigations } = createPageWithSavedSppbj(SPPBJ_ID);
  const sppbjPage = new SppbjPage(page);
  sppbjPage.procurementPackageId = '01M0JHDKRDKRM4VSAR79Q58CS6';
  sppbjPage.sppbjNumber = 'SPPBJ/PL/070/VIII/2026';

  const result = await sppbjPage.verifySavedSppbj(SPPBJ_ID);

  assert.equal(result.sppbjId, SPPBJ_ID);
  assert.equal(result.source, 'response_or_redirect_and_list');
  assert.match(result.detailUrl, new RegExp(`sppbjId=${SPPBJ_ID}$`));
  assert.match(navigations[0], /listsppbjpl\?plId=01M0JHD/);
});

test('ID response yang tidak sama dengan daftar SPPBJ ditolak', async () => {
  const { page } = createPageWithSavedSppbj(SPPBJ_ID);
  const sppbjPage = new SppbjPage(page);
  sppbjPage.procurementPackageId = '01M0JHDKRDKRM4VSAR79Q58CS6';
  sppbjPage.sppbjNumber = 'SPPBJ/PL/070/VIII/2026';

  await assert.rejects(
    sppbjPage.verifySavedSppbj(OTHER_SPPBJ_ID),
    /ID tidak dapat divalidasi/
  );
});

test('validasi SPPBJ menolak nomor yang berubah setelah reload', async () => {
  const page = {
    url() {
      return 'https://example.test/spse/sppbj/detail';
    },
    async goto() {},
    locator(selector) {
      assert.equal(selector, '#formSppbj');
      return {
        async waitFor() {},
        locator(inputSelector) {
          const values = {
            'input[name="sppbj.sppbj_no"]': 'SPPBJ/YANG-BERBEDA',
            'input[name="sppbj.sppbj_lamp"]': '1 berkas',
            'input[name="sppbj.sppbj_tgl_kirim"]': '03-09-2026',
            'input[name="sppbj.sppbj_kota"]': 'Cirebon',
            'input[name="sppbj.jabatan_ppk_sppbj"]': 'PPK',
            'input[name="sppbj.alamat_satker"]': 'Alamat',
            'input[name="sppbj.jaminan_pelaksanaan"]': '0,00',
            'input[name="sppbj.masa_berlaku_jaminan"]': '0',
          };
          assert.ok(Object.hasOwn(values, inputSelector));
          return {
            async count() {
              return 1;
            },
            async inputValue() {
              return values[inputSelector];
            },
          };
        },
      };
    },
  };
  const sppbjPage = new SppbjPage(page);
  sppbjPage.sppbjNumber = 'SPPBJ/PL/070/VIII/2026';

  await assert.rejects(
    sppbjPage.validatePersistedSppbj(
      'https://example.test/spse/sppbj/detail'
    ),
    /Nomor SPPBJ belum tersimpan/
  );
});

test('pencarian resume berhenti ketika daftar SPPBJ tidak diizinkan', async () => {
  const page = {
    url() {
      return 'https://example.test/spse/';
    },
    async goto() {},
    locator(selector) {
      assert.equal(selector, 'body');
      return {
        async innerText() {
          return 'Anda tidak diizinkan membuka halaman ini';
        },
      };
    },
  };
  const sppbjPage = new SppbjPage(page);

  await assert.rejects(
    sppbjPage.findExisting({ procurementPackageId: '01M0JHDKRDKRM4VSAR79Q58CS6', }, 'SPPBJ/PL/070/VIII/2026'),
    /tidak dapat diakses/
  );
});
