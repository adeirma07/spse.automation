import { test, expect } from '@playwright/test';
import { UkpbjApprovalPage } from '../../pom/paket/ukpbj-approval.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

test('Training session verifies saved time and returns to authenticated dashboard', { tag: ['@QA-T1'] }, async ({ page }) => {
  const dashboard = 'https://training.test/spse/paket';
  let storedTime = '10-08-2026 08:00';
  let selected = false;
  const visits = [];
  await page.route('https://training.test/**', async route => {
    const url = new URL(route.request().url());
    visits.push(url.pathname);
    let body;
    if (url.pathname.endsWith('/sesipelatihanpilih')) {
      body = '<form method="post" action="/spse/training/sesipelatihanpilihsubmit"><select name="session"><option>Sesi #25</option></select><button>Pilih</button></form>';
    } else if (url.pathname.endsWith('/sesipelatihanpilihsubmit')) {
      selected = new URLSearchParams(route.request().postData()).get('session') === 'Sesi #25';
      body = 'Session selected';
    } else if (url.pathname.endsWith('/ubahwaktu')) {
      body = `<form action="/spse/training/save"><input id="trainer-date-input" name="time" value="${storedTime}"><button>Ubah</button></form>`;
    } else if (url.pathname.endsWith('/save')) {
      storedTime = url.searchParams.get('time');
      body = 'Time saved';
    } else if (url.href === dashboard) {
      body = `<a href="/spse/paket">DAFTAR PAKET</a>${selected ? '<a href="/spse/training/beranda">Sesi Pelatihan: Sesi #25</a>' : ''}`;
    } else {
      throw new Error(`Unexpected session navigation: ${url.pathname}`);
    }
    await route.fulfill({
      contentType: 'text/html',
      body,
    });
  });
  await page.goto(dashboard);
  const session = new TrainingSessionPage(page);
  session.readPackageStageSchedule = async () => {
    await page.goto('https://training.test/spse/training/ubahwaktu?id=25');
    return {
      stageName: 'Pemberian Penjelasan',
      sessionTime: '10-08-2026 12:00',
    };
  };
  await session.activateForPackageStage(25, 'PACKAGE-001', 'Pemberian Penjelasan');
  expect(storedTime).toBe('10-08-2026 12:00');
  expect(page.url()).toBe(dashboard);
  expect(visits.filter(path => path.endsWith('/save'))).toHaveLength(1);
  await expect(page.getByRole('link', { name: 'Sesi Pelatihan: Sesi #25' })).toBeVisible();
});

test('Flow 3 waits for classification widget and tolerates changed search name', { tag: ['@QA-T1'] }, async ({ page }) => {
  await page.setContent(`<main id="main">
    <a href="#qualification">Persyaratan Kualifikasi</a>
    <select class="sumber-klasifikasi-select" style="display:none">
      <option value="">Pilih Sumber...</option><option value="kbli">KBLI 2020</option>
    </select><select class="klasifikasi-select" style="display:none" multiple></select><div id="choices"></div>
    </main>`);
  await page.evaluate(() => {
    const source = document.querySelector('.sumber-klasifikasi-select');
    setTimeout(() => source.classList.add('select2-hidden-accessible'), 100);
    source.addEventListener('change', () => {
      const search = document.createElement('input');
      search.type = 'search';
      search.setAttribute('aria-label', 'Pilih atau ketik Klasifikasi');
      const option = document.createElement('div');
      option.setAttribute('role', 'option');
      option.textContent = '10750 - Industri Makanan';
      option.addEventListener('click', () => {
        document.querySelector('.klasifikasi-select').add(
          new Option('10750 - Industri Makanan', '10750', true, true)
        );
        search.setAttribute('aria-label', '');
        option.remove();
      });
      document.querySelector('#choices').replaceChildren(search, option);
    });
  });
  const pom = new PokjaApprovalPage(page);
  let saves = 0;
  pom.clickSave = async () => {
    saves++;
  };
  pom.clickBack = async () => {};
  pom.checkIndexedInputs = async () => {};
  pom.completeOpenKbkiDialog = async () => {};
  await pom.configureQualification({
    source: 'KBLI',
    query: 'makan',
    classification: /10750/,
    administrativeIndexes: [],
    technicalIndexes: [],
    kbkiQuery: null
  });
  expect(saves).toBe(1);
  await expect(page.locator('.sumber-klasifikasi-select')).toHaveValue('kbli');
  await expect(page.locator('.klasifikasi-select option:checked')).toHaveText('10750 - Industri Makanan');
});

test('Flow 3 ignores duration badges but enforces announcement boundary', { tag: ['@QA-T1'] }, async ({ page }) => {
  await page.setContent(`<table>
    <tr><td>1</td><td>Penetapan Pemenang <span class="badge badge-info">8 jam</span></td>
      <td><input id="mulai0" value="31-08-2026 08:00"><input id="akhir0" value="31-08-2026 16:00"></td></tr>
    <tr><td>2</td><td>Pengumuman Pemenang <span class="badge badge-info">1 jam</span></td>
      <td><input id="mulai1" value="31-08-2026 16:01"><input id="akhir1" value="31-08-2026 17:00"></td></tr>
    </table>`);
  const pom = new PokjaApprovalPage(page);
  const ranges = await pom.validateVisibleSchedule(2);
  expect(ranges.map(range => range.stageName)).toEqual(['Penetapan Pemenang', 'Pengumuman Pemenang']);
  await page.locator('#mulai1').fill('31-08-2026 16:00');
  await expect(pom.validateVisibleSchedule(2)).rejects.toThrow(/Pengumuman Pemenang harus setelah/);
});

