'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AssistantDeviceShare } from '@/components/assistant/AssistantDeviceShare';
import { activeAccountUid } from '@/lib/account-local-storage';
import { captureAssistantHandoverSnapshot } from '@/lib/assistant-handover-snapshot';
import { cropByKey } from '@/lib/crop-catalog';
import type { BuyerSaleRead } from '@/lib/db/cycle-harvest';
import { getFirebase } from '@/lib/firebase/init';
import type { FulfilmentLine } from '@/lib/international/buyer-fulfilment';
import { packingQuantityText } from '@/lib/international/buyer-packing-week';
import { buildDailyHandoverPrint, handoverWindowStatus } from '@/lib/international/daily-handover-print';
import { dailyBuyerWindows, dailyPicking, firstPracticePickingDay,
  type DailyBuyerEvidence, type DailyGardenPlan } from '@/lib/international/daily-garden-handover';
import { addGrowerUtcDays, isGrowerUtcDate } from '@/lib/international/grower-planning';
import type { WeeklyProductionWindow } from '@/lib/international/grower-weekly-production';
import { reportableGardenSites } from '@/lib/international/projects/garden-report';
import type { GardenHarvestDay, GardenReportRead } from '@/lib/international/projects/garden-report-source';
import { coordinateSiteIdForPlace } from '@/lib/international/site-context';
import { formatExactUnitDecimal } from '@/lib/length-units';
import { downloadFile } from '@/lib/file-delivery';
import { isSampleMode } from '@/lib/sample-mode';
import { loadPlaces, readPlacesForPhaseObservation } from '@/lib/saved-places';

const control = 'min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg-0)] px-3 disabled:opacity-50';
const panel = 'min-w-0 break-words rounded-lg border border-[var(--border)] p-3';

