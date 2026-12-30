// Which saved design the simulator should open. Kept apart from own.ts so that the
// design studio and the report can link to it without loading the simulator.
//
// The site id holds coordinates, so it travels in this tab's sessionStorage and never in the URL.

import { activeAccountLocalStorageKey } from '../account-local-storage';
import { isSampleMode } from '../sample-mode';

const KEY = 'imbewu_sim_site';

export const simulateHref = (map?: string) => (map ? `/design/simulate?map=${encodeURIComponent(map)}` : '/design/simulate');

export function setSimulationSite(siteId: string): boolean {
  try {
    window.sessionStorage.setItem(activeAccountLocalStorageKey(KEY), JSON.stringify({ siteId, sample: isSampleMode() }));
    return getSimulationSite() === siteId;
  } catch { return false; }
}

export function getSimulationSite(): string | null {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(activeAccountLocalStorageKey(KEY)) ?? 'null');
    return raw && typeof raw.siteId === 'string' && raw.sample === isSampleMode() ? raw.siteId : null;
  } catch {
    return null;
  }
}
