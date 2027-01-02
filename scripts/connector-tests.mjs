// Runs the connector's own tests. Build functions/ first.
//
//   node scripts/connector-tests.mjs unit     in-memory tests, no services
//   node scripts/connector-tests.mjs flows    real sign-in and MCP calls, inside the emulators
//   ... flows --maps --reports                only the named flows
//
// Both lists are read from the files themselves. A hand-kept list is how these
// tests came to fail on main without anyone noticing: a new one must run by default.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const functionsDir = join(root, 'functions');
const PROBE = 'connector-test.cjs';
const READY = 'Connector emulator HTTP ready';

/** Test files that run alone. Those that export a flow are called by the probe instead. */
export function unitFiles() {
  return readdirSync(functionsDir)
    .filter((name) => name.endsWith('-test.cjs') && name !== PROBE)
    .filter((name) => !/^module\.exports\s*=/m.test(readFileSync(join(functionsDir, name), 'utf8')))
    .map((name) => `functions/${name}`)
    .sort();
}

/** Every flow the probe offers. The empty flag is its full run. */
export function flowFlags() {
  const source = readFileSync(join(functionsDir, PROBE), 'utf8');
  const named = [...source.matchAll(/process\.argv\.includes\('(--[a-z-]+)'\)/g)].map((m) => m[1]);
  return ['', ...new Set(named)];
}

async function clearEmulators() {
  const { FIRESTORE_EMULATOR_HOST: firestore, FIREBASE_AUTH_EMULATOR_HOST: auth } = process.env;
  if (!firestore || !auth || !process.env.FIREBASE_STORAGE_EMULATOR_HOST)
    throw Error('Run the flows with: npm run test:connector');
  for (const url of [
    `http://${firestore}/emulator/v1/projects/fieldproof-sa/databases/(default)/documents`,
    `http://${auth}/emulator/v1/projects/fieldproof-sa/accounts`,
  ]) {
    const res = await fetch(url, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
    if (!res.ok) throw Error(`Could not clear the emulator: ${res.status} ${url}`);
  }
}

// Each flow gets its own server because the SDK allows 50 token requests per
// window, and that limit stays in force here as it does for a real assistant.
async function startServer(env) {
  const server = spawn(process.execPath, ['connector-dev.cjs'], { cwd: functionsDir, env, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('The connector did not start in 30 seconds.')), 30_000);
    server.once('exit', (code) => reject(Error(`The connector stopped before it was ready (${code}).`)));
    server.stdout.on('data', (chunk) => {
      if (!String(chunk).includes(READY)) return;
      clearTimeout(timer);
      resolve();
    });
  }).catch((error) => { server.kill(); throw error; });
  return server;
}

async function runFlows(flags) {
  const unknown = flags.filter((flag) => !flowFlags().includes(flag));
  if (unknown.length) throw Error(`Unknown flow: ${unknown.join(' ')}`);
  const work = mkdtempSync(join(tmpdir(), 'imbewu-connector-'));
  // A drawn stand-in, so no real garden photograph is needed in a public repository.
  const sharp = createRequire(join(functionsDir, 'package.json'))('sharp');
  const photo = join(work, 'original.jpg');
  writeFileSync(photo, await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#655c42' } }).jpeg().toBuffer());
  const env = { ...process.env, CONNECTOR_TEST_ORIGINAL: photo };
  const failed = [];
  try {
    for (const flag of flags) {
      const name = flag || 'full run';
      const started = Date.now();
      console.log(`\n== ${name}`);
      await clearEmulators();
      const server = await startServer(env);
      const code = await new Promise((resolve) => {
        spawn(process.execPath, [`functions/${PROBE}`, ...(flag ? [flag] : [])], { cwd: root, env, stdio: 'inherit' })
          .once('exit', (status) => resolve(status));
      });
      server.kill();
      await new Promise((resolve) => (server.exitCode !== null || server.signalCode ? resolve() : server.once('exit', resolve)));
      console.log(`== ${name}: ${code === 0 ? 'passed' : 'FAILED'} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
      if (code !== 0) failed.push(name);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  if (failed.length) throw Error(`Connector flows failed: ${failed.join(', ')}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [mode, ...flags] = process.argv.slice(2);
  if (mode === 'unit') {
    process.exitCode = spawnSync(process.execPath, ['--test', ...unitFiles()], { cwd: root, stdio: 'inherit' }).status ?? 1;
  } else if (mode === 'flows') {
    await runFlows(flags.length ? flags : flowFlags());
  } else {
    throw Error('Usage: node scripts/connector-tests.mjs unit|flows');
  }
}
