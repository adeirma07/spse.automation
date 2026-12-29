import { fileURLToPath } from 'url';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const readJsonIfExists = (fileName, fallback = {}) => {
  const fullPath = path.join(__dirname, fileName);
  if (!fs.existsSync(fullPath)) {
    return fallback;
  }
  const content = fs.readFileSync(fullPath, 'utf8');
  if (!content) {
    return fallback;
  }
  return JSON.parse(content);
};

const explicitEnvironmentKeys = new Set(Object.keys(process.env));

if (process.env.SPSE_ENV_FILE) {
  const profilePath = path.resolve(__dirname, '../../../', process.env.SPSE_ENV_FILE);
  const profile = dotenv.parse(fs.readFileSync(profilePath));
  for (const [key, value] of Object.entries(profile)) {
    if (!explicitEnvironmentKeys.has(key)) {
      process.env[key] = value;
      explicitEnvironmentKeys.add(key);
    }
  }
}

dotenv.config({
  path: path.resolve(__dirname, '../../../.env'),
  quiet: true
});

const environmentName = (process.env.ENV || 'SIT').trim().toUpperCase();
if (environmentName === 'PREPRODUCTION') {
  const profilePath = path.resolve(__dirname, '../../../.env.preproduction');
  if (!fs.existsSync(profilePath)) {
    throw new Error('Salin .env.preproduction.example ke .env.preproduction dan isi kredensial.');
  }
  const profile = dotenv.parse(fs.readFileSync(profilePath));
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('SPSE_') && !explicitEnvironmentKeys.has(key)) delete process.env[key];
  }
  // The selected profile replaces root deployment defaults, while explicit shell
  // overrides (RUP/session/manifest) remain available to the existing runners.
  for (const [key, value] of Object.entries(profile)) {
    if (!explicitEnvironmentKeys.has(key)) process.env[key] = value;
  }
}

let env;
if (environmentName === 'PREPRODUCTION') {
  env = readJsonIfExists('env.preproduction.json');
  env.SPSE_PLATFORM.USER = {
    PPK: {
      username: process.env.SPSE_PPK_USERNAME,
      password: process.env.SPSE_PPK_PASSWORD,
    }
  };
} else if (process.env.ENV === 'UAT') {
  env = readJsonIfExists('env.uat.json', {});
} else {
  env = readJsonIfExists('env.sit.json', {});
}
// Explicit runtime override keeps legacy SIT/UAT configuration available.
if (process.env.SPSE_PPK_USERNAME?.trim() && process.env.SPSE_PPK_PASSWORD) {
  env.SPSE_PLATFORM = {
    ...env.SPSE_PLATFORM,
    USER: {
      ...env.SPSE_PLATFORM?.USER,
      PPK: {
        username: process.env.SPSE_PPK_USERNAME.trim(),
        password: process.env.SPSE_PPK_PASSWORD,
      },
    },
  };
}
if (process.env.SPSE_BASE_URL?.trim()) {
  env.SPSE_PLATFORM = {
    ...env.SPSE_PLATFORM,
    BASE_URL: process.env.SPSE_BASE_URL.trim()
  };
}
export { env };
