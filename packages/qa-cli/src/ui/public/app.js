const state = {
  catalog: null,
  manifests: [],
  rupCatalog: {
    buckets: [],
    entries: [],
    total: 0,
  },
  rupBucket: 'all',
  selectedRup: null,
  actorProfiles: [],
  actorProfileId: '',
  runMode: 'new',
  packageType: 'non-tender',
  method: 'pl-pokja',
  configMode: 'default',
  selectedManifest: null,
  activeStream: null,
  currentRunId: null,
  lastRunManifestPath: null,
  logsCache: [],
  timerHandle: null,
  currentRunStartedAt: null,
  previewTimer: null,
};

const el = {
  globalStatus: document.getElementById('global-status'),
  form: document.getElementById('paket-form'),
  resumePickerSection: document.getElementById('resume-picker-section'),
  manifestCardList: document.getElementById('manifest-card-list'),
  manifestInput: document.getElementById('manifest-input'),
  refreshManifestsBtn: document.getElementById('refresh-manifests-btn'),
  selectedManifestSummary: document.getElementById('selected-manifest-summary'),
  packageTypeGrid: document.getElementById('package-type-grid'),
  methodSelect: document.getElementById('method-select'),
  methodDesc: document.getElementById('method-desc'),
  rupPickerSection: document.getElementById('rup-picker-section'),
  toggleAddRupBtn: document.getElementById('toggle-add-rup-btn'),
  rupBucketChips: document.getElementById('rup-bucket-chips'),
  rupSearchInput: document.getElementById('rup-search-input'),
  rupCardList: document.getElementById('rup-card-list'),
  addRupForm: document.getElementById('add-rup-form'),
  newRupId: document.getElementById('new-rup-id'),
  newRupPagu: document.getElementById('new-rup-pagu'),
  newRupName: document.getElementById('new-rup-name'),
  newRupSatker: document.getElementById('new-rup-satker'),
  newRupJenis: document.getElementById('new-rup-jenis'),
  saveRupBtn: document.getElementById('save-rup-btn'),
  cancelRupBtn: document.getElementById('cancel-rup-btn'),
  selectedRupBanner: document.getElementById('selected-rup-banner'),
  presetChips: document.getElementById('preset-chips'),
  stageSelect: document.getElementById('stage-select'),
  stagePreview: document.getElementById('stage-preview'),
  headedCheckbox: document.getElementById('headed-checkbox'),
  preflightCheckbox: document.getElementById('preflight-checkbox'),
  customModeCheckbox: document.getElementById('custom-mode-checkbox'),
  customFields: document.getElementById('custom-fields'),
  fromStageGroup: document.getElementById('from-stage-group'),
  fromStageSelect: document.getElementById('from-stage-select'),
  envFileSelect: document.getElementById('env-file-select'),
  uiModeSelect: document.getElementById('ui-mode-select'),
  providerInput: document.getElementById('provider-input'),
  hpsInput: document.getElementById('hps-input'),
  rupInput: document.getElementById('rup-input'),
  sessionInput: document.getElementById('session-input'),
  packageNameInput: document.getElementById('package-name-input'),
  actorProfileSelect: document.getElementById('actor-profile-select'),
  deleteActorProfileBtn: document.getElementById('delete-actor-profile-btn'),
  actorProfileName: document.getElementById('actor-profile-name'),
  saveActorProfileBtn: document.getElementById('save-actor-profile-btn'),
  actorStatusNote: document.getElementById('actor-status-note'),
  econtractCombinedRow: document.getElementById('econtract-combined-row'),
  econtractCombinedCheckbox: document.getElementById('econtract-combined-checkbox'),
  customEnvTextarea: document.getElementById('custom-env-textarea'),
  formError: document.getElementById('form-error'),
  previewBtn: document.getElementById('preview-btn'),
  runBtn: document.getElementById('run-btn'),
  stopBtn: document.getElementById('stop-btn'),
  stageTimeline: document.getElementById('stage-timeline'),
  warningsBox: document.getElementById('warnings-box'),
  manifestBanner: document.getElementById('manifest-banner'),
  manifestValue: document.getElementById('manifest-value'),
  nextActionBar: document.getElementById('next-action-bar'),
  nextActionText: document.getElementById('next-action-text'),
  continueManifestBtn: document.getElementById('continue-manifest-btn'),
  stepsList: document.getElementById('steps-list'),
  runTimer: document.getElementById('run-timer'),
  resumeBox: document.getElementById('resume-box'),
  resumeCommand: document.getElementById('resume-command'),
  copyResumeBtn: document.getElementById('copy-resume-btn'),
  logOutput: document.getElementById('log-output'),
  stderrOnlyCheckbox: document.getElementById('stderr-only-checkbox'),
  autoscrollCheckbox: document.getElementById('autoscroll-checkbox'),
  copyLogBtn: document.getElementById('copy-log-btn'),
  clearLogBtn: document.getElementById('clear-log-btn'),
  historyCount: document.getElementById('history-count'),
  historyList: document.getElementById('history-list'),
};

const STATUS_LABELS = {
  idle: 'Siap',
  pending: 'Menunggu',
  running: 'Berjalan',
  passed: 'Selesai',
  failed: 'Gagal',
  cancelled: 'Dihentikan',
  skipped: 'Dilewati',
};

function showError(message) {
  if (!message) {
    el.formError.classList.add('hidden');
    el.formError.textContent = '';
    return;
  }
  el.formError.textContent = message;
  el.formError.classList.remove('hidden');
}

function setGlobalStatus(status) {
  el.globalStatus.className = `status-pill status-${status}`;
  el.globalStatus.textContent = STATUS_LABELS[status] || status;
  const isRunning = status === 'running';
  el.runBtn.disabled = isRunning;
  el.stopBtn.classList.toggle('hidden', !isRunning);
}