export default function GrowerDailyHandover({ plan, harvest, checkingHarvest, buyers, sales, checkPlan, onRecheck, onReviewWindow }: {
  plan: DailyGardenPlan;
  harvest: GardenReportRead | null;
  checkingHarvest: boolean;
  buyers: DailyBuyerEvidence | null;
  sales?: BuyerSaleRead | null;
  checkPlan: () => Promise<boolean>;
  onRecheck?: () => void;
  onReviewWindow?: (window: WeeklyProductionWindow) => void;
}) {
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [read, setRead] = useState<{ request: object; result: GardenHarvestDay | null; planCurrent: boolean } | null>(null);
  const [saleRead, setSaleRead] = useState<{ request: object; current: boolean } | null>(null);
  const [printing, setPrinting] = useState(false);
  const [printResult, setPrintResult] = useState<{ scope: object; message: string } | null>(null);
  const printContext = useRef<object | null>(null);
  const pendingPrint = useRef(false);
  const today = new Date().toISOString().slice(0, 10);
  const day = pickedDay ?? firstPracticePickingDay(plan) ?? today;
  const valid = isGrowerUtcDate(day);
  const previous = valid ? addGrowerUtcDays(day, -1) : null;
  const next = valid ? addGrowerUtcDays(day, 1) : null;
  const current = harvest?.records.siteId === plan.siteId && harvest.isCurrent() ? harvest : null;
  const site = current?.records.siteLabel
    ?? reportableGardenSites(loadPlaces(), new Set([plan.siteId]))[0]?.label;
  const harvestRequest = useMemo(() => ({ day, valid, current, checkPlan }), [day, valid, current, checkPlan, plan.siteId]);
  const saleRequest = useMemo(() => ({ sales, valid }), [day, sales, valid, plan.siteId]);

  useEffect(() => {
    if (!harvestRequest.valid) return;
    let active = true;
    async function checkDay() {
      const { current, day, checkPlan } = harvestRequest;
      try {
        const result = await current?.readLinkedHarvestDay(day);
        if (!active) return;
        const checked = result && current?.isCurrent() ? result : null;
        const planCurrent = !!checked || await checkPlan();
        if (active) setRead({ request: harvestRequest, result: checked && current?.isCurrent() ? checked : null, planCurrent });
      } catch {
        if (active) setRead({ request: harvestRequest, result: null, planCurrent: false });
      }
    }
    void checkDay();
    return () => { active = false; };
  }, [harvestRequest]);

  useEffect(() => {
    const { sales, valid } = saleRequest;
    if (!valid || !sales?.isCurrent()) return;
    let active = true;
    void sales.checkCurrent().then(current => {
      if (active) setSaleRead({ request: saleRequest, current });
    }).catch(() => {
      if (active) setSaleRead({ request: saleRequest, current: false });
    });
    return () => { active = false; };
  }, [saleRequest]);

  const matchingRead = read?.request === harvestRequest;
  const checkedHarvest = matchingRead && current?.isCurrent() ? read.result : null;
  const planCurrent = matchingRead && read.planCurrent;
  const dayPlan = planCurrent ? plan : { ...plan, cycles: plan.cycles.filter(cycle => cycle.basis === 'worked-example') };
  const salesCurrent = !!sales?.isCurrent() && saleRead?.request === saleRequest && saleRead.current;
  const dailyBuyerEvidence = buyers && (planCurrent || plan.practice) ? {
    ...buyers,
    salesComplete: !!salesCurrent && buyers.salesComplete,
    allocationsComplete: !!checkedHarvest && !checkedHarvest.incomplete && buyers.allocationsComplete,
    lines: planCurrent ? buyers.lines.map((line): FulfilmentLine => line.status === 'held'
      || (line.entry.kind === 'delivery' ? salesCurrent : checkedHarvest) ? line
        : { ...line, status: 'held', reason: 'source-unavailable' }) : [],
  } : null;
  const picking = dailyPicking(dayPlan, day);
  const windows = dailyBuyerEvidence ? dailyBuyerWindows(dailyBuyerEvidence, day) : [];
  const printScope = useMemo(() => ({}), [plan, site, harvestRequest, read, checkingHarvest, buyers, saleRequest, saleRead]);
  useLayoutEffect(() => {
    printContext.current = printScope;
    return () => { printContext.current = null; };
  }, [printScope]);
  const canPrint = valid && planCurrent && !checkingHarvest
    && (!sales?.isCurrent() || saleRead?.request === saleRequest);
  const shareOwner = plan.practice || isSampleMode() ? null : activeAccountUid();
  const findSharePlace = () => readPlacesForPhaseObservation().find(place => coordinateSiteIdForPlace(place) === plan.siteId);
  const sharePlace = shareOwner ? findSharePlace() : undefined;
  const sharePlaceStamp = sharePlace ? JSON.stringify(sharePlace) : null;

  async function captureHandover() {
    const stillCurrent = () => !!shareOwner && !!sharePlaceStamp && !plan.practice && !isSampleMode()
      && printContext.current === printScope && activeAccountUid() === shareOwner
      && getFirebase()?.auth.currentUser?.uid === shareOwner && new Date().toISOString().slice(0, 10) === today
      && JSON.stringify(findSharePlace()) === sharePlaceStamp;
    return !canPrint ? null : captureAssistantHandoverSnapshot({ plan: dayPlan, day, checkedOn: today,
      harvest: checkedHarvest, buyers: dailyBuyerEvidence, report: current, isCurrent: stillCurrent, checkPlan });
  }

  async function printDay() {
    if (!canPrint || pendingPrint.current) return;
    const sameView = () => printContext.current === printScope;
    const stillCurrent = () => sameView() && (!checkedHarvest || !!current?.isCurrent())
      && (!salesCurrent || !!sales?.isCurrent());
    const recheck = async () => stillCurrent() && await checkPlan()
      && (!checkedHarvest || !!await current?.checkCurrent())
      && (!salesCurrent || !!await sales?.checkCurrent()) && stillCurrent();
    pendingPrint.current = true;
    setPrinting(true);
    setPrintResult(null);
    try {
      const sheet = buildDailyHandoverPrint({
        site: site ?? 'Selected garden', day, plan: dayPlan, picking, harvest: checkedHarvest,
        buyers: dailyBuyerEvidence ? { windows, salesComplete: dailyBuyerEvidence.salesComplete,
          allocationsComplete: dailyBuyerEvidence.allocationsComplete } : null,
      });
      const outcome = await downloadFile(new Blob([sheet], { type: 'text/html;charset=utf-8' }),
        `${plan.practice ? 'DEMO-' : ''}daily-handover-${day}.html`, recheck, stillCurrent);
      if (sameView()) setPrintResult({ scope: printScope, message: outcome === 'downloaded'
        ? 'Daily handover downloaded. Open the file to print it.'
        : 'The records could not be rechecked. Refresh before downloading the daily handover.' });
    } catch {
      if (sameView()) setPrintResult({ scope: printScope, message: 'The daily handover could not be prepared.' });
    } finally {
      pendingPrint.current = false;
      setPrinting(false);
    }
  }

  return <section id="daily-harvest-handover" aria-labelledby="daily-harvest-handover-heading" tabIndex={-1}
    className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-3">
    <h3 id="daily-harvest-handover-heading" className="scroll-mt-3 font-display text-lg font-semibold">Daily harvest and buyer handover</h3>
    {site && <p className="break-words">{site}</p>}
    {plan.practice && <p>Practice garden. Dates and records here are fictional.</p>}
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 gap-1 font-medium">View date (UTC)
        <input type="date" value={day} onChange={event => setPickedDay(event.currentTarget.value)} className={control} />
      </label>
      <button type="button" className={control} disabled={!previous} onClick={() => setPickedDay(previous)}>Previous day</button>
      <button type="button" className={control} disabled={!next} onClick={() => setPickedDay(next)}>Next day</button>
      <button type="button" className={control} onClick={() => setPickedDay(today)}>Today</button>
      {onRecheck && <button type="button" className={control} disabled={checkingHarvest} onClick={onRecheck}>Refresh day’s records</button>}
      <button type="button" className={control} disabled={!canPrint || printing} onClick={printDay}>Download printable day</button>
    </div>
    {sharePlace && <AssistantDeviceShare key={JSON.stringify([shareOwner, plan.siteId, sharePlace.id, day])}
      kind="handover" siteId={plan.siteId} placeId={sharePlace.id} siteName={sharePlace.name}
      capture={captureHandover} withdrawOnly={!canPrint} />}
    <p role="status" className={printResult?.scope === printScope ? undefined : 'sr-only'}>
      {printResult?.scope === printScope ? printResult.message : ''}
    </p>
    {valid ? <>
      <div className="grid gap-3 md:grid-cols-2" aria-live="polite">
        <section aria-label="Picking plan" className={panel}>
          <h4 className="font-semibold">Picking plan</h4>
          {picking.length > 0 && <ul className="mt-1 grid gap-2">{picking.map(({ cycle, bed }) =>
            <li key={JSON.stringify([bed.id, cycle.plantingId, cycle.targetId])}>
              <strong>{bed.label} · {cropByKey(cycle.cropKey)?.name ?? 'Recorded crop'}</strong>
              <span className="block">{cycle.schedule.firstHarvestDate === day ? 'Planned first pick' : 'Within the planned picking window'}
                {' · '}{cycle.basis === 'worked-example' ? 'Worked example' : 'Accepted plan'}</span>
            </li>)}</ul>}
          {plan.incomplete || !planCurrent ? <p>{!matchingRead ? 'Checking picking dates…' : 'Some picking dates could not be checked.'}</p>
            : picking.length === 0 && <p>No dated picking work in the checked plan for this day.</p>}
        </section>
        <section aria-label="Checked harvest" className={panel}>
          <h4 className="font-semibold">Checked harvest</h4>
          {checkedHarvest?.rows.length ? <ul className="mt-1 grid gap-2">{checkedHarvest.rows.map(({ record, cropKey, link }) => {
            const bed = plan.beds.find(bed => bed.id === link.bedId);
            return <li key={record.recordId}>
              <strong>{bed?.label ?? 'Mapped bed'} · {cropByKey(cropKey)?.name ?? 'Recorded crop'}</strong>
              <span className="block">{formatExactUnitDecimal(record.quantity)} {record.unit === 'each' ? 'items' : record.unit} recorded</span>
            </li>;
          })}</ul> : null}
          {checkingHarvest || current && !matchingRead ? <p>Checking linked harvests…</p>
            : !checkedHarvest ? <p>Linked harvest for this day is unknown.</p>
            : checkedHarvest.incomplete ? <p>Some linked harvests could not be checked.</p>
            : checkedHarvest.rows.length === 0 && <p>No linked harvest records for this day.</p>}
        </section>
      </div>
      <section aria-label="Buyer handovers" className={panel} aria-live="polite">
        <h4 className="font-semibold">Buyer handovers</h4>
        {!dailyBuyerEvidence ? <p>{!matchingRead ? 'Checking buyer orders…' : 'Buyer orders and handovers could not be checked.'}</p>
          : windows.length === 0 ? <p>No saved buyer request windows include this day.</p>
          : <ul className="mt-2 grid gap-3">{windows.map(window =>
            <li key={JSON.stringify([window.start, window.endExclusive])}>
              <p className="font-medium">Request window <span className="whitespace-nowrap">{window.start}</span>
                {' to '}<span className="whitespace-nowrap">{addGrowerUtcDays(window.endExclusive, -1)}</span></p>
              {onReviewWindow && <button type="button" className="min-h-11 underline"
                aria-label={`Review buyer orders from ${window.start} to ${addGrowerUtcDays(window.endExclusive, -1)}`}
                onClick={() => onReviewWindow(window)}>Review buyer orders</button>}
              <ul className="mt-1 grid gap-2 md:grid-cols-2">{window.orders.map(order => <li key={order.targetId} className={panel}>
                <strong>{order.buyer} · {order.crop}</strong>
                <p>Requested for this window: {packingQuantityText(order.requested, order.unit)}.</p>
                <p><span className="font-medium">Window delivery status.</span> {handoverWindowStatus[order.review]}</p>
                <div className="mt-2 border-t border-[var(--border)] pt-2">
                  <p className="font-medium">Activity on {day} (UTC)</p>
                  {order.handovers.length === 0 && <p>{dailyBuyerEvidence.salesComplete
                    ? 'No handover recorded for this date.' : 'Handover evidence for this date is unavailable.'}</p>}
                  {order.handovers.length + order.allocations.length > 0 && <ul className="mt-1 grid gap-1">{
                    [...order.handovers, ...order.allocations].map(line => <li key={JSON.stringify([line.entry.kind, line.entry.sourceId])}>
                      {line.status === 'checked'
                        ? `${line.entry.kind === 'delivery' ? 'Recorded handover' : 'Checked allocation'}: ${packingQuantityText(line.entry.quantity, line.entry.unit)}`
                        : line.entry.kind === 'delivery' ? 'Saved handover needs review.' : 'Saved allocation needs review.'}
                    </li>)}</ul>}
                </div>
              </li>)}</ul>
            </li>)}</ul>}
        {windows.length > 0 && <p className="mt-2">A request window does not set a handover date.</p>}
        {windows.length > 0 && dailyBuyerEvidence && !dailyBuyerEvidence.allocationsComplete && <p>Some harvest allocation evidence is unavailable.</p>}
      </section>
    </> : <p role="status">Choose a date to view the day.</p>}
  </section>;
}
