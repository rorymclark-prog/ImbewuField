import { createHmac } from 'node:crypto';
import type { Transaction } from 'firebase-admin/firestore';
import { z } from 'zod';
import { savedPlace, selected, type Tool } from './authoring';
import { checkGarden } from './garden-access';
import { CONNECTOR_VERSION, fail, secret } from './policy';
import type { ConnectorStorage, Context } from './storage';
import { workflowKeys } from './workflows';

const recent = 20;
const readName = 'get_workflow_tests';
const logName = 'log_workflow_test';
const version = z.string().regex(/^\d{1,6}\.\d{1,6}\.\d{1,6}$/);
const receiptSchema = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  connectorVersion: version,
  recordedAt: z.iso.datetime(),
  expiresAt: z.int().positive(),
}).strict();

// Bind history to a real, current place. Recreating a place at the same pin
// must not inherit a previous test, even when the caller retries an old key.
async function authorise(store: ConnectorStorage, tx: Transaction, c: Context, siteId: string,
  scope: 'field:read' | 'field:write') {
  if (!c.grant.scopes.includes(scope)) fail('Check this connection’s test permissions.', 403);
  await store.reportProfile(tx, c, scope);
  const grant = (await tx.get(store.ref('grants', c.grantId))).data() as Context['grant'];
  await checkGarden(store, grant, siteId, tx);
  const place = await savedPlace(store, tx, c.grant.uid, siteId);
  if (typeof place.id !== 'string') fail('Check the saved garden before reviewing tests.', 409);
  return place.id;
}

export function registerWorkflowTests(tool: Tool, store: ConnectorStorage, catalogue: readonly { name: string }[]) {
  // Use the customer catalogue before operator tools are registered. Losing
  // an operator claim must never make past checks unreadable.
  const label = {
    workflow: z.enum(workflowKeys.filter(name => name !== 'operator')),
    tool: z.enum([readName, logName, ...catalogue.map(action => action.name)]),
    outcome: z.enum(['passed', 'failed', 'blocked', 'partial']),
    issue: z.enum(['none', 'access', 'tool-missing', 'wrong-result', 'sync', 'confusing', 'slow', 'error', 'weak-advice', 'missing-evidence', 'layout', 'motion', 'too-many-steps', 'other']),
  };
  const entry = z.object({ ...label, connectorVersion: version, recordedAt: z.iso.datetime() }).strict()
    .refine(test => (test.outcome === 'passed') === (test.issue === 'none'));
  const history = z.object({ tests: z.array(entry).max(recent) }).strict();
  const log = z.object({
    ...selected, ...label,
    userRequested: z.literal(true).describe('Only true when the user explicitly requested this test log. Never log automatically.'),
    retryKey: z.string().min(1).max(128).regex(/^[\w-]+$/).describe('Use a random key. Reuse it only for this exact test.'),
    apply: z.boolean().default(false).describe('Save only when the user asks to record this result.'),
  }).strict();

  async function open(tx: Transaction, c: Context, siteId: string, placeId: string) {
    // Garden pins are guessable. Keep a random account key separate from
    // history so neither log nor replay IDs can be searched by coordinates.
    const owner = JSON.stringify([c.grant.uid, c.grant.orgId]);
    const keyRef = store.ref('workflow_test_keys', owner);
    const existing = (await tx.get(keyRef)).data();
    const key = existing === undefined ? secret() : existing.key;
    if (typeof key !== 'string' || !/^[\w-]{43}$/.test(key)) fail('The test history cannot be checked.', 409);
    const tag = (...parts: string[]) => createHmac('sha256', key).update(JSON.stringify([owner, ...parts])).digest('hex');
    const site = tag('site', siteId, placeId);
    const ref = store.ref('workflow_tests', site);
    const raw = (await tx.get(ref)).data();
    const parsed = history.safeParse(raw === undefined ? { tests: [] } : raw);
    if (!parsed.success) fail('The saved test history needs review.', 409);
    return { ref, tests: parsed.data.tests, site, tag, install: () => {
      if (existing === undefined) tx.set(keyRef, { key });
    } };
  }

  tool(readName, 'Review recent user-requested test results for this account and garden, newest first. These are reported outcomes, not proof of a save.',
    'field:read', { ...selected, limit: z.int().min(1).max(recent).default(recent) }, false, async ({ siteId, limit }, c) =>
      store.db.runTransaction(async tx => {
        const placeId = await authorise(store, tx, c, siteId, 'field:read');
        const tests = (await open(tx, c, siteId, placeId)).tests.slice(0, limit);
        return { tests, count: tests.length };
      }));

  tool(logName, 'Only on explicit user request, preview or save one private test result. Choose none only for a pass. No automatic logging, free text, files, garden changes or paid requests.',
    'field:write', log.shape, true, async (args: z.infer<typeof log>, c) => {
      const { siteId, workflow, tool: action, outcome, issue, apply, retryKey } = args;
      if ((outcome === 'passed') !== (issue === 'none')) fail('Choose none for a pass or an issue for any other outcome.');
      const labels = { workflow, tool: action, outcome, issue };
      return store.db.runTransaction(async tx => {
        const placeId = await authorise(store, tx, c, siteId, 'field:write');
        const test = { ...labels, connectorVersion: CONNECTOR_VERSION };
        if (!apply) return { status: 'preview', test };
        const book = await open(tx, c, siteId, placeId);
        const receipt = store.ref('receipts', book.tag(logName, retryKey));
        const fingerprint = book.tag('result', book.site, workflow, action, outcome, issue);
        const old = (await tx.get(receipt)).data();
        if (old !== undefined) {
          const prior = receiptSchema.safeParse(old);
          if (!prior.success || prior.data.fingerprint !== fingerprint)
            fail('This retry key does not match the saved test.', 409);
          const { recordedAt, connectorVersion } = prior.data;
          return { status: 'saved', replayed: true, test: { ...labels, recordedAt, connectorVersion } };
        }
        const now = Date.now();
        const saved = { ...test, recordedAt: new Date(now).toISOString() };
        book.install();
        tx.set(book.ref, { tests: [saved, ...book.tests].slice(0, recent) });
        // A retry after the row has aged out must not reinsert it. A digest
        // and the original timestamp/version suffice to reconstruct the reply.
        tx.set(receipt, { fingerprint, recordedAt: saved.recordedAt, connectorVersion: CONNECTOR_VERSION,
          expiresAt: now + 90 * 86400000 });
        return { status: 'saved', test: saved };
      });
    });
}
