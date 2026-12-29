/* eslint-disable no-console */
import { spawn } from 'node:child_process';
import chalk from 'chalk';
import { getRepoRoot } from '../utils/executor.js';
import { createSpseUiServer } from '../ui/server.js';

function openBrowser(url) {
  const command = process.platform === 'darwin'
    ? 'open'
    : process.platform === 'win32'
      ? 'start'
      : 'xdg-open';
  try {
    const child = spawn(command, [url], {
      detached: true,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    });
    child.unref();
  } catch {
    // Abaikan jika tidak bisa membuka browser otomatis
  }
}

export function runUiCommand(program) {
  program
    .command('ui')
    .description('Buka Web UI lokal SPSE Buat Paket Studio (localhost)')
    .option('-p, --port <port>', 'Port server lokal', '4310')
    .option('--no-open', 'Jangan membuka browser secara otomatis')
    .action((options) => {
      const port = Number(options.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error(chalk.red(`Port tidak valid: ${options.port}`));
        process.exit(1);
      }

      const repoRoot = getRepoRoot();
      const server = createSpseUiServer({ repoRoot });
      server.on('error', (error) => {
        console.error(chalk.red(`Gagal menjalankan Web UI: ${error.message}`));
        process.exit(1);
      });

      server.listen(port, '127.0.0.1', () => {
        const url = `http://127.0.0.1:${port}`;
        console.log(chalk.cyan.bold('\n=== SPSE Buat Paket Studio (Local Web UI) ==='));
        console.log(`Server berjalan di : ${chalk.green(url)}`);
        console.log(chalk.gray('Tekan Ctrl+C untuk menghentikan server.\n'));
        if (options.open !== false) {
          openBrowser(url);
        }
      });
    });
}
