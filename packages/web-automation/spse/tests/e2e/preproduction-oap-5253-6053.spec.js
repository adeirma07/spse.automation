/* eslint-disable no-console, playwright/no-conditional-expect */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '../../fixtures/base.fixture.js';
import { createNonTenderTestData } from '../../fixtures/data/non-tender.data.js';

const rup = [
  ['barang', '66736021', 'BALAI BESAR WILAYAH SUNGAI PEMALI - JUANA', 'Pengadaan Barang', 1_000_000_000],
  ['konstruksi', '67655197', 'SNVT AIR TANAH DAN AIR BAKU BBWS PEMALI JUANA', 'Pekerjaan Konstruksi', 1_000_000_000],
  ['jasa-lainnya', '63548030', 'SNVT PEMBANGUNAN BENDUNGAN BWS SUMATERA I', 'Jasa Lainnya', 1_000_000_000],
  ['konsultansi', '63548031', 'SNVT PEMBANGUNAN BENDUNGAN BWS SUMATERA I', 'Jasa Konsultansi', 200_000_000],
];
const cases = [
  ['ukpbj-tepat', 0, 'Kepala UKPBJ', false],
  ['ukpbj-di-atas', 1, 'Kepala UKPBJ', true],
  ['pp-tepat', 0, 'Pejabat Pengadaan', true],
  ['pp-di-atas', 1, 'Pejabat Pengadaan', false],
  ['ukpbj-di-bawah', -1, 'Kepala UKPBJ', false],
];

test.use({
  trace: 'off',
  video: 'off',
  screenshot: 'off'
});

