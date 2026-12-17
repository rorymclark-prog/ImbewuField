'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useState, useCallback, useEffect, useMemo, useRef, Suspense } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { Settings, AlertTriangle, ChevronUp, Plus, Palette } from 'lucide-react';
import AddSheet from '@/components/AddSheet';
import { MAP_ELEMENT_FOR, type AddAction } from '@/lib/add-actions';
import { CRASH_LOOP_SETTLE_MS, FARMER_LOAD_KEY, exitPageCrashGuard, markPageSettled, pageCrashGuard } from '@/lib/crash-loop';
import { FARMER_PULSE_COOKIE, clearPulseCookie } from '@/lib/server-rescue';
import DataPanel from '@/components/DataPanel';
import { useAppConfirm } from '@/components/AppConfirm';
import TabBar from '@/components/TabBar';
import LangSwitcher from '@/components/LangSwitcher';
import AccountButton from '@/components/AccountButton';
import BrandLogo from '@/components/BrandLogo';
import DesktopPrimaryNav from '@/components/layout/DesktopPrimaryNav';
import ThemePanel from '@/components/ThemePanel';
import MenuButton from '@/components/MenuButton';
import BackButton from '@/components/BackButton';
import ProfileSheet from '@/components/ProfileSheet';
import LessonLink from '@/components/design/LessonLink';
import { useLanguage, translate } from '@/lib/i18n';
import { useAppLevel } from '@/lib/app-level';
import { useAuth } from '@/lib/auth';
import { isBackendConfigured } from '@/lib/firebase/init';
import { getSampleMapSite, getSampleWorkspace, isFictionalSampleLocation, isSampleMode } from '@/lib/sample-mode';
import { useSampleWorkspace } from '@/lib/use-role-navigation';
import { loadPlaces, resolveMainSite } from '@/lib/saved-places';
import { paidApiHeaders } from '@/lib/api-client-auth';
import { monthlyTemperatureStatus } from '@/lib/climate-temperature';
import { withLocalRainfallSeason } from '@/lib/rainfall-season';
import { networkFailureMessage } from '@/lib/network-failure';
import { listOrgPeople, getMyProfile } from '@/lib/db/queries';
import type { LocationData, SiteData, WaterData } from '@/lib/types';
import type { SavedReport } from '@/lib/saved-reports';
import { designSiteIdFromLocation } from '@/lib/design-studio';
import type { Profile } from '@/lib/db/types';
import type { PeopleMarker } from '@/components/Map';

// The one failure message this page writes for itself; anything else thrown while loading a site
// (a fetch with no signal rejects with the browser's own "Failed to fetch") goes through
// networkFailureMessage (w25-08).
const SITE_MISMATCH = 'The loaded location did not match the selected site. Please select it again.';
const VALID_PANELS = ['Overview','Ask','Water','Soil','Climate','Area','Photos','Design','AI','Places','Reports','Farm','People','Nature'];
import { setLastSite } from '@/lib/last-site';
import { announceOverlay } from '@/lib/overlay-signal';
import { useSheetDismiss } from '@/lib/sheet-dismiss';

const PermaMap = dynamic(() => import('@/components/Map'), { ssr: false });
// The report is a big, PDF-generating view most farmers never open in a given
// visit (they came to check the weather, log a sale, water the garden). Loading
// it eagerly cost every one of them its JS on every page load; loading it only
// when "Reports" is actually tapped, same as the map above, gives that back.
const ReportView = dynamic(() => import('@/components/ReportView'), { ssr: false });

export default function Home() {
  const workspace = useSampleWorkspace();
  if (workspace === 'rivier-uitsig') return <RivierPracticeMap />;
  return (
    <Suspense>
      <HomeInner />
    </Suspense>
  );
}

function RivierPracticeMap() {
  const router = useRouter();
  useEffect(() => { router.replace('/samples/rivier-uitsig'); }, [router]);
  return <main className="p-4">
    <Link href="/samples/rivier-uitsig" prefetch={false} className="inline-flex min-h-11 items-center underline">Open Rivier Uitsig field layout</Link>
  </main>;
}

