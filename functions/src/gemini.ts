import { imageSize } from 'image-size';
import { PNG } from 'pngjs';
import { DEFAULT_GEMINI_IMAGE_MODEL, GEMINI_IMAGE_MODELS, GEMINI_PNG_OUTPUT, type GeminiImageModel } from '../../lib/ai-render/model';

const MAX_RETRIES = 3;
const MAX_429_RETRIES = 8;
const ATTEMPT_TIMEOUT_MS = 60000;
const MAX_MAP_PIXELS = 16 * 1024 * 1024;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Keep size, aspect and encoding together in the generateContent responseFormat
// for Nano Banana 3. Other models use the older imageConfig string values.
const imageAspects: Record<string, string> = {
  '1:1': 'ONE_BY_ONE', '2:3': 'TWO_BY_THREE', '3:2': 'THREE_BY_TWO',
  '3:4': 'THREE_BY_FOUR', '4:3': 'FOUR_BY_THREE', '4:5': 'FOUR_BY_FIVE',
  '5:4': 'FIVE_BY_FOUR', '9:16': 'NINE_BY_SIXTEEN', '16:9': 'SIXTEEN_BY_NINE',
  '21:9': 'TWENTY_ONE_BY_NINE',
  '1:4': 'ONE_BY_FOUR', '4:1': 'FOUR_BY_ONE', '1:8': 'ONE_BY_EIGHT', '8:1': 'EIGHT_BY_ONE',
};

function boundedMapPngSize(bytes: Buffer) {
  const { type, width, height } = imageSize(bytes);
  if (type !== 'png' || width < 1 || height < 1 || width * height > MAX_MAP_PIXELS) {
    throw new Error('Unsupported map PNG dimensions or format.');
  }
  return { width, height };
}

/**
 * Put the sheet on a supported Gemini canvas and remove the same margins afterwards.
 * The editable map isn't stretched to fit a fixed aspect, and the client still checks
 * registration before it restores protected pixels and measured geometry.
 */
export async function renderGeminiMap(
  key: string,
  source: Buffer,
  prompt: string,
  model: GeminiImageModel,
  imageResolution: '1K' | '2K',
  review?: Buffer,
): Promise<string> {
  const { width, height } = boundedMapPngSize(source);
  let aspectRatio = '1:1';
  let canvasWidth = Math.max(width, height);
  let canvasHeight = canvasWidth;
  for (const ratio of Object.keys(imageAspects)) {
    const [ratioWidth, ratioHeight] = ratio.split(':').map(Number);
    const scale = Math.ceil(Math.max(width / ratioWidth, height / ratioHeight));
    const candidateWidth = scale * ratioWidth;
    const candidateHeight = scale * ratioHeight;
    if (candidateWidth * candidateHeight >= canvasWidth * canvasHeight) continue;
    aspectRatio = ratio;
    canvasWidth = candidateWidth;
    canvasHeight = candidateHeight;
  }
  if (canvasWidth * canvasHeight > MAX_MAP_PIXELS) {
    throw new Error('The map is too large to frame for Gemini.');
  }
  const left = Math.floor((canvasWidth - width) / 2);
  const top = Math.floor((canvasHeight - height) / 2);
  let input = source;
  if (canvasWidth !== width || canvasHeight !== height) {
    const canvas = new PNG({ width: canvasWidth, height: canvasHeight });
    canvas.data.fill(255);
    PNG.bitblt(PNG.sync.read(source), canvas, 0, 0, width, height, left, top);
    input = PNG.sync.write(canvas);
    prompt += '\nThe input has a white margin around the sheet where needed for the output frame. Keep the sheet in its supplied position and leave that margin as paper.';
  }
  const output = await geminiEdit(key, input.toString('base64'), prompt, 0, model,
    { aspectRatio, imageSize: imageResolution }, false, review);
  const bytes = Buffer.from(output, 'base64');
  const rendered = boundedMapPngSize(bytes);
  // Gemini rounds some aspect ratios to whole pixels within its output grid.
  const scaleX = rendered.width / canvasWidth;
  const scaleY = rendered.height / canvasHeight;
  if (Math.abs(scaleX - scaleY) / Math.max(scaleX, scaleY) > 1 / Math.min(rendered.width, rendered.height)) {
    throw new Error('Gemini returned a map with a different aspect ratio than requested.');
  }
  const scale = Math.min(scaleX, scaleY);
  const cropWidth = Math.max(1, Math.round(width * scale));
  const cropHeight = Math.max(1, Math.round(height * scale));
  if (cropWidth === rendered.width && cropHeight === rendered.height) return output;
  const cropLeft = Math.min(Math.round(left * scaleX), rendered.width - cropWidth);
  const cropTop = Math.min(Math.round(top * scaleY), rendered.height - cropHeight);
  const cropped = new PNG({ width: cropWidth, height: cropHeight });
  PNG.bitblt(PNG.sync.read(bytes), cropped, cropLeft, cropTop, cropWidth, cropHeight, 0, 0);
  return PNG.sync.write(cropped).toString('base64');
}

function nanoOutput(config?: { aspectRatio?: string; imageSize?: string }) {
  const { aspectRatio, imageSize } = config ?? {};
  if (aspectRatio && !Object.prototype.hasOwnProperty.call(imageAspects, aspectRatio)) throw new Error('Unsupported map aspect ratio');
  if (imageSize && imageSize !== '1K' && imageSize !== '2K') throw new Error('Unsupported map size');
  return { responseFormat: { image: {
    ...GEMINI_PNG_OUTPUT.responseFormat.image,
    ...(aspectRatio ? { aspectRatio: 'ASPECT_RATIO_' + imageAspects[aspectRatio] } : {}),
    ...(imageSize ? { imageSize: imageSize === '1K' ? 'IMAGE_SIZE_ONE_K' : 'IMAGE_SIZE_TWO_K' } : {}),
  } } };
}

