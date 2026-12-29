import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../../../', import.meta.url));

/** An explicitly configured, actor-specific preproduction session; never a shared fallback. */
export async function restoreConfiguredActorSession(page, username, baseUrl, environment = process.env) {
  if (environment.ENV?.trim().toUpperCase() !== 'PREPRODUCTION') return false;
  if (new URL(baseUrl).hostname !== 'pengadaan-preproduction.eproc.dev') return false;
  const actors = ['PPK', 'PP', 'UKPBJ', 'POKJA_1', 'POKJA_2', 'POKJA_3', 'PROVIDER'];
  const actor = actors.find(key => environment[`SPSE_${key}_USERNAME`] === username);
  const configuredPath = actor && environment[`SPSE_${actor}_STORAGE_STATE`];
  if (!configuredPath) return false;
  const statePath = path.resolve(root, configuredPath);
  if (!fs.existsSync(statePath)) return false;
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
  await page.context().addCookies(state.cookies);
  await page.context().addInitScript(origins => {
    const origin = origins.find(item => item.origin === window.location.origin);
    for (const item of origin?.localStorage || []) window.localStorage.setItem(item.name, item.value);
  }, state.origins || []);
  return true;
}
