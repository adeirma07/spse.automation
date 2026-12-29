export function shouldFallback(status) {
  return [502, 503, 504].includes(status);
}

export async function selectPackageHost(page, scenario, loginAtHost) {
  const route = new URL('rencana', scenario.baseUrl);
  if (scenario.uiMode === 'legacy') route.searchParams.set('legacy', 'true');
  const response = await page.goto(route.href, { waitUntil: 'domcontentloaded' });
  const status = response?.status();
  if (shouldFallback(status)) {
    const fallback = new URL(scenario.creationFallbackUrl);
    const activePage = await loginAtHost(page, scenario.creationFallbackUrl);
    if (new URL(activePage.url()).origin !== fallback.origin) {
      throw new Error('Login fallback tidak kembali ke host pembuatan paket yang diizinkan.');
    }
    const fallbackRoute = new URL('/spse/rencana', fallback.origin);
    if (scenario.uiMode === 'legacy') fallbackRoute.searchParams.set('legacy', 'true');
    const fallbackResponse = await activePage.goto(fallbackRoute.href);
    if (!fallbackResponse?.ok()) throw new Error(`RUP fallback HTTP ${fallbackResponse?.status()}; belum ada paket dibuat.`);
    return {
      page: activePage,
      baseUrl: `${fallback.origin}/spse/`,
      fallbackFromStatus: status
    };
  }
  if (!response?.ok()) throw new Error(`RUP stg-2 HTTP ${status}; belum ada paket dibuat.`);
  return {
    page,
    baseUrl: scenario.baseUrl,
    fallbackFromStatus: null
  };
}
