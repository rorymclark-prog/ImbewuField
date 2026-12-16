'use client';

import { useEffect, useState, type ComponentProps } from 'react';
import Link from 'next/link';
import { activeAccountUid } from '@/lib/account-local-storage';
import { cropByKey } from '@/lib/crop-catalog';
import { recordQuantity, recordUnit } from '@/lib/farm-records';
import { projectHarvestAllocations, type HarvestAllocations } from '@/lib/international/harvest-allocations';
import type { GardenLinkedHarvest, GardenReportRead } from '@/lib/international/projects/garden-report-source';
import { formatExactUnitDecimal } from '@/lib/length-units';
import { getSampleWorkspace, getSandboxSales, SAMPLE_MODE_EVENT } from '@/lib/sample-mode';
import { useSampleWorkspace } from '@/lib/use-role-navigation';
import type { WeeklyProductionCycle } from '@/lib/international/grower-weekly-production';
import { readCompleteBuyerTargets, type DailyBuyerEvidence, type DailyGardenPlan } from '@/lib/international/daily-garden-handover';
import type { HarvestTarget, PlanBed } from '@/lib/crop-plan';
import BuyerFulfilmentPanel, { type BuyerFulfilmentSave } from './BuyerFulfilmentPanel';
import GrowerDailyHandover from './GrowerDailyHandover';
import type { useGrowerOperations } from './useGrowerOperations';

function quantityText(quantity: number, unit: string) {
  return `${quantity.toLocaleString('en-GB', { maximumSignificantDigits: 15 })} ${unit === 'each' ? 'items' : unit}`;
}

function exactQuantityText(quantity: number, unit: string) {
  return `${formatExactUnitDecimal(quantity)} ${unit === 'each' ? 'items' : unit}`;
}

const allocationHolds: Record<Extract<HarvestAllocations, { status: 'held' }>['reason'], string> = {
  'orders-unavailable': 'The saved buyer orders need review before allocations can be checked.',
  'source-unavailable': 'The allocation source could not be checked.',
  'needs-review': 'Saved allocations need review before quantities can be confirmed.',
  'outside-quantity': 'Saved allocations exceed the recorded harvest quantity.',
};

function readDailyRequests(operations: ReturnType<typeof useGrowerOperations>, targetSiteId: string): DailyBuyerEvidence | null {
  if (operations.status !== 'ready' || !operations.isCurrent()) return null;
  const targets = readCompleteBuyerTargets(operations.book.harvestTargets);
  return targets ? { targetSiteId, targets, lines: [], salesComplete: false, allocationsComplete: false } : null;
}

