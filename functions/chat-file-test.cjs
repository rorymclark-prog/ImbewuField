const assert = require('node:assert/strict');
const { test } = require('node:test');
const { PNG } = require('pngjs');
const { readChatFile } = require('./lib/functions/src/connector/chat-file.js');

const photo = new PNG({ width: 400, height: 320 });
photo.data.fill(127);
const original = PNG.sync.write(photo, { deflateLevel: 0 });
const attachment = {
  download_url: 'https://files.oaiusercontent.com/photo?token=signed-secret',
  file_id: 'file_zM4',
};

test('reads exact bytes of a real PNG beyond the MCP base64 limit', async t => {
  assert.ok(original.byteLength > 320 * 1024);
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, attachment.download_url);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    return new Response(original, {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(original.byteLength) },
    });
  });
  const result = await readChatFile({ ...attachment, file_name: 'Drone photo.png' });
  assert.deepEqual(result, { bytes: original, mime: 'image/png', name: 'Drone photo.png' });
  assert.equal(fetch.mock.callCount(), 1);
});

test('accepts a permitted host and derives a safe name when no usable name arrives', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(original));
  for (const [hostname, file_name] of [
    ['files.openai.com', '../private.png'],
    ['cdn.oaiusercontent.com', undefined],
  ]) {
    const file = { download_url: `https://${hostname}/photo`, file_id: attachment.file_id, file_name };
    const result = await readChatFile(file);
    assert.equal(result.name, 'chat-attachment.png');
  }
});

test('rejects unauthorized URLs before attempting any request', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(original));
  await assert.rejects(() => readChatFile({ ...attachment, file_id: ' ' }), { status: 400 });
  for (const download_url of [
    'not a URL',
    'http://files.oaiusercontent.com/photo',
    'https://files.oaiusercontent.com.attacker.test/photo',
    'https://.oaiusercontent.com/photo',
    'https://notoaiusercontent.com/photo',
    'https://openai.com/photo',
    'https://evil.files.openai.com/photo',
    'https://192.0.2.1/photo',
    'https://files.oaiusercontent.com:444/photo',
    'https://someone:password@files.oaiusercontent.com/photo',
    'https://files.oaiusercontent.com/photo#fragment',
  ]) {
    await assert.rejects(() => readChatFile({ ...attachment, download_url }), { status: 400 });
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('does not follow a redirect or expose a blocked or expired URL', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.redirect, 'error');
    return new Response(null, { status: 302, headers: { Location: 'https://attacker.test/' } });
  });
  await assert.rejects(() => readChatFile(attachment), { status: 422 });
  fetch.mock.mockImplementation(async url => { throw new Error(url.href); });
  await assert.rejects(() => readChatFile(attachment), error => {
    assert.equal(error.status, 422);
    assert.doesNotMatch(error.message, /signed-secret/);
    assert.equal(error.cause, undefined);
    return true;
  });
});

test('rejects HTML and MIME claims that disagree with the original bytes', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(original, {
    headers: { 'Content-Type': 'text/html' },
  }));
  await assert.rejects(() => readChatFile(attachment), { status: 415 });
  fetch.mock.mockImplementation(async () => new Response(original, {
    headers: { 'Content-Type': 'image/jpeg' },
  }));
  await assert.rejects(() => readChatFile(attachment), { status: 415 });
  fetch.mock.mockImplementation(async () => new Response(original));
  await assert.rejects(() => readChatFile({ ...attachment, mime_type: 'image/jpeg' }), { status: 415 });
  fetch.mock.mockImplementation(async () => new Response('<html>download expired</html>', {
    headers: { 'Content-Type': 'application/octet-stream' },
  }));
  await assert.rejects(() => readChatFile(attachment), { status: 415 });
});

test('rejects a partial response and incorrect declared length', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(original, { status: 206 }));
  await assert.rejects(() => readChatFile(attachment), { status: 422 });
  fetch.mock.mockImplementation(async () => new Response(original, {
    headers: { 'Content-Length': String(original.byteLength + 1) },
  }));
  await assert.rejects(() => readChatFile(attachment), { status: 422 });
});

test('enforces the size limit with or without a content length', async t => {
  const oversized = 25 * 1024 * 1024 + 1;
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(original, {
    headers: { 'Content-Length': String(oversized) },
  }));
  await assert.rejects(() => readChatFile(attachment), { status: 413 });

  fetch.mock.mockImplementation(async (_url, { signal }) => {
    let chunks = 0;
    const megabyte = new Uint8Array(1024 * 1024);
    return new Response(new ReadableStream({
      pull(controller) {
        if (chunks++ === 0) controller.enqueue(original);
        else controller.enqueue(megabyte);
      },
      start(controller) {
        signal.addEventListener('abort', () => controller.close(), { once: true });
      },
    }));
  });
  await assert.rejects(() => readChatFile(attachment), { status: 413 });
  assert.equal(fetch.mock.callCount(), 2);
});

test('aborts a stalled response without exposing its network error', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(globalThis, 'fetch', async (_url, { signal }) => new Response(new ReadableStream({
    start(controller) {
      signal.addEventListener('abort', () => controller.error(new Error(attachment.download_url)), { once: true });
    },
  })));
  const pending = assert.rejects(() => readChatFile(attachment), error => {
    assert.equal(error.status, 422);
    assert.doesNotMatch(error.message, /signed-secret/);
    return true;
  });
  await Promise.resolve();
  t.mock.timers.tick(30_000);
  await pending;
});
