import { activeScopes } from './garden-access';
import { canonicalCoordinateSiteId } from '../../../lib/site-id';
import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { COST_CATEGORIES, siteNotes, type Brief } from '../../../lib/assistant-brief';
import { fail, hash, siteId, type Scope } from './policy';
import { type Context, type Grant, type ConnectorStorage } from './storage';

const words = (max: number) => z.string().trim().min(1).max(max);
const point = z.object({lat:z.number().min(-90).max(90), lon:z.number().min(-180).max(180)}).strict();
export const siteInput = {
  name:words(150), goals:words(1000), keep:words(1000).optional(), check:words(1000).optional(),
  pin:point.optional().describe('Confirmed site location only. Omit for an early brief or uncertain photo location.'),
};
export const costInput = {
  item:words(180), category:z.enum(COST_CATEGORIES),
  amountCents:z.number().int().positive().max(1_000_000_000_000).describe('Amount actually spent in South African cents. Never a quote.'),
  spentAt:z.iso.datetime({offset:true}).describe('Time of the actual expense with UTC offset.'),
};
export const confirmInput = {
  previewId:z.string().regex(/^[0-9a-f]{64}$/), apply:z.literal(true),
  retryKey:z.string().regex(/^[a-zA-Z0-9_-]{8,100}$/).describe('Unique random key for one approved change. Keep unchanged across retries.'),
};

type Decision = {previewId?:string; retryKey?:string; apply?:boolean};
export function preview(c:Context, brief:Brief) {
  const ready = brief.kind === 'cost' || !!brief.pin;
  if (brief.kind === 'cost' && Date.parse(brief.spentAt) > Date.now()) fail('Enter a cost already incurred. Use the budget tool for planned spending.');
  return {status:'preview', saved:false, brief, ...(brief.kind === 'site'
    ? {notes:siteNotes(brief), connected:false, availableAfterSave:c.grant.accessMode==='all'}
    : {currency:'ZAR', coverage:'Account cost only. No payment or invoice.'}),
    previewId:ready ? hash(JSON.stringify([c.grant.uid, c.grant.orgId, brief])) : null,
    next:ready ? 'Review all details with the owner before asking to save.' : 'Confirm the site pin before saving. Camera positions alone do not define a site.'};
}

export async function saveBrief(store:ConnectorStorage, c:Context, brief:Brief, decision:Decision) {
  const expected = preview(c, brief);
  if (!decision.apply || !decision.retryKey || !expected.previewId || expected.previewId !== decision.previewId) fail('Preview this exact change first.', 409);
  const scope:Scope = brief.kind === 'site' ? 'field:create' : 'field:costs';
  const operation = brief.kind === 'site' ? 'create_site' : 'record_expense';
  const key = decision.retryKey;
  const input = {brief, grant:hash(c.grantId)};
  return store.once(c, key, operation, input, async tx => {
    const ref = store.ref('grants', c.grantId);
    const grant = (await tx.get(ref)).data();
    const uid = c.grant.uid;
    if (!grant || grant.uid !== uid || !activeScopes(grant as Grant).includes(scope) || !c.grant.scopes.includes(scope)
        || grant.orgId !== c.grant.orgId || grant.revoked || grant.expiresAt <= Date.now()) fail('Reconnect before saving this change.',403);
    const id = 'assistant_' + hash(JSON.stringify([uid,operation,key]));
    if (brief.kind === 'cost') {
      const row = store.db.collection('expense_logs').doc(id);
      if ((await tx.get(row)).exists) fail('Check this cost in My records before retrying.',409);
      tx.create(row, {id, profile_id:uid, org_id:grant.orgId, garden_id:null,
        item:brief.item, amount:brief.amountCents / 100, category:brief.category, supplier:null, crop:null, enterprise:null,
        spent_at:new Date(brief.spentAt).toISOString(), created_at:FieldValue.serverTimestamp()});
      return {status:'saved', expenseId:id, currency:'ZAR', amountCents:brief.amountCents, paidByTool:false};
    }
    const pin = brief.pin;
    if (!pin) fail('Confirm the new site location.');
    const sid = canonicalCoordinateSiteId(siteId(pin));
    if (!sid || (pin.lat === 0 && pin.lon === 0)) fail('Confirm a valid site pin before saving.');
    const placesRef = store.map(uid,'places');
    const doc = (await tx.get(placesRef)).data();
    const places = doc?.places ?? [];
    const canvas = (await tx.get(store.map(uid,'design_canvas'))).data();
    const surveys = (await tx.get(store.map(uid,'surveys'))).data()?.surveys;
    let designs;
    try { designs = JSON.parse(canvas?.designCanvasJson ?? '{}'); } catch { fail('Check your saved designs before adding a site.',409); }
    // Never use a new pin to grant access to existing, unselected work, even a
    // canvas or survey whose original named place has since been deleted.
    if (!designs || typeof designs !== 'object' || Array.isArray(designs) ||
        !Array.isArray(places) || (doc && !Array.isArray(doc.places)) ||
        places.some(p => !p || p.id === id || !Number.isFinite(p.lat) || !Number.isFinite(p.lon) || siteId(p) === sid)
        || Object.prototype.hasOwnProperty.call(designs,sid) || Object.prototype.hasOwnProperty.call(surveys ?? {},sid)
        || Object.values(surveys ?? {}).some((s:any) => s?.siteId === sid)
        || grant.siteIds.includes(sid) || Object.prototype.hasOwnProperty.call(doc?.deleted ?? {},id))
      fail('Cannot create a separate site here. Check saved places and plans in the app.',409);
    const now = Date.now();
    const place = {id, name:brief.name, ...pin, label:'field', biome:'', elevation:null,
      notes:siteNotes(brief), updatedAt:now, savedAt:new Date(now).toISOString()};
    tx.set(placesRef, {places:[...places, place], updatedAt:FieldValue.serverTimestamp()}, {merge:true});
    return {status:'saved', siteId:sid, connected:grant.accessMode==='all', designCreated:false};
  });
}
