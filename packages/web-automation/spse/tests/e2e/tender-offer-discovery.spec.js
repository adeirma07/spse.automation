/* eslint-disable no-console */
import { test } from '@playwright/test';
import '../../../../common-module/config/index.js';
import { loginTenderActor } from '../../tender/session.js';

test('inspect submission status on 01M5V1CNXMMY1XSFD84HKE9P94', { tag: ['@QA-T2', '@e2e'] }, async ({ page }) => {
  test.setTimeout(60000);
  const activePage = await loginTenderActor(page, 'provider');
  const result = await activePage.evaluate(async () => {
    const xsrf = document.cookie
      .split('; ')
      .find((r) => r.startsWith('_pomerium_csrf='))
      ?.split('=')[1];
    const gql = async (query, variables = {}) => {
      const res = await fetch('/graphql', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(xsrf ? { 'x-xsrf-token': decodeURIComponent(xsrf) } : {}),
        },
        body: JSON.stringify({
          query,
          variables
        }),
      });
      return res.json();
    };
    const s = await gql(`query {
      procurementTenderOfferSubmissionStatus(tenderId: "01M5V1CNXMMY1XSFD84HKE9P94", docType: TECHNICAL_ADMINISTRATION_PRICE) {
        __typename
        ... on SubmissionStatusResponse { status submissionId }
        ... on GenericError { code message }
      }
    }`);
    return s;
  });
  console.log('CURRENT SUBMISSION STATUS:', JSON.stringify(result, null, 2));

  await activePage.goto('https://pengadaan.eproc.dev/spse/lelang/01M5V1CNXMMY1XSFD84HKE9P94', { waitUntil: 'domcontentloaded', });
  const bodyText = await activePage.locator('body').innerText();
  const infoMatch = bodyText.match(/Dokumen Penawaran Administrasi[\s\S]*?DOKUMEN PENAWARAN/i)?.[0];
  console.log('DETAIL OFFER SECTION:', infoMatch);
});
