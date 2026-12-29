import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/** Fetch the actual persisted download link with the actor's authenticated request context. */
export async function verifyUploadDownload({
  request, url, filePath, label, reportPath = process.env.SPSE_DOWNLOAD_VALIDATION_REPORT
}) {
  const original = fs.readFileSync(filePath);
  const evidence = {
    label,
    fileName: path.basename(filePath),
    checkedAt: new Date().toISOString(),
    requestedPath: new URL(url).pathname,
    expectedSize: original.length,
    expectedSha256: digest(original),
    downloadVerified: false,
  };
  try {
    let response = await request.get(url, { timeout: 30000 });
    const recheckMs = Number(process.env.SPSE_DOWNLOAD_RECHECK_404_MS || 0);
    const recheckStarted = Date.now();
    if (response.status() === 404 && recheckMs > 0) {
      evidence.attempts = [{
        checkedAt: new Date().toISOString(),
        httpStatus: 404
      }];
      while (response.status() === 404 && Date.now() - recheckStarted < Math.min(recheckMs, 60000)) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        response = await request.get(url, { timeout: 30000 });
        evidence.attempts.push({
          checkedAt: new Date().toISOString(),
          httpStatus: response.status()
        });
      }
    }
    evidence.httpStatus = response.status();
    evidence.finalPath = new URL(response.url()).pathname;
    evidence.contentType = response.headers()['content-type'] || '';
    if (response.status() !== 200) throw new Error(`Download ${label} gagal: HTTP ${response.status()} (${evidence.finalPath}).`);
    const bytes = await response.body();
    evidence.actualSize = bytes.length;
    evidence.actualSha256 = digest(bytes);
    if (!bytes.length || bytes.length !== original.length || evidence.actualSha256 !== evidence.expectedSha256) {
      throw new Error(`Download ${label} tidak sama dengan file upload: ukuran atau SHA-256 berbeda.`);
    }
    evidence.downloadVerified = true;
    evidence.size = bytes.length;
    evidence.sha256 = evidence.actualSha256;
    return evidence;
  } catch (error) {
    if (evidence.httpStatus === undefined) {
      error.message = `Download ${label} gagal sebelum respons HTTP diterima (${error.name || 'Error'}).`;
    }
    evidence.error = error.message;
    error.downloadEvidence = evidence;
    throw error;
  } finally {
    if (reportPath) {
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      fs.appendFileSync(reportPath, `${JSON.stringify(evidence)}\n`);
    }
  }
}
