#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);

/** Partition the canonical npm test command, never a second test-file list. */
export function testShard(command, index, count) {
  if (!Number.isSafeInteger(index) || !Number.isSafeInteger(count) || count < 1 || index < 1 || index > count) {
    throw new Error('Expected shard index and count with 1 <= index <= count.');
  }
  if (typeof command !== 'string') throw new Error('Missing canonical npm test command.');
  const [node, concurrency, importFlag, loader, testFlag, ...files] = command.trim().split(/\s+/);
  // Fail closed rather than accidentally dropping a new flag, shell expression,
  // or test path if the canonical script's format changes later.
  if (node !== 'node' || !/^--test-concurrency=[1-9]\d*$/.test(concurrency) || importFlag !== '--import' ||
      loader !== './tests/register-alias.mjs' || testFlag !== '--test' ||
      files.length < count || files.some(file => !/^tests\/[\w.-]+\.test\.ts$/.test(file)) ||
      new Set(files).size !== files.length) {
    throw new Error('Unexpected canonical npm test command or empty shard. Update the shard runner with the manifest, not by skipping tests.');
  }
  const selected = files.filter((_, position) => position % count === index - 1);
  return { args: [concurrency, importFlag, loader, testFlag, ...selected], files: selected, total: files.length };
}

function main() {
  if (process.argv.length !== 4 || !process.argv.slice(2).every(arg => /^[1-9]\d*$/.test(arg))) {
    throw new Error('Usage: node scripts/test-shard.mjs <index> <count>');
  }
  const [index, count] = process.argv.slice(2).map(Number);
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const shard = testShard(pkg.scripts?.test, index, count);
  for (const file of shard.files) {
    if (!statSync(new URL(file, root)).isFile()) throw new Error(`Not a test file: ${file}`);
  }
  console.log(`Running shard ${index}/${count}: ${shard.files.length} of ${shard.total} canonical test files.`);
  // The runner is also exercised by a test process. Do not let Node mistake
  // the new runner for a worker belonging to that outer test session.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(process.execPath, shard.args, { cwd: fileURLToPath(root), stdio: 'inherit', env });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
}

if (import.meta.main) main();
