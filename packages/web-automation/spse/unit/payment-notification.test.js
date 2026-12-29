import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertPaymentNotificationMatches } from '../utils/payment-notification.js';

const target = '01M520P0KY8AKY90SGZMTCQFM0';
const oldPackage = '01M4Z9W3BBECKBWZVY7W8FMY9Y';

test('Payment approval accepts the exact package notification', () => {
  const result = assertPaymentNotificationMatches(target, `${target}\nPembayaran di luar sistem untuk ${target} telah diajukan.`);
  assert.equal(result.packageId, target);
});

test('Payment approval rejects an old package, a partial ID, and unrelated notification', () => {
  for (const text of [
    `Pembayaran di luar sistem untuk ${oldPackage} telah diajukan.`,
    `Pembayaran di luar sistem untuk ${target}A telah diajukan.`,
    `Undangan negosiasi untuk ${target}`,
  ]) assert.throws(() => assertPaymentNotificationMatches(target, text));
  assert.throws(() => assertPaymentNotificationMatches('', `Pembayaran di luar sistem untuk ${target}`));
});
