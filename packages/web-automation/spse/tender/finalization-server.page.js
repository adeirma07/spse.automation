import { expect } from '@playwright/test';
import { compact, assertObservation } from './finalization-evidence.js';

export function tenderListUrl(state) {
  return new URL(`/spse/sppbj/sppbjppk?lelangId=${state.tenderId}`, state.baseUrl).href;
}

export function assertTenderUrl(url, state) {
  const target = new URL(url, state.baseUrl);
  if (target.origin !== new URL(state.baseUrl).origin || !target.pathname.startsWith('/spse/')) {
    throw new Error('Navigasi tahap akhir harus pada host SPSE paket.');
  }
  return target.href;
}

export async function readTenderServerPage(page, url, state, tableHeader) {
  const target = assertTenderUrl(url, state);
  const initial = await page.goto(target, { waitUntil: 'domcontentloaded' });
  if (initial?.status() !== 200) throw new Error(`Halaman tahap akhir gagal: HTTP ${initial?.status()}.`);
  const response = await page.reload({ waitUntil: 'domcontentloaded' });
  if (response?.status() !== 200 || page.url() !== target) throw new Error('Reload server mengembalikan error atau halaman lain.');
  if (state?.packageName) {
    await page.getByText(state.packageName, { exact: false }).first().waitFor({
      state: 'visible',
      timeout: 15000
    }).catch(() => null);
  }
  if (tableHeader) {
    const table = page.locator('table').filter({ hasText: tableHeader });
    await expect(table).toHaveCount(1);
    await expect.poll(async () => {
      const text = await table.innerText();
      return (await table.locator('tbody tr').count()) > 0
        && !/Loading|Memuat|Processing|Sedang memproses/i.test(text);
    }, { timeout: 15000 }).toBe(true);
  }
  const snapshot = await page.evaluate(() => {
    const text = value => String(value || '').replace(/\s+/g, ' ').trim();
    const visible = element => Boolean(element.getClientRects().length);
    const links = element => [...element.querySelectorAll('a[href]')].filter(visible)
      .map(link => ({
        text: text(link.innerText),
        href: link.getAttribute('href'),
        title: link.getAttribute('title') || '',
        documentKind: text(
          link.closest('.card')?.querySelector('.card-header')?.innerText
          || link.closest('[data-testid^="informasi-paket-berita-acara-"]')?.querySelector('div')?.innerText
        )
      }));
    return {
      url: location.href,
      text: document.body.innerText,
      links: links(document.body),
      tables: [...document.querySelectorAll('table')].filter(visible).map(table => ({
        headers: [...table.querySelectorAll('tr')].find(row => row.querySelector('th'))
          ? [...[...table.querySelectorAll('tr')].find(row => row.querySelector('th')).querySelectorAll('th')].map(cell => text(cell.innerText)) : [],
        rows: [...table.querySelectorAll('tr')].filter(row => row.querySelector('td') && visible(row)).map(row => ({
          text: text(row.innerText),
          cells: [...row.children].filter(cell => cell.tagName === 'TD').map(cell => ({
            text: text(cell.innerText),
            primaryText: text([...cell.childNodes].filter(node => node.nodeType === Node.TEXT_NODE)
              .map(node => node.textContent).join(' ')),
            links: links(cell),
            checked: [...cell.querySelectorAll('.fa-check')].some(visible),
            rejected: [...cell.querySelectorAll('.fa-times,.fa-close')].some(visible),
            star: [...cell.querySelectorAll('.fa-star')].some(visible),
          })),
        })),
      })),
    };
  });
  if (/Ups! Ada yang Tidak Beres|Kami Sedang Istirahat|Akses Anda Ditolak|401 Unauthorized/i.test(snapshot.text)) {
    throw new Error('Server tahap akhir menampilkan error/maintenance/login.');
  }
  const observation = {
    ...snapshot,
    tenderId: state.tenderId,
    packageId: state.packageId,
    responseStatus: response.status(),
    verifiedAfterReload: true
  };
  assertObservation(observation, state);
  return observation;
}

export function observationSummary(snapshot, fields) {
  return {
    url: snapshot.url,
    tenderId: snapshot.tenderId,
    packageId: snapshot.packageId,
    responseStatus: snapshot.responseStatus,
    verifiedAfterReload: snapshot.verifiedAfterReload,
    ...fields
  };
}

