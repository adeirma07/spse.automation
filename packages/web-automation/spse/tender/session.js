import { expect } from '@playwright/test';
import { LoginPage } from '../pom/auth/login.page.js';
import { UkpbjLoginPage } from '../pom/auth/ukpbj-login.page.js';
import { PokjaLoginPage } from '../pom/auth/pokja-login.page.js';
import { ProviderLoginPage } from '../pom/auth/provider-login.page.js';
import { createTenderWorkflowData, TENDER_SCENARIO } from '../fixtures/data/tender-workflow.data.js';
import { accountFor } from './workflow.js';
import { assertTenderActiveProfile } from './scenario-context.js';

export const TENDER_URL = TENDER_SCENARIO.baseUrl;

export function preserveTenderActorLanding(currentUrl, loginUrl, uiMode) {
  const current = new URL(currentUrl);
  return uiMode === 'new' && current.origin === new URL(loginUrl).origin
    && /^\/spse\/(?:home|paket(?:nontender)?)(?:\/|$)/.test(current.pathname);
}

export async function loginTenderAtHost(page, actor, loginUrl = TENDER_URL) {
  const credentials = accountFor(actor);
  const data = createTenderWorkflowData();
  const entry = new URL(loginUrl);
  if (data.uiMode === 'legacy') entry.searchParams.set('legacy', 'true');
  const resolvedLoginUrl = entry.href;
  let activePage = page;
  if (actor === 'ppk') {
    activePage = await new LoginPage(page).login(credentials.username, credentials.password, resolvedLoginUrl, {
      organization: data.organization,
      workUnit: data.workUnit,
      role: 'PPK',
    });
  } else if (actor === 'kuppbj') {
    const login = new UkpbjLoginPage(page);
    await login.login(credentials.username, credentials.password, resolvedLoginUrl);
    activePage = login.page;
  } else if (/^provider[123]?$/.test(actor)) {
    const displayName = data.providerAccounts?.find(provider => provider.actor === actor)?.displayName
      || (actor === 'provider' ? data.providerName : null)
      || '*';
    const login = new ProviderLoginPage(page);
    activePage = await login.login({
      ...credentials,
      displayName
    }, resolvedLoginUrl);
    if (displayName === '*') {
      const provider = data.providerAccounts?.find(item => item.actor === actor);
      if (provider) provider.displayName = login.providerDisplayName;
    }
  } else if (/^pokja[123]$/.test(actor)) {
    activePage = await new PokjaLoginPage(page).login(credentials, resolvedLoginUrl, 1, {
      organization: data.organization,
      workUnit: data.workUnit,
    });
  } else {
    throw new Error(`Role Tender tidak didukung: ${actor}`);
  }
  // Keep the selected profile's origin after SSO.
  const providerActor = /^provider[123]?$/.test(actor);
  const landing = new URL(providerActor ? '/spse/home' : data.uiMode === 'new' ? '/spse/paket' : '/spse/', loginUrl);
  if (data.uiMode === 'legacy') landing.searchParams.set('legacy', 'true');
  const verifiedLegacyPokja = /^pokja[123]$/.test(actor)
    && new URL(activePage.url()).origin === new URL(loginUrl).origin
    && new URL(activePage.url()).pathname === process.env.SPSE_TENDER_LOGIN_VERIFICATION_PATH;
  if (!verifiedLegacyPokja && !preserveTenderActorLanding(activePage.url(), loginUrl, data.uiMode)) {
    await activePage.goto(landing.href, { waitUntil: 'domcontentloaded' });
  }
  const landingText = await activePage.locator('body').innerText().catch(() => '');
  if (/Kami Sedang Istirahat Sebentar|layanan kami saat ini tidak dapat diakses|pemeliharaan singkat/i.test(landingText)) {
    throw new Error('Host SPSE QA sedang menampilkan halaman maintenance; login dan mutasi dihentikan.');
  }
  const targetLogin = activePage.getByRole('link', {
    name: 'LOGIN',
    exact: true
  });
  if (await targetLogin.isVisible()) {
    await targetLogin.click();
    await activePage.waitForLoadState('domcontentloaded');
  }
  if (!providerActor && new URL(activePage.url()).pathname === '/spse/home') {
    await activePage.goto(new URL('/spse/paket', loginUrl).href, { waitUntil: 'domcontentloaded' });
  }
  await expect.poll(() => new URL(activePage.url()).origin).toBe(new URL(loginUrl).origin);
  await expect(activePage.getByRole('link', { name: /DAFTAR PAKET|PAKET BARU/i }).first()).toBeVisible({ timeout: 15000 });
  if (actor === 'ppk' || /^pokja[123]$/.test(actor)) {
    const activeHeader = [...await activePage.locator('header, [role="banner"], a[href*="access-management"]').allInnerTexts(),
      ...await activePage.locator('header [title], [role="banner"] [title]').evaluateAll(elements => elements.map(element => element.title))].join(' ');
    assertTenderActiveProfile(activeHeader, actor, data);
  }
  const rolePattern = /^provider[123]?$/.test(actor) ? /Penyedia/i
    : actor === 'kuppbj' ? /Kepala UKPBJ|KUPPBJ/i
      : actor === 'ppk' ? /PPK/i : /POKJA/i;
  const roleLink = activePage.locator('a[href*="access-management"]').first();
  if (await roleLink.count()) {
    await expect(roleLink).toContainText(rolePattern);
  } else {
    // The React shell shows the active persona in the profile header instead
    // of the legacy access-management link.
    await expect(activePage.locator('body')).toContainText(rolePattern);
  }
  return activePage;
}

export async function loginTenderActor(page, actor) {
  const scenario = createTenderWorkflowData();
  const loginUrl = actor === 'kuppbj'
    ? scenario.kuppbjLoginUrl
    : scenario.actorLoginUrl || scenario.baseUrl;
  try {
    return await loginTenderAtHost(page, actor, loginUrl);
  } catch (error) {
    // Only retry an unreachable initial stg-2 navigation, not rejected credentials.
    const initialNavigationTimedOut = loginUrl === scenario.baseUrl
      && error.name === 'TimeoutError'
      && error.message.includes('page.goto:')
      && error.message.includes(scenario.baseUrl);
    if (!initialNavigationTimedOut) throw error;
    return loginTenderAtHost(page, actor, scenario.creationFallbackUrl);
  }
}
