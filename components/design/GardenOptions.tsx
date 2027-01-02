'use client';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { compareLayouts, pixels, type Comparison } from '@/lib/garden-options';
import { footprint, openReview, placementProblem } from '@/lib/garden-review';
import type { CanvasFrame, DesignCanvasState, PlacedItem } from '@/lib/design-canvas';
import type { MapRefLayers } from '@/lib/base-layers';
import { canTurn, ELEMENTS_BY_ID } from '@/lib/design-elements';
import styles from './GardenOptions.module.css';

const GardenOption3D = lazy(() => import('./GardenOption3D'));
type Props = {
  token: string; owner: string | null; loading: boolean; locked: boolean;
  siteName: string; state: DesignCanvasState | null; frame: CanvasFrame | null; refs: MapRefLayers;
  close(): void;
  change(update: (state: DesignCanvasState) => DesignCanvasState, saved: () => void, reject: (message: string) => void): void;
};
const title = (item: PlacedItem) => item.label || ELEMENTS_BY_ID[item.defId]?.name || item.defId;
type Ready = Props & { state: DesignCanvasState; frame: CanvasFrame; request: Comparison };

export function GardenPlan({ plan, frame, refs, state, moved, anchor, versionLabel, overlay }: Pick<Ready,'frame'|'refs'|'state'> & {
  plan: DesignCanvasState; moved: Set<string>; anchor?: PlacedItem; versionLabel?: string; overlay?: React.ReactNode;
}) {
  const {imgW:w, imgH:h} = frame;
  const points = (ring: [number,number][]) => ring.map(([x,y]) => x*w + ',' + y*h).join(' ');
  // Drone frames can include far more countryside than garden. Fit the
  // boundary and proposed moves, keeping the old locations in view as well.
  const extent = overlay ? [[0,0],[1,1]] : refs.boundary.length >= 3 ? [...refs.boundary] : [[0,0],[1,1]];
  for (const i of [...state.items,...plan.items]) {
    if (moved.has(i.id) || i === anchor) extent.push(...footprint(i,frame));
  }
  const xs = extent.map(p=>p[0]*w), ys = extent.map(p=>p[1]*h);
  const x = Math.min(...xs), y = Math.min(...ys);
  const width = Math.max(1,Math.max(...xs)-x), height = Math.max(1,Math.max(...ys)-y);
  const size = Math.max(width,height)/34;
  const pad = size*1.6;
  return <svg viewBox={[x-pad,y-pad,width+2*pad,height+2*pad].join(' ')} role="img"
    aria-label={versionLabel ?? (moved.size ? 'Plan with former positions outlined and new positions in orange' : 'Original garden plan')}>
    <polygon points={points(refs.boundary)} fill="#f7f3df" stroke="#39664a" strokeWidth={size/5} />
    {plan.zones.filter(z => (versionLabel || z.feature) && z.feature !== 'boundary').map(z =>
      <polygon key={z.id} points={points(z.points)} stroke="#7b886a" strokeWidth={size/11}
        fillOpacity={versionLabel && !z.feature ? .45 : 1} fill={z.feature === 'house' ? '#be9170' : z.feature === 'driveway' || z.feature === 'patio' ? '#e2cbb1' : '#cdddaf'} />)}
    {!!refs.house.length && <polygon points={points(refs.house)} fill="#be9170" stroke="#764930" strokeWidth={size/10} />}
    <polyline points={points(refs.driveway)} fill={refs.drivewayClosed ? '#d4c0af' : 'none'} stroke="#a69483" strokeWidth={size/3} />
    {plan.lines.map(l => <polyline key={l.id} points={points(l.points)} fill="none"
      stroke={['pipe','drip','swale','greywater'].includes(l.kind) ? '#467e98' : '#ae9268'}
      strokeDasharray={l.kind === 'drip' ? size/3 : undefined} strokeWidth={l.kind === 'swale' ? size/3 : size/7} />)}
    {state.items.filter(i => moved.has(i.id)).map(i =>
      <g key={i.id} stroke="#8c4719" strokeWidth={size/6} fill="none" strokeDasharray={size/3}>
        <polygon points={points(footprint(i,frame))} />
        <line x1={i.x*w} y1={i.y*h} x2={plan.items.find(j=>j.id===i.id)!.x*w} y2={plan.items.find(j=>j.id===i.id)!.y*h} />
      </g>)}
    {plan.items.map(i => <g key={i.id}>
      <title>{title(i)}</title>
      {ELEMENTS_BY_ID[i.defId]?.shape === 'circle' ?
        <ellipse cx={i.x*w} cy={i.y*h} rx={(i.wM ?? ELEMENTS_BY_ID[i.defId].wM)/(2*frame.mPerPx)}
          ry={(i.hM ?? ELEMENTS_BY_ID[i.defId].hM)/(2*frame.mPerPx)}
          transform={canTurn(ELEMENTS_BY_ID[i.defId]) && i.rot ? 'rotate('+i.rot+' '+i.x*w+' '+i.y*h+')' : undefined}
          fill={moved.has(i.id) ? '#cf580f' : i === anchor ? '#176594' : '#578346'}
          fillOpacity=".76" stroke="#37533e" strokeWidth={size/12} /> :
        <polygon points={points(footprint(i,frame))} fill={moved.has(i.id) ? '#cf580f' : i === anchor ? '#176594' : '#52845a'}
          stroke={moved.has(i.id) ? '#883500' : '#203c30'} strokeWidth={size/10} /> }
    </g>)}
    {plan.items.filter(i => moved.has(i.id) || i === anchor).map(i =>
      <g key={i.id} transform={'translate('+i.x*w+' '+i.y*h+')'}>
        <circle r={size} fill={i === anchor ? '#176594' : '#a9400b'} stroke="white" strokeWidth={size/7} />
        <text fill="white" textAnchor="middle" dy=".36em" fontWeight="bold" fontSize={size*1.35}>{i === anchor ? 'R' : Array.from(moved).indexOf(i.id)+1}</text>
      </g>)}
    {overlay}
  </svg>;
}

