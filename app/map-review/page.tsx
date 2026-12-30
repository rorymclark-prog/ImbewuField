'use client';

import { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/auth';
import { photoComparisonPlacement } from '@/lib/reference-presentation';
import styles from './review.module.css';

type MapPage = {
  id: string;
  sheetKey: string;
  siteId: string;
  designRevision: string;
  imagery: string;
  engine: string;
  model: string;
  style: string;
  view: string;
  quality: string;
  sourceSha256: string;
  width: number;
  height: number;
  downloadUrl: string;
  originalUrl?: string;
  referenceUrl?: string;
  reference?: { width: number; height: number; sha256: string };
};
type Approval = {
  digest: string;
  expiresAt: number;
  approved: boolean;
  submitted: boolean;
  quote: {
    model: string;
    engine: string;
    count: number;
    style: string;
    view: string;
    quality: string;
    imagery: string;
    siteId: string;
    designRevision: string;
    revisionNumber?: number;
    estimateMicros: number;
    ceilingMicros: number;
    sheets: { key: string }[];
  };
};
const money = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 }).format(
    n / 1e6,
  );

function CompareMaps({ maps }: { maps: MapPage[] }) {
  const [zoom, setZoom] = useState(1);
  const [split, setSplit] = useState(50);
  const [slide, setSlide] = useState(false);
  const [left, setLeft] = useState(0);
  const [right, setRight] = useState(1);
  const [offset, setOffset] = useState([0, 0]);
  const start = useRef<number[] | null>(null);
  const w = maps[0].width / 2;
  const band = Math.max(32, Math.ceil(w * 0.06));
  const h = maps[0].height - band;
  const [unavailable, setUnavailable] = useState(false);
  const primary = maps[0];
  const photo =
    primary.reference && primary.referenceUrl
      ? photoComparisonPlacement(primary.sheetKey, primary.reference, w, h)
      : null;
  const choices = [
    'Exact Studio map',
    ...maps.map((m) => (m.engine === 'openai' ? 'GPT illustration' : 'Gemini illustration')),
  ];
  function panel(side: number) {
    const m = maps[Math.max(0, side - 1)];
    const reference = side === -1 && photo;
    return (
      <div className={styles.frame} style={{ aspectRatio: w + '/' + h }}>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            overflow: 'hidden',
            transform: `translate(${offset[0]}px,${offset[1]}px) scale(${zoom})`,
          }}
        >
          {/* Never display the last layer with the new crop or provider label while its PNG loads. */}
          {reference ? (
            <img
              key={primary.referenceUrl}
              alt="Saved design on the registered photo"
              draggable={false}
              src={primary.referenceUrl}
              referrerPolicy="no-referrer"
              onError={() => setUnavailable(true)}
              style={{
                position: 'absolute',
                top: 0,
                left: (100 * reference.x) / w + '%',
                width: (100 * reference.width) / w + '%',
                height: '100%',
                maxWidth: 'none',
              }}
            />
          ) : (
            <img
              key={m.downloadUrl}
              alt={choices[side]}
              onError={() => setUnavailable(true)}
              draggable={false}
              src={m.downloadUrl}
              referrerPolicy="no-referrer"
              style={{
                position: 'absolute',
                left: side ? '-100%' : 0,
                top: (-100 * band) / h + '%',
                width: '200%',
                height: (m.height / h) * 100 + '%',
                maxWidth: 'none',
              }}
            />
          )}
        </div>
      </div>
    );
  }
  return (
    <section>
      <div className={styles.controls}>
        {[left, right].map((v, i) => (
          <select
            key={i}
            aria-label={i ? 'Right layer' : 'Left layer'}
            value={v}
            onChange={(e) => (i ? setRight : setLeft)(Number(e.target.value))}
          >
            {photo && <option value={-1}>Design on registered photo</option>}
            {choices.map((name, k) => (
              <option key={k} value={k}>
                {name}
              </option>
            ))}
          </select>
        ))}
        {primary.view === 'overhead' && (
          <button onClick={() => setSlide(!slide)}>{slide ? 'Side by side' : 'Compare with slider'}</button>
        )}
        <button
          onClick={() => {
            setZoom(1);
            setOffset([0, 0]);
          }}
        >
          Reset view
        </button>
      </div>
      {unavailable && <p role="alert">An image is unavailable. Reload to renew the private links.</p>}
      {primary.view === 'oblique' && <p>Perspective artwork cannot be aligned with the overhead plan.</p>}
      <label>
        Zoom {zoom.toFixed(1)}×{' '}
        <input
          type="range"
          min="1"
          max="6"
          step=".1"
          value={zoom}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (next < zoom) setOffset([0, 0]);
            setZoom(next);
          }}
        />
      </label>
      <div
        className={styles.stage}
        style={{ gridTemplateColumns: slide ? '1fr' : '1fr 1fr' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = [e.clientX - offset[0], e.clientY - offset[1]];
        }}
        onPointerMove={(e) => {
          if (!start.current || zoom <= 1) return;
          const frame = e.currentTarget.firstElementChild?.getBoundingClientRect();
          if (!frame) return;
          const bounded = (n: number, extent: number) => {
            const edge = (extent * (zoom - 1)) / 2;
            return Math.max(-edge, Math.min(edge, n));
          };
          setOffset([
            bounded(e.clientX - start.current[0], frame.width),
            bounded(e.clientY - start.current[1], frame.height),
          ]);
        }}
        onLostPointerCapture={() => {
          start.current = null;
        }}
      >
        {panel(left)}
        <div
          style={
            slide ? { position: 'absolute', inset: 0, clipPath: `inset(0 0 0 ${split}%)` } : { minWidth: 0 }
          }
        >
          {panel(right)}
        </div>
        {slide && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: split + '%',
              borderLeft: '2px solid #fff',
              boxShadow: '0 0 3px #111',
            }}
          />
        )}
      </div>
      {slide && (
        <label>
          Divider{' '}
          <input
            type="range"
            min="0"
            max="100"
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </label>
      )}
      <p>
        Drag to pan both views. Check counts, paths, boundaries and names against the exact map. Illustrations
        are for review only.
      </p>
      <div className={styles.controls}>
        {maps.map((m) => (
          <div className={styles.controls} key={m.id}>
          {m.originalUrl && <a href={m.originalUrl} referrerPolicy="no-referrer">
            Download {m.engine === 'openai' ? 'GPT' : 'Gemini'} original AI page
          </a>}
          <a href={m.downloadUrl} referrerPolicy="no-referrer">
            Download {m.engine === 'openai' ? 'GPT' : 'Gemini'} comparison PNG
          </a>
          </div>
        ))}
      </div>
      <small>Private links last five minutes. Reload this page to refresh them.</small>
    </section>
  );
}