function formatDuration(ms) {
  if (!ms || ms < 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min}m ${sec}s` : `${sec}s`;
}

function formatRupiah(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return '';
  return `Rp ${num.toLocaleString('id-ID')}`;
}

function stopTimer() {
  if (state.timerHandle) {
    clearInterval(state.timerHandle);
    state.timerHandle = null;
  }
}

function startTimer(startedAt) {
  stopTimer();
  state.currentRunStartedAt = startedAt ? Date.parse(startedAt) : Date.now();
  const tick = () => {
    el.runTimer.textContent = formatDuration(Date.now() - state.currentRunStartedAt);
  };
  tick();
  state.timerHandle = setInterval(tick, 1000);
}

function getCurrentMethodMeta() {
  const list = state.catalog?.methodsByType[state.packageType] || [];
  return list.find((item) => item.value === state.method) || null;
}

function getCurrentStages() {
  return state.catalog?.stagesByMethod[state.method] || [];
}

function getCompletedOrder() {
  if (state.runMode !== 'resume' || !state.selectedManifest?.progress) return 0;
  return state.selectedManifest.progress.completedOrder || 0;
}

function schedulePreview() {
  clearTimeout(state.previewTimer);
  state.previewTimer = setTimeout(() => {
    handlePreview({ silent: true });
  }, 150);
}

function renderRunMode() {
  document.querySelectorAll('.mode-card').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.runMode === state.runMode);
  });
  const isResume = state.runMode === 'resume';
  el.resumePickerSection.classList.toggle('hidden', !isResume);
  el.rupPickerSection.classList.toggle('hidden', isResume);

  if (!isResume) {
    // Pastikan manifest lama dari mode Lanjutkan Paket tidak bocor ke Buat Paket Baru
    state.selectedManifest = null;
    el.manifestInput.value = '';
    el.fromStageSelect.value = '';
    el.selectedManifestSummary.classList.add('hidden');
    loadRupCatalog();
  } else if (state.manifests.length > 0 && !el.manifestInput.value.trim()) {
    selectManifest(state.manifests[0]);
  }
  el.fromStageGroup.classList.toggle('hidden', !isResume);
  showError('');
  renderStages();
  renderFromStages();
  schedulePreview();
}

function renderPackageTypes() {
  el.packageTypeGrid.innerHTML = '';
  for (const item of state.catalog.packageTypes) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `card-radio ${item.value === state.packageType ? 'active' : ''}`;
    const title = document.createElement('strong');
    title.textContent = item.name;
    const desc = document.createElement('span');
    desc.textContent = item.description;
    btn.append(title, desc);
    btn.addEventListener('click', () => {
      state.packageType = item.value;
      renderPackageTypes();
      renderMethods();
      schedulePreview();
    });
    el.packageTypeGrid.appendChild(btn);
  }
}

function renderMethods() {
  const methods = state.catalog.methodsByType[state.packageType] || [];
  el.methodSelect.innerHTML = '';
  for (const item of methods) {
    const opt = document.createElement('option');
    opt.value = item.value;
    opt.textContent = item.name;
    el.methodSelect.appendChild(opt);
  }
  state.method = methods.some((m) => m.value === state.method)
    ? state.method
    : (methods[0]?.value || '');
  el.methodSelect.value = state.method;
  renderMethodDetails();
  renderStages();
  loadRupCatalog();
}

async function loadRupCatalog() {
  if (state.runMode === 'resume') return;
  const params = new URLSearchParams({
    method: state.method || '',
    packageType: state.packageType || '',
    bucket: state.rupBucket || 'all',
    q: el.rupSearchInput.value.trim(),
  });
  try {
    const res = await fetch(`/api/rups?${params.toString()}`);
    if (!res.ok) return;
    state.rupCatalog = await res.json();
    renderRupBuckets();
    renderRupCards();
  } catch {
    // Abaikan error sementara saat reload
  }
}

function renderRupBuckets() {
  el.rupBucketChips.innerHTML = '';
  for (const bucket of state.rupCatalog.buckets || []) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip ${state.rupBucket === bucket.value ? 'active' : ''}`;
    btn.textContent = `${bucket.shortLabel} (${bucket.count})`;
    btn.title = bucket.label;
    btn.addEventListener('click', () => {
      state.rupBucket = bucket.value;
      loadRupCatalog();
    });
    el.rupBucketChips.appendChild(btn);
  }
}

function applySelectedRup(entry) {
  state.selectedRup = entry || null;
  if (entry) {
    el.rupInput.value = entry.rupId;
    if (entry.pagu > 0) {
      // Selalu sinkronkan HPS dengan pagu RUP yang baru dipilih agar tidak
      // tertinggal angka default/RUP sebelumnya (mis. 10 miliar).
      el.hpsInput.value = String(entry.pagu);
    }
    el.customModeCheckbox.checked = true;
    state.configMode = 'custom';
    el.customFields.classList.remove('hidden');
    const paguText = formatRupiah(entry.pagu);
    const envNote = entry.env === 'preproduction' && !el.envFileSelect.value.includes('preproduction')
      ? ' • ⚠️ RUP ini milik environment PREPRODUCTION — pilih .env.preproduction di Opsi Lanjutan atau pilih RUP berlabel staging.'
      : '';
    el.selectedRupBanner.textContent = `RUP dipilih: ${entry.rupId} — ${entry.name}${paguText ? ` (HPS otomatis diset ${paguText})` : ''}${envNote}`;
    el.selectedRupBanner.classList.remove('hidden');
    showError('');
  } else {
    el.selectedRupBanner.classList.add('hidden');
    el.selectedRupBanner.textContent = '';
  }
  renderRupCards();
  schedulePreview();
}

