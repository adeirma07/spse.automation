import { setTimeout as delay } from 'node:timers/promises';
import { isFinalTenderOfferStatus } from './completion.js';

export function assertTenderSigningResponse(status, payload, operation) {
  const result = payload?.data?.[operation];
  if (!Number.isInteger(status) || status < 200 || status >= 300 || payload?.errors?.length || result?.__typename === 'GenericError' || !result) {
    const messages = payload?.errors?.map(error => error.message).filter(Boolean) || [];
    if (result?.message) messages.push(result.message);
    const error = new Error(`Layanan penandatanganan Tender gagal pada ${operation}: HTTP ${status}; ${messages.join('; ') || 'respons tidak memuat hasil operasi'}.`);
    error.name = 'TenderSigningServiceError';
    error.serviceEvidence = {
      operation,
      httpStatus: status,
      code: result?.code || payload?.errors?.[0]?.extensions?.code || null,
      reqId: result?.reqId || null,
    };
    throw error;
  }
  return result;
}

export async function clickTenderSigningAction(page, button, operation) {
  const responsePromise = page.waitForResponse(response => response.url().includes('/graphql')
    && response.request().postData()?.includes(operation), { timeout: 60000 });
  const [response] = await Promise.all([responsePromise, button.click()]);
  return assertTenderSigningResponse(response.status(), await response.json().catch(() => null), operation);
}

export function tenderSigningUrl(result) {
  try {
    const url = new URL(result?.signingUrl);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('invalid');
    return url.href;
  } catch {
    const error = new Error('Server belum memberikan URL tanda tangan HTTPS yang valid untuk submission ini. Privy tidak dapat dibuka.');
    error.name = 'TenderSigningServiceError';
    throw error;
  }
}

// Navigate with Playwright when window.open is blocked or the UI helper does
// not create a popup. Do not copy the signed URL into manifest/failure evidence.
export async function openTenderSigningProvider(page, result, popups = new Set(), { popupTimeoutMs = 1000 } = {}) {
  const signingUrl = tenderSigningUrl(result);
  const origin = new URL(signingUrl).origin;
  const candidate = () => [...popups].find(tab => {
    if (tab.isClosed()) return false;
    if (tab.url() === 'about:blank') return true;
    try {
      return new URL(tab.url()).origin === origin;
    } catch {
      return false;
    }
  });
  const popupDeadline = Date.now() + popupTimeoutMs;
  let provider = candidate();
  while (!provider && Date.now() < popupDeadline) {
    await delay(50);
    provider = candidate();
  }
  const created = !provider;
  provider ||= await page.context().newPage();
  popups.add(provider);
  try {
    if (!created && provider.url() === 'about:blank') {
      await provider.waitForURL(/^https:\/\//, { timeout: 3000 }).catch(() => {});
    }
    if (created || provider.url() === 'about:blank') {
      const response = await provider.goto(signingUrl, {
        waitUntil: 'domcontentloaded',
        timeout: 60000
      });
      if (!response?.ok()) throw new Error('HTTP error');
    } else {
      // Signed links can be single-use; never reload a native popup that is
      // already opening this provider session.
      await provider.waitForLoadState('domcontentloaded', { timeout: 60000 });
    }
    await provider.bringToFront();
  } catch {
    const error = new Error('URL sesi tanda tangan telah diterima, tetapi halaman provider gagal dimuat. Periksa koneksi atau layanan Privy.');
    error.name = 'TenderSigningNavigationError';
    error.providerEvidence = {
      opened: false,
      origin
    };
    throw error;
  }
  return provider;
}

export async function readTenderSubmissionStatus(page, tenderId, docType = 'TECHNICAL_ADMINISTRATION_PRICE') {
  const response = await page.evaluate(async ({ id, offerDocType }) => {
    const cookie = document.cookie.split('; ').find(value => value.startsWith('_pomerium_csrf='));
    const csrf = cookie ? decodeURIComponent(cookie.slice(cookie.indexOf('=') + 1)) : null;
    const result = await fetch('/graphql', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(csrf ? { 'x-xsrf-token': csrf } : {})
      },
      body: JSON.stringify({
        query: `query TenderOfferCompletion($tenderId: ID!, $docType: TenderOfferType!) {
          procurementTenderOfferSubmissionStatus(tenderId: $tenderId, docType: $docType) {
            __typename
            ... on SubmissionStatusResponse { status submissionId }
            ... on GenericError { code message }
          }
        }`,
        variables: {
          tenderId: id,
          docType: offerDocType
        },
      }),
    });
    return {
      status: result.status,
      payload: await result.json().catch(() => null)
    };
  }, {
    id: tenderId,
    offerDocType: docType
  });
  return assertTenderSigningResponse(response.status, response.payload, 'procurementTenderOfferSubmissionStatus');
}

