import { test, expect } from '@playwright/test';
import { TrainingSessionPage } from '../../pom/training/training-session.page.js';

// Reproduce a fresh actor: classroom controls do not exist until mode is enabled.
test('fresh actor enables training and joins the exact named classroom', { tag: ['@QA-T1'] }, async ({ page }) => {
  let joined;
  let enabled = false;
  await page.route('https://training.test/**', async route => {
    if (route.request().method() === 'POST') {
      if (new URL(route.request().url()).pathname === '/graphql') enabled = true;
      else joined = route.request().postData();
      await route.fulfill({ body: '{}' });
      return;
    }
    await route.fulfill({
      contentType: 'text/html',
      body: `
      <h1>Sesi Pelatihan</h1>
      <label><input id="mode" type="checkbox" ${enabled ? 'checked' : ''}>Aktifkan mode pelatihan</label>
      <div id="controls">${enabled ? '<form><input aria-label="Gabung dengan id kelas"><button>Gabung</button></form>' : ''}</div><footer id="active"></footer>
      <script>
        const attachJoin = () => document.querySelector('form').onsubmit = async event => {
          event.preventDefault();
          const id = document.querySelector('form input').value;
          await fetch('/join', {method:'POST', body:id});
          document.getElementById('active').innerHTML = '<a href="/spse/training-session">Sesi Pelatihan: ' + id + '</a>';
        };
        document.getElementById('mode').onchange = async () => {
          await fetch('/graphql', {method:'POST'});
          document.getElementById('controls').innerHTML = '<form><input aria-label="Gabung dengan id kelas"><button>Gabung</button></form>';
          attachJoin();
        };
        if (document.querySelector('form')) attachJoin();
      </script>`
    });
  });
  await new TrainingSessionPage(page).joinNamedSession('QA_Reza', 'https://training.test/spse/paket');
  expect(joined).toBe('QA_Reza');
  await expect(page.getByRole('link', {
    name: 'Sesi Pelatihan: QA_Reza',
    exact: true
  })).toBeVisible();
});

test('expired named classroom is recreated with the same ID', { tag: ['@QA-T1'] }, async ({ page }) => {
  await page.setContent(`
    <h1>Sesi Pelatihan</h1>
    <label><input type="checkbox" checked>Aktifkan mode pelatihan</label>
    <form><input aria-label="Gabung dengan id kelas"><button>Gabung</button></form>
    <button id="create">Mulai Kelas Baru</button><footer id="active"></footer>
    <script>
      document.querySelector('form').onsubmit = event => event.preventDefault();
      create.onclick = () => document.body.insertAdjacentHTML('beforeend',
        '<dialog open aria-label="Mulai Kelas Baru"><input aria-label="ID kelas"><button>Mulai Kelas</button></dialog>');
      document.body.onclick = event => {
        if (event.target.textContent !== 'Mulai Kelas') return;
        const id = document.querySelector('dialog input').value;
        document.getElementById('active').innerHTML = '<a href="/spse/training-session">Sesi Pelatihan: ' + id + '</a>';
        document.querySelector('dialog').remove();
      };
    </script>`);
  const session = new TrainingSessionPage(page);
  session.gotoWithServerRecovery = async () => {};
  await session.joinNamedSession('QA_Reza', 'https://training.test/spse/paket');
  await expect(page.getByRole('link', {
    name: 'Sesi Pelatihan: QA_Reza',
    exact: true
  })).toBeVisible();
});
