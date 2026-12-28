import { activeAccountUid } from './account-local-storage';
import type { DeviceSnapshot } from './assistant-device-share';
import { farmMemoryCategoryLabel } from './farm-memory-copy';
import { inspectJournalGrowerLink, inspectJournalPhaseLink, inspectJournalRowsForWrite,
  inspectJournalNurserySowing, inspectJournalNurseryProgress, inspectJournalNurseryFieldPlanting,
  type JournalCategory, type JournalEntry } from './field-journal';
import { coordinateSiteIdForPlace } from './international/site-context';
import { makeBrowserJournalStorageContext, readJournalStorage } from './journal-storage';
import { captureJournalObservationContext, journalObservationContextIsCurrent, revokeJournalObservationContext } from './length-unit-preference';
import { readPlacesForPhaseObservation } from './saved-places';
import { isSampleMode } from './sample-mode';

export const JOURNAL_SHARE_MAX_ROWS = 250;
export const JOURNAL_SHARE_OBSERVATION_MAX = 160;

type Language = 'en' | 'zu';
type JournalSite = { siteId: string; placeId: string; name: string; label: string };
type LinkKind = 'grower' | 'phase' | 'both';
type JournalChoice = { id: string; title: string; date: string; category: JournalCategory; linked: LinkKind;
  quantity: number | null; measure: string | null };
type JournalSelection = ReadonlyMap<string, string>;

const linkLabels = {
  en: { grower: 'Crop-cycle observation', phase: 'Design-phase observation', both: 'Crop-cycle and design-phase observation' },
  zu: { grower: 'Okubonwe emjikelezweni wesitshalo', phase: 'Okubonwe esigabeni somklamo', both: 'Okubonwe emjikelezweni wesitshalo nasesigabeni somklamo' },
} as const;

const copy = {
  en: {
    title: 'Selected journal observations',
    columns: ['Observation date', 'Category', 'Linked record', 'Recorded count', 'What was counted', 'Reviewed observation'],
    limits: [
      'Includes only the selected records with a saved link to this garden. Dates and counts are journal observations, not proof of completed work, established plants or nursery stock.',
      'Saved titles, notes, photos and identifiers stay on the device. Only the short observations typed for this share are included.',
    ],
  },
  zu: {
    title: 'Okubonwe okukhethiwe encwadini yasensimini',
    columns: ['Usuku okwenzeka ngalo', 'Isigaba', 'Irekhodi elixhunyiwe', 'Inani elibhalwe phansi', 'Okubaliwe', 'Okubonwe okubuyekeziwe'],
    limits: [
      'Kufakwe amarekhodi akhethiwe axhunywe kule ngadi kuphela. Izinsuku nezibalo kubhalwe encwadini; akufakazeli ukuthi umsebenzi uqediwe, izitshalo zimile noma zingakanani enkulisa.',
      'Izihloko, amanothi, izithombe nezihlonzi kuhlala kudivayisi. Kufakwa kuphela imibhalo emifushane oyibhalele lokhu kwabelana.',
    ],
  },
} satisfies Record<Language, { title: string; columns: string[]; limits: string[] }>;

function linkedToSite(entry: JournalEntry, site: JournalSite): LinkKind | null {
  const grower = inspectJournalGrowerLink(entry);
  const phase = inspectJournalPhaseLink(entry);
  if (grower.status === 'held' || phase.status === 'held') return null;
  if (grower.status === 'linked' && (grower.link.scope.kind !== 'mapped-site' || grower.link.scope.siteId !== site.siteId)) return null;
  if (phase.status === 'recorded' && (phase.link.siteId !== site.siteId || phase.link.placeId !== site.placeId)) return null;
  // When both historical links exist, each must independently identify this garden.
  if (grower.status === 'linked' && phase.status === 'recorded') return 'both';
  if (grower.status === 'linked') return 'grower';
  return phase.status === 'recorded' ? 'phase' : null;
}

const stages = {
  en: { emerged: 'Emerged plants', alive: 'Living plants', ready: 'Plants assessed as ready' },
  zu: { emerged: 'Izitshalo ezimile', alive: 'Izitshalo eziphilayo', ready: 'Izitshalo ezihlolwe kwatholakala ukuthi sezilungile' },
} as const;
const coverage = {
  en: { 'whole-batch': 'whole batch', 'checked-subset': 'checked subset' },
  zu: { 'whole-batch': 'iqoqo lonke', 'checked-subset': 'ingxenye ehloliwe' },
} as const;

