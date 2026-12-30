import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

// Explicit source allowlist. Environment files, dependencies, local Vercel data,
// build output and Git metadata are never uploaded by this script.
const files = [];
function add(file) {
  const data = fs.readFileSync(file, 'utf8');
  files.push({ file: file.replaceAll(path.sep, '/'), data, encoding: 'utf-8' });
}
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(file);
    else add(file);
  }
}
for (const file of ['package.json', 'package-lock.json', 'index.html', 'tsconfig.json', 'vercel.json', 'vite.config.ts', 'README.md', 'DEPLOYMENT.md']) add(file);
for (const dir of ['src', 'server', 'api', 'public', 'tests']) walk(dir);
files.sort((a, b) => a.file.localeCompare(b.file));
const fingerprint = createHash('sha256').update(JSON.stringify(files)).digest('hex');
process.stdout.write(JSON.stringify({ fingerprint, files }));
