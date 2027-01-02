import { getAuth } from 'firebase-admin/auth';
import { savedMap, galleryPath, exactPath } from './map-library';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { readChatFile } from './chat-file';
import { ConnectorStorage, type Context } from './storage';
import { fail, hash, identifier, originalType, provenance, secret } from './policy';

function validateOriginal(input: {name:string;mime:string;size:number;sha256:string}) {
    if (!input.name.trim() || input.name.length > 180 || /[/\\\x00-\x1f]/.test(input.name) || !['image/jpeg','image/png','image/webp','application/pdf'].includes(input.mime) || !Number.isSafeInteger(input.size) || input.size <= 0 || input.size > 25 * 1024 * 1024 || !/^[a-f0-9]{64}$/.test(input.sha256)) fail('Choose a JPEG, PNG, WebP or PDF up to 25 MiB, with its exact byte count and SHA-256.');
}

export class ConnectorMedia {
  constructor(readonly store: ConnectorStorage, readonly transferOrigin: string) {}
  // A deletion queues its stored bytes in the same transaction that removes the
  // record, and erases them afterwards. If that step fails the queue keeps the
  // address, so no private original is left behind without a way to find it.
  queueErasure(tx: Transaction, asset: { id: string; uid: string; path: string }) {
    tx.set(this.store.ref('erasures', asset.id), { uid: asset.uid, assetId: asset.id, path: asset.path, done: false, at: Date.now() });
  }
  async eraseQueued(uid: string): Promise<boolean> {
    const waiting = await this.store.db.collection('assistant_erasures').where('uid', '==', uid).where('done', '==', false).limit(200).get();
    let complete = true;
    for (const entry of waiting.docs) {
      const { path } = entry.data();
      if (typeof path !== 'string' || !path.startsWith(`assistant/originals/${uid}/`)) { complete = false; continue; }
      try {
        await this.store.bucket().file(path).delete({ ignoreNotFound: true });
        await entry.ref.update({ done: true, at: Date.now() });
      } catch { complete = false; }
    }
    return complete;
  }
  // The same photograph has the same address, so a fresh upload could pass its
  // byte check and then lose those bytes to an erasure already on its way.
  private async checkErasure(tx: Transaction, assetId: string) {
    const erasure = (await tx.get(this.store.ref('erasures', assetId))).data();
    if (erasure && (!erasure.done || Date.now() - erasure.at < 120_000))
      fail('This file was just deleted. Wait two minutes, then attach it again with a new retry key.', 409);
  }
  private async readStored(path: string) {
    try { return (await this.store.bucket().file(path).download())[0]; }
    catch (e) {
      if ((e as { code?: number }).code === 404) fail('The stored original is gone. Start a new upload with a new retry key.', 409);
      throw e;
    }
  }
  async prepare(c: Context, input: { siteId: string; retryKey: string; name: string; mime: string; size: number; sha256: string; source: unknown }) {
    await this.store.requireSite(c, input.siteId);
    const source = provenance(input.source);
    validateOriginal(input);
    const cap = secret();
    const assetId = hash(`${c.grant.uid}:${input.siteId}:${input.sha256}`);
    return this.store.once(c, input.retryKey, 'prepare_upload', { ...input, source }, async tx => {
      await this.store.checkSiteWrite(c,tx,input.siteId);
      const existing = await tx.get(this.store.ref('assets', assetId));
      await this.checkErasure(tx, assetId);
      if (existing.exists) return { status: 'complete', assetId, deduplicated: true, sha256: input.sha256 };
      const expiresAt = Date.now() + 30 * 60_000;
      tx.set(this.store.ref('uploads', cap), { uid: c.grant.uid, grantId: c.grantId, assetId, siteId: input.siteId, name: input.name, mime: input.mime, size: input.size, sha256: input.sha256, source, expiresAt, status: 'awaiting_bytes' });
      return { status: 'awaiting_bytes', assetId, uploadId: cap, uploadUrl: `${this.transferOrigin}/upload/${cap}`, method: 'PUT', contentType: 'application/octet-stream', expiresAt, maxBytes: 25 * 1024 * 1024, next: 'Send the original bytes, then call finish_upload. A source link alone has not imported a file.' };
    });
  }
  async importChatFile(c: Context, input: {
    siteId: string; retryKey: string; expectedSha256?: string;
    file: Parameters<typeof readChatFile>[0];
  }) {
    // Check access before contacting the file host. Never put its temporary
    // credentials in a receipt, provenance, response or storage object.
    if (!c.grant.scopes.includes('field:write')) fail('File upload permission is missing.', 403);
    await this.store.requireSite(c, input.siteId);
    const { bytes, name, mime } = await readChatFile(input.file);
    const sha256 = hash(bytes);
    if (input.expectedSha256 && sha256 !== input.expectedSha256)
      fail('The chat attachment differs from the supplied original. Nothing was attached.', 422);

    // Reuse the ordinary transfer checks and atomic finish, including when
    // consent is withdrawn during a download. The URL can change on a retry.
    const prep = await this.prepare(c, {
      retryKey: hash(JSON.stringify(['chat', c.grantId, input.retryKey])),
      siteId: input.siteId, name, mime, size: bytes.length, sha256,
      source: { kind: 'authorised_connector', reference: name, authorisation: 'Chat attachment selected for this garden.' },
    }) as { status: string; assetId: string; uploadId?: string };
    let deduplicated = true;
    if (prep.status !== 'complete') {
      if (!prep.uploadId) fail('Could not prepare this attachment.', 409);
      const upload = await this.store.get('uploads', prep.uploadId);
      if (upload?.status !== 'complete') {
        await this.upload(prep.uploadId, bytes);
        const result = await this.finish(c, prep.uploadId) as { deduplicated: boolean };
        deduplicated = result.deduplicated;
      }
    }
    const asset = await this.asset(c, prep.assetId);
    if (asset.siteId !== input.siteId || asset.sha256 !== sha256 || asset.size !== bytes.length || asset.mime !== mime)
      fail('The saved attachment could not be verified.', 409);
    return { status: 'complete', assetId: prep.assetId, siteId: input.siteId, name: asset.name,
      mime, size: bytes.length, sha256, deduplicated, verifiedAgainstSuppliedHash: !!input.expectedSha256 };
  }
  private async storeBytes(uid: string, u: Record<string,any>, bytes: Buffer) {
    if (bytes.length !== u.size || hash(bytes) !== u.sha256 || !originalType(bytes, u.mime)) fail('The file bytes, type, size or SHA-256 do not match. Nothing was attached.', 422);
    const path = `assistant/originals/${uid}/${u.assetId}`;
    // Content-addressed names and create-only writes make an interrupted upload safe to retry.
    try { await this.store.bucket().file(path).save(bytes, { resumable: false, contentType: u.mime, preconditionOpts: { ifGenerationMatch: 0 }, metadata: { cacheControl: 'private, no-store', metadata: { sha256: u.sha256 } } }); }
    catch (e) { if ((e as { code?: number }).code !== 412) throw e; }
    return path;
  }

