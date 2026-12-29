export function tenderFailureEvidence(error, environment = process.env) {
  let message = String(error?.message || error);
  let providerOrigin = null;
  if (error?.providerEvidence) {
    try {
      providerOrigin = new URL(error.providerEvidence.origin).origin;
    } catch { /* Keep the original failure reportable. */ }
  }
  for (const [key, value] of Object.entries(environment)) {
    if (/(?:PASSWORD|TOKEN|SECRET|OTP|PIN)(?:_|$)/i.test(key) && typeof value === 'string' && value.length >= 4) {
      message = message.replaceAll(value, '[redacted]');
    }
  }
  // Authentication redirects can include credentials in query parameters.
  message = message.replace(/https?:\/\/[^\s<>"']+/g, value => {
    try {
      const url = new URL(value);
      return url.origin + url.pathname;
    } catch {
      return '[URL]';
    }
  });
  return {
    status: ['TenderSigningServiceError', 'TenderSigningPendingError', 'TenderSigningAccountError', 'TenderSigningNavigationError',
      'TenderOpeningProcessingError', 'TenderOpeningServiceError', 'TenderPaymentServiceError', 'TenderPaymentPendingError'].includes(error?.name) ? 'BLOCKED'
      : error?.name === 'TenderSigningOtpRequiredError' ? 'PENDING_USER_ACTION' : 'FAILED',
    name: error?.name || 'Error',
    message: message.slice(0, 6000),
    ...(error?.providerEvidence ? {
      provider: {
        opened: error.providerEvidence.opened === true,
        origin: providerOrigin,
      }
    } : {}),
    ...(error?.serviceEvidence ? {
      service: {
        operation: error.serviceEvidence.operation,
        httpStatus: error.serviceEvidence.httpStatus,
        code: error.serviceEvidence.code,
        reqId: error.serviceEvidence.reqId,
      }
    } : {}),
  };
}