export async function fillTenderFormField(input, value) {
  // SPSE v6's Surat Perjanjian form marks the source textarea with `trumbowyg`;
  // the plugin adds `trumbowyg-textarea` only after it has initialized. Detect
  // both so required rich-text fields are filled through the visible editor.
  const richText = await input.evaluate(element => element.matches(
    'textarea.trumbowyg, textarea.trumbowyg-textarea'
  ));
  if (richText) {
    const form = input.locator('xpath=ancestor::form[1]');
    const editor = form.locator('.trumbowyg-editor');
    await expect(editor).toHaveCount(1);
    await editor.fill(String(value));
    // Trumbowyg synchronizes its source on keyboard events in this build.
    // A reversible keystroke preserves the text while triggering that sync.
    await editor.press('Space');
    await editor.press('Backspace');
    await editor.press('Tab');
    await expect.poll(async () => {
      const html = await input.inputValue();
      return html.replace(/<br\s*\/?\s*>/gi, '\n')
        .replace(/<\/p\s*>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .trim();
    }).toBe(String(value).trim());
    return;
  }
  const dateWidget = await input.evaluate(element => element.matches('input.tgl, input.datepicker')
    || Boolean(element.closest('.input-group.datepicker')));
  if (dateWidget) {
    const parts = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(value));
    if (!parts) throw new Error('Tanggal formulir Tender harus DD-MM-YYYY.');
    const [, day, month, year] = parts;
    const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (parsed.getUTCDate() !== Number(day) || parsed.getUTCMonth() + 1 !== Number(month)) throw new Error('Tanggal kalender Tender tidak valid.');
    const page = input.page();
    const icon = input.locator('xpath=..').locator('.input-group-append,.input-group-addon').first();
    if (await icon.count()) await icon.click();
    else await input.click();
    const calendar = page.locator('.bootstrap-datetimepicker-widget:visible').last();
    const calendarOpened = await calendar.waitFor({
      state: 'visible',
      timeout: 2000
    })
      .then(() => true).catch(() => false);
    if (!calendarOpened) {
      if (!await input.isEditable()) throw new Error('Kalender tanggal Tender tidak terbuka dan field tanggal tidak dapat diedit.');
      await input.click();
      await input.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await input.pressSequentially(String(value));
      await input.press('Tab');
      await expect(input).toHaveValue(String(value));
      return;
    }
    const target = `${month}/${day}/${year}`;
    for (let attempt = 0; attempt < 120; attempt++) {
      const date = calendar.locator(`[data-action="selectDay"][data-day="${target}"]:visible`);
      if (await date.count() === 1) {
        await expect(date).not.toHaveClass(/disabled/);
        await date.click();
        await expect(input).toHaveValue(String(value));
        return;
      }
      const current = await calendar.locator('.day:not(.old):not(.new)[data-day]').first().getAttribute('data-day');
      const currentParts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(current || '');
      if (!currentParts) throw new Error('Bulan kalender Tender tidak dikenali.');
      const delta = Number(year) * 12 + Number(month) - (Number(currentParts[3]) * 12 + Number(currentParts[1]));
      if (!delta) throw new Error('Tanggal target tidak tersedia pada kalender Tender.');
      await calendar.locator(`[data-action="${delta > 0 ? 'next' : 'previous'}"]:visible`).click();
    }
    throw new Error('Tanggal Tender berada di luar jangkauan kalender yang didukung.');
  }
  const managedCurrency = await input.evaluate(element => Boolean(
    window.AutoNumeric?.getAutoNumericElement?.(element)
  ));
  if (!managedCurrency) {
    await input.fill(String(value));
    return;
  }
  const expected = Number(value);
  if (!Number.isFinite(expected) || expected < 0) throw new Error('Nilai field mata uang Tender tidak valid.');
  await input.fill('');
  await input.pressSequentially(String(value));
  await input.press('Tab');
  await expect.poll(() => input.evaluate(element => Number(
    window.AutoNumeric.getAutoNumericElement(element).getNumericString()
  ))).toBe(expected);
}

export async function submitTenderForm(page, form, button, state, beforeMutation = async () => {}) {
  await expect(form).toBeVisible();
  await expect(button).toBeVisible();
  await expect(button).toBeEnabled();
  const actionAttribute = await form.getAttribute('action');
  if (!actionAttribute) throw new Error('Form tahap akhir belum memiliki action URL.');
  const action = assertTenderUrl(new URL(actionAttribute, page.url()).href, state);
  if (compact(await form.getAttribute('method')).toLowerCase() !== 'post') {
    throw new Error('Form tahap akhir harus memiliki action POST yang terverifikasi.');
  }
  await beforeMutation();
  const pending = page.waitForResponse(response => response.request().method() === 'POST'
    && response.url() === action, { timeout: 30000 }).catch(() => null);
  // Register before clicking: a POST response can arrive before its document
  // navigation commits, even when the redirect returns to the same URL.
  const navigation = page.waitForNavigation({
    waitUntil: 'domcontentloaded',
    timeout: 30000
  }).catch(() => null);
  await button.click({ noWaitAfter: true });
  const confirm = page.locator('#yes-confirm:visible, #confirmation button:visible').filter({ hasText: /^(Ya|Setuju|Simpan)$/i })
    .or(page.getByRole('dialog').getByRole('button', { name: /^(Ya|Setuju|Simpan)$/i })).first();
  const confirmationVisible = await confirm.waitFor({
    state: 'visible',
    timeout: 5000
  })
    .then(() => true).catch(() => false);
  if (confirmationVisible) await confirm.click({ noWaitAfter: true });
  const response = await pending;
  if (!response || response.status() < 200 || response.status() >= 400) {
    throw new Error(`Penyimpanan tahap akhir tidak terkonfirmasi: HTTP ${response?.status() || '-'}.`);
  }
  if (response.request().isNavigationRequest() && !await navigation) {
    throw new Error('Navigasi setelah penyimpanan tahap akhir belum selesai.');
  }
  if (response.request().isNavigationRequest()) {
    const text = await page.locator('body').innerText();
    if (/Data gagal tersimpan|Gagal menyimpan|Mohon periksa kembali isian Anda/i.test(text)) {
      const messages = text.split('\n').map(line => line.trim())
        .filter(line => /gagal menyimpan|gagal tersimpan|harus diisi|wajib diisi|tidak valid/i.test(line));
      const error = new Error(`Formulir Tender ditolak server: ${messages.join('; ').slice(0, 1200)}`);
      error.name = 'TenderFormValidationError';
      throw error;
    }
  }
  return {
    url: action,
    status: response.status()
  };
}
