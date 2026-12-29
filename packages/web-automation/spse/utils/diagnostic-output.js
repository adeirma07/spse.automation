import { format } from 'node:util';

export function writeDiagnostic(...values) {
  process.stdout.write(`${format(...values)}\n`);
}

export function writeDiagnosticError(...values) {
  process.stderr.write(`${format(...values)}\n`);
}
