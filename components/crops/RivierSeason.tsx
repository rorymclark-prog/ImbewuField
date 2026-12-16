'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarDays, ChevronDown, LayoutGrid, Map, Pause, Play, ShoppingBasket, Sprout, Store, Table2 } from 'lucide-react';
import type { HarvestTarget, PlanBed } from '@/lib/crop-plan';
import { cropByKey } from '@/lib/crop-catalog';
import { weeklyProductionOrders, type WeeklyProductionCycle as Cycle } from '@/lib/international/grower-weekly-production';
import { RIVIER_UITSIG_SITE } from '@/lib/rivier-uitsig-layout';
import { showQuantity } from './GrowerWeeklyProduction';
import s from './RivierSeason.module.css';

const sheets = [
  ['Overview', LayoutGrid], ['Bed sheet', Table2], ['Buyer orders', ShoppingBasket], ['Catalogue', Store],
] as const;
type Sheet = typeof sheets[number][0];
const DAY = 86400000;
const day = (date: string) => Date.parse(date) / DAY;
const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const label = (n: number) => fmt.format(n * DAY);
const year = (n: number) => new Date(n * DAY).getUTCFullYear();
const dated = (n: number) => label(n) + ' ' + year(n);
function dates(start: string, endExclusive: string) {
  const first = day(start), last = day(endExclusive) - 1;
  if (first === last) return dated(first);
  return (year(first) === year(last) ? label(first) : dated(first)) + ' – ' + dated(last);
}
const crop = (key: string) => cropByKey(key)?.name ?? 'Crop';
const art = (key: string) => key === 'lettuce' || key === 'swiss-chard' ? '/crop-art/' + key + '.png' : '/element-art-2/journal_planting.png';
const color = (key: string) => key === 'lettuce' ? '#3d8056' : key === 'swiss-chard' ? '#b54c64' : '#496ba0';
const kg = (n: number) => showQuantity(n, 'kg', true);
const link = '/design?lat=' + RIVIER_UITSIG_SITE.lat + '&lon=' + RIVIER_UITSIG_SITE.lon;

function Calendar({ cycles, beds }: {cycles: Cycle[]; beds: readonly PlanBed[]}) {
  const start = Math.min(...cycles.map(c => day(c.schedule.fieldEntryDate)));
  const end = Math.max(...cycles.map(c => day(c.schedule.harvestEndExclusiveDate))) - 1;
  const span = end - start + 1;
  const seasonLabel = year(start) === year(end) ? label : dated;
  const pct = (n: number) => (100 * n / span) + '%';
  const [offset, setOffset] = useState(() => Math.min(...cycles.map(c => day(c.schedule.firstHarvestDate))) - start);
  const [playing, play] = useState(false);
  const [paused, pause] = useState(false);
  const current = start + Math.min(offset, span - 1);
  useEffect(() => {
    if (!playing) return;
    if (offset >= span - 1) { play(false); return; }
    const timer = window.setTimeout(() => setOffset(n => n + 1), Math.max(100, 8500 / span));
    return () => window.clearTimeout(timer);
  }, [playing, offset, span]);
  function seek(n: number) { play(false); pause(n < span - 1); setOffset(n); }
  return <section className={s.card} aria-label="Crop calendar">
    <div className={s.heading}><h2>Crop calendar</h2>
      <button type="button" className={s.play} onClick={() => {
        if (!playing && !paused) setOffset(0);
        pause(playing);
        play(!playing);
      }}>{playing ? <Pause size={15}/> : <Play size={15} fill="currentColor"/>}{playing ? 'Pause' : paused ? 'Resume' : 'Play season'}</button>
    </div>
    <div className={s.axis}><span>{year(start) === year(end) ? year(start) : year(start) + '–' + year(end)}</span>
      <div>{Array.from({ length: Math.min(span, 5) }, (_, i) =>
        <span key={i}>{label(start + Math.round((span - 1) * i / Math.max(1, Math.min(4, span - 1))))}</span>)}</div>
    </div>
    {cycles.map(c => {
      const { fieldEntryDate, firstHarvestDate, harvestEndExclusiveDate, nurseryStartDate } = c.schedule;
      const from = day(fieldEntryDate), pick = day(firstHarvestDate), until = day(harvestEndExclusiveDate);
      const stage = current < from ? 'Before entry' : current === from ? (nurseryStartDate ? 'Field entry' : 'Sowing')
        : current < pick ? 'Growing' : current < until ? 'Picking' : 'After picking';
      return <button type="button" className={s.row} key={c.plantingId ?? c.bedId}
        title={'Jump to first pick · ' + seasonLabel(pick)} onClick={() => seek(pick - start)}>
        <span className={s.name}><img src={art(c.cropKey)} alt=""/><span><b>{crop(c.cropKey)}</b>
          <small>{beds.find(b => b.id === c.bedId)?.label} · {stage}</small></span></span>
        <span className={s.plot}>
          <span className={s.track}>
            <span className={s.grow} style={{ left: pct(from - start), width: pct(pick - from), backgroundColor: color(c.cropKey) }}/>
            <span className={s.pick} style={{ left: pct(pick - start), width: pct(until - pick) }}/>
          </span>
          <span className={s.ends}><span>{nurseryStartDate ? 'Enter' : 'Sow'} {seasonLabel(from)}</span><b>Pick {dates(firstHarvestDate, harvestEndExclusiveDate)}</b></span>
          <span className={s.marker} style={{ left: pct(current - start + .5) }}/>
        </span>
      </button>;
    })}
    <label className={s.seek}><strong><CalendarDays size={17}/> {seasonLabel(current)}</strong>
      <input type="range" min={0} max={span - 1} value={current - start} aria-label="Season date"
        aria-valuetext={seasonLabel(current)} onChange={event => seek(Number(event.target.value))}/></label>
    <div className={s.key}><span><i/>Growing</span><span><i className={s.pick}/>Picking</span><span>Select a crop to jump to first pick</span></div>
  </section>;
}

