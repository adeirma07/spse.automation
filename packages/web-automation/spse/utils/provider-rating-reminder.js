/** Dismiss only the informational reminder; never submit a provider rating. */
export async function dismissProviderRatingReminder(page, timeout = 3000) {
  const reminder = page.getByRole('dialog', {
    name: 'Penilaian Kinerja Penyedia',
    exact: true
  });
  if (!await reminder.waitFor({
    state: 'visible',
    timeout
  }).then(() => true).catch(() => false)) return false;
  await reminder.getByRole('button', {
    name: 'Tutup',
    exact: true
  }).click();
  await reminder.waitFor({ state: 'hidden' });
  return true;
}
