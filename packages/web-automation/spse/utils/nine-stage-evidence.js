import { assertStatusAtOrBeyond } from './nine-stage-runner-gates.js';

const stageDefinitions = Object.freeze([
  Object.freeze({
    number: 1,
    name: 'Pemberian Penjelasan',
    minimumStatus: 'FLOW5_EXPLANATION_COMPLETED',
    checks: (manifest) => {
      const questionCount = manifest.flow5ProviderQuestionCount;
      const answerCount = manifest.flow5PokjaAnswerCount;
      const providerDownloads = manifest.flow5ProviderAttachmentDownloads;
      const pokjaDownloads = manifest.flow5PokjaAttachmentDownloads;
      return [
        check('pertanyaan Penyedia tercatat', isPositiveInteger(questionCount)),
        check(
          'seluruh pertanyaan dijawab Pokja',
          isPositiveInteger(answerCount) && answerCount >= questionCount
        ),
        check(
          'counter UI konsisten',
          manifest.flow5UiQuestionCount >= questionCount
            && manifest.flow5UiExplanationCount >= answerCount
        ),
        check(
          'lampiran dapat diunduh kedua aktor',
          validDownloadEvidence(providerDownloads)
            && validDownloadEvidence(pokjaDownloads)
            && providerDownloads.length === pokjaDownloads.length
        ),
        check('timestamp penyelesaian tersedia', hasText(manifest.flow5CompletedAt)),
      ];
    },
    summary: (manifest) => (
      `${manifest.flow5ProviderQuestionCount || 0} pertanyaan, `
      + `${manifest.flow5PokjaAnswerCount || 0} jawaban, `
      + `${manifest.flow5ProviderAttachmentDownloads?.length || 0} lampiran tervalidasi`
    ),
  }),
  Object.freeze({
    number: 2,
    name: 'Upload Dokumen Penawaran',
    minimumStatus: 'FLOW6_SUBMISSION_COMPLETED',
    checks: (manifest) => {
      const uploads = manifest.flow6TechnicalUploads;
      const total = manifest.flow6FinalSubmissionEvidence?.total;
      return [
        check(
          'Data Kualifikasi berstatus terkirim',
          /sudah\s+dikirim/i.test(manifest.flow6QualificationStatus || '')
        ),
        check(
          'dokumen kualifikasi memiliki hash SHA-256',
          validUploadedFile(manifest.flow6QualificationUpload)
        ),
        check(
          'seluruh dokumen teknis dapat diunduh',
          Array.isArray(uploads)
            && uploads.length > 0
            && uploads.every((upload) => (
              validUploadedFile(upload) && upload.downloadVerified === true
            ))
        ),
        check(
          'nilai penawaran valid dan tidak melebihi HPS',
          isPositiveNumber(total)
            && isPositiveNumber(manifest.hps)
            && total <= manifest.hps
        ),
        check('timestamp penyelesaian tersedia', hasText(manifest.flow6CompletedAt)),
      ];
    },
    summary: (manifest) => (
      `${manifest.flow6TechnicalUploads?.length || 0} dokumen teknis, `
      + `total ${formatRupiah(manifest.flow6FinalSubmissionEvidence?.total)}`
    ),
  }),
  Object.freeze({
    number: 3,
    name: 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
    minimumStatus: 'FLOW6_SUBMISSION_COMPLETED',
    checks: (manifest) => {
      const evidence = manifest.flow7EvaluationEvidence;
      const sections = evidence?.sections;
      const requiredKeys = new Set([
        'qualification',
        'administration',
        'technical',
        'price',
      ]);
      return [
        check('evaluasi ditandai selesai', evidence?.completed === true),
        check(
          'empat bagian evaluasi tersedia dan persisten',
          Array.isArray(sections)
            && sections.length === requiredKeys.size
            && sections.every((section) => (
              requiredKeys.delete(section.key)
                && section.persisted === true
                && section.persistedUncheckedCount === 0
            ))
            && requiredKeys.size === 0
        ),
        check(
          'timestamp validasi tersedia',
          hasText(manifest.flow7EvaluationValidatedAt)
        ),
      ];
    },
    summary: (manifest) => (
      `${manifest.flow7EvaluationEvidence?.sections?.length || 0} bagian evaluasi tersimpan`
    ),
  }),
  Object.freeze({
    number: 4,
    name: 'Pembuktian Kualifikasi',
    minimumStatus: 'FLOW7_QUALIFICATION_PROVEN',
    checks: (manifest) => {
      const proof = manifest.flow7ProofEvidence;
      const checklist = manifest.flow7ProofChecklistEvidence;
      const invitation = manifest.flow7Invitation;
      const submittedInvitation = invitation?.submittedInvitation;
      const serverRenderedInvitation = invitation?.serverRenderedInvitation;
      return [
        check(
          'hasil pembuktian TERBUKTI dan persisten',
          manifest.flow7VmsResult === 'TERBUKTI'
            && proof?.vmsResult === 'TERBUKTI'
            && proof?.persisted === true
        ),
        check(
          'seluruh checklist pembuktian persisten',
          checklist?.persisted === true
            && checklist.requirementCount > 0
            && checklist.persistedCount === checklist.requirementCount
            && checklist.persistedUncheckedCount === 0
        ),
        check(
          'undangan verifikasi terkirim dan persisten',
          invitation?.sent === true
            && invitation?.persisted === true
            && hasText(invitation?.invitationLabel)
        ),
        check(
          'seluruh field undangan tervalidasi sebelum dikirim',
          submittedInvitation
            && [
              'start',
              'end',
              'place',
              'mechanism',
              'documents',
              'attendees',
            ].every((field) => hasText(submittedInvitation[field]))
        ),
        check(
          'field undangan yang ditampilkan server cocok',
          serverRenderedInvitation
            && [
              'start',
              'place',
              'documents',
              'attendees',
            ].every((field) => hasText(serverRenderedInvitation[field]))
        ),
        check(
          'rentang undangan berada dalam tahap Pembuktian',
          manifest.flow7InvitationChronology?.withinStage === true
        ),
        check('timestamp konfirmasi tersedia', hasText(manifest.flow7ConfirmedAt)),
      ];
    },
    summary: (manifest) => (
      `hasil ${manifest.flow7VmsResult || '-'}, undangan ${
        manifest.flow7Invitation?.persisted ? 'tersimpan' : 'belum tersimpan'
      }`
    ),
  }),
  Object.freeze({
    number: 5,
    name: 'Klarifikasi dan Negosiasi Teknis dan Harga',
    minimumStatus: 'FLOW8_NEGOTIATION_COMPLETED',
    checks: (manifest) => {
      const finalTotal = parseCurrency(manifest.flow8TotalAfterTax);
      return [
        check(
          'hasil negosiasi persisten',
          manifest.flow8Evidence?.persisted?.persisted === true
        ),
        check(
          'harga negosiasi valid',
          isPositiveNumber(manifest.flow8FinalItemPrice)
            && isPositiveNumber(finalTotal)
            && finalTotal <= manifest.hps
        ),
        check('timestamp penyelesaian tersedia', hasText(manifest.flow8CompletedAt)),
      ];
    },
    summary: (manifest) => (
      `total ${manifest.flow8TotalAfterTax || '-'}`
    ),
  }),
  Object.freeze({
    number: 6,
    name: 'Penetapan Pemenang',
    minimumStatus: 'FLOW9_WINNER_SET',
    checks: (manifest) => {
      const persisted = manifest.flow9Evidence?.persisted;
      const approvals = persisted?.approvals;
      const uniqueApprovalMembers = Array.isArray(approvals)
        ? new Set(approvals.map(({ approvalId, memberName, }) => (
          String(approvalId || memberName || '').trim().toLocaleLowerCase('id-ID')
        ))).size
        : 0;
      const capability = manifest.flow9CapabilityEvidence;
      return [
        check('pemenang tersimpan', manifest.flow9Evidence?.winnerSet === true),
        check(
          'identitas pemenang konsisten sejak Flow 7 dan Flow 8',
          hasText(manifest.flow9Provider)
            && manifest.flow9Provider === manifest.flow8Provider
            && manifest.flow9Provider === manifest.flow7Provider
            && manifest.flow9Provider === manifest.acceptedByProvider
        ),
        check(
          'kontrol penetapan pemenang tersedia pada UI',
          (
            capability?.stage === 'winnerSelection'
            && Array.isArray(capability?.missingCapabilities)
            && capability.missingCapabilities.length === 0
            && (
              capability.capabilities?.winnerSubmit?.available === true
              || capability.capabilities?.winnerMinutesUpload?.available === true
            )
          )
          || (!capability && persisted?.persisted === true)
        ),
        check(
          'urutan pemenang valid',
          Number.isSafeInteger(manifest.flow9WinnerOrder)
            && manifest.flow9WinnerOrder > 0
        ),
        check(
          'seluruh persetujuan Pokja selesai',
          persisted?.persisted === true
            && persisted?.winnerCandidateSelected === true
            && persisted?.allApprovalsApproved === true
            && persisted?.approvalRosterValid === true
            && persisted?.approvedCount === 3
            && persisted?.rejectedCount === 0
            && Array.isArray(approvals)
            && approvals.length === 3
            && uniqueApprovalMembers === 3
            && approvals.every(({
              approved, rejected, memberName,
            }) => (
              hasText(memberName) && approved === true && rejected === false
            ))
        ),
        check('timestamp penyelesaian tersedia', hasText(manifest.flow9CompletedAt)),
      ];
    },
    summary: (manifest) => (
      `${manifest.flow9Provider || '-'}, `
      + `${manifest.flow9Evidence?.persisted?.approvedCount || 0} persetujuan Pokja`
    ),
  }),
  Object.freeze({
    number: 7,
    name: 'Pengumuman Pemenang',
    minimumStatus: 'FLOW9_WINNER_SET',
    checks: (manifest) => [
      check(
        'pengumuman terpublikasi',
        manifest.flow10WinnerAnnouncementEvidence?.published === true
      ),
      check(
        'pemenang pengumuman konsisten',
        hasText(manifest.flow10WinnerAnnouncementEvidence?.winner)
          && manifest.flow10WinnerAnnouncementEvidence.winner
            === manifest.flow9Provider
      ),
      check(
        'jadwal tidak beririsan dengan Penetapan Pemenang',
        manifest.flow10WinnerAnnouncementSchedule?.stageNumber === 7
          && manifest.flow10WinnerAnnouncementSchedule?.stageKey
            === 'winnerAnnouncement'
          && manifest.flow10WinnerAnnouncementSchedule?.packageId
            === manifest.procurementPackageId
          && manifest.flow10WinnerAnnouncementSchedule?.chronology
            ?.nonOverlapping === true
      ),
      check(
        'timestamp validasi tersedia',
        hasText(manifest.flow10WinnerAnnouncementValidatedAt)
      ),
    ],
    summary: (manifest) => (
      `${manifest.flow10WinnerAnnouncementEvidence?.winner || '-'} terpublikasi`
    ),
  }),
  Object.freeze({
    number: 8,
    name: 'Surat Penunjukan Penyedia Barang/Jasa',
    minimumStatus: 'FLOW10_SPPBJ_COMPLETED',
    checks: (manifest) => [
      check(
        'SPPBJ tersimpan dan tervalidasi',
        manifest.flow10SavedVerified === true
          && manifest.flow10Evidence?.saved === true
          && manifest.flow10Evidence?.persisted?.persisted === true
          && manifest.flow10Evidence?.persisted?.sppbjNumber
            === manifest.flow10SppbjNumber
      ),
      check(
        'identitas SPPBJ valid',
        /^[0-9A-HJKMNP-TV-Z]{26}$/i.test(manifest.flow10SppbjId || '')
          && manifest.flow10Evidence?.flow10SppbjId === manifest.flow10SppbjId
      ),
      check('nomor SPPBJ tersedia', hasText(manifest.flow10SppbjNumber)),
      check(
        'seluruh field SPPBJ terbaca setelah reload',
        [
          'sppbjNumber',
          'attachmentDescription',
          'date',
          'city',
          'ppkTitle',
          'satkerAddress',
          'guaranteeValue',
          'guaranteeDays',
        ].every((field) => hasText(
          manifest.flow10Evidence?.persisted?.fields?.[field]
        ) || (
          /Jasa Konsultansi/i.test(manifest.jenisPengadaan || '')
          && manifest.flow10Evidence?.persisted?.guaranteeFieldsNotRendered === true
          && ['guaranteeValue', 'guaranteeDays'].includes(field)
          && manifest.flow10Evidence?.persisted?.fields?.[field] === null
        ))
      ),
      check('timestamp penyelesaian tersedia', hasText(manifest.flow10CompletedAt)),
    ],
    summary: (manifest) => (
      `${manifest.flow10SppbjNumber || '-'} (${manifest.flow10SppbjId || '-'})`
    ),
  }),
  Object.freeze({
    number: 9,
    name: 'Penandatanganan Kontrak',
    minimumStatus: 'FLOW11_CONTRACT_SIGNED',
    checks: (manifest) => [
      check(
        'status kontrak terminal',
        manifest.status === 'FLOW11_CONTRACT_SIGNED'
      ),
      check(
        'bukti penandatanganan tersedia',
        Boolean(manifest.flow11SigningEvidence?.signed)
      ),
    ],
    summary: (manifest) => (
      manifest.status === 'FLOW11_CONTRACT_SIGNED'
        ? 'kontrak ditandatangani'
        : 'ditahan/belum ditandatangani'
    ),
  }),
]);