function LinkedHarvestDetail({ receipt, recordId, operations, targetSiteId, beds }: {
  receipt: GardenReportRead;
  recordId: string;
  operations: ReturnType<typeof useGrowerOperations>;
  targetSiteId: string;
  beds: readonly PlanBed[];
}) {
  const [result, setResult] = useState<{
    receipt: GardenReportRead; operations: typeof operations; recordId: string; targetSiteId: string;
    detail: GardenLinkedHarvest | null; allocations: HarvestAllocations | null;
  } | null>(null);

  useEffect(() => {
    if (operations.status !== 'ready') return;
    let active = true;
    const current = () => active && receipt.isCurrent() && operations.isCurrent();
    async function read() {
      try {
        const detail = await receipt.readLinkedHarvestDetail(recordId);
        const sources = detail && current() ? await receipt.readLinkedHarvestSources() : null;
        if (!active) return;
        const valid = current() ? detail : null;
        setResult({ receipt, operations, recordId, targetSiteId, detail: valid,
          allocations: valid && operations.status === 'ready'
            ? projectHarvestAllocations(valid, sources, operations.book.harvestTargets, targetSiteId, new Date().toISOString().slice(0, 10))
            : null });
      } catch {
        if (active) setResult({ receipt, operations, recordId, targetSiteId, detail: null, allocations: null });
      }
    }
    void read();
    return () => { active = false; };
  }, [receipt, recordId, operations, targetSiteId]);

  const shown = result?.receipt === receipt && result.operations === operations && result.recordId === recordId
    && result.targetSiteId === targetSiteId ? result : null;
  if (!shown) return <p role="status">Checking harvest details…</p>;
  const { detail, allocations } = shown;
  if (!detail || !allocations || !receipt.isCurrent() || !operations.isCurrent()) {
    return <p role="status">Harvest details could not be checked. Recheck the saved records.</p>;
  }
  const { record, link, cropKey } = detail;
  const bed = beds.find(bed => bed.id === link.bedId)?.label ?? link.bedId;
  return <section aria-label="Harvest details" className="mt-1 grid gap-2 rounded-lg border border-[var(--border)] p-3 break-words">
    <dl className="grid gap-1">
      <div><dt className="inline font-medium">Recorded harvest</dt> · <dd className="inline">{exactQuantityText(record.quantity, record.unit)}</dd></div>
      <div><dt className="inline font-medium">Picked</dt> · <dd className="inline">{record.observedOn}</dd></div>
      <div><dt className="inline font-medium">Entered</dt> · <dd className="inline">{record.recordedOn ?? 'Unknown'}</dd></div>
      <div><dt className="inline font-medium">Mapped bed and cycle</dt> · <dd className="inline">{bed} · {cropByKey(cropKey)?.name ?? cropKey} · planned first pick {link.plannedDate}</dd></div>
    </dl>
    <h4 className="font-semibold">Buyer allocations</h4>
    {allocations.status === 'held' ? <p>{allocationHolds[allocations.reason]}</p>
      : allocations.rows.length === 0 ? <p>No saved buyer allocations for this harvest.</p>
        : <ul className="grid gap-1" aria-label="Checked buyer allocations">{allocations.rows.map(({ orderId, buyer, entry }) =>
          <li key={JSON.stringify([orderId, entry.start])}>
            <strong>{buyer}</strong> · {exactQuantityText(entry.quantity, entry.unit)}
            <span className="block">Allocated {entry.on}</span>
            <span className="block">Order window {entry.start} to before {entry.endExclusive}</span>
          </li>)}</ul>}
  </section>;
}