export async function geminiEdit(
  key: string,
  imageB64: string,
  prompt: string,
  attempt = 0,
  model: GeminiImageModel = DEFAULT_GEMINI_IMAGE_MODEL,
  imageConfig?: { aspectRatio?: string; imageSize?: string },
  // Set once we have proof this key/model rejects imageConfig — see the catch below.
  dropImageConfig = false,
  review?: Buffer,
): Promise<string> {
  const output = model === 'nano3' ? nanoOutput(imageConfig)
    : imageConfig && !dropImageConfig ? { imageConfig } : {};
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ATTEMPT_TIMEOUT_MS);
  let res: Response;
  try {
    // NO GEMINI-ONLY CLAUSE. This used to prepend "FINAL RULE: DO NOT alter the house footprint,
    // driveway, boundary line or any traced structure. They must remain pixel-identical to the
    // source image." — a rule gpt-image-2 never sees, on a branch that had never run in production.
    //
    // The first real Gemini render is what showed why that is not a free safety net. The composed
    // sheet is [gutter][map][gutter][legend]: the gutters are RESERVED BLANK CREAM PAPER by design,
    // and there is an empty NOTES box. Asked to paint the page while also forbidden to alter it,
    // Gemini did the honest thing and refused — finishReason STOP, with: "it contains several empty
    // white boxes that I am not able to replace with the required elements while still adhering to
    // the 'do not alter' policy." A blank panel it was told to leave alone reads as a placeholder it
    // was told to fill, and the two instructions cannot both be satisfied.
    //
    // gpt-image-2 renders the same composite without complaint precisely because it never received
    // this clause. Geometry is protected by the PROTECT MASK and by the app compositing exact
    // elements back on top afterwards — mechanisms that hold regardless of what any model is asked.
    // An extra sentence on one engine only was never what was keeping the house in place; it was
    // just the one difference between the engine that works and the engine that did not.
    //
    // Same lesson as the responseModalities fix: where a never-run path diverges from the proven
    // one, the proven one wins.
    const strictPrompt = prompt;
    
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_IMAGE_MODELS[model]}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: strictPrompt },
            { inlineData: { mimeType: "image/png", data: imageB64 } },
            ...(review ? [{ inlineData: { mimeType: "image/jpeg", data: review.toString('base64') } }] : [])
          ]
        }],
        generationConfig: {
          responseModalities: ['IMAGE', 'TEXT'],
          ...output,
        }
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (attempt < MAX_RETRIES) {
      await sleep(1500 * (attempt + 1));
      return geminiEdit(key, imageB64, prompt, attempt + 1, model, imageConfig, dropImageConfig, review);
    }
    throw new Error(`gemini network/abort: ${String(e)}`);
  }
  clearTimeout(timer);

  if (res.status === 429 && attempt < MAX_429_RETRIES) {
    const ra = Number(res.headers.get('retry-after'));
    const wait = Number.isFinite(ra) && ra > 0 ? ra * 1000 : 30_000 + Math.floor(Math.random() * 15_000);
    await sleep(wait);
    // Transient failures must not silently change the sheet's aspect ratio or paid resolution,
    // nor reintroduce a config field this model has already rejected.
    return geminiEdit(key, imageB64, prompt, attempt + 1, model, imageConfig, dropImageConfig, review);
  }
  if (res.status >= 500 && attempt < MAX_RETRIES) {
    await sleep(2000 * (attempt + 1));
    return geminiEdit(key, imageB64, prompt, attempt + 1, model, imageConfig, dropImageConfig, review);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // The legacy Flash imageConfig escape hatch. If this key or model does not know the field, the request
    // 400s naming it — retry once without, so asking for parity can never cost us the render
    // that already worked. Any other 400 is a real error and still throws.
    if (model === 'flash' && res.status === 400 && imageConfig && !dropImageConfig && /imageConfig|aspectRatio|imageSize|image_config/i.test(detail)) {
      return geminiEdit(key, imageB64, prompt, attempt, model, imageConfig, true, review);
    }
    throw new Error(`Gemini ${res.status}: ${detail.slice(0, 200)}`);
  }
  
  const data = await res.json() as any;
  const parts = data?.candidates?.[0]?.content?.parts;
  const imagePart = parts?.find((p: any) => !p.thought && p.inlineData?.mimeType?.startsWith('image/'));
  if (model === 'nano3' && imagePart && imagePart.inlineData.mimeType !== 'image/png') {
    throw new Error('Gemini returned an incompatible map format. A PNG is required.');
  }
  
  if (!imagePart?.inlineData?.data) {
    // SAY WHY. A 200 with no image is the model declining, or a safety block, or a modality config
    // it did not honour — three very different problems that all look identical as "no image", and
    // this branch has never run in production, so its first real failure is the one that has to be
    // readable. The reason is right there in the response; carry it.
    const reason = data?.candidates?.[0]?.finishReason;
    const said = parts?.filter((p: any) => typeof p?.text === 'string').map((p: any) => p.text).join(' ').trim();
    const blocked = data?.promptFeedback?.blockReason;
    const why = [
      blocked ? `blocked: ${blocked}` : '',
      reason ? `finishReason: ${reason}` : '',
      said ? `model said: ${said.slice(0, 300)}` : '',
    ].filter(Boolean).join(' | ');
    throw new Error(`Gemini returned no image${why ? ` (${why})` : ' (no reason given)'}`);
  }
  return imagePart.inlineData.data;
}
