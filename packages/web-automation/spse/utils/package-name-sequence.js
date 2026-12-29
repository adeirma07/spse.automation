import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultCounterPath = path.resolve(
  __dirname,
  '../../../../.counter.json'
);

function processIsAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

function removeStaleLock(lockPath) {
  try {
    const metadata = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (processIsAlive(metadata.pid)) return false;
  } catch {
    // Lock kosong/rusak dianggap stale karena tidak mempunyai pemilik valid.
  }
  try {
    fs.unlinkSync(lockPath);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
  return true;
}

function acquireCounterLock(lockPath) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      const descriptor = fs.openSync(lockPath, 'wx', 0o600);
      fs.writeFileSync(descriptor, JSON.stringify({
        pid: process.pid,
        acquiredAt: new Date().toISOString(),
      }));
      fs.closeSync(descriptor);
      return;
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
      if (!removeStaleLock(lockPath)) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
      }
    }
  }
  throw new Error(`Timeout memperoleh lock counter paket: ${lockPath}`);
}

export function nextPackageSequence(counterPath = defaultCounterPath) {
  const resolvedCounterPath = path.resolve(counterPath);
  const lockPath = `${resolvedCounterPath}.lock`;
  fs.mkdirSync(path.dirname(resolvedCounterPath), { recursive: true, });
  acquireCounterLock(lockPath);
  try {
    let current = 0;
    if (fs.existsSync(resolvedCounterPath)) {
      const stored = JSON.parse(fs.readFileSync(resolvedCounterPath, 'utf8'));
      current = Number(stored.paketCount || 0);
      if (!Number.isInteger(current) || current < 0) {
        throw new Error('paketCount pada counter harus bilangan bulat non-negatif.');
      }
    }
    const sequence = current + 1;
    const temporaryPath = `${resolvedCounterPath}.${process.pid}.tmp`;
    fs.writeFileSync(
      temporaryPath,
      `${JSON.stringify({ paketCount: sequence, }, null, 2)}\n`
    );
    fs.renameSync(temporaryPath, resolvedCounterPath);
    return sequence;
  } finally {
    fs.unlinkSync(lockPath);
  }
}

export function formatPackageSequence(sequence) {
  if (!Number.isInteger(sequence) || sequence <= 0) {
    throw new Error('Sequence nama paket harus berupa bilangan bulat positif.');
  }
  return String(sequence).padStart(3, '0');
}
