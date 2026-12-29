'use client';

// Simulate the person's own saved design. Everything is read from this device; which
// design to open arrives through this tab's session storage, never the address bar.

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import AppHeader from '@/components/layout/AppHeader';
import SiteSimulation from '@/components/sim/SiteSimulation';
import { useAuth } from '@/lib/auth';
import { fetchSheetContours } from '@/lib/sheet-contours';
import { paidApiHeaders } from '@/lib/api-client-auth';
import { buildOwnSimulation, initialMapsFromParam, isEmptyDesign, loadOwnDesign, ownContours } from '@/lib/sim/own';
import type { SimContours, SimMapId } from '@/lib/sim/types';
import styles from '@/components/sim/Sim.module.css';
import own from './simulate.module.css';

type Design = ReturnType<typeof loadOwnDesign>;

export default function SimulateDesignPage() {
  const { user, loading } = useAuth();
  // The scene and its contour request belong to one account. A switch
  // must discard both before the next account can paint its own design.
  if (loading) return <p role="status">Opening your design…</p>;
  return <SavedSimulation key={user?.uid ?? 'guest'} />;
}

function SavedSimulation() {
  // undefined while reading, null when there is no saved design.
  const [loaded, setLoaded] = useState<{ design: Design; maps: SimMapId[] } | undefined>();
  const [contours, setContours] = useState<SimContours>();

  useEffect(() => {
    let design: Design = null;
    try { design = loadOwnDesign(); } catch (error) { console.warn('The saved design could not be read', error); }
    setLoaded({ design, maps: initialMapsFromParam(new URLSearchParams(window.location.search).get('map')) });
  }, []);

  const design = loaded?.design && !isEmptyDesign(loaded.design.state) ? loaded.design : null;
  const built = useMemo(() => (design ? buildOwnSimulation(design) : null), [design]);
  // A new scene object restarts the 3D view, so it only changes when the contours arrive.
  const scene = useMemo(() => (built ? (contours ? { ...built.scene, contours } : built.scene) : null), [built, contours]);

  useEffect(() => {
    if (!design || !built || !navigator.onLine) return;
    // As on the design page: no terrain lookup without a confirmed slope (Rivier Uitsig has none).
    const elevation = design.location?.elevation;
    const boundary = built.scene.objects.find(o => o.type === 'area' && o.kind === 'boundary');
    if (!elevation || elevation.directionConfidence === 'unconfirmed' || boundary?.type !== 'area') return;
    const { widthM, depthM } = built.scene;
    const ring = boundary.ring.map(([x, z]): [number, number] => [x / widthM + 0.5, z / depthM + 0.5]);
    let live = true;
    void (async () => {
      try {
        const result = await fetchSheetContours({ ...design.state.frame, satDataUrl: null }, ring, elevation.slopeDeg, elevation.aspectDeg,
          async url => fetch(url, { headers: await paidApiHeaders(), signal: AbortSignal.timeout(15_000) }));
        const found = ownContours(result, built.scene);
        if (live && found) setContours(found);
      } catch { /* the simulation works without contour lines */ }
    })();
    return () => { live = false; };
  }, [design, built]);

  return (
    <main lang="en" className={styles.page}>
      <AppHeader backFallback="/design" title="Simulate the design" />
      <h1 className="sr-only">Simulate the design</h1>
      {!loaded ? (
        <p className={own.state} role="status">Opening your design…</p>
      ) : !scene || !built ? (
        <div className={own.state}>
          <h2>{loaded.design ? 'This design is still empty' : 'Draw a design first'}</h2>
          <p>{loaded.design
            ? 'Add beds, trees, water or zones to it, then come back to simulate it.'
            : 'There is no saved design on this device to simulate yet.'}</p>
          <Link className={own.button} href="/design">Open the design studio</Link>
        </div>
      ) : (
        <>
          {built.missing.length > 0 && (
            <details className={own.missing}>
              <summary>{built.missing.length === 1 ? '1 thing is missing' : `${built.missing.length} things are missing`} from this simulation</summary>
              <ul>{built.missing.map(m => <li key={m}>{m}</li>)}</ul>
            </details>
          )}
          <SiteSimulation scene={scene} plan={built.plan} tour={built.tour} planOptions={built.planOptions} initialMaps={loaded.maps} />
        </>
      )}
    </main>
  );
}