test('Flow 2 navigates official steps and accepts a link-only Pokja chooser', { tag: ['@QA-T1'] }, async ({ page }) => {
  const visited = [];
  await page.route('https://automation.test/**', async route => {
    const step = Number(new URL(route.request().url()).searchParams.get('step') || 1);
    visited.push(step);
    await route.fulfill({
      contentType: 'text/html',
      body: `<main id="main">
      ${step === 2 ? '<a class="btn btn-success">Lengkap</a>' : ''}
      ${step < 3 ? `<a href="?step=${step + 1}">Selanjutnya</a>`
        : '<a href="/choose">Pilih Pokja Pemilihan</a>'}</main>`
    });
  });
  await page.goto('https://automation.test/spse/paketnontender/prep/edit?step=1');
  await new UkpbjApprovalPage(page).reviewAndMarkComplete();
  expect(visited).toEqual([1, 2, 3]);
  await expect(page.getByRole('link', { name: 'Pilih Pokja Pemilihan' })).toBeVisible();
});

test('Flow 2 submits green Lengkap action once and waits for same-URL reload', { tag: ['@QA-T1'] }, async ({ page }) => {
  let reviews = 0;
  await page.route('https://automation.test/**', async route => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('/allowinvitepokja')) {
      if (route.request().method() !== 'POST') throw new Error('Review must use POST');
      reviews++;
      await route.fulfill({
        status: 200,
        body: '{}'
      });
      return;
    }
    const step = Number(url.searchParams.get('step') || 2);
    const body = step === 3 ? '<a href="/choose">Pilih Pokja Pemilihan</a>'
      : reviews ? '<a class="btn btn-success">Lengkap</a><a href="?step=3">Selanjutnya</a>'
        : `<button id="setuju" class="btn btn-success" onclick="document.querySelector('[role=dialog]').hidden=false"><i>✓</i> Lengkap</button>
          <div role="dialog" hidden>Apakah Anda yakin paket ini lengkap?
            <button onclick="fetch('/spse/action/nonlelang.paketplctr/allowinvitepokja', {method:'POST'}).then(() => location.reload())">OK</button>
          </div>`;
    await route.fulfill({
      contentType: 'text/html',
      body: `<main id="main">${body}</main>`
    });
  });
  await page.goto('https://automation.test/spse/paketnontender/prep/edit?step=2');
  const pom = new UkpbjApprovalPage(page);
  await pom.reviewAndMarkComplete();
  await pom.reviewAndMarkComplete();
  expect(reviews).toBe(1);
  await expect(page.getByRole('link', { name: 'Pilih Pokja Pemilihan' })).toBeVisible();
});

test('Flow 2 fails without retry when Lengkap is rejected by server', { tag: ['@QA-T1'] }, async ({ page }) => {
  let reviews = 0;
  await page.route('https://automation.test/**', async route => {
    if (new URL(route.request().url()).pathname.endsWith('/allowinvitepokja')) {
      reviews++;
      await route.fulfill({
        status: 500,
        body: 'Review failed'
      });
      return;
    }
    await route.fulfill({
      contentType: 'text/html',
      body: `<main id="main">
      <button id="setuju" class="btn btn-success" onclick="document.querySelector('[role=dialog]').hidden=false">Lengkap</button>
      <div role="dialog" hidden>Apakah Anda yakin paket ini lengkap?
        <button onclick="fetch('/spse/action/nonlelang.paketplctr/allowinvitepokja', {method:'POST'})">OK</button>
      </div></main>`
    });
  });
  await page.goto('https://automation.test/spse/paketnontender/prep/edit?step=2');
  await expect(new UkpbjApprovalPage(page).reviewAndMarkComplete())
    .rejects.toThrow('Review Lengkap ditolak server (HTTP 500).');
  expect(reviews).toBe(1);
});

test('Flow 3 reopens approved package after redirect and does not repeat approval', { tag: ['@QA-T1'] }, async ({ page }) => {
  let submissions = 0;
  const manifest = {
    packageId: 'prep',
    procurementPackageId: 'proc',
    packageName: 'QA Exact Package',
  };
  await page.route('https://automation.test/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;
    if (request.method() === 'POST') {
      submissions++;
      await route.fulfill({
        contentType: 'text/html',
        body: '<script>location.replace("/list")</script>'
      });
      return;
    }
    const detail = pathname.endsWith('/edit');
    await route.fulfill({
      contentType: 'text/html',
      body: `
      <a href="/list">Non Tender</a>
      <a href="/access-management">Member One - POKJA</a>
      <main id="main">${detail ? `QA Exact Package
        <div>Status Persetujuan</div><table><tr><td>Member One</td>
        <td>${submissions ? '31 Agustus 2026 13:10' : '-'}</td></tr></table>
        ${submissions ? '' : '<h1>PAKTA INTEGRITAS</h1><form id="form-persetujuan" method="post" action="/approve"><button>Setuju</button></form>'}`
        : '<table><tbody><tr><td>QA Exact Package</td><td><a href="/spse/nontender/proc/edit">Buat Non Tender</a></td></tr></tbody></table>'}</main>`
    });
  });
  await page.goto('https://automation.test/list');
  const pom = new PokjaApprovalPage(page);
  await pom.openAssignedPackage(manifest);
  const evidence = await pom.approveIntegrityPact();
  expect(evidence.memberName).toBe('Member One');
  expect(evidence.submittedThisRun).toBe(true);
  const recovered = await pom.approveIntegrityPact();
  expect(recovered.verifiedFromServerPage).toBe(true);
  expect(submissions).toBe(1);
});
