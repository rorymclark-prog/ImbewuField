// Paid edits must use the requested quality, and ambiguous provider failures
// must never trigger a second paid request. Previously retries could also raise the tier.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { OPENAI_MAP_MODEL, openAiMapRequestedSize } from '../lib/ai-render/model.ts';
import { pngDims } from '../functions/src/image-dimensions.ts';

const source = readFileSync(new URL('../functions/src/index.ts', import.meta.url), 'utf8');

/** Comments are stripped before scanning, so the explanation above cannot trip its own guard. */
const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('a paid edit never recursively dispatches after a provider failure', () => {
  assert.doesNotMatch(code, /return openaiEdit\(/, 'a failed request might have been billed; do not silently make another');
});

test('the quality parameter still defaults to high for pre-field job docs', () => {
  // If this ever changes the comment above is stale — the default is deliberate, the LEAK was not.
  assert.match(
    code,
    /quality:\s*'high'\s*\|\s*'medium'\s*\|\s*'low'\s*=\s*'high'/,
    'openaiEdit no longer defaults quality to high; update this guard and its rationale.',
  );
});


test('paid map edits use GPT Image 2.5 while preserving the chosen quality and protect mask', async () => {
  // Run the actual worker request builder with a fake transport. A picker-label-only upgrade,
  // an old model on the wire, or a lost quality/mask must all fail without buying an image.
  const requestSource = source.slice(source.indexOf('function jpegDims('), source.indexOf('// Patch one sheet'));
  const compiled = ts.transpileModule(requestSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const calls: Array<{ url: string; body: FormData }> = [];
  const edit = new Function('OPENAI_MAP_MODEL', 'openAiMapRequestedSize', 'pngDims', 'ATTEMPT_TIMEOUT_MS', 'MAX_RETRIES', 'MAX_429_RETRIES',
    'friendlyProviderError', 'sleep', 'fetch', `${compiled}; return openaiEdit;`)(
      OPENAI_MAP_MODEL, openAiMapRequestedSize, pngDims, 1000, 0, 0, () => 'provider failure', async () => {},
      async (url: string, init: RequestInit) => {
        calls.push({ url, body: init.body as FormData });
        return { ok: true, status: 200, json: async () => ({ data: [{ b64_json: 'painted-image' }] }) };
      },
    );
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(0x0d0a1a0a, 4);
  png.writeUInt32BE(13, 8);
  png.write('IHDR', 12, 'ascii');
  png.writeUInt32BE(1600, 16);
  png.writeUInt32BE(1000, 20);
  for (const quality of ['low', 'medium', 'high']) {
    assert.equal(await edit('fake-key', png.toString('base64'), 'Saved geometry only', png.toString('base64'), null, 0, quality), 'painted-image');
    const call = calls.at(-1)!;
    assert.equal(call.url, 'https://api.openai.com/v1/images/edits');
    assert.equal(call.body.get('model'), 'gpt-image-2.5-sunburst');
    assert.equal(call.body.get('quality'), quality);
    assert.equal(call.body.get('n'), '1');
    assert.equal(call.body.get('output_format'), 'png');
    assert.equal(call.body.get('prompt'), 'Saved geometry only');
    assert.ok(call.body.get('image[]') instanceof Blob);
    assert.ok(call.body.get('mask') instanceof Blob);
    const [w, h] = String(call.body.get('size')).split('x').map(Number);
    assert.equal(w % 16, 0);
    assert.equal(h % 16, 0);
    assert.ok(Math.abs(w / h - 1.6) < 0.02);
  }
  assert.equal(calls.length, 3);
  for (const failure of ['network', 429, 503] as const) {
    let attempts = 0;
    const failingEdit = new Function('OPENAI_MAP_MODEL', 'openAiMapRequestedSize', 'pngDims', 'ATTEMPT_TIMEOUT_MS',
      'friendlyProviderError', 'fetch', `${compiled}; return openaiEdit;`)(
        OPENAI_MAP_MODEL, openAiMapRequestedSize, pngDims, 1000, () => 'provider failure',
        async (_url: string, init: RequestInit) => {
          attempts++;
          assert.equal((init.body as FormData).get('quality'), 'low');
          if (failure === 'network') throw new Error('simulated reset');
          return new Response('temporary failure', { status: failure });
        },
    );
    await assert.rejects(failingEdit('fake-key', png.toString('base64'), 'Saved geometry only', undefined, null, 0, 'low'));
    assert.equal(attempts, 1, 'a new paid request needs a new user decision');
  }

  const {correctionInstructions} = await import('../lib/map-correction-pins.ts');
  const notes = ['Remove the fence across the vegetable beds'];
  await edit('fake-key',png.toString('base64'),correctionInstructions(notes),undefined,
    {review:Buffer.from('numbered previous illustration')},0,'medium');
  const reviewed = calls.at(-1)!.body;
  assert.equal(reviewed.get('quality'),'medium');
  assert.equal(reviewed.getAll('image[]').length,2);
  assert.equal(await (reviewed.getAll('image[]')[1] as Blob).text(),'numbered previous illustration');
  assert.match(String(reviewed.get('prompt')),/Pin 1: "Remove the fence across the vegetable beds"/);
  assert.equal(reviewed.has('mask'),false);
  assert.throws(() => correctionInstructions([]));

  assert.match(source, /if \(job\.engine === 'openai'\) await ref\.update\(\{ model: OPENAI_MAP_MODEL \}\)/,
    'the worker must stamp the same actual model it sends to OpenAI');
});