for (const [type, rupId, satker, category, limit] of rup) {
  const lowerHps = type === 'konsultansi' ? 150_000_000 : 900_000_000;
  const scenarios = [...cases, ['ukpbj-nominal-rendah', lowerHps - limit, 'Kepala UKPBJ', false]];
  for (const [boundary, offset, role, allowed] of scenarios) {
    test(`[PreProd OAP] ${type} ${boundary}`, { tag: ['@QA-T1', '@e2e'] }, async ({
      loginPage, userPPK, spseBaseUrl, nonTenderPage, formPaketPage,
    }) => {
      test.skip(!process.env.SPSE_OAP_PREPROD_EVIDENCE, 'Opt-in pengujian PreProd.');
      expect(new URL(spseBaseUrl).hostname).toBe('pengadaan-preproduction.eproc.dev');
      test.setTimeout(240_000);
      const hps = limit + offset;
      const key = `${type}-${boundary}`;
      const dir = path.join(process.env.SPSE_OAP_PREPROD_EVIDENCE, key);
      fs.mkdirSync(dir, { recursive: true });
      const resultPath = path.join(dir, 'result.json');
      const result = {
        type,
        boundary,
        rupId,
        satker,
        hps,
        role,
        allowed,
        phase: 'login'
      };
      const save = () => fs.writeFileSync(resultPath, JSON.stringify(result, null, 2));
      const checkpoint = fs.existsSync(resultPath) ? JSON.parse(fs.readFileSync(resultPath)) : {};
      if (checkpoint.outcome === 'PASS') return;
      result.packageName = checkpoint.packageName || `[QA][SPSE-5253/6053][OAP][${key}] ${new Date().toISOString().slice(0, 10)}`;
      const options = {
        baseUrl: spseBaseUrl,
        organization: 'KEMENTERIAN PEKERJAAN UMUM',
        workUnit: 'DIREKTORAT KESELAMATAN DAN KEBERLANJUTAN KONSTRUKSI',
      };
      const data = createNonTenderTestData({ requiresKbki: true });
      let page;
      try {
        page = await loginPage.login(userPPK.username, userPPK.password, spseBaseUrl, options);
        if (checkpoint.packageId) {
          result.packageId = checkpoint.packageId;
          result.pagu = checkpoint.pagu;
          result.hpsEvidence = checkpoint.hpsEvidence;
          await page.goto(new URL(`/spse/paketnontender/${result.packageId}/edit?step=${checkpoint.prepared ? 3 : 2}`, spseBaseUrl).href);
        } else {
          result.phase = 'pilih RUP';
          await nonTenderPage.navigateToBuatPaket(userPPK.username, userPPK.password, options);
          page = nonTenderPage.getActivePage();
          await nonTenderPage.selectSatkerAndMetode({
            tahun: '2026',
            satkerQuery: satker,
            metodeLabel: 'Penunjukan Langsung',
            jenisPengadaanLabel: category,
          });
          const selected = await nonTenderPage.selectRencanaAndCreatePaket({
            rupId,
            metodeLabel: 'Penunjukan Langsung',
            plannedHps: hps
          });
          result.pagu = selected.pagu;
          result.packageId = new URL(page.url()).pathname.split('/').at(-2);
          save();
          console.log(key, 'draft', result.packageId);
          await formPaketPage.fillNamaPaket(result.packageName);
        }
        if (!checkpoint.prepared) {
          result.phase = 'HPS dan OAP';
          result.hpsEvidence = await formPaketPage.fillRincianHPSAndKBKI([{
            jenisBarang: 'Pipa',
            satuan: 'paket',
            harga: hps,
            keterangan: 'Uji batas delegasi OAP PreProd',
            query: 'pipa',
            selectText: 'Pipa/ slang kain',
          }]);
          await formPaketPage.selectOap();
          await page.screenshot({ path: path.join(dir, '01-hps-oap.png') });
          result.phase = 'dokumen persiapan';
          await formPaketPage.uploadDokumenLampiran(data.documents.preparation);
        }
        result.prepared = true;
        result.phase = 'penunjukan';
        save();
        const region = page.getByRole('region', {
          name: 'Pemberitahuan',
          exact: true
        });
        await region.waitFor();
        const assigned = region.getByRole('button', {
          name: `Ganti ${role}`,
          exact: true
        });
        const alerts = [];
        result.errors = alerts;
        const responseListener = async response => {
          if (response.request().method() !== 'POST' || !new URL(response.url()).pathname.endsWith('/graphql')) return;
          const body = await response.json().catch(() => null);
          const domainErrors = Object.values(body?.data || {}).filter(value => value?.__typename === 'GenericError');
          for (const error of [...(body?.errors || []), ...domainErrors]) {
            alerts.push({
              message: error.message,
              code: error.code || error.extensions?.code,
              detail: JSON.stringify(error)
            });
          }
        };
        page.on('response', responseListener);
        if (!await assigned.isVisible()) {
          await region.getByRole('combobox', { name: /Jenis Penanggung Jawab/i }).click();
          await page.getByRole('option', { name: new RegExp(`^${role}\\b`) }).click();
          await region.getByRole('button', {
            name: `Pilih ${role}`,
            exact: true
          }).click();
          const dialog = page.getByRole('dialog');
          const eligible = dialog.getByRole('row').filter({ hasText: /Kementerian\s+Pekerjaan\s+Umum/i })
            .filter({
              has: page.getByRole('button', {
                name: 'Pilih',
                exact: true
              })
            });
          await eligible.first().waitFor();
          const recipientName = role === 'Kepala UKPBJ' ? /^preprod spse$/i : /^PP KEMENTERIAN PEKERJAAN UMUM 1$/i;
          const recipient = eligible.filter({ has: page.getByRole('cell', { name: recipientName }) });
          result.candidates = await eligible.allInnerTexts();
          await expect(recipient).toHaveCount(1);
          result.recipient = await recipient.innerText();
          await recipient.getByRole('button', {
            name: 'Pilih',
            exact: true
          }).click();
        }
        const hpsError = () => alerts.find(error => /OapHps|HPS.+(?:PP|Pokja|UKPBJ)/i.test(error.detail));
        await expect.poll(async () => Boolean(hpsError()) || await assigned.isVisible(), { timeout: 30_000 }).toBe(true);
        result.assignment = hpsError() || (await assigned.isVisible() ? 'tersimpan' : null);
        await page.screenshot({ path: path.join(dir, '02-penunjukan.png') });
        if (!hpsError()) {
          result.phase = 'kirim pemberitahuan';
          save();
          await page.reload({ waitUntil: 'domcontentloaded' });
          await expect(assigned).toBeVisible();
          const sent = region.getByText(/Sudah dikirim|Berhasil dikirim/i).first();
          if (!await sent.isVisible()) {
            await formPaketPage.uploadSignedFile({
              page,
              packageId: result.packageId,
              absPath: data.documents.notaDinasPpk,
              saveUrl: new URL(`/spse/paketnontender/${result.packageId}/uploadAttachment`, spseBaseUrl).href,
              extraForm: { step: 1 },
            });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await region.getByRole('button', {
              name: 'Kirim Email',
              exact: true
            }).click();
            const confirm = page.getByRole('dialog');
            if (await confirm.isVisible()) {
              await confirm.getByRole('button', { name: /^(Ya|OK|Kirim|Ya, Kirim|Konfirmasi)$/ }).click();
            }
            await expect.poll(async () => Boolean(hpsError()) || await sent.isVisible(), { timeout: 30_000 }).toBe(true);
          }
          result.notification = hpsError() || 'terkirim';
          if (result.notification === 'terkirim') {
            await page.reload({ waitUntil: 'domcontentloaded' });
            await expect(sent).toBeVisible();
          }
        }
        result.actual = hpsError() ? 'ditolak' : result.notification;
        if (hpsError()?.message) {
          result.errorShownInUi = await page.getByText(hpsError().message, { exact: false }).first()
            .waitFor({ timeout: 2000 }).then(() => true, () => false);
        }
        await page.screenshot({ path: path.join(dir, '03-hasil.png') });
        if (hpsError()) {
          await page.reload({ waitUntil: 'domcontentloaded' });
          await region.waitFor();
          result.notificationAfterRejection = await region.getByText(/Sudah dikirim|Berhasil dikirim/i).first().isVisible();
        }
        result.outcome = result.actual === (allowed ? 'terkirim' : 'ditolak') ? 'PASS' : 'FAIL';
        save();
        console.log(key, result.outcome, result.actual, hpsError()?.message || '');
        expect(result.actual).toBe(allowed ? 'terkirim' : 'ditolak');
      } catch (error) {
        result.outcome ||= 'BLOCKED';
        result.error = error.message;
        save();
        await page?.screenshot({ path: path.join(dir, 'blocked.png') }).catch(() => {});
        throw error;
      }
    });
  }
}
