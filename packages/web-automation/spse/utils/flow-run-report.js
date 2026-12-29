import fs from 'node:fs';
import path from 'node:path';

function writeAtomic(filePath, content) {
  const temporaryPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temporaryPath, content);
  fs.renameSync(temporaryPath, filePath);
}

function markdown(report) {
  const lines = [
    `# QA Run ${report.runId}`,
    '',
    `- Status: **${report.status}**`,
    `- Mulai: ${report.startedAt}`,
    `- Selesai: ${report.finishedAt || '-'}`,
    `- Durasi: ${report.durationMs ?? '-'} ms`,
    `- Flow: ${report.options.from}–${report.options.to}`,
    `- Sesi: #${report.options.session}`,
    `- Manifest: ${report.manifest.path}`,
    `- Status awal: ${report.manifest.initialStatus || '-'}`,
    `- Status akhir: ${report.manifest.finalStatus || '-'}`,
    '',
    '## Hasil per Flow',
    '',
    '| Flow | Nama | Status | Durasi | Report |',
    '|---:|---|---|---:|---|',
  ];
  for (const flow of report.flows) {
    const reportLink = flow.reportDir
      ? `[folder](${path.relative(report.directory, flow.reportDir)})`
      : '-';
    lines.push(
      `| ${flow.number} | ${flow.name} | ${flow.status} | `
      + `${flow.durationMs ?? '-'} ms | ${reportLink} |`
    );
    if (flow.error) lines.push(`| | Error | ${flow.error} | | |`);
  }
  if (report.error) lines.push('', '## Error', '', report.error);
  lines.push('');
  return lines.join('\n');
}

export function createFlowRunReport({
  directory,
  runId,
  baseUrl,
  manifestPath,
  initialManifest,
  options,
  flows,
  now = () => new Date(),
}) {
  fs.mkdirSync(directory, { recursive: true, });
  const report = {
    schemaVersion: 1,
    runId,
    directory,
    status: 'RUNNING',
    startedAt: now().toISOString(),
    finishedAt: null,
    durationMs: null,
    baseUrl,
    options: {
      from: options.from,
      to: options.to,
      session: options.session,
      headed: options.headed,
      resume: options.resume,
    },
    manifest: {
      path: manifestPath,
      initialStatus: initialManifest?.status || null,
      finalStatus: null,
      packageId: initialManifest?.packageId || null,
    },
    flows: flows.map((flow) => ({
      number: flow.number,
      name: flow.name,
      specs: [...flow.specs],
      status: 'PENDING',
      startedAt: null,
      finishedAt: null,
      durationMs: null,
      reportDir: path.join(directory, `flow-${flow.number}`),
      error: null,
    })),
    error: null,
  };
  persistFlowRunReport(report);
  return report;
}

export function updateFlowRunReport(report, flowNumber, status, {
  error,
  now = () => new Date(),
} = {}) {
  const flow = report.flows.find((entry) => entry.number === flowNumber);
  if (!flow) throw new Error(`Flow ${flowNumber} tidak ada pada report run.`);
  const timestamp = now().toISOString();
  if (status === 'RUNNING') flow.startedAt = timestamp;
  if (['PASSED', 'FAILED'].includes(status)) {
    flow.finishedAt = timestamp;
    flow.durationMs = Math.max(
      0,
      new Date(timestamp) - new Date(flow.startedAt || timestamp)
    );
  }
  flow.status = status;
  flow.error = error?.message || error || null;
  persistFlowRunReport(report);
  return flow;
}

export function finalizeFlowRunReport(report, {
  status,
  manifest,
  error,
  now = () => new Date(),
}) {
  report.status = status;
  report.finishedAt = now().toISOString();
  report.durationMs = Math.max(
    0,
    new Date(report.finishedAt) - new Date(report.startedAt)
  );
  report.manifest.finalStatus = manifest?.status || null;
  report.manifest.packageId = manifest?.packageId
    || report.manifest.packageId;
  report.error = error?.message || error || null;
  persistFlowRunReport(report);

  if (fs.existsSync(report.manifest.path)) {
    const manifestDirectory = path.join(report.directory, 'manifest');
    fs.mkdirSync(manifestDirectory, { recursive: true, });
    fs.copyFileSync(
      report.manifest.path,
      path.join(manifestDirectory, 'package-manifest.json')
    );
  }
  return report;
}

export function persistFlowRunReport(report) {
  fs.mkdirSync(report.directory, { recursive: true, });
  writeAtomic(
    path.join(report.directory, 'summary.json'),
    `${JSON.stringify(report, null, 2)}\n`
  );
  writeAtomic(
    path.join(report.directory, 'summary.md'),
    markdown(report)
  );
}
