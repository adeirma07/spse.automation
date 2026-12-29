import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertArtifactTextSafe } from '../spse/utils/artifact-sanitizer.js';

function collectFiles(target) {
  if (fs.statSync(target).isFile()) {
    return [target];
  }
  return fs.readdirSync(target, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(target, entry.name);
    if (entry.isDirectory()) {
      return collectFiles(child);
    }
    return entry.isFile() ? [child] : [];
  });
}

const inputPath = process.argv[2];
if (!inputPath) {
  throw new Error('Path artefak wajib diberikan.');
}
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..'
);
const workingDirectoryPath = path.resolve(inputPath);
const repositoryPath = path.resolve(repositoryRoot, inputPath);
const targetPath = fs.existsSync(workingDirectoryPath)
  ? workingDirectoryPath
  : repositoryPath;
if (!fs.existsSync(targetPath)) {
  throw new Error(`Path artefak tidak ditemukan: ${inputPath}`);
}
const files = collectFiles(targetPath);
const textFiles = files.filter((file) => /\.(?:md|json|txt|html)$/i.test(file));
for (const file of textFiles) {
  assertArtifactTextSafe(fs.readFileSync(file, 'utf8'), file);
}
process.stdout.write(
  `Artifact safety check: LULUS (${textFiles.length} file teks).\n`
);
