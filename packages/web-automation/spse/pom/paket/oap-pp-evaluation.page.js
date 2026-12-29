import { expect } from '@playwright/test';
import { EvaluationPage } from './evaluation.page.js';

export class OapPpEvaluationPage extends EvaluationPage {
  winnerApprovalTable() {
    return this.page.locator('table').filter({
      has: this.page.getByRole('columnheader', {
        name: 'Pejabat Pengadaan',
        exact: true
      })
    });
  }

  async readLoggedPokjaName() {
    return process.env.SPSE_PP_DISPLAY_NAME;
  }

  async readWinnerApprovalRows(evaluationUrl) {
    await this.page.goto(evaluationUrl, { waitUntil: 'domcontentloaded' });
    return this.readPpApprovalRows();
  }

  async readPpApprovalRows() {
    const table = this.winnerApprovalTable();
    if (!await table.isVisible()) return [];
    await expect(table).toHaveCount(1);
    return table.locator('tr:has(td)').evaluateAll(rows => rows.map(row => {
      const cells = [...row.querySelectorAll('td')];
      const link = cells[0]?.querySelector('a[href*="pst_id="]');
      return {
        approvalId: link ? new URL(link.href).searchParams.get('pst_id') : null,
        memberName: cells[0]?.textContent.trim(),
        approved: Boolean(cells[1]?.querySelector('.fa-check')),
        rejected: Boolean(cells[1]?.querySelector('.fa-close, .fa-times'))
      };
    }));
  }

  async readWinnerApprovalState(evaluationUrl, actorName) {
    const rows = await this.readWinnerApprovalRows(evaluationUrl);
    expect(rows).toHaveLength(1);
    expect(rows[0].memberName.toLowerCase()).toBe(actorName.toLowerCase());
    return {
      ...rows[0],
      actorName,
      evaluationUrl,
      rowText: rows[0].memberName
    };
  }

  async readWinnerState(evaluationUrl, providerQuery) {
    const state = await super.readWinnerState(evaluationUrl, providerQuery);
    const approvals = await this.readPpApprovalRows();
    const approvedCount = approvals.filter(row => row.approved && !row.rejected).length;
    const rosterValid = approvals.length === 1 && approvals[0].memberName.toLowerCase() === process.env.SPSE_PP_DISPLAY_NAME.toLowerCase();
    const allApprovalsApproved = rosterValid && approvedCount === 1;
    return {
      ...state,
      approvals,
      approvedCount,
      allApprovalsApproved,
      approvalRosterValid: rosterValid,
      uniqueApprovalMembers: approvals.length,
      approvalRequired: state.winnerCandidateSelected && !allApprovalsApproved,
      persisted: state.winnerCandidateSelected && allApprovalsApproved
    };
  }

  async validateWinnerPersisted(evaluationUrl, providerQuery) {
    const state = await this.readWinnerState(evaluationUrl, providerQuery);
    expect(state.providerVisible).toBe(true);
    expect(state.persisted).toBe(true);
    expect(state.approvals).toHaveLength(1);
    expect(state.approvals[0].memberName.toLowerCase()).toBe(process.env.SPSE_PP_DISPLAY_NAME.toLowerCase());
    return state;
  }
}