function YieldChart({ cycles }: { cycles: Cycle[] }) {
  const [filter, select] = useState<string | null>(null);
  const groups = Array.from(new Set(cycles.map(c => c.cropKey))).map(key => ({
    key, amount: cycles.filter(c => c.cropKey === key).reduce((sum, c) => sum + c.wholeCycleKg, 0),
  }));
  const total = groups.reduce((sum, g) => sum + g.amount, 0);
  const selected = groups.find(g => g.key === filter);
  let progress = 0;
  return <section className={s.card}>
    <div className={s.heading}><h2>Estimated yield</h2><Sprout size={24} color="#42744b"/></div>
    <div className={s.yield}>
      <div className={s.ring}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" stroke="#edf0e7"/>
          {total > 0 && groups.map(g => {
            const size = 100 * g.amount / total;
            const offset = progress;
            progress += size;
            return <circle key={g.key} cx="60" cy="60" r="52" pathLength={100} stroke={color(g.key)}
              strokeDasharray={Math.max(0, size - (groups.length > 1 ? .7 : 0)) + ' 100'}
              strokeDashoffset={-offset} opacity={selected && selected.key !== g.key ? .15 : 1}/>;
          })}
        </svg>
        <span><b>{kg(selected?.amount ?? total)}</b>{selected ? crop(selected.key) : 'All cycles'}</span>
      </div>
      <div className={s.keys}>{groups.map(g => <button key={g.key} type="button" aria-pressed={selected?.key === g.key}
        onClick={() => select(selected?.key === g.key ? null : g.key)}>
        <i style={{ background: color(g.key) }}/><span>{crop(g.key)}<b>{kg(g.amount)}</b></span></button>)}</div>
    </div>
    <p>Whole-cycle estimates. Harvested stock is unconfirmed.</p>
  </section>;
}

