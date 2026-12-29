import { test, expect } from '../../fixtures/base.fixture.js';
import { createActorEvidenceContext, closeActorEvidenceContext } from '../../utils/actor-video-evidence.js';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';
import { PokjaApprovalPage } from '../../pom/paket/pokja-approval.page.js';
import {
  PACKAGE_STATUS,
  readPackageManifest,
  transitionPackageManifest,
  updatePackageManifest,
} from '../../utils/package-manifest.js';
import { assertPackageIdentity } from '../../utils/flow-integrity.js';
import { runOptionalPostalEmailValidation } from '../../utils/postal-email-validator.js';

const COMPLETED_MEMBERS_BY_STATUS = {
  [PACKAGE_STATUS.POKJA_1_APPROVED]: [1],
  [PACKAGE_STATUS.POKJA_2_APPROVED]: [1, 2],
  [PACKAGE_STATUS.POKJA_APPROVED]: [1, 2, 3],
};

const APPROVAL_TRANSITIONS = {
  1: {
    from: PACKAGE_STATUS.SENT_TO_POKJA,
    to: PACKAGE_STATUS.POKJA_1_APPROVED,
  },
  2: {
    from: PACKAGE_STATUS.POKJA_1_APPROVED,
    to: PACKAGE_STATUS.POKJA_2_APPROVED,
  },
  3: {
    from: PACKAGE_STATUS.POKJA_2_APPROVED,
    to: PACKAGE_STATUS.POKJA_APPROVED,
  },
};

function completedMemberIndexes(manifest) {
  // Local status only selects read-only recovery. Every member still needs
  // fresh server evidence; never infer approval solely from this checkpoint.
  return new Set(COMPLETED_MEMBERS_BY_STATUS[manifest.status] || []);
}

