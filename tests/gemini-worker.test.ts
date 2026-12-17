import test, { type TestContext } from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { geminiEdit, renderGeminiMap } from '../functions/src/gemini.ts';
import { GEMINI_IMAGE_MODELS, geminiImageSize, geminiModelForQuality } from '../lib/ai-render/model.ts';
import { assertMatchingImageAspects } from '../lib/image-producer.ts';

test('each Studio tier sends its advertised model and size without mistaking a thought image for the map', async (t) => {
  const calls: Array<{ url: string; config: any }> = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    calls.push({ url, config: JSON.parse(String(init.body)).generationConfig });
    return Response.json({ candidates: [{ content: { parts: [
      { thought: true, inlineData: { mimeType: 'image/png', data: 'draft' } },
      { inlineData: { mimeType: 'image/png', data: 'final' } },
    ] } }] });
  });
  for (const [quality, model, size] of [
    ['high', 'gemini-nano-banana-3', '2K'],
    ['medium', 'gemini-nano-banana-3', '2K'],
    ['low', 'gemini-nano-banana-3', '1K'],
  ] as const) {
    const result = await geminiEdit('fake_key', 'source', 'map', 0, geminiModelForQuality(quality),
      { aspectRatio: '4:3', imageSize: geminiImageSize(quality) });
    assert.equal(result, 'final');
    const { url, config } = calls.at(-1)!;
    assert.equal(url, `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`);
    assert.equal(config.imageConfig, undefined);
    assert.deepEqual(config.responseFormat.image, {
      mimeType: 'IMAGE_PNG', delivery: 'INLINE', aspectRatio: 'ASPECT_RATIO_FOUR_BY_THREE',
      imageSize: size === '1K' ? 'IMAGE_SIZE_ONE_K' : 'IMAGE_SIZE_TWO_K',
    });
  }
  assert.equal(calls.length, 3);
});

test('a rejected Nano Banana 3 size cannot silently buy a different resolution', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response('Unsupported imageConfig', { status: 400 }));
  await assert.rejects(geminiEdit('fake_key', 'source', 'map', 0, 'nano3', { imageSize: '2K' }), /Gemini 400/);
  assert.equal(fetch.mock.callCount(), 1);
});

function solidPng(width: number, height: number, colour: number): PNG {
  const png = new PNG({ width, height });
  png.data.fill(colour);
  return png;
}

function pngResponse(png: PNG) {
  return Response.json({ candidates: [{ content: { parts: [
    { inlineData: { mimeType: 'image/png', data: PNG.sync.write(png).toString('base64') } },
  ] } }] });
}

test('a 1920 × 2083 map passes Studio registration after the Nano Banana 3 square margin is removed', async (t) => {
  const source = solidPng(1920, 2083, 42);
  const sourceBytes = PNG.sync.write(source);
  for (const [imageResolution, side, cropWidth] of [['1K', 1024, 944], ['2K', 2048, 1888]] as const) {
    const renderWidth = Math.round(side * source.width / source.height);
    const renderLeft = Math.round(side * 81 / source.height);
    const render = solidPng(side, side, 255);
    PNG.bitblt(solidPng(renderWidth, side, 82), render, 0, 0, renderWidth, side, renderLeft, 0);
    const fetch = t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      const padded = PNG.sync.read(Buffer.from(body.contents[0].parts[1].inlineData.data, 'base64'));
      assert.deepEqual([padded.width, padded.height], [source.height, source.height]);
      assert.equal(padded.data[0], 255);
      assert.equal(padded.data[81 * 4], 42);
      assert.equal(padded.data[2001 * 4], 255);
      assert.equal(body.generationConfig.responseFormat.image.aspectRatio, 'ASPECT_RATIO_ONE_BY_ONE');
      return pngResponse(render);
    });
    const map = await renderGeminiMap('fake_key', sourceBytes, 'draw the sheet', 'nano3', imageResolution);
    fetch.mock.restore();
    const registered = PNG.sync.read(Buffer.from(map, 'base64'));
    assert.deepEqual([registered.width, registered.height], [cropWidth, side]);
    assertMatchingImageAspects(source, registered);
    assert.ok(registered.data.every((byte) => byte === 82), 'crop removes the margins with no pixel resampling');
  }
});