export default function Review() {
  const { user, loading, signInWithGoogle } = useAuth();
  const [login, setLogin] = useState('/login?from=%2Fmap-review');
  useEffect(() => {
    // Preserve the private review after email sign-in, even on a host without Google OAuth.
    const params = new URLSearchParams(location.search);
    const target = new URLSearchParams();
    for (const key of ['batch', 'map', 'compare']) {
      const value = params.get(key);
      if (value && /^[a-f0-9]{64}$/.test(value)) target.set(key, value);
    }
    setLogin('/login?from=' + encodeURIComponent('/map-review' + (target.size ? '?' + target : '')));
  }, []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [proof, setProof] = useState<{ digest: string; key: string; image: string }>();
  const [data, setData] = useState<{ uid: string; batch?: string; approval?: Approval; maps?: MapPage[] }>();
  async function request(path: string, body: object) {
    if (!user) throw Error();
    const res = await fetch('/api/assistant/' + path, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (await user.getIdToken()) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw Error();
    return res.json();
  }
  useEffect(() => {
    let active = true;
    setData(undefined);
    setError('');
    if (!user) return;
    const search = new URLSearchParams(location.search);
    const batch = search.get('batch');
    void (async () => {
      if (batch) {
        const approval = await request('map-review', { id: batch });
        if (active) setData({ uid: user.uid, batch, approval });
      } else {
        const ids = [search.get('map'), search.get('compare')].filter(Boolean);
        if (!ids.length) throw Error();
        const maps: MapPage[] = await Promise.all(ids.map((id) => request('map-gallery', { id })));
        if (
          maps.some(
            (m) =>
              m.siteId !== maps[0].siteId ||
              m.designRevision !== maps[0].designRevision ||
              m.sheetKey !== maps[0].sheetKey ||
              m.sourceSha256 !== maps[0].sourceSha256 ||
              m.view !== maps[0].view,
          )
        )
          throw Error();
        if (active) setData({ uid: user.uid, maps });
      }
    })().catch(() => {
      if (active)
        setError('This review is unavailable, expired or uses different source maps. Request a fresh link.');
    });
    return () => {
      active = false;
    };
  }, [user]);
  const view = user && data?.uid === user.uid ? data : undefined;
  const a = view?.approval;
  const q = a?.quote;
  const m = view?.maps?.[0];
  return (
    <main className={styles.root}>
      <small>IMBEWUFIELD / PRIVATE MAPS</small>
      <h1>{m ? 'Compare maps' : 'Review AI maps'}</h1>
      {!loading && !user && (
        <div className={styles.controls}>
          <button onClick={() => void signInWithGoogle().then((e) => e && setError(e))}>
            Sign in with Google
          </button>
          <a href={login}>Sign in with email</a>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!error && (loading || (user && !view)) && <p>Checking access…</p>}
      {a && q && (
        <section>
          <h2>
            {q.count} {q.count === 1 ? 'illustration' : 'illustrations'} ·{' '}
            {q.engine === 'openai' ? 'OpenAI' : 'Google Gemini'}
          </h2>
          <p>
            {q.siteId} · {q.revisionNumber != null ? 'R' + q.revisionNumber + ' · ' : ''}
            {q.designRevision.slice(0, 12)}
          </p>
          {q.view === 'overhead' && <p>The AI draws the entire page, including labels and legend. Use the exact sheet for measurements.</p>}
          <p>Inspect the exact sheets before approving</p>
          <div className={styles.controls}>
            {q.sheets.map(({ key }) => (
              <button
                type="button"
                key={key}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setProof(undefined);
                  try {
                    const result = await request('map-proof', { id: view?.batch, key });
                    setProof({ digest: a.digest, key, image: result.image });
                  } catch {
                    setError('This sheet could not be verified. Reload the page before approving.');
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {key}
              </button>
            ))}
          </div>
          {proof?.digest === a.digest && (
            <img
              alt={'Exact Studio sheet · ' + proof.key}
              src={proof.image}
              style={{ display: 'block', width: '100%', maxWidth: 960, height: 'auto' }}
            />
          )}
          <p>
            {q.model} · {q.quality} · {q.style.replace(/_/g, ' ')} · {q.view} · {q.imagery}
          </p>
          <h2>Maximum {money(q.ceilingMicros)} USD</h2>
          <p>
            Estimated {money(q.estimateMicros)} USD. Approval expires{' '}
            {new Date(a.expiresAt).toLocaleString('en-ZA', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
              timeZoneName: 'short',
            })}
            .
          </p>
          <p>
            Approval lets this connection send these exact sheets, including imagery and labels, to the named
            provider once. A failed result can still cost money. No automatic retries.
          </p>
          {a.approved ? (
            <strong>
              {a.submitted ? 'Batch submitted' : 'Approved. Return to ChatGPT to submit this batch.'}
            </strong>
          ) : (
            <button
              disabled={busy || Boolean(error)}
              onClick={async () => {
                setBusy(true);
                try {
                  const approval = await request('map-review', {
                    id: view?.batch,
                    digest: a.digest,
                    limitMicros: q.ceilingMicros,
                  });
                  setData((previous) => (previous?.approval === a ? { ...previous, approval } : previous));
                } catch {
                  setError('Approval could not be confirmed. Reload to check before trying again.');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Approve up to {money(q.ceilingMicros)} USD
            </button>
          )}
        </section>
      )}
      {m && view?.maps && (
        <>
          <p>
            {m.sheetKey} · {m.style.replace(/_/g, ' ')} · {m.view} · {m.imagery} ·{' '}
            {m.designRevision.slice(0, 12)}
          </p>
          <CompareMaps maps={view.maps} />
        </>
      )}
    </main>
  );
}