function check(label, passed) {
  return Object.freeze({
    label,
    passed: Boolean(passed),
  });
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isPositiveNumber(value) {
  return Number.isFinite(value) && value > 0;
}

function validUploadedFile(file) {
  return file
    && hasText(file.fileName)
    && isPositiveNumber(file.size)
    && /^[a-f0-9]{64}$/i.test(file.sha256 || '');
}

function validDownloadEvidence(downloads) {
  return Array.isArray(downloads)
    && downloads.length > 0
    && downloads.every((download) => (
      download
      && hasText(download.fileName)
      && isPositiveNumber(download.size)
    ));
}

function parseCurrency(value) {
  if (typeof value === 'number') return value;
  if (!hasText(value)) return Number.NaN;
  return Number(value.replace(/[^0-9]/g, '')) / 100;
}

function formatRupiah(value) {
  if (!isPositiveNumber(value)) return '-';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(value);
}

function validateRange(fromStage, toStage) {
  if (!Number.isInteger(fromStage)
    || !Number.isInteger(toStage)
    || fromStage < 1
    || toStage > 9
    || fromStage > toStage) {
    throw new Error('Rentang tahap verifikasi harus berada pada 1 sampai 9.');
  }
}

export function verifyNineStageEvidence(
  manifest,
  { fromStage = 1, toStage = 9, } = {}
) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('Manifest wajib berupa object untuk verifikasi evidence.');
  }
  validateRange(fromStage, toStage);

  return stageDefinitions
    .filter(({ number, }) => number >= fromStage && number <= toStage)
    .map((definition) => {
      const checks = definition.checks(manifest);
      try {
        assertStatusAtOrBeyond(
          manifest.status,
          definition.minimumStatus,
          `Tahap ${definition.number} ${definition.name}`
        );
        checks.unshift(check('status minimum tercapai', true));
      } catch {
        checks.unshift(check('status minimum tercapai', false));
      }
      return Object.freeze({
        number: definition.number,
        name: definition.name,
        passed: checks.every(({ passed, }) => passed),
        summary: definition.summary(manifest),
        checks: Object.freeze(checks),
      });
    });
}

export function assertNineStageEvidence(
  manifest,
  options
) {
  const results = verifyNineStageEvidence(manifest, options);
  const failures = results.filter(({ passed, }) => !passed);
  if (failures.length > 0) {
    const details = failures.map((stage) => {
      const failedChecks = stage.checks
        .filter(({ passed, }) => !passed)
        .map(({ label, }) => label)
        .join(', ');
      return `Tahap ${stage.number} ${stage.name}: ${failedChecks}`;
    }).join('; ');
    throw new Error(`Evidence sembilan tahap belum lengkap. ${details}`);
  }
  return results;
}
