function stableEvaluationSections(evidence) {
  return evidence?.sections?.map((section) => ({
    key: section.key,
    requirementCount: section.requirementCount,
    persistedUncheckedCount: section.persistedUncheckedCount,
    persisted: section.persisted,
    passedSelection: section.passedSelection,
  }));
}

function equal(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function isFlow7EvaluationUnchanged(manifest, {
  provider,
  schedule,
  evidence,
}) {
  return equal({
    provider: manifest.flow7EvaluationProvider,
    schedule: {
      stageNumber: manifest.flow7EvaluationSchedule?.stageNumber,
      stageKey: manifest.flow7EvaluationSchedule?.stageKey,
      packageId: manifest.flow7EvaluationSchedule?.packageId,
      sessionNumber: manifest.flow7EvaluationSchedule?.sessionNumber,
      start: manifest.flow7EvaluationSchedule?.start,
      end: manifest.flow7EvaluationSchedule?.end,
      appliedSessionTime:
        manifest.flow7EvaluationSchedule?.appliedSessionTime,
      timeSource: manifest.flow7EvaluationSchedule?.timeSource,
    },
    completed: manifest.flow7EvaluationEvidence?.completed,
    sections: stableEvaluationSections(manifest.flow7EvaluationEvidence),
  }, {
    provider,
    schedule: {
      stageNumber: schedule.stageNumber,
      stageKey: schedule.stageKey,
      packageId: schedule.packageId,
      sessionNumber: schedule.sessionNumber,
      start: schedule.start,
      end: schedule.end,
      appliedSessionTime: schedule.appliedSessionTime,
      timeSource: schedule.timeSource,
    },
    completed: evidence.completed,
    sections: stableEvaluationSections(evidence),
  });
}

function stableInvitation(invitation) {
  return {
    submittedInvitation: invitation?.submittedInvitation,
    serverRenderedInvitation: invitation?.serverRenderedInvitation,
    persisted: invitation?.persisted,
    sent: invitation?.sent,
  };
}

export function isFlow7ProofUnchanged(manifest, {
  provider,
  schedule,
  invitation,
  chronology,
  checklist,
  proof,
}) {
  return manifest.status !== 'FLOW6_SUBMISSION_COMPLETED' && equal({
    provider: manifest.flow7Provider,
    schedule: {
      session: manifest.flow7Session,
      packageId: manifest.flow7SchedulePackageId,
      stage: manifest.flow7ScheduleStage,
      start: manifest.flow7ScheduleStart,
      end: manifest.flow7ScheduleEnd,
      time: manifest.flow7SessionTime,
      source: manifest.flow7SessionTimeSource,
    },
    invitation: stableInvitation(manifest.flow7Invitation),
    chronology: manifest.flow7InvitationChronology,
    checklist: {
      requirementCount:
        manifest.flow7ProofChecklistEvidence?.requirementCount,
      persistedCount:
        manifest.flow7ProofChecklistEvidence?.persistedCount,
      persistedUncheckedCount:
        manifest.flow7ProofChecklistEvidence?.persistedUncheckedCount,
      persisted: manifest.flow7ProofChecklistEvidence?.persisted,
    },
    proof: {
      vmsResult: manifest.flow7ProofEvidence?.vmsResult,
      persisted: manifest.flow7ProofEvidence?.persisted,
      provider: manifest.flow7ProofEvidence?.provider,
    },
  }, {
    provider,
    schedule: {
      session: schedule.sessionNumber,
      packageId: schedule.packageId,
      stage: schedule.stageName,
      start: schedule.start,
      end: schedule.end,
      time: schedule.appliedSessionTime,
      source: schedule.timeSource,
    },
    invitation: stableInvitation(invitation),
    chronology,
    checklist: {
      requirementCount: checklist.requirementCount,
      persistedCount: checklist.persistedCount,
      persistedUncheckedCount: checklist.persistedUncheckedCount,
      persisted: checklist.persisted,
    },
    proof: {
      vmsResult: proof.vmsResult,
      persisted: proof.persisted,
      provider: proof.provider,
    },
  });
}
