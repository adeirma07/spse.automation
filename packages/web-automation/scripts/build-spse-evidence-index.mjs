import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'outputs/preproduction-rup/pu-run/evidence');
fs.mkdirSync(root, { recursive: true });
const files = fs.readdirSync(root).filter(file => file.endsWith('.jsonl')).sort();
const lines = ['# Evidence langkah dan verifikasi SPSE', '', `Diperbarui: ${new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`, '',
  'Screenshot berlabel **Gagal** menunjukkan percobaan yang gagal dan tetap disimpan. Screenshot **Verifikasi** menunjukkan langkah yang selesai tanpa error; status akhir bisnis dibaca dari manifest paket.', ''];
let total = 0;
for (const file of files) {
  const records = fs.readFileSync(path.join(root, file), 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  lines.push(`## ${path.basename(file, '.jsonl')}`, '', '| No | Jenis | Langkah | Screenshot | Halaman penuh |', '|---:|---|---|---|---|');
  for (const record of records) {
    const escape = value => String(value || '').replaceAll('|', '\\|').replaceAll('\n', ' ');
    const target = relative => path.join(root, relative).replaceAll(' ', '%20');
    lines.push(`| ${record.step} | ${escape(record.action)} | ${escape(record.instruction)} | [Lihat](${target(record.image)}) | [Lihat](${target(record.fullImage)}) |`);
    total++;
  }
  lines.push('');
}
lines.splice(4, 0, `Total: ${total} langkah/hasil verifikasi; setiap langkah memiliki screenshot beranotasi dan halaman penuh.`, '');
fs.writeFileSync(path.join(root, 'INDEX.md'), lines.join('\n') + '\n');
process.stdout.write(`${JSON.stringify({
  index: path.join(root, 'INDEX.md'),
  steps: total
})}\n`);
