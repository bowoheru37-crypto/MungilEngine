import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const blockedPackages = new Set([
  'zod',
  'zod-to-json-schema',
  '@lmstudio/sdk',
  '@lmstudio/lms-isomorphic',
]);

function fail(message) {
  console.error(`[dependency-policy] FAIL: ${message}`);
  process.exitCode = 1;
}

function readJsonc(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw.replace(/,\s*([}\]])/g, '$1'));
}

function packageNameIsBlocked(name) {
  return blockedPackages.has(name) || [...blockedPackages].some((blocked) => name.startsWith(blocked + '/'));
}

const manifestPath = path.join(root, 'package.json');
const lockPath = path.join(root, 'bun.lock');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const lock = readJsonc(lockPath);

for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
  for (const name of Object.keys(manifest[section] ?? {})) {
    if (packageNameIsBlocked(name)) fail(`package.json ${section} contains prohibited package ${name}`);
  }
}

const workspace = lock.workspaces?.[''];
if (!workspace || !lock.packages || typeof lock.packages !== 'object') {
  fail('bun.lock is missing the root workspace or package graph');
} else {
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(workspace[section] ?? {})) {
      if (packageNameIsBlocked(name)) fail(`bun.lock root ${section} contains prohibited package ${name}`);
    }
  }

  for (const [name, entry] of Object.entries(lock.packages)) {
    if (packageNameIsBlocked(name)) fail(`bun.lock contains prohibited package record ${name}`);
    const metadata = Array.isArray(entry) ? entry[2] : undefined;
    for (const section of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const dependency of Object.keys(metadata?.[section] ?? {})) {
        if (packageNameIsBlocked(dependency)) {
          fail(`bun.lock package ${name} depends on prohibited package ${dependency}`);
        }
      }
    }
  }
}

const importPattern = /(?:from\s*|import\s*\(|require\s*\()\s*['"][^'"]*(?:zod|zod-to-json-schema|@lmstudio\/sdk|lmStudio(?:Adapter|Sdk))[^'"]*['"]/i;
const extensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);

function scanDirectory(directory) {
  if (!fs.existsSync(directory)) return;
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, item.name);
    if (item.isDirectory()) {
      if (item.name !== 'node_modules' && item.name !== 'dist') scanDirectory(fullPath);
      continue;
    }
    if (!item.isFile() || !extensions.has(path.extname(item.name))) continue;
    const source = fs.readFileSync(fullPath, 'utf8');
    if (importPattern.test(source)) fail(`prohibited dependency import found in ${path.relative(root, fullPath)}`);
  }
}

scanDirectory(path.join(root, 'src'));
scanDirectory(path.join(root, 'api'));
for (const file of ['server.ts', 'server.js']) {
  const fullPath = path.join(root, file);
  if (fs.existsSync(fullPath) && importPattern.test(fs.readFileSync(fullPath, 'utf8'))) {
    fail(`prohibited dependency import found in ${file}`);
  }
}

if (process.exitCode !== 1) {
  console.log('[dependency-policy] PASS: no Zod or retired LM Studio SDK package/import in the Web dependency graph.');
}
