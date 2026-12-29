export const state = {
  baseUrl: 'https://qa.example.test/spse/',
  packageId: 'qa-package',
  tenderId: 'qa-tender',
  packageName: 'Tender QA',
};
export const members = ['Pokja A', 'Pokja B', 'Pokja C'];
export const scenario = {
  selection: { evaluationMethod: 'Harga Terendah Sistem Gugur' },
  pokjaMembers: members,
  sppbj: { number: 'QA/SPPBJ/01' },
  contract: {
    number: 'QA/KTR/01',
    value: 1850000
  },
};
export const observation = (url, extra = {}) => ({
  ...state,
  url: new URL(url, state.baseUrl).href,
  responseStatus: 200,
  verifiedAfterReload: true,
  ...extra,
});
export function finalEvidence(stage) {
  const record = observation('/spse/sppbj/sppbjppk?lelangId=qa-tender', {
    id: 'qa-sppbj',
    number: 'QA/SPPBJ/01',
    provider: 'Peserta B',
    detailUrl: `${state.baseUrl}sppbj/sppbjppkdetil?sppbjId=qa-sppbj`,
    contractUrl: `${state.baseUrl}surat-perjanjian/suratperjanjianppk?sppbjId=qa-sppbj`,
    contractNumber: 'QA/KTR/01',
    value: 1850000,
    status: 'SIGNED',
  });
  return {
    ...state,
    verificationVersion: 1,
    verifiedAfterReload: true,
    winnerId: 'peserta-b',
    winnerName: 'Peserta B',
    winnerPrice: 1850000,
    bahpPersisted: true,
    announced: true,
    sppbjId: record.id,
    sppbjNumber: record.number,
    sppbjSubmitted: true,
    persisted: true,
    contractDrafted: true,
    signed: true,
    contractNumber: record.contractNumber,
    contractValue: record.value,
    finalStatus: {
      url: record.url,
      statusCandidates: [record.status]
    },
    serverVerification: stage === 'winner' ? {
      determination: observation('/spse/evaluasi/qa-tender', {
        winnerId: 'peserta-b',
        winnerName: 'Peserta B',
        price: 1850000,
        approvals: members.map(memberName => ({
          memberName,
          approved: true
        }))
      }),
      publication: observation('/spse/lelang/qa-tender', {
        winnerId: 'peserta-b',
        winnerName: 'Peserta B',
        bahpUrl: `${state.baseUrl}dokumen/qa-tender/bahp.pdf`,
        documentStatus: 200
      }),
    } : {
      record,
      ...(stage === 'sppbj' ? {
        detail: observation(record.detailUrl, {
          id: record.id,
          number: record.number
        })
      } : {
        detail: observation(record.contractUrl, {
          id: record.id,
          contractNumber: record.contractNumber,
          value: record.value
        })
      })
    },
  };
}
export function evaluationHtml({ selected = true, approved = true } = {}) {
  const candidates = [['a', 1900000], ['b', 1850000], ['c', 1950000]].map(([id, price]) => `<tr>
    <td><a href="/spse/evaluasi/peserta-${id}/detail">Peserta ${id.toUpperCase()}</a></td>
    <td>Rp ${price}</td><td>Rp ${price}</td>${[1, 2, 3, 4].map(() => '<td><i class="fa-check">✓</i></td>').join('')}
    <td>${selected && id === 'b' ? '<i class="fa-star">★</i>' : ''}</td></tr>`).join('');
  return `<h1>Hasil Evaluasi Tender QA</h1><table><thead><tr>${['Penyedia', 'Harga Penawaran', 'Harga Terkoreksi', 'K', 'A', 'T', 'H', 'P'].map(label => `<th>${label}</th>`).join('')}</tr></thead><tbody>${candidates}</tbody></table>
    <table><thead><tr><th>Anggota Pokja Pemilihan</th><th>Status</th></tr></thead><tbody>${members.map(name => `<tr><td>${name}</td><td>${approved ? 'Setuju' : 'Belum Setuju'}</td></tr>`).join('')}</tbody></table>`;
}
export const publicationHtml = '<h1>Tender QA</h1><h2>Pengumuman Pemenang</h2><table><tr><th>Nama Pemenang</th><td>Peserta B</td></tr></table><a href="/spse/dokumen/qa-tender/bahp.pdf">Berita Acara Hasil Pemilihan</a>';
export function listHtml({
  empty = false, status = 'SIGNED', value = '1.850.000', provider = 'Peserta B', number = 'QA/SPPBJ/01'
} = {}) {
  return `<h1>e-Kontrak</h1><table><thead><tr>${['Nomor SPPBJ', 'Tanggal', 'Penyedia', 'Surat Perjanjian', 'Harga Kontrak', 'Status'].map(label => `<th>${label}</th>`).join('')}</tr></thead><tbody>${empty ? '<tr><td colspan="6">Tidak ditemukan data yang sesuai</td></tr>' : `<tr><td><a href="/spse/sppbj/sppbjppkdetil?sppbjId=qa-sppbj">${number}</a></td><td>23-11-2026</td><td>${provider}</td><td><a href="/spse/surat-perjanjian/suratperjanjianppk?sppbjId=qa-sppbj">QA/KTR/01</a></td><td>Rp ${value}</td><td>${status}</td></tr>`}</tbody></table>`;
}

export function manualEkontrakProgress() {
  const bound = {
    sppbjId: 'qa-sppbj',
    contractId: 'qa-contract',
    persisted: true
  };
  return {
    contractId: 'qa-contract',
    sskk: observation('/spse/sskk/pilihcarapembayaran?id=qa-sppbj', {
      ...bound,
      method: 'Sekaligus',
      documentSha256: 'a'.repeat(64)
    }),
    spmk: observation('/spse/spk/editspmk?sppbjId=qa-sppbj&kontrakId=qa-contract&pesananId=qa-spmk', {
      ...bound,
      number: 'QA/SPMK/01'
    }),
    payment: observation('/spse/pembayaran/viewbap?kontrakId=qa-contract&bapId=qa-bap', {
      ...bound,
      amount: 1850000
    }),
    physical: observation('/spse/pembayaran/daftarpembayaran?kontrakId=qa-contract', {
      ...bound,
      progress: 100
    }),
    fho: observation('/spse/sppbj/pilihstatuskontrak?id=qa-sppbj', {
      ...bound,
      documentSha256: 'b'.repeat(64)
    }),
    buyer: {
      contractId: 'qa-contract',
      accepted: true,
      responseStatus: 200,
      operation: 'proposePaymentOutsideSystem'
    },
    seller: {
      contractId: 'qa-contract',
      providerName: 'Peserta B',
      isSuccess: true,
      responseStatus: 200,
      operation: 'decidePaymentOutsideSystem'
    },
  };
}

export function manualContractEvidence() {
  const evidence = finalEvidence('contract');
  const progress = manualEkontrakProgress();
  return {
    ...evidence,
    signed: false,
    serverCompleted: true,
    completionMode: 'SPSE_ECONTRACT',
    contractId: progress.contractId,
    ekontrak: progress,
    finalStatus: {
      ...evidence.finalStatus,
      statusCandidates: ['Selesai']
    },
    serverVerification: {
      ...evidence.serverVerification,
      record: {
        ...evidence.serverVerification.record,
        status: 'Selesai'
      },
      ...Object.fromEntries(['sskk', 'spmk', 'payment', 'physical', 'fho'].map(key => [key, progress[key]]))
    }
  };
}
