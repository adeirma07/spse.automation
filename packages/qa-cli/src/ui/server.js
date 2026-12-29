import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  getSpseCatalog,
  normalizeOverrides,
  parseCustomEnvText,
  buildExecutionPlan,
} from '../data/spse-flows.js';
import {
  SpsePlanRunner,
  listAvailableManifests,
  listEnvFiles,
} from '../utils/spse-runner.js';
import {
  listRupCatalog,
  saveRupEntry,
  deleteRupEntry,
} from '../utils/rup-catalog.js';
import {
  listActorProfiles,
  getRawActorProfile,
  saveActorProfile,
  deleteActorProfile,
  buildActorEnvOverrides,
  sanitizeEnvForPreview,
} from '../utils/actor-profiles.js';

const uiDir = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(uiDir, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const MAX_BODY_BYTES = 128 * 1024;
const MAX_STORED_RUNS = 20;

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        reject(new Error('Ukuran request melebihi batas.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Format JSON tidak valid.'));
      }
    });
    request.on('error', reject);
  });
}

function buildPlanFromPayload(payload, repoRoot) {
  const runMode = payload.runMode === 'resume' ? 'resume' : 'new';
  const isCustom = payload.configMode === 'custom';
  const manifestPath = runMode === 'resume'
    ? String(payload.manifestPath || '').trim()
    : '';
  const fromStage = runMode === 'resume'
    ? String(payload.fromStage || '').trim()
    : '';

  if (runMode === 'resume' && !manifestPath) {
    throw new Error('Pilih file manifest terlebih dahulu untuk melanjutkan paket.');
  }

  const customEnv = isCustom && payload.customEnvText
    ? parseCustomEnvText(payload.customEnvText)
    : {};

  const savedProfile = payload.actorProfileId
    ? getRawActorProfile(repoRoot, String(payload.actorProfileId).trim())
    : null;
  const actorEnv = (isCustom || savedProfile)
    ? buildActorEnvOverrides({
      profileActors: savedProfile?.actors || {},
      inlineActors: isCustom ? (payload.actors || {}) : {},
      packageType: payload.packageType,
    })
    : {};

  const overrides = (isCustom || manifestPath || savedProfile)
    ? normalizeOverrides({
      packageType: payload.packageType,
      method: payload.method,
      providerName: isCustom ? payload.providerName : '',
      hpsValue: isCustom ? payload.hpsValue : '',
      rupId: isCustom ? payload.rupId : '',
      rupSatker: isCustom ? payload.rupSatker : '',
      rupJenisPengadaan: isCustom ? payload.rupJenisPengadaan : '',
      packageName: isCustom ? payload.packageName : '',
      envFile: isCustom ? payload.envFile : '',
      sessionId: isCustom ? payload.sessionId : '',
      manifestPath,
      econtractCombined: isCustom && Boolean(payload.econtractCombined),
      customEnv: {
        ...actorEnv,
        ...customEnv,
      },
    })
    : {};

  const uiMode = isCustom && payload.uiMode
    ? payload.uiMode
    : (process.env.SPSE_UI_MODE || 'new');

  return buildExecutionPlan({
    packageType: payload.packageType,
    method: payload.method,
    stageValue: payload.targetStage,
    fromStage,
    uiMode,
    headed: Boolean(payload.headed),
    preflight: Boolean(payload.preflight),
    overrides,
    manifestPath,
    sessionId: isCustom ? (payload.sessionId || '') : '',
    repoRoot,
  });
}

function writeSseEvent(response, eventName, data) {
  response.write(`event: ${eventName}\n`);
  response.write(`data: ${JSON.stringify(data)}\n\n`);
}

function serveStaticFile(response, requestPath) {
  const normalized = requestPath === '/' ? 'index.html' : requestPath.replace(/^\/+/, '');
  if (normalized.includes('..')) {
    sendJson(response, 403, { error: 'Forbidden' });
    return;
  }
  const filePath = path.join(publicDir, normalized);
  if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    sendJson(response, 404, { error: 'Not found' });
    return;
  }
  const ext = path.extname(filePath);
  response.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(response);
}