function renderRupCards() {
  const entries = state.rupCatalog.entries || [];
  el.rupCardList.innerHTML = '';
  if (!entries.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Belum ada RUP di rentang pagu ini. Klik "+ Tambah RUP Manual" untuk menambahkan.';
    el.rupCardList.appendChild(empty);
    return;
  }

  for (const entry of entries) {
    const card = document.createElement('button');
    card.type = 'button';
    const isActive = state.selectedRup?.rupId === entry.rupId || el.rupInput.value.trim() === entry.rupId;
    card.className = `manifest-card ${isActive ? 'active' : ''}`;

    const top = document.createElement('div');
    top.className = 'manifest-card-top';
    const title = document.createElement('span');
    title.className = 'manifest-card-title';
    title.textContent = `${entry.rupId} — ${entry.name}`;
    const badge = document.createElement('span');
    badge.className = 'rup-source-badge';
    badge.textContent = formatRupiah(entry.pagu) || entry.source;
    top.append(title, badge);

    const meta = document.createElement('div');
    meta.className = 'manifest-card-meta';
    meta.textContent = [entry.satker, entry.jenisPengadaan, entry.env, entry.source]
      .filter(Boolean)
      .join(' • ');

    card.append(top, meta);
    card.addEventListener('click', () => applySelectedRup(entry));
    el.rupCardList.appendChild(card);
  }
}

async function handleSaveManualRup() {
  showError('');
  const payload = {
    rupId: el.newRupId.value.trim(),
    pagu: el.newRupPagu.value.trim(),
    name: el.newRupName.value.trim(),
    satker: el.newRupSatker.value.trim(),
    jenisPengadaan: el.newRupJenis.value.trim(),
    method: state.method,
    packageType: state.packageType,
  };
  try {
    const res = await fetch('/api/rups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Gagal menyimpan RUP manual.');
      return;
    }
    el.addRupForm.classList.add('hidden');
    el.newRupId.value = '';
    el.newRupPagu.value = '';
    el.newRupName.value = '';
    el.newRupSatker.value = '';
    el.newRupJenis.value = '';
    state.rupBucket = 'all';
    await loadRupCatalog();
    applySelectedRup(data.entry);
  } catch (error) {
    showError(error.message);
  }
}

function renderMethodDetails() {
  const meta = getCurrentMethodMeta();
  el.methodDesc.textContent = meta?.description || '';
  const showCombined = Boolean(meta?.supportsCombinedEcontract) && el.stageSelect.value === 'stage9';
  el.econtractCombinedRow.classList.toggle('hidden', !showCombined);
}

