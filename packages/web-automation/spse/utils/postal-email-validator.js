import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import {
  readPackageManifest,
  updatePackageManifest,
} from './package-manifest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webAutomationRoot = path.resolve(__dirname, '../..');

export const DEFAULT_POSTAL_SERVER_URL =
  'https://mailwebserver.gtp-lkpp.teleport.sh/org/gtp/servers/mail-server';
export const DEFAULT_POSTAL_STORAGE_STATE = 'spse/.auth/postal.json';

const TERMINAL_FAILED_STATUSES = new Set([
  'HARDFAIL',
  'SOFTFAIL',
  'BOUNCED',
  'FAILED',
  'HELD',
]);

const STAGE_ORDER = Object.freeze([
  'flow1',
  'flow2',
  'flow3',
  'flow4',
  'flow5',
  'flow6',
  'flow7',
  'flow8',
  'flow9',
  'flow10',
  'flow11',
  'flow12',
  'flow13',
]);

const MONTH_INDEX = Object.freeze({
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
});

function indexForStatus(status = '') {
  if (/^FLOW13/i.test(status)) return STAGE_ORDER.indexOf('flow13');
  if (/^FLOW12/i.test(status)) return STAGE_ORDER.indexOf('flow12');
  if (/^FLOW11/i.test(status)) return STAGE_ORDER.indexOf('flow11');
  if (/^FLOW10/i.test(status)) return STAGE_ORDER.indexOf('flow10');
  if (/^FLOW9/i.test(status)) return STAGE_ORDER.indexOf('flow9');
  if (/^FLOW8/i.test(status)) return STAGE_ORDER.indexOf('flow8');
  if (/^FLOW7/i.test(status)) return STAGE_ORDER.indexOf('flow7');
  if (/^FLOW6/i.test(status)) return STAGE_ORDER.indexOf('flow6');
  if (/^FLOW5/i.test(status)) return STAGE_ORDER.indexOf('flow5');
  if (status === 'ACCEPTED_BY_PROVIDER') return STAGE_ORDER.indexOf('flow4');
  if (status === 'PP_APPROVED' || status === 'POKJA_APPROVED') {
    return STAGE_ORDER.indexOf('flow3');
  }
  if (status === 'SENT_TO_POKJA' || /^POKJA_[12]_APPROVED$/.test(status)) {
    return STAGE_ORDER.indexOf('flow2');
  }
  if (status === 'SENT_TO_UKPBJ' || status === 'SENT_TO_PROCUREMENT_OFFICER') {
    return STAGE_ORDER.indexOf('flow1');
  }
  return -1;
}

function highestCompletedStageIndex(manifest) {
  let maxIndex = indexForStatus(manifest?.status || '');
  if (manifest?.procurementPackageId || manifest?.packageId) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow1'));
  }
  if (
    manifest?.assignedRole === 'Kepala UKPBJ'
    && (manifest?.flow2CompletedAt || manifest?.pokjaApprovalCompletedAt)
  ) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow2'));
  }
  if (manifest?.ppPreparationCompletedAt || manifest?.flow3CompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow3'));
  }
  if (manifest?.acceptedByProviderAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow4'));
  }
  if (manifest?.flow6CompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow6'));
  }
  if (
    manifest?.flow7ProofTime
    || manifest?.flow7ConfirmedAt
    || manifest?.flow7VmsResult
  ) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow7'));
  }
  if (manifest?.flow8CompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow8'));
  }
  if (manifest?.flow9CompletedAt || manifest?.flow9WinnerCompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow9'));
  }
  if (manifest?.flow10SppbjNumber || manifest?.flow10CompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow10'));
  }
  if (manifest?.flow11InvitationSentAt || manifest?.flow11ContractNumber) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow11'));
  }
  if (manifest?.flow12SskkCompletedAt || manifest?.econtractSskk) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow12'));
  }
  if (manifest?.flow13SppCompletedAt) {
    maxIndex = Math.max(maxIndex, STAGE_ORDER.indexOf('flow13'));
  }
  return maxIndex;
}

/**
 * Mengembalikan apakah validasi email Postal diaktifkan melalui env.
 */
