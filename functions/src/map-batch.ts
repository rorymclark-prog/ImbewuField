import { PAGE_MARKER, type IllustrationGuide } from '../../lib/ai-render/whole-page';
import { GEMINI_IMAGE_MODELS, geminiModelForQuality, OPENAI_MAP_MODEL } from '../../lib/ai-render/model';
import { MAX_RENDER_SHEETS_PER_JOB, RENDER_SHEET_KEYS } from './render-job-contract';
import { fail, hash } from './connector/policy';

export type Engine = 'openai' | 'gemini';
export type Tier = 'low' | 'medium' | 'high';
export type MapInput = { key: string; sha256: string };
export type MapPack = {
  siteId: string;
  designRevision: string;
  imagery: string;
  imageDigest: string | null;
  guide?: IllustrationGuide;
  reference?: { sha256: string; width: number; height: number };
  style: string;
  view: 'overhead' | 'oblique';
  packId: string;
  sheets: MapInput[];
};
export type Tariff = {
  model: string;
  estimateMicros: number;
  ceilingMicros: number;
  validUntil: number;
};
export function mapModel(engine: Engine, quality: Tier) {
  return engine === 'openai' ? OPENAI_MAP_MODEL : GEMINI_IMAGE_MODELS[geminiModelForQuality(quality)];
}

// A token-price estimate is not a spending limit. Only a current operator-backed
// all-in ceiling can authorise dispatch. No fallback rate, including zero.
export function currentRate(tariff: Tariff | undefined, model: string, now: number): tariff is Tariff {
  return !!tariff && tariff.model === model &&
    Number.isSafeInteger(tariff.validUntil) && tariff.validUntil > now &&
    Number.isSafeInteger(tariff.estimateMicros) && tariff.estimateMicros > 0 &&
    Number.isSafeInteger(tariff.ceilingMicros) && tariff.ceilingMicros >= tariff.estimateMicros;
}

export function pricedMapOptions(
  rates: Partial<Record<Engine, Partial<Record<Tier, Tariff>>>> | undefined,
  now: number,
) {
  return (['openai', 'gemini'] as const).flatMap(engine =>
    (['low', 'medium', 'high'] as const)
      .filter(quality => currentRate(rates?.[engine]?.[quality], mapModel(engine, quality), now))
      .map(quality => ({engine, quality})));
}

export function quoteMaps(
  pack: MapPack,
  keys: string[],
  engine: Engine,
  quality: Tier,
  tariff: Tariff | undefined,
  now: number,
) {
  const model = mapModel(engine, quality);
  if (!currentRate(tariff, model, now) || !Number.isSafeInteger(tariff.ceilingMicros * keys.length))
    fail('A current all-in USD price ceiling is unavailable. No render requested.', 409);
  if (!keys.length || keys.length > RENDER_SHEET_KEYS.length || new Set(keys).size !== keys.length)
    fail('Choose distinct sheets from one prepared set.', 422);
  const sheets = keys.map((key) => {
    const sheet = pack.sheets.find((s) => s.key === key);
    if (!sheet || !(RENDER_SHEET_KEYS as readonly string[]).includes(key))
      fail('Sheet unavailable in this set.', 422);
    return { key, sha256: sheet.sha256 };
  });
  const jobs: MapInput[][] = [];
  for (let i = 0; i < sheets.length; i += MAX_RENDER_SHEETS_PER_JOB)
    jobs.push(sheets.slice(i, i + MAX_RENDER_SHEETS_PER_JOB));
  // A Water-only request must never send the whole design inventory.
  const {guide, ...base} = pack;
  return {
    ...base,
    ...(guide && keys.includes('all') ? {guide} : {}),
    pageContract: PAGE_MARKER,
    sheets,
    jobs,
    engine,
    model,
    quality,
    count: keys.length,
    currency: 'USD',
    estimateMicros: keys.length * tariff.estimateMicros,
    ceilingMicros: keys.length * tariff.ceilingMicros,
    priceExpiry: tariff.validUntil,
  };
}
export type Quote = ReturnType<typeof quoteMaps>;
export function approvalDigest(uid: string, grantId: string, quote: Quote, expiresAt: number) {
  // Firestore map keys may come back in a different order.
  return hash(
    JSON.stringify([
      uid,
      grantId,
      quote.pageContract,
      quote.siteId,
      quote.packId,
      quote.designRevision,
      quote.imageDigest,
      quote.reference && [quote.reference.sha256, quote.reference.width, quote.reference.height],
      ...(quote.guide ? [['illustrated-plan-v1',quote.guide.sha256,quote.guide.features]] : []),
      quote.imagery,
      quote.style,
      quote.view,
      quote.sheets.map((s) => [s.key, s.sha256]),
      quote.engine,
      quote.model,
      quote.quality,
      quote.estimateMicros,
      quote.ceilingMicros,
      quote.priceExpiry,
      expiresAt,
    ]),
  );
}
export function checkApproval(
  quote: Quote,
  approvedDigest: string,
  expectedDigest: string,
  limitMicros: number,
  expiresAt: number,
  now: number,
) {
  if (
    !Number.isSafeInteger(expiresAt) ||
    now >= expiresAt ||
    now >= quote.priceExpiry ||
    !Number.isSafeInteger(limitMicros) ||
    limitMicros < quote.ceilingMicros ||
    approvedDigest !== expectedDigest
  )
    fail('Expired, changed or over-budget batch. Nothing submitted.', 409);
}
