import {
  buildExpectedNonTenderEmails,
  doesPostalBodyMatchPackage,
} from './postal-email-validator.js';
import {
  readPackageManifest,
  updatePackageManifest,
} from './package-manifest.js';

const DEFAULT_MAILNESIA_BASE_URL = 'https://mailnesia.com';
const DEFAULT_CUTOFF_LOOKBACK_MINUTES = 15;

function decodeHtmlEntities(input = '') {
  return String(input)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—');
}

function stripTags(input = '') {
  return decodeHtmlEntities(String(input).replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mem-parse timestamp `<time datetime="2026-11-13 16:27:07+00:00">` pada halaman Mailnesia. */
export function parseMailnesiaTimestampMs(raw = '') {
  const text = String(raw).trim();
  if (!text) return null;
  const isoCandidate = text.includes('T')
    ? text
    : text.replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');
  const ms = Date.parse(isoCandidate);
  return Number.isFinite(ms) ? ms : null;
}

/** Mengekstrak daftar pesan dari HTML tabel mailbox Mailnesia. */
export function parseMailnesiaListHtml(html = '') {
  const rows = [];
  const rowPattern = /<tr\s+id="(\d+)"[^>]*class="[^"]*emailheader[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const match of String(html).matchAll(rowPattern)) {
    const [, messageId, inner] = match;
    const datetimeMatch = inner.match(/<time\s+datetime="([^"]+)"/i);
    const cellMatches = [...inner.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
    if (cellMatches.length < 4) continue;
    rows.push({
      messageId,
      receivedAt: datetimeMatch?.[1] || '',
      timestampMs: parseMailnesiaTimestampMs(datetimeMatch?.[1] || ''),
      from: stripTags(cellMatches[1][1]),
      to: stripTags(cellMatches[2][1]).toLowerCase(),
      subject: stripTags(cellMatches[3][1]),
    });
  }
  return rows;
}

/** Mengekstrak isi HTML pesan tunggal Mailnesia (div `#text_html_<id>` atau `.body`). */
export function extractMailnesiaBodyHtml(html = '', messageId = '') {
  const source = String(html);
  if (messageId) {
    const idMarker = `id="text_html_${messageId}"`;
    const idx = source.indexOf(idMarker);
    if (idx !== -1) {
      const start = source.indexOf('>', idx);
      const end = source.indexOf('<div id="text_plain_', start);
      if (start !== -1) {
        return end !== -1 ? source.slice(start + 1, end) : source.slice(start + 1);
      }
    }
  }
  const bodyIdx = source.indexOf('<div class="emails">');
  return bodyIdx !== -1 ? source.slice(bodyIdx) : source;
}

export function resolveMailnesiaLocalpart(email = '') {
  const match = String(email).trim().toLowerCase().match(/^([^@]+)@mailnesia\.com$/);
  return match ? match[1] : null;
}

function resolveCutoffMs(manifest, lookbackMinutes = DEFAULT_CUTOFF_LOOKBACK_MINUTES) {
  const anchorMs = Date.parse(manifest?.createdAt || '') || Date.now();
  return anchorMs - (lookbackMinutes * 60 * 1000);
}

async function fetchText(url, fetchImpl = fetch) {
  const response = await fetchImpl(url, {
    headers: {
      accept: 'text/html,application/xhtml+xml',
      'user-agent': 'spse-qa-email-validator/1.0',
    },
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} saat mengambil ${url}`);
  }
  return response.text();
}

/**
 * Memverifikasi ekspektasi email Non-Tender via inbox publik Mailnesia (`@mailnesia.com`).
 */
export async function verifyNonTenderMailnesiaEmails({
  manifest = null,
  manifestPath = null,
  stages = null,
  environment = process.env,
  fallbackPpkUsername = null,
  expectations: explicitExpectations = null,
  baseUrl = DEFAULT_MAILNESIA_BASE_URL,
  timeoutMs = 30000,
  pollIntervalMs = 3000,
  fetchImpl = fetch,
} = {}) {
  const resolvedManifest = manifest || readPackageManifest(manifestPath);
  const targetExpectations = explicitExpectations || buildExpectedNonTenderEmails(
    resolvedManifest,
    {
      environment,
      stages,
      fallbackPpkUsername,
    }
  );

  const mailnesiaExpectations = targetExpectations.filter(
    item => Boolean(resolveMailnesiaLocalpart(item.recipient))
  );
  const nonMailnesiaExpectations = targetExpectations.filter(
    item => !resolveMailnesiaLocalpart(item.recipient)
  );

  const cutoffMs = resolveCutoffMs(resolvedManifest);
  const matchedById = new Map();
  const listCache = new Map();
  const bodyCache = new Map();
  const deadline = Date.now() + timeoutMs;

  while (true) {
    const pending = mailnesiaExpectations.filter(item => !matchedById.has(item.id));
    if (pending.length === 0) break;

    const neededMailboxes = [...new Set(
      pending.map(item => resolveMailnesiaLocalpart(item.recipient)).filter(Boolean)
    )];

    listCache.clear();
    for (const mailbox of neededMailboxes) {
      const listUrl = `${baseUrl.replace(/\/$/, '')}/mailbox/${encodeURIComponent(mailbox)}`;
      const listHtml = await fetchText(listUrl, fetchImpl);
      listCache.set(mailbox, parseMailnesiaListHtml(listHtml));
    }

    for (const item of pending) {
      const mailbox = resolveMailnesiaLocalpart(item.recipient);
      const rows = listCache.get(mailbox) || [];
      const candidates = rows.filter((row) => {
        if (row.timestampMs != null && row.timestampMs < cutoffMs) return false;
        return item.subjectPattern.test(row.subject);
      });

      for (const candidate of candidates) {
        const cacheKey = `${mailbox}:${candidate.messageId}`;
        if (!bodyCache.has(cacheKey)) {
          const messageUrl = `${baseUrl.replace(/\/$/, '')}/mailbox/${encodeURIComponent(mailbox)}/${candidate.messageId}`;
          const pageHtml = await fetchText(messageUrl, fetchImpl);
          bodyCache.set(cacheKey, {
            url: messageUrl,
            bodyHtml: extractMailnesiaBodyHtml(pageHtml, candidate.messageId),
          });
        }
        const { url: messageUrl, bodyHtml } = bodyCache.get(cacheKey);
        const bodyMatch = doesPostalBodyMatchPackage(bodyHtml, resolvedManifest);
        if (!bodyMatch.matched) continue;

        matchedById.set(item.id, {
          id: item.id,
          stage: item.stage,
          label: item.label,
          recipient: item.recipient,
          subject: candidate.subject,
          from: candidate.from,
          status: 'RECEIVED',
          source: 'mailnesia',
          sentAtRaw: candidate.receivedAt,
          messageId: candidate.messageId,
          url: messageUrl,
          matchedBy: {
            id: bodyMatch.matchedId,
            name: bodyMatch.matchedName,
          },
        });
        break;
      }
    }

    if (matchedById.size === mailnesiaExpectations.length || Date.now() >= deadline) {
      break;
    }
    await new Promise(resolve => setTimeout(resolve, pollIntervalMs));
  }

  const results = mailnesiaExpectations
    .map(item => matchedById.get(item.id))
    .filter(Boolean);
  const missing = [
    ...mailnesiaExpectations
      .filter(item => !matchedById.has(item.id))
      .map(item => ({
        id: item.id,
        stage: item.stage,
        label: item.label,
        recipient: item.recipient,
        subjectPattern: String(item.subjectPattern),
      })),
    ...nonMailnesiaExpectations.map(item => ({
      id: item.id,
      stage: item.stage,
      label: item.label,
      recipient: item.recipient,
      subjectPattern: String(item.subjectPattern),
    })),
  ];

  const summary = {
    source: 'mailnesia',
    serverUrl: baseUrl,
    verifiedAt: new Date().toISOString(),
    allMatched: missing.length === 0,
    expectedCount: targetExpectations.length,
    matchedCount: results.length,
    results,
    missing,
  };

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
        serverUrl: current.postalEmailValidation?.serverUrl || baseUrl,
        lastVerifiedAt: summary.verifiedAt,
        allMatched: summary.allMatched,
        results: Array.from(previousById.values()),
        missing: summary.missing,
      },
    });
  }

  return summary;
}
