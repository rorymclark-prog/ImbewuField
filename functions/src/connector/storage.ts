import { activeScopes, checkGarden, type GardenAccess } from './garden-access';
import { DELETED_SITES_DOC, deletedAfterEdit, readDeletedSites } from '../../../lib/deleted-sites';
import { getFirestore, type Firestore, type Transaction, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { getStorage } from 'firebase-admin/storage';
import { fail, hash, secret, siteId, parseStore, identifier } from './policy';

export type Grant = GardenAccess & { uid: string; clientId: string; scopes: string[]; orgId: string | null; createdAt: number; expiresAt: number; revoked: boolean };
export type Context = { grant: Grant; grantId: string; profile: Record<string, any>; operator: boolean };
export class ConnectorStorage {
  constructor(readonly db: Firestore = getFirestore()) {}
  ref(kind: string, id: string) { return this.db.collection(`assistant_${kind}`).doc(hash(id)); }
  async get(kind: string, id: string) { return (await this.ref(kind, id).get()).data(); }
  async put(kind: string, id: string, value: object) { await this.ref(kind, id).set(JSON.parse(JSON.stringify(value))); }
  map(uid: string, name: string) { return this.db.doc(`user_map_data/${identifier(uid)}/data/${name}`); }
  async context(grantId: string): Promise<Context> {
    const grant = await this.get('grants', grantId) as Grant | undefined;
    if (!grant || grant.revoked || grant.expiresAt <= Date.now()) fail('Connection expired or revoked. Reconnect ImbewuField.', 401);
    const user = await getAuth().getUser(grant.uid);
    if (user.disabled || Date.parse(user.tokensValidAfterTime ?? '') > grant.createdAt) fail('Account access was revoked. Reconnect ImbewuField.', 401);
    const profile = (await this.db.doc(`profiles/${grant.uid}`).get()).data();
    if (!profile) fail('Complete your ImbewuField account profile before connecting.', 403);
    // A connection cannot follow a person into a different tenant without fresh consent.
    if ((profile.org_id ?? null) !== grant.orgId) fail('Organisation membership changed. Reconnect ImbewuField.', 401);
    return { grant: { ...grant, scopes: activeScopes(grant) }, grantId, profile, operator: user.customClaims?.aiMapMaster === true };
  }
  // Read the permission and the records it protects at the same instant.
  async reportProfile(tx: Transaction, c: Context, scope: string) {
    const { uid, orgId, clientId } = c.grant;
    const [grant, profile] = await tx.getAll(this.ref('grants', c.grantId), this.db.collection('profiles').doc(uid),
      { fieldMask: ['uid', 'orgId', 'scopes', 'revoked', 'expiresAt', 'clientId', 'gardenEditingPaused', 'role', 'org_id'] });
    const current = grant.data() as Grant | undefined;
    if (!current || current.revoked || !(current.expiresAt > Date.now()) || current.uid !== uid ||
        current.orgId !== orgId || current.clientId !== clientId || !activeScopes(current).includes(scope))
      fail('This report permission changed. Reconnect ImbewuField.', 403);
    const data = profile.data();
    if (!data || (data.org_id ?? null) !== orgId) fail('Organisation membership changed. Reconnect ImbewuField.', 403);
    return data;
  }
  async sites(uid: string, tx?: Transaction) {
    const read = (name:string) => tx ? tx.get(this.map(uid,name)) : this.map(uid,name).get();
    const [places, canvas] = await Promise.all([read('places'), read('design_canvas')]);
    const rows: Record<string, { id: string; name: string; lat: number; lon: number; placeId: string | null; hasDesign: boolean }> = {};
    const store = parseStore(canvas.data()?.designCanvasJson);
    for (const p of places.data()?.places ?? []) {
      if (typeof p.lat === 'number' && Number.isFinite(p.lat) && typeof p.lon === 'number' && Number.isFinite(p.lon)) {
        const id = siteId(p); rows[id] = { id, name: String(p.name ?? 'Unnamed site'), lat: p.lat, lon: p.lon, placeId: p.id, hasDesign: Boolean(store[id]) };
      }
    }
    const unplaced = Object.entries(store).filter(([id]) => !rows[id] && /^site:-?\d+\.\d{5},-?\d+\.\d{5}$/.test(id));
    // An app version from before site deletion can still push an old drawing back.
    const deleted = unplaced.length ? readDeletedSites((await read(DELETED_SITES_DOC)).data()) : {};
    for (const [id, state] of unplaced) {
      if (deletedAfterEdit(deleted, id, Date.parse(state?.updatedAt))) continue;
      const [lat, lon] = id.slice(5).split(',').map(Number);
      rows[id] = { id, name: String(state.name ?? id), lat, lon, placeId: null, hasDesign: true };
    }
    return Object.values(rows);
  }
  async requireSite(c: Context, id: string) {
    await checkGarden(this,c.grant,id);
    const site = (await this.sites(c.grant.uid)).find(s => s.id === id);
    if (!site) fail('Site no longer exists in this account.', 404);
    return site;
  }
  async checkSiteWrite(c: Context, tx: Transaction, siteId: string) {
    const grant=(await tx.get(this.ref('grants',c.grantId))).data() as Grant|undefined;
    if(!grant||grant.revoked||grant.expiresAt<=Date.now()||grant.uid!==c.grant.uid
        ||grant.orgId!==c.grant.orgId||!activeScopes(grant as Grant).includes('field:write')||!c.grant.scopes.includes('field:write'))
      fail('Review the connection before editing.',403);
    await checkGarden(this,grant,siteId,tx);
  }
  async once(c: Context, key: string, operation: string, input: object, run: (tx: Transaction) => Promise<object>,
    checkReplay?: (tx: Transaction, result: object) => Promise<void>) {
    identifier(key);
    const ref = this.ref('receipts', `${c.grant.uid}:${operation}:${key}`);
    const fingerprint = hash(JSON.stringify(input));
    return this.db.runTransaction(async tx => {
      const old = (await tx.get(ref)).data();
      if (old) {
        if (old.fingerprint !== fingerprint) fail('This retry key was already used for a different request.', 409);
        if (checkReplay) await checkReplay(tx, old.result as object);
        return old.result as object;
      }
      const currentGrant = (await tx.get(this.ref('grants', c.grantId))).data();
      const currentProfile = (await tx.get(this.db.doc(`profiles/${c.grant.uid}`))).data();
      if (!currentProfile || (currentProfile.org_id ?? null) !== c.grant.orgId) fail('Organisation membership changed. Reconnect.', 401);
      if (!currentGrant || currentGrant.revoked || currentGrant.expiresAt <= Date.now()) fail('Connection expired or revoked.', 401);
      const result = JSON.parse(JSON.stringify(await run(tx))) as object;
      tx.set(ref, { uid: c.grant.uid, operation, fingerprint, result, createdAt: Date.now(), expiresAt: Date.now() + 90 * 86400000 });
      tx.set(this.db.collection('assistant_audit').doc(), { uid: c.grant.uid, grant: hash(c.grantId), operation, createdAt: FieldValue.serverTimestamp() });
      return result;
    });
  }
  bucket() { return getStorage().bucket(); }
  async issueTokens(grantId: string, clientId: string, tokenScopes: string[], tx: Transaction) {
    const access = secret(), refresh = secret();
    const createdAt = Date.now();
    tx.set(this.ref('access', access), { grantId, clientId, scopes: tokenScopes, expiresAt: createdAt + 3600_000 });
    tx.set(this.ref('refresh', refresh), { grantId, clientId, scopes: tokenScopes, expiresAt: createdAt + 30 * 86400000 });
    return { access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600, scope: tokenScopes.join(' ') };
  }
}
