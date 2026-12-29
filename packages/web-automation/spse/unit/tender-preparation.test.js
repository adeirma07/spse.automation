import assert from 'node:assert/strict';
import test from 'node:test';
import {
  missingTenderPreparationInputs,
  validateTenderScheduleRanges,
} from '../tender/preparation.page.js';
import { createTenderWorkflowData } from '../fixtures/data/tender-workflow.data.js';

const valid = {
  schedule: {
    ranges: Array.from({ length: 12 }, (_, index) => ({
      start: `${String(index + 1).padStart(2, '0')}-09-2026 08:00`,
      end: `${String(index + 1).padStart(2, '0')}-09-2026 16:00`,
    })),
  },
  qualification: {
    source: 'sbu',
    query: 'konstruksi',
    classification: 'Pelaksanaan Konstruksi',
  },
  reviewInvitation: {
    start: '15-09-2026 09:00',
    end: '15-09-2026 12:00',
    place: 'Ruang rapat QA',
    mechanism: 'Daring',
    link: 'https://example.invalid/qa-review',
  },
};

test('preparation Tender menolak fixture wajib yang belum lengkap', () => {
  assert.deepEqual(
    missingTenderPreparationInputs({
      schedule: null,
      qualification: null,
      reviewInvitation: null,
    }, null),
    [
      'preparation.schedule.ranges (12, 13, 20, 21, atau 22 baris)',
      'preparation.qualification (source, query, classification)',
      'documents.reviewMinutes atau SPSE_TENDER_REVIEW_MINUTES_DOCUMENT',
      'preparation.reviewInvitation (start, end, place, mechanism, link)',
    ]
  );
});

test('preparation Tender melaporkan format jadwal yang salah sebagai prasyarat', () => {
  const ranges = valid.schedule.ranges.map((range, index) => index === 4
    ? {
      ...range,
      start: 'tanggal-salah'
    }
    : range);
  const missing = missingTenderPreparationInputs(
    {
      ...valid,
      schedule: { ranges }
    },
    process.cwd()
  );
  assert.match(missing.join(' '), /Jadwal Tender baris 5/);
});

test('jadwal Tender memvalidasi urutan pengumuman, pemenang, dan sanggah', () => {
  const ranges = valid.schedule.ranges.map((range, index) => index === 8
    ? {
      ...range,
      start: '08-09-2026 12:00'
    }
    : range);
  assert.throws(
    () => validateTenderScheduleRanges(ranges),
    /Pengumuman Pemenang harus setelah Penetapan/
  );
  assert.throws(
    () => validateTenderScheduleRanges(valid.schedule.ranges.map((range, index) => (
      index === 10 ? {
        ...range,
        start: '08-09-2026 07:00'
      } : range
    ))),
    /Urutan tanggal jadwal Tender berubah/
  );
});

test('preparation Tender menerima fixture lengkap dengan dokumen yang ada', () => {
  assert.deepEqual(missingTenderPreparationInputs(valid, process.cwd()), []);
  const valid22 = {
    ...valid,
    schedule: {
      ranges: Array.from({ length: 22 }, (_, index) => ({
        start: `${String(index + 1).padStart(2, '0')}-09-2026 08:00`,
        end: `${String(index + 1).padStart(2, '0')}-09-2026 16:00`,
      })),
    },
  };
  assert.deepEqual(missingTenderPreparationInputs(valid22, process.cwd()), []);
});

test('override preparation JSON dipakai scenario dan packageData secara konsisten', () => {
  const environment = {
    SPSE_TENDER_PREPARATION_SCHEDULE: JSON.stringify(valid.schedule),
    SPSE_TENDER_PREPARATION_QUALIFICATION: JSON.stringify(valid.qualification),
    SPSE_TENDER_REVIEW_INVITATION: JSON.stringify(valid.reviewInvitation),
    SPSE_TENDER_REVIEW_MINUTES_DOCUMENT: process.cwd(),
  };
  const data = createTenderWorkflowData(environment);
  assert.deepEqual(data.preparation, valid);
  assert.deepEqual(data.packageData.preparation, valid);
  assert.equal(data.documents.reviewMinutes, process.cwd());
});
