function requiredHtml(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} HTML Flow 9 wajib tersedia.`);
  }
  return value;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCount(value, pattern) {
  return (value.match(pattern) || []).length;
}

export function assertFlow9DomContract({
  overviewHtml,
  winnerHtml,
  approvalHtml,
  provider,
}) {
  const overview = requiredHtml(overviewHtml, 'Overview');
  const winner = requiredHtml(winnerHtml, 'Penetapan Pemenang');
  const approval = requiredHtml(approvalHtml, 'Persetujuan Pemenang');
  const providerName = String(provider || '').trim();
  if (!providerName) throw new Error('Provider kontrak DOM Flow 9 wajib diisi.');
  const providerPattern = new RegExp(
    `<a[^>]*>\\s*${escapeRegExp(providerName)}\\s*</a>`,
    'gi'
  );
  const providerMatchCount = matchCount(overview, providerPattern);
  if (providerMatchCount !== 1) {
    throw new Error(
      'Kontrak DOM Flow 9: provider exact ditemukan '
      + `${providerMatchCount} kali.`
    );
  }
  if (!/>\s*P\s*</i.test(overview)
    || !/>\s*Penetapan Pemenang\s*</i.test(overview)) {
    throw new Error('Kontrak DOM Flow 9: kolom P atau link penetapan hilang.');
  }
  if (!/<form[^>]+id="formPenetapanPemenang"[^>]+action="[^"]+"/i
    .test(winner)) {
    throw new Error('Kontrak DOM Flow 9: form penetapan/action hilang.');
  }
  if (matchCount(winner, new RegExp(
    `>\\s*${escapeRegExp(providerName)}\\s*<`,
    'gi'
  )) !== 1
    || !/name="urutan\[[^"]+\]"/i.test(winner)
    || !/id="submit"/i.test(winner)) {
    throw new Error('Kontrak DOM Flow 9: row/input/submit pemenang tidak valid.');
  }
  if (!/<input(?=[^>]*type="file")(?=[^>]*(?:bahp|hasil[ _-]*pemilihan))[^>]*>/i
    .test(winner)
    && !/<(?:a|button)[^>]*>[^<]*(?:upload|unggah)[^<]*BAHP/i.test(winner)) {
    throw new Error('Kontrak DOM Flow 9: upload BAHP eksplisit hilang.');
  }
  const approvalMembers = [...approval.matchAll(
    /<tr[^>]*>\s*<td[^>]*>\s*([^<]+?)\s*<\/td>/gi
  )].map((match) => match[1].trim()).filter(Boolean);
  if (approvalMembers.length !== 3
    || new Set(approvalMembers.map((name) => name.toLowerCase())).size !== 3) {
    throw new Error('Kontrak DOM Flow 9: tabel harus memiliki 3 Pokja unik.');
  }
  if (!/<form[^>]+action="[^"]+"[^>]*>[\s\S]*id="setuju"/i
    .test(approval)) {
    throw new Error('Kontrak DOM Flow 9: form/tombol persetujuan hilang.');
  }
  return Object.freeze({
    providerMatchCount,
    approvalMemberCount: approvalMembers.length,
    winnerMinutesUpload: true,
  });
}
