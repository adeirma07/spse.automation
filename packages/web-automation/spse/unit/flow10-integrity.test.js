import assert from 'node:assert/strict';
import test from 'node:test';
import { createFlow10Data } from '../fixtures/data/flow10.data.js';
import {
  assertSppbjPersistence,
  isFlow10SppbjUnchanged,
  isWinnerAnnouncementUnchanged,
  resolveFlow10SppbjData,
  resolveFlow10Winner,
} from '../utils/flow10-integrity.js';

const sppbjId = '01M0Y4AMTW5X5WK26EZ3VSB10K';

function manifest() {
  return {
    status: 'FLOW9_WINNER_SET',
    packageName: '[075] Paket Pengujian',
    procurementPackageId: '01M0PACKAGE000000000000000',
    acceptedByProvider: 'ANGSAE BARU',
    flow7Provider: 'ANGSAE BARU',
    flow8Provider: 'ANGSAE BARU',
    flow9Provider: 'ANGSAE BARU',
    flow9Evidence: {
      persisted: {
        persisted: true,
        markerVisible: true,
        approvedCount: 3,
      },
    },
  };
}

function schedule() {
  return { start: '03-09-2026 14:00', };
}

test('Flow 10 memakai sesi privat dan memvalidasi boundary field', () => {
  const data = createFlow10Data({}, {
    SPSE_FLOW10_SESSION: '39',
    SPSE_FLOW10_GUARANTEE_VALUE: '0,00',
    SPSE_FLOW10_GUARANTEE_DAYS: '0',
  });
  assert.equal(data.sessionNumber, 39);
  assert.throws(() => createFlow10Data({ sessionNumber: 25 }), /30 sampai 39/);
  assert.throws(
    () => createFlow10Data({ guaranteeValue: '-1', }),
    /angka non-negatif/
  );
  assert.throws(
    () => createFlow10Data({ guaranteeDays: '1.5', }),
    /bilangan bulat non-negatif/
  );
});

test('winner Flow 10 wajib sama dengan seluruh identitas provider sebelumnya', () => {
  assert.equal(resolveFlow10Winner(manifest()), 'ANGSAE BARU');
  assert.throws(
    () => resolveFlow10Winner({
      ...manifest(),
      flow8Provider: 'LAIN',
    }),
    /berbeda dari pemenang/
  );
  const incomplete = manifest();
  incomplete.flow9Evidence.persisted.approvedCount = 1;
  assert.throws(() => resolveFlow10Winner(incomplete), /belum lengkap/);
});

test('nomor dan tanggal SPPBJ diturunkan deterministik dari paket dan jadwal', () => {
  const data = resolveFlow10SppbjData(
    manifest(),
    createFlow10Data(),
    schedule()
  );
  assert.equal(data.date, '03-09-2026');
  assert.equal(data.sppbjNumber, 'SPPBJ/PL/075/IX/2026');
  assert.equal(data.providerQuery, 'ANGSAE BARU');
  assert.throws(
    () => resolveFlow10SppbjData(
      manifest(),
      createFlow10Data({ date: '02-09-2026', }),
      schedule()
    ),
    /harus sama dengan tanggal jadwal/
  );
});

test('pengumuman identik tidak menulis ulang evidence', () => {
  const announcementSchedule = {
    packageId: manifest().procurementPackageId,
    stageNumber: 7,
    sessionTime: '03-09-2026 12:00',
    chronology: { nonOverlapping: true, },
  };
  const announcementEvidence = {
    winner: 'ANGSAE BARU',
    rowText: 'ANGSAE BARU Rp9.000.000.000',
    published: true,
  };
  assert.ok(isWinnerAnnouncementUnchanged({
    flow10WinnerAnnouncementValidatedAt: '2026-09-03T05:00:00.000Z',
    flow10WinnerAnnouncementSchedule: announcementSchedule,
    flow10WinnerAnnouncementEvidence: announcementEvidence,
  }, {
    schedule: announcementSchedule,
    evidence: announcementEvidence,
  }));
  assert.equal(isWinnerAnnouncementUnchanged({
    flow10WinnerAnnouncementValidatedAt: '2026-09-03T05:00:00.000Z',
    flow10WinnerAnnouncementSchedule: announcementSchedule,
    flow10WinnerAnnouncementEvidence: {
      ...announcementEvidence,
      winner: 'PENYEDIA LAIN',
    },
  }, {
    schedule: announcementSchedule,
    evidence: announcementEvidence,
  }), false);
});

test('persistence SPPBJ memeriksa seluruh field dan mendukung rerun identik', () => {
  const data = resolveFlow10SppbjData(
    manifest(),
    createFlow10Data(),
    schedule()
  );
  const fields = Object.fromEntries([
    'sppbjNumber',
    'attachmentDescription',
    'date',
    'city',
    'ppkTitle',
    'satkerAddress',
    'guaranteeValue',
    'guaranteeDays',
  ].map((field) => [field, data[field]]));
  const evidence = {
    saved: true,
    flow10SppbjId: sppbjId,
    persisted: {
      persisted: true,
      fields,
    },
  };
  assert.equal(assertSppbjPersistence(evidence, data), true);
  assert.equal(isFlow10SppbjUnchanged({
    ...manifest(),
    status: 'FLOW10_SPPBJ_COMPLETED',
    flow10SppbjId: sppbjId,
    flow10SppbjNumber: data.sppbjNumber,
    flow10Evidence: evidence,
  }, {
    procurementPackageId: manifest().procurementPackageId,
    data,
    evidence,
  }), true);
  assert.throws(
    () => assertSppbjPersistence({
      ...evidence,
      persisted: {
        ...evidence.persisted,
        fields: {
          ...fields,
          city: 'Bandung',
        },
      },
    }, data),
    /city berbeda/
  );
});

test('consultancy may omit guarantee controls only with explicit persisted evidence', () => {
  const data = resolveFlow10SppbjData({
    ...manifest(),
    jenisPengadaan: 'Jasa Konsultansi'
  }, createFlow10Data(), schedule());
  const fields = Object.fromEntries(['sppbjNumber', 'attachmentDescription', 'date', 'city', 'ppkTitle', 'satkerAddress'].map(key => [key, data[key]]));
  Object.assign(fields, {
    guaranteeValue: null,
    guaranteeDays: null
  });
  const evidence = {
    saved: true,
    flow10SppbjId: sppbjId,
    persisted: {
      persisted: true,
      fields,
      guaranteeFieldsNotRendered: true
    }
  };
  assert.equal(assertSppbjPersistence(evidence, data), true);
  assert.throws(() => assertSppbjPersistence(evidence, {
    ...data,
    jenisPengadaan: 'Pengadaan Barang'
  }), /guaranteeValue/);
  assert.throws(() => assertSppbjPersistence({
    ...evidence,
    persisted: {
      ...evidence.persisted,
      guaranteeFieldsNotRendered: false
    }
  }, data), /guaranteeValue/);
});