function OrderChart({ target, cycles }: {target: HarvestTarget; cycles: Cycle[]}) {
  const periods = weeklyProductionOrders(target, cycles);
  const max = Math.max(1, ...periods.map(p => Math.max(p.planned ?? 0, p.requested ?? 0)));
  return <section className={s.card}>
    <div className={s.name}><img src={art(target.cropKey)} alt=""/><span><h2>{crop(target.cropKey)}</h2>
      <small>{target.outlet ?? 'Buyer target'}</small></span></div>
    {!periods.length && <p>No dated order periods.</p>}
    {periods.map(p => <details className={s.order} key={p.start}>
      <summary><b>{dates(p.start, p.endExclusive)}</b>
        <span className={s.bars}>
          {[p.requested, p.planned].map((n, i) => <span key={i}>
            <span className={s.line}>{n !== null && <span style={{ width: n / max * 100 + '%' }}/> }</span>
            <span>{i ? 'Planned' : 'Requested'} <b>{n === null ? '—' : showQuantity(n, p.unit)}</b></span>
          </span>)}
        </span>
        <span className={p.planningGap ? s.gap : s.badge}>{p.planningGap === null ? 'Check quantity' :
          p.planningGap ? showQuantity(p.planningGap, p.unit) + ' short' : 'Planned in full'} <ChevronDown size={16}/></span>
        <span className={s.days}>Picking days
          {Array.from({ length: day(p.endExclusive) - day(p.start) }, (_, i) => {
            const date = day(p.start) + i;
            const picking = p.picking.some(w => day(w.start) <= date && date < day(w.endExclusive));
            const title = label(date) + (picking ? ' · Picking planned' : ' · No picking planned');
            return <span key={date} title={title} aria-label={title} data-pick={picking}>{new Date(date * DAY).getUTCDate()}</span>;
          })}
        </span>
      </summary>
      <p>{p.picking.length ? 'Picking dates in this period · ' + p.picking.map(w => dates(w.start, w.endExclusive)).join(', ') + '.' : 'No picking dates in this period.'}
        {p.daysWithoutPicking > 0 && ' Days outside picking windows · ' + p.daysWithoutPicking + '.'}
        {p.planned === null && ' No weekly plan quantity entered.'} Delivery is unconfirmed.</p>
    </details>)}
  </section>;
}

type Props = {
  beds: readonly PlanBed[]; cycles: Cycle[]; targets: readonly HarvestTarget[]; occupied: Set<string>;
  area: number; onReview: () => void; titleId: string; weekly: ReactNode; children: ReactNode;
};

function Beds({ beds, cycles, occupied }: Pick<Props, 'beds' | 'cycles' | 'occupied'>) {
  const [filter, setFilter] = useState('All beds');
  return <section className={s.card}>
    <div className={s.heading}><h2>Bed sheet</h2>
      <select aria-label="Filter beds" value={filter} onChange={event => setFilter(event.target.value)}>
        <option>All beds</option><option>With crop</option><option>No crop recorded</option>
      </select>
    </div>
    <div className={s.scroll}><table><thead><tr>{['Bed', 'Area', 'Crop', 'Field entry', 'Picking', 'Cycle estimate', 'Source'].map(h => <th key={h}>{h}</th>)}</tr></thead>
      <tbody>{beds.filter(b => filter === 'All beds' || (filter === 'With crop') === occupied.has(b.id)).map(b => {
        const rows = cycles.filter(c => c.bedId === b.id);
        return rows.length ? rows.map(c => <tr key={c.plantingId ?? b.id}>
          <th>{b.label}</th><td>{showQuantity(b.areaM2, 'm²', true)}</td>
          <td><span className={s.name}><img src={art(c.cropKey)} alt=""/>{crop(c.cropKey)}</span></td>
          <td>{dated(day(c.schedule.fieldEntryDate))}</td><td>{dates(c.schedule.firstHarvestDate, c.schedule.harvestEndExclusiveDate)}</td>
          <td>{kg(c.wholeCycleKg)}</td><td>{c.basis === 'accepted' ? 'Saved plan' : 'Example'}</td>
        </tr>) : <tr key={b.id}><th>{b.label}</th><td>{showQuantity(b.areaM2, 'm²', true)}</td>
          <td colSpan={5}>{occupied.has(b.id) ? 'Check saved crop details below' : 'No crop recorded'}</td></tr>;
      })}</tbody></table></div>
  </section>;
}