export function isPostalEmailValidationEnabled(environment = process.env) {
  return String(environment?.SPSE_EMAIL_VALIDATION || '').trim().toLowerCase() === 'true';
}

/**
 * Menyelesaikan konfigurasi koneksi Postal (via Chrome CDP atau storageState).
 */
export function resolvePostalConnectionOptions(environment = process.env) {
  const serverUrl = (
    environment?.SPSE_POSTAL_SERVER_URL?.trim()
    || DEFAULT_POSTAL_SERVER_URL
  ).replace(/\/+$/, '');
  const explicitStorageState = environment?.SPSE_POSTAL_STORAGE_STATE?.trim() || null;
  const explicitCdpUrl = environment?.SPSE_POSTAL_CDP_URL?.trim() || null;
  const defaultStoragePath = path.resolve(webAutomationRoot, DEFAULT_POSTAL_STORAGE_STATE);

  let storageStatePath = null;
  let cdpUrl = null;
  if (explicitStorageState) {
    storageStatePath = path.isAbsolute(explicitStorageState)
      ? explicitStorageState
      : path.resolve(webAutomationRoot, explicitStorageState);
  } else if (explicitCdpUrl) {
    cdpUrl = explicitCdpUrl;
  } else if (fs.existsSync(defaultStoragePath)) {
    storageStatePath = defaultStoragePath;
  } else {
    cdpUrl = 'http://127.0.0.1:9222';
  }
  const waitTimeoutMs = Number.parseInt(
    environment?.SPSE_POSTAL_WAIT_TIMEOUT_MS || '45000',
    10
  );
  const pollIntervalMs = Number.parseInt(
    environment?.SPSE_POSTAL_POLL_INTERVAL_MS || '4000',
    10
  );
  const maxPages = Number.parseInt(
    environment?.SPSE_POSTAL_MAX_PAGES || '10',
    10
  );

  return {
    serverUrl,
    storageStatePath,
    cdpUrl,
    waitTimeoutMs: Number.isFinite(waitTimeoutMs) && waitTimeoutMs > 0 ? waitTimeoutMs : 45000,
    pollIntervalMs: Number.isFinite(pollIntervalMs) && pollIntervalMs > 0 ? pollIntervalMs : 4000,
    maxPages: Number.isFinite(maxPages) && maxPages > 0 ? maxPages : 10,
  };
}

/**
 * Menyelesaikan alamat email penerima aktor Non-Tender dari manifest dan env.
 */
export function resolveNonTenderActorEmails(
  manifest,
  environment = process.env,
  fallbackPpkUsername = null
) {
  const isPpRoute = Boolean(
    manifest?.selectionOfficerType === 'PP'
    || manifest?.assignedRole === 'Pejabat Pengadaan'
    || environment?.SPSE_OAP_PP_E2E === 'true'
    || environment?.SPSE_ASSIGN_TO_PP === 'true'
  );
  const isPengadaanLangsung = manifest?.metodePemilihan === 'Pengadaan Langsung';
  const isArahanPresiden = Boolean(manifest?.isArahanPresiden);

  return {
    isPpRoute,
    isPengadaanLangsung,
    isArahanPresiden,
    ppkEmail: (
      environment?.SPSE_PPK_USERNAME
      || environment?.SPSE_FLOW10_PPK_USERNAME
      || fallbackPpkUsername
      || ''
    ).trim(),
    ukpbjEmail: (environment?.SPSE_UKPBJ_USERNAME || '').trim(),
    pokjaEmail: (environment?.SPSE_POKJA_1_USERNAME || '').trim(),
    ppEmail: (environment?.SPSE_PP_USERNAME || '').trim(),
    providerEmail: (environment?.SPSE_PROVIDER_USERNAME || '').trim(),
  };
}

