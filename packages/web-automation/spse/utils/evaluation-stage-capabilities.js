const STAGE_ALIASES = Object.freeze({
  stage5: 'negotiation',
  flow8: 'negotiation',
  negotiation: 'negotiation',
  stage6: 'winnerSelection',
  flow9: 'winnerSelection',
  winnerSelection: 'winnerSelection',
});

export const EVALUATION_STAGE_REQUIREMENTS = Object.freeze({
  negotiation: Object.freeze([
    'negotiationSave',
  ]),
  winnerSelection: Object.freeze([
    'winnerSubmit',
  ]),
});

const DOCUMENT_PATTERNS = Object.freeze({
  negotiationMinutesUpload: /\b(?:bahn|berita\s+acara\s+hasil\s+negosiasi)\b/i,
  winnerMinutesUpload: /\b(?:bahp|berita\s+acara\s+hasil\s+pemilihan)\b/i,
});

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalizeStageKey(stageKey) {
  const normalized = STAGE_ALIASES[stageKey];
  if (!normalized) {
    throw new Error(`Tahap evaluasi tidak dikenal: ${stageKey}.`);
  }
  return normalized;
}

function normalizeControl(control, index) {
  if (!control || typeof control !== 'object') {
    throw new Error(`Deskriptor kontrol ke-${index + 1} harus berupa object.`);
  }
  const tag = normalizeText(control.tag || control.tagName).toLowerCase();
  const type = normalizeText(control.type).toLowerCase();
  const semanticText = normalizeText([
    control.accessibleName,
    control.label,
    control.ariaLabel,
    control.text,
    control.title,
    control.placeholder,
    control.id,
    control.name,
  ].filter(Boolean).join(' '));
  return {
    index,
    tag,
    type,
    semanticText,
    id: normalizeText(control.id) || null,
    name: normalizeText(control.name) || null,
    href: normalizeText(control.href) || null,
    action: normalizeText(control.action) || null,
    accept: normalizeText(control.accept) || null,
    disabled: control.disabled === true,
    hidden: control.hidden === true,
    visible: control.visible !== false,
  };
}

function isExplicitUploadControl(control, documentPattern) {
  const isFileInput = control.tag === 'input' && control.type === 'file';
  const isUploadTrigger = ['a', 'button'].includes(control.tag)
    && /\b(?:upload|unggah)\b/i.test(control.semanticText);
  return (isFileInput || isUploadTrigger)
    && documentPattern.test(control.semanticText);
}

function matchesCapability(control, capability) {
  if (control.disabled || control.hidden || !control.visible) return false;
  if (capability === 'negotiationSave') {
    return ['button', 'input'].includes(control.tag)
      && /(?:^|\s)simpan(?:\s|$)/i.test(control.semanticText);
  }
  if (capability === 'winnerSubmit') {
    return ['button', 'input'].includes(control.tag)
      && /(?:^|\s)submit(?:\s|$)/i.test(control.semanticText);
  }
  return isExplicitUploadControl(control, DOCUMENT_PATTERNS[capability]);
}

function summarizeControl(control) {
  return {
    tag: control.tag,
    type: control.type || null,
    semanticText: control.semanticText,
    id: control.id,
    name: control.name,
    href: control.href,
    action: control.action,
    accept: control.accept,
    disabled: control.disabled,
    hidden: control.hidden,
    visible: control.visible,
  };
}

/**
 * Mengklasifikasikan kemampuan Tahap 5/6 hanya dari kontrol interaktif yang
 * mempunyai label semantik eksplisit. Teks penjelasan halaman, script upload
 * generik, atau enctype multipart tidak dianggap sebagai kemampuan upload.
 */
export function inspectEvaluationStageCapabilities(stageKey, controls) {
  const stage = normalizeStageKey(stageKey);
  if (!Array.isArray(controls)) {
    throw new Error('Deskriptor kontrol evaluasi harus berupa array.');
  }
  const normalizedControls = controls.map(normalizeControl);
  const requiredCapabilities = EVALUATION_STAGE_REQUIREMENTS[stage];
  const capabilities = Object.fromEntries(
    requiredCapabilities.map((capability) => {
      const matches = normalizedControls
        .filter((control) => matchesCapability(control, capability))
        .map(summarizeControl);
      return [capability, {
        available: matches.length > 0,
        controls: matches,
      }];
    })
  );
  return {
    stage,
    inspectedControlCount: normalizedControls.length,
    requiredCapabilities: [...requiredCapabilities],
    capabilities,
    missingCapabilities: requiredCapabilities.filter(
      (capability) => !capabilities[capability].available
    ),
  };
}

export class EvaluationStageCapabilityUnavailableError extends Error {
  constructor(evidence) {
    const missing = Array.isArray(evidence?.missingCapabilities)
      ? evidence.missingCapabilities
      : [];
    super(
      `Kapabilitas UI ${evidence?.stage || 'evaluasi'} belum tersedia: `
      + `${missing.join(', ') || 'evidence tidak valid'}.`
    );
    this.name = 'EvaluationStageCapabilityUnavailableError';
    this.code = 'EVALUATION_STAGE_CAPABILITY_UNAVAILABLE';
    this.stage = evidence?.stage || null;
    this.missingCapabilities = [...missing];
    this.evidence = evidence;
  }
}

export function assertEvaluationStageCapabilities(evidence) {
  if (!evidence || typeof evidence !== 'object'
    || !Array.isArray(evidence.missingCapabilities)) {
    throw new Error('Evidence kapabilitas tahap evaluasi tidak valid.');
  }
  if (evidence.missingCapabilities.length > 0) {
    throw new EvaluationStageCapabilityUnavailableError(evidence);
  }
  return true;
}
