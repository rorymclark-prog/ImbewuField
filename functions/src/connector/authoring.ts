import { activeScopes, checkGarden } from './garden-access';
import type { Grant } from './storage';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { fail, hash, siteId, type Scope } from './policy';
import { type Context, type ConnectorStorage } from './storage';

export type Tool = (
  name: string,
  description: string,
  scope: Scope,
  schema: z.ZodRawShape,
  write: boolean,
  run: (args: any, c: Context) => Promise<object>
) => void;
export const selected = {
  siteId: z.string().min(1).max(160).describe('Exact identifier returned by list_sites.'),
};
export const revision = z.string().regex(/^[a-f0-9]{64}$/);
export const decision = {
  apply: z.boolean().default(false).describe('Preview first. Set true only with approval of the exact change.'),
  previewId: revision.optional(),
  retryKey: z
    .string()
    .min(8)
    .max(128)
    .regex(/^[\w-]+$/)
    .describe('Random key for one proposal. Keep it across preview, save and retry.'),
};

export function digest(value: unknown): string {
  return hash(
    JSON.stringify(value, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((key) => [key, v[key]])
          )
        : v
    )
  );
}

// A preview is bound to the exact inputs, including the revision and the connection.
// The handler must read the authoritative state inside the transaction even on preview.
export function edit(
  tool: Tool,
  store: ConnectorStorage,
  operation: string,
  description: string,
  scope: Scope,
  schema: z.ZodRawShape,
  run: (a: any, c: Context, tx: Transaction) => Promise<object>
) {
  tool(
    operation,
    description + ' Preview first. For an approved save repeat the same inputs with previewId and apply=true.',
    scope,
    { ...schema, ...decision },
    true,
    async (args, c) => {
      const { apply, previewId, ...input } = args;
      const change = { operation, input, grant: hash(c.grantId), owner: c.grant.uid };
      const token = digest(change);
      if (apply && previewId !== token) fail('Preview this exact change first.', 409);
      if (input.siteId) await store.requireSite(c, input.siteId);
      const execute = async (tx: Transaction) => {
        const grant = (await tx.get(store.ref('grants', c.grantId))).data();
        if (
          !grant ||
          grant.uid !== c.grant.uid ||
          grant.orgId !== c.grant.orgId ||
          grant.revoked ||
          grant.expiresAt <= Date.now() ||
          !activeScopes(grant as Grant).includes(scope) ||
          !c.grant.scopes.includes(scope)
        )
          fail('Reconnect and select this operation and site.', 403);
        if (input.siteId) await checkGarden(store,grant as Grant,input.siteId,tx);
        const result = await run(args, c, tx);
        return apply
          ? { ...result, status: 'saved', saved: true }
          : { ...result, status: 'preview', saved: false, previewId: token };
      };
      return apply ? store.once(c, input.retryKey, operation, change, execute) : store.db.runTransaction(execute);
    }
  );
}

// A deleted or moved place must not be resurrected by a stale authoring request.
export async function savedPlace(store: ConnectorStorage, tx: Transaction, uid: string, id: string) {
  const snapshot = await tx.get(store.map(uid, 'places'));
  const places = (snapshot.data()?.places ?? []).filter(
    (p: any) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && siteId(p) === id
  );
  if (places.length !== 1 || !places[0].id) fail('Choose one unambiguous saved place in the app first.', 409);
  return places[0] as { id: string; lat: number; lon: number };
}
