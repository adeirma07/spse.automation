/* eslint-disable test-tagging/require-valid-tag, playwright/no-conditional-expect -- Local protocol regressions use generated cases and are not Zephyr test cases. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { TenderWinnerPage } from '../../tender/winner.page.js';
import { TenderBeritaAcaraPage } from '../../tender/berita-acara.page.js';
import { TenderApprovalPage } from '../../tender/approval.page.js';
import { TenderOpeningPage } from '../../tender/opening.page.js';
import { TenderSppbjPage } from '../../tender/sppbj.page.js';
import { TenderContractPage } from '../../tender/contract.page.js';
import { assertTenderStageCompletion } from '../../tender/completion.js';
import {
  state, scenario, finalEvidence, evaluationHtml, publicationHtml, listHtml, manualEkontrakProgress
} from '../../unit/helpers/tender-finalization.fixture.js';

const listPath = '/spse/sppbj/sppbjppk';
const detailPath = '/spse/sppbj/sppbjppkdetil';
const contractPath = '/spse/surat-perjanjian/suratperjanjianppk';
const sppbjForm = '<form id="formSppbj" method="post" action="/spse/sppbj/simpansppbj"><input name="sppbj.sppbj_no" value="QA/SPPBJ/01"><input name="sppbj.sppbj_kota"><button name="simpan" type="submit">Simpan</button></form>';
const contractForm = '<form id="formPerjanjian" method="post" action="/spse/surat-perjanjian/simpan"><input name="kontrak.kontrak_no" value="QA/KTR/01"><input id="nilaiKontrak_f" value="1850000,00" disabled></form>';
const lateState = () => ({
  ...state,
  evidence: {
    winner: finalEvidence('winner'),
    sppbj: finalEvidence('sppbj')
  }
});

for (const mode of ['missing', 'matching', 'changed']) {
  test(`berita acara memakai dialog AJAX dan bukti sesudah reload: ${mode}`, async ({ page }) => {
    let saved = false;
    let submissions = 0;
    const kind = 'UPLOAD_BA_HASIL_LELANG';
    const formPath = `/spse/berita_acara/qa-tender/formba?jenis=${kind}&aksi=upload`;
    const card = () => `<h1>Tender QA</h1><div class="card"><div class="card-header">Berita Acara Hasil Pemilihan</div>
      ${saved && mode !== 'missing' ? '<a href="/spse/dokumen/bahp.pdf">datatest.pdf (30 Oktober 2026)</a>' : ''}
      <a class="btn-ba" value="${kind}" data-aksi="upload" href="${formPath}" onclick="event.preventDefault();fetch(this.href,{headers:{'X-Requested-With':'XMLHttpRequest'}}).then(r=>r.text()).then(h=>document.querySelector('#dialog').innerHTML=h)">Upload</a></div><div id="dialog"></div>`;
    await serve(page, {
      handler: async (route, url, request) => {
        if (url.pathname === '/spse/lelang/qa-tender') {
          await route.fulfill({
            contentType: 'text/html',
            body: card()
          });
        } else if (url.pathname.endsWith('/formba')) {
          expect(request.headers()['x-requested-with']).toBe('XMLHttpRequest');
          await route.fulfill({
            contentType: 'text/html',
            body: `<form id="form-upload-ba" method="post" action="/spse/berita_acara/qa-tender/uploadbasubmit">
          <input name="jenis" type="hidden" value="${kind}"><input name="no"><input name="tanggal"><textarea name="info"></textarea>
          <input id="dok" type="file" onchange="document.querySelector('#fileId').value='qa-file';document.querySelector('#path').value='qa.pdf'">
          <input id="fileId"><input id="path"><a id="btn-cetak-dokumen" href="#" onclick="event.preventDefault();this.closest('form').requestSubmit()">Upload Berita Acara</a></form>`
          });
        } else if (url.pathname.endsWith('/uploadbasubmit')) {
          saved = true;
          submissions += 1;
          await route.fulfill({
            contentType: 'text/html',
            body: card()
          });
        } else if (url.pathname.endsWith('bahp.pdf')) {
          await route.fulfill({
            contentType: 'application/pdf',
            body: mode === 'changed' ? '%PDF-1.4 Wrong document' : fs.readFileSync('../common-module/fixtures/documents/datatest.pdf')
          });
        } else return false;
        return true;
      }
    });
    const document = {
      kind,
      number: 'QA/BA/01',
      date: '13-11-2026',
      file: '../common-module/fixtures/documents/datatest.pdf'
    };
    const adapter = new TenderBeritaAcaraPage(page, state);
    const promise = adapter.ensure(document);
    if (mode === 'matching') {
      expect((await promise).persistedAfterReload).toBe(true);
      expect((await adapter.ensure(document)).persistedAfterReload).toBe(true);
      expect(submissions).toBe(1);
    } else await expect(promise).rejects.toThrow(mode === 'changed' ? 'berbeda dari PDF QA' : 'belum unik pada server');
  });
}

async function serve(page, options = {}) {
  await page.context().route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== new URL(state.baseUrl).origin) throw new Error(`Permintaan eksternal pada regresi lokal: ${url.origin}`);
    const custom = await options.handler?.(route, url, request);
    if (custom) return;
    if (url.pathname.endsWith('bahp.pdf')) {
      await route.fulfill({
        contentType: 'application/pdf',
        body: '%PDF-1.4 QA'
      });
      return;
    }
    const pages = {
      '/spse/evaluasi/qa-tender': options.evaluation || evaluationHtml(),
      '/spse/lelang/qa-tender': options.publication || publicationHtml,
      [listPath]: options.list || listHtml(),
      [detailPath]: options.detail || sppbjForm,
      [contractPath]: options.contract || contractForm,
    };
    await route.fulfill({
      contentType: 'text/html',
      body: pages[url.pathname] || '<h1>Form tidak tersedia</h1>'
    });
  });
}

test('pemenang tidak selesai saat server menampilkan Belum Ada Pemenang', async ({ page }) => {
  await serve(page, { publication: '<h1>Tender QA</h1>Belum Ada Pemenang' });
  await expect(new TenderWinnerPage(page, lateState(), scenario).verify()).rejects.toThrow('Belum Ada Pemenang');
});

for (const saved of [false, true]) {
  test(`pengumuman peringkat baru membutuhkan BAHP tersimpan: ${saved}`, async ({ page }) => {
    await serve(page, {
      publication: `<h1>Tender QA</h1><h2>Pengumuman Pemenang</h2>
      <table><tr><td>Urutan 1 <i class="fa fa-star"></i><br>* Pemenang Hasil Evaluasi</td>
      <td>Peserta B<br><small>KOTA CIREBON</small></td></tr></table>
      <div class="card"><div class="card-header">Berita Acara Hasil Pemilihan
      <a href="/spse/formba?aksi=cetak">Cetak</a><a href="/spse/formba?aksi=upload">Upload</a></div>
      ${saved ? '<a href="/spse/dokumen/bahp.pdf">berita-acara-qa.pdf</a>' : ''}</div>`
    });
    const adapter = new TenderWinnerPage(page, lateState(), scenario);
    if (saved) expect((await adapter.verify()).announced).toBe(true);
    else await expect(adapter.verify()).rejects.toThrow('dokumen BAHP belum tersedia');
  });
}

for (const mode of ['processing-then-ready', 'processing', 'service-error']) {
  test(`pembukaan Tender menangani ${mode} dari server`, async ({ page }) => {
    let attempts = 0;
    const accounts = [1, 2, 3].map(index => ({ username: `provider${index}@example.test` }));
    const items = accounts.map((account, index) => ({
      participantId: `participant-${index}`,
      fileId: `file-${index}`,
      participantIdentity: { email: account.username },
      status: 'DONE_SCANNING',
      docType: 'TECHNICAL_ADMINISTRATION_PRICE'
    }));
    await page.context().route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.pathname === '/graphql') {
        attempts += 1;
        const result = mode === 'processing-then-ready' && attempts >= 3
          ? {
            __typename: 'TenderOfferOpenResponse',
            items
          }
          : {
            __typename: 'GenericError',
            code: mode === 'service-error' ? 'InternalServerError' : 'Processing',
            message: 'document is still being scanned',
            reqId: 'qa-request'
          };
        await route.fulfill({ json: { data: { procurementTenderOfferOpen: result } } });
      } else {
        const body = JSON.stringify({
          query: 'mutation { procurementTenderOfferOpen }',
          variables: {
            tenderId: state.tenderId,
            docType: 'TECHNICAL_ADMINISTRATION_PRICE'
          }
        });
        await route.fulfill({
          contentType: 'text/html',
          body: `<h1>Tender QA</h1><script>fetch('/graphql',{method:'POST',headers:{'content-type':'application/json'},body:${JSON.stringify(body)}})</script>`
        });
      }
    });
    const adapter = new TenderOpeningPage(page, state, {
      providerAccounts: accounts,
      opening: {
        timeoutMs: 1200,
        retryMs: 100
      }
    });
    if (mode === 'processing-then-ready') {
      const evidence = await adapter.verify();
      expect(evidence.participantCount).toBe(3);
      expect(evidence.verifiedAfterReload).toBe(true);
      expect(attempts).toBeGreaterThanOrEqual(4);
    } else {
      await expect(adapter.verify()).rejects.toThrow(mode === 'service-error' ? /Layanan/ : /masih diproses/);
    }
  });
}

test('pengumuman yang sudah aktif tidak membutuhkan halaman edit yang dikunci', async ({ page }) => {
  await serve(page, { publication: '<main id="main">qa-tender Tender QA<table><tr><td>Tahap Tender Saat Ini</td><td>Pengumuman Pascakualifikasi</td></tr></table></main>' });
  const approvedState = {
    ...state,
    evidence: {
      approval3: {
        approvals: scenario.pokjaMembers.map(memberName => ({
          memberName,
          approved: true
        }))
      }
    }
  };
  const adapter = new TenderApprovalPage(page, approvedState, scenario);
  const result = await adapter.announce(() => {
    throw new Error('Pengumuman tidak boleh dikirim ulang');
  });
  expect(result.announced).toBe(true);
  expect(result.submittedThisRun).toBe(false);
});

test('detail yang belum diumumkan tidak boleh melewati kegagalan halaman edit', async ({ page }) => {
  await serve(page, {
    publication: '<main id="main">qa-tender Tender QA<table><tr><td>Tahap Tender Saat Ini</td><td>Persiapan Tender</td></tr></table></main>',
    handler: async (route, url) => {
      if (!url.pathname.endsWith('/edit')) return false;
      await route.fulfill({
        status: 403,
        body: 'Forbidden'
      });
      return true;
    }
  });
  await expect(new TenderApprovalPage(page, state, scenario).announce()).rejects.toThrow('HTTP 403');
});

test('persetujuan Pokja yang tertunda menghentikan pemenang', async ({ page }) => {
  await serve(page, { evaluation: evaluationHtml({ approved: false }) });
  await expect(new TenderWinnerPage(page, lateState(), scenario).verify()).rejects.toThrow('seluruh Pokja');
});

test('peringkat pertama mengikuti harga server dan tidak mengikuti urutan nama', async ({ page }) => {
  await serve(page);
  const evidence = await new TenderWinnerPage(page, lateState(), scenario).verify();
  expect(evidence.winnerName).toBe('Peserta B');
  expect(evidence.winnerPrice).toBe(1850000);
  expect(() => assertTenderStageCompletion('winner', evidence, state)).not.toThrow();
});

for (const presentation of ['modal', 'page']) {
  test(`form penetapan Tender ${presentation} memakai field nilai[index].nev_urutan`, async ({ page }) => {
    const form = `<form id="formPenetapan" method="post" action="/spse/evaluasi/qa-tender/submit_penetapan_konstruksi"><table><tbody>${['A', 'B', 'C'].map((name, index) => `<tr><td>${index + 1}</td><td>Peserta ${name}<span class="badge-oap">Pelaku Usaha OAP</span><br><small>Alamat QA</small></td><td><input type="checkbox" checked></td><td><input name="nilai[${index}].nev_urutan"></td></tr>`).join('')}</tbody></table><button id="simpan">Simpan</button></form>`;
    await serve(page, {
      evaluation: `<h1>Hasil Evaluasi</h1><a href="/spse/evaluasi/qa-tender/penetapan" ${presentation === 'modal' ? 'data-modal="true" onclick="event.preventDefault();document.getElementById(\'myModal\').hidden=false"' : ''}>Penetapan Pemenang</a><div id="myModal" hidden>${form}</div>`,
      handler: async (route, url) => {
        if (!url.pathname.endsWith('/penetapan')) return false;
        await route.fulfill({
          contentType: 'text/html',
          body: form
        });
        return true;
      }
    });
    await page.goto(`${state.baseUrl}evaluasi/qa-tender`);
    const adapter = new TenderWinnerPage(page, state, scenario);
    const ranked = await adapter.openAndRank([{
      id: 'b',
      name: 'Peserta B'
    }, {
      id: 'a',
      name: 'Peserta A'
    }, {
      id: 'c',
      name: 'Peserta C'
    }]);
    await expect(ranked.locator('[name="nilai[0].nev_urutan"]')).toHaveValue('2');
    await expect(ranked.locator('[name="nilai[1].nev_urutan"]')).toHaveValue('1');
    await expect(ranked.locator('[name="nilai[2].nev_urutan"]')).toHaveValue('3');
  });
}

test('BAHP yang tidak tersedia tidak meluluskan pemenang', async ({ page }) => {
  await serve(page, {
    handler: async (route, url) => {
      if (!url.pathname.endsWith('bahp.pdf')) return false;
      await route.fulfill({
        status: 500,
        body: 'Error'
      });
      return true;
    }
  });
  await expect(new TenderWinnerPage(page, lateState(), scenario).verify()).rejects.toThrow('BAHP');
});

test('nama peserta pada tabel lain tidak dianggap pengumuman pemenang', async ({ page }) => {
  await serve(page, { publication: '<h1>Tender QA</h1><h2>Pengumuman Pemenang</h2><table><tr><td>Peserta B</td><td>Daftar Peserta</td></tr></table><a href="/spse/dokumen/qa-tender/bahp.pdf">BAHP</a>' });
  await expect(new TenderWinnerPage(page, lateState(), scenario).verify()).rejects.toThrow('Publikasi pemenang');
});

test('SPPBJ kosong tanpa tautan/form tidak menghasilkan sukses', async ({ page }) => {
  await serve(page, { list: listHtml({ empty: true }) });
  const adapter = new TenderSppbjPage(page, lateState(), {
    ...scenario,
    sppbj: {
      ...scenario.sppbj,
      fields: { 'sppbj.sppbj_kota': 'QA' }
    }
  });
  adapter.alignSppbjScheduleClock = async () => ({});
  await expect(adapter.run()).rejects.toThrow();
});

test('SPPBJ milik penyedia lain ditolak', async ({ page }) => {
  await serve(page, { list: listHtml({ provider: 'Penyedia Lain' }) });
  await expect(new TenderSppbjPage(page, lateState(), scenario).verify()).rejects.toThrow('berbeda');
});

test('SPPBJ hanya selesai setelah nomor pada list dan detail cocok', async ({ page }) => {
  await serve(page);
  const evidence = await new TenderSppbjPage(page, lateState(), scenario).run();
  expect(evidence.sppbjId).toBe('qa-sppbj');
  expect(() => assertTenderStageCompletion('sppbj', evidence, state)).not.toThrow();
});

for (const status of [500, 200]) {
  test(`SPPBJ tidak selesai ketika POST HTTP ${status} tidak menghasilkan record`, async ({ page }) => {
    const empty = listHtml({ empty: true }) + '<a href="/spse/sppbj/sppbjppkdetil?lelangId=qa-tender">Tambah SPPBJ</a>';
    await serve(page, {
      list: empty,
      handler: async (route, url, request) => {
        if (request.method() !== 'POST') return false;
        await route.fulfill({
          status,
          contentType: 'text/html',
          body: 'Penyimpanan gagal'
        });
        return true;
      }
    });
    const adapter = new TenderSppbjPage(page, lateState(), {
      ...scenario,
      sppbj: {
        ...scenario.sppbj,
        fields: { 'sppbj.sppbj_kota': 'QA' }
      }
    });
    adapter.alignSppbjScheduleClock = async () => ({});
    await expect(adapter.run()).rejects.toThrow();
  });
}

test('SPPBJ mengonfirmasi dialog dengan ID dinamis sebelum POST dan memverifikasi record', async ({ page }) => {
  let submissions = 0;
  const form = `${sppbjForm.replace('</form>', '')}</form><script>
    document.querySelector('#formSppbj').addEventListener('submit',function(event){
      if(this.dataset.confirmed) return;
      event.preventDefault();
      const dialog=document.createElement('div');dialog.setAttribute('role','dialog');
      dialog.id=crypto.randomUUID();dialog.innerHTML='<h2>Konfirmasi</h2><button>Ya</button>';
      const form=this;dialog.querySelector('button').onclick=()=>{dialog.remove();form.dataset.confirmed='true';form.requestSubmit()};
      document.body.append(dialog);
    });</script>`;
  await serve(page, {
    detail: form,
    handler: async (route, url, request) => {
      if (url.pathname === listPath) {
        await route.fulfill({
          contentType: 'text/html',
          body: submissions ? listHtml() : `${listHtml({ empty: true })}<a href="${detailPath}?lelangId=qa-tender">Tambah SPPBJ</a>`
        });
      } else if (request.method() === 'POST') {
        submissions += 1;
        await route.fulfill({
          contentType: 'text/html',
          body: sppbjForm
        });
      } else return false;
      return true;
    }
  });
  const adapter = new TenderSppbjPage(page, lateState(), {
    ...scenario,
    sppbj: {
      ...scenario.sppbj,
      fields: { 'sppbj.sppbj_kota': 'QA' }
    }
  });
  adapter.alignSppbjScheduleClock = async () => ({});
  const result = await adapter.run();
  expect(result.sppbjId).toBe('qa-sppbj');
  expect(submissions).toBe(1);
});

test('kontrak pending tidak selesai meski nomor dan nilai cocok', async ({ page }) => {
  await serve(page, { list: listHtml({ status: 'Menunggu tanda tangan' }) });
  await expect(new TenderContractPage(page, lateState(), scenario).verify()).rejects.toThrow('tanda tangan final');
});

test('kontrak SIGNED dengan nilai berbeda tetap ditolak', async ({ page }) => {
  await serve(page, { list: listHtml({ value: '1.900.000' }) });
  await expect(new TenderContractPage(page, lateState(), scenario).verify()).rejects.toThrow('nomor/nilai');
});

test('kontrak tanpa form atau kontrol tanda tangan tidak mengembalikan signed', async ({ page }) => {
  await serve(page, {
    list: listHtml({ status: 'Draft' }),
    contract: '<h1>Form tidak tersedia</h1>'
  });
  const adapter = new TenderContractPage(page, lateState(), scenario);
  adapter.alignContractScheduleClock = async () => ({});
  await expect(adapter.run()).rejects.toThrow();
});

test('draf kontrak tanpa kontrol tanda tangan tetap tertunda', async ({ page }) => {
  await serve(page, { list: listHtml({ status: 'Draft' }) });
  const adapter = new TenderContractPage(page, lateState(), scenario);
  adapter.alignContractScheduleClock = async () => ({});
  await expect(adapter.run()).rejects.toThrow('Kontrol penandatanganan');
});

test('status SIGNED sebelum reload tidak meluluskan status server yang kembali Draft', async ({ page }) => {
  let reads = 0;
  await serve(page, {
    handler: async (route, url) => {
      if (url.pathname !== listPath) return false;
      reads += 1;
      await route.fulfill({
        contentType: 'text/html',
        body: listHtml({ status: reads === 1 ? 'SIGNED' : 'Draft' })
      });
      return true;
    }
  });
  await expect(new TenderContractPage(page, lateState(), scenario).verify()).rejects.toThrow('tanda tangan final');
});

test('kontrak selesai hanya dari status final record exact setelah reload', async ({ page }) => {
  await serve(page);
  const evidence = await new TenderContractPage(page, lateState(), scenario).run();
  expect(evidence.finalStatus.statusCandidates).toEqual(['SIGNED']);
  expect(() => assertTenderStageCompletion('contract', evidence, state)).not.toThrow();
});

test('label Kontrak pada daftar memakai nomor dari detail server', async ({ page }) => {
  await serve(page, { list: listHtml().replace('>QA/KTR/01<', '>Kontrak<') });
  const evidence = await new TenderContractPage(page, lateState(), scenario).verify();
  expect(evidence.contractNumber).toBe('QA/KTR/01');
  expect(evidence.serverVerification.detail.contractNumber).toBe('QA/KTR/01');
  expect(evidence.serverVerification.record.contractLabel).toBe('Kontrak');
});

test('nomor kontrak pada daftar tidak menggantikan nomor detail yang berbeda', async ({ page }) => {
  await serve(page, { contract: contractForm.replace('value="QA/KTR/01"', 'value="OTHER/KTR"') });
  await expect(new TenderContractPage(page, lateState(), scenario).verify()).rejects.toThrow('nomor/nilai');
});

test('status Selesai e-Kontrak dibuktikan tanpa mengklaim tanda tangan digital', async ({ page }) => {
  await serve(page, { list: listHtml({ status: 'Selesai' }).replace('>QA/KTR/01<', '>Kontrak<') });
  const expected = lateState();
  expected.evidence.contractProgress = manualEkontrakProgress();
  const result = await new TenderContractPage(page, expected, scenario).verify();
  expect(result.signed).toBe(false);
  expect(result.serverCompleted).toBe(true);
  expect(() => assertTenderStageCompletion('contract', result, expected)).not.toThrow();
});

test('status Selesai tanpa bukti bagian e-Kontrak tetap ditolak', async ({ page }) => {
  await serve(page, { list: listHtml({ status: 'Selesai' }) });
  await expect(new TenderContractPage(page, lateState(), scenario).verify()).rejects.toThrow('Bukti seluruh bagian');
});
