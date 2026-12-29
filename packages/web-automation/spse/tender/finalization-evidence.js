import { isFinalContractStatus } from '../utils/contract-signing.js';

export const TENDER_FINALIZATION_VERSION = 1;
export const compact = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const equal = (a, b) => compact(a).toLocaleLowerCase('id-ID') === compact(b).toLocaleLowerCase('id-ID');

export function expectedTenderContractPrice(state) {
  return state?.evidence?.negotiation?.negotiatedPrice ?? state?.evidence?.winner?.winnerPrice;
}

export function tenderMoney(value) {
  const text = compact(value).replace(/^Rp\.?\s*/i, '');
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/.test(text)) {
    throw new Error(`Nilai rupiah server tidak dapat dibaca: ${value}`);
  }
  const number = Number(text.replace(/\./g, '').replace(',', '.'));
  if (!Number.isFinite(number) || number <= 0) throw new Error('Nilai rupiah server harus positif.');
  return number;
}

export function assertObservation(observation, state) {
  if (!observation || observation.verifiedAfterReload !== true
    || observation.responseStatus !== 200 || observation.tenderId !== state.tenderId
    || observation.packageId !== state.packageId) {
    throw new Error('Bukti server Tender belum terikat paket dan reload HTTP 200.');
  }
  const url = new URL(observation.url);
  if (url.origin !== new URL(state.baseUrl).origin || !url.pathname.startsWith('/spse/')) {
    throw new Error('URL bukti server Tender berbeda dari host paket.');
  }
}

export function rankTenderCandidates(snapshot) {
  const tables = snapshot.tables.filter(table => table.rows.some(row => row.cells.some(cell =>
    cell.links.some(link => /\/evaluasi\/[^/]+\/detail/.test(link.href)))));
  if (tables.length !== 1) throw new Error('Tabel peserta Tender harus unik.');
  const table = tables[0];
  const priceIndex = table.headers.findIndex(header => /(?:harga|penawaran).*terkoreksi/i.test(header));
  const fallbackIndex = table.headers.findIndex(header => /harga penawaran|penawaran harga/i.test(header));
  const column = priceIndex >= 0 ? priceIndex : fallbackIndex;
  const aspects = ['K', 'A', 'T', 'H'].map(key => table.headers.findIndex(header => header === key));
  if (column < 0 || aspects.some(index => index < 0)) {
    throw new Error('Kolom harga dan hasil K/A/T/H Tender belum dikenali; peringkat tidak ditebak.');
  }
  const candidates = table.rows.flatMap(row => {
    const links = row.cells.flatMap(cell => cell.links).filter(link => /\/evaluasi\/[^/]+\/detail/.test(link.href));
    if (!links.length) return [];
    if (links.length !== 1) throw new Error('Identitas peserta evaluasi tidak unik.');
    const link = links[0];
    const id = new URL(link.href, snapshot.url).pathname.match(/\/evaluasi\/([^/]+)\/detail/)[1];
    const passed = aspects.every(index => row.cells[index]?.checked === true
      || /^(?:lulus|memenuhi|sesuai)$/i.test(row.cells[index]?.text || ''));
    if (!passed) return [];
    return [{
      id,
      name: compact(link.text),
      price: tenderMoney(row.cells[column]?.text),
      detailUrl: new URL(link.href, snapshot.url).href
    }];
  }).sort((a, b) => a.price - b.price);
  if (!candidates.length || new Set(candidates.map(candidate => candidate.id)).size !== candidates.length) {
    throw new Error('Peserta lulus dengan harga server yang unik belum tersedia.');
  }
  if (candidates.length > 1 && candidates[0].price === candidates[1].price) {
    throw new Error('Harga terendah sama; keputusan peringkat server diperlukan.');
  }
  return candidates;
}

