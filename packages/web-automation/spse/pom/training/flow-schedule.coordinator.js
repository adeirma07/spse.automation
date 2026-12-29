import {
  getFlowScheduleStage,
  getFlowScheduleStages,
  getProcurementScheduleStage,
} from '../../utils/procurement-schedule-stages.js';
import { activatePackageStageSession } from '../../utils/package-stage-session.js';
import { assertStageStartsAfterPreviousEnd } from '../../utils/training-schedule.js';

function assertTrainingSessionPage(trainingSessionPage) {
  if (!trainingSessionPage
    || typeof trainingSessionPage.activateForPackageStage !== 'function') {
    throw new Error(
      'FlowScheduleCoordinator membutuhkan TrainingSessionPage yang valid.'
    );
  }
}

export class FlowScheduleCoordinator {
  constructor(trainingSessionPage) {
    assertTrainingSessionPage(trainingSessionPage);
    this.trainingSessionPage = trainingSessionPage;
  }

  stagesForFlow(flowNumber) {
    return getFlowScheduleStages(flowNumber);
  }

  async activateStage({
    flowNumber,
    stageKey,
    sessionNumber,
    packageId,
    timeOverride,
  }) {
    const stage = getFlowScheduleStage(flowNumber, stageKey);
    let chronology;
    if (stage.startsAfterStageKey) {
      const previousStage = getProcurementScheduleStage(
        stage.startsAfterStageKey
      );
      const previousSchedule = await this.trainingSessionPage
        .readPackageStageSchedule(packageId, previousStage.name);
      const currentSchedule = await this.trainingSessionPage
        .readPackageStageSchedule(packageId, stage.name);
      if (previousSchedule.stageName !== currentSchedule.stageName) {
        chronology = assertStageStartsAfterPreviousEnd({
          previousStageName: previousSchedule.stageName,
          previousEnd: previousSchedule.end,
          stageName: currentSchedule.stageName,
          stageStart: currentSchedule.start,
        });
      } else {
        chronology = {
          previousStageName: previousSchedule.stageName,
          previousEnd: previousSchedule.end,
          stageName: currentSchedule.stageName,
          stageStart: currentSchedule.start,
          nonOverlapping: true,
        };
      }
    }
    const schedule = await activatePackageStageSession({
      sessionPage: this.trainingSessionPage,
      sessionNumber,
      packageId,
      stageName: stage.name,
      timeOverride,
    });

    return {
      stageNumber: stage.number,
      stageKey: stage.key,
      stageName: schedule.stageName,
      flowNumber: stage.flowNumber,
      packageId: schedule.packageId,
      sessionNumber: schedule.sessionNumber,
      start: schedule.start,
      end: schedule.end,
      sessionTime: schedule.sessionTime,
      derivedSessionTime: schedule.derivedSessionTime,
      appliedSessionTime: schedule.appliedSessionTime,
      timeSource: schedule.timeSource,
      scheduleUrl: schedule.scheduleUrl,
      ...(chronology ? { chronology, } : {}),
    };
  }
}
