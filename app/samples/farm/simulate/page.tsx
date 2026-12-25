'use client';

import { useMemo } from 'react';
import AppHeader from '@/components/layout/AppHeader';
import SiteSimulation from '@/components/sim/SiteSimulation';
import styles from '@/components/sim/Sim.module.css';
import { buildDemoCropPlan } from '@/lib/demo-farm';
import { buildDemoSimulation } from '@/lib/sim/demo';

export default function SampleFarmSimulatePage() {
  const { scene, plan, tour } = useMemo(() => buildDemoSimulation(), []);
  const planOptions = useMemo(() => ({ cropPlan: buildDemoCropPlan() }), []);
  return <main lang="en" className={styles.page}>
    <AppHeader backFallback="/samples/farm" title="Simulate the design" />
    <h1 className="sr-only">Simulate the design</h1>
    <SiteSimulation scene={scene} plan={plan} tour={tour} planOptions={planOptions} offlinePath="/samples/farm/simulate" />
  </main>;
}
