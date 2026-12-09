#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

/**
 * Generate a high-entropy MungilEngine gateway token.
 * 48 random bytes = 384 bits of entropy; output is URL-safe and has no padding.
 */
export function generateMungilApiToken() {
  return randomBytes(48).toString('base64url');
}

function main(args) {
  const token = generateMungilApiToken();
  if (args.includes('--vercel')) {
    process.stdout.write(`Key: MUNGIL_API_TOKEN\nValue: ${token}\n`);
    return;
  }
  if (args.includes('--env')) {
    process.stdout.write(`MUNGIL_API_TOKEN=${token}\n`);
    return;
  }
  if (args.length > 0 && !args.includes('--value-only')) {
    process.stderr.write('Usage: node scripts/mungil-api-token.mjs [--value-only|--env|--vercel]\n');
    process.exitCode = 2;
    return;
  }
  process.stdout.write(`${token}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2));
}