test('a different provider aspect fails instead of producing a stretched map', async (t) => {
  const source = PNG.sync.write(solidPng(90, 60, 42));
  t.mock.method(globalThis, 'fetch', async () => pngResponse(solidPng(64, 64, 82)));
  await assert.rejects(renderGeminiMap('fake_key', source, 'draw the sheet', 'nano3', '1K'), /different aspect ratio/);
});

test('a supported sheet aspect and matching return pass through without rewriting pixels', async (t) => {
  const source = PNG.sync.write(solidPng(90, 60, 42));
  const expected = PNG.sync.write(solidPng(120, 80, 82)).toString('base64');
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.equal(body.contents[0].parts[1].inlineData.data, source.toString('base64'));
    return pngResponse(solidPng(120, 80, 82));
  });
  assert.equal(await renderGeminiMap('fake_key', source, 'draw the sheet', 'nano3', '1K'), expected);
});

test('geminiEdit sends the correct shape and strict prompt', async (t) => {
  let fetchCall: any;

  // Mock global fetch
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    fetchCall = { url, init };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{
          content: {
            parts: [{
              inlineData: {
                mimeType: "image/png",
                data: "dummyb64"
              }
            }]
          }
        }]
      })
    } as any;
  };

  try {
    const res = await geminiEdit('fake_key', 'image_data', 'user prompt');
    assert.equal(res, 'dummyb64');

    assert.ok(fetchCall, 'fetch was called');
    // The worker asks an IMAGE model for an image. It used to ask gemini-2.5-flash, a text model,
    // for responseModalities:["IMAGE"] — a call that cannot succeed, and whose failure is
    // indistinguishable from a bad key or an outage. This test pinned that mistake in place, so it
    // now pins the opposite: whatever model id is used here must be one of the image models.
    assert.equal(fetchCall.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-nano-banana-3:generateContent');
    assert.ok(
      Object.values(GEMINI_IMAGE_MODELS).some((id) => fetchCall.url.includes(`/models/${id}:`)),
      'the worker must call a Gemini model that can return an image',
    );
    assert.equal(fetchCall.init.method, 'POST');
    assert.equal(fetchCall.init.headers['x-goog-api-key'], 'fake_key');
    
    const body = JSON.parse(fetchCall.init.body);
    
    // Ensure no mask property anywhere
    assert.strictEqual(body.mask, undefined);
    
    // Check parts
    const parts = body.contents[0].parts;
    assert.equal(parts.length, 2);
    
    // THE PROMPT IS THE CALLER'S, VERBATIM — no engine-specific additions.
    //
    // This asserted that a Gemini-only "FINAL RULE: DO NOT alter the house footprint…" was
    // prepended. The first real Gemini render is what proved that rule was not a free safety net:
    // the composed sheet reserves blank cream gutters and an empty NOTES box by design, so a model
    // told to paint the page AND forbidden to alter it refused outright — finishReason STOP, "it
    // contains several empty white boxes that I am not able to replace with the required elements
    // while still adhering to the 'do not alter' policy." gpt-image-2 renders the same composite
    // happily, because it never received the clause.
    //
    // Geometry is held by the protect mask and by the app compositing exact elements back on top,
    // not by a sentence one engine gets and the other does not. Divergence between a never-run path
    // and a proven one is the defect this file keeps producing; pin the absence of it.
    assert.equal(parts[0].text, 'user prompt', 'the caller\'s prompt must reach Gemini unmodified');
    assert.doesNotMatch(parts[0].text, /FINAL RULE|pixel-identical/);
    
    // Image data verification
    assert.equal(parts[1].inlineData.mimeType, 'image/png');
    assert.equal(parts[1].inlineData.data, 'image_data');

    // MODALITIES — pinned to the route that actually works, not to a literal.
    //
    // This assertion used to read `['IMAGE']`, which is just the code restated: it would have gone
    // on passing however wrong the value was. The worker's Gemini branch has never run in
    // production, so nothing about it is known-good; app/api/ai-render/route.ts, by contrast, has
    // returned real images against this key. Where the two disagreed, the proven one wins — and a
    // rejected modality config fails indistinguishably from a bad key, so this must not drift again.
    const routeSrc = readFileSync(new URL('../app/api/ai-render/route.ts', import.meta.url), 'utf8');
    const routeModalities = routeSrc.match(/responseModalities:\s*\[([^\]]+)\]/)?.[1]
      ?.split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, ''));
    assert.ok(routeModalities?.length, 'could not read the working route\'s responseModalities');
    assert.deepEqual(
      body.generationConfig.responseModalities,
      routeModalities,
      'the worker must ask for the same modalities as the route that is known to return images',
    );
    assert.deepEqual(body.generationConfig.responseModalities, ['IMAGE', 'TEXT']);

  } finally {
    global.fetch = originalFetch;
  }
});