const NON_TENDER_EMAIL_RULES = [
  {
    id: 'flow1_delegation_pp',
    stage: 'flow1',
    label: 'Pengumuman Delegasi ke Pejabat Pengadaan',
    recipientKey: 'ppEmail',
    appliesTo: ctx => ctx.isPpRoute,
    subjectPattern: () => /^\(LPSE\)\s*Pengumuman Delegasi PP/i,
  },
  {
    id: 'flow1_delegation_ukpbj',
    stage: 'flow1',
    label: 'Pengumuman Delegasi ke Kepala UKPBJ',
    recipientKey: 'ukpbjEmail',
    appliesTo: ctx => !ctx.isPpRoute,
    subjectPattern: () => /^\(LPSE\)\s*Pengumuman Delegasi\s+(?:Kepala\s+)?UKPBJ/i,
  },
  {
    id: 'flow2_delegation_pokja',
    stage: 'flow2',
    label: 'Pengumuman Delegasi ke Pokja Pemilihan',
    recipientKey: 'pokjaEmail',
    appliesTo: ctx => !ctx.isPpRoute,
    subjectPattern: () => /^\(LPSE\)\s*Pengumuman Delegasi Pokja/i,
  },
  {
    id: 'flow3_reviu_dpp_undangan',
    stage: 'flow3',
    label: 'Undangan Reviu DPP kepada PPK',
    recipientKey: 'ppkEmail',
    appliesTo: () => true,
    subjectPattern: () => /^\(LPSE\)\s*Undangan Reviu DPP/i,
  },
  {
    id: 'flow3_reviu_dpp_ba',
    stage: 'flow3',
    label: 'Notifikasi BA Hasil Reviu DPP kepada PPK',
    recipientKey: 'ppkEmail',
    appliesTo: () => true,
    subjectPattern: () => /^\(LPSE\)\s*Notifikasi BA Hasil Reviu DPP/i,
  },
  {
    id: 'flow3_provider_invitation',
    stage: 'flow3',
    label: 'Undangan Pemilihan Non-Tender kepada Penyedia',
    recipientKey: 'providerEmail',
    appliesTo: () => true,
    subjectPattern: ctx => (
      ctx.isPengadaanLangsung
        ? /^(?:\(LPSE\)\s*)?Undangan Pengadaan Langsung(?:\s*-|$)/i
        : ctx.isArahanPresiden
          ? /^(?:\(LPSE\)\s*)?Undangan Penunjukan Langsung\s+Arahan Presiden(?:\s*-|$)/i
          : /^(?:\(LPSE\)\s*)?Undangan Penunjukan Langsung(?:\s*-|$)/i
    ),
  },
  {
    id: 'flow7_proof_invitation',
    stage: 'flow7',
    label: 'Pemberitahuan Pembuktian Kualifikasi kepada Penyedia',
    recipientKey: 'providerEmail',
    appliesTo: () => true,
    subjectPattern: () => /^\(LPSE\)\s*(?:Pemberitahuan|Undangan)\s+Pembuktian Kualifikasi/i,
  },
  {
    id: 'flow11_contract_invitation',
    stage: 'flow11',
    label: 'Undangan Kontrak kepada Penyedia',
    recipientKey: 'providerEmail',
    appliesTo: () => true,
    subjectPattern: () => /^\(LPSE\)\s*Undangan Kontrak/i,
  },
];

/**
 * Menyusun daftar ekspektasi email Postal untuk paket Non-Tender berdasarkan
 * metode, jalur aktor (PP vs UKPBJ–Pokja), dan tahapan yang telah dicapai.
 */
export function buildExpectedNonTenderEmails(
  manifest,
  {
    environment = process.env,
    stages = null,
    fallbackPpkUsername = null,
  } = {}
) {
  if (!manifest?.procurementPackageId && !manifest?.packageId) {
    throw new Error('Manifest wajib memuat procurementPackageId atau packageId untuk validasi email.');
  }

  const actorEmails = resolveNonTenderActorEmails(
    manifest,
    environment,
    fallbackPpkUsername
  );
  const ctx = {
    ...actorEmails,
    procurementPackageId: manifest.procurementPackageId || manifest.packageId,
  };
  const requestedStages = Array.isArray(stages) && stages.length > 0
    ? new Set(stages.map(item => String(item).trim().toLowerCase()))
    : null;
  const completedIdx = highestCompletedStageIndex(manifest);

  const expectations = [];
  for (const rule of NON_TENDER_EMAIL_RULES) {
    if (!rule.appliesTo(ctx)) continue;
    if (requestedStages) {
      if (!requestedStages.has(rule.stage)) continue;
    } else if (STAGE_ORDER.indexOf(rule.stage) > completedIdx) {
      continue;
    }

    const recipient = actorEmails[rule.recipientKey];
    if (!recipient) {
      throw new Error(
        `Alamat email penerima (${rule.recipientKey}) belum tersedia untuk validasi ${rule.id}.`
      );
    }

    expectations.push({
      id: rule.id,
      stage: rule.stage,
      label: rule.label,
      recipient,
      subjectPattern: rule.subjectPattern(ctx),
    });
  }

  return expectations;
}