function Choices({ request, state, frame, refs, siteName, change, close, locked }: Ready) {
  const [selected, select] = useState(0);
  const [three, setThree] = useState(false);
  const [closer, setCloser] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const choices = useMemo(() => compareLayouts(state, request), [state, request]);
  const choice = choices[selected];
  const plan = choice?.preview ?? state;
  const moved = new Set(choice?.differences.map(d => d.itemId) ?? []);
  const anchor = state.items.find(i => i.id === request.anchorId);
  const problem = locked ? 'Unlock the plan in Studio to make changes.' : placementProblem(plan, moved, frame, refs);
  const metres = (a: {x:number;y:number}, b: {x:number;y:number}) => (pixels(a,b,frame) * frame.mPerPx).toFixed(1) + ' m';
  function apply() {
    if (!choice || saving || problem) return;
    setSaving(true);
    change(prev => {
      if (prev !== state) throw new Error('The plan changed. Request fresh options.');
      return plan;
    }, () => queueMicrotask(close), message => queueMicrotask(() => { setError(message); setSaving(false); }));
  }
  return <>
    <div className={styles.bar}>
      <div role="group" aria-label="Choose a layout">
        <button disabled={saving} aria-pressed={!choice} onClick={() => select(-1)}>Original</button>
        {choices.map((o,i) => <button key={o.name} disabled={saving} aria-pressed={i===selected} onClick={() => select(i)}>Option {o.name}</button>)}
      </div>
      <div>
        {three && <button aria-pressed={closer} onClick={() => setCloser(!closer)}>{closer ? 'Whole garden' : 'Look closer'}</button>}
        <button onClick={() => setThree(!three)}>{three ? 'Show plan' : 'View in 3D'}</button>
      </div>
    </div>
    <div className={styles.layout}>
      <div className={styles.map}>
        {three ? <Suspense fallback={<p>Loading 3D…</p>}>
          <GardenOption3D key={selected} plan={plan} frame={frame} refs={refs} name={siteName} focus={[...moved]}
            closeUp={closer ? [...(choice ?? choices[0]).differences.map(d=>d.itemId), ...(anchor ? [anchor.id] : [])] : undefined} />
        </Suspense> : <GardenPlan plan={plan} state={state} frame={frame} refs={refs} moved={moved} anchor={anchor} />}
      </div>
      <div className={styles.details} aria-live="polite">
        <h3>{choice ? 'Option ' + choice.name : 'Original plan'}</h3>
        {anchor && <p><b>R · {title(anchor)}</b><br />Straight-line distance to this point, ignoring paths and obstacles.</p>}
        {choice ? <ol>{choice.differences.map(d => <li key={d.itemId}>
          <b>{title(state.items.find(i=>i.id===d.itemId)!)}</b><br />
          Move by {metres(d.from,d.to)}
          {anchor && <><br />To {title(anchor)} · {metres(d.from,anchor)} → {metres(d.to,anchor)}</>}
        </li>)}</ol> : <p>This is your saved layout. Choose an option to see the proposed moves.</p>}
        <p>{three ? 'Illustration only. Slope and growth are examples.' : choice ? 'Numbers show new positions. Dashed outlines show where items were.' : ''}</p>
        {choice && <p>Check paths, pipes, spacing and drainage on the ground before building.</p>}
        {(problem || error) && <p className={styles.warning} role="alert">{problem || error}</p>}
      </div>
    </div>
    <footer><span>You can undo this change in Studio.</span>
      <button disabled={saving} onClick={close}>Cancel</button>
      {choice && <button className={styles.primary} onClick={apply} disabled={!!problem || saving || !!error}>Apply option {choice.name}</button>}
    </footer>
  </>;
}

export default function GardenOptions(props: Props) {
  const {token, owner, state, frame, loading, close} = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ state: DesignCanvasState; owner: string; request?: Comparison; error?: string }>();
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  useEffect(() => {
    if (loading || !owner || !state) return;
    let active = true;
    openReview(token, owner, state).then(request => {
      compareLayouts(state, request);
      if (active) setResult({state, owner, request});
    }).catch(e => { if (active) setResult({state, owner, error: e.message}); });
    return () => { active = false; };
  }, [loading, owner, state, token]);
  const checked = result && result.state === state && result.owner === owner && !loading ? result : null;
  return <dialog ref={dialog} className={styles.review} onCancel={close} aria-labelledby="review-title" onKeyDown={e=>e.stopPropagation()}>
    <header>
      <div><small>{props.siteName} · Design Studio</small><h2 id="review-title">Compare garden layouts</h2></div>
      <button onClick={close}>Close</button>
    </header>
    {checked?.request && state && frame ? <Choices key={checked.owner + state.updatedAt} {...props} request={checked.request} state={state} frame={frame} />
      : <p role="status">{checked?.error || (!loading && !owner ? 'Sign in with the account that created this comparison, then reopen the link.' : 'Checking your saved plan…')}</p>}
  </dialog>;
}