export function winnerFromEvaluation(snapshot, members) {
  const candidates = rankTenderCandidates(snapshot);
  const table = snapshot.tables.find(item => item.rows.some(row => row.cells.some(cell =>
    cell.links.some(link => /\/evaluasi\/[^/]+\/detail/.test(link.href)))));
  const winnerColumn = table.headers.findIndex(header => header === 'P');
  const selected = table.rows.filter(row => row.cells[winnerColumn]?.star).flatMap(row =>
    row.cells.flatMap(cell => cell.links).filter(link => /\/evaluasi\/[^/]+\/detail/.test(link.href)));
  if (selected.length !== 1 || !selected[0].href.includes(`/evaluasi/${candidates[0].id}/detail`)) {
    throw new Error('Pemenang server belum ditetapkan sesuai peserta lulus berperingkat pertama.');
  }
  const approvalTable = snapshot.tables.find(item => item.headers.some(header => /Anggota Pokja Pemilihan/i.test(header)));
  const approvals = approvalTable?.rows.filter(row => row.cells.length >= 2).map(row => ({
    memberName: row.cells[0].text,
    approved: !row.cells[1].rejected && (row.cells[1].checked || /^Setuju$/i.test(row.cells[1].text)),
  })) || [];
  if (members?.length !== 3 || approvals.length !== members.length
    || new Set(approvals.map(item => compact(item.memberName).toLowerCase())).size !== members.length
    || !members.every(name => approvals.some(item => equal(item.memberName, name) && item.approved))) {
    throw new Error('Persetujuan penetapan pemenang seluruh Pokja belum terverifikasi.');
  }
  return {
    ...candidates[0],
    candidates,
    approvals
  };
}

