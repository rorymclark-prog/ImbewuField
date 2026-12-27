import { FieldValue } from 'firebase-admin/firestore';
import { z } from 'zod';
import { RECORD_UNITS, validRecordQuantity, recordQuantityPayload } from '../../../lib/farm-records';
import { edit, selected, type Tool } from './authoring';
import { fail, hash, identifier } from './policy';
import { inspectPhoto } from './photo-check';
import type { ConnectorMedia } from './media';
import type { ConnectorStorage } from './storage';

export function registerFieldReview(tool: Tool, store: ConnectorStorage, media: ConnectorMedia) {
  tool(
    'get_upload_status',
    'Check a prepared original transfer on this connection before retrying. No download link or file contents.',
    'field:write',
    { uploadId: z.string().min(1).max(160) },
    false,
    async ({ uploadId }, c) => {
      const u = await store.get('uploads', identifier(uploadId));
      if (!u || u.uid !== c.grant.uid || u.grantId !== c.grantId) fail('No such upload for this connection.', 404);
      await store.requireSite(c, u.siteId);
      return {
        siteId: u.siteId,
        assetId: u.assetId,
        status: u.status,
        transferExpired: u.expiresAt <= Date.now(),
        size: u.size,
        sha256: u.sha256,
      };
    }
  );
  tool(
    'upload_original_bytes',
    'Transfer a prepared original up to 320 KiB through MCP. Pass only exact host-supplied base64. Larger originals use the upload URL. Call finish_upload afterwards.',
    'field:write',
    {
      uploadId: z.string().min(1).max(160),
      base64: z
        .string()
        .min(4)
        .max(436908)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
      retryKey: z
        .string()
        .min(1)
        .max(128)
        .regex(/^[\w-]+$/)
        .describe('Reuse the key from prepare_upload.'),
    },
    true,
    async (a, c) => {
      const u = await store.get('uploads', identifier(a.uploadId));
      if (!u || u.uid !== c.grant.uid || u.grantId !== c.grantId) fail('No such upload for this connection.', 404);
      await store.requireSite(c, u.siteId);
      const original = await store.get('receipts', c.grant.uid + ':prepare_upload:' + a.retryKey);
      if (original?.result?.uploadId !== a.uploadId) fail('Use the original preparation key.', 409);
      const bytes = Buffer.from(a.base64, 'base64');
      if (bytes.length > 320 * 1024 || bytes.toString('base64') !== a.base64 || hash(bytes) !== u.sha256)
        fail('Check the original bytes.', 422);
      if (u.status === 'complete') return { assetId: u.assetId, status: 'complete', sha256: u.sha256 };
      return media.upload(a.uploadId, bytes);
    }
  );
  tool(
    'compare_site_photos',
    'Compare camera locations and capture times against one selected pin using verified originals. No garden outline or feature recognition.',
    'field:read',
    { ...selected, assetIds: z.array(z.string().min(1).max(160)).min(1).max(8) },
    false,
    async ({ siteId, assetIds }, c) => {
      const site = await store.requireSite(c, siteId);
      const photos = [];
      for (const assetId of new Set<string>(assetIds)) {
        const asset = await media.asset(c, assetId);
        if (asset.siteId !== siteId) fail('Select photos from one site.');
        const { camera, captureLocal, utcOffset } = await inspectPhoto(c, store, media, { assetId });
        const rad = Math.PI / 180;
        const h = camera
          ? Math.sin(((camera.lat - site.lat) * rad) / 2) ** 2 +
            Math.cos(camera.lat * rad) *
              Math.cos(site.lat * rad) *
              Math.sin(((camera.lon - site.lon) * rad) / 2) ** 2
          : null;
        photos.push({
          assetId,
          camera,
          captureLocal,
          utcOffset,
          approximateCameraDistanceM:
            h === null ? null : Math.round(12742000 * Math.asin(Math.sqrt(Math.min(1, h)))),
        });
      }
      return {
        siteId,
        photos,
        limits:
          'Camera to pin, straight line on a sphere. Missing times and positions are unknown. Camera positions do not locate photographed objects.',
      };
    }
  );

  const produce = {
    crop: z.string().trim().min(1).max(160).describe('Exact produce description supplied by the farmer.'),
    unit: z.enum(RECORD_UNITS),
    quantity: z.number().positive(),
  };
  edit(
    tool,
    store,
    'record_harvest',
    'Add one confirmed personal harvest across the account. No crop cycle, garden assignment, sale or payment. Confirm produce, quantity, unit and date with the grower.',
    'field:harvest',
    { ...produce, loggedAt: z.iso.datetime({ offset: true }) },
    async (a, c, tx) => {
      if (!validRecordQuantity(a.quantity, a.unit) || Date.parse(a.loggedAt) > Date.now())
        fail('Check the unit, actual quantity and harvest date.');
      const entry = {
        crop: a.crop,
        ...recordQuantityPayload(a.quantity, a.unit),
        logged_at: new Date(a.loggedAt).toISOString(),
      };
      if (!a.apply) return { entry, accountWide: true };
      const id = 'assistant_' + hash(JSON.stringify([c.grant.uid, 'harvest', a.retryKey]));
      const ref = store.db.collection('production_logs').doc(id);
      if ((await tx.get(ref)).exists) fail('Check your previous harvest before retrying.', 409);
      tx.create(ref, {
        ...entry,
        id,
        profile_id: c.grant.uid,
        org_id: c.grant.orgId,
        garden_id: null,
        photo_url: null,
        created_at: FieldValue.serverTimestamp(),
      });
      return { entry, harvestId: id };
    }
  );
  tool(
    'prepare_sale',
    'Check a draft rand sale before entering it in the current invoice book. Never posts income, creates an invoice or takes payment.',
    'field:read',
    {
      ...produce,
      amountCents: z.number().int().positive().max(1_000_000_000_000),
      soldAt: z.iso.datetime({ offset: true }),
    },
    false,
    async (a) => {
      if (!validRecordQuantity(a.quantity, a.unit) || Date.parse(a.soldAt) > Date.now())
        fail('Check the quantity, unit and date of sale.');
      return {
        status: 'draft',
        saved: false,
        currency: 'ZAR',
        sale: a,
        next: 'Review in My records and use the current invoice book to record this sale once.',
      };
    }
  );
}
