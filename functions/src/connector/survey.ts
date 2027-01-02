import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { digest, edit, revision, savedPlace, selected, type Tool } from './authoring';
import { fail, identifier, record } from './policy';
import type { ConnectorStorage } from './storage';

const choices = <T extends [string, ...string[]]>(values: T) =>
  z
    .array(z.enum(values))
    .max(values.length)
    .refine(
      (a) => new Set(a).size === a.length && (a.length < 2 || !(a.includes('none') || a.includes('nothing'))),
      'Use each choice once and keep none separate from other choices.'
    );
const area = z.number().nonnegative().nullable();
const answers = z
  .object({
    siteType: z.enum(['homestead', 'community']),
    reportPurpose: z.enum(['potential', 'complete']),
    adults: z.enum(['1', '2-5', '6-10', '10+']),
    memberCount: z.enum(['Under 20', '20–50', '50+']),
    goals: choices(['food', 'income', 'soil', 'education']),
    waterSource: choices(['municipal', 'borehole', 'river', 'rainwater', 'grey', 'none']),
    waterDelivery: choices(['drip', 'sprinkler', 'piped', 'gravity', 'bucket', 'flood', 'none']),
    waterStorage: choices(['jojo', 'dam', 'pond', 'cistern', 'none']),
    roofMainM2: area,
    roofSecondaryM2: area,
    hasGutters: z.boolean(),
    existingGrowingAreaM2: area,
    landPrepMethod: z.enum(['hand', 'tractor', 'animal', 'none']),
    soilCondition: z.enum(['healthy', 'compacted', 'sandy', 'clay', 'unknown']),
    soilAmendments: choices(['compost', 'kraal-manure', 'mulch', 'commercial-fert', 'none']),
    hasFencing: z.enum(['full', 'partial', 'none']),
    existingCrops: choices(['vegetables', 'fruit-trees', 'herbs', 'indigenous', 'fodder', 'grain', 'nothing']),
    livestock: choices(['chickens', 'goats', 'cattle', 'pigs', 'bees', 'none']),
    otherInfra: choices(['shade-tunnel', 'greenhouse', 'compost-bay', 'shed', 'kraal']),
    farmingPractice: z.enum(['organic', 'mostly-organic', 'conventional', 'experimenting']),
    challenges: choices(['drought', 'pests', 'soil', 'water', 'funding', 'labour', 'flooding', 'market', 'none']),
    isCommercial: z.boolean(),
    marketType: z.enum(['farm-stall', 'local-market', 'wholesale', 'not-sure']),
    productionConditions: z
      .object({
        frost: z.enum(['yes', 'no', 'unknown']).optional(),
        frostMonths: z.array(z.number().int().min(1).max(12)).max(12).optional(),
        drySeasonWater: z.enum(['reliable', 'limited', 'rain-only', 'unknown']).optional(),
        drainage: z.enum(['drains-well', 'stays-wet', 'unknown']).optional(),
        sunlight: z.enum(['full-sun', 'part-shade', 'mostly-shade', 'unknown']).optional(),
      })
      .strict(),
    notes: z.string().max(4000),
  })
  .strict()
  .partial();
const required = [
  'siteType',
  'goals',
  'landPrepMethod',
  'soilCondition',
  'waterSource',
  'waterDelivery',
  'farmingPractice',
  'challenges',
  'hasGutters',
  'isCommercial',
] as const;
type Fields = Record<string, any>;
export function surveyGaps(data: Fields) {
  return required.filter((k) => data[k] == null || data[k] === '' || (Array.isArray(data[k]) && !data[k].length));
}
function current(data: Fields | undefined, placeId: string | null, siteId: string) {
  const all = record(data?.surveys ?? {});
  if (placeId) identifier(placeId);
  const old = all[siteId] ?? (placeId && Object.prototype.hasOwnProperty.call(all, placeId) ? all[placeId] : null);
  if (old !== null) {
    record(old);
    if ((old.siteId && old.siteId !== siteId) || (old.placeId && placeId && old.placeId !== placeId))
      fail('Survey belongs to another place. Check it in ImbewuField.', 409);
  }
  return old;
}
function mergeAnswers(base: Fields, patch: Fields) {
  const next = { ...base, ...patch };
  if (patch.productionConditions)
    next.productionConditions = { ...base.productionConditions, ...patch.productionConditions };
  for (const [k, v] of [
    ['roofMainM2', 'roofAreaSource'],
    ['roofSecondaryM2', 'roofSecondarySource'],
    ['existingGrowingAreaM2', 'existingGrowingAreaSource'],
  ]) {
    if (patch[k] !== undefined) {
      if (patch[k] === null) delete next[v];
      else next[v] = 'manual';
    }
  }
  if (next.productionConditions?.frostMonths?.length && next.productionConditions.frost !== 'yes')
    fail('Check frost observations before including months.');
  if (next.marketType && next.isCommercial === false) fail('Check the market and commercial answers together.');
  if (next.memberCount && next.siteType === 'homestead') fail('Member count is for community sites.');
  return next;
}

export function surveyDraftRef(store: ConnectorStorage, uid: string, id: string) {
  return store.ref('survey_drafts', JSON.stringify([uid, id]));
}

