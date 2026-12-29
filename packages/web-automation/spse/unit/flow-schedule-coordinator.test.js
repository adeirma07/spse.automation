import assert from 'node:assert/strict';
import {
  describe,
  test,
} from 'node:test';
import { FlowScheduleCoordinator } from '../pom/training/flow-schedule.coordinator.js';

function scheduleResult(stageName, overrides = {}) {
  return {
    packageId: 'PROCUREMENT-001',
    stageName,
    start: '26-08-2026 08:00',
    end: '26-08-2026 16:00',
    sessionTime: '26-08-2026 12:00',
    scheduleUrl: 'https://example.test/spse/nontender/PROCUREMENT-001/jadwal',
    sessionNumber: 25,
    ...overrides,
  };
}

function sessionPageStub(calls) {
  return {
    async activateForPackageStage(sessionNumber, packageId, stageName) {
      calls.push({
        sessionNumber,
        packageId,
        stageName,
      });
      return scheduleResult(stageName);
    },
    async readPackageStageSchedule() {
      throw new Error('seharusnya tidak dipanggil tanpa override');
    },
    async activateAndSetTime() {
      throw new Error('seharusnya tidak dipanggil tanpa override');
    },
  };
}

describe('FlowScheduleCoordinator', () => {
  test('mengaktifkan tahap Evaluasi menggunakan jadwal paket aktual', async () => {
    const calls = [];
    const coordinator = new FlowScheduleCoordinator(sessionPageStub(calls));

    const evidence = await coordinator.activateStage({
      flowNumber: 7,
      stageKey: 'evaluation',
      sessionNumber: 25,
      packageId: 'PROCUREMENT-001',
    });

    assert.deepEqual(calls, [{
      sessionNumber: 25,
      packageId: 'PROCUREMENT-001',
      stageName: 'Evaluasi Administrasi, Kualifikasi, Teknis, dan Harga',
    }]);
    assert.deepEqual(
      {
        stageNumber: evidence.stageNumber,
        stageKey: evidence.stageKey,
        flowNumber: evidence.flowNumber,
        sessionTime: evidence.sessionTime,
        timeSource: evidence.timeSource,
      },
      {
        stageNumber: 3,
        stageKey: 'evaluation',
        flowNumber: 7,
        sessionTime: '26-08-2026 12:00',
        timeSource: 'package_schedule',
      }
    );
  });

  test('mengaktifkan Pengumuman Pemenang sebagai tahap pertama Flow 10', async () => {
    const calls = [];
    const sessionPage = sessionPageStub([]);
    sessionPage.activateForPackageStage = async (
      sessionNumber,
      packageId,
      stageName
    ) => {
      calls.push(stageName);
      return scheduleResult(stageName);
    };
    sessionPage.readPackageStageSchedule = async (
      packageId,
      stageName
    ) => {
      if (stageName === 'Penetapan Pemenang') {
        return scheduleResult(stageName, {
          packageId,
          start: '26-08-2026 08:00',
          end: '26-08-2026 12:00',
        });
      }
      return scheduleResult(stageName, {
        packageId,
        start: '26-08-2026 12:01',
        end: '26-08-2026 16:00',
      });
    };
    const coordinator = new FlowScheduleCoordinator(sessionPage);

    const evidence = await coordinator.activateStage({
      flowNumber: 10,
      stageKey: 'winnerAnnouncement',
      sessionNumber: 25,
      packageId: 'PROCUREMENT-001',
    });

    assert.deepEqual(calls, ['Pengumuman Pemenang']);
    assert.equal(evidence.stageNumber, 7);
    assert.equal(evidence.stageKey, 'winnerAnnouncement');
    assert.deepEqual(evidence.chronology, {
      previousStageName: 'Penetapan Pemenang',
      previousEnd: '26-08-2026 12:00',
      stageName: 'Pengumuman Pemenang',
      stageStart: '26-08-2026 12:01',
      relation: 'starts_after_previous_end',
      gapMinutes: 1,
      nonOverlapping: true,
    });
  });

  test('menolak dependency atau pemetaan tahap yang keliru', async () => {
    assert.throws(
      () => new FlowScheduleCoordinator({}),
      /TrainingSessionPage/
    );

    const coordinator = new FlowScheduleCoordinator({
      async activateForPackageStage() {
        throw new Error('seharusnya tidak dipanggil');
      },
      async readPackageStageSchedule() {
        throw new Error('seharusnya tidak dipanggil');
      },
      async activateAndSetTime() {
        throw new Error('seharusnya tidak dipanggil');
      },
    });
    await assert.rejects(
      coordinator.activateStage({
        flowNumber: 8,
        stageKey: 'winnerAnnouncement',
        sessionNumber: 25,
        packageId: 'PROCUREMENT-001',
      }),
      /dimiliki Flow 10/
    );
  });
});