export default function GrowerWeeklyRecords({ siteId, operations, fulfilment, daily }: {
  siteId: string;
  operations: ReturnType<typeof useGrowerOperations>;
  fulfilment?: { targetSiteId: string; targets: readonly HarvestTarget[]; save?: BuyerFulfilmentSave; beds: readonly PlanBed[]; cycles: readonly WeeklyProductionCycle[] };
  daily?: { plan: DailyGardenPlan; targetSiteId: string };
}) {
  const workspace = useSampleWorkspace();
  let owner: string | null | undefined;
  try { owner = activeAccountUid(); }
  catch { owner = undefined; }
  const [checkRevision, setCheckRevision] = useState(0);
  const [selection, setSelection] = useState<{
    siteId: string; workspace: typeof workspace; owner: typeof owner; recordId: string;
  } | null>(null);
  const [snapshot, setSnapshot] = useState<{
    siteId: string; workspace: typeof workspace; revision: number; checkRevision: number; result: GardenReportRead | null;
  } | null>(null);

  useEffect(() => {
    const clearSelection = () => setSelection(null);
    clearSelection();
    window.addEventListener(SAMPLE_MODE_EVENT, clearSelection);
    return () => window.removeEventListener(SAMPLE_MODE_EVENT, clearSelection);
  }, [siteId, workspace, owner]);

  useEffect(() => {
    if (operations.status !== 'ready') return;
    let active = true;
    let receipt: GardenReportRead | null = null;
    const current = () => active && getSampleWorkspace() === workspace;
    void operations.readGardenReport(siteId, current).then(result => {
      if (!current()) {
        result?.release();
        return;
      }
      receipt = result;
      setSnapshot({ siteId, workspace, revision: operations.gardenRevision, checkRevision, result });
    }).catch(() => {
      if (current()) setSnapshot({ siteId, workspace, revision: operations.gardenRevision, checkRevision, result: null });
    });
    return () => {
      active = false;
      receipt?.release();
    };
  }, [siteId, workspace, operations.gardenRevision, operations.status, checkRevision]);

  const matches = snapshot?.siteId === siteId && snapshot.workspace === workspace
    && snapshot.revision === operations.gardenRevision && snapshot.checkRevision === checkRevision && operations.status === 'ready';
  const checking = operations.status === 'loading' || operations.status === 'ready' && !matches;
  const current = matches && snapshot?.result?.isCurrent() ? snapshot.result : null;
  // Keep the user's choice through a same-garden refresh. The detail only
  // mounts from the current receipt and checks the chosen pick again.
  const selected = owner !== undefined && selection?.siteId === siteId && selection.workspace === workspace && selection.owner === owner
    ? selection.recordId : null;
  const practice = workspace === 'green-horizon' && getSampleWorkspace() === workspace;
  const sales = practice ? getSandboxSales() : [];
  const recheck = () => setCheckRevision(value => value + 1);
  function recheckDay() {
    recheck();
    if (operations.status === 'held') void operations.refresh();
  }
  const renderDay: ComponentProps<typeof BuyerFulfilmentPanel>['renderDay'] = daily ? (buyers, sales, onReviewWindow) =>
    <GrowerDailyHandover key={JSON.stringify([siteId, workspace, owner])}
      plan={daily.plan} harvest={current} checkingHarvest={checking} buyers={buyers} sales={sales}
      checkPlan={operations.checkCurrent} onRecheck={recheckDay} onReviewWindow={onReviewWindow} /> : undefined;
  const dayWithoutFulfilment = renderDay && daily && !fulfilment ? renderDay(readDailyRequests(operations, daily.targetSiteId), null) : null;
  return <>{dayWithoutFulfilment}<section aria-label="Recorded production and sales" className="grid gap-3 rounded-lg border border-[var(--border)] p-3 text-sm md:grid-cols-2">
    <div>
      <h3 className="font-semibold">Linked harvests</h3>
      {current?.records.harvest.length
        ? <ul className="mt-2 space-y-1">{current.records.harvest.map(row => <li key={row.recordId}>
          Picked {row.observedOn} · {quantityText(row.quantity, row.unit)}
          {row.recordedOn && <span> · entered {row.recordedOn}</span>}
          <div><button type="button" className="min-h-11 underline" aria-expanded={selected === row.recordId}
            onClick={() => setSelection(selected === row.recordId ? null : { siteId, workspace, owner, recordId: row.recordId })}>
            {selected === row.recordId ? 'Hide harvest details' : 'View harvest details'}
          </button></div>
          {selected === row.recordId && <LinkedHarvestDetail receipt={current} recordId={row.recordId} operations={operations}
            targetSiteId={fulfilment?.targetSiteId ?? siteId} beds={fulfilment?.beds ?? []} />}
        </li>)}</ul>
        : current && !current.records.incomplete
          ? <p>No linked harvests were found. Link a picked record to a dated cycle in the Task Planner.</p>
          : <p>{checking ? 'Checking linked harvests…' : 'Linked harvest quantity is unknown. Saved links could not be checked for this garden.'}</p>}
      {current?.records.incomplete && <p>Some linked records could not be checked.</p>}
    </div>
    <div>
      <h3 className="font-semibold">{practice ? 'Recorded practice sales' : 'Recorded sales'}</h3>
      {practice && sales.length > 0 && <ul className="mt-2 space-y-1">{sales.map(row => {
        const quantity = recordQuantity(row), unit = recordUnit(row);
        return <li key={row.id}>{row.sold_at.slice(0, 10)} · {row.crop}
          {quantity !== null && unit ? ` · ${quantityText(quantity, unit)}` : ' · quantity unknown'}
          {row.buyer && <span> · {row.buyer}</span>}
        </li>;
      })}</ul>}
      <p className="mt-1">{fulfilment ? 'Review buyer deliveries in the fulfilment panel.' : 'Buyer delivery remains unknown. Sales stay in their own records.'}</p>
      <Link href="/records" prefetch={false} className="inline-flex min-h-11 items-center underline">View sales in Records</Link>
    </div>
  </section>
    {fulfilment && <BuyerFulfilmentPanel siteId={siteId} {...fulfilment} operations={operations} harvest={current} practice={practice}
      checkingHarvest={checking} checkRevision={checkRevision} onRecheckHarvest={recheck} renderDay={renderDay} />}
  </>;
}
