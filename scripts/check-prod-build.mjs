import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const root = path.resolve('dist');
const forbiddenNames = /(?:scanner-page|cors-probe|backup-tools|storage-status)/i;
const forbiddenText = /__bookshelf|startStalledRestore|restoreBase64/;
const failures = [];

async function walk(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await walk(file);
      continue;
    }
    if (entry.isFile() && /\.(?:m?js|cjs)$/i.test(entry.name)) {
      if (forbiddenNames.test(entry.name)) failures.push(`${file}: forbidden chunk filename`);
      if (forbiddenText.test(await readFile(file, 'utf8')))
        failures.push(`${file}: forbidden dev-only string`);
    }
  }
}

await walk(root);
if (failures.length) {
  process.stderr.write(`Production build check failed:\n${failures.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('Production build contains no dev-only chunks or hooks.\n');
}
