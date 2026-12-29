import fs from 'node:fs';
import {
  accountFor, stagesForScenario, validateRecipe
} from './workflow.js';
import { TENDER_ACTORS } from './accounts.js';
import { missingTenderPreparationInputs } from './preparation.page.js';

export const NATIVE_TENDER_STAGES = Object.freeze([
  'ppk', 'assignment', 'preparation', 'approval1', 'approval2', 'approval3', 'announcement', 'registration', 'clarification',
  'qualificationClarification',
  'qualificationSubmission1', 'qualificationSubmission2', 'qualificationSubmission3',
  'qualificationEvaluation', 'qualificationProof', 'shortlist', 'prequalificationObjection',
  'offer1', 'offer2', 'offer3',
  'opening',
  'evaluation',
  'qualification',
  'offerFile2_1', 'offerFile2_2', 'offerFile2_3',
  'file2Evaluation',
  'winner',
  'objection',
  'negotiation',
  'sppbj',
  'contract',
]);

export function tenderStageRequirements(stage, scenario, environment = process.env) {
  const missing = [];
  try {
    accountFor(stage.actor, environment);
  } catch (error) {
    missing.push(error.message);
  }
  if (!scenario.organization || !scenario.workUnit) missing.push('Persona organisasi/satker PPK belum tersedia.');
  if (scenario.uiMode !== 'legacy' && !NATIVE_TENDER_STAGES.includes(stage.id)) {
    missing.push('Adapter UI baru Tender belum tersedia untuk tahap ini.');
  }
  if (stage.id === 'ppk') {
    if (!scenario.rupWorkUnit) missing.push('SPSE_TENDER_SATKER wajib tersedia.');
    if (!scenario.kuppbjName) missing.push('Nama Kepala UKPBJ wajib tersedia.');
    if (!scenario.hpsItems.length) missing.push('SPSE_TENDER_HPS_ITEMS wajib berisi rincian HPS/KBKI.');
    for (const key of ['preparation', 'notaDinasPpk']) {
      if (!fs.existsSync(scenario.packageData.documents[key])) missing.push(`Dokumen PPK ${key} tidak ditemukan.`);
    }
    if (scenario.uiMode === 'new') {
      for (const [key, file] of Object.entries(scenario.packageData.documents.tenderPreparation || {})) {
        if (!fs.existsSync(file)) missing.push(`Dokumen Tender ${key} tidak ditemukan.`);
      }
    }
  }
  if (stage.id === 'assignment') {
    if (!scenario.pokjaTeam) missing.push('Nama tim Pokja wajib tersedia.');
    if (!fs.existsSync(scenario.assignmentDocument)) missing.push('Nota dinas UKPBJ tidak ditemukan.');
  }
  if (/^offer[123]$/.test(stage.id)) {
    const providers = scenario.providerAccounts || [];
    if (providers.length < 2) missing.push('Dua akun penyedia QA yang berbeda wajib disiapkan untuk tahap penawaran Tender.');
    if (new Set(providers.map(provider => provider.username?.toLowerCase()).filter(Boolean)).size !== providers.length) {
      missing.push('Setiap penyedia Tender harus memakai akun yang berbeda.');
    }
    const price = Number(scenario.offer?.prices?.[stage.actor]);
    if (!Number.isFinite(price) || price <= 0) {
      missing.push(`Nilai penawaran QA untuk ${stage.actor} belum tersedia.`);
    }
  }
  if (/^qualificationSubmission[123]$/.test(stage.id)) {
    const providers = scenario.providerAccounts || [];
    if (providers.length < 2) missing.push('Dua akun penyedia QA yang berbeda wajib tersedia untuk pengiriman kualifikasi Tender.');
    if (new Set(providers.map(provider => provider.username?.toLowerCase()).filter(Boolean)).size !== providers.length) {
      missing.push('Setiap penyedia Tender harus memakai akun yang berbeda.');
    }
    const qualificationFile = scenario.providerQualification?.otherRequirementFile;
    if (!qualificationFile || !fs.existsSync(qualificationFile)) {
      missing.push('Dokumen persyaratan kualifikasi QA penyedia belum tersedia.');
    }
  }
  if (stage.id === 'contract') {
    if (!scenario.contract?.number) missing.push('Nomor kontrak QA belum dikonfigurasi.');
    if (scenario.contract?.value != null
      && (!Number.isFinite(Number(scenario.contract.value)) || Number(scenario.contract.value) <= 0)) {
      missing.push('Nilai kontrak QA harus positif; bila kosong mengikuti harga pemenang terverifikasi.');
    }
    // Signing is part of the contract stage, not a flag that can waive completion.
  }
  if (stage.id === 'registration') {
    const providers = scenario.providerAccounts || [];
    if (providers.length < 2) missing.push('Dua akun penyedia QA yang berbeda wajib tersedia untuk pendaftaran Tender.');
    if (new Set(providers.map(provider => provider.username?.toLowerCase()).filter(Boolean)).size !== providers.length) {
      missing.push('Setiap penyedia Tender harus memakai akun yang berbeda.');
    }
    for (const provider of providers) {
      try {
        accountFor(provider.actor, environment);
      } catch (error) {
        missing.push(error.message);
      }
    }
  }
  if (stage.id === 'preparation') missing.push(...missingTenderPreparationInputs(scenario.preparation, scenario.documents.reviewMinutes));
  if (/^approval[123]$/.test(stage.id) || stage.id === 'announcement') {
    if (scenario.pokjaMembers.filter(Boolean).length !== 3) missing.push('Tiga nama anggota Pokja wajib tersedia.');
  }
  if (!NATIVE_TENDER_STAGES.includes(stage.id)) {
    try {
      if (!scenario.recipesFile) throw new Error(`Adapter ${stage.id} memerlukan resep hasil inspeksi UI Tender (SPSE_TENDER_RECIPES).`);
      validateRecipe(JSON.parse(fs.readFileSync(scenario.recipesFile, 'utf8'))[stage.id]);
    } catch (error) { missing.push(error.message); }
  }
  return missing;
}