  // A grower selects files in their own signed-in browser. The browser never
  // borrows an assistant's grant. An assistant still needs separate read access.
  async fromDevice(uid: string, siteId: string, name: string, mime: string, sha256: string, bytes: Buffer) {
    const size = bytes.length;
    validateOriginal({name,mime,size,sha256});
    const profile = this.store.db.doc('profiles/' + identifier(uid));
    const owner = (await profile.get()).data();
    if (!owner || !(await this.store.sites(uid)).some(s => s.id === siteId))
      fail('This garden is not saved in this account.', 404);
    const assetId = hash(`${uid}:${siteId}:${sha256}`);
    await this.store.db.runTransaction(tx => this.checkErasure(tx, assetId));
    const path = await this.storeBytes(uid, {assetId,mime,size,sha256}, bytes);
    const stored = await this.readStored(path);
    if (stored.length !== size || hash(stored) !== sha256) fail('Stored original failed verification.', 422);
    const source = provenance({kind:'local_file',reference:name,authorisation:'Selected by the signed-in garden owner in ImbewuField.'});
    return this.store.db.runTransaction(async tx => {
      const current = (await tx.get(profile)).data();
      if (!current || (current.org_id ?? null) !== (owner.org_id ?? null) ||
        !(await this.store.sites(uid,tx)).some(s => s.id === siteId))
        fail('The garden or account changed. Select your garden again.',409);
      await this.checkErasure(tx, assetId);
      const ref = this.store.ref('assets',assetId);
      const existing = (await tx.get(ref)).data();
      if (existing && (existing.uid !== uid || existing.siteId !== siteId || existing.sha256 !== sha256 || existing.size !== size))
        fail('The stored file could not be verified.',409);
      if (!existing) tx.set(ref,{id:assetId,uid,siteId,name,mime,size,sha256,path,source,importedAt:new Date().toISOString()});
      return {status:'complete',assetId,siteId,size,sha256,deduplicated:!!existing};
    });
  }
  async upload(cap: string, bytes: Buffer) {
    identifier(cap);
    const u = await this.store.get('uploads', cap);
    if (!u || u.expiresAt <= Date.now()) fail('Upload expired. Start a new upload with a new retry key.', 410);
    const c = await this.store.context(u.grantId);
    if (!c.grant.scopes.includes('field:write')) fail('File upload permission is missing.', 403);
    await this.store.requireSite(c, u.siteId);
    const path = await this.storeBytes(c.grant.uid, u, bytes);
    await this.store.ref('uploads', cap).update({ status: 'bytes_received', path });
    return { status: 'bytes_received', assetId: u.assetId, sha256: u.sha256, next: 'Call finish_upload to attach and verify the original.' };
  }
  async finish(c: Context, uploadId: string) {
    identifier(uploadId);
    const u = await this.store.get('uploads', uploadId);
    if (!u || u.uid !== c.grant.uid || u.grantId !== c.grantId) fail('Upload not found for this connection.', 404);
    await this.store.requireSite(c, u.siteId);
    if (!u.path || !['bytes_received', 'complete'].includes(u.status)) fail('Original bytes have not arrived. Do not report the file as imported.', 409);
    const bytes = await this.readStored(u.path);
    if (bytes.length !== u.size || hash(bytes) !== u.sha256) fail('Stored original failed verification.', 422);
    const result = await this.store.once(c, uploadId, 'finish_upload', { assetId: u.assetId }, async tx => {
      await this.store.checkSiteWrite(c,tx,u.siteId);
      await this.checkErasure(tx, u.assetId);
      const asset = await tx.get(this.store.ref('assets', u.assetId));
      if (!asset.exists) tx.set(this.store.ref('assets', u.assetId), { id: u.assetId, uid: u.uid, siteId: u.siteId, name: u.name, mime: u.mime, size: u.size, sha256: u.sha256, path: u.path, source: u.source, importedAt: new Date().toISOString() });
      tx.update(this.store.ref('uploads', uploadId), { status: 'complete' });
      return { status: 'complete', assetId: u.assetId, originalPreserved: true, sha256: u.sha256, deduplicated: asset.exists };
    });
    return result;
  }
  async list(c: Context, site: string, cursor = '') {
    await this.store.requireSite(c, site);
    let q = this.store.db.collection('assistant_assets').where('uid', '==', c.grant.uid).where('siteId', '==', site).orderBy('__name__').limit(51);
    if (cursor) q = q.startAfter(identifier(cursor));
    // Paginate within the selected garden so another garden cannot fill a page or supply its cursor.
    const docs = (await q.get()).docs;
    return { assets: docs.slice(0, 50).map(d => d.data()).filter(a => a.siteId === site).map(({ path: _path, uid: _uid, ...a }) => a), nextCursor: docs.length > 50 ? docs[49].id : null };
  }
  async asset(c: Context, assetId: string) {
    identifier(assetId);
    const a = await this.store.get('assets', assetId);
    if (!a || a.uid !== c.grant.uid) fail('Attachment not found.', 404);
    await this.store.requireSite(c, a.siteId);
    return a;
  }
  async download(c: Context, assetId: string) {
    const a = await this.asset(c, assetId);
    const cap = secret();
    await this.store.put('downloads', cap, { assetId, grantId: c.grantId, expiresAt: Date.now() + 5 * 60_000 });
    const { path: _path, uid: _uid, ...metadata } = a;
    return { ...metadata, downloadUrl: `${this.transferOrigin}/download/${cap}`, expiresInSeconds: 300 };
  }
  async readDownload(cap: string) {
    const d = await this.store.get('downloads', identifier(cap));
    if (!d || d.expiresAt <= Date.now()) fail('Download expired. Request a new attachment link.', 410);
    if (d.mapId) {
      const m = await savedMap(this.store,d.uid,d.mapId);
      if (d.grantId) {
        const c = await this.store.context(d.grantId);
        if (c.grant.uid!==d.uid || !c.grant.scopes.includes('field:read')) fail('Map access withdrawn.',403);
        await this.store.requireSite(c,m.siteId);
      } else {
        const user = await getAuth().getUser(d.uid);
        if (user.disabled || Date.parse(user.tokensValidAfterTime??'')>d.expiresAt-300_000 ||
          !(await this.store.sites(d.uid)).some(s=>s.id===m.siteId)) fail('Map unavailable.',403);
      }
      if (d.exact) {
        if (m.resultKind !== 'ai-page') fail('Exact plan unavailable.', 404);
        return {metadata:{mime:'image/png',name:'exact-' + m.name,sha256:m.sourceSha256},
          file:this.store.bucket().file(exactPath(d.uid,d.mapId))};
      }
      if (d.reference) {
        if (d.grantId || !m.reference || m.imagery !== 'photo') fail('Photo unavailable.', 403);
        const path = `renders/${identifier(d.uid)}/prepared-${z.uuid().parse(m.packId)}/reference.png`;
        return {metadata:{mime:'image/png',name:'design-on-photo.png',sha256:m.reference.sha256},
          file:this.store.bucket().file(path)};
      }
      return {metadata:m,file:this.store.bucket().file(galleryPath(d.uid,d.mapId))};
    }
    const c = await this.store.context(d.grantId);
    const a = await this.asset(c, d.assetId);
    return { metadata: a, file: this.store.bucket().file(a.path) };
  }
}
