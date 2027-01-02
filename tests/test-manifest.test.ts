import assert from 'node:assert/strict';
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { testShard } from '../scripts/test-shard.mjs';
import { flowFlags, unitFiles } from '../scripts/connector-tests.mjs';

// Emulator-backed suites have their own command because running them here would make the
// canonical no-services test lane fail on every developer checkout. They are still explicit
// tests, and package.json's test:rules script is the registration point for this one.
// KEEP IN SYNC WITH tests/test-registry.test.ts, which holds its own copy of this set.
const EXTERNAL_TEST_FILES = new Set([
  'firestore-rules.test.ts',
  'storage-rules.test.ts',
  'provision-org.emulator.test.ts',
]);

test('npm test runs every repository test file exactly once', () => {
  const packageJson = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    scripts?: { test?: unknown };
  };
  const command = packageJson.scripts?.test;
  if (typeof command !== 'string') {
    assert.fail('package.json must define the canonical test command');
  }

  const listed = command.match(/tests\/[^ ]+\.test\.ts/g) ?? [];
  const unique = new Set(listed);
  const actual = readdirSync(new URL('.', import.meta.url))
    .filter((name) => name.endsWith('.test.ts') && !EXTERNAL_TEST_FILES.has(name))
    .map((name) => `tests/${name}`)
    .sort();

  assert.equal(listed.length, unique.size, 'the canonical test command lists a test more than once');
  assert.deepEqual(
    [...unique].sort(),
    actual,
    'every tests/*.test.ts file must run under npm test, with no stale manifest entries',
  );
});

test('the configured CI shard jobs together execute the entire canonical test manifest exactly once', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const workflow = readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
  const matrix = workflow.match(/^\s+shard: \[([\d, ]+)\]$/m);
  const command = workflow.match(/^\s+run: node scripts\/test-shard\.mjs \$\{\{ matrix\.shard \}\} (\d+)$/m);
  assert.ok(matrix && command, 'the workflow must run every declared shard');
  const count = Number(command[1]);
  const indices = matrix[1].split(',').map(Number);
  assert.ok(count > 1, 'full-suite CI must remain parallel');
  assert.deepEqual([...indices].sort((a, b) => a - b), Array.from({ length: count }, (_, i) => i + 1));
  const canonical = pkg.scripts.test.match(/tests\/[^ ]+\.test\.ts/g) as string[];
  const shards = indices.map(index => testShard(pkg.scripts.test, index, count));
  const combined = shards.flatMap(shard => shard.files);
  assert.equal(combined.length, canonical.length);
  assert.deepEqual([...combined].sort(), [...canonical].sort());
  assert.equal(new Set(combined).size, combined.length);
  for (const shard of shards) {
    assert.ok(shard.files.length > 0);
    assert.equal(shard.total, canonical.length);
    assert.deepEqual(shard.args, [...pkg.scripts.test.split(/\s+/).slice(1, 5), ...shard.files]);
  }
});

test('a release cannot pass without the connector tests that live outside npm test', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const workflow = readFileSync(new URL('../.github/workflows/test.yml', import.meta.url), 'utf8');
  for (const script of ['test:connector:unit', 'test:connector']) {
    assert.ok(pkg.scripts[script], `package.json must define ${script}`);
    assert.match(workflow, new RegExp(`^\\s+run: npm run ${script}$`, 'm'));
  }
  assert.match(workflow, /^\s+needs: \[.*\bconnector\b.*\]$/m, 'the final check must wait for the connector job');

  const unit = new Set(unitFiles());
  for (const name of readdirSync(new URL('../functions/', import.meta.url)).filter((file) => file.endsWith('-test.cjs'))) {
    if (unit.has(`functions/${name}`) || name === 'connector-test.cjs') continue;
    const callers = ['connector-test.cjs', 'connector-access-test.cjs']
      .map((file) => readFileSync(new URL(`../functions/${file}`, import.meta.url), 'utf8')).join('\n');
    assert.ok(callers.includes(`./${name}`), `${name} exports a flow that no connector run calls`);
  }
  assert.ok(flowFlags().includes('--maps') && flowFlags().includes(''), 'flows are read from the probe itself');
});

test('shard selection refuses incomplete, duplicate, or changed manifest syntax rather than passing fewer tests', () => {
  const prefix = 'node --test-concurrency=2 --import ./tests/register-alias.mjs --test';
  const valid = `${prefix} tests/one.test.ts tests/two.test.ts`;
  assert.throws(() => testShard(valid, 0, 2));
  assert.throws(() => testShard(valid, 3, 2));
  assert.throws(() => testShard(valid, 1, 3));
  assert.throws(() => testShard(`${prefix} tests/one.test.ts tests/one.test.ts`, 1, 2));
  assert.throws(() => testShard(`${valid} --test-name-pattern=only`, 1, 2));
  assert.throws(() => testShard(`${valid} && echo done`, 1, 2));
});

test('the shard runner propagates failing tests and rejects a missing manifest file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'imbewu-shard-test-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    mkdirSync(join(dir, 'tests'));
    copyFileSync(new URL('../scripts/test-shard.mjs', import.meta.url), join(dir, 'scripts/test-shard.mjs'));
    writeFileSync(join(dir, 'package.json'), JSON.stringify({ scripts: {
      test: 'node --test-concurrency=2 --import ./tests/register-alias.mjs --test tests/pass.test.ts tests/fail.test.ts',
    } }));
    writeFileSync(join(dir, 'tests/register-alias.mjs'), '');
    writeFileSync(join(dir, 'tests/pass.test.ts'), 'import test from "node:test"; test("only the first file", () => {});');
    writeFileSync(join(dir, 'tests/fail.test.ts'), 'import test from "node:test"; test("only the second file", () => { throw Error("intentional failure"); });');
    const run = (index: number) => spawnSync(process.execPath, ['scripts/test-shard.mjs', String(index), '2'], { cwd: dir, encoding: 'utf8' });
    const pass = run(1);
    assert.equal(pass.status, 0, pass.stderr);
    assert.match(pass.stdout, /only the first file/);
    assert.doesNotMatch(pass.stdout, /only the second file/);
    const fail = run(2);
    assert.notEqual(fail.status, 0);
    assert.match(fail.stdout + fail.stderr, /intentional failure/);
    assert.doesNotMatch(fail.stdout, /only the first file/);
    rmSync(join(dir, 'tests/fail.test.ts'));
    const missing = run(2);
    assert.notEqual(missing.status, 0);
    assert.match(missing.stderr, /fail\.test\.ts/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
