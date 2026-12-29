import { TrainingSessionPage } from '../pom/training/training-session.page.js';

/** Join the configured classroom without changing its shared clock. */
export async function joinConfiguredTrainingSession(page, baseUrl, environment = process.env) {
  const sessionId = environment.SPSE_TRAINING_SESSION_ID;
  if (!baseUrl || !sessionId || !environment.SPSE_BASE_URL
    || new URL(baseUrl).origin !== new URL(environment.SPSE_BASE_URL).origin) return;
  if (new URL(page.url()).origin !== new URL(baseUrl).origin) {
    throw new Error('Login mendarat di environment berbeda dari SPSE_BASE_URL.');
  }
  const returnUrl = page.url();
  await new TrainingSessionPage(page).joinNamedSession(sessionId, returnUrl);
  await page.goto(returnUrl, { waitUntil: 'domcontentloaded' });
}
