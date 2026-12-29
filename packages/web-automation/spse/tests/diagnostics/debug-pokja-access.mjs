import { writeDiagnostic, writeDiagnosticError } from '../../utils/diagnostic-output.js';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { chromium } from '@playwright/test';
import { PokjaLoginPage } from '../../pom/auth/pokja-login.page.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  writeDiagnostic('Logging in as Pokja 1...');
  const pokjaLogin = new PokjaLoginPage(page);
  const activePage = await pokjaLogin.login({
    username: process.env.SPSE_POKJA_1_USERNAME,
    password: process.env.SPSE_POKJA_1_PASSWORD,
  }, 'https://pengadaan.eproc.dev/spse/login');

  writeDiagnostic('Logged in as Pokja 1. Current URL:', activePage.url());

  // Test 1: with legacy=true
  const urlLegacy = 'https://pengadaan.eproc.dev/spse/nontender/01M312F0C4BRJHRHB7GETB57QZ/edit?legacy=true';
  writeDiagnostic('Testing GET', urlLegacy);
  let res = await activePage.goto(urlLegacy);
  writeDiagnostic('Status with legacy=true:', res.status());
  let text = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 200);
  writeDiagnostic('Body:', text);

  // Test 2: direct nontender view
  const urlView = 'https://pengadaan.eproc.dev/spse/nontender/01M312F0C4BRJHRHB7GETB57QZ';
  writeDiagnostic('Testing GET', urlView);
  res = await activePage.goto(urlView);
  writeDiagnostic('Status view:', res.status());
  text = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 200);
  writeDiagnostic('Body:', text);

  // Test 3: paketnontender edit (packageId)
  const urlPaket = 'https://pengadaan.eproc.dev/spse/paketnontender/01M312F09F12EDWRZW34WN78MV/edit?step=3&legacy=true';
  writeDiagnostic('Testing GET', urlPaket);
  res = await activePage.goto(urlPaket);
  writeDiagnostic('Status paketnontender:', res.status());
  text = (await activePage.locator('body').innerText()).replace(/\s+/g, ' ').trim().slice(0, 200);
  writeDiagnostic('Body:', text);

  await browser.close();
})().catch(writeDiagnosticError);
