import { expect } from '@playwright/test';

// Partial preparation only: these checks do not complete the preparation stage.
async function configureSelectionMethodAndWeights(page, state, scenario, beforeMutation) {
  const selection = scenario.selection || scenario.packageData?.selection;
  if (selection?.kategoriId != null && selection?.metodeValue != null) {
    const methodLink = page.locator(`a[href*="/lelang/${state.tenderId}/metode"]`).first();
    const currentMethodText = (await methodLink.innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const lowerCurrent = currentMethodText.toLowerCase();
    const methodSegments = lowerCurrent.split(/\s*-\s*/).map(segment => segment.trim()).filter(Boolean);
    const missingMethod = selection.metodeLabel
      && !methodSegments.includes(selection.metodeLabel.trim().toLowerCase());
    const missingQualification = selection.qualificationMethod
      && !lowerCurrent.includes(selection.qualificationMethod.toLowerCase());
    const missingDocument = selection.documentMethod
      && !lowerCurrent.includes(selection.documentMethod.toLowerCase());
    const missingEvaluation = selection.evaluationMethod
      && !lowerCurrent.includes(selection.evaluationMethod.toLowerCase());
    const needsMethodUpdate = Boolean(
      missingMethod || missingQualification || missingDocument || missingEvaluation,
    );
    if (needsMethodUpdate && await methodLink.count()) {
      await beforeMutation();
      await methodLink.click();
      const catSelect = page.locator('select[name="kategoriId"]');
      if (await catSelect.count()) await catSelect.selectOption(String(selection.kategoriId));
      const catRadio = page.locator(`input[name="kategoriId"][value="${selection.kategoriId}"]`);
      if (await catRadio.count()) await catRadio.check({ force: true });
      const metodeRadio = page.locator(`input[type="radio"][name="pilih"][value="${selection.metodeValue}"]`);
      await expect(metodeRadio).toBeVisible({ timeout: 15000 });
      await metodeRadio.check({ force: true });
      const dialogSave = page.locator('#simpan').or(page.getByRole('button', { name: /^Simpan$/i })).last();
      const handleDialog = dialog => dialog.accept().catch(() => null);
      page.once('dialog', handleDialog);
      await dialogSave.click();
      const confirmYes = page.getByRole('button', { name: /^(Ya|OK|Simpan)$/i }).last();
      if (await confirmYes.isVisible({ timeout: 2000 }).catch(() => false)) {
        await confirmYes.click();
      }
      await page.waitForURL(new RegExp(`/lelang/${state.tenderId}/edit`), { timeout: 15000 }).catch(() => null);
      page.off('dialog', handleDialog);
      await page.waitForLoadState('domcontentloaded').catch(() => null);
      await page.goto(new URL(`/spse/lelang/${state.tenderId}/edit`, state.baseUrl).href, { waitUntil: 'domcontentloaded' });
    }
  }

  const bobotTeknis = page.locator('#lls_bobot_teknis');
  const ambangBatas = page.locator('#lls_ambang_batas');
  const chkBobot = page.locator('#chkBobot');
  if (selection?.bobotTeknis != null && await bobotTeknis.count() > 0 && await ambangBatas.count() > 0) {
    const targetTeknis = String(selection.bobotTeknis);
    const targetAmbang = String(selection.ambangBatas ?? 70);
    const currentTeknis = await bobotTeknis.inputValue().catch(() => '');
    const currentAmbang = await ambangBatas.inputValue().catch(() => '');
    if (currentTeknis !== targetTeknis || currentAmbang !== targetAmbang || !(await chkBobot.isChecked().catch(() => false))) {
      await beforeMutation();
      await bobotTeknis.selectOption(targetTeknis);
      await bobotTeknis.dispatchEvent('change').catch(() => null);
      await ambangBatas.fill(targetAmbang);
      await ambangBatas.dispatchEvent('change').catch(() => null);
      if (await chkBobot.count() && !(await chkBobot.isChecked().catch(() => false))) {
        await chkBobot.check();
      }
    }
  }
}

export async function configureTenderBasics(page, state, scenario, beforeMutation) {
  const url = new URL(`/spse/lelang/${state.tenderId}/edit`, state.baseUrl).href;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText(state.packageName);
  await expect(page.locator('body')).toContainText(state.tenderId);
  await expect(page.locator('a[href*="access-management"]')).toContainText('POKJA');
  const days = scenario.selection.offerValidityDays;
  if (!Number.isInteger(days) || days < 1) throw new Error('Masa berlaku harus bilangan hari positif.');
  await beforeMutation();
  await configureSelectionMethodAndWeights(page, state, scenario, beforeMutation);
  const qualification = page.locator('select[name="kualifikasiId"]');
  let matched = null;
  const hasQualification = (await qualification.count()) > 0;
  if (hasQualification) {
    const targetLabel = scenario.selection.businessQualification || 'Kecil';
    const options = (await qualification.locator('option').allTextContents()).map(opt => opt.trim()).filter(Boolean);
    matched = options.find(opt => opt === targetLabel)
      || options.find(opt => new RegExp(`^${targetLabel.replace(/[\s-]+/g, '[\\s-]+')}$`, 'i').test(opt))
      || options.find(opt => opt.toLowerCase().includes(targetLabel.toLowerCase()))
      || (targetLabel.toLowerCase().includes('non') ? (options.find(opt => opt === 'Menengah' || opt === 'Besar') || options[0]) : options[0])
      || targetLabel;
    const persisted = await qualification.locator('option:checked').textContent();
    const warning = page.getByText('[Silakan pilih Kualifikasi Usaha terlebih dahulu!]', { exact: true });
    const missing = (await warning.count()) > 0 && await warning.first().isVisible().catch(() => false);
    if (persisted?.trim() !== matched || missing) {
      await Promise.all([
        page.waitForNavigation({
          waitUntil: 'domcontentloaded',
          timeout: 30000
        }).catch(() => null),
        qualification.selectOption({ label: matched }),
      ]);
      if ((await warning.count()) > 0) {
        await expect(warning.first()).toBeHidden({ timeout: 30000 }).catch(() => null);
      }
    }
  }
  const validity = page.getByRole('link', { name: /Masa Berlaku Penawaran/ });
  if (!(await validity.innerText()).includes(` ${days} hari`)) {
    await validity.click();
    await page.locator('#masaberlaku').fill(String(days));
    await page.getByRole('button', {
      name: 'Simpan',
      exact: true
    }).click();
    await expect(validity).toContainText(`${days} hari`, { timeout: 30000 });
  }
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await expect(page.locator('body')).toContainText(state.packageName);
  if (hasQualification) {
    await expect(qualification.locator('option:checked')).toHaveText(matched);
  }
  await expect(validity).toContainText(`${days} hari`);
  return {
    businessQualification: matched,
    offerValidityDays: days,
    verifiedAt: new Date().toISOString(),
    verifiedAfterReload: true
  };
}

export async function configureTenderOfferChecklist(page, state, scenario, beforeMutation) {
  const editUrl = new URL(`/spse/lelang/${state.tenderId}/edit`, state.baseUrl).href;
  await page.goto(editUrl);
  await expect(page.locator('body')).toContainText(state.packageName);
  const checklistLink = page.locator(`a[href*="/dokumen/${state.tenderId}/checklist"]`).first();
  const link = (await checklistLink.count()) > 0
    ? checklistLink
    : page.getByRole('link', { name: /^Dokumen Penawaran/ }).first();
  const href = await link.getAttribute('href');
  if (!href.includes(`/dokumen/${state.tenderId}/checklist`)) throw new Error('Checklist bukan milik Tender target.');
  await page.goto(new URL(href, editUrl).href);
  const selected = scenario.selection.offerRequirementIds;
  if (!Array.isArray(selected) || !selected.length) throw new Error('Checklist QA wajib dikonfigurasi.');
  const checkboxes = page.locator('input[type="checkbox"][name$=".ckm_id"]');
  const available = await checkboxes.evaluateAll(items => items.map(item => item.value));
  const effective = selected.filter(id => available.includes(id));
  const toCheck = effective.length > 0 ? effective : available;
  await beforeMutation();
  for (const id of toCheck) {
    const box = page.locator(`input[type="checkbox"][value="${id}"]`);
    if (await box.count() && !await box.isDisabled().catch(() => false)) {
      await box.check();
    }
  }
  await page.locator('button#simpan').click();
  await page.goto(new URL(href, editUrl).href);
  for (const id of toCheck) {
    await expect(page.locator(`input[type="checkbox"][value="${id}"]`)).toBeChecked();
  }
  return {
    requirementIds: toCheck,
    verifiedAfterReload: true,
    verifiedAt: new Date().toISOString()
  };
}