function HomeInner() {
  const { t, lang } = useLanguage();
  const recoveryDraft = lang === 'st' || lang === 've';
  const recoveryDraftNotice = `Unreviewed ${lang === 'st' ? 'Sesotho' : 'Tshivenda'} machine draft. English source is shown beside the draft wording.`;
  // Simple / All tools (lib/app-level.ts): only used here to reduce the "+ Add" catalog to
  // its everyday items (lib/add-actions.ts SIMPLE_ADD_ACTION_IDS); the map chrome's own
  // Simple wiring lives in components/Map.tsx.
  const simple = useAppLevel() === 'simple';
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchKey = searchParams.toString();
  const reportSiteFlow = searchParams.get('openReport') === '1' || searchParams.get('reportSite') === 'new';
  // This is a camera hint only. The visitor still picks and saves their own point.
  const traceRivier = searchKey === 'locate=rivier-uitsig' && !isSampleMode();
  const [selected, setSelected] = useState<{ lat: number; lon: number } | null>(null);
  const [data, setData] = useState<LocationData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mapCapture, setMapCapture] = useState<string | null>(null);
  const [siteData, setSiteData] = useState<SiteData | null>(null);
  const [waterData, setWaterData] = useState<WaterData | null>(null);
  // Allow deep-link into a specific tab via ?panel=<tabname>
  const [forcedTab, setForcedTab] = useState<string | null>(() => {
    const panel = searchParams.get('panel');
    if (!panel) return searchParams.get('chat') === '1' ? 'Ask' : null;
    if (VALID_PANELS.includes(panel)) return panel;
    if (panel === 'saved') return 'Places';
    if (panel === 'chat') return 'Ask';
    return null;
  });
  const [jumpTo, setJumpTo] = useState<{ lat: number; lon: number } | null>(null);
  const [activePlaceName, setActivePlaceName] = useState<string | null>(null);
  const [activePlaceId, setActivePlaceId] = useState<string | null>(null);
  // LimaBar can deep-link a typed question (?q=) or a photo intent (?photo=1) straight
  // into the chat tab — consumed once so re-renders don't keep re-submitting it.
  const [initialChatQuery, setInitialChatQuery] = useState<string | null>(() => searchParams.get('q'));
  const [initialChatPhoto, setInitialChatPhoto] = useState<boolean>(() => searchParams.get('photo') === '1');

  const handlePlaceSelect = useCallback((info: { name: string; id: string } | null) => {
    setActivePlaceName(info?.name ?? null);
    setActivePlaceId(info?.id ?? null);
  }, []);
  const [showReport, setShowReport] = useState(false);
  const [reportPhotoAnalysis, setReportPhotoAnalysis] = useState<string | undefined>();
  const [savedReportView, setSavedReportView] = useState<SavedReport | null>(null);

  // BOTH report doors go through the preflight below. The report view is a lazy chunk (see
  // the dynamic() import above) — and on a phone that has never opened Reports while online,
  // tapping it offline made the chunk import fail and the tap do NOTHING: showReport flipped,
  // no view arrived, the screen stayed exactly as it was. import() of the same module is
  // deduped by the bundler, so when the chunk is already on the phone this preflight costs
  // nothing; when it is not, the farmer gets the true sentence instead of a dead tap, and the
  // state never flips into showing a view that cannot render.
  const appConfirm = useAppConfirm();
  const withReportChunk = useCallback((open: () => void) => {
    const attempt = () => {
      import('@/components/ReportView').then(open, async () => {
        const retry = await appConfirm({
          title: t('reportsOfflineTitle'),
          message: recoveryDraft
            ? `${t('reportsOfflineMessage')}\n\n${recoveryDraftNotice}\n\nEnglish source: ${translate('en', 'reportsOfflineTitle')}\n${translate('en', 'reportsOfflineMessage')}`
            : lang === 'zu'
            ? `${t('reportsOfflineMessage')}\n${t('reportsOfflineZuluDraftNotice')}\n\nEnglish source: ${translate('en', 'reportsOfflineMessage')}`
            : t('reportsOfflineMessage'),
          confirmLabel: recoveryDraft ? `${t('reportsOfflineRetry')} · ${translate('en', 'reportsOfflineRetry')}` : t('reportsOfflineRetry'),
          cancelLabel: recoveryDraft ? `${t('reportsOfflineClose')} · ${translate('en', 'reportsOfflineClose')}` : t('reportsOfflineClose'),
        });
        if (retry) attempt();
      });
    };
    attempt();
  }, [appConfirm, t, lang]);

  const handleViewReport = useCallback((r: SavedReport) => {
    withReportChunk(() => {
      setSavedReportView(r);
      setShowReport(true);
    });
  }, [withReportChunk]);

  // CRASH GUARD — the same escape hatch the design page has (lib/crash-loop.ts), because on
  // 13 August this page earned it: "It's happening everywhere!", with /farmer?panel=Reports on
  // iOS Safari's "A problem repeatedly occurred" screen. This page mounts Mapbox GL with
  // satellite tiles on every load; on a phone short of memory that dies, and with no counter it
  // died identically on every retry. When the streak hits the threshold the MAP stays unmounted —
  // a placeholder offers it back on tap — while every panel keeps working, which is exactly what
  // a farmer locked out of their reports by the map behind them needs.
  const mapGuard = useMemo(() => pageCrashGuard(FARMER_LOAD_KEY, FARMER_PULSE_COOKIE), []);
  const [mapHeld, setMapHeld] = useState(false);
  useEffect(() => { setMapHeld(mapGuard.active); }, [mapGuard.active]);
  const [mapReady, setMapReady] = useState(false);
  useEffect(() => {
    // Settle only once the heavy thing has actually happened — the map came up — or when this is
    // a light load and no map will mount at all. A fixed timer from mount is how the design
    // page's guard was beaten on 4G; see CRASH_LOOP_SETTLE_MS.
    if (!mapReady && !mapGuard.active) return;
    const settled = window.setTimeout(() => {
      markPageSettled(window.localStorage, mapGuard.key);
      clearPulseCookie(FARMER_PULSE_COOKIE); // tell the server too — see lib/server-rescue.ts
    }, CRASH_LOOP_SETTLE_MS);
    return () => window.clearTimeout(settled);
  }, [mapReady, mapGuard.active, mapGuard.key]);

  // Mobile bottom-sheet state — open/closed; auto-open if deep-linked to a panel
  const [sheetOpen, setSheetOpen] = useState(() => {
    const panel = searchParams.get('panel');
    const chat = searchParams.get('chat');
    return !!(panel || chat);
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The bar at the top of the details sheet closed on TAP only. On a phone that bar promises
  // "pull me down", so it now does — see lib/sheet-dismiss.ts. Rory: "I want to be able to drag
  // any of those top closing buttons in the modals and it closes."
  const sheetDrag = useSheetDismiss(() => setSheetOpen(false), sheetOpen);
  // Draggable width of the desktop side panel — persisted, clamped 320–760px.
  const [panelWidth, setPanelWidth] = useState(390);
  useEffect(() => {
    const saved = parseInt(localStorage.getItem('imbewu_panel_width') || '', 10);
    if (Number.isFinite(saved) && saved >= 320 && saved <= 760) setPanelWidth(saved);
  }, []);
  const startPanelResize = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const move = (ev: PointerEvent) => {
      const w = Math.min(Math.max(window.innerWidth - ev.clientX, 320), 760);
      setPanelWidth(w);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.userSelect = '';
      setPanelWidth((w) => { try { localStorage.setItem('imbewu_panel_width', String(w)); } catch {} return w; });
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }, []);
  const [drawing, setDrawing] = useState(false); // boundary/water draw active → hide the Results FAB
  const [addOpen, setAddOpen] = useState(false); // shared "+ Add" catalog sheet (spec §2.3)
  const [people, setPeople] = useState<Profile[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);
  const [peopleError, setPeopleError] = useState(false);
  const [showPeople, setShowPeople] = useState(false);
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [buildInfo, setBuildInfo] = useState<{ branch?: string | null; sha?: string | null; source?: string } | null>(null);
  // Design-on-map overlay: the map now owns its own "My design" toggle (a labels-pill chip
  // inside components/Map.tsx, ON by default when a design exists), so the old page-level
  // showDesign/designPresent pair and the floating "Show design" button are gone.
  // Deep-link flag for ?openSurvey=1 — threaded to DataPanel to open the real site survey.
  const [openSurvey, setOpenSurvey] = useState(false);

  // Guided pin mode: on for "?guided=1" (from the home welcome / start-new-site) OR for a
  // farmer who has no saved places yet. Client-only (default false) so SSR paints no bar.
  const [guidedMode, setGuidedMode] = useState(false);
  useEffect(() => {
    setGuidedMode(searchParams.get('guided') === '1' || loadPlaces().length === 0);
  }, [searchKey]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/build-info', { cache: 'no-store' })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled) setBuildInfo(data);
      })
      .catch(() => {
        if (!cancelled) setBuildInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const panel = searchParams.get('panel');
    const chat = searchParams.get('chat');
    const q = searchParams.get('q');
    const photo = searchParams.get('photo');

    if (!panel) {
      setForcedTab(chat === '1' ? 'Ask' : null);
    } else if (VALID_PANELS.includes(panel)) {
      setForcedTab(panel);
    } else if (panel === 'saved') {
      setForcedTab('Places');
    } else if (panel === 'chat') {
      setForcedTab('Ask');
    } else {
      setForcedTab(null);
    }

    setInitialChatQuery(q);
    setInitialChatPhoto(photo === '1');
    setSheetOpen(!!(panel || chat));
  }, [searchKey]);

  const locationRequest = useRef(0);
  const handleLocationSelect = useCallback(async (lat: number, lon: number, options?: { openDetails?: boolean }) => {
    const request = ++locationRequest.current;
    const named = loadPlaces().find(p=>designSiteIdFromLocation(p)===designSiteIdFromLocation({lat,lon}));
    setActivePlaceId(named?.id??null);setActivePlaceName(named?.name??null);
    setSelected({ lat, lon });
    setData(null);
    setSiteData(null);
    setWaterData(null);
    setLoading(true);
    setMapCapture(null);
    setReportPhotoAnalysis(undefined);
    setError('');
    if (options?.openDetails !== false) {
      setSheetOpen(true);
    }
    if (getSampleWorkspace() === 'rivier-uitsig' || isFictionalSampleLocation(lat, lon)) {
      // A fictional farm opens on its saved map without looking up or
      // attributing real terrain, soil or weather to the schematic town marker.
      setLoading(false);
      return;
    }

    // Check localStorage cache. MUST key at 5 dp (~1.1 m) to match designSiteIdFromLocation —
    // 2 dp (~1.1 km) made two different nearby sites collide on the same key, so the second
    // site loaded the first site's cached data (incl. its lat/lon) → satellite of the WRONG place.
    // v2: bump when the location-data shape gains a field (e.g. BRU zones) so already-analysed
    // sites refetch instead of serving a stale pre-field cache. Keep in sync with app/design/page.tsx.
    //
    // v4 (12 Aug): the biome now comes from SANBI's national vegetation map rather than a lat/lon
    // heuristic, and the response carries `biomeSource`. Shipping that without bumping this did
    // nothing at all for anyone who had already analysed their site: Ubhejane kept reading "Indian
    // Ocean Coastal Belt" off a cache written before the fix. Rory: "On the main app it still says
    // this." The rule above is the rule; a changed ANSWER counts as much as a new field, because a
    // farmer cannot tell the two apart and neither can this cache.
    // v5 (23 Sep): the biome fallback now uses the coldest monthly mean, so previously cached
    // Grassland answers for warm lowveld farms must be fetched again.
    // v7: bump for monthly-temperature coverage; legacy display arrays cannot prove supplied months.
    const cacheKey = `imbewu_loc_v7_${lat.toFixed(5)}_${lon.toFixed(5)}`;
    try {
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (designSiteIdFromLocation(parsed) === designSiteIdFromLocation({ lat, lon })
          && monthlyTemperatureStatus(parsed?.climate) === 'complete') {
          setData(withLocalRainfallSeason(parsed)); setLoading(false); return;
        }
      }
    } catch { /* ignore parse errors */ }

    setLoading(true);
    try {
      const res = await fetch(`/api/location-data?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, {
        headers: await paidApiHeaders(),
      });
      if (!res.ok) {
        if (request === locationRequest.current) setError(networkFailureMessage(t, { status: res.status }));
        return;
      }
      const json = await res.json();
      if (request !== locationRequest.current) return;
      if (designSiteIdFromLocation(json) !== designSiteIdFromLocation({ lat, lon })) throw Error(SITE_MISMATCH);
      setData(json);
      try { localStorage.setItem(cacheKey, JSON.stringify(json)); } catch { /* quota exceeded */ }
    } catch (err: unknown) {
      if (request === locationRequest.current) setError(err instanceof Error && err.message === SITE_MISMATCH ? err.message : networkFailureMessage(t));
    } finally {
      if (request === locationRequest.current) setLoading(false);
    }
  }, []);

  const handleJumpTo = useCallback((lat: number, lon: number) => {
    setJumpTo({ lat, lon });
    handleLocationSelect(lat, lon);
  }, [handleLocationSelect]);

  // Deep link: /farmer?site=<placeId> (from the home "Continue" card). Load that saved
  // site's report immediately (correct regardless of map state), then fly the camera once
  // the dynamically-imported Map has had a beat to mount. One-shot per navigation.
  const siteParamHandled = useRef('');
  useEffect(() => {
    if (authLoading && !isSampleMode()) return;
    const siteId = searchParams.get('site');
    if (!siteId || siteParamHandled.current === siteId) return;
    siteParamHandled.current = siteId;
    const p = loadPlaces().find((pl) => pl.id === siteId);
    if (!p) { setError(t('savedSiteUnavailable')); return; }
    handlePlaceSelect({ name: p.name, id: p.id });
    handleLocationSelect(p.lat, p.lon);
    const jumpTimer = setTimeout(() => setJumpTo({ lat: p.lat, lon: p.lon }), 800);
    return () => clearTimeout(jumpTimer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey, authLoading]);

  const handleOpenReport = useCallback((photoAnalysis?: string) => {
    withReportChunk(() => {
      setSavedReportView(null);
      setReportPhotoAnalysis(photoAnalysis);
      setShowReport(true);
    });
  }, [withReportChunk]);

  // A report request may finish after another map tap. Open only the selected site's data,
  // and do it once so closing the report does not immediately reopen it.
  const reportIntentOpened = useRef('');
  useEffect(() => {
    if (!reportSiteFlow || !data || !selected || loading || reportIntentOpened.current === searchKey) return;
    if (designSiteIdFromLocation(data) !== designSiteIdFromLocation(selected)) return;
    const requested = searchParams.get('site');
    if (requested) {
      const place = loadPlaces().find(p => p.id === requested);
      if (!place || designSiteIdFromLocation(place) !== designSiteIdFromLocation(data)) return;
    }
    reportIntentOpened.current = searchKey;
    handleOpenReport();
  }, [reportSiteFlow, data, selected, loading, searchKey, handleOpenReport]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── "+ Add" catalog (spec §2.3) ──
  // The tools-panel row and any other door dispatch 'imbewu-open-add'; we host the sheet.
  useEffect(() => {
    const open = () => setAddOpen(true);
    window.addEventListener('imbewu-open-add', open);
    return () => window.removeEventListener('imbewu-open-add', open);
  }, []);

  // The map executes what it owns (boundary / water body via 'imbewu-arm-draw';
  // tree / tank / tap via 'imbewu-arm-element'); everything else hands off to the Studio
  // pre-armed with ?add=<id>. Always close the sheet first — draw modes need it gone.
  const handleAddPick = useCallback((action: AddAction) => {
    setAddOpen(false);
    const id = action.id;
    if (id === 'boundary') {
      window.dispatchEvent(new CustomEvent('imbewu-arm-draw', { detail: 'site' }));
    } else if (id === 'water_body') {
      window.dispatchEvent(new CustomEvent('imbewu-arm-draw', { detail: 'water' }));
    } else if (MAP_ELEMENT_FOR[id]) {
      window.dispatchEvent(new CustomEvent('imbewu-arm-element', { detail: MAP_ELEMENT_FOR[id] }));
    } else {
      router.push(selected
        ? `/design?lat=${selected.lat.toFixed(5)}&lon=${selected.lon.toFixed(5)}&add=${id}`
        : `/design?add=${id}`);
    }
  }, [selected, router]);

  // Studio → map handoff: /farmer?arm=site|water (boundary/water rows tapped in the Studio)
  // arm the reticle here. One-shot (mirrors the ?site= pattern above); 800 ms lets the
  // dynamically-imported Map mount before we fire the event.
  const armParamHandled = useRef(false);
  useEffect(() => {
    if (armParamHandled.current) return;
    const arm = searchParams.get('arm');
    if (arm !== 'site' && arm !== 'water') return;
    armParamHandled.current = true;
    const timer = setTimeout(() => window.dispatchEvent(new CustomEvent('imbewu-arm-draw', { detail: arm })), 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  // Deep link: /farmer?openSurvey=1 (home "Your farm plan" → "Do the site survey"). The
  // REAL SiteSurveySheet only opens from inside DataPanel, so we raise a prop flag it
  // consumes. That sheet is gated on an active place, so if nothing is pinned yet we first
  // load the farmer's main site (same machinery as ?site=), then flag the open. One-shot.
  const openSurveyHandled = useRef(false);
  useEffect(() => {
    if (openSurveyHandled.current) return;
    if (searchParams.get('openSurvey') !== '1') return;
    openSurveyHandled.current = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (!selected) {
      const main = resolveMainSite(loadPlaces());
      if (main) {
        handlePlaceSelect({ name: main.name, id: main.id });
        handleLocationSelect(main.lat, main.lon);
        timer = setTimeout(() => setJumpTo({ lat: main.lat, lon: main.lon }), 800);
      } else {
        // No saved site to survey yet — used to set openSurvey anyway, which DataPanel
        // silently ignores without an activePlaceId, so the "Garden Survey" menu tap did
        // nothing at all. Tell the farmer what to do instead.
        appConfirm({
          title: lang === 'zu'
            ? `${t('openSurveyNoSiteTitleZuDraft')} — ${translate('zu', 'designStudioZuluDraftBadge')} / unreviewed isiZulu draft. English: ${translate('en', 'openSurveyNoSiteTitle')}`
            : t('openSurveyNoSiteTitle'),
          message: lang === 'zu'
            ? `${t('openSurveyNoSiteMessageZuDraft')}\n\nUnreviewed isiZulu draft. English source: ${translate('en', 'openSurveyNoSiteMessage')}`
            : t('openSurveyNoSiteMessage'),
          confirmLabel: lang === 'zu' ? t('openSurveyNoSiteConfirmZuDraft') : t('openSurveyNoSiteConfirm'),
        });
        return undefined;
      }
    }
    setOpenSurvey(true);
    return () => { if (timer) clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchKey]);

  // Remember the analysed site so the global chat assistant is site-aware everywhere.
  // Skipped in sample mode — the demo site must never overwrite the real farmer's
  // actual last-visited site once they exit sample mode.
  useEffect(() => {
    if (data && !isSampleMode()) setLastSite({ locationData: data, siteData, waterData });
  }, [data, siteData, waterData]);

  // Auth guard — redirect to login when backend is configured and no user is signed in.
  // Thread the current path + query through ?from= so login can send the farmer back
  // to the exact map/panel they were trying to reach instead of dropping them at /home.
  // Sample mode bypasses this entirely — an NGO evaluator isn't signed in.
  useEffect(() => {
    if (!authLoading && !user && isBackendConfigured() && !isSampleMode()) {
      const qs = searchParams.toString();
      const currentPathAndQuery = qs ? `${pathname}?${qs}` : pathname;
      router.replace(`/login?from=${encodeURIComponent(currentPathAndQuery)}`);
    }
  }, [user, authLoading, router, pathname, searchParams]);

  // Sample mode: auto-load the chosen demo site so the evaluator lands
  // straight on a populated map instead of an empty "tap to survey" state.
  //
  // Automatic sample map loading initializes location data but does not itself
  // request the Details bottom sheet to open.
  //
  // The camera move is NOT optional. Selecting the site loads its data but
  // leaves the map wherever it was — zoom 5.2, the whole of South Africa — so
  // the flagship screen opened on Botswana and Lesotho with the farm an
  // invisible speck. Same setJumpTo-after-a-beat pattern the saved-place and
  // main-site paths above use; the delay lets the map finish mounting before
  // it is told to fly.
  useEffect(() => {
    const site = getSampleMapSite();
    if (site && !selected && !searchParams.get('site') && !reportSiteFlow) {
      handleLocationSelect(site.lat, site.lon, { openDetails: false });
      const t = setTimeout(() => setJumpTo({ lat: site.lat, lon: site.lon }), 800);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Close sheet on Escape key

  // Tell the global chrome (Lima's launcher, mounted in the root layout at z-60) that a sheet is
  // covering the screen, so it stops floating on top of the rows a farmer is trying to press.
  // See lib/overlay-signal.ts — same idea as the map's existing `imbewu-drawing` broadcast.
  useEffect(() => {
    announceOverlay(sheetOpen || addOpen);
    return () => announceOverlay(false);
  }, [sheetOpen, addOpen]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSheetOpen(false); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // When boundary/water drawing starts, collapse the bottom sheet so the crosshair and
  // the lower part of the map aren't hidden behind the 70vh panel.
  useEffect(() => { if (drawing) setSheetOpen(false); }, [drawing]);

  // Load org team members when authenticated
  useEffect(() => {
    let cancelled = false;
    async function load() {
      setPeopleLoading(true);
      setPeopleError(false);
      try {
        const [team, me] = await Promise.all([listOrgPeople(), getMyProfile()]);
        if (!cancelled) {
          setPeople(team);
          setMyProfile(me);
        }
      } catch {
        if (!cancelled) {
          setPeople([]);
          setMyProfile(null);
          setPeopleError(true);
        }
      } finally {
        if (!cancelled) setPeopleLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const peopleMarkers: PeopleMarker[] = people
    .filter(p => p.showOnMap && p.mapLat != null && p.mapLon != null)
    .map(p => ({
      id: p.id,
      lat: p.mapLat!,
      lon: p.mapLon!,
      name: p.full_name ?? 'Unknown',
      role: p.role,
      photoUrl: p.photo_url,
    }));

  // Render nothing while auth resolves (or while redirecting to /login) —
  // except in sample mode, where there's no real user to wait for.
  if (getSampleWorkspace() === 'rivier-uitsig') return null; // Hydration may mount this before the sample redirect.
  if (isBackendConfigured() && (authLoading || !user) && !isSampleMode()) return null;

  return (
    <>
      <ThemePanel open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {showReport && (data || savedReportView) && (
        <ReportView
          locationData={data ?? savedReportView!.location}
          photoAnalysis={reportPhotoAnalysis}
          siteData={siteData ?? undefined}
          waterData={waterData ?? undefined}
          savedPlaces={loadPlaces()}
          mapCapture={mapCapture}
          appLang={lang}
          activePlaceId={activePlaceId ?? undefined}
          savedReport={savedReportView ?? undefined}
          onClose={() => { setShowReport(false); setSavedReportView(null); if (reportSiteFlow) router.push('/reports'); }}
        />
      )}

      <div className="flex flex-col" style={{ height: '100dvh', background: 'var(--bg-0)' }}>

        {/* ── Header ────────────────────────────── */}
        {/* Heights/sizes scale down on wide screens — phone px must not be reused
            on desktop (handoff §0). Mobile keeps the comfortable 60px bar. */}
        <header
          // w21-02: the gap stays 8px until lg; at md the 12px gap pushed the isiZulu bar 7px past a 768px viewport.
          className="flex-shrink-0 flex items-center px-3 md:px-5 gap-2 lg:gap-3 overflow-hidden"
          style={{
            height: 60,
            background: 'var(--bg-1)',
            borderBottom: '1px solid var(--border)',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {/* Hamburger — visible on all screens */}
          <MenuButton /><BackButton fallback="/home" />

          <BrandLogo />
          <h1 className="sr-only">{t('tabMap')}</h1>

          <div className="w-px h-5 flex-shrink-0 hidden md:block" style={{ background: 'var(--border)', opacity: 0.5 }} />
          <span className="hidden 2xl:block font-sans whitespace-nowrap" style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('tagline')}</span>
          {/* TabBar steps aside at lg+ (hideAtDesktop below), so the four destinations move up here. */}
          <DesktopPrimaryNav />
          <div className="flex-1" />

          <span className="flex-shrink-0"><LessonLink id="map:overview" label={lang === 'zu' ? 'Funda' : 'Learn'} /></span>

          {/* ONE design door — Design Studio (canonical /design surface; Zones + the AI suggest
              live here). Now visible ON MOBILE too: farmers on phones could not find the zones
              because this was desktop-only. The older Konva canvas at /facilitator (still hosts
              the AI producer) stays reachable via the burger menu; role switcher stays desktop-only. */}
          {/* Historical 390px phone evidence showed this action clipped past the viewport edge in sample mode. */}
          <Link
            href={selected ? `/design?lat=${selected.lat.toFixed(5)}&lon=${selected.lon.toFixed(5)}` : '/design'}
            aria-label={t('designStudioLabel')}
            title={t('designStudioLabel')}
            className="flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-full font-sans font-bold transition-all min-w-[44px] min-h-[44px] md:min-w-0 md:min-h-0 shrink md:shrink-0"
            style={{ fontSize: 15, background: 'rgba(31,77,43,0.08)', border: '1px solid rgba(31,77,43,0.3)', color: 'var(--color-forest-800)' }}
          >
            <Palette size={15} aria-hidden className="flex-shrink-0" />
            {/* zu-04: this pill used to grow a second English line here whenever lang === 'zu'
                ('Isitudiyo Sokuklama' / 'Uhlaka olungakabuyekezwa · English: Design Studio'),
                turning a one-line nav pill into two. The draft disclosure now lives once, under
                the header, in the shared <LanguageDraftNote /> (see DataPanel.tsx) — this pill is
                just its label, in either language. */}
            <span className="min-w-0 truncate md:overflow-visible md:text-clip md:whitespace-normal">{t('designStudioLabel')}</span>
          </Link>
          {buildInfo?.sha && (
            <div
              title={`Build source: ${buildInfo.source ?? 'unknown'}${buildInfo.branch ? ` · branch ${buildInfo.branch}` : ''}`}
              className="hidden items-center flex-shrink-0 rounded-full border px-2.5 py-1 font-sans"
              style={{
                minHeight: 30,
                borderColor: 'rgba(31,77,43,0.2)',
                background: 'rgba(31,77,43,0.04)',
                color: 'var(--color-forest-800)',
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: 0.2,
                whiteSpace: 'nowrap',
              }}
            >
              Build {buildInfo.sha}
            </div>
          )}
          {/* The five-role switcher (~570px) used to sit here from md up. With Learn, Design studio,
              language, account and Settings beside it, the bar was ~1,590px of content in a 1,280px
              header, so Settings was clipped off the right edge at every laptop width. It already
              lives in the burger drawer (NavDrawer renders the inMenu switcher), so the header
              keeps the four primary destinations instead. */}
          {/* xl+ only: from md to lg these two pushed Settings off the bar (768px) and clipped the
              primary links (1024px). The language picker is the first section of the
              Appearance panel behind Settings (ThemePanel), and My account is in the burger drawer. */}
          <div className="hidden xl:block"><LangSwitcher /></div>
          <div className="hidden xl:block"><AccountButton /></div>

          <button
            onClick={() => setSettingsOpen(true)}
            aria-label={lang === 'zu' ? 'Izilungiselelo zokubukeka' : 'Appearance settings'}
            title={lang === 'zu' ? 'Ukubukeka' : 'Appearance'}
            className="hidden md:flex flex-shrink-0 items-center justify-center rounded-lg transition-all"
            style={{
              width: 40, height: 40,
              background: 'color-mix(in srgb, var(--border) 35%, transparent)',
              border: '1px solid var(--border)',
              color: 'var(--text-secondary)',
              cursor: 'pointer',
            }}
          >
            <Settings size={18} />
          </button>
        </header>

        {/* w19-02: the error used to be a flex-shrink-0 chip inside the overflow-hidden header,
            clipped and pushing Settings off-screen. A full-width banner under the header instead. */}
        {error && (
          <div role="alert" className="flex items-start gap-2 px-3 md:px-5 py-2 font-sans"
               style={{ background: 'var(--bg-2)', color: 'var(--text-primary)', borderBottom: '1px solid var(--border)', fontSize: 14 }}>
            <AlertTriangle size={16} aria-hidden className="flex-shrink-0 mt-0.5" /> <span>{error}</span>
          </div>
        )}

        {reportSiteFlow && !showReport && <div style={{padding:'12px 20px',background:'var(--bg-1)',borderBottom:'1px solid var(--border)',fontSize:14}}>
          <strong>{searchParams.get('reportSite') === 'new' ? (lang === 'zu' ? 'Khetha indawo yombiko wakho' : 'Choose a site for your report') : (lang === 'zu' ? 'Kuvulwa umbiko wendawo yakho' : 'Opening your site report')}</strong>
          <p style={{margin:'6px 0'}}>{loading ? (lang === 'zu' ? 'Kulayishwa izimo zendawo ekhethiwe…' : 'Loading the selected site’s conditions…') : (lang === 'zu' ? 'Sesha indawo noma thepha kuyo emephini. Umbiko wokuhlaziywa kwendawo uzovuleka uma isilungile.' : 'Search for a place or tap its position on the map. Its Site Analysis Report will open when the site is ready.')}</p>
          {error && <p role="alert">{error}</p>}
          <Link href="/reports" style={{display:'inline-flex',alignItems:'center',minHeight:44,fontWeight:600}}>{lang === 'zu' ? 'Buyela ezindaweni ezilondoloziwe' : 'Back to saved sites'}</Link>
        </div>}

        {/* ── Main ──────────────────────────────── */}
        {/*
          Wide / landscape (lg+, ≥1024 incl. landscape iPad): side-by-side — map
            flex-1 + a persistent 390px panel column.
          Phone & portrait tablet (<1024): map fills the width; DataPanel is a
            bottom-sheet overlay reached via the "Details" button.
          (A single 768px split used to drop portrait iPads into a cramped side
           panel — handoff frame 26 "priority #2".)
        */}
        <div className="flex-1 flex overflow-hidden relative">

          {/* Map — always full height; on desktop it shares width with panel.
              Behind the crash guard: after repeated memory kills the map is the thing this page
              can do without, so a looping load holds it back behind a tap instead of mounting it
              into the same death. Rendered only after mount (mapHeld starts false), so the server
              and the first client paint agree. */}
          <div className="flex-1 relative min-w-0">
            {mapHeld ? (
              <div className="w-full h-full overflow-y-auto" role="region" aria-label={translate('en', 'mapHeldTitle')} tabIndex={0}
                style={{ background: 'var(--bg-2)' }}>
                <div className="min-h-full flex flex-col items-center justify-center gap-3 px-8 pt-6 pb-28 text-center">
                  <AlertTriangle size={22} style={{ color: 'var(--gold)' }} />
                  <div className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>
                    {t('mapHeldTitle')}
                  </div>
                  {recoveryDraft && <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                    {translate('en', 'mapHeldTitle')}
                  </div>}
                  {recoveryDraft && <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 420 }}>
                    {recoveryDraftNotice}
                  </div>}
                  <div className="font-sans" style={{ fontSize: 13, color: 'var(--text-secondary)', maxWidth: 420 }}>
                    {t('mapHeldBody')}
                  </div>
                  {recoveryDraft && <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-secondary)', maxWidth: 420 }}>
                    English source: {translate('en', 'mapHeldBody')}
                  </div>}
                  <button
                    onClick={() => exitPageCrashGuard(mapGuard.key)}
                    className="mt-1 px-4 py-2.5 rounded-full font-display font-semibold active:scale-95 transition-all"
                    style={{ background: 'linear-gradient(135deg, #1F4D2B, #2D6B3C)', color: '#fff', fontSize: 14, border: 'none', cursor: 'pointer' }}>
                    {t('mapHeldLoad')}{recoveryDraft && <> · {translate('en', 'mapHeldLoad')}</>}
                  </button>
                </div>
              </div>
            ) : (
            <PermaMap
              traceRivier={traceRivier}
              onLocationSelect={traceRivier ? (lat, lon) => handleLocationSelect(lat, lon, { openDetails: false }) : handleLocationSelect}
              onMapReady={() => setMapReady(true)}
              selectedLocation={selected}
              guided={guidedMode && !selected && !traceRivier}
              loading={loading}
              onMapCapture={setMapCapture}
              onSiteDrawn={setSiteData}
              onWaterDrawn={setWaterData}
              onCaptureClick={() => setForcedTab('Photos')}
              jumpTo={jumpTo}
              onJumpComplete={() => setJumpTo(null)}
              onDrawingChange={setDrawing}
              locationData={data}
              onPlaceSelect={handlePlaceSelect}
              activePlaceId={activePlaceId}
              people={peopleMarkers}
              showPeople={showPeople}
              onTogglePeople={() => setShowPeople(v => !v)}
            />
            )}

            {/* ── Desktop "+ Add" pill ── */}
            {/* On lg+ there is no TabBar overlap, so anchor the Add door to the map
                container, bottom-left (mirrors the mobile pill). Hidden while drawing. */}
            <button
              onClick={() => setAddOpen(true)}
              className="hidden lg:flex absolute left-4 bottom-14 z-20 items-center gap-2 px-4 py-2.5 rounded-full font-display font-semibold transition-all active:scale-95"
              style={{
                background: 'linear-gradient(135deg, #1F4D2B, #2D6B3C)',
                border: '1px solid rgba(31,77,43,0.6)',
                color: '#fff', fontSize: 14,
                boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
                opacity: drawing ? 0 : 1,
                pointerEvents: drawing ? 'none' : 'auto',
              }}
              aria-label={t('addButton')}
            >
              <Plus size={16} /> {t('addButton')}
            </button>
          </div>

          {/* ── Drag handle to resize the side panel ── */}
          <div
            onPointerDown={startPanelResize}
            className="hidden lg:flex items-center justify-center flex-shrink-0 group"
            title="Drag to resize the panel"
            style={{ width: 8, cursor: 'col-resize', background: 'var(--bg-1)', borderLeft: '1px solid var(--border)' }}
          >
            <div style={{ width: 3, height: 36, borderRadius: 3, background: 'rgba(92,80,64,0.25)' }} className="group-hover:bg-stone-400 transition-colors" />
          </div>

          {/* ── Desktop side panel (md+) ── */}
          <div
            className="hidden lg:flex flex-shrink-0 overflow-hidden flex-col"
            style={{ width: panelWidth, background: 'var(--bg-1)', borderLeft: '1px solid var(--border)' }}
          >
            <DataPanel
              surveyViewport="desktop"
              data={data}
              loading={loading}
              coords={selected}
              mapCapture={mapCapture}
              siteData={siteData}
              waterData={waterData}
              forcedTab={forcedTab}
              onTabChange={() => setForcedTab(null)}
              onOpenReport={handleOpenReport}
              onViewReport={handleViewReport}
              onJumpTo={handleJumpTo}
              appLang={lang}
              activePlaceId={activePlaceId ?? undefined}
              placeName={activePlaceName}
              people={people}
              peopleLoading={peopleLoading}
              peopleError={peopleError}
              currentUserId={myProfile?.id}
              onOpenProfile={() => setProfileSheetOpen(true)}
              initialChatQuery={initialChatQuery}
              initialChatPhoto={initialChatPhoto}
              onChatDeepLinkConsumed={() => { setInitialChatQuery(null); setInitialChatPhoto(false); }}
              openSurvey={openSurvey}
              onSurveyOpened={() => setOpenSurvey(false)}
            />
          </div>

          {/* ── Mobile: floating "+ Add" pill (bottom-LEFT, mirrors Details) ── */}
          {/* The headline discoverability door. Hidden when the sheet is open, while
              drawing, or while the Add sheet itself is up. LimaBar is not mounted on
              /farmer, so bottom-left is free. */}
          <button
            className="lg:hidden fixed left-4 z-30 flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-display font-semibold shadow-lg transition-all"
            style={{
              bottom: 'calc(60px + env(safe-area-inset-bottom, 0px) + 36px)',
              background: 'linear-gradient(135deg, #1F4D2B, #2D6B3C)',
              border: '1px solid rgba(31,77,43,0.6)',
              color: '#fff',
              boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
              backdropFilter: 'blur(10px)',
              opacity: sheetOpen || drawing || addOpen ? 0 : 1,
              pointerEvents: sheetOpen || drawing || addOpen ? 'none' : 'auto',
            }}
            onClick={() => setAddOpen(true)}
            aria-label={t('addButton')}
          >
            <Plus size={16} />
            {t('addButton')}
          </button>

          {/* ── Mobile: floating "Details" toggle button ── */}
          {/* Visible only below md, hidden when sheet is open or while drawing a boundary */}
          <button
            className="lg:hidden fixed right-4 z-30 flex items-center gap-2 px-4 py-2.5 rounded-full text-sm font-display font-semibold shadow-lg transition-all"
            style={{
              bottom: 'calc(60px + env(safe-area-inset-bottom, 0px) + 36px)',
              background: sheetOpen
                ? 'rgba(31,77,43,0.9)'
                : 'linear-gradient(135deg, #1F4D2B, #2D6B3C)',
              border: '1px solid rgba(31,77,43,0.6)',
              color: '#fff',
              boxShadow: '0 4px 20px rgba(0,0,0,0.5)',
              backdropFilter: 'blur(10px)',
              // hide when sheet open (drag-handle closes) or while the draw action bar is up
              opacity: sheetOpen || drawing ? 0 : 1,
              pointerEvents: sheetOpen || drawing ? 'none' : 'auto',
              transform: sheetOpen ? 'translateY(8px)' : 'translateY(0)',
            }}
            onClick={() => setSheetOpen(true)}
            aria-label={t('openDetailsPanelAriaLabel')}
          >
            <ChevronUp size={16} />
            {(data || loading) ? t('resultsButton') : t('detailsButton')}
            {loading && <span className="animate-spin inline-block text-xs">...</span>}
          </button>

          {/* ── Mobile: bottom sheet overlay ── */}
          {/* Scrim — tap to close */}
          {sheetOpen && (
            <div
              className="lg:hidden fixed inset-0 z-20"
              style={{ background: 'rgba(0,0,0,0.35)', backdropFilter: 'blur(2px)' }}
              onClick={() => setSheetOpen(false)}
              aria-hidden="true"
            />
          )}

          <div
            className="lg:hidden fixed left-0 right-0 z-30 flex flex-col overflow-hidden"
            style={{
              bottom: 'calc(60px + env(safe-area-inset-bottom, 0px))',
              height: sheetOpen ? '85dvh' : 0,
              maxHeight: '90dvh',
              background: 'var(--bg-0)',
              borderTop: '1px solid var(--border)',
              borderRadius: '20px 20px 0 0',
              boxShadow: '0 -4px 24px rgba(32,25,15,0.12)',
              // While a finger is on the grabber the sheet tracks it with no transition, so it
              // feels attached rather than laggy; on release the transition comes back and it
              // either springs home or finishes closing.
              transform: sheetDrag.dragY ? `translateY(${sheetDrag.dragY}px)` : undefined,
              transition: sheetDrag.dragging
                ? 'none'
                : 'height 0.32s cubic-bezier(0.32, 0.72, 0, 1), transform 0.22s cubic-bezier(0.32, 0.72, 0, 1)',
              willChange: 'height, transform',
            }}
          >
            {/* Drag handle / close bar */}
            <button
              {...sheetDrag.handlers}
              className="flex-shrink-0 flex flex-col items-center justify-center gap-1 py-3 w-full"
              // touch-action:none so the browser hands us the vertical gesture instead of
              // treating it as a page scroll — without it the drag never reaches React.
              style={{ cursor: 'grab', background: 'transparent', border: 'none', touchAction: 'none' }}
              data-sheet-grabber=""
              aria-label={t('closeDetailsPanelAriaLabel')}
            >
              <div
                className="rounded-full"
                style={{ width: 40, height: 4, background: 'var(--border)', opacity: 0.7 }}
              />
              <span className="text-xs font-sans" style={{ color: 'var(--text-muted)', letterSpacing: '0.05em' }}>
                {/* No extra opacity: at 0.6 the hint fell to 2.7:1 on the dark sheet. */}
                {t('tapToClose')}
              </span>
            </button>

            {/* Panel content — scrolls inside the sheet */}
            <div className="flex-1 overflow-hidden flex flex-col min-h-0">
              <DataPanel
                surveyViewport="mobile"
                data={data}
                loading={loading}
                coords={selected}
                mapCapture={mapCapture}
                siteData={siteData}
                waterData={waterData}
                forcedTab={forcedTab}
                onTabChange={() => setForcedTab(null)}
                onOpenReport={handleOpenReport}
                onViewReport={handleViewReport}
                onJumpTo={handleJumpTo}
                appLang={lang}
                activePlaceId={activePlaceId ?? undefined}
                placeName={activePlaceName}
                people={people}
                peopleLoading={peopleLoading}
                peopleError={peopleError}
                currentUserId={myProfile?.id}
                onOpenProfile={() => setProfileSheetOpen(true)}
                initialChatQuery={initialChatQuery}
                initialChatPhoto={initialChatPhoto}
                onChatDeepLinkConsumed={() => { setInitialChatQuery(null); setInitialChatPhoto(false); }}
                openSurvey={openSurvey}
                onSurveyOpened={() => setOpenSurvey(false)}
              />
            </div>
          </div>
        </div>

        <TabBar hideAtDesktop />
      </div>

      <ProfileSheet
        open={profileSheetOpen}
        onClose={() => setProfileSheetOpen(false)}
        profile={myProfile}
        mapCenter={selected ? { lat: selected.lat, lon: selected.lon } : undefined}
        onSaved={(updated) => setMyProfile(updated)}
      />

      <AddSheet
        open={addOpen}
        surface="map"
        onClose={() => setAddOpen(false)}
        onPick={handleAddPick}
        simple={simple}
      />
    </>
  );
}
