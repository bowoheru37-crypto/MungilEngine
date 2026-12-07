import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const rootRequire = createRequire(import.meta.url);
const sdkEntry = rootRequire.resolve('@lmstudio/sdk');
const sdkRequire = createRequire(sdkEntry);
const zodEntry = sdkRequire.resolve('zod');

let directory = dirname(zodEntry);
let packageInfo;
for (let depth = 0; depth < 8; depth += 1) {
  try {
    const candidate = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'));
    if (candidate.name === 'zod') {
      packageInfo = candidate;
      break;
    }
  } catch {
    // Continue walking toward the nearest package root.
  }
  const parent = dirname(directory);
  if (parent === directory) break;
  directory = parent;
}

if (!packageInfo || typeof packageInfo.version !== 'string') {
  throw new Error('Unable to resolve the Zod package used by @lmstudio/sdk.');
}

const parts = packageInfo.version.split('.').map(Number);
const isPatched = parts[0] > 4 ||
  (parts[0] === 4 && (parts[1] > 6 || (parts[1] === 6 && parts[2] >= 6)));

if (!isPatched) {
  throw new Error(`@lmstudio/sdk resolved vulnerable Zod ${packageInfo.version}; require >=4.6.6.`);
}

console.log(`LM Studio SDK dependency check passed: zod@${packageInfo.version} resolved from ${zodEntry}`);
