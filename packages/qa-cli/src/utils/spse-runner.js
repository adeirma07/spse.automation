import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import { buildResumeHint, describeManifestProgress } from '../data/spse-flows.js';

const MAX_LOG_LINES = 2000;

function stripNpmConfigFlags(baseEnv) {
  const { npm_config_allow_scripts: _ignored, ...cleanEnv } = baseEnv;
  return cleanEnv;
}

export function listAvailableManifests(repoRoot, limit = 25) {
  const dir = path.resolve(repoRoot, 'packages/web-automation/spse/runtime/packages');
  if (!fs.existsSync(dir)) return [];

  try {
    return fs.readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const fullPath = path.join(dir, name);
        const stat = fs.statSync(fullPath);
        let status = null;
        let packageName = null;
        let packageType = null;
        let packageId = null;
        let hps = null;
        let progress = null;
        try {
          const data = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
          status = data.status || (Array.isArray(data.completed) ? `completed:${data.completed.length}` : null);
          packageName = data.packageName || data.package?.name || null;
          packageType = data.packageType || null;
          packageId = data.packageId || data.procurementPackageId || null;
          hps = data.hps ?? null;
          if (data.packageType === 'Non-Tender' && data.status) {
            progress = describeManifestProgress({
              status: data.status,
              flow7EvaluationValidatedAt: Boolean(data.flow7EvaluationValidatedAt),
              flow10WinnerAnnouncementValidatedAt: Boolean(data.flow10WinnerAnnouncementValidatedAt),
            }, 'pl-pokja');
          }
        } catch {
          // Abaikan isi JSON yang sedang ditulis atau tidak valid
        }
        return {
          name,
          path: fullPath,
          updatedAt: stat.mtime.toISOString(),
          size: stat.size,
          status,
          packageName,
          packageType,
          packageId,
          hps,
          progress,
        };
      })
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, limit);
  } catch {
    return [];
  }
}

export function listEnvFiles(repoRoot) {
  try {
    return fs.readdirSync(repoRoot)
      .filter((name) => /^\.env(\..+)?$/.test(name) && !name.endsWith('.example'))
      .sort();
  } catch {
    return [];
  }
}

export class SpsePlanRunner extends EventEmitter {
  constructor(plan, options = {}) {
    super();
    this.id = options.id || crypto.randomBytes(6).toString('hex');
    this.plan = plan;
    this.repoRoot = options.repoRoot || process.cwd();
    this.captureLogs = options.captureLogs !== false;
    this.stdioMode = options.stdioMode || 'pipe';
    this.spawnImpl = options.spawnImpl || spawn;
    this.cancelled = false;
    this.activeChild = null;

    this.state = {
      id: this.id,
      status: 'pending',
      packageType: plan.packageType,
      method: plan.method,
      targetStage: plan.targetStage,
      targetStageName: plan.targetStageName,
      uiMode: plan.uiMode,
      headed: plan.headed,
      preflight: plan.preflight,
      manifestPath: plan.manifestPath,
      sessionId: plan.sessionId,
      warnings: plan.warnings || [],
      startedAt: null,
      finishedAt: null,
      durationMs: 0,
      failedStepIndex: null,
      resumeHint: null,
      error: null,
      steps: plan.steps.map((step, index) => ({
        index,
        id: step.id,
        label: step.label,
        actor: step.actor,
        command: step.command,
        args: step.args,
        status: 'pending',
        startedAt: null,
        finishedAt: null,
        durationMs: 0,
        exitCode: null,
      })),
      logs: [],
    };
  }

  getSnapshot() {
    return {
      ...this.state,
      steps: this.state.steps.map((step) => ({ ...step })),
      logs: this.captureLogs ? [...this.state.logs] : [],
    };
  }

  appendLog(stream, text, stepIndex = null) {
    if (!this.captureLogs) return;
    const entry = {
      ts: new Date().toISOString(),
      stream,
      stepIndex,
      text,
    };
    this.state.logs.push(entry);
    if (this.state.logs.length > MAX_LOG_LINES) {
      this.state.logs.splice(0, this.state.logs.length - MAX_LOG_LINES);
    }
    this.emit('log', entry);
  }