export function publishedWinner(snapshot, winner) {
  if (/Belum Ada Pemenang|Pemenang belum ditetapkan/i.test(snapshot.text)) {
    throw new Error('Server menampilkan Belum Ada Pemenang.');
  }
  const published = snapshot.tables.some(table => table.rows.some(row =>
    row.cells.some(cell => equal(cell.primaryText || cell.text, winner.name))
    && (/^Nama Pemenang\b/i.test(row.text)
      || table.headers.some(header => /^(?:Nama )?Pemenang$/i.test(header))
      || (/^Urutan 1\b/i.test(row.cells[0]?.text) && row.cells[0]?.star
        && /Pemenang Hasil Evaluasi/i.test(row.cells[0]?.text)))));
  const bahp = snapshot.links.filter(link => /Berita Acara Hasil (?:Pemilihan|Pelelangan)|BAHP/i.test(
    [link.text, link.documentKind].join(' '))
    && !/^(?:Cetak|Upload)$/i.test(link.text)
    && link.href && !/^(?:#|javascript:)/i.test(link.href));
  if (!published || bahp.length !== 1) throw new Error('Publikasi pemenang dan dokumen BAHP belum tersedia pada server.');
  return {
    winnerId: winner.id,
    winnerName: winner.name,
    bahpUrl: new URL(bahp[0].href, snapshot.url).href
  };
}

export function sppbjRecord(snapshot, expected) {
  const tables = snapshot.tables.filter(table => table.headers.some(header => /Nomor SPPBJ/i.test(header)));
  if (tables.length !== 1) throw new Error('Tabel e-Kontrak/SPPBJ tidak tersedia atau tidak unik.');
  const table = tables[0];
  const index = label => table.headers.findIndex(header => label.test(header));
  const numberIndex = index(/^Nomor SPPBJ$/i);
  const providerIndex = index(/^Penyedia$/i);
  const contractIndex = index(/^Surat Perjanjian$/i);
  const priceIndex = index(/^Harga Kontrak$/i);
  const statusIndex = index(/^Status$/i);
  const rows = table.rows.filter(row => row.cells[numberIndex]?.links.some(link => compact(link.text) === expected.number));
  if (rows.length > 1) throw new Error('Nomor SPPBJ server tidak unik.');
  if (!rows.length) {
    const empty = table.rows.length > 0 && table.rows.every(row =>
      /^(?:Tidak ditemukan data yang sesuai|Tidak ada data(?: pada tabel ini)?|No data available in table)$/i.test(row.text));
    if (!empty) throw new Error('Daftar SPPBJ belum membuktikan record yang dicari atau keadaan kosong.');
    return null;
  }
  const row = rows[0];
  const link = row.cells[numberIndex].links.find(item => compact(item.text) === expected.number);
  const detail = new URL(link.href, snapshot.url);
  const id = detail.searchParams.get('sppbjId');
  if (!id || (expected.id && id !== expected.id) || !equal(row.cells[providerIndex]?.text, expected.provider)) {
    throw new Error('ID/penyedia pada SPPBJ server berbeda dari pemenang paket.');
  }
  if (detail.origin !== new URL(snapshot.url).origin) throw new Error('Detail SPPBJ berbeda host.');
  const contractLinks = row.cells[contractIndex]?.links.filter(item => item.href && !/^(?:#|javascript:)/i.test(item.href)) || [];
  const contractLink = contractLinks.length === 1 ? contractLinks[0] : null;
  return {
    id,
    number: compact(link.text),
    provider: compact(row.cells[providerIndex].text),
    detailUrl: detail.href,
    contractNumber: contractLink ? compact(contractLink.text) : null,
    contractUrl: contractLink ? new URL(contractLink.href, snapshot.url).href : null,
    value: priceIndex >= 0 && /\d/.test(row.cells[priceIndex]?.text || '') ? tenderMoney(row.cells[priceIndex].text) : null,
    status: compact(row.cells[statusIndex]?.text),
  };
}

export function assertFinalizationEvidence(stage, evidence, expectedState) {
  if (evidence.verificationVersion !== TENDER_FINALIZATION_VERSION || !evidence.serverVerification) {
    throw new Error('Bukti tahap akhir lama perlu rekonsiliasi server.');
  }
  const state = expectedState || evidence;
  if (evidence.tenderId !== state.tenderId || evidence.packageId !== state.packageId) {
    throw new Error('Identitas bukti tahap akhir berbeda dari manifest.');
  }
  const observations = evidence.serverVerification;
  for (const observation of Object.values(observations)) assertObservation(observation, state);
  const isRoute = (observation, path) => new URL(observation.url).pathname === path;
  if (stage === 'winner') {
    const { determination, publication } = observations;
    if (!determination || !publication || determination.winnerId !== evidence.winnerId
      || publication.winnerId !== evidence.winnerId || !equal(determination.winnerName, evidence.winnerName)
      || !equal(publication.winnerName, evidence.winnerName) || !publication.bahpUrl
      || determination.approvals?.length !== 3 || !determination.approvals.every(item => item.approved)
      || new Set(determination.approvals.map(item => compact(item.memberName).toLowerCase())).size !== 3
      || !Number.isFinite(determination.price) || determination.price <= 0
      || determination.price !== evidence.winnerPrice || publication.documentStatus !== 200
      || !isRoute(determination, `/spse/evaluasi/${state.tenderId}`)
      || !isRoute(publication, `/spse/lelang/${state.tenderId}`)) {
      throw new Error('Penetapan, tiga persetujuan Pokja, BAHP, dan publikasi pemenang belum terverifikasi.');
    }
    if (new URL(publication.bahpUrl).origin !== new URL(state.baseUrl).origin) throw new Error('BAHP berbeda host.');
  } else {
    const record = observations.record;
    if (!record?.id || record.id !== evidence.sppbjId || record.number !== evidence.sppbjNumber
      || !equal(record.provider, evidence.winnerName)) throw new Error('Record SPPBJ server belum cocok.');
    if (expectedState?.evidence?.winner && !equal(record.provider, expectedState.evidence.winner.winnerName)) {
      throw new Error('Penyedia SPPBJ berbeda dari checkpoint pemenang terverifikasi.');
    }
    if (stage === 'contract' && expectedState?.evidence?.sppbj
      && (record.id !== expectedState.evidence.sppbj.sppbjId || record.number !== expectedState.evidence.sppbj.sppbjNumber)) {
      throw new Error('Kontrak berbeda dari checkpoint SPPBJ terverifikasi.');
    }
    if (!isRoute(record, '/spse/sppbj/sppbjppk')
      || new URL(record.url).searchParams.get('lelangId') !== state.tenderId
      || new URL(record.detailUrl).searchParams.get('sppbjId') !== record.id
      || new URL(record.detailUrl).origin !== new URL(state.baseUrl).origin) {
      throw new Error('Record SPPBJ tidak terikat pada Tender dan ID detail yang sama.');
    }
    if (stage === 'sppbj' && (!observations.detail || observations.detail.number !== record.number
      || observations.detail.id !== record.id || observations.detail.url !== record.detailUrl)) {
      throw new Error('SPPBJ belum dibaca ulang dari formulir detail server.');
    }
    if (stage === 'contract' && (!record.contractUrl || record.contractNumber !== evidence.contractNumber
      || new URL(record.contractUrl).origin !== new URL(state.baseUrl).origin
      || new URL(record.contractUrl).searchParams.get('sppbjId') !== record.id
      || record.value !== evidence.contractValue || !isFinalContractStatus(record.status))) {
      throw new Error('Nomor/nilai dan status tanda tangan kontrak belum final pada server.');
    }
    if (stage === 'contract' && (!observations.detail || observations.detail.url !== record.contractUrl
      || observations.detail.id !== record.id || observations.detail.contractNumber !== record.contractNumber
      || observations.detail.value !== record.value)) {
      throw new Error('Nomor/nilai kontrak belum dibaca ulang dari detail SPPBJ yang sama.');
    }
    if (stage === 'contract' && /^Selesai$/i.test(record.status) && evidence.completionMode !== 'SPSE_ECONTRACT') throw new Error('Status Selesai memerlukan bukti alur e-Kontrak, bukan flag tanda tangan.');
    if (stage === 'contract' && evidence.completionMode === 'SPSE_ECONTRACT') {
      if (!evidence.contractId || evidence.signed !== false || evidence.serverCompleted !== true || !/^Selesai$/i.test(record.status)) throw new Error('Penyelesaian e-Kontrak harus berasal dari status Selesai server.');
      const parts = ['sskk', 'spmk', 'payment', 'physical', 'fho'];
      if (parts.some(key => !observations[key]?.persisted || observations[key].sppbjId !== record.id
        || observations[key].contractId !== evidence.contractId)) throw new Error('Bukti bagian e-Kontrak tidak terikat SPPBJ dan kontrak yang sama.');
      const sameQuery = (key, path, param, value) => new URL(observations[key].url).pathname === path
        && new URL(observations[key].url).searchParams.get(param) === value;
      if (!sameQuery('sskk', '/spse/sskk/pilihcarapembayaran', 'id', record.id)
        || observations.sskk.method !== 'Sekaligus' || !/^[a-f0-9]{64}$/.test(observations.sskk.documentSha256 || '')
        || (!sameQuery('spmk', '/spse/spk/editspmk', 'sppbjId', record.id)
          && !sameQuery('spmk', '/spse/spk/editpesanan', 'sppbjId', record.id))
        || new URL(observations.spmk.url).searchParams.get('kontrakId') !== evidence.contractId
        || !new URL(observations.spmk.url).searchParams.get('pesananId') || !observations.spmk.number
        || !sameQuery('payment', '/spse/pembayaran/viewbap', 'kontrakId', evidence.contractId)
        || !new URL(observations.payment.url).searchParams.get('bapId') || observations.payment.amount !== evidence.contractValue
        || !sameQuery('physical', '/spse/pembayaran/daftarpembayaran', 'kontrakId', evidence.contractId)
        || observations.physical.progress !== 100
        || !sameQuery('fho', '/spse/sppbj/pilihstatuskontrak', 'id', record.id)
        || (observations.fho.fhoRequired !== false && !/^[a-f0-9]{64}$/.test(observations.fho.documentSha256 || ''))) throw new Error('SSKK, SPMK, BAP, progres, atau FHO belum terverifikasi lengkap.');
      const buyer = evidence.ekontrak?.buyer;
      const seller = evidence.ekontrak?.seller;
      const pnbp = evidence.ekontrak?.pnbp;
      if (buyer?.accepted !== true || buyer.responseStatus !== 200 || buyer.contractId !== evidence.contractId
        || buyer.operation !== 'proposePaymentOutsideSystem') throw new Error('Pengajuan pembayaran buyer belum diterima server untuk kontrak ini.');
      if (seller && (seller.isSuccess !== true || seller.responseStatus !== 200 || seller.contractId !== evidence.contractId
        || !equal(seller.providerName, record.provider) || seller.operation !== 'decidePaymentOutsideSystem')) throw new Error('Persetujuan penyedia tidak cocok dengan kontrak dan pemenang.');
      const requireLivePnbp = new URL(state.baseUrl).hostname === 'pengadaan.eproc.dev'
        && /^\[QA\]\[IRMA\]\[Automation\]/i.test(state.packageName || '');
      if ((requireLivePnbp || pnbp) && (!pnbp || pnbp.persisted !== true || pnbp.verifiedAfterReload !== true
        || pnbp.contractId !== evidence.contractId || !equal(pnbp.providerName, record.provider)
        || new URL(pnbp.url).pathname !== '/history-pnbp'
        || !/Sudah Dibayar/i.test(pnbp.paymentStatus || '')
        || /UNPAID|Belum Bayar|Telat Bayar/i.test(pnbp.settlementStatus || ''))) {
        throw new Error('Bukti pembayaran PNBP penyedia belum berstatus Sudah Dibayar untuk kontrak dan pemenang yang sama.');
      }
    }
  }
}
