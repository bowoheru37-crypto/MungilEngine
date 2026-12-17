import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const blockedPackages = new Set([
  'zod',
  'zod-to-json-schema',
  '@lmstudio/sdk',
  '@lmstudio/lms-isomorphic',
]);
const sourceExtensions = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']);
const ignoredDirectories = new Set([
  '.git', '.next', '.gradle', 'node_modules', 'dist', 'build', 'coverage',
  '.turbo', '.vercel', '.firebase',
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
  if (typeof name !== 'string') return false;
  for (const blocked of blockedPackages) {
    if (name === blocked || name.startsWith(blocked + '/')) return true;
  }
  return false;
}

function checkManifestDependencies(manifest, source) {
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) return;
  for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
    for (const name of Object.keys(manifest[section] ?? {})) {
      if (packageNameIsBlocked(name)) fail(`${source} ${section} contains prohibited package ${name}`);
    }
  }
}

const manifestPath = path.join(root, 'package.json');
const lockPath = path.join(root, 'bun.lock');
if (!fs.existsSync(manifestPath)) fail('root package.json is missing');
if (!fs.existsSync(lockPath)) fail('canonical bun.lock is missing');

if (fs.existsSync(manifestPath) && fs.existsSync(lockPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const lock = readJsonc(lockPath);
  checkManifestDependencies(manifest, 'package.json');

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
}

// Vite's explicit dependency prebundle list is executable build configuration too.
// A retired package must not remain there after it has been removed from manifests and imports.
const viteConfigPath = path.join(root, 'vite.config.ts');
if (fs.existsSync(viteConfigPath)) {
  const viteConfig = fs.readFileSync(viteConfigPath, 'utf8');
  const optimizeInclude = viteConfig.match(/optimizeDeps\\s*:\\s*\\{[\\s\\S]*?\\binclude\\s*:\\s*\\[([\\s\\S]*?)\\]/)?.[1] ?? '';
  for (const blocked of blockedPackages) {
    const escaped = blocked.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\// Scan every repository-owned JavaScript/TypeScript source directory, including scripts/tools,
');
    if (new RegExp(`['"]${escaped}(?:/[^'"]*)?['"]`).test(optimizeInclude)) {
      fail(`vite.config.ts optimizeDeps.include contains prohibited package reference ${blocked}`);
    }
  }
}

// Scan every repository-owned JavaScript/TypeScript source directory, including scripts/tools,
// plus root-level config modules. Do not scan generated bundles or installed packages here.
const importPattern = /(?:from\s*|import\s*\(|require\s*\()\s*['"][^'"]*(?:zod|zod-to-json-schema|@lmstudio\/(?:sdk|lms-isomorphic)|lmStudio(?:Adapter|Sdk))[^'"]*['"]/i;

function scanSourceDirectory(directory) {
  if (!fs.existsSync(directory)) return;
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, item.name);
    if (item.isDirectory()) {
      if (!ignoredDirectories.has(item.name)) scanSourceDirectory(fullPath);
      continue;
    }
    if (!item.isFile() || !sourceExtensions.has(path.extname(item.name))) continue;
    if (importPattern.test(fs.readFileSync(fullPath, 'utf8'))) {
      fail(`prohibited dependency import found in ${path.relative(root, fullPath)}`);
    }
  }
}

for (const directory of ['src', 'api', 'scripts', 'tools']) {
  scanSourceDirectory(path.join(root, directory));
}
for (const item of fs.readdirSync(root, { withFileTypes: true })) {
  if (!item.isFile() || !sourceExtensions.has(path.extname(item.name))) continue;
  const fullPath = path.join(root, item.name);
  if (importPattern.test(fs.readFileSync(fullPath, 'utf8'))) {
    fail(`prohibited dependency import found in ${item.name}`);
  }
}

// Check nested/workspace manifests so a package cannot hide a prohibited direct dependency
// outside the root manifest. Generated and installed dependency trees are checked separately.
function scanWorkspaceManifests(directory) {
  if (!fs.existsSync(directory)) return;
  for (const item of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, item.name);
    if (item.isDirectory()) {
      if (!ignoredDirectories.has(item.name)) scanWorkspaceManifests(fullPath);
      continue;
    }
    if (item.isFile() && item.name === 'package.json') {
      try {
        checkManifestDependencies(JSON.parse(fs.readFileSync(fullPath, 'utf8')), path.relative(root, fullPath));
      } catch (error) {
        fail(`unable to parse package manifest ${path.relative(root, fullPath)}: ${String(error)}`);
      }
    }
  }
}
scanWorkspaceManifests(root);

// Bun may use direct symlinks or an isolated .bun package store. Traverse both the root
// node_modules tree and nested package node_modules, resolving symlinks and preventing cycles.
const visitedPackages = new Set();
const visitedNodeModules = new Set();
let installedPackageManifests = 0;

function scanInstalledPackage(packageDirectory) {
  let realDirectory;
  try {
    realDirectory = fs.realpathSync(packageDirectory);
    if (!fs.statSync(realDirectory).isDirectory() || visitedPackages.has(realDirectory)) return;
    visitedPackages.add(realDirectory);
  } catch {
    return;
  }

  const packageManifestPath = path.join(realDirectory, 'package.json');
  if (fs.existsSync(packageManifestPath)) {
    try {
      const packageManifest = JSON.parse(fs.readFileSync(packageManifestPath, 'utf8'));
      installedPackageManifests += 1;
      if (packageNameIsBlocked(packageManifest.name)) {
        fail(`installed node_modules contains prohibited package ${packageManifest.name} at ${path.relative(root, packageManifestPath)}`);
      }
    } catch (error) {
      fail(`unable to inspect installed package manifest ${path.relative(root, packageManifestPath)}: ${String(error)}`);
    }
  }

  const nestedNodeModules = path.join(realDirectory, 'node_modules');
  if (fs.existsSync(nestedNodeModules)) scanInstalledNodeModules(nestedNodeModules);
}

function scanPackageStore(storeDirectory) {
  let entries;
  try {
    entries = fs.readdirSync(storeDirectory, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules') {
      scanInstalledNodeModules(path.join(storeDirectory, entry.name));
    } else {
      scanInstalledPackage(path.join(storeDirectory, entry.name));
    }
  }
}

function scanInstalledNodeModules(directory) {
  let realDirectory;
  try {
    realDirectory = fs.realpathSync(directory);
    if (visitedNodeModules.has(realDirectory)) return;
    visitedNodeModules.add(realDirectory);
  } catch {
    return;
  }

  for (const entry of fs.readdirSync(realDirectory, { withFileTypes: true })) {
    if (entry.name === '.bin' || entry.name === '.cache') continue;
    const fullPath = path.join(realDirectory, entry.name);
    if (entry.name === '.bun' || entry.name === '.pnpm') {
      scanPackageStore(fullPath);
    } else if (entry.name.startsWith('@')) {
      let scopedPackages;
      try {
        scopedPackages = fs.readdirSync(fullPath, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const scopedPackage of scopedPackages) {
        scanInstalledPackage(path.join(fullPath, scopedPackage.name));
      }
    } else if (!entry.name.startsWith('.')) {
      scanInstalledPackage(fullPath);
    }
  }
}

const installedRoot = path.join(root, 'node_modules');
if (!fs.existsSync(installedRoot)) {
  fail('node_modules is missing; run bun install --frozen-lockfile before the dependency policy check');
} else {
  scanInstalledNodeModules(installedRoot);
}

if (process.exitCode !== 1) {
  console.log(`[dependency-policy] PASS: no prohibited Zod/LM Studio package or import; inspected ${installedPackageManifests} installed package manifests.`);
}