  stop() {
    this.cancelled = true;
    if (!this.activeChild) return false;
    try {
      this.activeChild.kill('SIGTERM');
      const childRef = this.activeChild;
      setTimeout(() => {
        if (this.activeChild === childRef && childRef.exitCode === null) {
          try {
            childRef.kill('SIGKILL');
          } catch {
            // Abaikan jika proses sudah berakhir
          }
        }
      }, 4000).unref();
      return true;
    } catch {
      return false;
    }
  }

  async run() {
    this.state.status = 'running';
    this.state.startedAt = new Date().toISOString();
    this.emit('update', this.getSnapshot());

    for (let index = 0; index < this.plan.steps.length; index += 1) {
      if (this.cancelled) {
        this.state.status = 'cancelled';
        this.state.finishedAt = new Date().toISOString();
        this.state.durationMs = Date.parse(this.state.finishedAt) - Date.parse(this.state.startedAt);
        this.state.resumeHint = buildResumeHint(this.plan, index);
        for (let j = index; j < this.state.steps.length; j += 1) {
          this.state.steps[j].status = 'skipped';
        }
        this.emit('done', this.getSnapshot());
        return this.getSnapshot();
      }

      const step = this.plan.steps[index];
      const stepState = this.state.steps[index];
      stepState.status = 'running';
      stepState.startedAt = new Date().toISOString();
      this.emit('step-start', {
        index,
        step: { ...stepState },
      });
      this.appendLog('system', `▶ [${index + 1}/${this.plan.steps.length}] ${step.label}\n`, index);

      const result = await this.executeSingleStep(step, index);
      stepState.finishedAt = new Date().toISOString();
      stepState.durationMs = Date.parse(stepState.finishedAt) - Date.parse(stepState.startedAt);
      stepState.exitCode = result.code;

      if (this.cancelled) {
        stepState.status = 'cancelled';
        this.state.status = 'cancelled';
        this.state.failedStepIndex = index;
        this.state.resumeHint = buildResumeHint(this.plan, index);
        for (let j = index + 1; j < this.state.steps.length; j += 1) {
          this.state.steps[j].status = 'skipped';
        }
        this.emit('step-finish', {
          index,
          step: { ...stepState },
        });
        break;
      }

      if (result.error || result.code !== 0) {
        stepState.status = 'failed';
        this.state.status = 'failed';
        this.state.failedStepIndex = index;
        this.state.error = result.error
          ? result.error.message
          : `Langkah gagal dengan exit code ${result.code}`;
        this.state.resumeHint = buildResumeHint(this.plan, index);
        for (let j = index + 1; j < this.state.steps.length; j += 1) {
          this.state.steps[j].status = 'skipped';
        }
        this.appendLog('stderr', `✖ ${this.state.error}\n`, index);
        this.emit('step-finish', {
          index,
          step: { ...stepState },
        });
        break;
      }

      stepState.status = 'passed';
      this.appendLog('system', `✔ Selesai: ${step.label} (${Math.round(stepState.durationMs / 1000)}s)\n`, index);
      this.emit('step-finish', {
        index,
        step: { ...stepState },
      });
    }

    if (this.state.status === 'running') {
      this.state.status = 'passed';
    }
    this.state.finishedAt = new Date().toISOString();
    this.state.durationMs = Date.parse(this.state.finishedAt) - Date.parse(this.state.startedAt);
    this.emit('done', this.getSnapshot());
    return this.getSnapshot();
  }

  executeSingleStep(step, stepIndex) {
    return new Promise((resolve) => {
      const childEnv = {
        ...stripNpmConfigFlags(process.env),
        ...step.env,
      };
      const child = this.spawnImpl(step.command, step.args, {
        cwd: this.repoRoot,
        env: childEnv,
        stdio: this.stdioMode,
        shell: process.platform === 'win32',
      });
      this.activeChild = child;

      if (this.stdioMode === 'pipe') {
        if (child.stdout) {
          child.stdout.on('data', (chunk) => {
            this.appendLog('stdout', chunk.toString(), stepIndex);
          });
        }
        if (child.stderr) {
          child.stderr.on('data', (chunk) => {
            this.appendLog('stderr', chunk.toString(), stepIndex);
          });
        }
      }

      child.on('error', (error) => {
        if (this.activeChild === child) {
          this.activeChild = null;
        }
        resolve({
          code: 1,
          error,
        });
      });

      child.on('close', (code) => {
        if (this.activeChild === child) {
          this.activeChild = null;
        }
        resolve({
          code: code ?? 1,
          error: null,
        });
      });
    });
  }
}
