/** Reject unrelated notifications before any supplier approval action. */
export function assertPaymentNotificationMatches(packageId, notificationText) {
  if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(packageId || '')) {
    throw new Error('ID paket pembayaran tidak valid.');
  }
  const text = String(notificationText || '').replace(/\s+/g, ' ').trim();
  const exactId = new RegExp(`(?:^|[^A-Z0-9])${packageId}(?:$|[^A-Z0-9])`);
  if (!exactId.test(text) || !/Pembayaran di luar sistem/i.test(text)) {
    throw new Error('Notifikasi bukan pengajuan pembayaran untuk paket yang sedang diuji.');
  }
  return {
    packageId,
    notificationText: text
  };
}
