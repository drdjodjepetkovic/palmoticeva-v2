import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const root = process.cwd();
const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const appVersion = pkg.version || '2.4.0';

const now = new Date();
const pad = (n) => String(n).padStart(2, '0');
const stamp = [
  now.getUTCFullYear(),
  pad(now.getUTCMonth() + 1),
  pad(now.getUTCDate()),
].join('') + '-' + pad(now.getUTCHours()) + pad(now.getUTCMinutes());

let shortSha = (
  process.env.FIREBASE_APP_HOSTING_COMMIT_SHA ||
  process.env.COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  ''
).slice(0, 7);

if (!shortSha) {
  try {
    shortSha = execSync('git rev-parse --short=7 HEAD', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
  } catch {
    shortSha = '';
  }
}

const buildId = shortSha ? `${stamp}-${shortSha}` : stamp;
const builtAt = now.toISOString();

const outFile = path.join(root, 'src', 'lib', 'generated-version.ts');
const content = `// Auto-generated at build time by scripts/generate-version.mjs — do not edit manually.
export const APP_VERSION = ${JSON.stringify(appVersion)};
export const APP_BUILD_ID = ${JSON.stringify(buildId)};
export const APP_BUILT_AT = ${JSON.stringify(builtAt)};
`;

fs.writeFileSync(outFile, content, 'utf8');
console.log(`[version] Generated v${appVersion} (build ${buildId})`);
