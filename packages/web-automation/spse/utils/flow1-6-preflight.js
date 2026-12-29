import { isNamedTrainingSession } from './training-session-id.js';
import fs from 'node:fs';
import { createHealthGoodsDirectAppointmentData } from '../fixtures/data/non-tender.data.js';
import { createFlow5Data } from '../fixtures/data/flow5.data.js';
import { createFlow6Data } from '../fixtures/data/flow6.data.js';

const PRIVATE_SESSION_MINIMUM = 30;
const PRIVATE_SESSION_MAXIMUM = 39;

function required(value, label, errors) {
  if (typeof value !== 'string' || !value.trim()) {
    errors.push(`${label} belum dikonfigurasi.`);
  }
}

function collectPaths(value, paths = []) {
  if (typeof value === 'string' && /\.(?:pdf|zip)$/i.test(value)) {
    paths.push(value);
  } else if (Array.isArray(value)) {
    value.forEach((item) => collectPaths(item, paths));
  } else if (value && typeof value === 'object') {
    Object.values(value).forEach((item) => collectPaths(item, paths));
  }
  return paths;
}

function validateFiles(files, errors) {
  for (const file of new Set(files)) {
    if (!fs.existsSync(file)) {
      errors.push(`File tidak ditemukan: ${file}`);
    } else if (!fs.statSync(file).isFile()) {
      errors.push(`Path upload bukan file: ${file}`);
    } else {
      fs.accessSync(file, fs.constants.R_OK);
    }
  }
}

export function parsePrivateSession(value) {
  if (isNamedTrainingSession(value)) return value;
  const session = Number(value);
  if (!Number.isInteger(session)
    || session < PRIVATE_SESSION_MINIMUM
    || session > PRIVATE_SESSION_MAXIMUM) {
    throw new Error('Nomor sesi CLI harus berupa bilangan bulat 30 sampai 39.');
  }
  return session;
}

export function buildSessionEnvironment(session) {
  const normalized = parsePrivateSession(session);
  return {
    SPSE_TRAINING_SESSION_ID: isNamedTrainingSession(normalized) ? normalized : '',
    SPSE_FLOW3_SESSION_NUMBER: isNamedTrainingSession(normalized)
      ? ''
      : String(normalized),
    SPSE_FLOW4_SESSION_NUMBER: String(normalized),
    SPSE_FLOW5_SESSION_NUMBER: String(normalized),
    SPSE_FLOW6_SESSION_NUMBER: String(normalized),
  };
}

export async function runFlowPreflight({
  from,
  to,
  environment,
  baseUrl,
  ppk,
  session,
  fetchImpl = globalThis.fetch,
}) {
  const errors = [];
  const checks = [];
  let parsedUrl;
  try {
    parsedUrl = new URL(baseUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
      throw new Error('protokol harus HTTP/HTTPS');
    }
  } catch (error) {
    errors.push(`SPSE base URL tidak valid: ${error.message}`);
  }

  if (from <= 1 && to >= 1) {
    required(ppk?.username, 'Username PPK', errors);
    required(ppk?.password, 'Password PPK', errors);
  }
  if (from <= 2 && to >= 2) {
    required(environment.SPSE_UKPBJ_USERNAME, 'SPSE_UKPBJ_USERNAME', errors);
    required(environment.SPSE_UKPBJ_PASSWORD, 'SPSE_UKPBJ_PASSWORD', errors);
  }
  if (from <= 3 && to >= 3) {
    for (let member = 1; member <= 3; member++) {
      required(
        environment[`SPSE_POKJA_${member}_USERNAME`],
        `SPSE_POKJA_${member}_USERNAME`,
        errors
      );
      required(
        environment[`SPSE_POKJA_${member}_PASSWORD`],
        `SPSE_POKJA_${member}_PASSWORD`,
        errors
      );
    }
  }
  if (to >= 4) {
    required(
      environment.SPSE_PROVIDER_USERNAME
        || environment.SPSE_SIT_USER_VENDOR,
      'SPSE_PROVIDER_USERNAME',
      errors
    );
    required(
      environment.SPSE_PROVIDER_PASSWORD
        || environment.SPSE_SIT_PASS_VENDOR,
      'SPSE_PROVIDER_PASSWORD',
      errors
    );
    try {
      parsePrivateSession(session);
    } catch (error) {
      errors.push(error.message);
    }
  }

  const files = [];
  try {
    if (from <= 1 && to >= 1) {
      files.push(...collectPaths(createHealthGoodsDirectAppointmentData()));
    }
    if (from <= 5 && to >= 5) {
      files.push(...collectPaths(createFlow5Data({}, environment)));
    }
    if (from <= 6 && to >= 6) {
      files.push(...collectPaths(createFlow6Data({}, environment)));
    }
    validateFiles(files, errors);
  } catch (error) {
    errors.push(`Data scenario tidak valid: ${error.message}`);
  }

  if (parsedUrl && errors.length === 0) {
    try {
      const response = await fetchImpl(parsedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });
      if (response.status >= 500) {
        errors.push(`SPSE base URL merespons HTTP ${response.status}.`);
      } else {
        checks.push(`Base URL dapat diakses (HTTP ${response.status})`);
      }
    } catch (error) {
      errors.push(`SPSE base URL tidak dapat diakses: ${error.message}`);
    }
  }

  if (errors.length > 0) {
    throw new Error(`Preflight gagal:\n- ${errors.join('\n- ')}`);
  }
  checks.push('Kredensial aktor untuk flow terpilih tersedia');
  checks.push(`${new Set(files).size} file upload dapat dibaca`);
  if (to >= 4) checks.push(isNamedTrainingSession(session)
    ? `Sesi pelatihan ${session} valid`
    : `Sesi privat #${session} berada dalam rentang 30-39`);
  return checks;
}
