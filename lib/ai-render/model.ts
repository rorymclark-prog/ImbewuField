// One model authority for the worker request and the picker. Stored maps keep the model that
// actually painted them, so an upgrade cannot relabel a farmer's earlier paid image.
// https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst
export const OPENAI_MAP_MODEL = 'gpt-image-2.5-sunburst';
export const OPENAI_MAP_MODEL_LABEL = 'GPT Image 2.5 Sunburst';

// The picker, both synchronous routes and the background worker share these choices.
// Older clients still request pro-preview. Resolve that alias to the stable Pro endpoint.
export const GEMINI_IMAGE_MODELS = {
  nano3: 'gemini-nano-banana-3',
  pro: 'gemini-3-pro-image',
  'pro-preview': 'gemini-3-pro-image',
  flash: 'gemini-3.1-flash-image',
} as const;
export type GeminiImageModel = keyof typeof GEMINI_IMAGE_MODELS;
export const DEFAULT_GEMINI_IMAGE_MODEL = 'nano3';

export function geminiModelForQuality(quality: 'high' | 'medium' | 'low'): GeminiImageModel {
  // All quality tiers use the current model. Resolution remains controlled separately.
  void quality;
  return DEFAULT_GEMINI_IMAGE_MODEL;
}

export function geminiImageSize(quality: 'high' | 'medium' | 'low'): '1K' | '2K' {
  return quality === 'low' ? '1K' : '2K';
}

export function geminiMapModelLabel(model?: string): string {
  switch (model) {
    case GEMINI_IMAGE_MODELS.nano3: return 'Gemini Nano Banana 3';
    case GEMINI_IMAGE_MODELS.pro: return 'Gemini Nano Banana Pro';
    case 'gemini-3-pro-image-preview': return 'Gemini Nano Banana Pro (preview)';
    case GEMINI_IMAGE_MODELS.flash: return 'Gemini Nano Banana 2';
    default: return 'Gemini';
  }
}

// Nano Banana 3 can default to JPEG for opaque inputs. Protected-region comparison
// and the gallery pipeline expect a lossless PNG, even when imageConfig is omitted.
export const GEMINI_PNG_OUTPUT = {
  responseFormat: { image: { mimeType: 'IMAGE_PNG', delivery: 'INLINE' } },
} as const;

export function isMapModelId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,128}$/.test(value);
}

export function openAiMapModelLabel(model?: string): string {
  return model === OPENAI_MAP_MODEL ? OPENAI_MAP_MODEL_LABEL : model || 'gpt-image-2';
}


/** The edits API requires a 16-pixel grid. Both the request and its registration repair use
 * this exact calculation; a general aspect tolerance would also admit unrelated cropped maps. */
export function openAiMapRequestedSize(width: number, height: number): string {
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) return 'auto';
  const scale = Math.sqrt(3_300_000 / (width * height));
  const w = Math.round(width * scale / 16) * 16;
  const h = Math.round(height * scale / 16) * 16;
  const pixels = w * h;
  return pixels < 655_360 || pixels > 8_294_400 || Math.max(w, h) / Math.min(w, h) > 3
    || Math.max(w, h) > 3840 ? 'auto' : `${w}x${h}`;
}