// Drafts can guide a visit without becoming submitted facts or leaking to a read-only assistant.
export async function surveyReview(store: ConnectorStorage, uid: string, id: string, survey: Fields | null) {
  const draft = (await surveyDraftRef(store, uid, id).get()).data();
  return draftState(survey, draft);
}
function draftState(survey: Fields | null, draft?: Fields | null) {
  const stale = !!draft && draft.base !== digest(survey ?? null);
  const missing = surveyGaps({ ...survey, ...(!stale ? draft?.answers : {}) });
  const pending = surveyGaps(survey ?? {}).filter(k => !missing.includes(k));
  return { status: stale ? 'stale' : draft ? 'draft' : 'none', missing, pending };
}

export function registerSurvey(tool: Tool, store: ConnectorStorage) {
  const ref = (uid: string, id: string) => surveyDraftRef(store, uid, id);
  tool(
    'get_site_survey',
    'Read the current survey, revision and unanswered fields. Separate assistant drafts require survey consent. Never treat a draft as a submitted survey.',
    'field:read',
    selected,
    false,
    async ({ siteId }, c) => {
      const site = await store.requireSite(c, siteId);
      const uid = c.grant.uid;
      const canEdit = c.grant.scopes.includes('field:survey');
      const [snap, working] = await Promise.all([
        store.map(uid, 'surveys').get(),
        canEdit ? ref(uid, siteId).get() : null,
      ]);
      const survey = current(snap.data(), site.placeId, siteId);
      const draft = working?.data() ?? null;
      const review = draftState(survey, draft);
      return {
        siteId,
        survey,
        draft: draft?.answers ?? null,
        draftStale: review.status === 'stale',
        canEdit,
        required,
        revision: canEdit ? digest([survey, draft]) : null,
        missing: review.missing,
      };
    }
  );
  const input = {
    ...selected,
    expectedRevision: revision,
    answers: answers.describe(
      'Only confirmed answers. Omitted fields stay unchanged. Areas in square metres. Arrays replace the named answer.'
    ),
  };
  for (const publish of [false, true]) {
    edit(
      tool,
      store,
      publish ? 'submit_site_survey' : 'save_survey_draft',
      publish
        ? 'Submit reviewed answers and the current draft to the selected site survey. Use get_site_survey revision. No inferred defaults for yes/no questions.'
        : 'Keep incomplete answers privately for this site. Use get_site_survey revision. No change to the submitted survey.',
      'field:survey',
      input,
      async (a, c, tx) => {
        const id = a.siteId,
          uid = c.grant.uid;
        const place = await savedPlace(store, tx, uid, id);
        const live = store.map(uid, 'surveys'),
          pending = ref(uid, id);
        const [snap, working] = await Promise.all([tx.get(live), tx.get(pending)]);
        const survey = current(snap.data(), place.id, id);
        const draft = working.data() ?? null;
        if (digest([survey, draft]) !== a.expectedRevision) fail('Survey or draft changed. Read both again.', 409);
        if (draft && draft.base !== digest(survey))
          fail('The app survey changed. Review and discard the outdated draft before editing.', 409);
        const patch = { ...draft?.answers, ...a.answers };
        if (a.answers.productionConditions) {
          patch.productionConditions = {
            ...draft?.answers?.productionConditions,
            ...a.answers.productionConditions,
          };
        }
        if (!Object.keys(patch).length) fail('Provide a confirmed observation.');
        const next = mergeAnswers(survey ?? {}, patch);
        const missing = surveyGaps(next);
        if (publish && missing.length) fail('Confirm these survey fields first: ' + missing.join(', '));
        const result = { siteId: id, draftOnly: !publish, answers: patch, missing };
        if (!a.apply) return result;
        if (!publish) {
          tx.set(pending, { base: digest(survey), answers: patch, updatedAt: Date.now() });
          return result;
        }
        const updatedAt = Math.max(Date.now(), (survey?.updatedAt ?? Date.parse(survey?.savedAt)) + 1 || 0);
        const saved = {
          adults: '',
          waterStorage: [],
          roofMainM2: null,
          roofSecondaryM2: null,
          soilAmendments: [],
          hasFencing: '',
          existingCrops: [],
          existingGrowingAreaM2: null,
          livestock: [],
          otherInfra: [],
          notes: '',
          ...next,
          siteId: id,
          placeId: place.id,
          updatedAt,
          savedAt: new Date(updatedAt).toISOString(),
        };
        const all = { ...snap.data()?.surveys, [id]: saved };
        if (Buffer.byteLength(JSON.stringify(all)) > 900_000) fail('Survey storage is full.', 413);
        tx.set(live, { ...snap.data(), surveys: all, updatedAt: FieldValue.serverTimestamp() });
        if (draft) tx.delete(pending);
        return { ...result, updatedAt };
      }
    );
  }
  edit(
    tool,
    store,
    'discard_survey_draft',
    'Discard only a reviewed assistant draft. The submitted survey and any phone drafts remain untouched.',
    'field:survey',
    { ...selected, expectedRevision: revision },
    async (a, c, tx) => {
      const uid = c.grant.uid,
        id = a.siteId;
      const place = await savedPlace(store, tx, uid, id);
      const pending = ref(uid, id);
      const survey = current((await tx.get(store.map(uid, 'surveys'))).data(), place.id, id);
      const draft = (await tx.get(pending)).data();
      if (!draft || digest([survey, draft]) !== a.expectedRevision) fail('Check the current draft first.', 409);
      if (a.apply) tx.delete(pending);
      return { siteId: id, discarded: a.apply, answers: draft.answers, submittedSurveyChanged: false };
    }
  );
}
