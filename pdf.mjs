// Makes the downloadable PDF of the whole guide: public/assets/student-guide.pdf
//   npm run pdf          (needs Google Chrome; set CHROME=/path/to/chrome if it is somewhere unusual)
// It prints the page with its print styles (light colours, every section, link addresses written out), so the
// PDF is real text that can be read, searched or uploaded to an AI chat. Run it again after changing anything
// in content/: `npm run check` (and so the deploy) fails while the PDF is older than the content.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { contentHash } from './pdf-hash.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const OUT = join(ROOT, 'public', 'assets', 'student-guide.pdf');
const run = () => spawnSync(process.execPath, ['build.mjs'], { cwd: ROOT, stdio: 'inherit' });

const chrome = [
  process.env.CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].find((p) => p && existsSync(p));
if (!chrome) {
  console.error('Could not find Chrome. Install it, or set CHROME=/path/to/chrome and run again.');
  process.exit(1);
}

run(); // a fresh dist/ to print
const tmp = mkdtempSync(join(tmpdir(), 'student-guide-pdf-'));
try {
  const file = join(tmp, 'guide.pdf');
  const r = spawnSync(chrome, [
    '--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${join(tmp, 'profile')}`,
    '--no-pdf-header-footer', '--generate-pdf-document-outline', '--export-tagged-pdf', '--virtual-time-budget=8000', `--print-to-pdf=${file}`,
    pathToFileURL(join(ROOT, 'dist', 'index.html')).href,
  ], { stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8' });
  if (!existsSync(file) || readFileSync(file).subarray(0, 4).toString() !== '%PDF') {
    console.error('Chrome did not make a PDF.\n' + (r.stderr || ''));
    process.exit(1);
  }
  mkdirSync(dirname(OUT), { recursive: true });
  copyFileSync(file, OUT);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
writeFileSync(join(ROOT, 'pdf-source.hash'), contentHash(ROOT) + '\n');
run(); // so dist/ now includes the PDF
console.log(`wrote public/assets/student-guide.pdf (${Math.round(statSync(OUT).size / 1024)} KB)`);
