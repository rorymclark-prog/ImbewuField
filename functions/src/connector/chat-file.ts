import { fail, originalType } from './policy';

const MAX_BYTES = 25 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 30_000;
const EXTENSIONS = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
} as const;
const SUPPORTED_TYPES = Object.keys(EXTENSIONS) as (keyof typeof EXTENSIONS)[];

const DOWNLOAD_FAILED = 'ChatGPT could not provide this file. Attach it again and retry.';
const OVER_LIMIT = 'Choose an original no larger than 25 MiB.';
const WRONG_TYPE = 'ChatGPT did not provide a matching JPEG, PNG, WebP or PDF original.';

type ChatFile = {
  download_url: string;
  file_id: string;
  mime_type?: string;
  file_name?: string;
};

function trustedDownload(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail('Attach the original file in ChatGPT.');
  }
  const providerHost = url.hostname === 'files.openai.com'
    || /^(?:[a-z0-9-]+\.)+oaiusercontent\.com$/.test(url.hostname);
  if (url.protocol !== 'https:' || !providerHost || url.port || url.username || url.password || url.hash) {
    fail('Attach the original file in ChatGPT.');
  }
  return url;
}

function specificType(header?: string | null): string | undefined {
  const mime = header?.split(';', 1)[0].trim().toLowerCase();
  return mime && mime !== 'application/octet-stream' ? mime : undefined;
}

export async function readChatFile(file: ChatFile): Promise<{ bytes: Buffer; mime: string; name: string }> {
  if (!file.file_id.trim() || file.file_id.length > 512 || file.download_url.length > 16384)
    fail('Attach the original file in ChatGPT.');
  const url = trustedDownload(file.download_url);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    // The URL is a short-lived credential. Do not retain it or propagate network errors.
    const response = await fetch(url, {
      redirect: 'error',
      credentials: 'omit',
      signal: controller.signal,
    }).catch(() => fail(DOWNLOAD_FAILED, 422));
    if (response.status !== 200 || !response.body) fail(DOWNLOAD_FAILED, 422);

    const claimedType = specificType(file.mime_type);
    const responseType = specificType(response.headers.get('content-type'));
    if ([claimedType, responseType].some(type => type && !Object.hasOwn(EXTENSIONS, type))) {
      fail(WRONG_TYPE, 415);
    }

    const contentLength = response.headers.get('content-length');
    const declaredBytes = contentLength === null ? null : Number(contentLength);
    if (declaredBytes !== null && declaredBytes > MAX_BYTES) fail(OVER_LIMIT, 413);

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read().catch(() => fail(DOWNLOAD_FAILED, 422));
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) fail(OVER_LIMIT, 413);
      chunks.push(value);
    }

    // Fetch may decompress the HTTP response before exposing the file.
    if (declaredBytes !== null && !response.headers.get('content-encoding') && size !== declaredBytes) {
      fail(DOWNLOAD_FAILED, 422);
    }

    const bytes = Buffer.concat(chunks, size);
    const mime = SUPPORTED_TYPES.find(type => originalType(bytes, type));
    if (!mime || (claimedType && claimedType !== mime) || (responseType && responseType !== mime)) {
      fail(WRONG_TYPE, 415);
    }
    const filename = file.file_name?.trim();
    const name = filename && filename.length <= 180 && filename !== '.' && filename !== '..'
      && !/[\\/\x00-\x1f\x7f]/.test(filename)
      ? filename
      : `chat-attachment.${EXTENSIONS[mime]}`;
    return { bytes, mime, name };
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
