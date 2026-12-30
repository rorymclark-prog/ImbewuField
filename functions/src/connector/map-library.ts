import sharp from 'sharp';
import { AttachmentPreview } from './image-response';
import { z } from 'zod';
import { fail, hash, secret } from './policy';
import { revision, selected, type Tool } from './authoring';
import type { ConnectorStorage } from './storage';
import type { ConnectorMedia } from './media';

export const galleryPath = (uid: string, id: string) =>
  `private-map-gallery/${hash(uid)}/${revision.parse(id)}.png`;

export const originalPagePath = (uid: string, id: string) =>
  `private-map-gallery/${hash(uid)}/${revision.parse(id)}-original.png`;

export async function savedMap(store: ConnectorStorage, uid: string, id: string) {
  const d = (await store.ref('finished_maps', revision.parse(id)).get()).data();
  if (!d || d.uid !== uid || d.id !== id || d.status !== 'verified') fail('Map unavailable.', 404);
  const { uid: _uid, ...metadata } = d;
  return metadata;
}

export async function mapLink(media: ConnectorMedia, uid: string, id: string, grantId?: string) {
  const map = await savedMap(media.store, uid, id);
  const cap = secret();
  await media.store.put('downloads', cap, {
    mapId: id,
    uid,
    grantId: grantId ?? null,
    expiresAt: Date.now() + 300_000,
  });
  let originalUrl: string | undefined;
  if (map.originalPage && map.outputSha256) {
    const original = secret();
    await media.store.put('downloads', original, {
      mapId: id, uid, grantId: grantId ?? null, original: true, expiresAt: Date.now() + 300_000,
    });
    originalUrl = media.transferOrigin + '/download/' + original;
  }
  return { ...map, ...(originalUrl ? { originalUrl } : {}), downloadUrl: media.transferOrigin + '/download/' + cap, expiresInSeconds: 300 };
}

export function registerMapLibrary(
  tool: Tool,
  store: ConnectorStorage,
  media: ConnectorMedia,
  origin: string,
) {
  const url = (id: string) => origin + '/map-review?map=' + id;
  tool(
    'list_finished_maps',
    'List privately saved review maps for this garden. Only the exact panel is authoritative.',
    'field:read',
    { ...selected, cursor: revision.optional() },
    false,
    async ({ siteId, cursor }, c) => {
      await store.requireSite(c, siteId);
      let q = store.db
        .collection('assistant_finished_maps')
        .where('uid', '==', c.grant.uid)
        .where('siteId', '==', siteId)
        .orderBy('__name__')
        .limit(26);
      if (cursor) q = q.startAfter(cursor);
      const rows = (await q.get()).docs;
      return {
        maps: rows.slice(0, 25).map((d) => {
          const { uid, ...m } = d.data();
          return { ...m, link: url(m.id) };
        }),
        nextCursor: rows.length > 25 ? rows[24].id : null,
      };
    },
  );
  tool(
    'get_finished_map',
    'Open the private comparison PNG. Use originalUrl for the full, unaltered AI page when available. Link expires after five minutes.',
    'field:read',
    { mapId: revision, compareWithMapId: revision.optional(), preview: z.boolean().default(false) },
    false,
    async ({ mapId, compareWithMapId, preview }, c) => {
      const map = await savedMap(store, c.grant.uid, mapId);
      await store.requireSite(c, map.siteId);
      if (compareWithMapId) {
        const other = await savedMap(store, c.grant.uid, compareWithMapId);
        if (
          other.siteId !== map.siteId ||
          other.designRevision !== map.designRevision ||
          other.view !== map.view ||
          other.sheetKey !== map.sheetKey ||
          other.sourceSha256 !== map.sourceSha256
        )
          fail('Compare only the same sheet, source, revision and viewpoint.', 409);
      }
      const details = {
        ...(await mapLink(media, c.grant.uid, mapId, c.grantId)),
        link: url(mapId) + (compareWithMapId ? '&compare=' + compareWithMapId : ''),
      };
      if (!preview) return details;
      const [bytes] = await store.bucket().file(galleryPath(c.grant.uid, mapId)).download();
      if (hash(bytes) !== map.sha256) fail('Map verification failed.', 409);
      const thumb = await sharp(bytes, { limitInputPixels: 40 * 1024 * 1024 })
        .resize({ width: 1280, height: 960, fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
      return new AttachmentPreview(details, thumb.toString('base64'));
    },
  );
}

export async function ownerMap(media: ConnectorMedia, uid: string, raw: unknown) {
  const { id } = z.object({ id: revision }).strict().parse(raw);
  const m = await savedMap(media.store, uid, id);
  if (!(await media.store.sites(uid)).some((s) => s.id === m.siteId)) fail('Garden unavailable.', 404);
  const details = await mapLink(media, uid, id);
  // Only the signed-in owner can request the extra photo layer. An MCP grant
  // to a single sheet does not need the full design over the original photo.
  if (!m.reference) return details;
  const cap = secret();
  await media.store.put('downloads', cap, {
    mapId: id, uid, reference: true, expiresAt: Date.now() + 300_000,
  });
  return { ...details, referenceUrl: media.transferOrigin + '/download/' + cap };
}
