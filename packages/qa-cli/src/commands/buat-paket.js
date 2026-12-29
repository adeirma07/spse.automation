/* eslint-disable no-console */
import chalk from 'chalk';
import { runBuatPaketWizard } from '../wizards/buat-paket-wizard.js';
import { SpsePlanRunner } from '../utils/spse-runner.js';

export function runBuatPaketCommand(program) {
  program
    .command('buat-paket')
    .description('Wizard interaktif untuk membuat & menjalankan paket SPSE dalam 1 perintah')
    .option('--dry-run', 'Tampilkan ringkasan & urutan command tanpa mengeksekusi')
    .action(async (options) => {
      try {
        const {
          proceed,
          plan,
          repoRoot,
        } = await runBuatPaketWizard();
        if (!proceed) {
          console.log(chalk.yellow('Eksekusi dibatalkan.'));
          return;
        }

        if (options.dryRun) {
          console.log(chalk.cyan('Mode --dry-run aktif: command tidak dijalankan.'));
          return;
        }

        const runner = new SpsePlanRunner(plan, {
          repoRoot,
          captureLogs: false,
          stdioMode: 'inherit',
        });

        const handleInterrupt = () => {
          console.log(chalk.yellow('\nMenghentikan eksekusi yang sedang berjalan...'));
          runner.stop();
        };
        process.once('SIGINT', handleInterrupt);

        runner.on('step-start', ({ index, step }) => {
          console.log(chalk.cyan.bold(`\n[${index + 1}/${plan.steps.length}] ${step.label}`));
        });

        const snapshot = await runner.run();
        process.removeListener('SIGINT', handleInterrupt);

        if (snapshot.status === 'passed') {
          console.log(chalk.green.bold(`\n✔ Semua ${snapshot.steps.length} langkah selesai.`));
          if (snapshot.manifestPath) {
            console.log(chalk.gray(`Manifest: ${snapshot.manifestPath}`));
          }
          return;
        }

        if (snapshot.status === 'cancelled') {
          console.log(chalk.yellow('\nEksekusi dihentikan oleh pengguna.'));
        } else {
          console.error(chalk.red(`\n✖ Eksekusi berhenti: ${snapshot.error || 'Terjadi kegagalan'}`));
        }
        if (snapshot.resumeHint) {
          console.log(chalk.yellow(`Lanjutkan dengan:\n  ${snapshot.resumeHint}\n`));
        }
        process.exit(snapshot.status === 'cancelled' ? 130 : 1);
      } catch (error) {
        if (error?.name === 'ExitPromptError') {
          console.log(chalk.yellow('\nDibatalkan oleh pengguna.'));
          return;
        }
        console.error(chalk.red(`\nGagal menjalankan wizard: ${error.message}`));
        process.exit(1);
      }
    });
}
