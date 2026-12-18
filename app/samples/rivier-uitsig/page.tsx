'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, ArrowUpRight, Map as MapIcon, RotateCcw, Sprout } from 'lucide-react';
import RivierLandscape from '@/components/design/RivierLandscape';
import { RIVIER_MAP_LINK, RIVIER_IMAGE_NOTE } from '@/lib/rivier-satellite';
import view from './Rivier.module.css';
import AppHeader from '@/components/layout/AppHeader';
import TabBar from '@/components/TabBar';
import RivierBankExplorer from '@/components/samples/RivierBankExplorer';
import FieldStudyFilmsCard from '@/components/samples/FieldStudyFilmsCard';
import styles from '@/components/SampleExperience.module.css';
import { RIVIER_UITSIG_BEDS, RIVIER_UITSIG_FIELDS, RIVIER_UITSIG_LAYOUT_PROVENANCE, RIVIER_UITSIG_SITE,
  RIVIER_UITSIG_SITE_ID } from '@/lib/rivier-uitsig-layout';
import { enterSampleMode } from '@/lib/sample-mode';
import { useSampleWorkspace } from '@/lib/use-role-navigation';

const destinations = [
  {
    label: 'Open practice production plan', title: 'Production plan',
    description: 'Follow lettuce and Swiss chard from sowing to picking in beds A01 and B01.',
    artwork: 'crops', href: `/facilitator/crops?canvasSite=${encodeURIComponent(RIVIER_UITSIG_SITE_ID)}`,
  },
  {
    label: 'Open Task Planner', title: 'Task Planner',
    description: 'Once you save plantings, check the work ahead by month or season.',
    artwork: 'tasks', href: '/cropplan',
  },
] as const;

const layoutHref = `/design?lat=${RIVIER_UITSIG_SITE.lat}&lon=${RIVIER_UITSIG_SITE.lon}`;
const sampleHref = '/samples/rivier-uitsig';
const bedArea = RIVIER_UITSIG_BEDS.reduce((area, bed) => area + bed.nominalWidthM * bed.nominalLengthM, 0);
const imageryDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
  .format(new Date(RIVIER_UITSIG_LAYOUT_PROVENANCE.imageryDate));

export default function RivierUitsigSamplePage() {
  const active = useSampleWorkspace() === 'rivier-uitsig';
  const [error, setError] = useState('');

  function openExample(href: string) {
    if (!enterSampleMode('rivier-uitsig')) {
      setError('Allow session storage to open the example, then try again.');
      return;
    }
    // All editors must remount when the active sample or its records change.
    window.location.assign(href);
  }

  const mapAction = <><MapIcon size={20} aria-hidden />Open field layout<ArrowRight size={20} aria-hidden /></>;

  return (
    <main lang="en" className={styles.page}>
      <AppHeader title="Rivier Uitsig example" backFallback="/samples" />
      <div className={styles.content}>
        <div className={styles.wrap}>
          <section className={view.hero} aria-labelledby="rivier-title">
            <div className={view.intro}>
              <span className={view.kicker}><Sprout size={20} aria-hidden /> Practice market garden</span>
              <h1 id="rivier-title">Rivier Uitsig</h1>
              <p>See all {RIVIER_UITSIG_FIELDS.length} fields by satellite. Open Layers to switch to paper or show outlines and labels, then zoom into {RIVIER_UITSIG_BEDS.length} practice beds across {bedArea.toFixed(1)} m².</p>
              {active
                ? <Link className={view.mapAction} href={layoutHref} prefetch={false}>{mapAction}</Link>
                : <button className={view.mapAction} type="button" onClick={() => openExample(layoutHref)}>{mapAction}</button>}
              <a className={view.personal} href={RIVIER_MAP_LINK} target="_blank" rel="noopener noreferrer">
                Draw my own boundary <ArrowUpRight size={18} aria-hidden />
              </a>
              <small>Opens your own map in a new tab. Practice records stay here.</small>
            </div>
            <div className={view.landscape}><RivierLandscape /></div>
          </section>

          <nav aria-label="Rivier Uitsig workspace" className={view.choices}>
            {destinations.map(({ label, title, description, artwork, href }) => {
              if (artwork === 'tasks' && !active) return null;
              const preview = <>
                <span className={`${view.preview} ${view[artwork]}`} aria-hidden>
                  <Image unoptimized width={112} height={112} alt=""
                    src={artwork === 'crops' ? '/crop-art/lettuce.png' : '/element-art-2/journal_planting.png'} />
                  <Image unoptimized width={112} height={112} alt=""
                    src={artwork === 'crops' ? '/crop-art/swiss-chard.png' : '/element-art-2/journal_harvest.png'} />
                </span>
                <span className={view.copy}>
                  <span className={view.title}>{title}<ArrowUpRight size={22} aria-hidden /></span>
                  <span id={artwork + '-hint'}>{description}</span>
                </span>
              </>;
              const props = { className: view.choice, 'aria-label': label, 'aria-describedby': artwork + '-hint' };
              return active
                ? <Link {...props} key={href} href={href} prefetch={false}>{preview}</Link>
                : <button {...props} key={href} type="button" onClick={() => openExample(href)}>{preview}</button>;
            })}
          </nav>
          {error && <p role="alert">{error}</p>}

          <section className={view.fields} aria-labelledby="rivier-layout-title">
            <h2 id="rivier-layout-title">Fields and beds</h2>
            <dl>
              {RIVIER_UITSIG_FIELDS.map(field => {
                const xs = field.outlineM.map(([x]) => x);
                const ys = field.outlineM.map(([, y]) => y);
                const box = [Math.min(...xs), -Math.max(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
                return <div key={field.id}>
                  <dt>
                    <svg aria-hidden viewBox={box.join(' ')}>
                      <polygon points={field.outlineM.map(([x, y]) => x + ',' + -y).join(' ')} />
                    </svg>
                    {field.id === 'V01' ? 'Vegetable area' : field.id}
                  </dt>
                  <dd>Approx. {field.approximateAreaHa.toFixed(2)} ha</dd>
                </div>;
              })}
            </dl>
            <p>Field outlines are approximate, traced from the {imageryDate} view ({RIVIER_UITSIG_LAYOUT_PROVENANCE.attribution}). The beds, dates, quantities and yield estimates are illustrative. Actual farm production and sales are unknown.</p>
            <p>{RIVIER_IMAGE_NOTE} The tracing date is separate from the satellite capture dates.</p>
          </section>
          <p className={view.explorerNote}>The bed explorer below uses a schematic. Choose <strong>Open field layout</strong> for satellite imagery.</p>
          <RivierBankExplorer />
          <FieldStudyFilmsCard defaultFilm="rivier-banks" />
          <footer className={view.footer}>
            <p>Edits stay in this tab until you reload, reset or change examples.</p>
            <div>
              <Link href="/samples">Choose a different example <ArrowRight size={18} aria-hidden /></Link>
              {active && <button type="button" onClick={() => openExample(sampleHref)}><RotateCcw size={16} aria-hidden />Reset practice workspace</button>}
            </div>
          </footer>
        </div>
      </div>
      <div className="no-print"><TabBar hideAtDesktop /></div>
    </main>
  );
}