export function createSpseUiServer({
  repoRoot,
  runnerFactory = (plan, opts) => new SpsePlanRunner(plan, opts),
} = {}) {
  if (!repoRoot) {
    throw new Error('repoRoot wajib diberikan ke createSpseUiServer.');
  }

  const runs = new Map();
  let activeRunId = null;

  function pruneOldRuns() {
    if (runs.size <= MAX_STORED_RUNS) return;
    const ordered = [...runs.values()]
      .filter((entry) => entry.runner.state.id !== activeRunId)
      .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
    while (runs.size > MAX_STORED_RUNS && ordered.length > 0) {
      const oldest = ordered.shift();
      runs.delete(oldest.runner.id);
    }
  }

  function listRunSummaries() {
    return [...runs.values()]
      .map((entry) => {
        const snap = entry.runner.getSnapshot();
        return {
          id: snap.id,
          status: snap.status,
          packageType: snap.packageType,
          method: snap.method,
          targetStage: snap.targetStage,
          targetStageName: snap.targetStageName,
          startedAt: snap.startedAt,
          finishedAt: snap.finishedAt,
          durationMs: snap.durationMs,
          stepCount: snap.steps.length,
          passedCount: snap.steps.filter((s) => s.status === 'passed').length,
          manifestPath: snap.manifestPath,
        };
      })
      .sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''));
  }

  const server = http.createServer(async (request, response) => {
    const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
    const pathname = requestUrl.pathname;
    const method = request.method || 'GET';

    try {
      if (method === 'GET' && pathname === '/api/catalog') {
        sendJson(response, 200, {
          ...getSpseCatalog(),
          envFiles: listEnvFiles(repoRoot),
          manifests: listAvailableManifests(repoRoot, 20),
          activeRunId,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/manifests') {
        sendJson(response, 200, { manifests: listAvailableManifests(repoRoot, 30) });
        return;
      }

      if (method === 'GET' && pathname === '/api/rups') {
        const result = listRupCatalog(repoRoot, {
          method: requestUrl.searchParams.get('method') || '',
          packageType: requestUrl.searchParams.get('packageType') || '',
          bucket: requestUrl.searchParams.get('bucket') || 'all',
          query: requestUrl.searchParams.get('q') || '',
        });
        sendJson(response, 200, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/rups') {
        const payload = await readJsonBody(request);
        const entry = saveRupEntry(repoRoot, payload);
        sendJson(response, 201, { entry });
        return;
      }

      const rupDeleteMatch = pathname.match(/^\/api\/rups\/(\d{4,16})$/);
      if (method === 'DELETE' && rupDeleteMatch) {
        const methodGroup = requestUrl.searchParams.get('methodGroup') || '';
        const deleted = deleteRupEntry(repoRoot, rupDeleteMatch[1], methodGroup);
        sendJson(response, deleted ? 200 : 404, { deleted });
        return;
      }

      if (method === 'GET' && pathname === '/api/actor-profiles') {
        sendJson(response, 200, { profiles: listActorProfiles(repoRoot) });
        return;
      }

      if (method === 'POST' && pathname === '/api/actor-profiles') {
        const payload = await readJsonBody(request);
        const profile = saveActorProfile(repoRoot, payload);
        sendJson(response, 201, { profile });
        return;
      }

      const profileDeleteMatch = pathname.match(/^\/api\/actor-profiles\/([a-zA-Z0-9_-]+)$/);
      if (method === 'DELETE' && profileDeleteMatch) {
        const deleted = deleteActorProfile(repoRoot, profileDeleteMatch[1]);
        sendJson(response, deleted ? 200 : 404, { deleted });
        return;
      }

      if (method === 'POST' && pathname === '/api/plan') {
        const payload = await readJsonBody(request);
        const plan = buildPlanFromPayload(payload, repoRoot);
        const safePlan = {
          ...plan,
          env: sanitizeEnvForPreview(plan.env),
          steps: plan.steps.map((step) => ({
            ...step,
            env: sanitizeEnvForPreview(step.env),
          })),
        };
        sendJson(response, 200, { plan: safePlan });
        return;
      }

      if (method === 'GET' && pathname === '/api/runs') {
        sendJson(response, 200, {
          activeRunId,
          runs: listRunSummaries(),
        });
        return;
      }

      if (method === 'POST' && pathname === '/api/runs') {
        if (activeRunId) {
          const active = runs.get(activeRunId);
          if (active && active.runner.state.status === 'running') {
            sendJson(response, 409, {
              error: 'Masih ada eksekusi yang sedang berjalan. Hentikan terlebih dahulu sebelum memulai run baru.',
              activeRunId,
            });
            return;
          }
          activeRunId = null;
        }

        const payload = await readJsonBody(request);
        const plan = buildPlanFromPayload(payload, repoRoot);
        const runner = runnerFactory(plan, {
          repoRoot,
          captureLogs: true,
          stdioMode: 'pipe',
        });
        const clients = new Set();

        const entry = {
          runner,
          clients,
          createdAt: new Date().toISOString(),
        };
        runs.set(runner.id, entry);
        activeRunId = runner.id;
        pruneOldRuns();

        const broadcast = (eventName, data) => {
          for (const client of clients) {
            try {
              writeSseEvent(client, eventName, data);
            } catch {
              clients.delete(client);
            }
          }
        };

        runner.on('step-start', (data) => broadcast('step-start', data));
        runner.on('step-finish', (data) => broadcast('step-finish', data));
        runner.on('log', (data) => broadcast('log', data));
        runner.on('done', (snapshot) => {
          if (activeRunId === runner.id) {
            activeRunId = null;
          }
          broadcast('done', snapshot);
          for (const client of clients) {
            try {
              client.end();
            } catch {
              // Abaikan error saat menutup koneksi SSE
            }
          }
          clients.clear();
        });

        // Jalankan async agar response POST langsung kembali dengan run ID
        runner.run().catch(() => {
          if (activeRunId === runner.id) {
            activeRunId = null;
          }
        });

        sendJson(response, 201, { run: runner.getSnapshot() });
        return;
      }

      const runMatch = pathname.match(/^\/api\/runs\/([a-zA-Z0-9_-]+)(\/(stream|stop))?$/);
      if (runMatch) {
        const runId = runMatch[1];
        const subAction = runMatch[3] || '';
        const entry = runs.get(runId);
        if (!entry) {
          sendJson(response, 404, { error: 'Run tidak ditemukan.' });
          return;
        }

        if (method === 'GET' && !subAction) {
          sendJson(response, 200, { run: entry.runner.getSnapshot() });
          return;
        }

        if (method === 'POST' && subAction === 'stop') {
          const stopped = entry.runner.stop();
          sendJson(response, 200, {
            stopped,
            status: entry.runner.state.status,
          });
          return;
        }

        if (method === 'GET' && subAction === 'stream') {
          response.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
          });
          const snapshot = entry.runner.getSnapshot();
          writeSseEvent(response, 'snapshot', snapshot);
          if (['passed', 'failed', 'cancelled'].includes(snapshot.status)) {
            writeSseEvent(response, 'done', snapshot);
            response.end();
            return;
          }
          entry.clients.add(response);
          const heartbeat = setInterval(() => {
            try {
              response.write(': ping\n\n');
            } catch {
              clearInterval(heartbeat);
              entry.clients.delete(response);
            }
          }, 15000);
          request.on('close', () => {
            clearInterval(heartbeat);
            entry.clients.delete(response);
          });
          return;
        }
      }

      if (method === 'GET') {
        serveStaticFile(response, pathname);
        return;
      }

      sendJson(response, 404, { error: 'Endpoint tidak ditemukan.' });
    } catch (error) {
      sendJson(response, 400, { error: error.message || 'Permintaan tidak dapat diproses.' });
    }
  });

  return server;
}
