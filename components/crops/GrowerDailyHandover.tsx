'use client';

import { useEffect, useState } from 'react';
import { cropByKey } from '@/lib/crop-catalog';
import { packingQuantityText } from '@/lib/international/buyer-packing-week';
import { dailyBuyerWindows, dailyPicking, firstPracticePickingDay,
  type DailyBuyerEvidence, type DailyGardenPlan } from '@/lib/international/daily-garden-handover';
import { addGrowerUtcDays, isGrowerUtcDate } from '@/lib/international/grower-planning';
import type { GardenHarvestDay, GardenReportRead } from '@/lib/international/projects/garden-report-source';
import { formatExactUnitDecimal } from '@/lib/length-units';

const control = 'min-h-11 rounded-lg border border-[var(--border)] bg-[var(--bg-0)] px-3 disabled:opacity-50';
const panel = 'min-w-0 break-words rounded-lg border border-[var(--border)] p-3';
const windowStatus = {
  held: 'Some deliveries need review.',
  unavailable: 'Delivery evidence is incomplete.',
  missing: 'No checked delivery for this window.',
  zero: 'Checked delivery is zero.',
  'request-unknown': 'Requested quantity is unknown for this window.',
  below: 'Checked delivery is below the request.',
  above: 'Checked delivery is above the request.',
  matches: 'Checked delivery matches the request.',
} as const;

export default function GrowerDailyHandover({ plan, harvest, checkingHarvest, buyers }: {
  plan: DailyGardenPlan;
  harvest: GardenReportRead | null;
  checkingHarvest: boolean;
  buyers: DailyBuyerEvidence | null;
}) {
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [read, setRead] = useState<{ source: GardenReportRead; date: string; result: GardenHarvestDay | null } | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const day = pickedDay ?? firstPracticePickingDay(plan) ?? today;
  const valid = isGrowerUtcDate(day);
  const previous = valid ? addGrowerUtcDays(day, -1) : null;
  const next = valid ? addGrowerUtcDays(day, 1) : null;
  const current = harvest?.records.siteId === plan.siteId && harvest.isCurrent() ? harvest : null;

  useEffect(() => {
    if (!current || !valid) return;
    let active = true;
    void current.readLinkedHarvestDay(day).then(result => {
      if (active) setRead({ source: current, date: day, result: current.isCurrent() ? result : null });
    });
    return () => { active = false; };
  }, [current, day, valid]);

  const matchingRead = !!current && read?.source === current && read.date === day && current.isCurrent();
  const checkedHarvest = matchingRead ? read.result : null;
  const picking = dailyPicking(plan, day);
  const windows = buyers ? dailyBuyerWindows(buyers, day) : [];

  return <section id="daily-harvest-handover" aria-labelledby="daily-harvest-handover-heading"
    className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-1)] p-3 scroll-mt-24">
    <h3 id="daily-harvest-handover-heading" className="font-display text-lg font-semibold">Daily harvest and buyer handover</h3>
    {current && <p className="break-words">{current.records.siteLabel}</p>}
    {plan.practice && <p>Practice garden. Dates and records here are fictional.</p>}
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid min-w-0 gap-1 font-medium">Handover date (UTC)
        <input type="date" value={day} onChange={event => setPickedDay(event.currentTarget.value)} className={control} />
      </label>
      <button type="button" className={control} disabled={!previous} onClick={() => setPickedDay(previous)}>Previous day</button>
      <button type="button" className={control} disabled={!next} onClick={() => setPickedDay(next)}>Next day</button>
      <button type="button" className={control} onClick={() => setPickedDay(today)}>Today</button>
    </div>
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
          {plan.incomplete ? <p>Some picking dates could not be checked.</p>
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
        {!buyers ? <p>Buyer orders and handovers could not be checked.</p>
          : windows.length === 0 ? <p>No saved buyer request windows include this day.</p>
          : <ul className="mt-2 grid gap-3">{windows.map(window =>
            <li key={JSON.stringify([window.start, window.endExclusive])}>
              <p className="font-medium">Request window {window.start} to {addGrowerUtcDays(window.endExclusive, -1)}</p>
              <ul className="mt-1 grid gap-2 md:grid-cols-2">{window.orders.map(order => <li key={order.targetId} className={panel}>
                <strong>{order.buyer} · {order.crop}</strong>
                <p>Requested for this window: {packingQuantityText(order.requested, order.unit)}.</p>
                <p>{windowStatus[order.review]}</p>
                {order.handovers.length === 0 && buyers.salesComplete && <p>No handover recorded for this date.</p>}
                {order.handovers.length + order.allocations.length > 0 && <ul className="mt-1 grid gap-1">{
                  [...order.handovers, ...order.allocations].map(line => <li key={JSON.stringify([line.entry.kind, line.entry.sourceId])}>
                    {line.status === 'checked'
                      ? `${line.entry.kind === 'delivery' ? 'Recorded handover' : 'Checked allocation'}: ${packingQuantityText(line.entry.quantity, line.entry.unit)}`
                      : line.entry.kind === 'delivery' ? 'Saved handover needs review.' : 'Saved allocation needs review.'}
                  </li>)}</ul>}
              </li>)}</ul>
            </li>)}</ul>}
        {windows.length > 0 && <p className="mt-2">A request window does not set a handover date.</p>}
        {windows.length > 0 && buyers && !buyers.allocationsComplete && <p>Some harvest allocation evidence is unavailable.</p>}
      </section>
    </> : <p role="status">Choose a date to view the day.</p>}
  </section>;
}