function recordedCount(entry: JournalEntry, lang: Language): Pick<JournalChoice, 'quantity' | 'measure'> {
  const planting = inspectJournalNurseryFieldPlanting(entry);
  if (planting.status === 'observed') return { quantity: planting.observation.plantsPlanted,
    measure: lang === 'zu' ? 'Izitshalo ezibhalwe njengezitshaliwe' : 'Plants recorded as planted' };
  const sowing = inspectJournalNurserySowing(entry);
  if (sowing.status === 'observed' && sowing.observation.traysUsed !== null) return { quantity: sowing.observation.traysUsed,
    measure: lang === 'zu' ? 'Amathileyi asetshenzisiwe' : 'Trays used' };
  const progress = inspectJournalNurseryProgress(entry);
  if (progress.status === 'observed') return { quantity: progress.observation.plantsObserved,
    measure: `${stages[lang][progress.observation.stage]} · ${coverage[lang][progress.observation.coverage]}` };
  return { quantity: null, measure: null };
}

/** The owner writes a separate share annotation. Old notes are never its source. */
export function validAssistantJournalObservation(value: string): boolean {
  return typeof value === 'string' && value.length <= JOURNAL_SHARE_OBSERVATION_MAX
    && !/[\u0000-\u001f\u007f<>@]|\b(?:https?:\/\/|www\.)|\+?\d(?:[ .()-]*\d){6,}/i.test(value);
}

function currentSites(): JournalSite[] {
  const sites = readPlacesForPhaseObservation().flatMap(place => {
    const siteId = coordinateSiteIdForPlace(place);
    if (!siteId) return [];
    return [{ siteId, placeId: place.id, name: place.name.trim(), label: place.name.trim() }];
  });
  const normalized = (name: string) => name.normalize('NFKC').toLowerCase();
  const names = new Set(sites.map(site => normalized(site.name)));
  // Distinguish duplicate names on-device without making the name or coordinates a row field.
  return names.size === sites.length ? sites : sites.map(site => ({
    ...site, label: `${site.name} · ${site.siteId.slice(5)}`,
  }));
}

function choices(entries: readonly JournalEntry[], site: JournalSite, lang: Language): JournalChoice[] {
  return entries.flatMap(entry => {
    const linked = linkedToSite(entry, site);
    if (!linked) return [];
    return [{ id: entry.id, title: entry.title, date: entry.date, category: entry.category, linked,
      ...recordedCount(entry, lang) }];
  });
}

/** A device-only review of the protected journal and saved places at one point in time. */
export function openAssistantJournalShare(owner: string) {
  if (!owner || activeAccountUid() !== owner || isSampleMode()) return null;
  const actor = captureJournalObservationContext();
  const release = () => revokeJournalObservationContext(actor);
  const actorCurrent = () => activeAccountUid() === owner && !isSampleMode() && journalObservationContextIsCurrent(actor);
  try {
    const context = makeBrowserJournalStorageContext();
    if (!actorCurrent() || !context || context.sample) { release(); return null; }
    const before = readJournalStorage(context);
    const rows = before.status === 'ready' && before.writable && before.token && before.journalRaw !== null
      ? inspectJournalRowsForWrite(before.journalRaw) : null;
    if (!rows) { release(); return null; }
    const sites = currentSites();
    const isCurrent = () => {
      try {
        if (actorCurrent() && context.isCurrent()) {
          const after = readJournalStorage(context);
          if (after.status === 'ready' && after.writable && after.token === before.token && after.journalRaw === before.journalRaw
            && JSON.stringify(currentSites()) === JSON.stringify(sites) && actorCurrent()) return true;
        }
      } catch { /* Lost access clears this review rather than returning an older copy. */ }
      release();
      return false;
    };
    if (!isCurrent()) { release(); return null; }
    return {
      sites: sites.map(site => ({ ...site })),
      list(siteId: string, lang: Language): JournalChoice[] {
        const site = sites.find(row => row.siteId === siteId);
        return site && isCurrent() ? choices(rows.entries, site, lang) : [];
      },
      capture(siteId: string, selection: JournalSelection, lang: Language): DeviceSnapshot | null {
        const site = sites.find(row => row.siteId === siteId);
        if (!site || !selection.size || selection.size > JOURNAL_SHARE_MAX_ROWS || !isCurrent()) return null;
        const selected = choices(rows.entries, site, lang).filter(row => selection.has(row.id));
        if (selected.length !== selection.size || selected.some(row => !validAssistantJournalObservation(selection.get(row.id)!))) return null;
        const { title, columns, limits } = copy[lang];
        const result = { sections: [{ title, columns: [...columns], rows: selected.map(row => [
          row.date, farmMemoryCategoryLabel(lang, row.category), linkLabels[lang][row.linked],
          row.quantity, row.measure, selection.get(row.id)?.trim() || null,
        ]) }], limits: [...limits] };
        return isCurrent() ? result : null;
      },
      release,
    };
  } catch { release(); return null; }
}
