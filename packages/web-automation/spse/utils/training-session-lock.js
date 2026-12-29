import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function processIsAlive(pid, kill = process.kill) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function readLock(lockPath) {
  try {
    return JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  } catch {
    return null;
  }
}

function lockFileName(baseUrl, sessionNumber) {
  const environment = new URL(baseUrl).host.replace(/[^a-z0-9.-]/gi, '_');
  return `${environment}-session-${sessionNumber}.lock.json`;
}

export function acquireTrainingSessionLock({
  lockDir,
  baseUrl,
  sessionNumber,
  manifestPath,
  pid = process.pid,
  now = () => new Date(),
  kill = process.kill,
}) {
  fs.mkdirSync(lockDir, { recursive: true, });
  const lockPath = path.join(
    lockDir,
    lockFileName(baseUrl, sessionNumber)
  );
  const token = crypto.randomUUID();
  const metadata = {
    token,
    pid,
    sessionNumber,
    baseUrl,
    manifestPath,
    startedAt: now().toISOString(),
  };

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const descriptor = fs.openSync(lockPath, 'wx', 0o600);
      try {
        fs.writeFileSync(descriptor, `${JSON.stringify(metadata, null, 2)}\n`);
      } finally {
        fs.closeSync(descriptor);
      }
      return Object.freeze({
        lockPath,
        token,
        metadata,
      });
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      const existing = readLock(lockPath);
      if (existing && processIsAlive(existing.pid, kill)) {
        throw new Error(
          `Sesi #${sessionNumber} sedang dipakai PID ${existing.pid} sejak `
          + `${existing.startedAt || 'waktu tidak diketahui'} untuk manifest `
          + `${existing.manifestPath || '-'}. Pilih sesi privat lain.`
        );
      }
      fs.unlinkSync(lockPath);
    }
  }
  throw new Error(`Lock Sesi #${sessionNumber} tidak dapat diperoleh.`);
}

export function releaseTrainingSessionLock(lock) {
  if (!lock?.lockPath || !lock.token) return false;
  const current = readLock(lock.lockPath);
  if (!current || current.token !== lock.token) return false;
  fs.unlinkSync(lock.lockPath);
  return true;
}