export async function handleTenderSigningPopup(popup, {
  otp, requestOtp, onProgress = async () => {}, isParentCompleted = null, timeoutMs = 180000, pollMs = 500
} = {}) {
  const steps = [];
  const performed = new Set();
  let deadline = Date.now() + timeoutMs;
  let signingOtp = otp;
  if (popup.isClosed()) return {
    completed: false,
    closed: true,
    steps
  };
  await popup.waitForLoadState('domcontentloaded', { timeout: 30000 }).catch(() => {});
  while (Date.now() < deadline) {
    if (popup.isClosed()) return {
      completed: false,
      closed: true,
      steps
    };
    for (const surface of popup.frames()) {
      const success = surface.getByText(/Successful Signature Confirmation|Your signature has been successfully verified|Tanda tangan berhasil(?: diverifikasi)?|Berhasil ditandatangani/i).first();
      if (await success.isVisible().catch(() => false)) return {
        completed: true,
        steps: [...steps, 'SUCCESS']
      };

      const rejected = surface.getByText(/(?:invalid|incorrect|expired) OTP|OTP (?:tidak valid|salah|kedaluwarsa)|insufficient (?:signature |privy )?balance|saldo.*tidak mencukupi/i).first();
      if (await rejected.isVisible().catch(() => false)) {
        const error = new Error('Provider TTE menolak OTP atau kesiapan akun. Periksa halaman penandatangan; penawaran belum selesai.');
        error.name = 'TenderSigningAccountError';
        throw error;
      }

      const otpFields = surface.locator('input[autocomplete="one-time-code"], input[placeholder*="OTP" i], input[name*="otp" i]');
      const digitFields = surface.locator('input[maxlength="1"]:visible');
      if (await otpFields.first().isVisible().catch(() => false) || await digitFields.first().isVisible().catch(() => false)) {
        const digitCount = await digitFields.count();
        const singleLength = digitCount < 4 && await otpFields.first().isVisible().catch(() => false)
          ? Number(await otpFields.first().getAttribute('maxlength')) : 0;
        const length = digitCount >= 4 && digitCount <= 8 ? digitCount
          : singleLength >= 4 && singleLength <= 8 ? singleLength : 6;
        if (/^0+$/.test(signingOtp || '')) {
          signingOtp = '0'.repeat(length);
        }
        const validOtp = value => new RegExp(`^\\d{${length}}$`).test(value || '');
        if (!validOtp(signingOtp) && requestOtp) {
          const requestedAt = Date.now();
          signingOtp = await requestOtp({ length });
          deadline += Date.now() - requestedAt;
          // The signer may complete in the visible browser while the OTP
          // callback is waiting. Re-check the provider before touching inputs.
          if (await success.isVisible().catch(() => false)) return {
            completed: true,
            steps: [...steps, 'SUCCESS'],
            reconciledAfterOtpPrompt: true,
          };
        }
        if (!validOtp(signingOtp)) {
          const error = new Error(`Tab TTE meminta OTP ${length} digit. Isi SPSE_TENDER_SIGNING_OTP dari penandatangan QA; penawaran belum boleh dilanjutkan.`);
          error.name = 'TenderSigningOtpRequiredError';
          throw error;
        }
        if (!performed.has('OTP')) {
          if (digitCount === length) {
            for (let i = 0; i < length; i++) {
              if (await success.isVisible().catch(() => false)) return {
                completed: true,
                steps: [...steps, 'SUCCESS']
              };
              try {
                await digitFields.nth(i).fill(signingOtp[i]);
              } catch (error) {
                if (await success.isVisible().catch(() => false)) return {
                  completed: true,
                  steps: [...steps, 'SUCCESS']
                };
                throw error;
              }
            }
          } else {
            await otpFields.first().fill(signingOtp);
          }
          steps.push('OTP');
          performed.add('OTP');
        }
        const verifyName = /^(Continue|Konfirmasi|Verifikasi|Verifikasi dan tanda tangani|Submit|Kirim)$/i;
        const verify = surface.getByRole('button', { name: verifyName })
          .or(surface.getByRole('link', { name: verifyName })).first();
        if (!performed.has('VERIFY_OTP') && await verify.isVisible().catch(() => false) && await verify.isEnabled()) {
          await verify.click();
          performed.add('VERIFY_OTP');
          steps.push('VERIFY_OTP');
          await onProgress('VERIFY_OTP');
        }
        continue;
      }

      // Each action is taken once. In particular, never request another OTP
      // while the provider is processing the previous confirmation.
      for (const [step, name] of [
        ['REVIEW_AND_SIGN', /^(Tinjau dan tanda tangani|Review and sign)$/i],
        ['CONFIRM', /^(Yes,?\s*continue|Ya,?\s*lanjutkan|Lanjutkan)$/i],
        ['SIGN_DOCUMENT', /^(Sign Document|Tanda tangani dokumen)$/i],
        ['AGREE_AND_CONTINUE', /^(Setuju dan lanjutkan|Agree and continue)$/i],
        ['SIGN', /^(Sign|Tanda Tangani|Tandatangani|Setuju & Tanda Tangan|Tanda tangani sekarang|Konfirmasi)$/i],
      ]) {
        const control = surface.getByRole('button', { name })
          .or(surface.getByRole('link', { name })).first();
        if (!performed.has(step) && await control.isVisible().catch(() => false) && await control.isEnabled()) {
          await control.click();
          performed.add(step);
          steps.push(step);
          await onProgress(step);
          break;
        }
      }
    }
    if (performed.has('VERIFY_OTP') && isParentCompleted && await isParentCompleted().catch(() => false)) {
      return {
        completed: true,
        steps: [...steps, 'PARENT_SUBMITTED'],
      };
    }
    await delay(pollMs);
  }
  const error = new Error(`Tanda tangan belum dikonfirmasi provider dalam batas waktu. Langkah terakhir: ${steps.at(-1) || 'menunggu halaman Privy'}.`);
  error.name = 'TenderSigningPendingError';
  throw error;
}

// The callback from Privy can reach SPSE after the browser shows success.
// A pending uploader heading is neither a failure nor proof of submission.
export async function waitForTenderOfferCompletion(read, { timeoutMs = 120000, pollMs = 2000 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let evidence;
  do {
    evidence = await read();
    if (evidence.submission?.status === 'SUBMITTED'
      && (evidence.submission.submissionId || evidence.signedOfferAvailable === true)
      && isFinalTenderOfferStatus(evidence.statusAfter)) {
      return {
        ...evidence,
        verifiedAfterReload: true
      };
    }
    if (!['NONE', 'WAITING_ESIGN', 'SUBMITTED'].includes(evidence.submission?.status)) {
      throw new Error('Status server penawaran tidak dikenal saat menunggu callback TTE.');
    }
    if (Date.now() >= deadline) break;
    await delay(pollMs);
  } while (Date.now() < deadline);
  const error = new Error(`SPSE belum mengonfirmasi penawaran terkirim final; status server ${evidence?.submission?.status || '-'}. Rekonsiliasi sebelum retry.`);
  error.name = 'TenderSigningPendingError';
  throw error;
}