/**
 * Mem-parsing teks timestamp Postal (contoh: "November 13, 2026 10:44" atau ISO)
 * menjadi epoch milliseconds (UTC) untuk pemangkasan pagination.
 */
export function parsePostalTimestampMs(rawText, nowMs = Date.now()) {
  const normalized = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!normalized) return null;

  if (/^\d{4}-\d{2}-\d{2}T/.test(normalized)) {
    const parsedIso = Date.parse(normalized);
    return Number.isFinite(parsedIso) ? parsedIso : null;
  }

  const monthMatch = normalized.match(
    /\b([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})(?:\s+(?:at\s+)?(\d{1,2}):(\d{2}))?\b/i
  );
  if (monthMatch) {
    const month = MONTH_INDEX[monthMatch[1].toLowerCase()];
    if (month !== undefined) {
      const day = Number.parseInt(monthMatch[2], 10);
      const year = Number.parseInt(monthMatch[3], 10);
      const hour = monthMatch[4] ? Number.parseInt(monthMatch[4], 10) : 0;
      const minute = monthMatch[5] ? Number.parseInt(monthMatch[5], 10) : 0;
      return Date.UTC(year, month, day, hour, minute, 0, 0);
    }
  }

  if (/less than a minute ago/i.test(normalized)) return nowMs;
  const relMatch = normalized.match(
    /(?:about\s+)?(\d+)\s+(minute|minutes|hour|hours|day|days)\s+ago/i
  );
  if (relMatch) {
    const qty = Number.parseInt(relMatch[1], 10);
    const unit = relMatch[2].toLowerCase();
    const factor = unit.startsWith('minute')
      ? 60_000
      : unit.startsWith('hour')
        ? 3_600_000
        : 86_400_000;
    return nowMs - qty * factor;
  }

  return null;
}

/**
 * Memastikan body HTML / plain-text email memuat identitas paket yang benar.
 */
export function doesPostalBodyMatchPackage(bodyHtml, manifest) {
  const raw = String(bodyHtml || '');
  const decoded = raw
    .replace(/&amp;/gi, '&')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const candidates = [
    manifest?.procurementPackageId,
    manifest?.packageId,
  ]
    .filter(Boolean)
    .map(value => String(value).trim().toLowerCase());

  const lowerRaw = raw.toLowerCase();
  const lowerDecoded = decoded.toLowerCase();
  const matchedId = candidates.find(
    id => lowerRaw.includes(id) || lowerDecoded.includes(id)
  );
  const packageName = String(manifest?.packageName || '').trim().toLowerCase();
  const matchedName = Boolean(packageName) && lowerDecoded.includes(packageName);

  return {
    matched: Boolean(matchedId),
    matchedId: matchedId ? matchedId.toUpperCase() : null,
    matchedName,
    excerpt: decoded.slice(0, 280),
  };
}

function resolveCutoffTimestampMs(manifest, lookbackMinutes = 15) {
  if (!manifest?.createdAt) return null;
  const createdMs = Date.parse(manifest.createdAt);
  if (!Number.isFinite(createdMs)) return null;
  return createdMs - lookbackMinutes * 60_000;
}

