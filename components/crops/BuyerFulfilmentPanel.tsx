'use client';

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  harvestTargetUnit, harvestTargetWeekWindows, sanitiseHarvestTargets, type HarvestTarget, type PlanBed,
} from '@/lib/crop-plan';
import { cropByKey } from '@/lib/crop-catalog';
import type { BuyerSaleRead } from '@/lib/db/cycle-harvest';
import { addDecimalQuantity, decimalQuantityNumber, type DecimalQuantity } from '@/lib/farm-records';
import { projectBuyerFulfilment, type BuyerFulfilmentEntry, type CheckedFulfilmentSource, type FulfilmentLine } from '@/lib/international/buyer-fulfilment';
import type { DailyBuyerEvidence } from '@/lib/international/daily-garden-handover';
import { buyerPackingWeeks, packingQuantityText, packingWeekKey, projectBuyerOrderReview, projectBuyerPackingWeek } from '@/lib/international/buyer-packing-week';
import type { GardenReportRead } from '@/lib/international/projects/garden-report-source';
import { addGrowerUtcDays } from '@/lib/international/grower-planning';
import { weeklyProductionOrders, type WeeklyProductionCycle, type WeeklyProductionWindow } from '@/lib/international/grower-weekly-production';
import { buildBuyerPackingPrint, buildBuyerWeekPrint } from '@/lib/international/buyer-week-print';
import { downloadFile } from '@/lib/crop-export-deliver';
import { formatExactUnitDecimal, parseExactUnitDecimal } from '@/lib/length-units';
import { createHarvestSaveRequest, harvestSaveContextIsCurrent, harvestSaveResultMatches,
  type HarvestSaveContext, type HarvestSaveRequest, type HarvestSaveResult } from '@/lib/nursery-save-receipt';
import type { useGrowerOperations } from './useGrowerOperations';

export interface BuyerFulfilmentSave {
  context: HarvestSaveContext | null;
  onSave: (targets: HarvestTarget[], request: HarvestSaveRequest) => HarvestSaveResult | false;
}

type SourceSnapshot = {
  readonly revision: number;
  readonly checkRevision: number;
  readonly siteId: string;
  readonly harvest: GardenReportRead | null;
  readonly harvestSourcesChecked: boolean;
  readonly sales: BuyerSaleRead | null;
  readonly sources: readonly CheckedFulfilmentSource[];
  readonly current: () => boolean;
};

function entryKey(entry: BuyerFulfilmentEntry) {
  return JSON.stringify([entry.start, entry.kind, entry.sourceId]);
}

function checkedSubtotal(lines: readonly FulfilmentLine[], kind: BuyerFulfilmentEntry['kind']): number | null {
  const values = lines.filter(line => line.status === 'checked' && line.entry.kind === kind);
  return values.length ? decimalQuantityNumber(values.reduce<DecimalQuantity | undefined>(
    (total, line) => addDecimalQuantity(total, line.entry.quantity), undefined,
  )) : null;
}

const heldLabels = {
  'source-unavailable': 'Original record unavailable',
  'source-ambiguous': 'Duplicate record needs review',
  'source-changed': 'Original record changed',
  'invalid-evidence-date': 'Date needs review',
  'outside-quantity': 'Allocations exceed the recorded quantity',
  'source-needs-reconciliation': 'Another entry from this record needs review',
} as const;
const field = 'min-h-11 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-0)] px-2';
const button = 'inline-flex min-h-11 items-center rounded-lg border border-[var(--border)] px-3 disabled:opacity-50';
const deliveryReviewText = {
  held: 'Some saved delivery entries need review.',
  unavailable: 'Delivery evidence could not be fully checked.',
  missing: 'No checked delivery recorded for this order.',
  zero: 'Checked delivery is zero.',
  'request-unknown': 'Requested quantity is unknown for this window.',
  below: 'Checked delivery is below the request.',
  above: 'Checked delivery is above the request.',
  matches: 'Checked quantity matches the request.',
} as const;
const orderReviewFilters = {
  all: 'All orders',
  records: 'Records to check',
  differences: 'Checked quantities that differ',
} as const;
type OrderReviewFilter = keyof typeof orderReviewFilters;

