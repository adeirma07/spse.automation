import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isFlow7EvaluationUnchanged,
  isFlow7ProofUnchanged,
} from '../utils/flow7-idempotency.js';

const section = (key, count) => ({
  key,
  requirementCount: count,
  persistedUncheckedCount: 0,
  persisted: true,
  passedSelection: key === 'price' ? true : null,
});

test('rerun Evaluasi mengabaikan metadata mutation yang sementara', () => {
  const sections = [
    section('qualification', 7),
    section('administration', 2),
    section('technical', 6),
    section('price', 2),
  ];
  const schedule = {
    stageNumber: 3,
    stageKey: 'evaluation',
    packageId: 'PACKAGE',
    sessionNumber: 30,
    start: '01-01-2026 08:00',
    end: '01-01-2026 16:00',
    appliedSessionTime: '01-01-2026 12:00',
    timeSource: 'package_schedule',
  };
  const manifest = {
    flow7EvaluationProvider: 'ANGSAE BARU',
    flow7EvaluationSchedule: schedule,
    flow7EvaluationEvidence: {
      completed: true,
      sections: sections.map((item) => ({
        ...item,
        changed: true,
        response: { status: 302, },
      })),
    },
  };
  assert.equal(isFlow7EvaluationUnchanged(manifest, {
    provider: 'ANGSAE BARU',
    schedule,
    evidence: {
      completed: true,
      sections: sections.map((item) => ({
        ...item,
        changed: false,
        response: null,
      })),
    },
  }), true);
});

test('rerun Pembuktian hanya dianggap sama pada status yang sudah maju', () => {
  const schedule = {
    sessionNumber: 30,
    packageId: 'PACKAGE',
    stageName: 'Pembuktian Kualifikasi',
    start: '02-01-2026 08:00',
    end: '02-01-2026 16:00',
    appliedSessionTime: '02-01-2026 12:00',
    timeSource: 'package_schedule',
  };
  const invitation = {
    submittedInvitation: {
      start: schedule.start,
      end: schedule.end,
    },
    serverRenderedInvitation: { start: '2 Januari 2026 08:00 WIB', },
    persisted: true,
    sent: true,
  };
  const chronology = { withinStage: true, };
  const checklist = {
    requirementCount: 7,
    persistedCount: 7,
    persistedUncheckedCount: 0,
    persisted: true,
  };
  const proof = {
    vmsResult: 'TERBUKTI',
    persisted: true,
    provider: 'ANGSAE BARU',
  };
  const manifest = {
    status: 'FLOW7_QUALIFICATION_PROVEN',
    flow7Provider: 'ANGSAE BARU',
    flow7Session: 30,
    flow7SchedulePackageId: 'PACKAGE',
    flow7ScheduleStage: schedule.stageName,
    flow7ScheduleStart: schedule.start,
    flow7ScheduleEnd: schedule.end,
    flow7SessionTime: schedule.appliedSessionTime,
    flow7SessionTimeSource: schedule.timeSource,
    flow7Invitation: invitation,
    flow7InvitationChronology: chronology,
    flow7ProofChecklistEvidence: checklist,
    flow7ProofEvidence: proof,
  };
  const current = {
    provider: 'ANGSAE BARU',
    schedule,
    invitation,
    chronology,
    checklist,
    proof,
  };
  assert.equal(isFlow7ProofUnchanged(manifest, current), true);
  assert.equal(isFlow7ProofUnchanged({
    ...manifest,
    status: 'FLOW6_SUBMISSION_COMPLETED',
  }, current), false);
});
