import { expect } from '@playwright/test';
import { validateRecipe } from './workflow.js';

// Adapter UI deklaratif: tidak menyalin endpoint nonlelang ke Tender.
// Selector dan bukti wajib berasal dari inspeksi environment yang dituju.
export class TenderRecipePage {
  constructor(page, baseUrl, state) {
    this.page = page;
    this.baseUrl = baseUrl;
    this.state = state;
  }

  expand(value) {
    return String(value).replace(/\{(packageId|packageName|tenderId)\}/g, (_, key) => {
      if (!this.state[key]) throw new Error(`Identitas ${key} belum tersedia.`);
      return this.state[key];
    });
  }

  async open(recipe) {
    validateRecipe(recipe);
    const url = new URL(this.expand(recipe.entry), this.baseUrl);
    if (url.origin !== new URL(this.baseUrl).origin || /nontender|nonlelang/i.test(url.pathname)) {
      throw new Error('Entry harus berada pada origin SPSE Tender yang dikonfigurasi.');
    }
    await this.page.goto(url.href);
    await expect(this.page.locator(recipe.identity)).toContainText(this.state.packageName);
    for (const step of recipe.before) await this.perform(step);
  }

  async perform(step) {
    const target = this.page.locator(this.expand(step.selector));
    await expect(target).toHaveCount(1);
    const value = step.value === undefined ? undefined : this.expand(step.value);
    switch (step.action) {
    case 'click': await target.click();
      break;
    case 'fill': await target.fill(value);
      break;
    case 'select': await target.selectOption({ label: value });
      break;
    case 'check': await target.check();
      break;
    case 'upload': await target.setInputFiles(value);
      break;
    case 'text': await expect(target).toContainText(value);
      break;
    case 'visible': await expect(target).toBeVisible();
      break;
    case 'enabled': await expect(target).toBeEnabled();
      break;
    case 'disabled': await expect(target).toBeDisabled();
      break;
    default: throw new Error(`Aksi tidak dikenal: ${step.action}`);
    }
  }

  async run(recipe) {
    for (const step of recipe.actions) await this.perform(step);
    await this.page.reload();
    await expect(this.page.locator(recipe.identity)).toContainText(this.state.packageName);
    for (const step of recipe.after) await this.perform(step);
    return {
      verifiedAt: new Date().toISOString(),
      url: new URL(this.page.url()).pathname
    };
  }
}