function renderPresetChips() {
  const presets = state.catalog?.presetsByMethod?.[state.method] || [];
  el.presetChips.innerHTML = '';
  el.presetChips.classList.toggle('hidden', presets.length === 0);
  const completedOrder = getCompletedOrder();
  const stages = getCurrentStages();

  for (const preset of presets) {
    const targetStage = stages.find((item) => item.value === preset.targetStage);
    const isCompleted = completedOrder > 0 && targetStage && targetStage.order <= completedOrder;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip ${el.stageSelect.value === preset.targetStage ? 'active' : ''}`;
    btn.textContent = preset.label;
    btn.disabled = Boolean(isCompleted);
    btn.addEventListener('click', () => {
      el.stageSelect.value = preset.targetStage;
      renderPresetChips();
      renderStageDetails();
      renderTimeline();
      renderFromStages();
      schedulePreview();
    });
    el.presetChips.appendChild(btn);
  }
}

function renderStages() {
  const stages = getCurrentStages();
  const completedOrder = getCompletedOrder();
  const previousValue = el.stageSelect.value;

  el.stageSelect.innerHTML = '';
  for (const stage of stages) {
    const opt = document.createElement('option');
    opt.value = stage.value;
    const done = completedOrder > 0 && stage.order <= completedOrder && stage.runner !== 'tender-resume';
    opt.textContent = done ? `${stage.name} — (selesai)` : stage.name;
    opt.disabled = done;
    el.stageSelect.appendChild(opt);
  }

  const validPrevious = stages.find((s) => s.value === previousValue && !(completedOrder > 0 && s.order <= completedOrder));
  if (validPrevious) {
    el.stageSelect.value = validPrevious.value;
  } else if (state.runMode === 'resume' && state.selectedManifest?.progress?.nextStageValue) {
    el.stageSelect.value = state.selectedManifest.progress.nextStageValue;
  } else {
    const firstAvailable = stages.find((s) => !(completedOrder > 0 && s.order <= completedOrder));
    const defaultStage = stages.find((item) => item.value === 'stage9' || item.value === 'contract') || firstAvailable || stages[stages.length - 1];
    if (defaultStage) el.stageSelect.value = defaultStage.value;
  }

  renderPresetChips();
  renderStageDetails();
  renderTimeline();
  renderFromStages();
}

function renderStageDetails() {
  const stages = getCurrentStages();
  const selected = stages.find((item) => item.value === el.stageSelect.value);
  if (!selected) {
    el.stagePreview.textContent = '';
    return;
  }
  el.stagePreview.textContent = `Aktor: ${selected.actor.toUpperCase()} • Tahap ${selected.order} dari ${stages.length}`;
  renderMethodDetails();
}

function renderTimeline() {
  const stages = getCurrentStages().filter((item) => item.runner !== 'tender-resume');
  const completedOrder = getCompletedOrder();
  const targetStage = stages.find((item) => item.value === el.stageSelect.value);
  const targetOrder = targetStage?.order || 0;
  const fromValue = el.fromStageSelect.value;
  const fromItem = fromValue ? stages.find((item) => item.value === fromValue) : null;
  const startOrder = fromItem ? fromItem.order : (completedOrder + 1);

  el.stageTimeline.innerHTML = '';
  for (const stage of stages) {
    const pill = document.createElement('span');
    let cls = 'timeline-pill';
    let icon = '○';
    if (completedOrder > 0 && stage.order <= completedOrder && (!fromItem || stage.order < fromItem.order)) {
      cls += ' done';
      icon = '✓';
    } else if (stage.order >= startOrder && stage.order <= targetOrder) {
      cls += ' queued';
      icon = '▶';
    }
    pill.className = cls;
    pill.title = stage.name;
    pill.textContent = `${icon} ${stage.order}. ${stage.shortName || stage.value}`;
    el.stageTimeline.appendChild(pill);
  }
}

function renderFromStages() {
  const hasManifest = Boolean(el.manifestInput.value.trim());
  const stages = getCurrentStages().filter((item) => item.runner !== 'tender-resume');
  const targetIdx = stages.findIndex((item) => item.value === el.stageSelect.value);
  const candidates = targetIdx >= 0 ? stages.slice(0, targetIdx + 1) : stages;

  el.fromStageGroup.classList.toggle('hidden', !hasManifest || candidates.length <= 1);

  const prev = el.fromStageSelect.value;
  el.fromStageSelect.innerHTML = '';
  const autoOpt = document.createElement('option');
  autoOpt.value = '';
  autoOpt.textContent = 'Otomatis (deteksi dari status manifest)';
  el.fromStageSelect.appendChild(autoOpt);

  for (const stage of candidates) {
    const opt = document.createElement('option');
    opt.value = stage.value;
    opt.textContent = stage.name;
    el.fromStageSelect.appendChild(opt);
  }
  if (prev && candidates.some((s) => s.value === prev)) {
    el.fromStageSelect.value = prev;
  }
}

function renderEnvFiles(envFiles) {
  el.envFileSelect.innerHTML = '';
  const def = document.createElement('option');
  def.value = '';
  def.textContent = 'Default (.env aktif)';
  el.envFileSelect.appendChild(def);
  for (const file of envFiles) {
    const opt = document.createElement('option');
    opt.value = file;
    opt.textContent = file;
    el.envFileSelect.appendChild(opt);
  }
}

function selectManifest(item) {
  state.selectedManifest = item || null;
  el.manifestInput.value = item ? item.path : '';
  document.querySelectorAll('.manifest-card').forEach((card) => {
    card.classList.toggle('active', item && card.dataset.path === item.path);
  });

  if (item?.packageType === 'Non-Tender' && state.packageType !== 'non-tender') {
    state.packageType = 'non-tender';
    renderPackageTypes();
    renderMethods();
  }

  if (item?.progress) {
    el.selectedManifestSummary.textContent = item.progress.summaryText;
    el.selectedManifestSummary.classList.remove('hidden');
  } else if (item) {
    el.selectedManifestSummary.textContent = `Status manifest: ${item.status || 'tidak diketahui'}`;
    el.selectedManifestSummary.classList.remove('hidden');
  } else {
    el.selectedManifestSummary.classList.add('hidden');
  }

  el.fromStageSelect.value = '';
  renderStages();
  renderFromStages();
  schedulePreview();
}

function renderManifestCards(manifests) {
  state.manifests = manifests || [];
  el.manifestCardList.innerHTML = '';
  if (!state.manifests.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Belum ada file manifest. Buat paket baru terlebih dahulu.';
    el.manifestCardList.appendChild(empty);
    return;
  }

  for (const item of state.manifests) {
    const card = document.createElement('button');
    card.type = 'button';
    card.dataset.path = item.path;
    card.className = `manifest-card ${el.manifestInput.value === item.path ? 'active' : ''}`;

    const top = document.createElement('div');
    top.className = 'manifest-card-top';
    const title = document.createElement('span');
    title.className = 'manifest-card-title';
    title.textContent = item.packageName || item.name;
    const badge = document.createElement('span');
    badge.className = `status-pill ${item.progress?.isComplete ? 'status-passed' : 'status-running'}`;
    badge.textContent = item.status || 'unknown';
    top.append(title, badge);

    const meta = document.createElement('div');
    meta.className = 'manifest-card-meta';
    const parts = [];
    if (item.packageId) parts.push(item.packageId);
    const hpsText = formatRupiah(item.hps);
    if (hpsText) parts.push(hpsText);
    if (item.updatedAt) parts.push(new Date(item.updatedAt).toLocaleString('id-ID'));
    meta.textContent = parts.join(' • ');

    card.append(top, meta);
    card.addEventListener('click', () => selectManifest(item));
    el.manifestCardList.appendChild(card);
  }
}

function getActorInputValue(id) {
  return document.getElementById(id)?.value ?? '';
}

function setActorInputValue(id, value) {
  const node = document.getElementById(id);
  if (node) node.value = value || '';
}

function setPasswordPlaceholder(id, hasSaved, defaultText) {
  const node = document.getElementById(id);
  if (node) {
    node.placeholder = hasSaved
      ? 'Tersimpan (kosongkan untuk tetap pakai)'
      : defaultText;
  }
}

function collectActorFields() {
  return {
    ppk: {
      username: getActorInputValue('actor-ppk-username').trim(),
      password: getActorInputValue('actor-ppk-password'),
      organization: getActorInputValue('actor-ppk-org').trim(),
      workUnit: getActorInputValue('actor-ppk-workunit').trim(),
    },
    ukpbj: {
      username: getActorInputValue('actor-ukpbj-username').trim(),
      password: getActorInputValue('actor-ukpbj-password'),
      displayName: getActorInputValue('actor-ukpbj-display').trim(),
      organization: getActorInputValue('actor-ukpbj-org').trim(),
    },
    pokja: {
      teamName: getActorInputValue('actor-pokja-team').trim(),
      organization: getActorInputValue('actor-pokja-org').trim(),
      index: getActorInputValue('actor-pokja-index').trim(),
      pokja1: {
        username: getActorInputValue('actor-pokja1-username').trim(),
        password: getActorInputValue('actor-pokja1-password'),
        displayName: getActorInputValue('actor-pokja1-display').trim(),
      },
      pokja2: {
        username: getActorInputValue('actor-pokja2-username').trim(),
        password: getActorInputValue('actor-pokja2-password'),
      },
      pokja3: {
        username: getActorInputValue('actor-pokja3-username').trim(),
        password: getActorInputValue('actor-pokja3-password'),
      },
    },
    provider: {
      username: getActorInputValue('actor-prov1-username').trim(),
      password: getActorInputValue('actor-prov1-password'),
      displayName: getActorInputValue('actor-prov1-display').trim(),
      provider2: {
        username: getActorInputValue('actor-prov2-username').trim(),
        password: getActorInputValue('actor-prov2-password'),
        displayName: getActorInputValue('actor-prov2-display').trim(),
      },
      provider3: {
        username: getActorInputValue('actor-prov3-username').trim(),
        password: getActorInputValue('actor-prov3-password'),
        displayName: getActorInputValue('actor-prov3-display').trim(),
      },
    },
    pp: {
      username: getActorInputValue('actor-pp-username').trim(),
      password: getActorInputValue('actor-pp-password'),
      displayName: getActorInputValue('actor-pp-display').trim(),
      organization: getActorInputValue('actor-pp-org').trim(),
      workUnit: getActorInputValue('actor-pp-workunit').trim(),
    },
  };
}

function updateActorTabIndicators() {
  const actors = collectActorFields();
  const hasAny = (obj) => Object.values(obj || {}).some((val) => {
    if (typeof val === 'object' && val !== null) return hasAny(val);
    return String(val || '').trim() !== '';
  });
  document.querySelectorAll('.actor-tab').forEach((tab) => {
    const key = tab.dataset.actorTab;
    tab.classList.toggle('has-data', hasAny(actors[key]));
  });
}

function applyActorProfileToForm(profile) {
  const a = profile?.actors || {};
  setActorInputValue('actor-ppk-username', a.ppk?.username);
  setActorInputValue('actor-ppk-password', '');
  setPasswordPlaceholder('actor-ppk-password', a.ppk?.hasPassword, 'Password PPK');
  setActorInputValue('actor-ppk-org', a.ppk?.organization);
  setActorInputValue('actor-ppk-workunit', a.ppk?.workUnit);

  setActorInputValue('actor-ukpbj-username', a.ukpbj?.username);
  setActorInputValue('actor-ukpbj-password', '');
  setPasswordPlaceholder('actor-ukpbj-password', a.ukpbj?.hasPassword, 'Password KUPPBJ');
  setActorInputValue('actor-ukpbj-display', a.ukpbj?.displayName);
  setActorInputValue('actor-ukpbj-org', a.ukpbj?.organization);

  setActorInputValue('actor-pokja-team', a.pokja?.teamName);
  setActorInputValue('actor-pokja-org', a.pokja?.organization);
  setActorInputValue('actor-pokja-index', a.pokja?.index);
  setActorInputValue('actor-pokja1-username', a.pokja?.pokja1?.username);
  setActorInputValue('actor-pokja1-password', '');
  setPasswordPlaceholder('actor-pokja1-password', a.pokja?.pokja1?.hasPassword, 'Password Pokja 1');
  setActorInputValue('actor-pokja1-display', a.pokja?.pokja1?.displayName);
  setActorInputValue('actor-pokja2-username', a.pokja?.pokja2?.username);
  setActorInputValue('actor-pokja2-password', '');
  setPasswordPlaceholder('actor-pokja2-password', a.pokja?.pokja2?.hasPassword, 'Password Pokja 2');
  setActorInputValue('actor-pokja3-username', a.pokja?.pokja3?.username);
  setActorInputValue('actor-pokja3-password', '');
  setPasswordPlaceholder('actor-pokja3-password', a.pokja?.pokja3?.hasPassword, 'Password Pokja 3');

  setActorInputValue('actor-prov1-username', a.provider?.username);
  setActorInputValue('actor-prov1-password', '');
  setPasswordPlaceholder('actor-prov1-password', a.provider?.hasPassword, 'Password Penyedia 1');
  setActorInputValue('actor-prov1-display', a.provider?.displayName);
  setActorInputValue('actor-prov2-username', a.provider?.provider2?.username);
  setActorInputValue('actor-prov2-password', '');
  setPasswordPlaceholder('actor-prov2-password', a.provider?.provider2?.hasPassword, 'Password Penyedia 2');
  setActorInputValue('actor-prov2-display', a.provider?.provider2?.displayName);
  setActorInputValue('actor-prov3-username', a.provider?.provider3?.username);
  setActorInputValue('actor-prov3-password', '');
  setPasswordPlaceholder('actor-prov3-password', a.provider?.provider3?.hasPassword, 'Password Penyedia 3');
  setActorInputValue('actor-prov3-display', a.provider?.provider3?.displayName);

  setActorInputValue('actor-pp-username', a.pp?.username);
  setActorInputValue('actor-pp-password', '');
  setPasswordPlaceholder('actor-pp-password', a.pp?.hasPassword, 'Password PP');
  setActorInputValue('actor-pp-display', a.pp?.displayName);
  setActorInputValue('actor-pp-org', a.pp?.organization);
  setActorInputValue('actor-pp-workunit', a.pp?.workUnit);

  el.actorProfileName.value = profile?.name || '';
  el.deleteActorProfileBtn.classList.toggle('hidden', !profile);
  el.actorStatusNote.textContent = profile
    ? `Profil "${profile.name}" aktif. Kosongkan kolom password untuk mempertahankan password tersimpan.`
    : 'Kosongkan kolom untuk tetap memakai akun dari file .env aktif.';
  updateActorTabIndicators();
  schedulePreview();
}

async function loadActorProfiles() {
  try {
    const res = await fetch('/api/actor-profiles');
    if (!res.ok) return;
    const data = await res.json();
    state.actorProfiles = data.profiles || [];
    const current = state.actorProfileId;
    el.actorProfileSelect.innerHTML = '';
    const def = document.createElement('option');
    def.value = '';
    def.textContent = 'Default (.env aktif)';
    el.actorProfileSelect.appendChild(def);
    for (const profile of state.actorProfiles) {
      const opt = document.createElement('option');
      opt.value = profile.id;
      opt.textContent = profile.name;
      el.actorProfileSelect.appendChild(opt);
    }
    if (current && state.actorProfiles.some((p) => p.id === current)) {
      el.actorProfileSelect.value = current;
    } else {
      state.actorProfileId = '';
      el.actorProfileSelect.value = '';
    }
    el.deleteActorProfileBtn.classList.toggle('hidden', !state.actorProfileId);
  } catch {
    // Abaikan error sementara
  }
}

async function handleSaveActorProfile() {
  showError('');
  const name = el.actorProfileName.value.trim();
  if (!name) {
    showError('Isi nama profil terlebih dahulu (contoh: Tim Cirebon 2).');
    return;
  }
  try {
    const res = await fetch('/api/actor-profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: state.actorProfileId || undefined,
        name,
        actors: collectActorFields(),
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Gagal menyimpan profil aktor.');
      return;
    }
    state.actorProfileId = data.profile.id;
    await loadActorProfiles();
    el.actorProfileSelect.value = data.profile.id;
    applyActorProfileToForm(data.profile);
    el.actorStatusNote.textContent = `Profil "${data.profile.name}" berhasil disimpan lokal (mode 600, gitignored).`;
  } catch (error) {
    showError(error.message);
  }
}

async function handleDeleteActorProfile() {
  if (!state.actorProfileId) return;
  showError('');
  try {
    await fetch(`/api/actor-profiles/${encodeURIComponent(state.actorProfileId)}`, { method: 'DELETE' });
    state.actorProfileId = '';
    await loadActorProfiles();
    applyActorProfileToForm(null);
  } catch (error) {
    showError(error.message);
  }
}

function collectPayload() {
  return {
    runMode: state.runMode,
    packageType: state.packageType,
    method: state.method,
    targetStage: el.stageSelect.value,
    configMode: state.configMode,
    envFile: el.envFileSelect.value,
    uiMode: el.uiModeSelect.value,
    providerName: el.providerInput.value.trim(),
    hpsValue: el.hpsInput.value.trim(),
    rupId: el.rupInput.value.trim(),
    rupSatker: (state.selectedRup && state.selectedRup.rupId === el.rupInput.value.trim())
      ? (state.selectedRup.satker || '')
      : '',
    rupJenisPengadaan: (state.selectedRup && state.selectedRup.rupId === el.rupInput.value.trim())
      ? (state.selectedRup.jenisPengadaan || '')
      : '',
    sessionId: el.sessionInput.value.trim(),
    packageName: el.packageNameInput.value.trim(),
    actorProfileId: state.actorProfileId,
    actors: collectActorFields(),
    manifestPath: state.runMode === 'resume' ? el.manifestInput.value.trim() : '',
    fromStage: state.runMode === 'resume' ? el.fromStageSelect.value : '',
    econtractCombined: el.econtractCombinedCheckbox.checked,
    customEnvText: el.customEnvTextarea.value,
    headed: el.headedCheckbox.checked,
    preflight: el.preflightCheckbox.checked,
  };
}

function renderWarnings(warnings = []) {
  if (!warnings.length) {
    el.warningsBox.classList.add('hidden');
    el.warningsBox.innerHTML = '';
    return;
  }
  const list = document.createElement('ul');
  for (const note of warnings) {
    const li = document.createElement('li');
    li.textContent = note;
    list.appendChild(li);
  }
  el.warningsBox.innerHTML = '';
  el.warningsBox.appendChild(list);
  el.warningsBox.classList.remove('hidden');
}

function renderSteps(steps = []) {
  el.stepsList.innerHTML = '';
  if (!steps.length) {
    const li = document.createElement('li');
    li.className = 'empty-state';
    li.textContent = 'Tidak ada langkah.';
    el.stepsList.appendChild(li);
    return;
  }

  for (const step of steps) {
    const status = step.status || 'pending';
    const li = document.createElement('li');
    li.className = `step-item status-border-${status}`;

    const top = document.createElement('div');
    top.className = 'step-top';

    const title = document.createElement('span');
    title.className = 'step-title';
    title.textContent = step.label;

    const badges = document.createElement('div');
    badges.className = 'step-badges';

    if (step.actor) {
      const actor = document.createElement('span');
      actor.className = 'actor-chip';
      actor.textContent = step.actor;
      badges.appendChild(actor);
    }

    if (step.durationMs > 0) {
      const dur = document.createElement('span');
      dur.className = 'muted mono';
      dur.textContent = formatDuration(step.durationMs);
      badges.appendChild(dur);
    }

    const pill = document.createElement('span');
    pill.className = `status-pill status-${status}`;
    pill.textContent = STATUS_LABELS[status] || status;
    badges.appendChild(pill);

    top.append(title, badges);

    const cmd = document.createElement('div');
    cmd.className = 'step-cmd mono';
    cmd.textContent = `$ ${step.command} ${(step.args || []).join(' ')}`;

    li.append(top, cmd);
    el.stepsList.appendChild(li);
  }
}

function renderManifestBanner(manifestPath) {
  if (!manifestPath) {
    el.manifestBanner.classList.add('hidden');
    return;
  }
  el.manifestValue.textContent = manifestPath;
  el.manifestBanner.classList.remove('hidden');
}

function renderResumeBox(resumeHint) {
  if (!resumeHint) {
    el.resumeBox.classList.add('hidden');
    el.resumeCommand.textContent = '';
    return;
  }
  el.resumeCommand.textContent = resumeHint;
  el.resumeBox.classList.remove('hidden');
}

function renderLogs() {
  const stderrOnly = el.stderrOnlyCheckbox.checked;
  const visibleLogs = stderrOnly
    ? state.logsCache.filter((entry) => entry.stream === 'stderr' || entry.stream === 'system')
    : state.logsCache;

  el.logOutput.innerHTML = '';
  if (!visibleLogs.length) {
    el.logOutput.textContent = stderrOnly ? 'Tidak ada pesan error.' : 'Belum ada output.';
    return;
  }

  for (const entry of visibleLogs) {
    const span = document.createElement('span');
    if (entry.stream === 'stderr') span.className = 'log-line-stderr';
    if (entry.stream === 'system') span.className = 'log-line-system';
    span.textContent = entry.text;
    el.logOutput.appendChild(span);
  }
  if (el.autoscrollCheckbox.checked) {
    el.logOutput.scrollTop = el.logOutput.scrollHeight;
  }
}

function appendLogEntry(entry) {
  state.logsCache.push(entry);
  if (el.stderrOnlyCheckbox.checked && entry.stream === 'stdout') return;
  if (el.logOutput.textContent === 'Belum ada output.' || el.logOutput.textContent === 'Menunggu output...' || el.logOutput.textContent === 'Tidak ada pesan error.') {
    el.logOutput.textContent = '';
  }
  const span = document.createElement('span');
  if (entry.stream === 'stderr') span.className = 'log-line-stderr';
  if (entry.stream === 'system') span.className = 'log-line-system';
  span.textContent = entry.text;
  el.logOutput.appendChild(span);
  if (el.autoscrollCheckbox.checked) {
    el.logOutput.scrollTop = el.logOutput.scrollHeight;
  }
}

function renderNextActionBar(snapshot) {
  if (!snapshot?.manifestPath || !['passed', 'failed', 'cancelled'].includes(snapshot.status)) {
    el.nextActionBar.classList.add('hidden');
    return;
  }
  state.lastRunManifestPath = snapshot.manifestPath;
  el.nextActionText.textContent = snapshot.status === 'passed'
    ? 'Tahap selesai! Mau lanjut ke tahap berikutnya dari paket yang sama?'
    : 'Run berhenti di tengah. Klik untuk muat manifest & lanjutkan dari tahap terakhir.';
  el.nextActionBar.classList.remove('hidden');
}

function renderRunSnapshot(snapshot) {
  setGlobalStatus(snapshot.status || 'idle');
  renderWarnings(snapshot.warnings || []);
  renderManifestBanner(snapshot.manifestPath);
  renderSteps(snapshot.steps || []);
  renderResumeBox(snapshot.resumeHint);
  renderNextActionBar(snapshot);

  if (snapshot.status === 'running') {
    startTimer(snapshot.startedAt);
  } else {
    stopTimer();
    el.runTimer.textContent = snapshot.durationMs ? formatDuration(snapshot.durationMs) : '';
  }

  state.logsCache = Array.isArray(snapshot.logs) ? [...snapshot.logs] : [];
  renderLogs();
}

function closeActiveStream() {
  if (state.activeStream) {
    state.activeStream.close();
    state.activeStream = null;
  }
}

function attachRunStream(runId) {
  closeActiveStream();
  state.currentRunId = runId;
  const source = new EventSource(`/api/runs/${encodeURIComponent(runId)}/stream`);
  state.activeStream = source;
  let stepCache = [];

  source.addEventListener('snapshot', (event) => {
    const snapshot = JSON.parse(event.data);
    stepCache = snapshot.steps || [];
    renderRunSnapshot(snapshot);
  });

  source.addEventListener('step-start', (event) => {
    const { index, step } = JSON.parse(event.data);
    stepCache[index] = step;
    renderSteps(stepCache);
  });

  source.addEventListener('step-finish', (event) => {
    const { index, step } = JSON.parse(event.data);
    stepCache[index] = step;
    renderSteps(stepCache);
  });

  source.addEventListener('log', (event) => {
    appendLogEntry(JSON.parse(event.data));
  });

  source.addEventListener('done', (event) => {
    const snapshot = JSON.parse(event.data);
    stepCache = snapshot.steps || [];
    setGlobalStatus(snapshot.status);
    stopTimer();
    el.runTimer.textContent = snapshot.durationMs ? formatDuration(snapshot.durationMs) : '';
    renderSteps(stepCache);
    renderResumeBox(snapshot.resumeHint);
    renderNextActionBar(snapshot);
    closeActiveStream();
    loadHistory();
    refreshManifests();
  });

  source.addEventListener('error', () => {
    if (source.readyState === EventSource.CLOSED) {
      closeActiveStream();
    }
  });
}

async function refreshManifests() {
  const res = await fetch('/api/manifests');
  const data = await res.json();
  renderManifestCards(data.manifests || []);
  return data.manifests || [];
}

async function loadHistory() {
  const res = await fetch('/api/runs');
  const data = await res.json();
  const runs = data.runs || [];
  el.historyCount.textContent = `${runs.length} run`;
  el.historyList.innerHTML = '';
  if (!runs.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'Belum ada run di sesi ini.';
    el.historyList.appendChild(empty);
    return;
  }

  for (const run of runs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `history-item ${run.id === state.currentRunId ? 'active' : ''}`;

    const info = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'history-title';
    title.textContent = `${run.method} → ${run.targetStage}`;
    const sub = document.createElement('div');
    sub.className = 'history-sub';
    sub.textContent = `${run.passedCount}/${run.stepCount} langkah • ${run.startedAt ? new Date(run.startedAt).toLocaleTimeString('id-ID') : ''}`;
    info.append(title, sub);

    const pill = document.createElement('span');
    pill.className = `status-pill status-${run.status}`;
    pill.textContent = STATUS_LABELS[run.status] || run.status;

    btn.append(info, pill);
    btn.addEventListener('click', () => {
      attachRunStream(run.id);
      loadHistory();
    });
    el.historyList.appendChild(btn);
  }
}

async function handlePreview({ silent = false } = {}) {
  if (!silent) showError('');
  if (state.runMode === 'resume' && !el.manifestInput.value.trim()) {
    if (!silent) showError('Pilih file manifest terlebih dahulu untuk melanjutkan paket.');
    return;
  }
  try {
    const res = await fetch('/api/plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(collectPayload()),
    });
    const data = await res.json();
    if (!res.ok) {
      if (!silent) showError(data.error || 'Gagal membuat preview rencana.');
      else showError(data.error || '');
      return;
    }
    showError('');
    const { plan } = data;
    renderWarnings(plan.warnings || []);
    renderManifestBanner(plan.manifestPath);
    renderResumeBox('');
    renderSteps(plan.steps.map((step) => ({
      ...step,
      status: 'pending',
    })));
  } catch (error) {
    if (!silent) showError(error.message);
  }
}

async function handleRun(event) {
  event.preventDefault();
  showError('');
  try {
    const res = await fetch('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(collectPayload()),
    });
    const data = await res.json();
    if (!res.ok) {
      showError(data.error || 'Gagal memulai eksekusi.');
      return;
    }
    el.nextActionBar.classList.add('hidden');
    attachRunStream(data.run.id);
    loadHistory();
  } catch (error) {
    showError(error.message);
  }
}

async function handleStop() {
  if (!state.currentRunId) return;
  try {
    await fetch(`/api/runs/${encodeURIComponent(state.currentRunId)}/stop`, { method: 'POST' });
  } catch (error) {
    showError(error.message);
  }
}

async function handleContinueLastManifest() {
  const targetPath = state.lastRunManifestPath;
  if (!targetPath) return;
  const manifests = await refreshManifests();
  state.runMode = 'resume';
  renderRunMode();
  const matched = manifests.find((item) => item.path === targetPath);
  if (matched) {
    selectManifest(matched);
  } else {
    el.manifestInput.value = targetPath;
    renderFromStages();
    schedulePreview();
  }
  el.nextActionBar.classList.add('hidden');
}

function wireEvents() {
  document.querySelectorAll('.mode-card').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.runMode = btn.dataset.runMode;
      renderRunMode();
    });
  });

  el.methodSelect.addEventListener('change', () => {
    state.method = el.methodSelect.value;
    state.rupBucket = 'all';
    state.selectedRup = null;
    el.selectedRupBanner.classList.add('hidden');
    renderMethodDetails();
    renderStages();
    loadRupCatalog();
    schedulePreview();
  });

  el.rupSearchInput.addEventListener('input', () => {
    loadRupCatalog();
  });

  el.toggleAddRupBtn.addEventListener('click', () => {
    el.addRupForm.classList.toggle('hidden');
  });

  el.cancelRupBtn.addEventListener('click', () => {
    el.addRupForm.classList.add('hidden');
  });

  el.saveRupBtn.addEventListener('click', handleSaveManualRup);

  document.querySelectorAll('.actor-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const target = tab.dataset.actorTab;
      document.querySelectorAll('.actor-tab').forEach((btn) => btn.classList.toggle('active', btn === tab));
      document.querySelectorAll('.actor-pane').forEach((pane) => {
        pane.classList.toggle('hidden', pane.dataset.actorPane !== target);
      });
    });
  });

  document.querySelectorAll('.actor-pane input').forEach((inputNode) => {
    inputNode.addEventListener('input', () => {
      updateActorTabIndicators();
    });
  });

  el.actorProfileSelect.addEventListener('change', () => {
    state.actorProfileId = el.actorProfileSelect.value;
    const matched = state.actorProfiles.find((p) => p.id === state.actorProfileId) || null;
    applyActorProfileToForm(matched);
  });

  el.saveActorProfileBtn.addEventListener('click', handleSaveActorProfile);
  el.deleteActorProfileBtn.addEventListener('click', handleDeleteActorProfile);

  el.stageSelect.addEventListener('change', () => {
    renderPresetChips();
    renderStageDetails();
    renderTimeline();
    renderFromStages();
    schedulePreview();
  });

  el.fromStageSelect.addEventListener('change', () => {
    renderTimeline();
    schedulePreview();
  });

  el.customModeCheckbox.addEventListener('change', () => {
    state.configMode = el.customModeCheckbox.checked ? 'custom' : 'default';
    el.customFields.classList.toggle('hidden', !el.customModeCheckbox.checked);
    schedulePreview();
  });

  el.manifestInput.addEventListener('input', () => {
    const val = el.manifestInput.value.trim();
    const matched = state.manifests.find((item) => item.path === val);
    state.selectedManifest = matched || null;
    document.querySelectorAll('.manifest-card').forEach((card) => {
      card.classList.toggle('active', Boolean(val) && card.dataset.path === val);
    });
    renderStages();
    renderFromStages();
    schedulePreview();
  });

  el.refreshManifestsBtn.addEventListener('click', async () => {
    const manifests = await refreshManifests();
    if (el.manifestInput.value) {
      const matched = manifests.find((item) => item.path === el.manifestInput.value);
      if (matched) selectManifest(matched);
    }
  });

  el.headedCheckbox.addEventListener('change', schedulePreview);
  el.preflightCheckbox.addEventListener('change', schedulePreview);
  el.econtractCombinedCheckbox.addEventListener('change', schedulePreview);
  el.stderrOnlyCheckbox.addEventListener('change', renderLogs);

  el.previewBtn.addEventListener('click', () => handlePreview({ silent: false }));
  el.form.addEventListener('submit', handleRun);
  el.stopBtn.addEventListener('click', handleStop);
  el.continueManifestBtn.addEventListener('click', handleContinueLastManifest);

  el.copyResumeBtn.addEventListener('click', async () => {
    if (!el.resumeCommand.textContent) return;
    await navigator.clipboard.writeText(el.resumeCommand.textContent);
    el.copyResumeBtn.textContent = 'Tersalin!';
    setTimeout(() => {
      el.copyResumeBtn.textContent = 'Salin';
    }, 1500);
  });

  el.copyLogBtn.addEventListener('click', async () => {
    const text = state.logsCache.map((e) => e.text).join('');
    if (!text) return;
    await navigator.clipboard.writeText(text);
    el.copyLogBtn.textContent = 'Tersalin!';
    setTimeout(() => {
      el.copyLogBtn.textContent = 'Salin';
    }, 1500);
  });

  el.clearLogBtn.addEventListener('click', () => {
    state.logsCache = [];
    renderLogs();
  });
}

async function init() {
  wireEvents();
  const res = await fetch('/api/catalog');
  state.catalog = await res.json();
  el.uiModeSelect.value = state.catalog.defaults?.uiMode || 'new';
  el.sessionInput.placeholder = `default: ${state.catalog.defaults?.sessionId || '30'}`;
  renderEnvFiles(state.catalog.envFiles || []);
  renderManifestCards(state.catalog.manifests || []);
  await loadActorProfiles();
  renderPackageTypes();
  renderMethods();
  await loadHistory();
  schedulePreview();

  if (state.catalog.activeRunId) {
    attachRunStream(state.catalog.activeRunId);
  }
}

init().catch((error) => {
  showError(`Gagal memuat katalog UI: ${error.message}`);
});