export default function BuyerFulfilmentPanel({ siteId, targetSiteId, targets, operations, harvest, save, practice, beds, cycles,
  checkingHarvest, checkRevision, onRecheckHarvest, renderDay }: {
  siteId: string;
  targetSiteId: string;
  targets: readonly HarvestTarget[];
  operations: ReturnType<typeof useGrowerOperations>;
  harvest: GardenReportRead | null;
  save?: BuyerFulfilmentSave;
  practice: boolean;
  beds: readonly PlanBed[];
  cycles: readonly WeeklyProductionCycle[];
  checkingHarvest: boolean;
  checkRevision: number;
  onRecheckHarvest: () => void;
  renderDay?: (evidence: DailyBuyerEvidence | null, sales: BuyerSaleRead | null,
    onReviewWindow?: (window: WeeklyProductionWindow) => void) => ReactNode;
}) {
  const [snapshot, setSnapshot] = useState<SourceSnapshot | null>(null);
  const [selectedTarget, setSelectedTarget] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [selectedReviewWeek, setSelectedReviewWeek] = useState<{ garden: string; window: string } | null>(null);
  const [orderReviewFilter, setOrderReviewFilter] = useState<OrderReviewFilter>('all');
  const reviewDisclosure = useRef<HTMLDetailsElement>(null);
  const reviewContext = useRef<string | null>(null);
  const reviewGarden = JSON.stringify([siteId, targetSiteId, practice]);
  const reviewRevision = JSON.stringify([reviewGarden, operations.gardenRevision]);
  const [packingOpen, setPackingOpen] = useState(false);
  const [selectedPackingWeek, setSelectedPackingWeek] = useState('');
  const [packingMessage, setPackingMessage] = useState('');
  const packingDetails = useRef<HTMLDetailsElement>(null);
  const packingScope = useRef<object | null>(null);
  const [kind, setKind] = useState<BuyerFulfilmentEntry['kind']>('delivery');
  const [sourceId, setSourceId] = useState('');
  const [sourceFingerprint, setSourceFingerprint] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [on, setOn] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ binding: string; context: HarvestSaveContext } | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [message, setMessage] = useState('');
  const canReadBuyerSources = !!save;

  useEffect(() => {
    if (operations.status !== 'ready' || checkingHarvest) return;
    let active = true;
    const current = () => active && operations.isCurrent();
    void Promise.all(canReadBuyerSources
      ? [operations.readBuyerSales(current), harvest?.readLinkedHarvestSources() ?? null]
      : [null, null]).then(([sales, linked]) => {
      if (current()) setSnapshot({ revision: operations.gardenRevision, checkRevision, siteId, harvest, sales,
        harvestSourcesChecked: linked !== null,
        sources: [...(sales?.sources ?? []), ...(linked ?? [])], current });
    }).catch(() => {
      if (current()) setSnapshot(null);
    });
    return () => { active = false; };
  }, [operations, siteId, harvest, checkingHarvest, checkRevision, canReadBuyerSources]);

  const current = !checkingHarvest && snapshot?.revision === operations.gardenRevision && snapshot.checkRevision === checkRevision && snapshot.siteId === siteId
    && snapshot.harvest === harvest && snapshot.current() ? snapshot : null;
  const sources = current?.sources.filter(source => source.kind === 'sale'
    ? current.sales?.isCurrent() : current.harvest?.isCurrent()) ?? [];
  const bookCurrent = operations.status === 'ready' && operations.isCurrent();
  const rawTargets = bookCurrent ? operations.book.harvestTargets : undefined;
  const allTargets = bookCurrent ? sanitiseHarvestTargets(rawTargets ?? []) : [];
  // Reconciliation needs the complete book. An order dropped by sanitisation
  // can still make a claim against the same harvest or delivery source.
  const packingBookChecked = bookCurrent
    && (rawTargets === undefined || Array.isArray(rawTargets) && rawTargets.length === allTargets.length);
  const target = targets.find(row => row.id === selectedTarget) ?? targets[0];
  const periods = target ? harvestTargetWeekWindows(target) : [];
  const period = periods.find(row => row.start === selectedPeriod) ?? periods[0];
  const binding = JSON.stringify([targetSiteId, target?.id, period?.start, period?.endExclusive]);
  useEffect(() => {
    if (draft && (draft.binding !== binding || !harvestSaveContextIsCurrent(draft.context))) {
      setDraft(null); setEditing(null); setSourceId(''); setSourceFingerprint(null); setQuantity(''); setOn('');
      setMessage('The saved plan changed. Enter the buyer details again.');
    }
  }, [binding, draft, save?.context, operations.gardenRevision]);

  const checkedOn = new Date().toISOString().slice(0, 10);
  const mapped = (rows: readonly HarvestTarget[]) => rows.map(row => row.siteId === targetSiteId ? { ...row, mappedSiteId: siteId } : row);
  const allLines = target && period ? projectBuyerFulfilment(mapped(allTargets), sources, checkedOn) : [];
  const lines = target && period ? allLines.filter(line => line.targetId === target.id && line.entry.start === period.start) : [];
  const savedWeeks = (reviewOpen || packingOpen) && packingBookChecked ? buyerPackingWeeks(targetSiteId, allTargets) : [];
  const packingWeeks = packingOpen ? savedWeeks : [];
  const packingWeek = packingWeeks.find(week => packingWeekKey(week) === selectedPackingWeek)
    ?? packingWeeks.find(week => period && packingWeekKey(week) === packingWeekKey(period))
    ?? packingWeeks[0];
  const packing = packingWeek ? projectBuyerPackingWeek(targetSiteId, packingWeek, allTargets, allLines) : null;
  const selectedWindow = selectedReviewWeek?.garden === reviewGarden ? selectedReviewWeek.window : null;
  const reviewWeek = selectedWindow
    ? savedWeeks.find(week => packingWeekKey(week) === selectedWindow)
    : savedWeeks.find(week => period && packingWeekKey(week) === packingWeekKey(period)) ?? savedWeeks[0];
  const missingReviewWindow = packingBookChecked && !!selectedWindow && !reviewWeek;
  const review = reviewOpen && reviewWeek && current ? projectBuyerOrderReview(targetSiteId, reviewWeek, allTargets, allLines,
    !!current.sales?.isCurrent() && !current.sales.incomplete) : null;
  const visibleReviewOrders = review?.orders.filter(order => {
    if (orderReviewFilter === 'all') return true;
    if (orderReviewFilter === 'differences') {
      return order.review === 'below' || order.review === 'above'
        || (order.review === 'zero' && order.requested !== null && order.requested > 0);
    }
    return order.review === 'held' || order.review === 'unavailable' || order.review === 'missing'
      || order.review === 'request-unknown' || (order.review === 'zero' && order.requested === null);
  }) ?? [];
  const activePackingWeek = packingWeek ? packingWeekKey(packingWeek) : null;
  const incompleteSourceEvidence = !current?.sales || !current?.harvest || !current.harvestSourcesChecked
    || current.sales.incomplete || current.harvest.records.incomplete;
  useLayoutEffect(() => {
    reviewContext.current = reviewRevision;
    return () => { reviewContext.current = null; };
  }, [reviewRevision]);
  useLayoutEffect(() => {
    // Invalidate the receipt synchronously on a committed context change,
    // before a pending download can click its prepared link.
    packingScope.current = current && activePackingWeek ? {} : null;
    return () => { packingScope.current = null; };
  }, [activePackingWeek, checkedOn, current, operations, practice, siteId, targetSiteId]);
  const unit = target ? harvestTargetUnit(target) : 'kg';
  const available = target ? sources.filter(source => source.cropKey === target.cropKey && source.unit === unit
    && (source.kind === 'sale' ? kind === 'delivery' : kind === 'harvest-allocation')) : [];
  const selectedSource = available.find(source => source.id === sourceId && source.fingerprint === sourceFingerprint);

  function clearDraft() { setDraft(null); setEditing(null); setSourceId(''); setSourceFingerprint(null); setQuantity(''); setOn(''); }
  function beginDraft() {
    const context = save?.context;
    if (context && harvestSaveContextIsCurrent(context)) setDraft(previous => previous ?? { binding, context });
  }
  function checkRecords() {
    clearDraft(); onRecheckHarvest();
  }
  function chooseEntry(entry: BuyerFulfilmentEntry) {
    const context = save?.context;
    if (!context || !harvestSaveContextIsCurrent(context)) {
      setMessage('Reopen the current buyer records before editing.'); return;
    }
    setDraft({ binding, context }); setEditing(entryKey(entry)); setKind(entry.kind);
    const unchanged = sources.some(source => source.id === entry.sourceId && source.fingerprint === entry.sourceFingerprint
      && source.kind === (entry.kind === 'delivery' ? 'sale' : 'harvest'));
    setSourceId(unchanged ? entry.sourceId : '');
    setSourceFingerprint(unchanged ? entry.sourceFingerprint : null);
    setQuantity(formatExactUnitDecimal(entry.quantity)); setOn(entry.on);
    setMessage(unchanged ? '' : 'Select the checked record again to confirm this correction.');
  }

  async function persist(entry: BuyerFulfilmentEntry | null, removeKey: string | null) {
    if (pending.current || !target || !current || !operations.isCurrent() || !save?.context || !harvestSaveContextIsCurrent(save.context)) {
      setMessage('Reopen the current buyer records before saving.'); return;
    }
    const savedTarget = allTargets.find(row => row.id === target.id && row.siteId === targetSiteId);
    if (!savedTarget || !period || operations.status !== 'ready'
      || allTargets.length !== (operations.book.harvestTargets ?? []).length) {
      setMessage('The saved buyer orders need review.'); return;
    }
    const existing = savedTarget.fulfilment ?? [];
    if (removeKey && !existing.some(row => entryKey(row) === removeKey)) {
      setMessage('This entry changed. Check the current buyer records.'); return;
    }
    const retained = existing.filter(row => entryKey(row) !== removeKey);
    if (entry && retained.some(row => entryKey(row) === entryKey(entry))) {
      setMessage('This record already has an entry in the selected week. Edit the existing entry.'); return;
    }
    const next = allTargets.map(row => row.id === savedTarget.id ? {
      ...row, fulfilment: entry ? [...retained, entry] : retained,
    } : row);
    if (sanitiseHarvestTargets(next).length !== allTargets.length) {
      setMessage('Check the date, quantity and unit for this week.'); return;
    }
    if (entry) {
      const proposed = projectBuyerFulfilment(mapped(next), sources, checkedOn).find(line => line.entry === entry);
      if (!proposed || proposed.status === 'held') {
        setMessage(proposed?.status === 'held' ? heldLabels[proposed.reason] : 'Check the selected saved record.');
        return;
      }
    }
    const request = createHarvestSaveRequest(save.context, next);
    if (!request) { setMessage('The saved buyer orders changed. Reopen this plan.'); return; }
    pending.current = true; setBusy(true);
    try {
      const confirmed = entry?.kind === 'delivery' ? await current.sales?.checkCurrent()
        : entry?.kind === 'harvest-allocation' ? await current.harvest?.checkCurrent() : true;
      if (!confirmed || !current.current() || !harvestSaveContextIsCurrent(save.context)) {
        setMessage('The selected record or workspace changed. Check the records again.');
        checkRecords(); return;
      }
      const result = save.onSave(next, request);
      if (!harvestSaveResultMatches(result, request)) {
        setMessage('Save was not confirmed. Reopen this plan before retrying.'); return;
      }
      clearDraft();
      setMessage(entry ? 'Buyer entry saved. The original record is retained.' : 'Buyer entry removed.');
    } catch {
      setMessage('Buyer entry could not be saved. Check the current records and try again.');
    } finally { pending.current = false; setBusy(false); }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || draft.binding !== binding || !harvestSaveContextIsCurrent(draft.context)) {
      clearDraft(); setMessage('This buyer draft belongs to an earlier plan. Enter the current details again.'); return;
    }
    const parsed = parseExactUnitDecimal(quantity);
    if (!period || !selectedSource || parsed.status !== 'ready' || parsed.value < 0 || !on) {
      setMessage('Choose a checked record and enter a date and quantity. Enter 0 to record zero.'); return;
    }
    void persist({ start: period.start, endExclusive: period.endExclusive, kind, on, unit, quantity: parsed.value,
      sourceId: selectedSource.id, sourceFingerprint: selectedSource.fingerprint,
    }, editing);
  }

  const dailyBuyerEvidence = packingBookChecked ? {
    targetSiteId, targets: allTargets, lines: current ? allLines : [],
    salesComplete: !!current?.sales?.isCurrent() && !current.sales.incomplete,
    allocationsComplete: !!current?.harvestSourcesChecked && !!current.harvest?.isCurrent()
      && !current.harvest.records.incomplete,
  } : null;
  function reviewRequestWindow(window: WeeklyProductionWindow) {
    const disclosure = reviewDisclosure.current;
    if (!disclosure || reviewContext.current !== reviewRevision || !operations.isCurrent()) return;
    const key = packingWeekKey(window);
    if (!buyerPackingWeeks(targetSiteId, allTargets).some(week => packingWeekKey(week) === key)) return;
    setSelectedReviewWeek({ garden: reviewGarden, window: key });
    setOrderReviewFilter('all');
    setReviewOpen(true);
    disclosure.open = true;
    disclosure.querySelector('summary')?.focus();
  }
  const day = renderDay?.(dailyBuyerEvidence, current?.sales ?? null,
    dailyBuyerEvidence && target && period ? reviewRequestWindow : undefined);
  if (!target || !period) return day ?? null;
  const allocated = checkedSubtotal(lines, 'harvest-allocation'), delivered = checkedSubtotal(lines, 'delivery');
  const show = (value: number | null) => value === null ? 'Unknown' : `${formatExactUnitDecimal(value)} ${unit === 'each' ? 'items' : unit}`;
  const quantities = weeklyProductionOrders(target, []).find(row => row.start === period.start);
  const linked = sources.filter(source => source.kind === 'harvest' && source.cropKey === target.cropKey && source.unit === unit
    && source.sourceOn >= period.start && source.sourceOn < period.endExclusive);
  const counts = new Map<string, number>();
  for (const source of linked) counts.set(source.id, (counts.get(source.id) ?? 0) + 1);
  const uniquelyLinked = linked.filter(source => counts.get(source.id) === 1);
  const harvested = uniquelyLinked.length ? decimalQuantityNumber(uniquelyLinked.reduce<DecimalQuantity | undefined>(
    (sum, source) => addDecimalQuantity(sum, source.quantity), undefined,
  )) : null;
  const totals = [
    { label: 'Ordered', value: show(quantities?.requested ?? null) },
    { label: 'Planned', value: show(quantities?.planned ?? null) },
    { label: 'Harvested in this garden', value: show(harvested) },
    { label: 'Allocated to this order', value: show(allocated) },
    { label: 'Recorded delivery', value: show(delivered) },
  ];

  function reportChecks(source: SourceSnapshot, viewCurrent = () => true) {
    const stillCurrent = () => viewCurrent() && source.current() && operations.isCurrent()
      && (source.sales?.isCurrent() ?? true) && (source.harvest?.isCurrent() ?? true);
    const check = async () => stillCurrent()
      && await operations.checkCurrent()
      && (await source.sales?.checkCurrent() ?? true)
      && (await source.harvest?.checkCurrent() ?? true)
      && stillCurrent();
    return { stillCurrent, check };
  }

  async function printPackingWeek() {
    const scope = packingScope.current;
    if (pending.current || !scope || !current || !packingWeek || !packing?.orders.length) return;
    const through = addGrowerUtcDays(packingWeek.endExclusive, -1);
    if (!through) return;
    const sameView = () => packingScope.current === scope && packingDetails.current?.open === true;
    const { check, stillCurrent } = reportChecks(current, () => sameView()
      && new Date().toISOString().slice(0, 10) === checkedOn);
    if (!stillCurrent()) {
      setPackingMessage('Check the current records before downloading this sheet.');
      return;
    }
    pending.current = true; setBusy(true); setPackingMessage('');
    try {
      const html = buildBuyerPackingPrint({
        ...packing, site: current.harvest?.records.siteLabel ?? (practice ? 'Green Horizon' : 'Selected mapped garden'),
        start: packingWeek.start, through, practice, incompleteEvidence: incompleteSourceEvidence,
      });
      const outcome = await downloadFile(new Blob([html], { type: 'text/html;charset=utf-8' }),
        `${practice ? 'DEMO-' : ''}buyer-packing-handover.html`, check, stillCurrent);
      if (sameView()) setPackingMessage(outcome === 'downloaded'
        ? 'Packing sheet downloaded. Open the file to print it.'
        : 'The records changed. Check them again before downloading this sheet.');
    } catch {
      if (sameView()) setPackingMessage('The packing sheet could not be prepared.');
    } finally { pending.current = false; setBusy(false); }
  }

  async function printWeek() {
    if (pending.current || !current || !period || !target) return;
    pending.current = true; setBusy(true);
    const { check, stillCurrent } = reportChecks(current);
    try {
      if (!await check()) {
        setMessage('The records changed. Check the current records before printing.');
        checkRecords(); return;
      }
      const work = cycles.flatMap(cycle => {
        const bed = beds.find(row => row.id === cycle.bedId)?.label ?? 'Mapped bed';
        const crop = cropByKey(cycle.cropKey)?.name ?? cycle.cropKey;
        const basis = cycle.basis === 'accepted' ? 'Saved plan' : 'Worked example';
        const schedule = cycle.schedule;
        const entries = [
          ...(schedule.nurseryStartDate ? [{ date: schedule.nurseryStartDate, task: `Sow ${crop} in nursery` }] : []),
          { date: schedule.fieldEntryDate, task: schedule.nurseryStartDate ? `Plant ${crop}` : `Direct sow ${crop}` },
          { date: schedule.firstHarvestDate, task: `First pick · ${crop}` },
        ];
        return entries.filter(row => row.date >= period.start && row.date < period.endExclusive)
          .map(row => ({ ...row, bed, basis }));
      }).sort((a, b) => a.date.localeCompare(b.date));
      const html = buildBuyerWeekPrint({
        site: current.harvest?.records.siteLabel ?? (practice ? 'Green Horizon' : 'Selected mapped garden'),
        buyer: target.outlet ?? 'Buyer target', crop: cropByKey(target.cropKey)?.name ?? target.cropKey,
        start: period.start, through: addGrowerUtcDays(period.endExclusive, -1) ?? period.start, practice, totals, work,
        incompleteEvidence: incompleteSourceEvidence,
        entries: lines.map(line => ({
          date: line.entry.on, kind: line.entry.kind === 'delivery' ? 'Delivery' : 'Harvest allocation',
          quantity: show(line.entry.quantity), status: line.status === 'checked' ? 'Checked' : heldLabels[line.reason],
        })),
      });
      const outcome = await downloadFile(new Blob([html], { type: 'text/html;charset=utf-8' }),
        `${practice ? 'DEMO-' : ''}weekly-work-and-buyers.html`, check, stillCurrent);
      setMessage(outcome === 'downloaded' ? 'Weekly summary downloaded. Open the file to print it.' : 'Weekly summary was not downloaded.');
    } catch {
      setMessage('The weekly summary could not be prepared.');
    } finally { pending.current = false; setBusy(false); }
  }

  const fulfilment = <section aria-label="Buyer fulfilment" className="mt-3 min-w-0 space-y-3 rounded-lg border border-[var(--border)] p-3 text-sm">
    <h3 className="font-semibold">Buyer fulfilment</h3>
    {practice && <p>Fictional delivery and allocation records for practice.</p>}
    <details ref={reviewDisclosure} className="min-w-0 rounded-lg border border-[var(--border)] px-3"
      onToggle={event => setReviewOpen(event.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Weekly order review</summary>
      {reviewOpen && <section aria-label="Weekly buyer order review" className="grid gap-3 pb-3">
        {savedWeeks.length > 0 && <label className="grid min-w-0 gap-1">
            Review week
            <select className={field} value={reviewWeek ? packingWeekKey(reviewWeek) : ''}
              onChange={event => setSelectedReviewWeek({ garden: reviewGarden, window: event.target.value })}>
              {missingReviewWindow && <option value="" disabled>Choose a saved week</option>}
              {savedWeeks.map(week => <option key={packingWeekKey(week)} value={packingWeekKey(week)}>
                {week.start} to {addGrowerUtcDays(week.endExclusive, -1)}
              </option>)}
            </select>
          </label>}
        {reviewWeek ? review ? <>
            <label className="grid min-w-0 gap-1">
              Show orders
              <select className={field} value={orderReviewFilter}
                onChange={event => setOrderReviewFilter(event.target.value as OrderReviewFilter)}>
                {Object.entries(orderReviewFilters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            {review.overlappingOrders > 0 && <p>Other buyer orders overlap these dates but use different week boundaries.</p>}
            {visibleReviewOrders.length ? <ul className="m-0 grid list-none gap-2 p-0" aria-label="Buyer orders for review">
              {visibleReviewOrders.map(order => <li key={JSON.stringify([siteId, targetSiteId, packingWeekKey(reviewWeek), order.targetId])}
                className="min-w-0 rounded-lg border border-[var(--border)] p-3 [overflow-wrap:anywhere]">
                <strong>{order.buyer} · {order.crop}</strong>
                <dl className="mt-1 grid gap-1 sm:grid-cols-2">
                  <div><dt>Requested</dt><dd>{packingQuantityText(order.requested, order.unit)}</dd></div>
                  <div><dt>Checked delivery</dt><dd>{order.checkedDelivery === null ? 'Unknown'
                    : `${order.checkedDelivery} ${order.unit === 'each' ? 'items' : order.unit}`}</dd></div>
                </dl>
                <p>{deliveryReviewText[order.review]}</p>
                <details>
                  <summary className="min-h-11 cursor-pointer py-3 underline">Review delivery evidence</summary>
                  <p>{reviewWeek.start} to {addGrowerUtcDays(reviewWeek.endExclusive, -1)}</p>
                  {order.deliveries.length ? <ul>
                    {order.deliveries.map(line => <li key={entryKey(line.entry)}>
                      {line.entry.on} · {packingQuantityText(line.entry.quantity, order.unit)}
                      {' · '}{line.status === 'checked' ? 'Checked' : heldLabels[line.reason]}
                    </li>)}
                  </ul> : <p>No saved delivery entries in this window.</p>}
                </details>
              </li>)}
            </ul> : <p role="status">No buyer orders match this view for the selected week.</p>}
            <p>Checked amounts cover the records shown. Delivery completeness is unknown.</p>
          </> : <p role="status">Delivery evidence is being checked or unavailable.</p>
        : <p role="status">{missingReviewWindow ? 'The selected request window is no longer saved for this garden.'
          : packingBookChecked ? 'No saved buyer weeks are available for this garden.'
          : 'The saved buyer orders need review before this week can be checked.'}</p>}
      </section>}
    </details>
    {save && <><details ref={packingDetails} className="min-w-0 rounded-lg border border-[var(--border)] px-3" onToggle={event => {
      if (!event.currentTarget.open) {
        packingScope.current = null;
        setPackingMessage('');
      }
      setPackingOpen(event.currentTarget.open);
    }}>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold">Packing and handover sheet</summary>
      {packingOpen && (packingWeek && packing ? <div className="grid gap-3 pb-3">
        <label className="grid min-w-0 gap-1">
          Packing week
          <select className={field} value={packingWeekKey(packingWeek)} disabled={busy}
            onChange={event => {
              packingScope.current = null;
              setPackingMessage('');
              setSelectedPackingWeek(event.target.value);
            }}>
            {packingWeeks.map(week => <option key={packingWeekKey(week)} value={packingWeekKey(week)}>
              {week.start} to {addGrowerUtcDays(week.endExclusive, -1)}
            </option>)}
          </select>
        </label>
        {packing.overlappingOrders > 0 && <p>Other buyer orders overlap these dates but use different week boundaries.</p>}
        {incompleteSourceEvidence && <p>Some harvest or sale evidence is unavailable.</p>}
        <ul className="m-0 grid list-none gap-2 p-0" aria-label="Buyer orders for the packing week">
          {packing.orders.map(order => {
            const amount = (value: number | null) => packingQuantityText(value, order.unit);
            return <li key={order.targetId} className="min-w-0 rounded-lg border border-[var(--border)] p-3 [overflow-wrap:anywhere]">
              <strong>{order.buyer} · {order.crop}</strong>
              <dl className="mt-1 grid gap-1 sm:grid-cols-3">
                <div><dt>Requested</dt><dd>{amount(order.requested)}</dd></div>
                <div><dt>Checked allocation</dt><dd>{amount(order.allocated.checked)}</dd></div>
                <div><dt>Checked delivery</dt><dd>{amount(order.delivered.checked)}</dd></div>
              </dl>
              {order.allocated.held > 0 && <p>{order.allocated.held} {order.allocated.held === 1 ? 'allocation' : 'allocations'} held for review.</p>}
              {order.delivered.held > 0 && <p>{order.delivered.held} {order.delivered.held === 1 ? 'delivery' : 'deliveries'} held for review.</p>}
            </li>;
          })}
        </ul>
        <p>Held entries are excluded from checked quantities. Delivery completeness is unknown.</p>
        <button type="button" className={button} disabled={busy || !current || !packing.orders.length}
          onClick={() => void printPackingWeek()}>Download printable packing sheet</button>
        {packingMessage && <p role="status">{packingMessage}</p>}
      </div> : <p className="pb-3" role="status">{packingBookChecked
        ? 'No saved buyer weeks are available for this garden.'
        : 'The saved buyer orders need review before the packing sheet can be prepared.'}</p>)}
    </details>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid">Buyer order<select className={field} disabled={busy} value={target.id} onChange={event => {
        setSelectedTarget(event.target.value); setSelectedPeriod(''); clearDraft();
      }}>{targets.map(row => <option key={row.id} value={row.id}>{row.outlet ?? 'Buyer target'} · {cropByKey(row.cropKey)?.name ?? row.cropKey}</option>)}</select></label>
      <label className="grid">Order week<select className={field} disabled={busy} value={period.start} onChange={event => {
        setSelectedPeriod(event.target.value); clearDraft();
      }}>{periods.map(row => <option key={row.start} value={row.start}>{row.start}</option>)}</select></label>
    </div>
    <dl className="grid gap-2 sm:grid-cols-2">{totals.map(row => <div key={row.label}>
      <dt>{row.label}</dt><dd className="font-semibold">{row.value}</dd>
    </div>)}</dl>
    {(current?.sales?.incomplete || current?.harvest?.records.incomplete) && <p>Some source records need review.</p>}
    <p>Delivery completeness is unknown. Sale dates and picking dates are shown with their original records.</p>
    {lines.length > 0 && <ul className="space-y-2">{lines.map(line => <li key={entryKey(line.entry)}>
      <p>{line.entry.kind === 'delivery' ? 'Delivery' : 'Harvest allocation'} · {line.entry.on} · {show(line.entry.quantity)}
        {line.status === 'held' ? ` · ${heldLabels[line.reason]}` : ' · Checked'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={busy} onClick={() => chooseEntry(line.entry)}>Edit buyer entry</button>
        <button type="button" className={button} disabled={busy} onClick={() => void persist(null, entryKey(line.entry))}>Remove buyer entry</button>
      </div>
    </li>)}</ul>}
    <button type="button" className={button} disabled={busy || checkingHarvest} onClick={checkRecords}>Check harvest and sales</button>
    <form onSubmit={submit} onChange={beginDraft} className="grid gap-2" aria-label="Buyer entry">
      <label className="grid">Entry type<select className={field} value={kind} disabled={busy} onChange={event => {
        setKind(event.target.value as BuyerFulfilmentEntry['kind']); setSourceId(''); setSourceFingerprint(null);
      }}><option value="delivery">Delivery against a recorded sale</option><option value="harvest-allocation">Allocate linked harvest</option></select></label>
      <label className="grid min-w-0">Checked record<select className={field} value={selectedSource?.id ?? ''} disabled={busy} onChange={event => {
        const checked = available.find(source => source.id === event.target.value);
        setSourceId(checked?.id ?? ''); setSourceFingerprint(checked?.fingerprint ?? null);
      }}>
        <option value="">Choose a checked record</option>{available.map(source => (
          <option key={source.id} value={source.id}>
            {source.kind === 'sale' && `${source.recordedBuyer ?? 'Buyer not recorded'} · `}
            {source.sourceOn} · {show(source.quantity)} · {source.id}
          </option>
        ))}
      </select></label>
      <label className="grid">{kind === 'delivery' ? 'Actual handover date' : 'Allocation date'}<input className={field} type="date" value={on} disabled={busy} onChange={event => setOn(event.target.value)} /></label>
      <label className="grid">Entry quantity<input className={field} inputMode="decimal" value={quantity} disabled={busy} onChange={event => setQuantity(event.target.value)} /></label>
      <button type="submit" className={button} disabled={busy || !current || !save.context}>
        {editing ? 'Save buyer correction' : 'Save buyer entry'}
      </button>
      {editing && <button type="button" className={button} onClick={clearDraft} disabled={busy}>Cancel buyer correction</button>}
    </form>
    <button type="button" className={button} disabled={busy || !current} onClick={() => void printWeek()}>
      Download weekly work and buyer summary
    </button>
    {message && <p role="status">{message}</p>}</>}
  </section>;
  return day ? <>{day}{fulfilment}</> : fulfilment;
}
