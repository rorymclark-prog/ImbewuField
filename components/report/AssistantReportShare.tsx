'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { numberLabel } from '@/lib/format-figures';
import type { SavedPlace } from '@/lib/saved-places';
import type { SavedReport } from '@/lib/saved-reports';
import { designSiteIdFromLocation } from '@/lib/design-studio';
import { SHARE_TEXT_LIMIT } from '@/lib/assistant-report-record';
import { reportEvidence } from '@/lib/assistant-report-evidence';
import { previewMapEvidence, readReportShare, shareMapEvidence, shareReport, withdrawReport } from '@/lib/assistant-report-share';

type Props = { uid: string; place: SavedPlace; reports: SavedReport[]; lang: string };
type Share = Awaited<ReturnType<typeof readReportShare>>;
const control: CSSProperties = { minHeight: 44, padding: '10px 12px', border: '1px solid #b8c5b9', borderRadius: 8, background: '#fffefa', color: '#1f4d2b', font: 'inherit',boxSizing:'border-box' };

export default function AssistantReportShare(props: Props) {
  // Switching accounts or gardens must discard the previous garden's access state.
  return <ReportShare key={`${props.uid}:${props.place.id}:${designSiteIdFromLocation(props.place)}`} {...props} />;
}

function ReportShare({ uid, place, reports, lang }: Props) {
  const t = (en: string, zu: string) => lang === 'zu' ? zu : en;
  const siteId = designSiteIdFromLocation(place);
  const candidates = useMemo(() => reports.filter(r => (r.origin === undefined || r.origin === 'generated')
    && Number.isFinite(Date.parse(r.savedAt)) && r.location && designSiteIdFromLocation(r.location) === siteId)
    .sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)), [reports, siteId]);
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const selected = candidates.find(r => r.id === selectedId) ?? null;
  const [includeText, setIncludeText] = useState(false);
  const [excerpt, setExcerpt] = useState('');
  const [share, setShare] = useState<Share>(null);
  const [mapFigures, setMapFigures] = useState<ReturnType<typeof previewMapEvidence>>(null);
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const request = useRef(0);
  const placeRef = useRef(place);
  placeRef.current = place;
  useEffect(() => () => { request.current++; }, []);

  useEffect(() => {
    if (!open) return;
    const version = ++request.current;
    setLoaded(false);
    setMapFigures(null);
    setPending(true);
    setError('');
    readReportShare(uid, placeRef.current).then(result => {
      if (request.current !== version) return;
      setMapFigures(previewMapEvidence(uid, placeRef.current));
      setShare(result);
      setLoaded(true);
    }).catch(() => {
      if (request.current === version) setError(t('Could not check sharing. Try again before changing access.', 'Asikwazanga ukuhlola ukwabelana. Zama futhi ngaphambi kokushintsha ukufinyelela.'));
    }).finally(() => { if (request.current === version) setPending(false); });
    return () => { request.current++; };
  }, [open, reload, uid]); // The keyed component owns one fixed account and garden.

  useEffect(() => {
    if (!selectedId && candidates[0]) setSelectedId(candidates[0].id);
  }, [candidates, selectedId]);
  useEffect(() => {
    setIncludeText(false);
    setExcerpt(selected?.report.slice(0, SHARE_TEXT_LIMIT) ?? '');
    setNotice('');
  }, [selectedId, selected?.report, selected?.savedAt]);

  async function save(source: 'map' | 'report') {
    if (!loaded || pending) return;
    if (source === 'map' ? !mapFigures : !selected || (includeText && !excerpt.trim())) return;
    const version = ++request.current;
    setPending(true); setError(''); setNotice('');
    try {
      const result = source === 'map'
        ? await shareMapEvidence(uid, placeRef.current, mapFigures!, share?.token ?? null)
        : await shareReport(uid, placeRef.current, selected!, includeText ? excerpt : '', share?.token ?? null);
      if (request.current !== version) return;
      setShare(result);
      setNotice(t('Shared successfully.', 'Kwabiwe ngempumelelo.'));
    } catch {
      if (request.current === version) {
        setLoaded(false);
        setError(source === 'map'
          ? t('Check status again and review the latest map figures before retrying.', 'Hlola isimo futhi ubuyekeze izilinganiso zemephu ngaphambi kokuzama futhi.')
          : t('Sharing was not confirmed. Your edits are kept here. Check status again before retrying.', 'Ukwabelana akuqinisekisiwe. Izinguquko zakho zisekhona lapha. Hlola isimo futhi ngaphambi kokuzama futhi.'));
      }
    } finally { if (request.current === version) setPending(false); }
  }
  async function withdraw() {
    if (!loaded || pending || !share) return;
    const version = ++request.current;
    setPending(true); setError(''); setNotice('');
    try {
      await withdrawReport(uid, placeRef.current, share.token);
      if (request.current !== version) return;
      setShare(null);
      setNotice(t('Sharing withdrawn.', 'Ukwabelana kuhoxisiwe.'));
    } catch {
      if (request.current === version) {
        setLoaded(false);
        setError(t('Withdrawal was not confirmed. Check status again.', 'Ukuhoxiswa akuqinisekisiwe. Hlola isimo futhi.'));
      }
    } finally { if (request.current === version) setPending(false); }
  }
  const date = (value: string) => {
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toLocaleString(lang === 'zu' ? 'zu-ZA' : 'en-ZA') : t('Date unavailable', 'Usuku alutholakali');
  };
  const preview = useMemo(() => open && selected ? reportEvidence(selected) : null, [open, selected]);

  return <details onToggle={event => setOpen(event.currentTarget.open)} style={{ border: '1px solid #b8c5b9', borderRadius: 10, padding: '4px 12px', marginTop: 10 }}>
    <summary onClick={event => { if (pending) event.preventDefault(); }} style={{ minHeight: 44, padding: '12px 0', cursor: pending ? 'wait' : 'pointer', color: '#1f4d2b', fontWeight: 600 }}>
      {t('Share with my assistant', 'Yabelana nomsizi wami')}
    </summary>
    {open && <div aria-busy={pending} style={{ display: 'grid', gridTemplateColumns:'minmax(0, 1fr)', gap: 12, paddingBottom: 12, fontSize: 14, lineHeight: 1.5 }}>
      <p style={{ margin: 0 }}>{t('All assistants allowed to read this garden can see the figures you share. Each copy replaces the last one. You can withdraw it here. Earlier chats may keep their copies.', 'Noma yimuphi umsizi oxhunyiwe onelungelo lokufunda kule nsimu angafunda okwabelana ngakho. Ukwabelana okusha kuthatha indawo yokudala kuze ukuhoxise. Amakhophi asezingxoxweni angase asale.')}</p>
      <div role="status" aria-live="polite">
        {pending ? t('Checking or saving…', 'Kuyahlolwa noma kuyagcinwa…') : !loaded ? t('Sharing status is not confirmed.', 'Isimo sokwabelana asiqinisekisiwe.') : share
          ? `${t('Shared', 'Kwabiwe')}: ${date(share.savedAt)} · ${share.mapOnly ? t('map estimates', 'izilinganiso zemephu') : share.includesText ? t('includes report text', 'kuhlanganisa umbhalo wombiko') : t('figures and sources only', 'ubufakazi obuhleliwe kuphela')}`
          : t('Nothing is shared for this garden.', 'Akukho okwabiwe kule nsimu.')}
        {notice && <p style={{ margin: '4px 0' }}>{notice}</p>}
      </div>
      {error && <p role="alert" style={{ margin: 0, color: '#8b3425' }}>{error}</p>}
      {!loaded && !pending && <button type="button" style={control} onClick={() => setReload(n => n + 1)}>{t('Check status again', 'Hlola isimo futhi')}</button>}
      {share && <button type="button" disabled={!loaded || pending} style={control} onClick={withdraw}>{t('Withdraw sharing', 'Hoxisa ukwabelana')}</button>}
      {loaded && (mapFigures ? <details>
        <summary style={{ minHeight: 44, padding: '10px 0', cursor: 'pointer' }}>
          {t('Soil and climate from the map', 'Umhlabathi nesimo sezulu kumephu')}
        </summary>
        <p>{t('These estimates are saved on this device. The date shows when you share them. Their original lookup date is unknown. No report text or photos are included.', 'Lezi zilinganiso zigcinwe kule divayisi. Usuku lubonisa ukuthi wabelane nini ngazo. Usuku lokuqala lokuzithola alwaziwa. Akufakiwe umbhalo wombiko noma izithombe.')}</p>
        {!Object.keys(mapFigures.soil).length && <p>{t('No sourced soil estimate is available.', 'Azikho izilinganiso zomhlabathi ezinomthombo.')}</p>}
        {(!mapFigures.climate.monthlyRainfallMm || !mapFigures.climate.monthlyTemperatureC) &&
          <p>{t('The map lacks complete monthly rainfall or temperature data for the Atlas.', 'Imephu ayinayo yonke imininingwane yenyanga yemvula noma yamazinga okushisa edingwa i-Atlas.')}</p>}
        <EvidencePreview data={mapFigures} mapOnly />
        <button type="button" disabled={pending} style={{ ...control, marginTop: 10, background: '#1f4d2b', color: '#fffefa' }} onClick={() => save('map')}>
          {share ? t('Replace shared copy with map figures', 'Faka izilinganiso zemephu esikhundleni sekhophi eyabiwe') : t('Share map figures', 'Yabelana ngezilinganiso zemephu')}
        </button>
      </details> : <div>
        <p style={{ margin: 0 }}>{t('No sourced map figures are saved here. Load this garden on the map, then return to Reports on this device.', 'Azikho izilinganiso zemephu ezinomthombo ezigcinwe lapha. Vula le nsimu kumephu bese ubuyela emibikweni kule divayisi.')}</p>
        <a style={{ ...control, display: 'inline-block', marginTop: 8 }} href={`/farmer?site=${encodeURIComponent(place.id)}`}>{t('Open garden map', 'Vula imephu yensimu')}</a>
      </div>)}
      {candidates.length ? <>
        <label style={{ display: 'grid', gap: 5 }}>{t('Saved report for this garden', 'Umbiko ogciniwe wale nsimu')}
          <select value={selected?.id ?? ''} disabled={pending} onChange={event => setSelectedId(event.target.value)} style={{ ...control, width: '100%', minWidth: 0 }}>
            {candidates.map(r => <option key={r.id} value={r.id}>{date(r.savedAt)} · {r.lang.toUpperCase()}</option>)}
          </select>
        </label>
        {preview && <details><summary style={{ minHeight: 44, padding: '10px 0', cursor: 'pointer' }}>{t('See the figures and their sources', 'Buka ubufakazi obuhleliwe obuzokwabiwa')}</summary>
          <p style={{ margin: '0 0 8px' }}>{t('Field names and source labels below are in English. No photos or files are included.', 'Amagama ezinkambu nemithombo ngezansi abhalwe ngesiNgisi. Akukho zithombe noma amafayela afakiwe.')}</p>
          <EvidencePreview data={preview} />
        </details>}
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44 }}>
          <input type="checkbox" checked={includeText} disabled={pending} onChange={event => setIncludeText(event.target.checked)} style={{ width: 20, height: 20 }} />
          {t('Include report text', 'Faka umbhalo wombiko')}
        </label>
        {includeText && <label style={{ display: 'grid', gap: 6 }}>
          {t('Review and remove names, contacts, locations and anything private before sharing.', 'Buyekeza bese ususa amagama, imininingwane yokuxhumana, izindawo nanoma yini eyimfihlo ngaphambi kokwabelana.')}
          {selected && selected.report.length > SHARE_TEXT_LIMIT && <span>{t('Only the first 48,000 characters were copied into this editor. Edit the text you want to share.', 'Izinhlamvu zokuqala ezingu-48 000 kuphela zikopishelwe lapha. Hlela umbhalo ofuna ukuwabelana.')}</span>}
          <textarea value={excerpt} maxLength={SHARE_TEXT_LIMIT} disabled={pending} onChange={event => setExcerpt(event.target.value)} rows={10} style={{ ...control, width: '100%', boxSizing: 'border-box', resize: 'vertical' }} />
          <span>{numberLabel(excerpt.length)} / {numberLabel(SHARE_TEXT_LIMIT)} {t('characters', 'izinhlamvu')}</span>
        </label>}
        <button type="button" disabled={!loaded || pending || !selected || (includeText && !excerpt.trim())} style={{ ...control, background: '#1f4d2b', color: '#fffefa' }} onClick={() => save('report')}>
          {share ? t('Replace shared copy with this report', 'Shintsha umbiko owabiwe') : t('Share this report', 'Yabelana ngalo mbiko')}
        </button>
      </> : <p style={{ margin: 0 }}>{t('No dated saved report is available for this garden. You can still withdraw an existing share.', 'Awukho umbiko ogciniwe onosuku wale nsimu. Usengakuhoxisa ukwabelana okukhona.')}</p>}
    </div>}
  </details>;
}

