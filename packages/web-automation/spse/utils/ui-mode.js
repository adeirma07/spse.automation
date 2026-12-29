export const SPSE_UI_MODES = Object.freeze({
  LEGACY: 'legacy',
  NEW: 'new',
});

export function resolveSpseUiMode(value = process.env.SPSE_UI_MODE) {
  const mode = (value || SPSE_UI_MODES.LEGACY).trim().toLowerCase();
  if (!Object.values(SPSE_UI_MODES).includes(mode)) {
    throw new Error(`SPSE_UI_MODE tidak valid: ${value}. Gunakan legacy atau new.`);
  }
  return mode;
}

export function usesNewSpseUi(value = process.env.SPSE_UI_MODE) {
  return resolveSpseUiMode(value) === SPSE_UI_MODES.NEW;
}

/** Preproduction currently uses the legacy SPSE shell with the newer “Masuk” entry button. */
export function usesMasukLoginEntry(environment = process.env) {
  return usesNewSpseUi(environment.SPSE_UI_MODE)
    || environment.ENV?.trim().toUpperCase() === 'PREPRODUCTION';
}