test.describe('SPSE Persetujuan Non-Tender oleh tiga anggota Pokja', () => {
  test('Tiga anggota Pokja menyetujui paket yang sama secara berurutan', { tag: ['@QA-T1', '@e2e'], }, async ({
    browser,
    spseBaseUrl,
    pokjaApprovalData,
  }, testInfo) => {
    test.setTimeout(900000);
    const { manifestPath, members } = pokjaApprovalData;
    let manifest = pokjaApprovalData.manifest;
    const completedMembers = completedMemberIndexes(manifest);
    const verifiedNames = new Set();
    for (const member of members) {

      await test.step(`${member.label} login dengan sesi terisolasi`, async () => {
        const context = await createActorEvidenceContext(browser, testInfo, `pokja-${member.index}`);
        const initialPage = await context.newPage();
        try {
          const loginPage = new PokjaLoginPage(initialPage);
          const activePage = await loginPage.login(member, spseBaseUrl);
          const approvalPage = new PokjaApprovalPage(activePage);
          approvalPage.currentApprovalId = manifest.pokjaApprovals?.find(item => item.memberIndex === member.index)?.serverEvidence?.approvalId
            || manifest.pokjaApprovalIdentities?.[member.username]?.approvalId;

          await approvalPage.openAssignedPackage(manifest);
          if (manifest.procurementPackageId) {
            assertPackageIdentity({
              expectedId: manifest.procurementPackageId,
              actualId: approvalPage.activePackageId,
              packageName: manifest.packageName,
            });
          } else if (approvalPage.activePackageId) {
            updatePackageManifest(manifestPath, { procurementPackageId: approvalPage.activePackageId, });
            manifest = readPackageManifest(manifestPath);
          }
          await expect(activePage.locator('main, #main').first()).toContainText(
            manifest.packageName
          );

          const alreadyCheckpointed = completedMembers.has(member.index);
          // Never replay configuration or approval for a checkpointed member.
          // Missing server evidence is a discrepancy, not permission to mutate.
          if (!alreadyCheckpointed && !manifest.flow3ConfigurationCompletedAt) {
            const statusTable = activePage.getByText('Status Persetujuan', { exact: true })
              .locator('xpath=following::table[1]');
            const rows = await statusTable.locator('tr').allTextContents();
            const existingApproval = rows.find(text => /\d{1,2}\s+\p{L}+\s+\d{4}/u.test(text));
            if (!existingApproval) await approvalPage.configurePackage(pokjaApprovalData);
            updatePackageManifest(manifestPath, {
              flow3ConfigurationCompletedAt: new Date().toISOString(),
              flow3ConfigurationEvidence: {
                source: existingApproval ? 'server_approval_table' : 'configuration_completed',
                existingApproval,
                scheduleSession: approvalPage.scheduleSessionEvidence || null,
                minutesUpload: approvalPage.minutesUploadEvidence || null,
                providerSelection: approvalPage.providerSelectionEvidence || null,
              },
              flow3ConfiguredByMember: member.index,
            });
            manifest = readPackageManifest(manifestPath);
          }

          if (!alreadyCheckpointed && member.index === 1 && manifest.flow3ConfigurationCompletedAt) {
            await approvalPage.configureBusinessQualification(pokjaApprovalData.businessQualification);
          }

          if (member.index === 1 && process.env.SPSE_VALIDATE_UPLOAD_DOWNLOADS === 'true') {
            await approvalPage.verifyUploadedDocuments(pokjaApprovalData);
          }

          if (process.env.SPSE_DEBUG_FLOW3 === 'true') {
            await activePage.screenshot({
              path: `/tmp/flow3-pokja-${member.index}-edit-full.png`,
              fullPage: true,
            });
          }
          const serverEvidence = alreadyCheckpointed
            ? await approvalPage.verifyCurrentMemberAlreadyApproved()
            : await approvalPage.approveIntegrityPact();
          const normalizedName = serverEvidence.approvalId || serverEvidence.memberName.toLocaleLowerCase().trim();
          if (verifiedNames.has(normalizedName)) {
            throw new Error('Sesi Pokja tidak unik: akun server yang sama digunakan ulang.');
          }
          verifiedNames.add(normalizedName);
          const priorApproval = manifest.pokjaApprovals?.find(
            item => item.memberIndex === member.index
          );
          const approval = {
            memberIndex: member.index,
            member: member.label,
            ...(priorApproval?.approvedAt ? { approvedAt: priorApproval.approvedAt } : {}),
            ...(serverEvidence.submittedThisRun ? { approvedAt: new Date().toISOString() } : {}),
            verifiedAt: serverEvidence.verifiedAt,
            recoveredWithoutRepeatApproval: !serverEvidence.submittedThisRun,
            serverEvidence,
          };
          const approvalsByMember = new Map(
            (manifest.pokjaApprovals || []).map((item) => [
              item.memberIndex,
              item,
            ])
          );
          approvalsByMember.set(member.index, approval);
          const transition = APPROVAL_TRANSITIONS[member.index];
          manifest = transitionPackageManifest(manifestPath, {
            ...(alreadyCheckpointed
              ? {
                from: manifest.status,
                to: manifest.status
              }
              : transition),
            expectedRevision: manifest.revision,
            actor: member.label,
            reason: `Persetujuan ${member.label} diverifikasi pada server.`,
            updates: {
              pokjaApprovals: [...approvalsByMember.values()].sort(
                (left, right) => left.memberIndex - right.memberIndex
              ),
            },
          });
          completedMembers.add(member.index);
        } finally {
          await closeActorEvidenceContext(context, testInfo);
        }
      });
    }

    manifest = readPackageManifest(manifestPath);
    expect(manifest.status).toBe(PACKAGE_STATUS.POKJA_APPROVED);
    expect(manifest.pokjaApprovals.map(({ memberIndex }) => memberIndex))
      .toEqual([1, 2, 3]);
    await runOptionalPostalEmailValidation({
      manifestPath,
      stages: ['flow3'],
      fallbackPpkUsername: process.env.SPSE_PPK_USERNAME || null,
    });
  });
});