const evidenceNames: Record<string,string> = {
  annualRainfallMm:'Annual rainfall', monthlyRainfallMm:'Monthly rainfall', monthlyTemperatureC:'Monthly mean temperature',
  recordMinimumC:'Lowest grid temperature', windSpeedMs:'Wind speed', koppen:'Köppen climate',
  temperaturePeriodStart:'Temperature record starts', temperaturePeriodEnd:'Temperature record ends',
  rainSeason:'Rainy season', plannerColumn:'Planting calendar', alternativeColumn:'Another possible calendar',
  elevationM:'Elevation', sampleBaselineM:'Terrain sampling distance', directionConfidence:'Slope direction confidence',
  slopeDeg:'Slope angle', slopePct:'Slope', aspectDeg:'Downhill direction',
  clayPercent:'Clay', sandPercent:'Sand', siltPercent:'Silt',
  ph:'Soil pH', organicCarbonPercent:'Soil carbon', biome:'Biome', boundaryAreaM2:'Mapped area', roofAreaM2:'Roof footprint',
};

function EvidencePreview({data, mapOnly}: {data: ReturnType<typeof reportEvidence>; mapOnly?: boolean}) {
  const values = [data.climate,data.terrain,data.soil,data.ecology,data.site].flatMap(group => Object.entries(group));
  return <div style={{maxHeight:320,overflowY:'auto',overflowWrap:'anywhere',background:'#fbfaf5',color:'#17362a',borderRadius:8,padding:12}}
    role="region" aria-label={mapOnly ? "Map figures and sources" : "Report figures and sources"} tabIndex={0} lang="en">
    <dl>{values.map(([key,item]) => <div key={key} style={{paddingBlock:8,borderBottom:'1px solid #d5dacd'}}>
      <dt style={{fontWeight:650}}>{evidenceNames[key] ?? key}</dt>
      <dd style={{margin:0}}>{Array.isArray(item.value) ? item.value.join(', ') : item.value} {item.unit}</dd>
      <dd style={{margin:0,fontSize:13,color:'#38574a'}}>{item.kind} · {item.source}</dd>
    </div>)}</dl>
    {!values.length && <p>No figures with a recorded source were found.</p>}
    {!mapOnly && <>
    <p style={{marginTop:10}}>Market information · {data.market.recorded
      ? [data.market.hasNotes ? 'notes recorded' : 'no notes',data.market.hasSource ? 'source recorded' : 'no source',data.market.observedOn || 'no observation date'].join(' · ')
      : 'none recorded'}</p>
    <p style={{fontSize:13,marginTop:8}}>This includes the report date and a reminder to check estimates on site. Photos and market notes stay out of these figures.</p>
    </>}
  </div>;
}