// Exercise the actual retry requests without a provider call or waiting through backoff. The
// timeout for each fetch remains in place; only the retry delay is shortened in these tests.
function skipRetryDelays(t: TestContext) {
  const originalSetTimeout = globalThis.setTimeout;
  t.mock.method(globalThis, 'setTimeout', (callback: (...args: any[]) => void, delay?: number, ...args: any[]) =>
    originalSetTimeout(callback, delay === 60_000 ? delay : 0, ...args));
}

function renderedImageResponse() {
  return Response.json({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'rendered-image' } }] } }],
  });
}

for (const failure of ['network', 429, 503] as const) {
  test(`a ${failure} retry preserves the requested model, sheet aspect and output size`, async (t) => {
    skipRetryDelays(t);
    const requests: Array<{ url: string; body: any }> = [];
    t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
      requests.push({ url: String(url), body: JSON.parse(String(init.body)) });
      if (requests.length === 1) {
        if (failure === 'network') throw new Error('simulated connection reset');
        return new Response('temporary failure', { status: failure, headers: { 'retry-after': '1' } });
      }
      return renderedImageResponse();
    });
    const imageConfig = { aspectRatio: '4:3', imageSize: '2K' };
    assert.equal(await geminiEdit('fake_key', 'source-image', 'draw this saved map', 0, 'pro-preview', imageConfig), 'rendered-image');
    assert.equal(requests.length, 2);
    for (const request of requests) {
      assert.ok(request.url.includes(GEMINI_IMAGE_MODELS['pro-preview']));
      assert.deepEqual(request.body.generationConfig.imageConfig, imageConfig);
      assert.deepEqual(request.body.contents, requests[0].body.contents);
    }
  });
}

test('transient retries keep the unsupported-config fallback after a model explicitly rejects it', async (t) => {
  skipRetryDelays(t);
  const configs: unknown[] = [];
  const statuses = [400, 429, 503, 200];
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    configs.push(JSON.parse(String(init.body)).generationConfig.imageConfig);
    const status = statuses[configs.length - 1];
    return status === 200
      ? renderedImageResponse()
      : new Response(status === 400 ? 'Unsupported imageConfig' : 'temporary failure', {
        status, headers: { 'retry-after': '1' },
      });
  });
  const imageConfig = { aspectRatio: '3:2', imageSize: '1K' };
  assert.equal(await geminiEdit('fake_key', 'source-image', 'draw this saved map', 0, 'flash', imageConfig), 'rendered-image');
  assert.deepEqual(configs, [imageConfig, undefined, undefined, undefined]);
});

test('a 400 unrelated to image configuration does not silently remove the chosen output settings', async (t) => {
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    calls += 1;
    return new Response('Invalid source image', { status: 400 });
  });
  await assert.rejects(
    geminiEdit('fake_key', 'source-image', 'draw this saved map', 0, 'flash', { aspectRatio: '3:2', imageSize: '1K' }),
    /Gemini 400: Invalid source image/,
  );
  assert.equal(calls, 1);
});

test('Gemini receives the reviewed illustration after the original plan', async () => {
  const previous = globalThis.fetch;
  let seen: unknown;
  globalThis.fetch = async (_url, init) => {
    seen = JSON.parse(String(init?.body)).contents[0].parts.map((p:{inlineData?:{data:string}})=>p.inlineData?.data).filter(Boolean);
    return new Response(JSON.stringify({candidates:[{content:{parts:[{inlineData:{mimeType:'image/png',data:'done'}}]}}]}));
  };
  try {
    assert.equal(await geminiEdit('test','original','guides',0,'flash',undefined,false,Buffer.from('review')),'done');
    assert.deepEqual(seen,['original',Buffer.from('review').toString('base64')]);
  } finally {globalThis.fetch=previous;}
});