export function tenderPreflight(scenario, environment = process.env) {
  const actors = TENDER_ACTORS.map(actor => {
    try {
      const { username } = accountFor(actor, environment);
      return {
        actor,
        username,
        configured: true
      };
    } catch (error) {
      return {
        actor,
        configured: false,
        reason: error.message
      };
    }
  });
  const stages = stagesForScenario(scenario).map(stage => {
    const missing = tenderStageRequirements(stage, scenario, environment);
    return {
      ...stage,
      ready: !missing.length,
      missing
    };
  });
  const pokja = actors.filter(actor => /^pokja[123]$/.test(actor.actor));
  const distinctPokja = pokja.every(actor => actor.configured) && new Set(pokja.map(actor => actor.username.toLowerCase())).size === 3;
  return {
    scenario: scenario.id,
    baseUrl: scenario.baseUrl,
    accountSource: scenario.accountSource,
    uiMode: scenario.uiMode,
    organization: scenario.organization,
    workUnit: scenario.workUnit,
    rupWorkUnit: scenario.rupWorkUnit,
    rupId: scenario.rupId,
    rupSelection: scenario.rupId ? 'exact' : 'first-eligible',
    hps: scenario.hpsItems.reduce((sum, item) => sum + Number(item.harga), 0),
    manifestFile: scenario.manifestFile,
    actors,
    providers: (scenario.providerAccounts || []).map(provider => {
      try {
        const { username } = accountFor(provider.actor, environment);
        return {
          actor: provider.actor,
          username,
          configured: true
        };
      } catch (error) {
        return {
          actor: provider.actor,
          username: provider.username,
          configured: false,
          reason: error.message
        };
      }
    }),
    distinctPokja,
    stages,
    readyToStart: actors.every(actor => actor.configured) && distinctPokja && stages[0].ready,
    // A locally valid recipe is not evidence that its browser steps passed.
    liveVerified: false,
  };
}