export default function RivierSeason({ beds, cycles, area, occupied, targets, onReview, titleId, weekly, children }: Props) {
  const [sheet, open] = useState<Sheet>('Overview');
  const overview = sheet === 'Overview';
  const years = [...new Set(cycles.flatMap(({ schedule }) => {
    const first = year(day(schedule.firstHarvestDate));
    const last = year(day(schedule.harvestEndExclusiveDate) - 1);
    return Array.from({ length: last - first + 1 }, (_, i) => first + i);
  }))].sort((a, b) => a - b);
  return <section lang="en" aria-labelledby={titleId} className={s.season}>
    <header className={s.hero}>
      <Link href="/samples/rivier-uitsig" prefetch={false} className={s.kicker}><Sprout size={19}/>Practice garden <ArrowUpRight size={16}/></Link>
      <h1 id={titleId} aria-label="Rivier Uitsig production plan">Rivier Uitsig</h1>
      <div className={s.stats}>
        <span><b>{beds.length}</b> Mapped beds</span>
        <span><b>{showQuantity(area, 'm²', true)}</b> Bed area</span>
        <span><b>{cycles.length}</b> Dated cycles</span>
      </div>
      <Link className={s.map} href={link} prefetch={false}><Map size={18}/>Field map<ArrowUpRight size={17}/></Link>
    </header>
    <nav aria-label="Production sheets" className={s.nav}>
      {sheets.map(([name, Icon]) => <button key={name} type="button" aria-pressed={name === sheet}
        onClick={() => open(name)}><Icon size={18}/>{name}</button>)}
      <button type="button" onClick={onReview} className={s.review}>Review crop cycles <ArrowUpRight size={17}/></button>
    </nav>
    <div className={s.content} key={sheet}>
      {!beds.length && <p>No mapped beds are available for this example.</p>}
      {overview && (cycles.length ? <div className={s.charts}>
        <Calendar cycles={cycles} beds={beds}/><YieldChart cycles={cycles}/>
      </div> : <p>No dated cycles to display. Review the bed sheet and saved crop details.</p>)}
      {sheet === 'Bed sheet' && <Beds beds={beds} cycles={cycles} occupied={occupied}/>}
      {(overview || sheet === 'Buyer orders') && <>
        <div className={s.heading}><h2>Weekly buyer targets</h2><span>Gold dates show picking days · — means unknown</span></div>
        <div className={s.orders}>{targets.map(t => <OrderChart key={t.id} target={t} cycles={cycles}/>)}</div>
        {!targets.length && <p>No buyer targets to show.</p>}
      </>}
      {sheet === 'Catalogue' && <>
        <div className={s.heading}><h2>Harvest calendar{years.length ? ' · ' + years.join(' / ') : ''}</h2><span className={s.badge}>Private preview</span></div>
        <p>These are expected picking dates in the practice plan. Stock and prices are unconfirmed. Orders are closed.</p>
        <div className={s.orders}>{cycles.map(c => <article key={c.plantingId ?? c.bedId} className={s.product}>
          <img src={art(c.cropKey)} alt=""/><div><h2>{crop(c.cropKey)}</h2><p>Expected picking</p>
            <b>{dates(c.schedule.firstHarvestDate, c.schedule.harvestEndExclusiveDate)}</b>
            <p>{c.basis === 'accepted' ? 'Saved practice plan' : 'Draft example'}</p></div>
        </article>)}</div>
        {!cycles.length && <p>No expected picking dates yet.</p>}
      </>}
    </div>
    <p className={s.note}>Practice data · Dates and quantities are fictional. Actual harvest, sales and deliveries are unknown.</p>
    <details className={s.more}><summary>Crop details · {beds.length} mapped beds · {showQuantity(area, 'm²', true)}</summary>
      <p>Field outlines are approximate and separate from bed area.</p>{children}</details>
    <details className={s.more} open={sheet === 'Buyer orders' || undefined}>
      <summary>Weekly records and daily handover</summary>{weekly}
    </details>
  </section>;
}
