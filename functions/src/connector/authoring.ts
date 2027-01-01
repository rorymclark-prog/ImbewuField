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
  run: (a: any, c: Context, tx: Transaction) => Promise<object>,
  options?: {
    previewBinding?: (a: any, c: Context, tx: Transaction) => Promise<string | undefined>;
    checkReplay?: (a: any, c: Context, tx: Transaction, result: object) => Promise<void>;
    // The saved change can remove this site ID. A lost response must still be
    // answered from its receipt, so only the transaction checks the garden.
    siteMayEnd?: true;
    // Work outside Firestore, run once the save is committed and again on a retry.
    afterSave?: (c: Context) => Promise<object>;
  }
) {
  // A grower can opt in for their design proposals. Other operations retain
  // their ordinary preview contract, including all work on recorded features.
  const routine = scope === 'field:design' && (operation === 'add_design_features' || operation === 'move_proposed_items');
  const approval = routine ? {
    ...decision,
    apply: z.boolean().default(false).describe('Save only an approved preview or an explicit instruction covered by directDesignRevision.'),
    directDesignRevision: z.number().int().nonnegative().safe().optional()
      .describe('Only for an unambiguous owner request to add or move proposals. Use the current non-null get_connection.directDesignRevision with apply=true and omit previewId.'),
  } : decision;
  tool(
    operation,
    description + ' Preview first. For an approved save repeat the same inputs with previewId and apply=true.' +
      (routine ? ' With direct design edits on, a specific request for proposed items can be saved in one call.' : ''),
    scope,
    { ...schema, ...approval },
    true,
    async (args, c) => {
      const { apply, previewId, ...input } = args;
      const change = { operation, input, grant: hash(c.grantId), owner: c.grant.uid };
      const token = digest(change);
      const direct = routine && input.directDesignRevision !== undefined;
      if (direct) {
        if (!apply || previewId !== undefined) fail('Use a direct save or a preview, never both.');
        if (input.waterRecord !== undefined) fail('Preview water records before saving.', 409);
        if (input.analysisChecks !== undefined) fail('Preview analysis checks before saving.', 409);
        if (input.alternative !== undefined) fail('Preview the named alternative before saving.', 409);
        if (operation === 'add_design_features' &&
            [...input.items, ...input.lines, ...input.zones].some(row => row.status !== 'proposed'))
          fail('Direct saves are only for proposals. Review recorded features first.', 409);
      } else if (!options?.previewBinding && apply && previewId !== token) fail('Preview this exact change first.', 409);
      if (input.siteId && !(apply && options?.siteMayEnd)) await store.requireSite(c, input.siteId);
      const authorise = async (tx: Transaction) => {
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
        // Match the exact owner's current preference inside the same transaction
        // as the edit, including when a switch is turned off and on again.
        if (direct && (grant.directDesignEdits !== true || grant.gardenEditingPaused ||
            grant.accessRevision !== input.directDesignRevision))
          fail('Check this connection again. Direct design saves are off or access changed.', 409);
        if (input.siteId) await checkGarden(store,grant as Grant,input.siteId,tx);
      };
      const approve = async (tx: Transaction) => {
        const binding = await options?.previewBinding?.(args, c, tx);
        const approvalToken = binding === undefined ? token : digest({ change, binding });
        if (apply && !direct && previewId !== approvalToken) fail('Preview this exact change first.', 409);
        return approvalToken;
      };
      const execute = async (tx: Transaction) => {
        await authorise(tx);
        const approvalToken = await approve(tx);
        const result = await run(args, c, tx);
        return apply
          ? { ...result, status: 'saved', saved: true }
          : { ...result, status: 'preview', saved: false, previewId: approvalToken };
      };
      if (!apply) return store.db.runTransaction(execute);
      const receipt = await store.once(c, input.retryKey, operation, change, execute, options?.checkReplay && (async (tx, result) => {
        await authorise(tx);
        await approve(tx);
        await options.checkReplay!(args, c, tx, result);
      }));
      return options?.afterSave ? { ...receipt, ...await options.afterSave(c) } : receipt;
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
