import assert from 'node:assert/strict';
import {
  describe,
  test,
} from 'node:test';
import {
  assertNineStageEvidence,
  verifyNineStageEvidence,
} from '../utils/nine-stage-evidence.js';

const sha256 = 'a'.repeat(64);
const sppbjId = '01M0Y4AMTW5X5WK26EZ3VSB10K';

function buildCompleteManifest() {
  return {
    status: 'FLOW11_CONTRACT_INVITATION_SENT',
    procurementPackageId: '01M0Y4AMTW5X5WK26EZ3VSB10P',
    hps: 10_000_000_000,
    flow5ProviderQuestionCount: 5,
    flow5PokjaAnswerCount: 5,
    flow5UiQuestionCount: 5,
    flow5UiExplanationCount: 5,
    flow5ProviderAttachmentDownloads: [
      {
        fileName: 'lampiran.pdf',
        size: 100,
      },
    ],
    flow5PokjaAttachmentDownloads: [
      {
        fileName: 'lampiran.pdf',
        size: 100,
      },
    ],
    flow5CompletedAt: '2026-08-24T06:17:23.369Z',
    flow6QualificationStatus: 'Status: Sudah dikirim',
    flow6QualificationUpload: {
      fileName: 'kualifikasi.pdf',
      size: 200,
      sha256,
    },
    flow6TechnicalUploads: [
      {
        fileName: 'teknis.pdf',
        size: 300,
        sha256,
        downloadVerified: true,
      },
    ],
    flow6FinalSubmissionEvidence: { total: 9_990_000_000, },
    flow6CompletedAt: '2026-08-24T06:39:45.159Z',
    flow7EvaluationEvidence: {
      completed: true,
      sections: [
        'qualification',
        'administration',
        'technical',
        'price',
      ].map((key) => ({
        key,
        persisted: true,
        persistedUncheckedCount: 0,
      })),
    },
    flow7EvaluationValidatedAt: '2026-08-24T13:29:30.024Z',
    flow7VmsResult: 'TERBUKTI',
    flow7ProofEvidence: {
      vmsResult: 'TERBUKTI',
      persisted: true,
    },
    flow7ProofChecklistEvidence: {
      requirementCount: 7,
      persistedCount: 7,
      persistedUncheckedCount: 0,
      persisted: true,
    },
    flow7Invitation: {
      sent: true,
      persisted: true,
      invitationLabel: 'Kirim Ulang',
      submittedInvitation: {
        start: '26-08-2026 08:00',
        end: '26-08-2026 16:00',
        place: 'Kantor Dinas Kesehatan Kota Cirebon',
        mechanism: 'false',
        documents: 'Dokumen asli',
        attendees: 'Direktur',
      },
      serverRenderedInvitation: {
        start: '26 Agustus 2026 08:00 WIB',
        place: 'Kantor Dinas Kesehatan Kota Cirebon',
        documents: 'Dokumen asli',
        attendees: 'Direktur',
      },
    },
    flow7InvitationChronology: { withinStage: true, },
    flow7ConfirmedAt: '2026-08-24T13:30:47.006Z',
    flow8Evidence: { persisted: { persisted: true, }, },
    flow8FinalItemPrice: 8_500_000_000,
    flow8TotalAfterTax: 'Rp. 9.435.000.000,00',
    flow8CompletedAt: '2026-08-24T13:34:26.020Z',
    acceptedByProvider: 'ANGSAE BARU',
    flow7Provider: 'ANGSAE BARU',
    flow8Provider: 'ANGSAE BARU',
    flow9Provider: 'ANGSAE BARU',
    flow9WinnerOrder: 1,
    flow9CapabilityEvidence: {
      stage: 'winnerSelection',
      missingCapabilities: [],
      capabilities: {
        winnerMinutesUpload: {
          available: true,
          controls: [],
        },
      },
    },
    flow9Evidence: {
      winnerSet: true,
      persisted: {
        persisted: true,
        markerVisible: true,
        winnerCandidateSelected: true,
        allApprovalsApproved: true,
        approvalRosterValid: true,
        approvedCount: 3,
        rejectedCount: 0,
        approvals: ['Pokja A', 'Pokja B', 'Pokja C'].map((memberName) => ({
          memberName,
          approved: true,
          rejected: false,
        })),
      },
    },
    flow9CompletedAt: '2026-08-26T03:59:06.982Z',
    flow10WinnerAnnouncementEvidence: {
      winner: 'ANGSAE BARU',
      published: true,
    },
    flow10WinnerAnnouncementSchedule: {
      stageNumber: 7,
      stageKey: 'winnerAnnouncement',
      packageId: '01M0Y4AMTW5X5WK26EZ3VSB10P',
      chronology: { nonOverlapping: true, },
    },
    flow10WinnerAnnouncementValidatedAt: '2026-08-26T03:59:34.419Z',
    flow10SavedVerified: true,
    flow10Evidence: {
      saved: true,
      flow10SppbjId: sppbjId,
      persisted: {
        persisted: true,
        sppbjNumber: 'SPPBJ/PL/070/VIII/2026',
        fields: {
          sppbjNumber: 'SPPBJ/PL/070/VIII/2026',
          attachmentDescription: '1 berkas',
          date: '30-08-2026',
          city: 'Cirebon',
          ppkTitle: 'Pejabat Pembuat Komitmen',
          satkerAddress: 'Jalan Siliwangi No. 84, Kota Cirebon',
          guaranteeValue: '0,00',
          guaranteeDays: '0',
        },
      },
    },
    flow10SppbjId: sppbjId,
    flow10SppbjNumber: 'SPPBJ/PL/070/VIII/2026',
    flow10CompletedAt: '2026-08-26T04:12:56.985Z',
  };
}

