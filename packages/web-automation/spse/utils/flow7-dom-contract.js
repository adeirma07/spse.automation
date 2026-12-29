function requiredHtml(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} HTML wajib tersedia.`);
  }
  return value;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertPattern(html, pattern, label) {
  if (!pattern.test(html)) {
    throw new Error(`Kontrak DOM Flow 7 berubah: ${label} tidak ditemukan.`);
  }
}

export function assertFlow7DomContract({
  overviewHtml,
  detailHtml,
  invitationHtml,
  provider,
}) {
  const overview = requiredHtml(overviewHtml, 'Overview');
  const detail = requiredHtml(detailHtml, 'Detail evaluasi');
  const invitation = requiredHtml(invitationHtml, 'Undangan');
  const normalizedProvider = String(provider || '').trim();
  if (!normalizedProvider) {
    throw new Error('Provider kontrak DOM Flow 7 wajib tersedia.');
  }
  const providerLinks = overview.match(new RegExp(
    `<a[^>]*>\\s*${escapeRegExp(normalizedProvider)}\\s*</a>`,
    'gi'
  )) || [];
  if (providerLinks.length !== 1) {
    throw new Error(
      'Kontrak DOM Flow 7 berubah: provider exact ditemukan '
      + `${providerLinks.length} kali.`
    );
  }
  assertPattern(overview, /Harga Penawaran/i, 'header Harga Penawaran');
  assertPattern(overview, /href="[^"]*\/verifikasivms"/i, 'link Verifikasi VMS');
  assertPattern(overview, /href="[^"]*\/konfirmasivms"/i, 'link Konfirmasi VMS');
  assertPattern(overview, />\s*B\s*</i, 'header kolom B');

  const proofFormMatch = detail.match(
    /<form[^>]+action="[^"]*checklist_pembuktian"[^>]*>([\s\S]*?)<\/form>/i
  );
  if (!proofFormMatch) {
    throw new Error(
      'Kontrak DOM Flow 7 berubah: form checklist_pembuktian tidak ditemukan.'
    );
  }
  const proofCheckboxCount = (
    proofFormMatch[1].match(/<input[^>]+type="checkbox"/gi) || []
  ).length;
  if (proofCheckboxCount === 0) {
    throw new Error(
      'Kontrak DOM Flow 7 berubah: checklist pembuktian tidak memiliki checkbox.'
    );
  }
  assertPattern(
    proofFormMatch[1],
    /<button[^>]+(?:id="simpan"|name="simpan")[^>]*>/i,
    'tombol Simpan pembuktian'
  );

  assertPattern(
    invitation,
    /<form[^>]+action="[^"]*submit_kirim_und_pembuktian"/i,
    'form undangan pembuktian'
  );
  for (const field of [
    'waktu',
    'sampai',
    'tempat',
    'is_online',
    'dibawa',
    'hadir',
  ]) {
    assertPattern(
      invitation,
      new RegExp(`name="${field}"`, 'i'),
      `field undangan ${field}`
    );
  }
  return Object.freeze({
    providerMatchCount: providerLinks.length,
    proofCheckboxCount,
    invitationFieldCount: 6,
  });
}
