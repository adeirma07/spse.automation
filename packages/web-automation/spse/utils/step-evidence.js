import { captureGuideStep } from './guide-capture.js';

/** Capture successful verifications and failures as well as the existing action screenshots. */
export function instrumentStepEvidence(PageObject, labels) {
  for (const [method, label] of Object.entries(labels)) {
    const original = PageObject.prototype[method];
    if (typeof original !== 'function') throw new Error(`Evidence method missing: ${method}`);
    PageObject.prototype[method] = async function (...args) {
      if (process.env.SPSE_GUIDE_CAPTURE !== 'true') return original.apply(this, args);
      try {
        const result = await original.apply(this, args);
        const page = this.getActivePage ? this.getActivePage() : this.page;
        if (page && !page.isClosed()) await captureGuideStep(page, {
          instruction: label,
          action: 'Verifikasi',
          expected: 'Langkah selesai tanpa error.',
        });
        return result;
      } catch (error) {
        const page = this.getActivePage ? this.getActivePage() : this.page;
        if (page && !page.isClosed()) await captureGuideStep(page, {
          instruction: `GAGAL - ${label}`,
          action: 'Gagal',
          expected: error.message.slice(0, 500),
        }).catch(() => {});
        throw error;
      }
    };
  }
}