describe('nine stage evidence verification', () => {
  test('Tahap 1-8 dapat diverifikasi tanpa replay browser', () => {
    const results = assertNineStageEvidence(buildCompleteManifest(), {
      fromStage: 1,
      toStage: 8,
    });

    assert.equal(results.length, 8);
    assert.ok(results.every(({ passed, }) => passed));
  });

  test('evidence yang hilang dilaporkan per tahap', () => {
    const manifest = buildCompleteManifest();
    manifest.flow9Evidence.persisted.allApprovalsApproved = false;

    assert.throws(
      () => assertNineStageEvidence(manifest, {
        fromStage: 6,
        toStage: 6,
      }),
      /Tahap 6 Penetapan Pemenang: seluruh persetujuan Pokja selesai/
    );
  });

  test('Tahap 6 menolak BAHP hilang, provider berubah, atau approval semu', () => {
    const missingBahp = buildCompleteManifest();
    missingBahp.flow9CapabilityEvidence.missingCapabilities = [
      'winnerMinutesUpload',
    ];
    missingBahp.flow9CapabilityEvidence.capabilities
      .winnerMinutesUpload.available = false;
    assert.throws(
      () => assertNineStageEvidence(missingBahp, {
        fromStage: 6,
        toStage: 6,
      }),
      /kontrol penetapan pemenang tersedia/
    );

    const wrongProvider = buildCompleteManifest();
    wrongProvider.flow9Provider = 'PENYEDIA LAIN';
    assert.throws(
      () => assertNineStageEvidence(wrongProvider, {
        fromStage: 6,
        toStage: 6,
      }),
      /identitas pemenang konsisten/
    );

    const oneApproval = buildCompleteManifest();
    oneApproval.flow9Evidence.persisted.approvals.length = 1;
    oneApproval.flow9Evidence.persisted.approvedCount = 1;
    assert.throws(
      () => assertNineStageEvidence(oneApproval, {
        fromStage: 6,
        toStage: 6,
      }),
      /seluruh persetujuan Pokja selesai/
    );
  });

  test('Tahap 9 tetap gagal selama tanda tangan ditahan', () => {
    const [result] = verifyNineStageEvidence(buildCompleteManifest(), {
      fromStage: 9,
      toStage: 9,
    });

    assert.equal(result.passed, false);
    assert.deepEqual(
      result.checks.filter(({ passed, }) => !passed).map(({ label, }) => label),
      [
        'status minimum tercapai',
        'status kontrak terminal',
        'bukti penandatanganan tersedia',
      ]
    );
  });

  test('rentang tahap di luar 1-9 ditolak', () => {
    assert.throws(
      () => verifyNineStageEvidence(buildCompleteManifest(), {
        fromStage: 8,
        toStage: 7,
      }),
      /Rentang tahap verifikasi/
    );
  });
});

test('winner audit accepts distinct server IDs for same display names and rejects duplicate IDs', () => {
  const manifest = buildCompleteManifest();
  const approvals = manifest.flow9Evidence.persisted.approvals;
  for (const [index, approval] of approvals.entries()) {
    approval.memberName = 'preprod spse';
    approval.approvalId = `server-approval-${index}`;
  }
  assert.equal(verifyNineStageEvidence(manifest, {
    fromStage: 6,
    toStage: 6
  })[0].passed, true);
  approvals[2].approvalId = approvals[0].approvalId;
  assert.equal(verifyNineStageEvidence(manifest, {
    fromStage: 6,
    toStage: 6
  })[0].passed, false);
});

test('SPPBJ audit distinguishes consultancy controls absent from missing mandatory fields', () => {
  const manifest = buildCompleteManifest();
  manifest.jenisPengadaan = 'Jasa Konsultansi';
  const persisted = manifest.flow10Evidence.persisted;
  persisted.guaranteeFieldsNotRendered = true;
  persisted.fields.guaranteeValue = null;
  persisted.fields.guaranteeDays = null;
  assert.equal(verifyNineStageEvidence(manifest, {
    fromStage: 8,
    toStage: 8
  })[0].passed, true);
  persisted.fields.sppbjNumber = '';
  assert.equal(verifyNineStageEvidence(manifest, {
    fromStage: 8,
    toStage: 8
  })[0].passed, false);
});
