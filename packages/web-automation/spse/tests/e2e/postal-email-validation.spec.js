import path from 'node:path';
import { test, expect } from '../../fixtures/workflow.fixture.js';
import { verifyNonTenderPostalEmails } from '../../utils/postal-email-validator.js';

test(
  'Validasi pengiriman email Non-Tender pada Postal webmail',
  { tag: ['@QA-T1', '@feature:email-validation', '@e2e'] },
  async ({ userPPK }, testInfo) => {
    test.setTimeout(300000);
    const manifestPath = path.resolve(process.env.SPSE_PACKAGE_MANIFEST || '');
    const stages = process.env.SPSE_EMAIL_VALIDATION_STAGES
      ? process.env.SPSE_EMAIL_VALIDATION_STAGES
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)
      : null;

    const summary = await verifyNonTenderPostalEmails({
      manifestPath,
      stages,
      fallbackPpkUsername: userPPK?.username || null,
    });

    await testInfo.attach('postal-email-validation.json', {
      body: Buffer.from(JSON.stringify(summary, null, 2)),
      contentType: 'application/json',
    });

    expect(summary.results.length).toBeGreaterThan(0);
    expect(summary.missing).toEqual([]);
    expect(summary.allMatched).toBeTruthy();
  }
);