function assertPostalPageAuthenticated(page, targetUrl) {
  const url = page.url();
  const parsed = new URL(url);
  if (!url.startsWith(new URL(targetUrl).origin)) {
    throw new Error(
      `Akses Postal dialihkan ke host autentikasi (${parsed.origin}); `
      + 'pastikan Chrome profil reza eproc atau storageState sudah login Teleport.'
    );
  }
  if (parsed.pathname.startsWith('/login')) {
    throw new Error(
      `Akses Postal dialihkan ke halaman login Postal (${parsed.pathname}); `
      + 'jalankan "npm run auth:postal" dan selesaikan login Teleport serta Postal sampai halaman Outgoing Messages terbuka.'
    );
  }
}

async function readPostalOutgoingRows(page) {
  const rows = await page.evaluate(() => {
    const anchors = Array.from(document.querySelectorAll('a[href*="/messages/"]'));
    const seen = new Set();
    const items = [];

    for (const anchor of anchors) {
      const href = anchor.getAttribute('href') || '';
      const idMatch = href.match(/\/messages\/(\d+)(?:$|[?#])/);
      if (!idMatch) continue;
      const id = idMatch[1];
      if (seen.has(id)) continue;
      seen.add(id);

      const container = anchor.closest('li, tr, [class*="message"]')
        || anchor.parentElement?.parentElement
        || anchor.parentElement;
      const rowText = (container?.innerText || anchor.innerText || '')
        .replace(/\s+/g, ' ')
        .trim();
      const timeEl = container?.querySelector('time');
      const timestampText = (
        timeEl?.getAttribute('datetime')
        || timeEl?.getAttribute('title')
        || timeEl?.textContent
        || rowText
      );
      const statusMatch = rowText.match(
        /\b(SENT|HARDFAIL|SOFTFAIL|BOUNCED|FAILED|HELD|QUEUED|PENDING)\b/
      );
      const toMatch = rowText.match(/\bTo\s+([^\s]+@[^\s]+)/i);
      const fromMatch = rowText.match(/\bFrom\s+([^\s]+@[^\s]+)/i);

      items.push({
        id,
        href,
        subject: (anchor.innerText || '').replace(/\s+/g, ' ').trim(),
        to: toMatch ? toMatch[1] : null,
        from: fromMatch ? fromMatch[1] : null,
        status: statusMatch ? statusMatch[1].toUpperCase() : null,
        timestampText,
        rowText,
      });
    }

    return items;
  });

  const hasNextPage = await page.evaluate(() => Boolean(
    document.querySelector('a[rel="next"], .pagination a[href*="page="]')
  ));

  return {
    rows: rows.map(row => ({
      ...row,
      timestampMs: parsePostalTimestampMs(row.timestampText),
    })),
    hasNextPage,
  };
}

async function fetchPostalMessageHtml(page, serverUrl, messageId) {
  const candidates = [
    `${serverUrl}/messages/${messageId}/html_raw`,
    `${serverUrl}/messages/${messageId}/plain`,
  ];
  return page.evaluate(async (urls) => {
    let lastStatus = null;
    for (const url of urls) {
      const response = await fetch(url, { credentials: 'include' });
      if (response.ok) {
        return response.text();
      }
      lastStatus = response.status;
    }
    throw new Error(`HTTP ${lastStatus} saat membaca ${urls[0]}`);
  }, candidates);
}

/**
 * Memverifikasi seluruh ekspektasi email pada tab Postal yang sudah terbuka.
 */
export async function verifyPostalOutgoingWithPage(
  postalPage,
  manifest,
  expectations,
  options = {}
) {
  const {
    serverUrl = DEFAULT_POSTAL_SERVER_URL,
    waitTimeoutMs = 45000,
    pollIntervalMs = 4000,
    maxPages = 10,
    lookbackMinutes = 15,
  } = options;

  if (!Array.isArray(expectations) || expectations.length === 0) {
    return {
      verifiedAt: new Date().toISOString(),
      serverUrl,
      results: [],
      allMatched: true,
    };
  }

  const cutoffMs = resolveCutoffTimestampMs(manifest, lookbackMinutes);
  const pending = new Map(expectations.map(item => [item.id, item]));
  const matched = new Map();
  const checkedBodyIds = new Set();
  const htmlCache = new Map();
  const deadline = Date.now() + waitTimeoutMs;

  while (pending.size > 0) {
    const byRecipient = new Map();
    for (const item of pending.values()) {
      const list = byRecipient.get(item.recipient) || [];
      list.push(item);
      byRecipient.set(item.recipient, list);
    }

    for (const [recipient, recipientExpectations] of byRecipient.entries()) {
      for (let pageNum = 1; pageNum <= maxPages; pageNum++) {
        const listUrl = `${serverUrl}/messages/outgoing?query=${encodeURIComponent(`to: ${recipient}`)}&page=${pageNum}`;
        await postalPage.goto(listUrl, { waitUntil: 'domcontentloaded' });
        assertPostalPageAuthenticated(postalPage, serverUrl);
        await postalPage.waitForTimeout(300);

        const bodyText = await postalPage.locator('body').innerText().catch(() => '');
        if (/Sign in|Teleport/i.test(bodyText) && !/Outgoing Messages/i.test(bodyText)) {
          throw new Error(
            'Halaman Postal menampilkan prompt autentikasi Teleport; silakan login Teleport pada Chrome terlebih dahulu.'
          );
        }

        const {
          rows,
          hasNextPage,
        } = await readPostalOutgoingRows(postalPage);
        if (rows.length === 0) break;

        let reachedCutoff = false;
        for (const row of rows) {
          if (cutoffMs !== null && row.timestampMs !== null && row.timestampMs < cutoffMs) {
            reachedCutoff = true;
            continue;
          }

          const matchingExpectations = recipientExpectations.filter(
            exp => pending.has(exp.id) && exp.subjectPattern.test(row.subject)
          );
          if (matchingExpectations.length === 0) continue;

          if (!htmlCache.has(row.id)) {
            if (!checkedBodyIds.has(row.id) || htmlCache.get(row.id) === undefined) {
              const html = await fetchPostalMessageHtml(postalPage, serverUrl, row.id);
              checkedBodyIds.add(row.id);
              htmlCache.set(row.id, html);
            }
          }

          const bodyCheck = doesPostalBodyMatchPackage(htmlCache.get(row.id), manifest);
          if (!bodyCheck.matched) continue;

          if (TERMINAL_FAILED_STATUSES.has(row.status)) {
            throw new Error(
              `Pengiriman email Postal #${row.id} (${row.subject}) berstatus gagal: ${row.status}.`
            );
          }

          if (row.status !== 'SENT') continue;

          for (const exp of matchingExpectations) {
            matched.set(exp.id, {
              id: exp.id,
              stage: exp.stage,
              label: exp.label,
              recipient,
              messageId: row.id,
              messageUrl: `${serverUrl}/messages/${row.id}/html`,
              subject: row.subject,
              from: row.from,
              status: row.status,
              timestampText: row.timestampText,
              matchedId: bodyCheck.matchedId,
              matchedName: bodyCheck.matchedName,
            });
            pending.delete(exp.id);
          }
        }

        const stillOpenForRecipient = recipientExpectations.some(exp => pending.has(exp.id));
        if (!stillOpenForRecipient || reachedCutoff || !hasNextPage) break;
      }
    }

    if (pending.size === 0 || Date.now() >= deadline) break;
    await postalPage.waitForTimeout(pollIntervalMs);
  }

  const missing = Array.from(pending.values()).map(item => ({
    id: item.id,
    stage: item.stage,
    label: item.label,
    recipient: item.recipient,
    subjectPattern: String(item.subjectPattern),
  }));

  return {
    verifiedAt: new Date().toISOString(),
    serverUrl,
    procurementPackageId: manifest.procurementPackageId || manifest.packageId,
    results: expectations.map(item => matched.get(item.id)).filter(Boolean),
    missing,
    allMatched: missing.length === 0,
  };
}

function readDevToolsActivePortWsUrl(environment = process.env) {
  const candidates = [
    environment?.SPSE_POSTAL_DEVTOOLS_PORT_FILE?.trim(),
    path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'Google',
      'Chrome',
      'DevToolsActivePort'
    ),
    path.join(os.homedir(), '.config', 'google-chrome', 'DevToolsActivePort'),
  ].filter(Boolean);

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    const lines = fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(Boolean);
    if (lines.length >= 2 && /^\d+$/.test(lines[0]) && lines[1].startsWith('/')) {
      return `ws://127.0.0.1:${lines[0]}${lines[1]}`;
    }
  }
  return null;
}

async function connectToChromeCdp(targetCdpUrl, environment = process.env) {
  try {
    return await chromium.connectOverCDP(targetCdpUrl);
  } catch (err) {
    if (!/^https?:\/\//i.test(targetCdpUrl)) {
      throw err;
    }
    const wsUrl = readDevToolsActivePortWsUrl(environment);
    if (!wsUrl) {
      throw err;
    }
    return chromium.connectOverCDP(wsUrl);
  }
}

/**
 * Menjalankan validasi email Postal untuk manifest Non-Tender melalui Chrome CDP
 * (profil aktif yang sudah login Teleport) atau file storageState Playwright.
 */
export async function verifyNonTenderPostalEmails({
  manifest,
  manifestPath = null,
  environment = process.env,
  stages = null,
  fallbackPpkUsername = null,
  cdpUrl = undefined,
  storageStatePath = undefined,
  serverUrl = undefined,
  waitTimeoutMs = undefined,
  pollIntervalMs = undefined,
  maxPages = undefined,
} = {}) {
  const resolvedManifest = manifest || readPackageManifest(manifestPath);
  const conn = resolvePostalConnectionOptions(environment);
  const targetServerUrl = (serverUrl || conn.serverUrl).replace(/\/+$/, '');
  const targetCdpUrl = cdpUrl === undefined ? conn.cdpUrl : cdpUrl;
  const targetStorageState = storageStatePath === undefined
    ? conn.storageStatePath
    : storageStatePath;

  const expectations = buildExpectedNonTenderEmails(resolvedManifest, {
    environment,
    stages,
    fallbackPpkUsername,
  });

  if (expectations.length === 0) {
    return {
      verifiedAt: new Date().toISOString(),
      serverUrl: targetServerUrl,
      procurementPackageId:
        resolvedManifest.procurementPackageId || resolvedManifest.packageId,
      results: [],
      missing: [],
      allMatched: true,
    };
  }

  let browser = null;
  let launchedBrowser = false;
  let tempContext = null;
  let postalPage = null;

  const canFallbackAllToMailnesia = (
    environment.SPSE_MAILNESIA_FALLBACK !== 'false'
    && expectations.every(item => /@mailnesia\.com$/i.test(item.recipient || ''))
  );

  try {
    let summary = null;
    try {
      if (targetStorageState) {
        if (!fs.existsSync(targetStorageState)) {
          throw new Error(`File storageState Postal tidak ditemukan: ${targetStorageState}`);
        }
        browser = await chromium.launch({ headless: true });
        launchedBrowser = true;
        tempContext = await browser.newContext({
          ignoreHTTPSErrors: true,
          storageState: targetStorageState,
        });
        postalPage = await tempContext.newPage();
      } else if (targetCdpUrl) {
        try {
          browser = await connectToChromeCdp(targetCdpUrl, environment);
        } catch (err) {
          throw new Error(
            `Gagal menghubungkan Chrome DevTools CDP pada ${targetCdpUrl}: ${err.message}. `
            + 'Jika Chrome memunculkan prompt "Allow remote debugging?" silakan klik Allow, '
            + 'atau jalankan "npm run auth:postal" untuk menyimpan sesi Teleport ke spse/.auth/postal.json.'
          );
        }
        const existingContext = browser.contexts()[0];
        if (!existingContext) {
          throw new Error('Browser Chrome CDP tidak memiliki context aktif.');
        }
        postalPage = await existingContext.newPage();
      } else {
        throw new Error(
          'Konfigurasi akses Postal belum tersedia. Set SPSE_POSTAL_CDP_URL atau SPSE_POSTAL_STORAGE_STATE.'
        );
      }

      summary = await verifyPostalOutgoingWithPage(
        postalPage,
        resolvedManifest,
        expectations,
        {
          serverUrl: targetServerUrl,
          waitTimeoutMs: waitTimeoutMs ?? conn.waitTimeoutMs,
          pollIntervalMs: pollIntervalMs ?? conn.pollIntervalMs,
          maxPages: maxPages ?? conn.maxPages,
        }
      );
    } catch (postalErr) {
      if (!canFallbackAllToMailnesia) {
        throw postalErr;
      }
      const { verifyNonTenderMailnesiaEmails } = await import('./mailnesia-email-validator.js');
      summary = await verifyNonTenderMailnesiaEmails({
        manifest: resolvedManifest,
        expectations,
        environment,
        timeoutMs: 15000,
        pollIntervalMs: 2000,
      });
    }

    if (summary.missing.length > 0 && environment.SPSE_MAILNESIA_FALLBACK !== 'false') {
      const missingIds = new Set(summary.missing.map(item => item.id));
      const mailnesiaCandidates = expectations.filter(
        item => missingIds.has(item.id) && /@mailnesia\.com$/i.test(item.recipient || '')
      );
      if (mailnesiaCandidates.length > 0) {
        const { verifyNonTenderMailnesiaEmails } = await import('./mailnesia-email-validator.js');
        const mailnesiaSummary = await verifyNonTenderMailnesiaEmails({
          manifest: resolvedManifest,
          expectations: mailnesiaCandidates,
          environment,
          timeoutMs: 10000,
          pollIntervalMs: 2000,
        });
        const newlyMatchedIds = new Set(mailnesiaSummary.results.map(item => item.id));
        summary.results.push(...mailnesiaSummary.results);
        summary.missing = summary.missing.filter(item => !newlyMatchedIds.has(item.id));
        summary.matchedCount = summary.results.length;
        summary.allMatched = summary.missing.length === 0;
      }
    }

    if (manifestPath) {
      const current = readPackageManifest(manifestPath);
      const previousById = new Map(
        (current.postalEmailValidation?.results || []).map(item => [item.id, item])
      );
      for (const item of summary.results) {
        previousById.set(item.id, item);
      }
      updatePackageManifest(manifestPath, {
        postalEmailValidation: {
          serverUrl: targetServerUrl,
          lastVerifiedAt: summary.verifiedAt,
          allMatched: summary.allMatched,
          results: Array.from(previousById.values()),
          missing: summary.missing,
        },
      });
    }

    return summary;
  } finally {
    await postalPage?.close().catch(() => null);
    await tempContext?.close().catch(() => null);
    if (launchedBrowser) {
      await browser?.close().catch(() => null);
    }
  }
}

/**
 * Hook opsional per-tahap: hanya berjalan jika SPSE_EMAIL_VALIDATION=true.
 */
export async function runOptionalPostalEmailValidation({
  manifestPath,
  stages,
  testInfo = null,
  fallbackPpkUsername = null,
  environment = process.env,
} = {}) {
  if (!isPostalEmailValidationEnabled(environment)) return null;
  const preferMailnesia = environment.ENV?.trim().toUpperCase() === 'PREPRODUCTION'
    || environment.SPSE_EMAIL_SOURCE?.trim().toLowerCase() === 'mailnesia';
  let summary;
  if (preferMailnesia) {
    const { verifyNonTenderMailnesiaEmails } = await import('./mailnesia-email-validator.js');
    summary = await verifyNonTenderMailnesiaEmails({
      manifestPath,
      stages,
      fallbackPpkUsername,
      environment,
    });
    if (!summary.allMatched && environment.SPSE_POSTAL_FALLBACK === 'true') {
      summary = await verifyNonTenderPostalEmails({
        manifestPath,
        stages,
        fallbackPpkUsername,
        environment,
      });
    }
  } else {
    summary = await verifyNonTenderPostalEmails({
      manifestPath,
      stages,
      fallbackPpkUsername,
      environment,
    });
  }
  if (testInfo) {
    await testInfo.attach(`postal-email-${(stages || ['all']).join('-')}`, {
      body: Buffer.from(JSON.stringify(summary, null, 2)),
      contentType: 'application/json',
    });
  }
  if (!summary.allMatched) {
    const missingDesc = summary.missing
      .map(item => `${item.id} -> ${item.recipient} (${item.subjectPattern})`)
      .join('; ');
    throw new Error(`Validasi email Postal gagal: ${missingDesc}`);
  }
  return summary;
}
