'use client';

// Design Studio — phone-first page where a farmer places elements at true real-world
// scale, draws zone polygons/lines, is guided by an AI advisor, and ends with a strict
// AI "glossy" render of exactly what they built. NEW file only — does not modify any
// existing route or component.

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react';
import Link from 'next/link';
import { REVIEW_PREFIX } from '@/lib/garden-options';
import AppHeader from '@/components/layout/AppHeader';
import FieldBlocksPanel from '@/components/design/FieldBlocksPanel';
import FieldLayoutImportPanel from '@/components/design/FieldLayoutImportPanel';
import { configureFieldBlock, reconcileFieldBlockEdit } from '@/lib/bed-block';
import { deliverFieldLayoutExport } from '@/lib/field-layout-delivery';
import { readFieldLayoutImportFile, beginFieldLayoutImportAppend, discardFieldLayoutImport } from '@/lib/field-layout-import-delivery';
import { readFieldBlockAllocations, fieldBlockAllocatedIds, assertFieldBlockAllocationsCurrent,
  assertFieldBlockLayoutReadable, fieldBlockSourceKey } from '@/lib/field-block-allocations';
import { getSampleWorkspace, isFictionalSampleLocation, isSampleMode } from '@/lib/sample-mode';
import { useSampleWorkspace } from '@/lib/use-role-navigation';
import { analysisView, type AnalysisView } from '@/lib/analysis-layers';
import { useSearchParams } from 'next/navigation';
import { useLiveStudio, type LiveCanvas } from '@/lib/use-live-studio';
import type { Position } from 'geojson';
import MapNotes from '@/components/design/MapNotes';
import type { SketchCanvasControls } from '@/components/design/SketchOverlay';
import { readMapSketchNotes } from '@/lib/map-sketch';
import { frameKey as sketchFrameKey } from '@/lib/studio-photo-history';
import { Pencil, ArrowLeft, ArrowRight, MapPin, ChevronUp, ChevronDown, ChevronLeft, ChevronRight, Lightbulb, Image as ImageIcon, Sprout, X, Printer, Lock, AlertTriangle, Droplets } from 'lucide-react';
import { CRASH_LOOP_SETTLE_MS, designSafeMode, exitSafeMode, lastCrashPhase, markPageSettled, noteCrashPhase } from '@/lib/crash-loop';
import { clearPulseCookie } from '@/lib/server-rescue';
import { loadPlaces, type SavedPlace } from '@/lib/saved-places';
import { useAppConfirm } from '@/components/AppConfirm';
import { translatedDesignStepLabel } from '@/lib/design-studio-i18n';

import type { LocationData } from '@/lib/types';
import type { SectorSite } from '@/lib/sector';
import { resolveRegion } from '@/lib/regional-wind';
import { regionalPrevailingPick, type LocalWindObservation } from '@/lib/local-wind';
import {
  designSiteIdFromLocation,
  loadDesignStudioState,
  mergeFarmShapesIntoDesignState,
  type DesignLayer,
} from '@/lib/design-studio';
import { readLocalFarmShapes, MAP_STATE_EVENT } from '@/lib/map-sync';
import { createVersionSaver, versionEditUrl, type VersionSaver, type VersionSaveStatus } from '@/lib/studio-version-edit';
import { pickWinner, pushDesignCanvas, reconcileDesignCanvas, subscribeDesignCanvasLive } from '@/lib/design-canvas-sync';
import { useAuth } from '@/lib/auth';
import { registeredBaseId } from '@/lib/assistant-registration';
import { advisorRegionPresentation, observeDesignAdvisorLayout, type AdvisorVisibleRegion } from '@/lib/design-advisor-layout';
import { paidApiHeaders } from '@/lib/api-client-auth';
import { monthlyTemperatureStatus } from '@/lib/climate-temperature';
import { withLocalRainfallSeason } from '@/lib/rainfall-season';
import {
  computeCanvasFrame,
  savedFrameSource,
  buildSatelliteUrl,
  contentCountOf,
  fetchImageAsDataUrl,
  loadCanvasState,
  projectorForFrame,
  saveCanvasNavigation,
  preserveCanvasNavigation,
  reconcileCanvasHistory,
  saveCanvasState,
  CanvasSaveError,
  migrateStateToFrame,
  newId,
  normaliseRotation,
  groundFeatureLayer,
  DESIGN_CANVAS_CHANGED_EVENT,
  type CanvasFrame,
  type DesignCanvasState,
  type ElementStatus,
  type GroundFeatureKind,
  type PlacedItem,
  type WizardStep,
  type ZoneShape,
  scaledMPerPx,
  zoneOfSelection,
  MIN_SCALE_FACTOR,
  MAX_SCALE_FACTOR,
  clampBaseNudge,
  clampBaseOpacity,
  clampBaseRotation,
  clampBaseScale,
  customBaseMPerPx,
  basePhotoControls,
  activeBaseMPerPx,
  designBaseMode,
  setDesignBaseMode,
  bakeBaseAlignment,
  MAX_BASE_ROTATION,
  MIN_BASE_SCALE,
  MAX_BASE_SCALE,
  DEFAULT_AREA_FILL,
  normaliseAreaFill,
  parseSwaleWidthM,
  type AreaFillStyle,
} from '@/lib/design-canvas';
import { type BaseAlignment } from '@/lib/base-photo-align';
import ChromeHandle from '@/components/design/ChromeHandle';
import {
  BOTTOM_STOPS, TOP_STOPS, CHROME_PREF_KEY, bottomVisibility, topVisibility,
  persistableChrome, restoreStop, DISMISSED_KEY, restoreDismissed,
  type BottomStop, type TopStop, type ChromePref, type DismissibleBand,
} from '@/lib/design-chrome';
import { layoutBedBlock, normaliseBedBlockSpec, MIN_BED_COUNT, MAX_BED_COUNT, type BedBlockPlacement, type BedBlockSpec } from '@/lib/bed-block';
import { dripLinesForBeds, bedDripSummary } from '@/lib/bed-drip';
import { BED_DEF_IDS } from '@/lib/design-beds-bridge';
import { tidyOutline, tidyOutlineSummary, type TidyOutlineResult } from '@/lib/tidy-outline';
import { squareUp, squareUpSummary, type SquareUpResult } from '@/lib/square-up';
import { type SnapRingKind } from '@/lib/snap-edges';
import {
  snapSelectedRings,
  snapSelectedRingsSummary,
  type BulkSnapResult,
  type BulkSnapRing,
} from '@/lib/bulk-snap-edges';
import {
  alignAndDistribute,
  alignAndDistributeSummary,
  type AlignInputItem,
  type AlignItemsResult,
} from '@/lib/align-items';
import { DESIGN_LAYER_KEYS, ELEMENT_CATALOG, ELEMENTS_BY_ID, GROUND_FEATURES, ZONE_DEFS, canBeOval, canTurn, plantingColdMinimum, type DesignLayerKey, type DesignLayerState, type ElementCategory } from '@/lib/design-elements';
import {
  layerElementChildren,
  layerElementKeyForItem,
  layerElementKeyForLine,
  layerElementKeyForZone,
  itemLayerKeys,
  lineLayerKeys,
  plantingSublayerForElement,
  plantingSublayerForLine,
  plantingSublayerForZone,
  waterInfrastructureForElement,
  waterInfrastructureForLine,
  selectableIdsForLayer,
  selectableIdsForLayerChild,
  type LayerElementVisibilityKey,
} from '@/lib/design-layer-membership';
import { biomeKeyForName } from '@/lib/biome';
import { loadSiteElements, type SiteElementType } from '@/lib/site-elements';
import type { LineShape } from '@/lib/design-canvas';
import { suggestZones } from '@/lib/design-suggest';
import { resolveBaseLayers, type MapRefLayers } from '@/lib/base-layers';
import { ESRI_PROVIDER, fetchStudioBasemap, providerOfCredit, satelliteProvider } from '@/lib/basemap-imagery';
import { NO_SHIFT, SATELLITE_NAME, SATELLITE_SHIFT_STEP_M, clampShift, describeShift, savedShift, shiftChecked, shiftPixels, shiftedFrame, type SatelliteShifts } from '@/lib/satellite-shift';
import DesignCanvas, { type TracedLayer } from '@/components/design/DesignCanvas';
import { datedBaseMap } from '@/lib/design-versions';
import { historicalBaseView } from '@/lib/design-canvas';
import type { SavedVersionSelection } from '@/components/design/SavedVersionCanvas';
import SavedVersionAccess from '@/components/design/SavedVersionAccess';
import DesignPalette, {
  type PlantingSublayerVisibility,
  type WaterInfrastructureVisibility,
} from '@/components/design/DesignPalette';
import DesignWizard, { STEP_ORDER, STEP_LABELS } from '@/components/design/DesignWizard';
import CardsStepper from '@/components/design/CardsStepper';
import { uiVersion, DEFAULT_UI_VERSION, UI_VERSION_EVENT } from '@/lib/ui-version';
import { STUDIO_AREA_FOR, type AddActionId } from '@/lib/add-actions';
import type { GlossyLayerFilter } from '@/components/design/DesignGlossy';

type LayerChildSelectionKey = Parameters<typeof selectableIdsForLayerChild>[2];
// StepGuide, DesignAdvisor and BasePhotoImport are lazy — see the studioPart wrappers at the
// bottom of this file. They are the bundle-diet counterpart of DesignGlossyLazy/DesignPrintLazy:
// none of the three is needed to SHOW the farmer their design, and BasePhotoImport alone drags
// firebase/storage into what used to be the startup chunk.
import type { SubStepArm } from '@/lib/design-substeps';
import { type BasePhotoApplyResult } from '@/components/design/BasePhotoImport';
import { zoneAdviceFromSuggestions, type ZoneAdvicePin } from '@/components/design/zone-advice';
import SpeakButton from '@/components/SpeakButton';
import LessonLink from '@/components/design/LessonLink';
import MenuButton from '@/components/MenuButton';
import RivierLayers from '@/components/design/RivierLayers';
import { canCompareImagery, useRivierSatellite } from '@/components/design/RivierLandscape';
import { RIVIER_UITSIG_SITE_ID } from '@/lib/rivier-uitsig-layout';
import { computeRivierDesktopPanelLayout, RIVIER_DOCK_MIN_WIDTH } from '@/lib/rivier-satellite';
import { DESKTOP_ELEMENTS_PANEL_MAX, DESKTOP_ELEMENTS_PANEL_MIN, DESKTOP_LAYERS_PANEL_MAX, DESKTOP_LAYERS_PANEL_MIN } from '@/lib/design-panel-layout';
import { usePhoneViewport } from '@/lib/use-phone-viewport';
import { useLanguage } from '@/lib/i18n';
import { useAppLevel } from '@/lib/app-level';
import {
  DEFAULT_DESIGN_WORKSPACE_MODE,
  DEFAULT_DESKTOP_PANEL_LAYOUT,
  DESIGN_PANEL_LAYOUT_KEY,
  DESIGN_WORKSPACE_MODE_KEY,
  DESIGN_WORKSPACE_MODES,
  reservedDesktopPanelSpace,
  restoreDesignWorkspaceMode,
  visiblePanelMode,
  restoreDesktopPanelLayout,
  type DesignWorkspaceMode,
  type DesktopPanelLayout,
} from '@/lib/design-panel-layout';

// One nudge step, as a fraction of the frame. Small on purpose: this is for closing a
// few-metre georeferencing gap, and a farmer who wants to move the photo further should
// re-import it rather than walk it across the map a step at a time.
const BASE_NUDGE_STEP = 0.002;

// One turn step, degrees. Half a degree is about the finest a farmer can judge by eye against
// satellite features, and it keeps the whole ±MAX_BASE_ROTATION range reachable in a sane number
// of taps.
const BASE_ROTATE_STEP = 0.5;

// One size step, as a multiplier. Compounding rather than adding keeps a tap the same PERCEIVED
// change whether the photo is currently large or small.
const BASE_SCALE_STEP = 1.01;

// These are view controls, not plan data. They hide groups without moving or changing the
// farmer's saved geometry. Water infrastructure stays full-strength: unlike filled polygons,
// fading a tank, tap or route only makes a count or connection harder to read.
const DEFAULT_WATER_INFRASTRUCTURE_VISIBILITY: WaterInfrastructureVisibility = {
  storage: true,
  tapPoints: true,
  pipes: true,
  drip: true,
  swales: true,
};
const DEFAULT_PLANTING_SUBLAYER_VISIBILITY: PlantingSublayerVisibility = {
  beds: true,
  indigenous_fruit: true,
  fruit_nut: true,
  other_trees: true,
  windbreaks: true,
  staple_garden: true,
};
// PRESS AND HOLD on any of these controls to keep adjusting, accelerating as you go (Rory: "when
// i hold down with the mouse on these arrows it must go without having to click repeatedly for
// rapid adjustment also quicker than normal"). Tuned so a single held press can cross the whole
// useful range in a couple of seconds while a short press is still exactly one step.
const HOLD_FIRST_DELAY_MS = 380;
const HOLD_START_INTERVAL_MS = 110;
const HOLD_MIN_INTERVAL_MS = 28;
const HOLD_RAMP_MS = 1200;

// Shared look for every one-step control in the base-photo bar. `touchAction: none` is what lets
// a press-and-hold on a phone repeat instead of being stolen by the page scroller.
const STEP_BTN: CSSProperties = {
  minWidth: 26,
  minHeight: 26,
  border: '1px solid rgba(192,122,30,0.4)',
  borderRadius: 6,
  background: '#FFFDF7',
  color: '#7A4408',
  cursor: 'pointer',
  fontSize: 11,
  lineHeight: 1,
  padding: 0,
  touchAction: 'none',
  userSelect: 'none',
};

const GEOMETRY_LOCK_KEY = 'imbewu_geometry_lock';

function readStoredGeometryLock(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(GEOMETRY_LOCK_KEY) === '1';
  } catch {
    return false;
  }
}

// Theme-aware page chrome (picker/header/toolbars). The canvas itself (satellite imagery,
// floating tool palettes drawn over the map) stays on its own fixed look — only the plain-page
// surfaces below follow dark/slate (dark-05, nav-01).
const PAPER = 'var(--bg-1)';
const GOLD = '#F7C97E';
const GREEN = '#1F4D2B';
const OCHRE = '#C07A1E';
// Ochre is a FILL — as text on paper it measures 2.54:1. var(--gold-dim) is the dim variant for
// text and icon strokes (CLAUDE.md), themed per column; keep OCHRE itself for fills and borders.
const GOLD_DIM = 'var(--gold-dim)';
const DARK = 'var(--text-primary)';
const AREA_FILL_PREF_KEY = 'imbewu_design_area_fill_v1';

/** How far Snap will reach when its normal, deliberately-short reach finds nothing. Four metres
 *  is a gap a farmer can see on screen and judge for themselves — and it is only ever applied
 *  behind a preview they have to confirm. */
const SNAP_REACH_M = 4;

const MAX_UNDO = 25;

/**
 * The × that closes ONE band of the bottom stack. Quiet by default and only firm on hover, because
 * it sits inside rows whose real controls it must never outrank — and it is always paired with the
 * "N hidden" chip beside the handle, which is the way back.
 */
function SectionClose({ onClick, what }: { onClick: () => void; what: string }) {
  const title = `Hide ${what} — bring it back with “hidden” next to the handle`;
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 26, height: 26, flexShrink: 0,
        border: 'none', background: 'transparent', borderRadius: 8,
        color: DARK, opacity: 0.4, cursor: 'pointer', padding: 0,
      }}
    >
      <X size={14} />
    </button>
  );
}

// Module-level flag set around this page's own saveCanvasState calls, so its own writes
// (handleChange/handleUndo/setStep/migration) don't bounce back through
// DESIGN_CANVAS_CHANGED_EVENT and re-trigger a full refresh (incl. satellite refetch) of a
// page that already has the latest state in memory. Only genuinely external saves (another
// tab, the main map) should cause a refresh.
let selfSaveInProgress = false;

function withSelfSaveFlag<T>(fn: () => T): T {
  selfSaveInProgress = true;
  try {
    return fn();
  } finally {
    // Cleared on a microtask delay, not synchronously — saveCanvasState dispatches the
    // event synchronously, but React state updates and the event listener callback can
    // still be queued behind it; a same-tick clear would race the event.
    Promise.resolve().then(() => {
      selfSaveInProgress = false;
    });
  }
}

// Every local save also pushes to the cloud (lib/design-canvas-sync.ts) — fire-and-forget,
// no-ops when signed out or offline, so this is safe to call unconditionally from every
// call site that used to just call saveCanvasState directly.
// Returns the STAMPED state (fresh updatedAt + bumped rev) on success, or null when the design
// could NOT be persisted locally (device storage full) so the caller can tell the farmer instead
// of showing a lying "Saved". A silent failure here is what let a design's zones vanish: the save
// no-opped, the header still said Saved, and the next page load quietly served the last snapshot
// that DID fit.
// CALLERS MUST KEEP THE RETURNED STATE (that's why it isn't a boolean): rev is counted forward
// from the state handed in, so feeding React the pre-stamp object would re-derive every later
// save from the same base and pin rev at base+1 forever — a counter that never counts, silently
// demoting cloud sync back to the wall-clock tie-break it is meant to replace.
function persistCanvasState(state: DesignCanvasState): DesignCanvasState | null {
  // Push the RESTAMPED state saveCanvasState just wrote locally, not the pre-stamp `state` —
  // otherwise the cloud gets a stale updatedAt/rev and a real edit can lose the merge race.
  try {
    const stamped = withSelfSaveFlag(() => saveCanvasState(state));
    pushDesignCanvas(stamped).catch(() => {});
    return stamped;
  } catch (e) {
    if (e instanceof CanvasSaveError) return null;
    throw e;
  }
}

// A view has a complete starting set. Extra layers belong to this visit only.
const ELEMENT_LAYER_KEYS = ['water', 'earthworks', 'zones', 'planting', 'structures', 'access', 'animals'] as const;
// PLACE-THEN-VANISH GUARD. An element with `alsoSteps` is OFFERED on a step outside its own
// category — Banana Circle is category 'earthworks' but alsoSteps: ['planting'], so it appears in
// the Planting palette. If that step then focuses layers OFF for its category, tapping the chip
// places a real item that disappears the instant it lands, which reads exactly like the app
// placing the wrong thing.
// Derived from the catalog rather than hand-listed so adding `alsoSteps` to a new element can
// never silently reintroduce this. (The Water step's hardcoded 'earthworks' below predates this
// and is now redundant, but is kept explicit for readability.)
const CATEGORY_TO_LAYER: Record<ElementCategory, (typeof ELEMENT_LAYER_KEYS)[number]> = {
  water: 'water',
  earthworks: 'earthworks',
  growing: 'planting',
  structure: 'structures',
  animal: 'animals',
  access: 'access',
};
function layersOfferedVia(step: WizardStep): string[] {
  return ELEMENT_CATALOG.filter((d) => d.alsoSteps?.includes(step as 'water' | 'planting' | 'structures')).map(
    (d) => CATEGORY_TO_LAYER[d.category],
  );
}
function applyStepFocus(step: WizardStep): DesignLayerState {
  const on = (keys: readonly string[]) => {
    const all = [...keys, ...layersOfferedVia(step)];
    const elements = Object.fromEntries(ELEMENT_LAYER_KEYS.map(k => [k, all.includes(k)])) as
      Record<(typeof ELEMENT_LAYER_KEYS)[number], boolean>;
    // Ground includes every traced lawn and garden. The boundary has its own switch.
    const ground = step === 'base' || step === 'review' || step === 'glossy';
    return { ...elements, ground, references:true, boundary:true, labels:true, symbols:true,
      sector:step === 'sector', contours:step === 'water' || step === 'earthworks' };
  };
  switch (step) {
    case 'sector':
      return on([]);
    case 'water':
      return on(['water', 'earthworks']);
    // Earthworks focuses its own layer. Water keeps 'earthworks' on as well, because the Water
    // palette still offers earthworks chips (categoriesForStep) and a step must never switch off
    // the layer its own chips draw onto — see the PLACE-THEN-VANISH GUARD above.
    case 'earthworks':
      // PLANTING IS ON HERE TOO, because half the earth-moving on a smallholding is planting work.
      // A raised bed is built, a tree is a pit somebody digs, and both were placed on the Planting
      // step — so with only the earthworks layer lit, a farmer arriving at Earthworks saw swales
      // and an empty field, with no sign of the beds they had just drawn. Rory: "the raised beds
      // ... should appear here, auto generated from when i inserted them in planting."
      //
      // This is the step-level twin of the sheet-level answer: lib/glossy-filters.ts already gives
      // beds, basins, keyhole beds and herb spirals a second, factual home on sheet 05. The canvas
      // has to agree with the sheet, or the step shows one thing and its own printed output shows
      // another.
      return on(['earthworks', 'planting']);
    case 'zones':
      return on(['zones']);
    case 'planting':
      return on(['planting']);
    case 'structures':
      return on(['structures', 'access', 'animals']);
    case 'base':
      return on([]);
    case 'review':
    case 'glossy':
    default:
      return on(ELEMENT_LAYER_KEYS);
  }
}

// Pre-seed mapping: existing traced site-element types → Design Studio catalog defIds.
const SITE_ELEMENT_TO_DEF: Record<SiteElementType, string> = {
  jojo_tank: 'jojo_5000',
  tap: 'tap_point',
  borehole: 'borehole',
  pond_dam: 'pond_small',
  compost: 'compost_bay',
  beehive: 'beehive',
  nursery: 'nursery_table',
  tree: 'tree_indigenous',
  gate: 'gate',
};

function ringFromGeometry(geom: DesignLayer['geometry'] | undefined): Position[] {
  if (!geom) return [];
  if (geom.type === 'Polygon') return geom.coordinates[0] ?? [];
  if (geom.type === 'MultiPolygon') return geom.coordinates[0]?.[0] ?? [];
  return [];
}

function lineFromGeometry(geom: DesignLayer['geometry'] | undefined): Position[] {
  if (!geom) return [];
  if (geom.type === 'LineString') return geom.coordinates ?? [];
  if (geom.type === 'MultiLineString') return geom.coordinates[0] ?? [];
  if (geom.type === 'Polygon') return geom.coordinates[0] ?? [];
  return [];
}

function centroidOf(ring: Array<[number, number]>): [number, number] | null {
  if (ring.length === 0) return null;
  let sx = 0;
  let sy = 0;
  for (const [x, y] of ring) {
    sx += x;
    sy += y;
  }
  return [sx / ring.length, sy / ring.length];
}

interface RefLayers {
  boundary: Array<[number, number]>;
  house: Array<[number, number]>;
  driveway: Array<[number, number]>;
  // True when the driveway was traced as an AREA (polygon) rather than a track (line) — it's
  // then filled as a tar surface instead of outlined (outlining a polygon looked like a maze).
  drivewayClosed?: boolean;
}

interface SiteCtx {
  windFromSummer?: string;
  slopeDeg?: number;
  aspectLabel?: string;
  rainfallMm?: number;
  biome?: string;
  // Whole-site average slope (%) — feeds the terrace-method advisory tip (lib/design-rules.ts),
  // same value glossySite.elevation.slopePct below carries for the Sector sheet.
  slopePct?: number;
}

function freshState(siteId: string, frame: Omit<CanvasFrame, 'satDataUrl'>): DesignCanvasState {
  return {
    siteId,
    frame,
    items: [],
    zones: [],
    lines: [],
    step: 'base',
    updatedAt: new Date().toISOString(),
  };
}

function locationDataCacheKey(lat: number, lon: number): string {
  return `imbewu_loc_v7_${lat.toFixed(5)}_${lon.toFixed(5)}`;
}

function readCachedLocationData(lat: number, lon: number): LocationData | null {
  if (typeof window === 'undefined') return null;
  try {
    // v2: bump the version when the location-data shape gains a field (e.g. BRU zones) so
    // already-analysed sites refetch instead of serving a stale pre-field cache. Keep the
    // key in sync with app/farmer/page.tsx.
    const raw = localStorage.getItem(locationDataCacheKey(lat, lon));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && monthlyTemperatureStatus(parsed.climate) === 'complete'
      ? withLocalRainfallSeason(parsed as LocationData) : null;
  } catch {
    return null;
  }
}

function cacheLocationData(lat: number, lon: number, data: LocationData): void {
  try {
    localStorage.setItem(locationDataCacheKey(lat, lon), JSON.stringify(data));
  } catch {
    // The live result still feeds this page when device storage is unavailable.
  }
}

function EmptyState() {
  const { lang } = useLanguage();
  const isZulu = lang === 'zu';
  // Saved places double as direct entry points: pick one and the studio fetches its
  // satellite straight away — no need to open the site on the main map first.
  // Loaded in an effect (not a useState initializer) so SSR HTML and hydration match.
  const [places, setPlaces] = useState<SavedPlace[]>([]);
  useEffect(() => {
    try { setPlaces(loadPlaces()); } catch { /* localStorage unavailable */ }
  }, []);
  return (
    <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--bg-0)' }}>
    {/* w20-23: the shared AppHeader replaces the picker's own Compass-and-title header. */}
    <AppHeader title={isZulu ? 'Isitudiyo Sokuklama' : 'Design Studio'} backFallback="/home" />
    <div
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        padding: 24,
        color: DARK,
        textAlign: 'center',
      }}
    >
      {/* nav-17: /design had no h1 at all while this empty-site state was showing. Since w20-23
          the AppHeader above shows the title, so this h1 is for screen readers only. */}
      <h1 className="sr-only">
        {isZulu ? 'Isitudiyo Sokuklama' : 'Design Studio'}
      </h1>
      {places.length > 0 ? (
        <>
          <p style={{ fontSize: 16, maxWidth: 340, lineHeight: 1.5, fontWeight: 600 }}>
            {isZulu ? 'Khetha indawo oyigcinile ukuze uqale ukuklama' : 'Pick a saved place to start designing'}
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, width: '100%', maxWidth: 380 }}>
            {places.map((p) => (
              <Link
                key={p.id}
                href={`/design?lat=${p.lat.toFixed(5)}&lon=${p.lon.toFixed(5)}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '12px 14px',
                  minHeight: 48,
                  borderRadius: 14,
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  color: DARK,
                  textDecoration: 'none',
                  textAlign: 'left',
                }}
              >
                <MapPin size={18} color="var(--emerald)" style={{ flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p.name}
                  </span>
                  {p.biome && (
                    <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)' }}>{p.biome}</span>
                  )}
                </span>
                <span style={{ fontSize: 12, color: 'var(--color-forest-800)', fontWeight: 600, flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4 }}>{isZulu ? 'Klama' : 'Design'}<ArrowRight size={14} aria-hidden="true" /></span>
              </Link>
            ))}
          </div>
          <p style={{ fontSize: 12.5, color: 'var(--text-muted)', maxWidth: 340 }}>
            {isZulu ? 'Icebiso: indawo enomngcele odwetshiwe iba nesithombe sesathelayithi esilingana kahle.' : 'Tip: sites with a traced boundary get a perfectly-fitted satellite view.'}
          </p>
        </>
      ) : (
        <p style={{ fontSize: 16, maxWidth: 320, lineHeight: 1.5 }}>
          {isZulu ? 'Vula indawo kumephu kuqala, bese ucindezela Isitudiyo Sokuklama — noma gcina indawo ukuze ivele lapha.' : 'Open a site on the map first, then tap Design Studio — or save a place and it will appear here.'}
        </p>
      )}
      <Link
        href="/farmer"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: '12px 20px',
          minHeight: 44,
          borderRadius: 999,
          background: 'var(--color-forest-800)',
          color: 'var(--on-forest-800)',
          fontWeight: 600,
          textDecoration: 'none',
        }}
      >
        <ArrowLeft size={18} />
        {isZulu ? 'Buyela kumephu' : 'Back to map'}
      </Link>
    </div>
    </div>
  );
}

const DesignVersions = React.lazy(() => import('@/components/design/DesignVersions'));
const SavedVersionCanvas = React.lazy(() => import('@/components/design/SavedVersionCanvas'));
const GardenOptions = React.lazy(() => import('@/components/design/GardenOptions'));

function DesignStudioInner() {
  const [reviewToken, setReviewToken] = useState<string | null>(null);
  const [reviewReady, setReviewReady] = useState<{uid: string; siteId: string} | null>(null);
  useEffect(() => {
    function readLink() {
      const hash = window.location.hash;
      setReviewToken(hash.startsWith(REVIEW_PREFIX) ? hash.slice(REVIEW_PREFIX.length) : null);
    }
    readLink();
    window.addEventListener('hashchange', readLink);
    return () => window.removeEventListener('hashchange', readLink);
  }, []);
  function closeReview() {
    setReviewToken(null);
    if (window.location.hash === REVIEW_PREFIX + reviewToken)
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
  }

  const { lang, t } = useLanguage();
  const rivierPractice = useSampleWorkspace() === 'rivier-uitsig';
  const isZulu = lang === 'zu';
  const tr = (en: string, zu: string) => isZulu ? zu : en;
  // Simple / All tools (lib/app-level.ts). Farmers default to Simple: docked panels, the
  // guided wizard steps, and no expert chrome. All tools is this screen exactly as it was.
  const simple = useAppLevel() === 'simple';
  const appConfirm = useAppConfirm();
  const { user, loading: authLoading } = useAuth();
  const fieldEditSample = isSampleMode();
  const fieldEditActor = useMemo(() => ({ owner: fieldEditSample ? null : user?.uid ?? null, sample: fieldEditSample, loading: authLoading }),
    [authLoading, user?.uid, fieldEditSample]);
  const params = useSearchParams();
  const [versions, setVersions] = useState<string | null>(null);
  const versionsButton = useRef<HTMLButtonElement>(null);
  const [fullVersion, setFullVersion] = useState<{entry: import('@/lib/design-versions').VersionEntry; plan: DesignCanvasState; owner: string} | null>(null);
  const versionLink = params.get('versionId');
  // Editing a saved version is fixed for the life of this page. The drawing in
  // memory must never be able to move between a version and the working drawing.
  const [editVersion] = useState(() => {
    const id = params.get('editVersion');
    return id ? { id, place: params.get('lat') + ',' + params.get('lon') } : null;
  });
  const versionSaver = useRef<VersionSaver | null>(null);
  const [versionOpened, setVersionOpened] = useState<{ name: string } | null>(null);
  const [versionProblem, setVersionProblem] = useState<string | null>(null);
  const [versionStatus, setVersionStatus] = useState<VersionSaveStatus>({ kind: 'saved' });
  const editParam = params.get('editVersion');
  const editPlace = params.get('lat') + ',' + params.get('lon');
  useEffect(() => {
    if ((editVersion?.id ?? null) !== editParam || (editVersion && editVersion.place !== editPlace)) window.location.reload();
  }, [editVersion, editParam, editPlace]);
  useEffect(() => {
    // Native history updates can arrive in a different render from the local
    // viewer state. Never reopen the previous link during that transition.
    if (versionLink !== new URLSearchParams(window.location.search).get('versionId')) return;
    if (versionLink) {
      if (fullVersion?.entry.id !== versionLink) {
        setFullVersion(null);
        setVersions(versionLink);
      }
    } else {
      setFullVersion(null);
      setVersions(previous => previous ? null : previous);
    }
  }, [versionLink, fullVersion?.entry.id, user?.uid, params.get('lat'), params.get('lon')]);
  const latRaw = params.get('lat');
  const lonRaw = params.get('lon');
  // Number(null) === 0 — a missing param must NOT masquerade as latitude 0 / longitude 0
  // (it skipped the saved-places picker and filed the design under site:0.00000,0.00000).
  const lat = latRaw === null || latRaw === '' ? NaN : Number(latRaw);
  const lon = lonRaw === null || lonRaw === '' ? NaN : Number(lonRaw);
  const hasSite = Number.isFinite(lat) && Number.isFinite(lon);

  // Saved-place name for the header — resolved in an effect (localStorage), never during
  // render: SSR has no localStorage, so a render-time read hydration-mismatches the header.
  const [placeName, setPlaceName] = useState<string | null>(null);
  useEffect(() => {
    if (!hasSite) return;
    try {
      const match = loadPlaces().find(
        (p) => Math.abs(p.lat - lat) < 5e-5 && Math.abs(p.lon - lon) < 5e-5,
      );
      setPlaceName(match?.name ?? null);
    } catch {
      setPlaceName(null);
    }
  }, [hasSite, lat, lon]);

  // Geometry Lock — off by default, but persisted when the farmer turns it on for testing.
  const [geometryLock, setGeometryLock] = useState(false);
  useEffect(() => {
    setGeometryLock(readStoredGeometryLock());
  }, []);
  const toggleGeometryLock = useCallback(() => {
    setGeometryLock((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(GEOMETRY_LOCK_KEY, next ? '1' : '0');
      } catch {
        /* localStorage unavailable */
      }
      return next;
    });
  }, []);

  // SAFE MODE — see lib/crash-loop.ts. Resolved once per page load, and BEFORE the base-image
  // effect below runs, because that effect is the heavy one: on a design with an imported photo it
  // downloads the drone image and the satellite underlay as data URLs and supersamples both into a
  // bake canvas, every single load. When iOS kills the page for that, the reload does it again —
  // the loop behind Rory's "A problem repeatedly occurred" screen. After three loads that never
  // settled, this load skips the photo pixels and keeps everything else.
  const safeMode = useMemo(() => designSafeMode(), []);
  // Rendered only after mount: the server has no storage to read, so painting the banner during
  // the first render would be a hydration mismatch.
  const [safeModeVisible, setSafeModeVisible] = useState(false);
  useEffect(() => { setSafeModeVisible(safeMode.active); }, [safeMode.active]);

  // SAFE MODE MUST ALSO COST THE FARMER THEIR AUTO-RESTORED SHEETS VIEW, NOT JUST THE PHOTO.
  // A farm parked on the glossy step (exactly where an actively-used farm rests between visits)
  // remounts DesignGlossy the instant this page opens — no tap required — which reads every
  // cached render out of localStorage and backfills a thumbnail for every legacy sheet the farm
  // has ever saved (components/design/DesignGlossy.tsx). Ubhejane still crashed on a URL ending
  // `&safe=1` because safe mode only ever gated the photo pipeline above; it never touched this
  // one. Initialised true only when safe mode is already active at the moment this page opens —
  // a normal load is untouched — and cleared the instant the farmer takes any deliberate step
  // (setStep below), so a farmer who taps back into Sheets themselves gets the real thing.
  const [glossyAutoBlocked, setGlossyAutoBlocked] = useState(() => safeMode.active);

  // THE DANGEROUS ALLOCATIONS FOR THIS LOAD ARE BEHIND US. Set by whichever branch of the base
  // pipeline runs: immediately when nothing heavy will run (safe mode, blank base, no imagery),
  // when the satellite fetch resolves either way, and on a photo farm only when the first BAKE
  // resolves — the bake is the peak allocation and it only starts after both downloads land.
  const [baseHeavyDone, setBaseHeavyDone] = useState(false);
  const [satelliteFailed, setSatelliteFailed] = useState(false);
  // Where the satellite pixels now on screen were fetched, and where a held arrow wants them.
  const [paintedShift, setPaintedShift] = useState<{ eastM: number; northM: number }>(NO_SHIFT);
  const [holdShift, setHoldShift] = useState<{ eastM: number; northM: number } | null>(null);
  const holdShiftRef = useRef<{ eastM: number; northM: number } | null>(null);
  const [comparingSatellite, setComparingSatellite] = useState(false);
  const [imageRetry, setImageRetry] = useState(0);
  useEffect(() => {
    // THE PAGE SURVIVED. The streak is retired — which is also what lets safe mode switch itself
    // off again once the farmer's phone can cope.
    //
    // GATED ON baseHeavyDone, NOT ON TIME ALONE. This used to be a bare 8-second timer from mount,
    // and on 13 August Rory hit "A problem repeatedly occurred" on Ubhejane AGAIN, on 4G — with
    // this guard already shipped. On a slow connection the photo and underlay are still
    // downloading when a fixed timer fires, so the streak was wiped while the killer bake was
    // still ahead; the page then died at second twelve with a clean record, every single load.
    // The guard's own comment claimed the timer was "long enough to cover the photo fetch +
    // bake" — a slow network falsifies any fixed number, so survival now starts counting only
    // once the work being survived has actually happened.
    //
    // The SAME per-farm key the decision was read from — clearing the shared one would leave this
    // farm's streak climbing forever, and safe mode would latch on and never let go.
    if (!baseHeavyDone) return;
    const settled = window.setTimeout(() => {
      markPageSettled(window.localStorage, safeMode.key);
      // The server keeps its own crash count in a cookie (lib/server-rescue.ts) precisely
      // because this code may never run on a dying phone. On a healthy one it does — and this
      // deletion is what tells the server so.
      clearPulseCookie();
    }, CRASH_LOOP_SETTLE_MS);
    return () => window.clearTimeout(settled);
  }, [baseHeavyDone, safeMode.key]);

  const [buildInfo, setBuildInfo] = useState<{ branch?: string | null; sha?: string | null; source?: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/build-info', { cache: 'no-store' })
      .then((res) => res.json())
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

  const [locationData, setLocationData] = useState<LocationData | null>(null);
  const [layers, setLayers] = useState<DesignLayer[]>([]);
  const [refLayers, setRefLayers] = useState<RefLayers>({ boundary: [], house: [], driveway: [] });
  // Everything the farmer traced near this site (except the boundary), classified + projected
  // into this frame — rendered as tappable, adoptable shapes in the canvas so nothing has to
  // be re-drawn. Phase 1 of docs/ONE-SURFACE-PLAN.md.
  const [tracedLayers, setTracedLayers] = useState<TracedLayer[]>([]);
  const [houseXY, setHouseXY] = useState<[number, number] | null>(null);
  const [frame, setFrame] = useState<CanvasFrame | null>(null);
  const fieldFrameRef = useRef(frame); fieldFrameRef.current = frame;
  const [canvasState, setCanvasState] = useState<DesignCanvasState | null>(null);
  // "Import your own photo" (Base step) — which Storage URL's bytes are currently loaded into
  // frame.satDataUrl, so the effects below never refetch a custom photo they've already fetched,
  // and never confuse it with the satellite tile's own data URL (which has no URL to compare).
  const loadedCustomBaseUrlRef = useRef<string | null>(null);
  // Tracked separately from the photo: the underlay is keyed on the frame the satellite was
  // fetched FOR, so panning to a new frame refetches it while re-importing the same photo does not.
  const loadedUnderlayKeyRef = useRef<string | null>(null);
  // WHICH BASE THE FARMER CURRENTLY WANTS, as a generation counter. The satellite and the photo
  // are fetched independently and neither cancels the other, so on a slow rural connection a
  // farmer tapping Satellite → My photo (the toggle exists to be flipped) could have the loser's
  // response land LAST and write its image over the winner's — leaving satellite pixels being
  // measured with the drone photo's metres-per-pixel. Every area, spacing, tank size, yield and
  // price on the canvas and on all eight sheets would then be silently wrong, and it survives a
  // refresh. Every async write of the base image captures this and refuses to write if it moved.
  const baseRequestRef = useRef(0);
  // The farmer's photo as it was imported, BEFORE any in-place alignment. Alignment is baked into
  // frame.satDataUrl (bakeBaseAlignment) so every plan sheet paints the same aligned pixels the
  // Studio does — which means each nudge or rotation must re-bake from this pristine copy, never
  // from the previously-baked image, or the transforms would stack and the photo would walk away.
  const customBaseSourceRef = useRef<{ url: string; dataUrl: string } | null>(null);
  // Bumped whenever the ref above is filled. The bytes stay in a ref (they are large, and putting
  // them in state would re-render the whole Studio on every load), but the bake effect has to
  // know they ARRIVED — a ref assignment is invisible to a dependency array, so without this
  // counter a farmer who taps the angle button before the download lands gets an alignment that
  // saves and never paints.
  const [customBaseSourceRev, setCustomBaseSourceRev] = useState(0);
  const [showPhotoImport, setShowPhotoImport] = useState(false);
  const [saved, setSaved] = useState(true);

  // Multi-select: Shift/Cmd+tap adds to the selection; a plain tap replaces it. Edit/resize/
  // rotate handles only appear on a SINGLE selection; a group just gets highlight rings and
  // can be deleted together (Rory's "command-select for multiple + delete" ask).
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const selectedId = selectedIds.length === 1 ? selectedIds[0] : null;
  const fieldExportMounted = useRef(false);
  const fieldExportView = useRef({ state: canvasState, frame, selectedId, actor: fieldEditActor });
  fieldExportView.current = { state: canvasState, frame, selectedId, actor: fieldEditActor };
  const fieldImportContextKey = useMemo(() => {
    try { return canvasState && frame ? JSON.stringify([fieldBlockSourceKey(canvasState, null, frame),
      canvasState.rev, canvasState.updatedAt, selectedId, fieldEditActor]) : null; }
    catch { return null; }
  }, [canvasState, frame, selectedId, fieldEditActor]);
  useEffect(() => {
    fieldExportMounted.current = true;
    return () => { fieldExportMounted.current = false; };
  }, []);

  // Tidy outline (lib/tidy-outline.ts) preview — set only while previewing a pending tidy of the
  // single selected zone/line; `id` pins the preview to that ONE shape so a selection change or a
  // remote edit that removes it can be detected and the stale preview dropped (see the effect
  // below). Never written to directly outside onTidySelected/onConfirmTidy/onCancelTidy/this
  // cleanup effect.
  const [tidyPreview, setTidyPreview] = useState<{ id: string; kind: 'zone' | 'line'; result: TidyOutlineResult; squared?: SquareUpResult | null } | null>(null);
  useEffect(() => {
    if (!tidyPreview) return;
    const stillSelected = selectedId === tidyPreview.id;
    const stillExists = canvasState
      ? tidyPreview.kind === 'zone'
        ? canvasState.zones.some((z) => z.id === tidyPreview.id)
        : canvasState.lines.some((l) => l.id === tidyPreview.id)
      : false;
    if (!stillSelected || !stillExists) setTidyPreview(null);
  }, [tidyPreview, selectedId, canvasState]);

  // Batch Snap preview — pinned to the exact selected ring set. The pure orchestrator keeps each
  // vetoed ring byte-identical while letting other safe rings move, and confirmation still enters
  // the normal history path once for the whole batch.
  const [snapPreview, setSnapPreview] = useState<{ ids: string[]; result: BulkSnapResult; reached?: boolean } | null>(null);
  useEffect(() => {
    if (!snapPreview) return;
    const selectedSet = new Set(selectedIds);
    const stillSelected = selectedIds.length === snapPreview.ids.length
      && snapPreview.ids.every((id) => selectedSet.has(id));
    const stillExists = canvasState
      ? snapPreview.ids.every((id) => canvasState.zones.some((z) => z.id === id))
      : false;
    if (!stillSelected || !stillExists) setSnapPreview(null);
  }, [snapPreview, selectedIds, canvasState]);

  // Clean up (lib/align-items.ts) preview — set only while previewing a pending "clean up" of a
  // MULTI-selection of 2+ placed items. `ids` pins the preview to the
  // EXACT SET of items it was computed against, same "id-pinned, dropped on staleness" shape as
  // tidyPreview/snapPreview above: adding, removing, or losing any one member of the group (a
  // selection change, or a remote edit deleting one of them) drops the stale preview rather than
  // confirming a partial or outdated result. Never written to directly outside
  // onCleanupSelected/onConfirmCleanup/onCancelCleanup/this cleanup effect.
  const [cleanupPreview, setCleanupPreview] = useState<{ ids: string[]; result: AlignItemsResult } | null>(null);
  useEffect(() => {
    if (!cleanupPreview) return;
    const stillSelected =
      selectedIds.length === cleanupPreview.ids.length && cleanupPreview.ids.every((id) => selectedIds.includes(id));
    const stillExists = canvasState ? cleanupPreview.ids.every((id) => canvasState.items.some((it) => it.id === id)) : false;
    if (!stillSelected || !stillExists) setCleanupPreview(null);
  }, [cleanupPreview, selectedIds, canvasState]);

  const handleSelect = useCallback((id: string | null, additive?: boolean) => {
    if (id === null) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds((prev) => {
      if (additive) return prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      return [id];
    });
  }, []);
  // Marquee (drag-rectangle multi-select) release — DesignCanvas already did the geometry (which
  // ids the rect caught); this just applies them to selection state the same way handleSelect
  // does for a single id. additive=true (Shift/Cmd held) UNIONS onto the existing selection —
  // dragging a second marquee while holding Shift keeps building one selection, and re-catching
  // an already-selected id is a harmless no-op (Set dedupes). additive=false REPLACES it,
  // including with an empty array when the marquee caught nothing (a deliberate "start fresh"
  // drag over empty ground clears whatever was selected, same as a plain background tap does).
  const handleSelectMany = useCallback((ids: string[], additive: boolean) => {
    setSelectedIds((prev) => (additive ? Array.from(new Set([...prev, ...ids])) : ids));
  }, []);
  // Touch multi-select mode (phones have no Shift/Cmd) — a plain tap adds while this is on.
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [tool, setTool] = useState<'select' | 'place' | 'zone' | 'line'>('select');
  // Arming a draw/place tool clears any lingering selection — otherwise the previously
  // committed shape keeps its editing handles (vertex grips + delete ✕) live on top of the
  // drawing surface, and a tap meant to drop the first corner of a NEW zone lands on the old
  // zone's ✕ and deletes it instead. Reverting to 'select' (e.g. right after Finish) keeps
  // the selection, so the just-drawn shape stays immediately editable.
  const handleSetTool = useCallback((t: 'select' | 'place' | 'zone' | 'line') => {
    setTool(t);
    // Picking any tool cancels a pending block — including the placement tool, since arming the
    // block re-arms it explicitly straight after. Without this the block would stay live under
    // an unrelated tool and steal the next tap.
    setBedBlockArmed(false);
    if (t !== 'select') {
      setSelectedIds([]);
      setMultiSelectMode(false);
    }
  }, []);
  const [placeDefId, setPlaceDefId] = useState<string | null>(null);
  const [placeSpeciesId, setPlaceSpeciesId] = useState<string | null>(null);
  const [zoneDraw, setZoneDraw] = useState<0 | 1 | 2 | 3 | 4 | 5>(1);
  // Armed ground-feature label (house/patio/…) for the shared polygon-draw tool; null = the
  // zone tool draws a plain permaculture effort-zone.
  const [areaFeature, setAreaFeature] = useState<GroundFeatureKind | null>(null);
  const [lineKind, setLineKind] = useState<LineShape['kind']>('swale');
  // Every element layer MUST default to true: the Pro catalog filter and the canvas both gate
  // on these, so a key defaulting to false (or missing) silently hides that category's elements
  // from the palette AND the map.
  const [activeLayers, setActiveLayers] = useState<DesignLayerState>({
    water: true,
    earthworks: true,
    zones: true,
    planting: true,
    structures: true,
    access: true,
    animals: true,
    ground: true,
    references: true,
    boundary: true, // the property fence — on by default, but now removable on its own
    labels: true,
    symbols: true,
    contours: false, // opt-in overlay (approximate, from slope + aspect)
    sector: false, // opt-in overlay (deterministic sun/wind/fire/water/frost energies, from lib/sector)
  });
  // Separate from show/select. A visible layer can remain useful context while its geometry is
  // locked against an accidental drag; the checked state is deliberately the safe default.
  const [movableLayers, setMovableLayers] = useState<DesignLayerState>(() =>
    Object.fromEntries(DESIGN_LAYER_KEYS.map((layer) => [layer, true])) as DesignLayerState,
  );
  // CAD/GIS convention: visibility and object selection are independent columns. The helper uses
  // the SAME membership authority as the canvas, and only returns shapes editable on this wizard
  // step, so this batch shortcut can never bypass the foreign-step geometry lock.
  const layerSelectionCounts = useMemo<Record<DesignLayerKey, { selected: number; total: number }>>(() => {
    const selected = new Set(selectedIds);
    return Object.fromEntries(DESIGN_LAYER_KEYS.map((layer) => {
      const ids = canvasState ? selectableIdsForLayer(canvasState, layer) : [];
      return [layer, { selected: ids.filter((id) => selected.has(id)).length, total: ids.length }];
    })) as Record<DesignLayerKey, { selected: number; total: number }>;
  }, [canvasState, selectedIds]);
  const toggleLayerSelection = useCallback((layer: DesignLayerKey) => {
    if (!canvasState) return;
    const ids = selectableIdsForLayer(canvasState, layer);
    if (ids.length === 0) return;
    handleSetTool('select');
    setSelectedIds((previous) => {
      const next = new Set(previous);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return [...next];
    });
  }, [canvasState, handleSetTool]);
  const childSelectionCount = useCallback((layer: DesignLayerKey, child: string) => {
    const ids = canvasState ? selectableIdsForLayerChild(canvasState, layer, child as LayerChildSelectionKey) : [];
    const selected = new Set(selectedIds);
    return { selected: ids.filter((id) => selected.has(id)).length, total: ids.length };
  }, [canvasState, selectedIds]);
  const toggleChildSelection = useCallback((layer: DesignLayerKey, child: string) => {
    if (!canvasState) return;
    const ids = selectableIdsForLayerChild(canvasState, layer, child as LayerChildSelectionKey);
    if (ids.length === 0) return;
    handleSetTool('select');
    setSelectedIds((previous) => {
      const next = new Set(previous);
      const allSelected = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (allSelected) next.delete(id);
        else next.add(id);
      }
      return [...next];
    });
  }, [canvasState, handleSetTool]);
  const [waterInfrastructureVisibility, setWaterInfrastructureVisibility] = useState<WaterInfrastructureVisibility>(
    DEFAULT_WATER_INFRASTRUCTURE_VISIBILITY,
  );
  const [plantingSublayerVisibility, setPlantingSublayerVisibility] = useState<PlantingSublayerVisibility>(
    DEFAULT_PLANTING_SUBLAYER_VISIBILITY,
  );
  // The general layer matrix deliberately starts sparse: a missing key means visible, and only
  // element types already in this farmer's plan get a child eye. This is presentation state, not
  // plan geometry, just like the specialised Water and Planting controls above.
  const [layerElementVisibility, setLayerElementVisibility] = useState<Partial<Record<LayerElementVisibilityKey, boolean>>>({});
  const layerElementChildrenByLayer = useMemo(() => {
    if (!canvasState) return {};
    return Object.fromEntries(DESIGN_LAYER_KEYS.map((layer) => [layer, layerElementChildren(canvasState, layer)])) as Partial<
      Record<DesignLayerKey, ReturnType<typeof layerElementChildren>>
    >;
  }, [canvasState]);
  useEffect(() => {
    const waterKey = waterInfrastructureForElement(placeDefId ?? '');
    const plantingKey = placeDefId ? plantingSublayerForElement(placeDefId) : null;
    const elementKey = placeDefId ? layerElementKeyForItem(placeDefId) : null;
    if (!waterKey && !plantingKey && !elementKey) return;
    if (waterKey) {
      setActiveLayers((layers) => (layers.water ? layers : { ...layers, water: true }));
      setWaterInfrastructureVisibility((layers) => (layers[waterKey] ? layers : { ...layers, [waterKey]: true }));
    }
    if (plantingKey) {
      setActiveLayers((layers) => (layers.planting ? layers : { ...layers, planting: true }));
      setPlantingSublayerVisibility((layers) => (layers[plantingKey] ? layers : { ...layers, [plantingKey]: true }));
    }
    if (elementKey) {
      const layer = itemLayerKeys(placeDefId!)[0];
      if (layer) setActiveLayers((layers) => (layers[layer] ? layers : { ...layers, [layer]: true }));
      setLayerElementVisibility((layers) => (layers[elementKey] === false ? { ...layers, [elementKey]: true } : layers));
    }
  }, [placeDefId]);
  useEffect(() => {
    if (tool !== 'line') return;
    const waterKey = waterInfrastructureForLine(lineKind);
    const plantingKey = plantingSublayerForLine(lineKind);
    const elementKey = layerElementKeyForLine(lineKind);
    if (!waterKey && !plantingKey && !elementKey) return;
    if (waterKey) {
      setActiveLayers((layers) => (layers.water ? layers : { ...layers, water: true }));
      setWaterInfrastructureVisibility((layers) => (layers[waterKey] ? layers : { ...layers, [waterKey]: true }));
    }
    if (plantingKey) {
      setActiveLayers((layers) => (layers.planting ? layers : { ...layers, planting: true }));
      setPlantingSublayerVisibility((layers) => (layers[plantingKey] ? layers : { ...layers, [plantingKey]: true }));
    }
    if (elementKey) {
      const layer = lineLayerKeys(lineKind)[0];
      if (layer) setActiveLayers((layers) => (layers[layer] ? layers : { ...layers, [layer]: true }));
      setLayerElementVisibility((layers) => (layers[elementKey] === false ? { ...layers, [elementKey]: true } : layers));
    }
  }, [lineKind, tool]);
  // SAME PLACE-THEN-VANISH GUARD, for ground features. The Base step chips (house/patio/lawn/…)
  // arm areaFeature and never touch a layer — so a farmer who had turned "Existing" off to
  // declutter a later step, then comes back to Base and traces one more feature, gets a shape
  // that saves and ticks the step-guide off, but never appears: groundFeatureLayer() gates its
  // render on activeLayers.ground (or .planting for the staple garden), same as every other zone
  // (DesignCanvas.tsx, the `z.feature ? !activeLayers[groundFeatureLayer(z.feature)] : …` guard).
  // Every OTHER armable tool in this file force-shows its own layer the moment it's armed
  // (the two effects above, and the alsoSteps guard the CATEGORY_TO_LAYER comment describes) —
  // this is the one gap in that pattern, not a new idea.
  useEffect(() => {
    if (!areaFeature) return;
    const key = groundFeatureLayer(areaFeature);
    setActiveLayers((layers) => (layers[key] ? layers : { ...layers, [key]: true }));
    const plantingKey = plantingSublayerForZone({ feature: areaFeature });
    if (plantingKey) {
      setPlantingSublayerVisibility((layers) => (layers[plantingKey] ? layers : { ...layers, [plantingKey]: true }));
    }
    const elementKey = layerElementKeyForZone({ zone: zoneDraw, feature: areaFeature });
    if (elementKey) setLayerElementVisibility((layers) => (layers[elementKey] === false ? { ...layers, [elementKey]: true } : layers));
  }, [areaFeature]);
  // Icon + label size, as a multiplier. Presentation only: it changes how large symbols are
  // DRAWN and never touches a stored coordinate, so sliding it cannot move anyone's design.
  const [mapTextScale, setMapTextScale] = useState(1);
  // HOW TRACED SURFACES ARE FILLED — hatch or flat tint, and how strongly. Persisted, unlike the
  // symbol-size slider beside it, because it is the kind of preference a farmer sets once for how
  // they like to read their own map; and unlike a hidden panel, a fill you cannot see is visible
  // on screen as soon as you look at it, so there is nothing to be confused about on return.
  const [areaFill, setAreaFill] = useState<{ style: AreaFillStyle; opacity: number; plantOpacity: number }>(DEFAULT_AREA_FILL);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(AREA_FILL_PREF_KEY);
      if (raw) setAreaFill(normaliseAreaFill(JSON.parse(raw)));
    } catch { /* a corrupt preference is not worth a broken Studio */ }
  }, []);
  const changeAreaFill = useCallback((next: { style: AreaFillStyle; opacity: number; plantOpacity: number }) => {
    const clean = normaliseAreaFill(next);
    setAreaFill(clean);
    try { window.localStorage.setItem(AREA_FILL_PREF_KEY, JSON.stringify(clean)); } catch { /* non-fatal */ }
  }, []);
  // Bed-block placement. The spec is what the farmer typed; `armed` is whether the next canvas
  // tap drops the block's corner. Defaults are a standard market-garden bed: 3 m long, 1.2 m
  // across (reachable from either side), 0.5 m paths.
  const [bedBlockSpec, setBedBlockSpec] = useState<BedBlockSpec>(
    () => normaliseBedBlockSpec({ bedLengthM: 3, bedWidthM: 1.2, pathWidthM: 0.5, count: 4 }),
  );
  const [bedBlockArmed, setBedBlockArmed] = useState(false);
  // Item edit sheet — the item currently being edited via DesignCanvas's onEditItem.
  const [editItemId, setEditItemId] = useState<string | null>(null);

  const [detectError, setDetectError] = useState<string | null>(null);
  /** What the last 'Drip all beds' tap did — neutral, not an error, and it must always say
   *  something, because a button that appears to do nothing reads as broken. */
  const [dripNote, setDripNote] = useState<string | null>(null);

  // Copy/paste clipboard for selected shapes (Cmd/Ctrl+C / +V). Ref, not state — it never needs
  // to trigger a render, and paste reads it synchronously.
  const clipboard = useRef<{ items: PlacedItem[]; zones: ZoneShape[]; lines: LineShape[] }>({ items: [], zones: [], lines: [] });

  // Collapse the top chrome (auto-design bar + wizard) into a slim strip so the canvas
  // gets the full screen — the design surface was cramped into ~half the height.
  // THE TWO LADDERS. Replaces a single boolean that could only hide the wizard: the farmer can now
  // take each edge down in stages and, at the last stop, all the way to just the map — with the
  // least essential band going first (see bottomVisibility). `hidden` is never persisted, so the
  // Studio can never reopen with no visible tools.
  const [topStop, setTopStop] = useState<TopStop>('full');
  const [bottomStop, setBottomStop] = useState<BottomStop>('full');
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(CHROME_PREF_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<ChromePref>;
      setTopStop(restoreStop(saved.top, TOP_STOPS, 'full'));
      setBottomStop(restoreStop(saved.bottom, BOTTOM_STOPS, 'full'));
    } catch { /* a corrupt preference is not worth a broken Studio */ }
  }, []);
  useEffect(() => {
    try {
      window.localStorage.setItem(CHROME_PREF_KEY, JSON.stringify(persistableChrome({ top: topStop, bottom: bottomStop })));
    } catch { /* storage full is already surfaced by the design save path */ }
  }, [topStop, bottomStop]);
  // CLOSING ONE SECTION. The ladder is coarse by design — it sheds in a fixed order — which is
  // wrong when only one band is in the way ("the option to collapse specific sections… i cant
  // work with the map adjustment tools without the huge tool section underneath"). Each band's ×
  // lands here. This one persists, because the count chip beside the handle always offers it back.
  const [dismissed, setDismissed] = useState<DismissibleBand[]>([]);
  useEffect(() => {
    try { setDismissed(restoreDismissed(window.localStorage.getItem(DISMISSED_KEY))); }
    catch { /* a corrupt preference is not worth a broken Studio */ }
  }, []);
  const hideSection = useCallback((band: DismissibleBand) => {
    setDismissed((prev) => {
      if (prev.includes(band)) return prev;
      const next = [...prev, band];
      try { window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next)); } catch { /* non-fatal */ }
      return next;
    });
  }, []);
  const showAllSections = useCallback(() => {
    setDismissed([]);
    try { window.localStorage.removeItem(DISMISSED_KEY); } catch { /* non-fatal */ }
  }, []);

  // Simple always starts with guidance in view. Making space for the map here must never
  // change the farmer's saved All tools layout or hide the tools on their next visit.
  const isPhone = usePhoneViewport('studio');
  const [simplePanelStop, setSimplePanelStop] = useState<BottomStop>('full');
  const [simpleLayers, setSimpleLayers] = useState(false);
  const effectiveTopStop: TopStop = simple ? 'full' : topStop;
  // A phone sheet can be half open. Returning to the two desktop docks must restore
  // the guide too, since Simple has no intermediate desktop handle to bring it back.
  const effectiveBottomStop: BottomStop = !simple ? bottomStop
    : isPhone || simplePanelStop === 'hidden' ? simplePanelStop : 'full';
  const changePanelStop = simple ? setSimplePanelStop : setBottomStop;
  const topShow = topVisibility(effectiveTopStop);
  // A line in progress belongs to exactly one account and map frame.
  const [ink, setInk] = useState<{scope: string; controls: SketchCanvasControls} | null>(null);
  const sketchScope = !rivierPractice && !fieldEditSample && !authLoading && user &&
    canvasState && frame && canvasState.step !== 'glossy' && reviewReady?.uid === user.uid &&
    reviewReady.siteId === canvasState.siteId && versions === null && reviewToken === null
    ? JSON.stringify([user.uid, canvasState.siteId, sketchFrameKey(frame), designBaseMode(canvasState),
        canvasState.customBase?.url, canvasState.scaleFactor]) : null;
  const sketch = ink && ink.scope === sketchScope ? ink.controls : undefined;
  useEffect(() => { if (ink && ink.scope !== sketchScope) setInk(null); }, [ink, sketchScope]);
  const rawBottomShow = bottomVisibility(sketch ? 'hidden' : effectiveBottomStop);
  const bottomShow = {
    ...rawBottomShow,
    droneTools: rawBottomShow.droneTools && (simple || !dismissed.includes('droneTools')),
    droneEntry: rawBottomShow.droneEntry && (simple || !dismissed.includes('droneTools')),
    shortcuts: rawBottomShow.shortcuts && (simple || !dismissed.includes('shortcuts')),
    stepBar: rawBottomShow.stepBar && (simple || !dismissed.includes('stepGuide')),
  };
  // Kept so the existing phone auto-collapse effect and every other read still work unchanged.
  const chromeCollapsed = !topShow.wizard;
  // THE UI VERSION, read reactively — presentation only, per lib/ui-version.ts's boundary. In
  // 'cards' the slim chrome bar carries the 2.0 numbered stepper (every step visible and
  // tappable) instead of the prev/next mini-nav; nothing about step semantics changes, it is
  // the same setStep the arrows call.
  const [cardsUi, setCardsUi] = useState(DEFAULT_UI_VERSION === 'cards');
  const [phoneActionsOpen, setPhoneActionsOpen] = useState(false);
  useEffect(() => {
    const sync = () => setCardsUi(uiVersion() === 'cards');
    sync();
    window.addEventListener(UI_VERSION_EVENT, sync);
    return () => window.removeEventListener(UI_VERSION_EVENT, sync);
  }, []);
  const setChromeCollapsed = useCallback((v: boolean | ((p: boolean) => boolean)) => {
    setTopStop((prev) => {
      const want = typeof v === 'function' ? v(prev !== 'full') : v;
      // One-directional by contract: the auto-collapse may fold the wizard away, never restore it
      // mid-drawing, and never take the header with it.
      return want ? (prev === 'full' ? 'slim' : prev) : 'full';
    });
  }, []);
  // Phone-only: auto-collapse the instant the farmer starts actually interacting with the
  // canvas (a real drag, or a map scroll/zoom) — see the effect below, wired to canvasWrapRef.
  // Deliberately one-directional (only ever sets chromeCollapsed(true), never false): restoring
  // is the farmer's own tap on the existing "Show steps" control in the slim bar. Auto-restoring
  // when the gesture ends would flicker the chrome mid-drawing, which is the one thing the spec
  // for this explicitly rules out.
  const [desktopPanelLayout, setDesktopPanelLayout] = useState<DesktopPanelLayout>(DEFAULT_DESKTOP_PANEL_LAYOUT);
  const [workspaceMode, setWorkspaceMode] = useState<DesignWorkspaceMode>(DEFAULT_DESIGN_WORKSPACE_MODE);
  const rivierMap = rivierPractice && canvasState?.siteId === RIVIER_UITSIG_SITE_ID;
  const [satellite, setSatellite] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(0);
  useEffect(() => {
    const measure = () => setViewportWidth(window.innerWidth);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  // One obvious right-hand Layers panel for Rivier Uitsig across BOTH Simple and All-tools desktop
  // widths down to 960 px; narrower screens and phones use RivierLayers's scrollable drawer.
  const rivierDock = rivierMap && !isPhone && viewportWidth >= RIVIER_DOCK_MIN_WIDTH && bottomShow.tools;
  const [rivierAdvancedLayers, setRivierAdvancedLayers] = useState<HTMLDivElement | null>(null);
  const [wide, setWide] = useState(true);
  const [alternative, setAlternative] = useState(false);
  const aerial = useRivierSatellite(rivierMap && !safeMode.active && canvasState.step !== 'glossy' ? frame : null, wide, alternative);
  const effectiveWorkspaceMode = visiblePanelMode(simple ? DEFAULT_DESIGN_WORKSPACE_MODE : workspaceMode, bottomShow.tools);
  const lastPanelStop = useRef<BottomStop>('full');
  useEffect(() => {
    if (effectiveBottomStop !== 'hidden') lastPanelStop.current = effectiveBottomStop;
  }, [effectiveBottomStop]);
  const gardenLayers = !rivierMap && (!simple || isPhone || simpleLayers);
  // A split desktop window needs the same minimum working map as Rivier, even when
  // both saved widths were set on a much larger monitor. Keep the saved sizes intact.
  const gardenDock = gardenLayers && !isPhone && effectiveWorkspaceMode === 'docked';
  const dockLayout = rivierDock || gardenDock ? computeRivierDesktopPanelLayout(viewportWidth, desktopPanelLayout, {
      elementsMin: DESKTOP_ELEMENTS_PANEL_MIN,
      elementsMax: DESKTOP_ELEMENTS_PANEL_MAX,
      layersMin: DESKTOP_LAYERS_PANEL_MIN,
      layersMax: DESKTOP_LAYERS_PANEL_MAX,
    }) : undefined;
  const effectiveDesktopPanelLayout: DesktopPanelLayout = dockLayout ?? desktopPanelLayout;
  const elementsReservedPx = reservedDesktopPanelSpace(effectiveWorkspaceMode, effectiveDesktopPanelLayout.elements);
  const layersReservedPx = dockLayout ? reservedDesktopPanelSpace('docked', dockLayout.layers) : 0;
  useEffect(() => {
    try { setDesktopPanelLayout(restoreDesktopPanelLayout(window.localStorage.getItem(DESIGN_PANEL_LAYOUT_KEY))); }
    catch { /* default panel widths keep the canvas useful when storage is unavailable */ }
    try { setWorkspaceMode(restoreDesignWorkspaceMode(window.localStorage.getItem(DESIGN_WORKSPACE_MODE_KEY))); }
    catch { /* the balanced docked layout is always a safe fallback */ }
  }, []);
  const setDesktopPanelWidth = useCallback((panel: keyof DesktopPanelLayout, width: number) => {
    setDesktopPanelLayout((previous) => {
      const next = { ...previous, [panel]: width };
      try { window.localStorage.setItem(DESIGN_PANEL_LAYOUT_KEY, JSON.stringify(next)); } catch { /* view preference only */ }
      return next;
    });
  }, []);
  const changeWorkspaceMode = useCallback((next: DesignWorkspaceMode) => {
    setWorkspaceMode(next);
    try { window.localStorage.setItem(DESIGN_WORKSPACE_MODE_KEY, next); } catch { /* view preference only */ }
  }, []);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const [phonePaletteElement, setPhonePaletteElement] = useState<HTMLDivElement | null>(null);
  const [advisorVisibleRegion, setAdvisorVisibleRegion] = useState<AdvisorVisibleRegion | null>(null);
  useEffect(() => {
    if (!isPhone || !canvasWrapRef.current) { setAdvisorVisibleRegion(null); return; }
    return observeDesignAdvisorLayout({ canvas: canvasWrapRef.current, sheet: phonePaletteElement,
      onChange: next => setAdvisorVisibleRegion(previous => previous?.topInset === next?.topInset
        && previous?.bottomInset === next?.bottomInset && previous?.availableHeight === next?.availableHeight ? previous : next) });
  }, [isPhone, phonePaletteElement, hasSite]);
  useEffect(() => {
    if (!isPhone) return;
    const el = canvasWrapRef.current;
    if (!el) return;
    const DRAG_THRESHOLD_PX = 6;
    let pending: { x: number; y: number; pointerId: number } | null = null;
    const onPointerDown = (e: PointerEvent) => {
      pending = { x: e.clientX, y: e.clientY, pointerId: e.pointerId };
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pending || pending.pointerId !== e.pointerId) return;
      const dx = e.clientX - pending.x;
      const dy = e.clientY - pending.y;
      if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        setChromeCollapsed(true);
        pending = null; // fire once per gesture, not on every subsequent pointermove
      }
    };
    const onPointerEnd = () => {
      pending = null;
    };
    // Map scroll/zoom (wheel on desktop trackpads/mice that happen to be under the phone
    // breakpoint, e.g. a narrowed browser window; touch pinch-zoom goes through pointerdown/move
    // above instead) — collapses immediately, no drag distance to clear.
    const onWheel = () => setChromeCollapsed(true);
    el.addEventListener('pointerdown', onPointerDown, { passive: true });
    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('pointerup', onPointerEnd, { passive: true });
    el.addEventListener('pointercancel', onPointerEnd, { passive: true });
    el.addEventListener('wheel', onWheel, { passive: true });
    return () => {
      el.removeEventListener('pointerdown', onPointerDown);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerup', onPointerEnd);
      el.removeEventListener('pointercancel', onPointerEnd);
      el.removeEventListener('wheel', onWheel);
    };
  }, [isPhone]);
  const [printOpen, setPrintOpen] = useState(false);
  // Set when a local save genuinely failed (device storage full). Must be shown — a silent
  // failure here is how a design's zones went missing while the header still said "Saved".
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  // Per-layer glossy preview overlay: when non-null, show the strict glossy render scoped to
  // this layer over the studio, without leaving the current step. null = closed.
  const [previewFilter, setPreviewFilter] = useState<GlossyLayerFilter | null>(null);
  // Zone ADVICE (the guidance half of the hybrid): Lima's spatial suggestions shown as short
  // text advice the farmer taps to ARM a zone chip and then draws themselves — never committed.
  const [zoneAdvice, setZoneAdvice] = useState<ZoneAdvicePin[]>([]);

  const undoStack = useRef<DesignCanvasState[]>([]);
  const redoStack = useRef<DesignCanvasState[]>([]);
  // False until we know what (if anything) the cloud holds for this site — i.e. until the
  // reconcile below has settled, or we've established there is no cloud to reconcile with
  // (signed out). Gates AUTOMATIC persists only; a farmer's own edits are never gated. See
  // persistMigration in the frame effect for why.
  const cloudSettled = useRef(false);
  const siteId = useMemo(
    () => designSiteIdFromLocation(hasSite ? ({ lat, lon } as LocationData) : null),
    [hasSite, lat, lon],
  );

  useEffect(() => {
    setFullVersion(previous => previous && previous.owner === user?.uid && previous.entry.siteId === siteId ? previous : null);
  }, [user?.uid, siteId]);

  // Opening a shared analysis link only adjusts this view. The sync clock,
  // drawing history and active photo stay entirely outside the controls.
  const analysisQuery = params.get('analysis');
  const [analysis, setAnalysis] = useState(() => analysisView(analysisQuery));
  const terrainStep = canvasState?.step;
  // A hidden plot must stay hidden when the grower opens the Planting preview.
  // Never send this view back to storage or remove its separately placed items.
  const previewCanvasState = useMemo(() => {
    if (!canvasState || canvasState.step !== 'planting' || plantingSublayerVisibility.staple_garden) return canvasState;
    return { ...canvasState, zones: canvasState.zones.filter(z => z.feature !== 'staple_garden') };
  }, [canvasState, plantingSublayerVisibility.staple_garden]);
  const lastLink = useRef('');
  useEffect(() => {
    if (!terrainStep || rivierPractice) return;
    // Apply explicit link overlays once. Changing views must not replay the link.
    const link = JSON.stringify([user?.uid, siteId, analysisQuery]);
    const linked = lastLink.current !== link && analysisQuery !== null;
    lastLink.current = link;
    const next = analysisView(linked ? analysisQuery : null);
    const defaults = applyStepFocus(terrainStep);
    setAnalysis(next);
    setActiveLayers(linked ? {...defaults, sector:next.sector, contours:next.contours} : defaults);
    setWaterInfrastructureVisibility(DEFAULT_WATER_INFRASTRUCTURE_VISIBILITY);
    // Earthworks borrows individual beds and trees, never a planted field wash.
    setPlantingSublayerVisibility(terrainStep === 'earthworks'
      ? { ...DEFAULT_PLANTING_SUBLAYER_VISIBILITY, staple_garden: false }
      : DEFAULT_PLANTING_SUBLAYER_VISIBILITY);
    setLayerElementVisibility({});
  }, [terrainStep, siteId, user?.uid, rivierPractice, analysisQuery]);
  const analysisControls = !rivierPractice && hasSite ? {
    lat, view:{...analysis, sector:activeLayers.sector, contours:activeLayers.contours},
    change:(view:AnalysisView) => {
      setAnalysis(view);
      setActiveLayers(prev => ({ ...prev, sector:view.sector, contours:view.contours }));
    },
  } : undefined;

  const site: SiteCtx | null = useMemo(() => {
    if (!locationData) return null;
    return {
      windFromSummer: locationData.climate?.windFromSummer,
      slopeDeg: locationData.elevation?.slopeDeg,
      aspectLabel: locationData.elevation?.aspectLabel,
      rainfallMm: locationData.rainfall?.annual,
      biome: locationData.biome?.name,
      slopePct: locationData.elevation?.slopePct,
    };
  }, [locationData]);

  // Full sector context (slope + climate) for the deterministic Sector sheet (plan-set 02). A
  // superset of {biome, rainfallMm}, so it also feeds buildPhasePlan/buildDesignBrief unchanged.
  const glossySite: SectorSite | null = useMemo(() => {
    if (!locationData) return null;
    return {
      biome: locationData.biome?.name,
      rainfallMm: locationData.rainfall?.annual,
      monthlyRainfallMm: locationData.rainfall?.monthly,
      rainfallPattern: locationData.rainfall?.pattern ?? locationData.biome?.rainfallPattern,
      elevation: locationData.elevation
        ? {
            slopeDeg: locationData.elevation.slopeDeg,
            slopePct: locationData.elevation.slopePct,
            aspectDeg: locationData.elevation.aspectDeg,
            aspectLabel: locationData.elevation.aspectLabel,
            sampleBaselineM: locationData.elevation.sampleBaselineM,
            directionConfidence: locationData.elevation.directionConfidence,
          }
        : undefined,
      climate: locationData.climate
        ? {
            windFromSummer: locationData.climate.windFromSummer,
            windFromWinter: locationData.climate.windFromWinter,
            windSpeed: locationData.climate.windSpeed,
            minTemp: locationData.climate.minTemp,
            maxTemp: locationData.climate.maxTemp,
          }
        : undefined,
    };
  }, [locationData]);

  // Direct Design Studio links must analyse their own coordinates. Previously this page only
  // consumed a cache populated by the main map, so a newly-opened property silently rendered a
  // generic regional Sector sheet with no slope/aspect. Show cached data immediately, then always
  // refresh it in the background so every property's sun, terrain and climate evidence is its own.
  useEffect(() => {
    if (!hasSite) return;
    if (getSampleWorkspace() === 'rivier-uitsig' || isFictionalSampleLocation(lat, lon)) {
      setLocationData(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setLocationData(readCachedLocationData(lat, lon));

    paidApiHeaders()
      .then((headers) => fetch(`/api/location-data?lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`, {
        cache: 'no-store',
        signal: controller.signal,
        headers,
      }))
      .then(async (res) => {
        if (!res.ok) throw new Error(`Location analysis failed (${res.status})`);
        return res.json() as Promise<LocationData>;
      })
      .then((data) => {
        if (cancelled) return;
        cacheLocationData(lat, lon, data);
        setLocationData(data);
      })
      .catch(() => {
        // Keep the cached result, if any. The Sector sheet's evidence status explicitly lists
        // anything missing instead of inventing a slope or climate direction.
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [hasSite, lat, lon]);

  const readBackground = useCallback(async (url: string, target: DesignCanvasState['frame']) => {
    if (!registeredBaseId(url)) return fetchImageAsDataUrl(url);
    const { registeredPhotoPixels } = await import('@/lib/studio-registered-base');
    return registeredPhotoPixels(url,siteId,target,user);
  }, [siteId,user]);

  // Auth and cloud reconciliation can restart the view while the same frame's
  // pixels are still downloading. Give all those readers the same request.
  // Every satellite picture arrives already moved by the shift saved for the provider that painted
  // it, so the canvas, the sheets and the AI guides all read the same lined-up pixels.
  type SatellitePicture = Awaited<ReturnType<typeof fetchStudioBasemap>> & { painted: { eastM: number; northM: number } };
  const pendingSatellite = useRef(new Map<string, Promise<SatellitePicture>>());
  const readSatellite = useCallback((target: DesignCanvasState['frame'], mapboxUrl: string, shifts: SatelliteShifts | undefined) => {
    const esri = savedShift(shifts, 'esri'), mapbox = savedShift(shifts, 'mapbox');
    const view = shiftedFrame(target, esri), other = shiftedFrame(target, mapbox);
    const otherUrl = mapboxUrl && other !== target
      ? buildSatelliteUrl(other.centerLng, other.centerLat, other.zoom, other.imgW, other.imgH, process.env.NEXT_PUBLIC_MAPBOX_TOKEN ?? '')
      : mapboxUrl;
    const key = JSON.stringify([view.centerLng, view.centerLat, view.zoom, view.imgW, view.imgH, otherUrl]);
    const pending = pendingSatellite.current.get(key);
    if (pending) return pending;
    const load = fetchStudioBasemap(view, otherUrl, fetchImageAsDataUrl).then((picture) => ({ ...picture,
      painted: savedShift(shifts, providerOfCredit(picture.attribution)) ?? NO_SHIFT }));
    pendingSatellite.current.set(key, load);
    const settle = () => { if (pendingSatellite.current.get(key) === load) pendingSatellite.current.delete(key); };
    void load.then(settle, settle);
    return load;
  }, []);

  useEffect(() => {
    if (!editVersion || authLoading || !hasSite || versionSaver.current) return;
    const uid = user?.uid;
    if (!uid) { setVersionProblem('Sign in to edit this saved version.'); return; }
    let live = true;
    setVersionProblem(null);
    void (async () => {
      const { listStudioVersions, openStudioVersion, updateStudioVersion } = await import('@/lib/studio-version-store');
      const entry = (await listStudioVersions(uid, siteId)).find(row => row.id === editVersion.id);
      if (!entry) throw new Error('This saved version is not available for this garden.');
      const plan = await openStudioVersion(uid, entry);
      if (!live) return;
      const saver = createVersionSaver(entry, plan, (held, state) => updateStudioVersion(uid, held, state));
      saver.listen(setVersionStatus);
      versionSaver.current = saver;
      setVersionOpened({ name: entry.name });
    })().catch(e => { if (live) setVersionProblem(e instanceof Error ? e.message : 'Could not open this version.'); });
    return () => { live = false; };
  }, [editVersion, authLoading, user?.uid, hasSite, siteId]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (versionSaver.current?.pending()) event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);
  // The one place an edit is stored. A version session never reaches the working drawing.
  const persistEdit = useCallback((state: DesignCanvasState): DesignCanvasState | null => {
    if (!editVersion) return persistCanvasState(state);
    return versionSaver.current?.save(state) ?? null;
  }, [editVersion]);

  // Load traced layers + build the canvas frame.
  useEffect(() => {
    if (!hasSite) return;
    const saver = versionSaver.current;
    if (editVersion && !saver) return;
    const readCanvas = () => saver ? saver.state() : loadCanvasState(siteId);

    // Tracks the frame centre/zoom the satellite was last fetched for, so a refresh only
    // clears/refetches the (large, flicker-prone) satellite image when the frame actually
    // moved — not on every DESIGN_CANVAS_CHANGED_EVENT (e.g. a farmer dragging an item).
    let previousRegistration: string | null = null;
    let lastFetchedFrame: Pick<CanvasFrame, 'centerLng' | 'centerLat' | 'zoom' | 'imgW' | 'imgH'> | null = null;
    let previousMode: ReturnType<typeof designBaseMode> | undefined;

    const refresh = (evt?: Event) => {
      // Ignore change events this page itself caused (its own saveCanvasState calls) —
      // this page's state is already current, so re-running the full refresh (incl.
      // re-deriving refLayers/frame and possibly refetching the satellite) is pure
      // self-inflicted flicker.
      if (evt?.type === DESIGN_CANVAS_CHANGED_EVENT && selfSaveInProgress) return;

      // Deleted from an assistant while this page was open. The copy still in memory must go too,
      // or the next tap would save the deleted drawing back as a new edit.
      const gardenRemoved = (evt as CustomEvent<{ removedSiteId?: string }> | undefined)?.detail?.removedSiteId === siteId;

      const practiceBlankBase = getSampleWorkspace() === 'rivier-uitsig';
      const saved0 = loadDesignStudioState(siteId);
      const mergedAll = mergeFarmShapesIntoDesignState(readLocalFarmShapes(), saved0, siteId);
      // The main map stores traced shapes GLOBALLY, so mergedAll can contain another
      // site's geometry. Keep only layers near THIS site (~2 km) — otherwise a far-away
      // site inherits a foreign boundary and the satellite fits to the wrong ground.
      const NEAR_DEG = 0.02;
      const nearLayers = mergedAll.layers.filter((l) => {
        const c = ringFromGeometry(l.geometry)[0] ?? lineFromGeometry(l.geometry)[0];
        if (!c) return false;
        return Math.abs(c[1] - lat) < NEAR_DEG && Math.abs(c[0] - lon) < NEAR_DEG;
      });
      const merged = { ...mergedAll, layers: nearLayers };
      setLayers(merged.layers);

      let boundaryLayer =
        merged.layers.find((l) => l.layerType === 'property_boundary' && l.approved) ??
        merged.layers.find((l) => l.layerType === 'property_boundary');
      if (!boundaryLayer && !practiceBlankBase) {
        // The merge classifies the GLOBALLY-largest shape as property_boundary — which may
        // belong to another site and get dropped by the near-site filter above. Promote the
        // largest NEAR land polygon so this site still has a working boundary (fit, refs,
        // suggestions) instead of erroring "trace your boundary first".
        boundaryLayer = [...merged.layers]
          .filter((l) => l.layerType !== 'water_body' && ringFromGeometry(l.geometry).length >= 3)
          .sort((a, b) => b.areaM2 - a.areaM2)[0];
      }
      const houseLayer =
        merged.layers.find((l) => (l.layerType === 'roof' || l.layerType === 'structure') && l.approved) ??
        merged.layers.find((l) => l.layerType === 'roof' || l.layerType === 'structure');
      const driveLayer =
        merged.layers.find((l) => l.layerType === 'access' && l.approved) ??
        merged.layers.find((l) => l.layerType === 'access');

      const { frame: frameNoImg, url, project } = saver
        ? savedFrameSource(saver.state().frame)
        : computeCanvasFrame(merged.layers, lat, lon);

      const boundaryRing = ringFromGeometry(boundaryLayer?.geometry).map((c) => project(c));
      const houseRing = ringFromGeometry(houseLayer?.geometry).map((c) => project(c));
      const driveIsArea = driveLayer?.geometry?.type === 'Polygon' || driveLayer?.geometry?.type === 'MultiPolygon';
      const driveLine = driveLayer
        ? (driveIsArea ? ringFromGeometry(driveLayer.geometry) : lineFromGeometry(driveLayer.geometry)).map((c) => project(c))
        : [];

      // Map-only base layers, projected into this frame — unchanged from before resolveBaseLayers
      // existed. Do NOT setRefLayers from this alone: a farmer who traced house/driveway/boundary
      // as a Studio ZoneShape (GroundFeatureKind) instead of on the main map needs those rings to
      // win, and the only place that state (canvasState.zones, post-migration) is known is inside
      // the setCanvasState resolution below — so resolveBaseLayers is called from each of its
      // branches instead of here. A farmer with no Studio base rings gets this object back
      // untouched (resolveBaseLayers's map fallback), so nothing changes for them.
      const mapRefLayers: MapRefLayers = {
        boundary: boundaryRing,
        house: houseRing,
        driveway: driveLine,
        drivewayClosed: driveIsArea,
      };

      // Build the tappable/adoptable traced layers: every near-site classified layer EXCEPT
      // the one used as the boundary fence (which stays a non-adopted reference). Access
      // shapes become polylines UNLESS the traced source is itself an AREA (a paved driveway
      // polygon), in which case they stay a polygon so adoption can produce a driveway ground
      // feature instead of a path; everything else a polygon (adopt → zone/item).
      // Geometry is projected here with the same project() the satellite fit uses, so the
      // adopted normalised coords line up pixel-for-pixel — no redraw, no drift.
      const boundaryFeatureId = boundaryLayer?.featureId;
      const traced: TracedLayer[] = [];
      for (const l of merged.layers) {
        if (boundaryFeatureId && l.featureId === boundaryFeatureId) continue;
        const isAccess = l.layerType === 'access';
        // A traced access shape can be a genuine polyline (a gate, a track) OR an AREA (a paved
        // driveway polygon) — the same test driveIsArea uses above for refLayers.driveway. Losing
        // this distinction here (the old `render = isAccess ? 'line' : 'polygon'`, which forced
        // EVERY access shape to 'line' regardless of its geometry) is why adopting a polygon
        // driveway always produced a walking-path LineShape — DesignCanvas.adoptTracedLayer had no
        // way left to tell the two apart (docs/RENDER-INVESTIGATION-2026-07-20.md, studio-only).
        const isAccessArea = isAccess && (l.geometry?.type === 'Polygon' || l.geometry?.type === 'MultiPolygon');
        const rawCoords = isAccess
          ? (isAccessArea ? ringFromGeometry(l.geometry) : lineFromGeometry(l.geometry))
          : ringFromGeometry(l.geometry);
        if (rawCoords.length === 0) continue;
        const points = rawCoords.map((c) => project(c));
        const render: TracedLayer['render'] = isAccess && !isAccessArea ? 'line' : 'polygon';
        if (render === 'polygon' && points.length < 3) continue;
        if (render === 'line' && points.length < 2) continue;
        traced.push({
          featureId: l.featureId,
          name: l.name,
          layerType: l.layerType,
          color: l.color,
          render,
          points,
        });
      }
      setTracedLayers(traced);

      // A previously-saved "import your own photo" base (lib/design-canvas.ts CustomBaseImage)
      // overrides both the satellite tile AND its GPS-derived mPerPx. Read directly here — rather
      // than waiting for the setCanvasState resolution below — so a fresh page load (or another
      // tab/device's refresh) shows the farmer's own photo immediately instead of flashing the
      // satellite tile in first. A farmer who never uploads a photo gets undefined/null here and
      // every branch below behaves exactly as it did before this feature existed.
      const savedForBase = readCanvas();
      const savedBaseMode = practiceBlankBase ? 'blank' : designBaseMode(savedForBase);
      const customBase = savedBaseMode === 'photo' ? (savedForBase?.customBase ?? null) : null;
      // The farmer's own scale correction rides on top of whichever base is in play, so it must be
      // re-applied every time the frame is rebuilt — otherwise a reload silently reverts him to the
      // projection's metres, which is the very number he corrected.
      const savedScale = savedForBase?.scaleFactor;
      const withScale = <T extends { mPerPx: number }>(f: T): T => ({ ...f, mPerPx: scaledMPerPx(f.mPerPx, savedScale) });
      const practiceBase = (state: DesignCanvasState): DesignCanvasState => {
        if (!practiceBlankBase || designBaseMode(state) === 'blank') return state;
        return setDesignBaseMode(state, 'blank', activeBaseMPerPx(state, withScale(frameNoImg).mPerPx));
      };
      // A CUSTOM BASE CARRIES ITS OWN SCALE AND MUST NOT INHERIT THE SATELLITE'S CORRECTION.
      // scaleFactor is the farmer's correction to the SATELLITE's metres — measured against
      // satellite pixels. customBase.mPerPx comes from their two-point calibration on the drone
      // photo itself, which is already the truth for that image. Multiplying one by the other
      // scaled the photo by a number with nothing to do with it. Worse, the two code paths
      // disagreed: loadCustomBase set mPerPx raw while the branches below set it scaled, so the
      // photo's scale depended on whether the image fetch resolved before or after the frame
      // update — the same import could land at two different sizes on two loads, and no amount
      // of re-importing would settle it (Rory: "i couldnt adjust it once inserted").
      const baseMPerPx = (f: typeof frameNoImg) => activeBaseMPerPx(
        savedForBase,
        scaledMPerPx(f.mPerPx, savedScale),
      );
      const loadCustomBase = (targetFrame: typeof frameNoImg) => {
        if (!customBase) return;
        if (loadedCustomBaseUrlRef.current === customBase.url) return;
        const token = baseRequestRef.current;
        noteCrashPhase(window.localStorage, safeMode.key, 'downloading your photo');
        readBackground(customBase.url,targetFrame)
          .then((dataUrl) => {
            // The farmer switched base while this was in flight. Writing now would put these
            // pixels under the OTHER base's metres-per-pixel — see baseRequestRef.
            if (baseRequestRef.current !== token) return;
            // Keep the UNALIGNED original: every later nudge or rotation re-bakes from this, so
            // adjusting is a local redraw rather than a download, and repeated adjustments can
            // never compound one bake on top of the last. The alignment itself is applied by the
            // bake effect, which this bump wakes.
            customBaseSourceRef.current = { url: customBase.url, dataUrl };
            setCustomBaseSourceRev((r) => r + 1);
            loadedCustomBaseUrlRef.current = customBase.url;
            // mPerPx and the pixels are written TOGETHER, always. Splitting them is how a base
            // ends up measured by the other base's scale.
            setFrame((prev) => (prev ? { ...prev, satDataUrl: dataUrl, satAttribution: '', mPerPx: customBaseMPerPx(customBase) } : prev));
          })
          .catch(() => {
            if (baseRequestRef.current !== token) return;
            setFrame((prev) => (prev ? { ...prev, satDataUrl: null } : prev));
            // The photo never arrived, so the bake that would normally mark the heavy work done
            // will never run. Nothing dangerous was allocated; the settle clock may start.
            setBaseHeavyDone(true);
          });
      };
      // The satellite is fetched EVEN WHEN the farmer is on their own photo, and kept beside it as
      // the underlay. That is what gives a nudge something to be relative to: previously the photo
      // REPLACED the satellite, so "switch to satellite" read as "throw my photo away" and there
      // was no second image to line the first one up against.
      const loadUnderlay = (targetFrame: typeof frameNoImg) => {
        if (!customBase) return;
        const request = baseRequestRef.current;
        const key = `${targetFrame.centerLng},${targetFrame.centerLat},${targetFrame.zoom},${JSON.stringify(savedForBase?.satelliteShift)}`;
        if (loadedUnderlayKeyRef.current === key) return;
        noteCrashPhase(window.localStorage, safeMode.key, 'downloading the satellite backdrop');
        readSatellite(targetFrame, url, savedForBase?.satelliteShift)
          .then(({ dataUrl, attribution }) => {
            if (request !== baseRequestRef.current) return;
            loadedUnderlayKeyRef.current = key;
            setFrame((prev) => (prev ? { ...prev, underlayDataUrl: dataUrl, underlayAttribution: attribution } : prev));
          })
          // The user's own photo remains usable without the reference underlay.
          .catch(() => {});
      };

      // Only touch the satellite (clear + refetch) when the frame centre/zoom actually
      // changed — otherwise keep whatever is already loaded and just update the non-image
      // frame fields, so an unrelated refresh (e.g. an external canvas-state change) can't
      // flash the satellite out and back in.
      // A remote assistant can change the background without moving the frame.
      // Invalidate pending pixels so a late satellite result cannot paint over a new flight.
      const registration = customBase && registeredBaseId(customBase.url);
      const switched = previousRegistration !== registration;
      previousRegistration = registration;
      const frameMoved =
        switched || previousMode !== savedBaseMode || !lastFetchedFrame ||
        lastFetchedFrame.imgW !== frameNoImg.imgW || lastFetchedFrame.imgH !== frameNoImg.imgH ||
        lastFetchedFrame.centerLng !== frameNoImg.centerLng ||
        lastFetchedFrame.centerLat !== frameNoImg.centerLat ||
        lastFetchedFrame.zoom !== frameNoImg.zoom;

      previousMode = savedBaseMode;
      if (frameMoved) {
        baseRequestRef.current++;
        setSatelliteFailed(false);
      }
      if (frameMoved && (switched || registration)) {
        loadedCustomBaseUrlRef.current = null;
        customBaseSourceRef.current = null;
        loadedUnderlayKeyRef.current = null;
      }
      const generation = baseRequestRef.current;

      // SAFE MODE: THE DESIGN WITHOUT THE PIXELS (lib/crash-loop.ts). Skips the drone-photo
      // download, the satellite underlay and the supersampled bake — the three allocations that
      // make opening this page expensive — while every point the farmer drew loads normally.
      //
      // The metres come from activeBaseMPerPx, NOT from the blank branch below. Blank derives its
      // scale from the satellite projection, and handing a photo-based farm the satellite's metres
      // would silently rescale every area, spacing, tank size and price on the canvas and on all
      // nine sheets — the exact failure the base-request guard above exists to prevent. Safe mode
      // must cost the farmer their photograph for one load and nothing else.
      //
      // AN `else if` CHAIN, NOT AN EARLY RETURN. Everything below this block — the frame
      // migration and the setCanvasState that loads the farmer's zones, items and lines — must
      // still run. Returning here would open safe mode on an EMPTY design, which reads as "the
      // app lost my farm" and would be a far worse bug than the crash it is trying to survive.
      // Rivier's synthetic anchor gives the traced rings a shared frame. Querying
      // imagery at that point would show unrelated land under the practice beds.
      if (safeMode.active || practiceBlankBase) {
        lastFetchedFrame = frameNoImg;
        const metres = activeBaseMPerPx(savedForBase, withScale(frameNoImg).mPerPx);
        setFrame({ ...frameNoImg, mPerPx: metres, satDataUrl: null, underlayDataUrl: null });
        setBaseHeavyDone(true); // nothing heavy runs on a safe load — start the settle clock now
      } else if (frameMoved) {
        lastFetchedFrame = frameNoImg;
        if (savedBaseMode === 'blank') {
          // Blank is the printed-plan ground: no satellite or drone pixels, but the exact m/px
          // the farmer was using stays with the drawing. Never let this branch fall through to a
          // newly computed satellite frame — that would make the same visible beds measure anew.
          setFrame({ ...frameNoImg, mPerPx: baseMPerPx(frameNoImg), satDataUrl: null, underlayDataUrl: null });
          setBaseHeavyDone(true); // no pixels on a blank base either
        } else if (customBase) {
          setFrame((prev) => ({
            ...frameNoImg,
            mPerPx: customBaseMPerPx(customBase),
            satDataUrl: registration ? null : prev?.satDataUrl ?? null,
            satAttribution: registration ? undefined : prev?.satAttribution,
            underlayDataUrl: registration ? null : prev?.underlayDataUrl ?? null,
            underlayAttribution: registration ? undefined : prev?.underlayAttribution,
          }));
          loadCustomBase(frameNoImg);
          loadUnderlay(frameNoImg);
        } else if (!url && satelliteProvider() !== ESRI_PROVIDER) {
          // Local-only installs may have no imagery provider. No download is in progress,
          // so the crash guard can start its settle timer immediately.
          setFrame(withScale({ ...frameNoImg, satDataUrl: null }));
          setBaseHeavyDone(true);
        } else {
          setFrame(withScale({ ...frameNoImg, satDataUrl: null }));
          noteCrashPhase(window.localStorage, safeMode.key, 'downloading the satellite image');
          readSatellite(frameNoImg, url, savedForBase?.satelliteShift)
            .then(({ dataUrl, attribution, painted }) => {
              if (baseRequestRef.current !== generation) return;
              setPaintedShift(painted);
              setFrame(withScale({ ...frameNoImg, satDataUrl: dataUrl, satAttribution: attribution }));
            })
            .catch(() => { if (baseRequestRef.current === generation) setSatelliteFailed(true); })
            .finally(() => { if (baseRequestRef.current === generation) setBaseHeavyDone(true); });
        }
      } else {
        if (savedBaseMode === 'blank') {
          setFrame({ ...frameNoImg, mPerPx: baseMPerPx(frameNoImg), satDataUrl: null, underlayDataUrl: null });
        } else {
          setFrame((prev) => ({
            ...frameNoImg,
            mPerPx: baseMPerPx(frameNoImg),
            satDataUrl: prev?.satDataUrl ?? null,
            satAttribution: prev?.satAttribution,
            underlayDataUrl: prev?.underlayDataUrl ?? null,
            underlayAttribution: prev?.underlayAttribution,
          }));
          loadCustomBase(frameNoImg);
          loadUnderlay(frameNoImg);
        }
      }

      // A frame migration is DERIVED, not authored: it fires on its own whenever the satellite
      // frame is recomputed (e.g. the farm shapes arriving a moment after the page seeded), with
      // NO user action behind it. persistCanvasState restamps updatedAt and counts rev forward,
      // so auto-persisting one hands an automatic write the credentials of a real edit — enough
      // to out-rank, and erase, a good cloud copy. Two rules, both load-bearing:
      //
      //  1. Zero content never persists. On a browser with no local snapshot refresh() seeds
      //     `zones: []`; the frame then recomputes and this empty migration was auto-persisted
      //     with updatedAt=NOW, which can beat the async reconcile and push EMPTY to the cloud.
      //     An empty automatic push has nothing to save and everything to lose.
      //  2. Nothing persists until reconcile has settled. Rule 1 alone is NOT enough: the seed is
      //     not always empty (loadSiteElements pre-seeds items), and a seed carrying two tanks
      //     clears rule 1 while still out-ranking the farmer's real cloud design. Until we have
      //     seen what the cloud holds, this device has no standing to claim it is newest.
      //
      // Declining costs nothing: the migration still applies IN MEMORY, and the farmer's next
      // real edit persists it (handleChange counts rev forward from the migrated state). A
      // migration is re-derived from the saved geometry on the next load anyway.
      const persistMigration = (s: DesignCanvasState): DesignCanvasState => {
        if (editVersion || contentCountOf(s) === 0 || !cloudSettled.current) return s;
        return persistCanvasState(s) ?? s;
      };

      // Canvas state: load existing, or seed fresh from traced site elements on first visit.
      setCanvasState((prev) => {
        const existing = readCanvas();
        if (existing) {
          reconcileCanvasHistory(prev, existing, undoStack.current, redoStack.current);
          const base = practiceBase(existing);
          const migrated = migrateStateToFrame(base, frameNoImg, project);
          // resolveBaseLayers reads migrated.zones — the Studio's own ZoneShape rings, already
          // re-normalised into this frame — so a Studio boundary/house/driveway wins here exactly
          // as it will later when DesignGlossy/DesignPrint/phasing/water-system/producer-labels
          // read this same refLayers state.
          const resolved = resolveBaseLayers(migrated, mapRefLayers);
          setRefLayers(resolved);
          setHouseXY(centroidOf(resolved.house));
          // Keep the stamped copy (bumped rev) when a migration was actually persisted; fall back
          // to the unstamped one if the save failed or was declined above, so the page still
          // shows the design either way.
          if (migrated !== base) return persistMigration(migrated);
          return migrated;
        }
        if (prev && prev.siteId === siteId && !gardenRemoved) {
          const base = practiceBase(prev);
          const migratedPrev = migrateStateToFrame(base, frameNoImg, project);
          const resolved = resolveBaseLayers(migratedPrev, mapRefLayers);
          setRefLayers(resolved);
          setHouseXY(centroidOf(resolved.house));
          if (migratedPrev !== base) return persistMigration(migratedPrev);
          return migratedPrev;
        }

        const fresh = practiceBase(freshState(siteId, frameNoImg));
        reconcileCanvasHistory(prev, fresh, undoStack.current, redoStack.current);
        const siteElements = loadSiteElements(siteId);
        const items: PlacedItem[] = [];
        for (const el of siteElements) {
          const defId = SITE_ELEMENT_TO_DEF[el.type];
          if (!defId || !ELEMENTS_BY_ID[defId]) continue;
          const [x, y] = project([el.lon, el.lat]);
          items.push({ id: newId(), defId, x, y, label: el.label, note: el.note, status: 'proposed' });
        }
        const freshWithItems = { ...fresh, items };
        // fresh.zones is always [] (freshState seeds no zones — see freshState above), so this
        // resolves to mapRefLayers verbatim (source 'map'/'none' only). Still routed through
        // resolveBaseLayers rather than set directly, so first-visit and every later visit agree
        // on how a slot is decided.
        setRefLayers(resolveBaseLayers(freshWithItems, mapRefLayers));
        setHouseXY(centroidOf(houseRing));
        return freshWithItems;
      });
    };

    refresh();
    window.addEventListener(MAP_STATE_EVENT, refresh);
    window.addEventListener('storage', refresh);
    window.addEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
    return () => {
      baseRequestRef.current++;
      window.removeEventListener(MAP_STATE_EVENT, refresh);
      window.removeEventListener('storage', refresh);
      window.removeEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasSite, lat, lon, siteId, readBackground, readSatellite, imageRetry, versionOpened]);

  // Cloud sync for this site's canvas state — a SEPARATE effect (own deps, own lifecycle)
  // from the frame/refresh effect above, so a sync hiccup can never affect satellite fitting
  // or vice versa. Reconcile once per site (merges + applies any newer remote state, which
  // surfaces here via the DESIGN_CANVAS_CHANGED_EVENT listener above — no direct state
  // update needed), then keep listening live while this device has the site open. No-ops
  // entirely when signed out; localStorage-only behaviour is unchanged.
  useEffect(() => {
    const uid = user?.uid;
    // Auth is still resolving: we do not yet know whether a cloud copy exists, so the gate stays
    // SHUT. Treating "not signed in yet" as "no cloud" would reopen the very race being fixed —
    // uid arrives a tick later and the automatic write we just allowed pushes after all.
    if (authLoading) {
      cloudSettled.current = false;
      return;
    }
    if (!uid || !hasSite) {
      // Genuinely signed out / no site: no cloud copy is coming, so nothing is waiting on one.
      // Without this the gate would stay shut forever and local-only farmers would silently stop
      // getting their frame migrations saved.
      cloudSettled.current = true;
      return;
    }
    // A saved version neither receives nor sends working-drawing sync.
    if (editVersion) {
      cloudSettled.current = true;
      setReviewReady({uid, siteId});
      return;
    }
    cloudSettled.current = false;
    let cancelled = false;

    setReviewReady(null);
    reconcileDesignCanvas(siteId)
      .then((winner) => {
        if (cancelled || !winner || winner.siteId !== siteId) return;
        // USE THE WINNER. reconcile's own applyRemoteCanvasState → change-event → refresh() path
        // is the normal way this lands, but it has two holes: on a quota-starved device the
        // localStorage write silently fails and refresh() re-reads the STALE snapshot, and a
        // concurrent self-save suppresses the refresh entirely. Both leave the open page showing
        // a copy the cloud already ruled against — i.e. the rescue never arrives. Dropping the
        // return value was what made those holes unrecoverable.
        setCanvasState((prev) => {
          // Nothing seeded yet: the frame effect is about to read this straight out of
          // localStorage (reconcile already wrote it) and migrate it properly. Don't race it
          // with an unmigrated copy.
          if (!prev || prev.siteId !== siteId) return prev;
          if (prev === winner) return prev;
          // Same rule reconcile/push/the live listener use — the page is a fourth party to the
          // same race and must not out-rank them with its own private test. In particular this
          // is what stops a slow reconcile from clobbering edits the farmer made while it was in
          // flight (those carry a higher rev and win here).
          if (pickWinner(prev, winner) !== winner) return prev;
          reconcileCanvasHistory(prev, winner, undoStack.current, redoStack.current);
          // The winner was fitted to whatever frame its own device computed. Re-normalise it into
          // the frame THIS page is rendering, or the geometry lands in the wrong place. No-ops
          // (returns `winner` unchanged) when the frames match, which is the common case.
          return preserveCanvasNavigation(
            migrateStateToFrame(winner, prev.frame, projectorForFrame(prev.frame)),
            prev,
          );
        });
      })
      .catch(() => {})
      // Settled either way: a reconcile that FAILED must not hold the gate shut forever, or an
      // offline farmer would lose their migrations to a promise that never resolves.
      .finally(() => {
        if (!cancelled) {
          cloudSettled.current = true;
          setReviewReady({uid, siteId});
        }
      });

    const unsubscribe = subscribeDesignCanvasLive(siteId);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authLoading, user?.uid, hasSite, siteId, editVersion]);

  // Persist canvas state on change (with undo history), and re-run the advisor.
  const handleChange = useCallback(
    (updater: (prev: DesignCanvasState) => DesignCanvasState, applied?: (state: DesignCanvasState) => void,
      rejected?: (message: string) => void) => {
      const intent = readFieldBlockAllocations(fieldEditActor);
      // React can replay a queued field application. Reuse this action's exact
      // returned state instead of saving it twice or treating its own result as
      // an outside edit. Other canvas callers retain their existing semantics.
      const replay = applied ? new WeakMap<DesignCanvasState, DesignCanvasState>() : null;
      setCanvasState((prev) => {
        if (!prev) { rejected?.('The design is not available. Reopen it before adding fields.'); return prev; }
        // A genuinely new edit invalidates whatever future we might have redone back to —
        // standard undo/redo semantics. Without this, undo → edit → redo would silently
        // resurrect a stale future state the farmer never asked for.
        let next: DesignCanvasState;
        const allocations = readFieldBlockAllocations(fieldEditActor);
        try {
          assertFieldBlockAllocationsCurrent(intent);
          assertFieldBlockAllocationsCurrent(allocations);
          next = reconcileFieldBlockEdit(prev, updater(prev), fieldBlockAllocatedIds(allocations, prev));
          assertFieldBlockAllocationsCurrent(allocations);
          // Even a cached action must pass today's frame/source guard. A cache
          // is a duplicate-work receipt, never permission to reuse an old scale.
          const replayed = replay?.get(prev);
          if (replayed) return replayed;
          if (applied && next === prev) return prev;
        } catch (e) {
          setEditError((e as Error).message);
          rejected?.((e as Error).message);
          return prev;
        }
        setSaved(false);
        setEditError(null);
        let stamped: DesignCanvasState | null;
        try {
          assertFieldBlockAllocationsCurrent(allocations);
          stamped = persistEdit(next);
        } catch (e) { setEditError((e as Error).message); rejected?.((e as Error).message); return prev; }
        undoStack.current = [...undoStack.current, prev].slice(-MAX_UNDO);
        redoStack.current = [];
        setSaved(!!stamped);
        setSaveError(stamped ? null : t('designStorageFull'));
        // Hold the STAMPED state so the next edit counts rev up from what was actually saved.
        const result = stamped ?? next;
        replay?.set(prev, result);
        replay?.set(result, result);
        if (stamped) applied?.(result);
        else rejected?.('The field outlines could not be saved. Check the current design and available device space.');
        return result;
      });
    },
    [t, fieldEditActor, persistEdit],
  );

  // "Import your own photo" (Base step) — apply the farmer's calibrated photo as the base image
  // right away (no need to wait for the refresh effect's round trip), and persist it so it
  // survives a reload / follows to another device. Every existing tool (tracing, placed
  // elements, every plan sheet) only ever reads frame.satDataUrl + frame.mPerPx, so nothing else
  // needs to change for this to "just work" as the new base.
  const applyCustomBase = useCallback(
    (result: BasePhotoApplyResult) => {
      if (getSampleWorkspace() === 'rivier-uitsig') return;
      loadedCustomBaseUrlRef.current = result.url;
      loadedUnderlayKeyRef.current = null; // refetch the satellite to line the new photo up against
      // A freshly-imported photo arrives already aligned by the aligner itself, so its in-place
      // alignment starts at zero — and the preview IS the pristine original the re-bakes work from.
      customBaseSourceRef.current = { url: result.url, dataUrl: result.previewDataUrl };
      // FIT THE PHOTO TO THE DESIGN'S GROUND SCALE, don't redefine the ground scale from the photo.
      //
      // The two-point calibration says how many metres one baked pixel of THIS photo is worth. It
      // used to be written straight into the frame's metres-per-pixel — which silently redefined
      // what the whole frame measures. The design is stored in normalised 0..1 frame coordinates,
      // so it kept its pixels and changed its METRES: import a photo framed wider than the
      // satellite and the farm suddenly sat as a small patch in the middle of it (Rory, twice:
      // "still a problem inserting a photo out of scale!").
      //
      // The frame's ground meaning belongs to the satellite — Web-Mercator ground resolution,
      // times whatever correction the farmer measured with the ruler. So the calibration is used
      // to work out how much to ENLARGE the photo so its features match that scale, and the
      // frame's metres never move. The design keeps its ground correspondence, and the photo
      // arrives the right size against it.
      const { frame: satelliteFrame } = computeCanvasFrame(layers, lat, lon);
      const referenceMPerPx = scaledMPerPx(satelliteFrame.mPerPx, canvasState?.scaleFactor);
      const fitScale = Number.isFinite(referenceMPerPx) && referenceMPerPx > 0
        ? clampBaseScale(result.mPerPx / referenceMPerPx)
        : 1;
      handleChange((prev) => ({
        ...prev,
        baseMode: 'photo',
        useCustomBase: true,
        customBase: {
          url: result.url,
          mPerPx: result.mPerPx,
          uploadedAt: new Date().toISOString(),
          dx: 0,
          dy: 0,
          rotationDeg: 0,
          scale: fitScale,
        },
      }));
      // The frame keeps the ground scale the design was drawn against — customBaseMPerPx folds
      // the fit back out, so this equals referenceMPerPx whenever the fit was not clamped.
      setFrame((prev) => (prev
        ? {
          ...prev,
          mPerPx: customBaseMPerPx({ mPerPx: result.mPerPx, scale: fitScale }),
          satDataUrl: result.previewDataUrl,
          satAttribution: '',
        }
        : prev));
      setShowPhotoImport(false);
    },
    [handleChange, layers, lat, lon, canvasState?.scaleFactor],
  );

  // Paint-time alignment of the farmer's photo over the satellite. These write ONLY the display
  // fields on customBase — no item, zone, line or metre moves, which is what makes it safe to
  // offer as a free-hand nudge at all (see CustomBaseImage in lib/design-canvas.ts).
  //
  // THE BAKE IS DERIVED FROM THE SAVED ALIGNMENT, NEVER FIRED AT IT. The first cut re-baked
  // imperatively from the click handlers, which quietly made the handlers the only route to a
  // correct image — so every OTHER way the alignment can change left the saved value and the
  // painted pixels describing different things, with the eight plan sheets shipping whatever the
  // last imperative bake happened to leave behind:
  //   · undo/redo restored a different alignment and never repainted (before the bake existed,
  //     undo worked, because the canvas painted straight off customBase);
  //   · a cloud reconcile applying another device's alignment did the same;
  //   · a tap made before the photo finished downloading persisted the new angle against a bake
  //     that silently no-opped, and the late download then painted the OLD angle over it.
  // Keying an effect on the alignment itself makes all of that unrepresentable: whatever the
  // state says, the pixels follow, no matter who changed it.
  const [holdAlign, setHoldAlign] = useState<BaseAlignment | null>(null);
  const holdAlignRef = useRef<BaseAlignment | null>(null);
  const bakeTokenRef = useRef(0);
  useEffect(() => {
    const photo = designBaseMode(canvasState) === 'photo' ? canvasState?.customBase : null;
    if (!photo || !frame) return;
    const source = customBaseSourceRef.current;
    // The pristine original has not arrived yet. Whoever fetches it bumps customBaseSourceRev,
    // which re-runs this effect — baking from anything other than the original would stack one
    // transform on the last and walk the photo off the map.
    if (!source || source.url !== photo.url) return;
    // Bakes of different alignments take wildly different times: a zero alignment returns on the
    // next microtask while a rotation decodes and re-encodes a full-frame PNG. Without a
    // generation guard, "nudge too far, nudge back" lands the OUT bake last and ships pixels the
    // farmer already corrected.
    const token = bakeTokenRef.current + 1;
    bakeTokenRef.current = token;
    // The peak allocation of the whole page. If the next load's banner names this step, the
    // phone could download everything and died merging it — a different fix from a download kill.
    noteCrashPhase(window.localStorage, safeMode.key, 'merging your photo with the map');
    // While a button is held, the transient value is the one the farmer is watching — it has not
    // been persisted yet (see holdAlign), but it must still be what they SEE.
    const align = holdAlign ?? photo;
    bakeBaseAlignment(source.dataUrl, align, frame.imgW, frame.imgH, frame.underlayDataUrl)
      .then((baked) => {
        if (bakeTokenRef.current !== token) return;
        // RETURNING `prev` UNCHANGED IS LOAD-BEARING, not an optimisation. React bails out of a
        // state update that returns the identical object; handing back a fresh one every time
        // would re-fire this very effect, which would bake again — a loop that encodes a
        // full-frame PNG on every pass until the tab runs out of memory. That is exactly what
        // happened: Chrome killed the page with RESULT_CODE_HUNG.
        setFrame((prev) => (prev && prev.satDataUrl !== baked ? { ...prev, satDataUrl: baked } : prev));
      })
      // A failed bake leaves the previous image on screen, which is the last state the farmer
      // approved — strictly better than blanking their base over a redraw.
      .catch(() => {})
      // ON A PHOTO FARM, THIS IS THE MOMENT THE HEAVY WORK IS OVER. The bake is the peak
      // allocation of the whole page — it decodes the drone photo AND the underlay and encodes a
      // full-frame PNG — and it only starts once both downloads have landed. Surviving it is what
      // the crash-loop settle timer is allowed to measure from; a fixed timer from mount was
      // firing mid-download on 4G and wiping the streak before the killer ran (Ubhejane, 13 Aug).
      .finally(() => setBaseHeavyDone(true));
    // DEPEND ON THE FIELDS THIS BAKE READS, NEVER ON `frame` ITSELF. The effect writes to frame,
    // so depending on the whole object makes it its own trigger — the second half of the loop
    // above. Every field the bake actually uses is listed individually.
  }, [
    canvasState?.baseMode,
    canvasState?.useCustomBase,
    canvasState?.customBase,
    holdAlign,
    customBaseSourceRev,
    frame?.imgW,
    frame?.imgH,
    frame?.underlayDataUrl,
  ]);

  // The frame's metres must follow the SIZE the farmer is currently looking at, mid-gesture
  // included — otherwise the scale bar and every measurement lag a held resize by a whole
  // gesture and read as broken.
  useEffect(() => {
    const photo = designBaseMode(canvasState) === 'photo' ? canvasState?.customBase : null;
    if (!photo || !holdAlign) return;
    const live = customBaseMPerPx({ mPerPx: photo.mPerPx, scale: holdAlign.scale });
    setFrame((prev) => (prev && prev.mPerPx !== live ? { ...prev, mPerPx: live } : prev));
  }, [canvasState?.baseMode, canvasState?.useCustomBase, canvasState?.customBase, holdAlign]);

  // THE LIVE VALUE WHILE A BUTTON IS HELD DOWN. A held arrow fires many times a second, and
  // every one of those ticks going through handleChange would mean a localStorage write, a cloud
  // push and an UNDO ENTRY each — a two-second press would bury the farmer's real edit history
  // under fifty nudges and leave Undo useless. So a gesture accumulates here, un-persisted, and
  // commits exactly once when the button is released: one adjustment, one undo entry.

  const committedAlign = useCallback((): BaseAlignment => {
    const b = canvasState?.customBase;
    return {
      dx: b?.dx ?? 0,
      dy: b?.dy ?? 0,
      rotationDeg: b?.rotationDeg ?? 0,
      scale: b?.scale ?? 1,
    };
  }, [canvasState?.customBase]);

  // One step of any in-place control. Clamps, then updates only the transient value — the bake
  // effect repaints from it, so the farmer sees each step land without a single write to disk.
  const stepAlign = useCallback((patch: (a: BaseAlignment) => BaseAlignment) => {
    if (!canvasState?.customBase) return;
    const next = patch(holdAlignRef.current ?? committedAlign());
    const clamped: BaseAlignment = {
      dx: clampBaseNudge(next.dx),
      dy: clampBaseNudge(next.dy),
      rotationDeg: clampBaseRotation(next.rotationDeg),
      scale: clampBaseScale(next.scale),
    };
    holdAlignRef.current = clamped;
    setHoldAlign(clamped);
  }, [canvasState?.customBase, committedAlign]);

  // End of gesture: persist what the farmer arrived at, as a single edit.
  const commitAlign = useCallback(() => {
    const final = holdAlignRef.current;
    if (!final) return;
    holdAlignRef.current = null;
    setHoldAlign(null);
    handleChange((prev) => (prev.customBase
      ? { ...prev, customBase: { ...prev.customBase, ...final } }
      : prev));
  }, [handleChange]);

  const nudgeBase = useCallback((ddx: number, ddy: number) => {
    stepAlign((a) => ({ ...a, dx: (a.dx ?? 0) + ddx, dy: (a.dy ?? 0) + ddy }));
  }, [stepAlign]);

  // Resizing the photo IS a scale correction, so it deliberately moves the metres with it —
  // customBaseMPerPx folds `scale` into the frame's metres-per-pixel, which is what stops the
  // app measuring a picture at a size it is not being drawn at. A farmer whose calibration came
  // out too small can shrink the photo until its features sit on the satellite underneath, and
  // the areas and yields follow the correction instead of contradicting it.
  const scaleBase = useCallback((factor: number) => {
    stepAlign((a) => ({ ...a, scale: (a.scale ?? 1) * factor }));
  }, [stepAlign]);

  // Turning the photo, in place, without touching a single measurement — rotation preserves
  // distance, which is exactly why this control can exist where a scale handle never will.
  const rotateBase = useCallback((ddeg: number) => {
    stepAlign((a) => ({ ...a, rotationDeg: (a.rotationDeg ?? 0) + ddeg }));
  }, [stepAlign]);

  // LINING UP THE SATELLITE. The same gesture as the photo arrows, but it moves only the picture:
  // no point, metre or area changes. While a button is held, and until the refetch lands, the
  // canvas slides the picture it already has (satelliteOffset).
  const satelliteSource = designBaseMode(canvasState) === 'satellite' ? providerOfCredit(frame?.satAttribution) : null;
  const currentShift = savedShift(canvasState?.satelliteShift, satelliteSource);
  const wantedShift = holdShift ?? currentShift ?? NO_SHIFT;
  const pictureChecked = !holdShift && shiftChecked(canvasState?.satelliteShift, satelliteSource);
  const pictureMoved = wantedShift.eastM !== 0 || wantedShift.northM !== 0;
  const satelliteOffset = frame && satelliteSource ? shiftPixels(frame, paintedShift, wantedShift) : undefined;
  // Only "Yes, it lines up" confirms. A half-finished move must not pass the check before an AI map.
  const saveShift = useCallback((move: { eastM: number; northM: number }, confirmed = false) => {
    if (!satelliteSource) return;
    handleChange((prev) => ({ ...prev, satelliteShift: { ...prev.satelliteShift,
      [satelliteSource]: { ...clampShift(move), ...(confirmed ? { checkedAt: new Date().toISOString() } : {}) } } }));
  }, [handleChange, satelliteSource]);
  const nudgeSatellite = useCallback((eastM: number, northM: number) => {
    const from = holdShiftRef.current ?? currentShift ?? NO_SHIFT;
    const next = clampShift({ eastM: from.eastM + eastM, northM: from.northM + northM });
    holdShiftRef.current = next;
    setHoldShift(next);
  }, [currentShift]);
  const commitShift = useCallback(() => {
    const final = holdShiftRef.current;
    if (!final) return;
    holdShiftRef.current = null;
    setHoldShift(null);
    saveShift(final);
  }, [saveShift]);
  // Sheets and AI guides read the pixels themselves, so a moved picture is fetched again in its
  // new place. This one rule also covers undo, redo and a change from an assistant or another device.
  const savedEast = currentShift?.eastM ?? 0, savedNorth = currentShift?.northM ?? 0;
  const hasSatellitePicture = !!frame?.satDataUrl;
  useEffect(() => {
    if (!frame || !canvasState || !satelliteSource || !hasSatellitePicture || holdShift) return;
    if (savedEast === paintedShift.eastM && savedNorth === paintedShift.northM) return;
    const token = baseRequestRef.current + 1;
    baseRequestRef.current = token;
    readSatellite(frame, savedFrameSource(frame).url, canvasState.satelliteShift)
      .then(({ dataUrl, attribution, painted }) => {
        if (baseRequestRef.current !== token) return;
        setPaintedShift(painted);
        setFrame((prev) => (prev ? { ...prev, satDataUrl: dataUrl, satAttribution: attribution } : prev));
      })
      // Keeping the old pixels would put a picture known to be out of place on every sheet.
      .catch(() => {
        if (baseRequestRef.current !== token) return;
        setFrame((prev) => (prev ? { ...prev, satDataUrl: null } : prev));
        setSatelliteFailed(true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [satelliteSource, hasSatellitePicture, holdShift, savedEast, savedNorth, paintedShift, readSatellite,
    frame?.centerLng, frame?.centerLat, frame?.zoom]);

  // PRESS AND HOLD. One tap is one step (the tick fires immediately); keeping the button down
  // starts repeating after a short delay and accelerates, so crossing the whole useful range is
  // a press rather than fifty clicks.
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    commitAlign();
    commitShift();
  }, [commitAlign, commitShift]);

  const startHold = useCallback((tick: () => void) => {
    if (holdTimerRef.current !== null) clearTimeout(holdTimerRef.current);
    tick();
    const startedAt = performance.now();
    const schedule = (delay: number) => {
      holdTimerRef.current = setTimeout(() => {
        tick();
        const held = performance.now() - startedAt - HOLD_FIRST_DELAY_MS;
        const ramp = Math.min(1, Math.max(0, held / HOLD_RAMP_MS));
        schedule(HOLD_START_INTERVAL_MS + (HOLD_MIN_INTERVAL_MS - HOLD_START_INTERVAL_MS) * ramp);
      }, delay);
    };
    schedule(HOLD_FIRST_DELAY_MS);
  }, []);

  // A pointer released outside the button, a cancelled gesture, or an unmount must still stop the
  // repeat and save — otherwise the timer runs on against a control the farmer has let go of.
  useEffect(() => () => {
    if (holdTimerRef.current !== null) clearTimeout(holdTimerRef.current);
  }, []);

  // Bound to pointer events rather than onClick: onClick only fires on release, so a held button
  // would sit dead until let go. Leaving and cancelling both end the gesture, so dragging off a
  // button stops it rather than leaving it running.
  const holdProps = useCallback((tick: () => void) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      // Capture keeps the repeat alive if the finger slides slightly off the button, but it
      // THROWS for a pointer id the browser doesn't consider active. Letting that escape would
      // abort the handler before the repeat ever starts — the control would look dead.
      try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* not capturable */ }
      startHold(tick);
    },
    onPointerUp: stopHold,
    onPointerLeave: stopHold,
    onPointerCancel: stopHold,
  }), [startHold, stopHold]);

  // What the controls READ OUT. Mid-gesture this is the un-persisted value, so the degrees and
  // the percentage track the photo while a button is held instead of lagging a whole gesture.
  const liveAlign: BaseAlignment = holdAlign ?? committedAlign();

  // Opacity is the one adjustment that stays a live paint rather than being baked: it exists to
  // see the satellite THROUGH the photo while lining the two up, and a half-transparent photo is
  // a working state, never something a delivered sheet should inherit.
  const setBaseOpacity = useCallback((v: number) => {
    handleChange((prev) => (prev.customBase
      ? { ...prev, customBase: { ...prev.customBase, opacity: clampBaseOpacity(v) } }
      : prev));
  }, [handleChange]);

  const resetBaseAlign = useCallback(() => {
    handleChange((prev) => (prev.customBase
      ? { ...prev, customBase: { ...prev.customBase, dx: 0, dy: 0, rotationDeg: 0, scale: 1, opacity: 1 } }
      : prev));
  }, [handleChange]);

  // Switch back to the real satellite view — the farmer's uploaded photo stays saved
  // (customBase is left untouched; only the useCustomBase flag flips), so switching back to
  // "your photo" later needs no re-upload or re-calibration.
  const revertToSatellite = useCallback(() => {
    if (getSampleWorkspace() === 'rivier-uitsig') return;
    // Claim the base: any photo fetch already in flight now belongs to a base the farmer has
    // moved on from, and must not write its image (or its scale) when it lands.
    const token = baseRequestRef.current + 1;
    baseRequestRef.current = token;
    // The photo is no longer painted, so the loaded-photo marker must not claim it is — otherwise
    // switching back finds the fetch "already done" and never repaints.
    loadedCustomBaseUrlRef.current = null;
    handleChange((prev) => ({ ...prev, baseMode: 'satellite', useCustomBase: false }));
    const { frame: freshFrame, url: satUrl } = computeCanvasFrame(layers, lat, lon);
    // Re-apply the farmer's ruler calibration. Reverting used to hand back the raw projection
    // metres, silently discarding the correction they measured on their own wall — so switching
    // away from a photo and back gave a satellite at a different scale than the one they left
    // (Rory: "when i asked to revert it gave the previous models satlite"). Every other place
    // that rebuilds the frame already re-applies this; this one was the gap.
    const revertMPerPx = scaledMPerPx(freshFrame.mPerPx, canvasState?.scaleFactor);
    setFrame((prev) => (prev ? { ...prev, mPerPx: revertMPerPx, satDataUrl: null, underlayDataUrl: null,
      satAttribution: undefined, underlayAttribution: undefined } : prev));
    setSatelliteFailed(false);
    readSatellite(freshFrame, satUrl, canvasState?.satelliteShift)
      .then(({ dataUrl, attribution, painted }) => {
        if (baseRequestRef.current !== token) return;
        setPaintedShift(painted);
        setFrame((prev) => (prev ? { ...prev, satDataUrl: dataUrl, satAttribution: attribution, mPerPx: revertMPerPx } : prev));
      })
      .catch(() => { if (baseRequestRef.current === token) setSatelliteFailed(true); });
  }, [handleChange, layers, lat, lon, canvasState?.scaleFactor, canvasState?.satelliteShift, readSatellite]);

  // Blank is not an empty canvas. It is the same design on the paper ground used by the printed
  // sheets, with no photograph beneath it. Save the live scale before removing the pixels: on a
  // calibrated drone base that number is the farmer's measurement, not a value we may recreate
  // from Web Mercator after the fact.
  const useBlankBase = useCallback(() => {
    const mPerPx = frame?.mPerPx;
    if (!Number.isFinite(mPerPx) || !mPerPx || mPerPx <= 0) return;
    baseRequestRef.current += 1;
    handleChange((prev) => setDesignBaseMode(prev, 'blank', mPerPx));
    setFrame((prev) => (prev
      ? { ...prev, mPerPx, satDataUrl: null, underlayDataUrl: null, satAttribution: undefined, underlayAttribution: undefined }
      : prev));
  }, [frame?.mPerPx, handleChange]);

  // The other half of revertToSatellite, which never existed. Reverting keeps `customBase` on
  // purpose — the whole point is that the photo comes back without a re-upload or a
  // re-calibration — but nothing in the UI could turn it back on, so "Switch to satellite view"
  // was a one-way door and the only route back was a from-scratch import: re-pick the file,
  // re-align it, re-measure the wall (Rory: "i still cant toggle on satelite or drone once the
  // dorne is added"). See basePhotoControls in lib/design-canvas.ts for the invariant.
  //
  // Toggling normally costs no download: the satellite currently painted as the base IS the
  // underlay the photo wants behind it, so it moves across in memory instead of being refetched.
  const restoreCustomBase = useCallback(() => {
    if (getSampleWorkspace() === 'rivier-uitsig') return;
    const saved = canvasState?.customBase;
    if (!saved) return;
    // Claim the base, so a satellite fetch still in flight from a just-tapped "Satellite" cannot
    // land afterwards and paint the tile while these photo metres are in force.
    const token = baseRequestRef.current + 1;
    baseRequestRef.current = token;
    handleChange((prev) => ({ ...prev, baseMode: 'photo', useCustomBase: true }));
    loadedCustomBaseUrlRef.current = null;
    // Reverting cleared the underlay; if the toggle was flipped before its refetch landed there
    // is nothing to hand across, and the key must be cleared or loadUnderlay decides it already
    // fetched this frame and never runs — leaving the farmer aligning against a blank backdrop.
    setFrame((prev) => {
      const carried = prev?.underlayDataUrl ?? prev?.satDataUrl ?? null;
      if (!carried) loadedUnderlayKeyRef.current = null;
      return prev ? { ...prev, mPerPx: customBaseMPerPx(saved), underlayDataUrl: carried,
        underlayAttribution: prev.underlayDataUrl ? prev.underlayAttribution : prev.satAttribution } : prev;
    });
    readBackground(saved.url,canvasState.frame)
      .then((dataUrl) => {
        if (baseRequestRef.current !== token) return;
        // The pristine original goes in the ref; the bake effect applies the farmer's saved
        // alignment, so a photo that comes back comes back exactly as they left it.
        customBaseSourceRef.current = { url: saved.url, dataUrl };
        setCustomBaseSourceRev((r) => r + 1);
        loadedCustomBaseUrlRef.current = saved.url;
        setFrame((prev) => (prev ? { ...prev, satDataUrl: dataUrl, satAttribution: '', mPerPx: customBaseMPerPx(saved) } : prev));
      })
      // A photo that will not load must not leave the farmer on a satellite image being MEASURED
      // with the photo's metres-per-pixel — that is a silently wrong scale on every area and
      // yield. Going all the way back is the only consistent state, and revertToSatellite already
      // restores the projection metres and the right imagery provider.
      .catch(() => {
        if (baseRequestRef.current !== token) return;
        revertToSatellite();
      });
  }, [canvasState?.customBase, canvasState?.frame, handleChange, readBackground, revertToSatellite]);

  // Remove the photo from the design and go back to the satellite for good (Rory: "i just need a
  // delete drone photo button now"). Distinct from the Satellite toggle, which deliberately KEEPS
  // the photo so it can come back — this is the way to say "I am finished with that photo".
  //
  // It forgets the reference, not the uploaded file: the image stays in Storage, where it costs
  // nothing and cannot be lost by a mis-tap. Nothing about the DESIGN is touched — no item, zone,
  // line or metre — because the frame's ground scale never belonged to the photo in the first
  // place (see applyCustomBase), so the farm keeps its size on the satellite exactly as drawn.
  const deleteCustomBase = useCallback(async () => {
    if (getSampleWorkspace() === 'rivier-uitsig') return;
    const proceed = await appConfirm({
      message: t('designPhotoRemoveConfirm'),
      confirmLabel: t('designPhotoRemove'),
      destructive: true,
    });
    if (!proceed || getSampleWorkspace() === 'rivier-uitsig') return;
    customBaseSourceRef.current = null;
    revertToSatellite();
    handleChange((prev) => ({ ...prev, customBase: null }));
  }, [handleChange, revertToSatellite, appConfirm, t]);

  const handleUndo = useCallback(() => {
    const intent = readFieldBlockAllocations(fieldEditActor);
    setCanvasState((prev) => {
      let popped = undoStack.current[undoStack.current.length - 1];
      if (!popped || !prev) {
        setSaved(true);
        return prev;
      }
      // Crop allocations can arrive after this history snapshot was recorded.
      // Restoring history must protect the same measured ground as a fresh edit.
      const allocations = readFieldBlockAllocations(fieldEditActor);
      try { assertFieldBlockAllocationsCurrent(intent); popped = reconcileFieldBlockEdit(prev, popped, fieldBlockAllocatedIds(allocations, prev)); }
      catch (e) { setEditError((e as Error).message); return prev; }
      setSaved(false);
      setEditError(null);
      // Stash what we're undoing FROM so redo can bring it back — this is the only place
      // the pre-undo state is available; once we restore `popped` below it's gone otherwise.
      // An undo restores OLD CONTENT but is itself a NEW edit, so it must count rev forward from
      // where we are now (`prev`) — not from the stale rev the popped snapshot was saved with.
      // Bumping the popped rev instead makes consecutive undos emit DESCENDING revs (…13, 12,
      // 11…): the cloud copy would then out-rank each undo, reject the push, and the live
      // listener would apply the cloud copy straight back over it — an undo that visibly undoes
      // itself. Restoring content is never a reason to move the counter backwards.
      let stamped: DesignCanvasState | null;
      try {
        assertFieldBlockAllocationsCurrent(allocations);
        stamped = persistEdit({ ...popped, rev: prev.rev });
      } catch (e) { setEditError((e as Error).message); return prev; }
      undoStack.current.pop();
      redoStack.current = [...redoStack.current, prev].slice(-MAX_UNDO);
      // Same rule handleChange follows: only claim "Saved" when the write actually landed, and
      // tell the farmer when it didn't. This used to say setSaved(true) unconditionally, so an
      // undo made while storage was full showed a calm "Saved" over a design that had just
      // silently stopped persisting — exactly the lie the CanvasSaveError/saveError plumbing
      // exists to prevent everywhere else.
      setSaved(!!stamped);
      setSaveError(stamped ? null : t('designStorageFull'));
      return stamped ?? popped;
    });
  }, [t, fieldEditActor, persistEdit]);

  const handleRedo = useCallback(() => {
    const intent = readFieldBlockAllocations(fieldEditActor);
    setCanvasState((prev) => {
      let popped = redoStack.current[redoStack.current.length - 1];
      if (!popped || !prev) {
        setSaved(true);
        return prev;
      }
      const allocations = readFieldBlockAllocations(fieldEditActor);
      try { assertFieldBlockAllocationsCurrent(intent); popped = reconcileFieldBlockEdit(prev, popped, fieldBlockAllocatedIds(allocations, prev)); }
      catch (e) { setEditError((e as Error).message); return prev; }
      setSaved(false);
      setEditError(null);
      // Mirror of handleUndo: put the pre-redo state back on the undo stack so undo can
      // reverse this redo, same as any other edit.
      // Same rev reasoning as handleUndo: a redo is itself a NEW edit and must count rev
      // forward from `prev`, not from the stale rev the popped (redone) snapshot was saved
      // with — otherwise consecutive redos emit descending revs, the cloud copy out-ranks
      // them, and the live listener silently reverts the redo the farmer just asked for.
      let stamped: DesignCanvasState | null;
      try {
        assertFieldBlockAllocationsCurrent(allocations);
        stamped = persistEdit({ ...popped, rev: prev.rev });
      } catch (e) { setEditError((e as Error).message); return prev; }
      redoStack.current.pop();
      undoStack.current = [...undoStack.current, prev].slice(-MAX_UNDO);
      // Mirror of handleUndo's fix above — a redo is a save like any other and must not claim
      // "Saved" when persistCanvasState just reported it couldn't write.
      setSaved(!!stamped);
      setSaveError(stamped ? null : t('designStorageFull'));
      return stamped ?? popped;
    });
  }, [t, fieldEditActor, persistEdit]);

  // Delete whatever is selected (one or many items/zones/lines) — palette Delete + keyboard.
  const onDeleteSelected = selectedIds.length
    ? () => {
        const ids = new Set(selectedIds);
        setSelectedIds([]);
        handleChange((prev) => ({
          ...prev,
          items: prev.items.filter((i) => !ids.has(i.id)),
          zones: prev.zones.filter((z) => !ids.has(z.id)),
          lines: prev.lines.filter((l) => !ids.has(l.id)),
          updatedAt: new Date().toISOString(),
        }));
      }
    : null;

  // Duplicate whatever is selected (one or many items/zones/lines) — palette Duplicate button +
  // Cmd/Ctrl+D. Rory (on his phone, resizing a veg bed): "no easy way to duplicate a sized
  // element ... perhaps a copy and paste button?" This is the one-step version of the existing
  // Cmd/Ctrl+C -> Cmd/Ctrl+V clipboard flow below (same nudge-and-select pattern) but doesn't
  // touch `clipboard.current` — a farmer mid-workflow shouldn't have Duplicate silently clobber
  // whatever they last explicitly copied. Every override the original carries (wM/hM/rot on an
  // item, a zone's points/name/levelM, a line's points/name) survives verbatim via the spread —
  // that IS the point: duplicating a SIZED element, not the catalog default.
  // Selection can only ever contain shapes owned by the current step (setStep clears selectedIds
  // on every step change, and the canvas' own pointer-level guards refuse to select a foreign-step
  // shape in the first place — see ownedByCurrentStep), so no separate ownership re-check is
  // needed here; the Duplicate button is enabled/disabled purely off selectedIds, same as Delete.
  // What a bed block is made of. veg_bed is the standard growing bed in the catalog (1.2 x 3 m),
// and the block overrides wM/hM per item anyway — this just picks the icon, colour, name and
// agronomy rules every placed bed inherits.
const BED_BLOCK_DEF_ID = 'veg_bed';
const DUPLICATE_OFFSET = 0.03; // normalised; same nudge Cmd/Ctrl+V already uses below
  const onDuplicateSelected = selectedIds.length && canvasState
    ? () => {
        const ids = new Set(selectedIds);
        const offsetPt = (p: [number, number]): [number, number] => [
          Math.min(0.98, p[0] + DUPLICATE_OFFSET),
          Math.min(0.98, p[1] + DUPLICATE_OFFSET),
        ];
        const newItems: PlacedItem[] = canvasState.items
          .filter((it) => ids.has(it.id))
          .map((it) => ({ ...it, id: newId(), x: Math.min(0.98, it.x + DUPLICATE_OFFSET), y: Math.min(0.98, it.y + DUPLICATE_OFFSET), status: 'proposed' as const }));
        const newZones: ZoneShape[] = canvasState.zones
          .filter((z) => ids.has(z.id))
          .map((z) => ({ ...z, id: newId(), points: z.points.map(offsetPt) }));
        const newLines: LineShape[] = canvasState.lines
          .filter((l) => ids.has(l.id))
          .map((l) => ({ ...l, id: newId(), points: l.points.map(offsetPt) }));
        if (!newItems.length && !newZones.length && !newLines.length) return;
        handleChange((prev) => ({
          ...prev,
          items: [...prev.items, ...newItems],
          zones: [...prev.zones, ...newZones],
          lines: [...prev.lines, ...newLines],
          updatedAt: new Date().toISOString(),
        }));
        setSelectedIds([...newItems.map((i) => i.id), ...newZones.map((z) => z.id), ...newLines.map((l) => l.id)]);
      }
    : null;

  // Angle field (palette) for the selected item — only when exactly one item is selected (not a
  // zone/line, and not a multi-selection: selectedId is already null for both of those) AND its
  // def is rect-shaped, mirroring onDuplicateSelected/onDeleteSelected's null-means-hide
  // convention. Commits through handleChange, the SAME onChange/undo path the canvas's own
  // drag-rotate handle (endDragRotate in DesignCanvas.tsx) uses, so typing an angle and dragging
  // the rotate knob are two doors into one commit — one undo entry either way.
  // Now a GROUP control (Rory: "perhaps we can have a group angle and a group width/height?"):
  // applies to EVERY selected rect-shaped item, so a marquee'd row of beds turns together —
  // single selection is just the one-member case. Circles stay excluded (rotation-invariant).
  // Shows the first member's angle; committing aligns the whole group, which is the point.
  // Which zone the current selection IS, so the chip row shows what the farmer is holding
  // and not only what the draw tool will paint next. Rules (and the reasons each null is a
  // null) live with the helper in lib/design-canvas.ts, where they're unit-tested.
  const selectedZone = useMemo(
    () => (canvasState ? zoneOfSelection(canvasState.zones, selectedIds) : null),
    [canvasState, selectedIds],
  );

  /**
   * WHAT YOU HAVE SELECTED, SAID BACK TO YOU IN THE TOOL BAR.
   *
   * Rory: "if i select a polygon it doesnt highlight what it is in the tool bar — again, any
   * element no matter what, polygon tree irrigation etc, if selected must be highlighted in the
   * tool bar." Zone rings already did this (selectedZone lights its number chip); ground features,
   * lines and placed elements did not, so tapping a shape told you it was selected but never what
   * it WAS — and on a map of twenty grey polygons that is the only question you are asking.
   *
   * Deliberately a HIGHLIGHT and not an arming. Arming the tool would change what your next tap on
   * the map does — tapping a tree to identify it would leave you loaded to plant another one. The
   * chip lights so you can read it; tapping that chip still arms it, exactly as before.
   *
   * Single selection only: with three things selected there is no "what is it" to answer, and
   * lighting three chips at once would say something untrue about what a tap would do.
   */
  const selectedIdentity = useMemo(() => {
    if (!canvasState || selectedIds.length !== 1) return null;
    const id = selectedIds[0];
    const zone = canvasState.zones.find((z) => z.id === id);
    if (zone) return { feature: zone.feature ?? null, lineKind: null, defId: null };
    const line = canvasState.lines.find((l) => l.id === id);
    if (line) return { feature: null, lineKind: line.kind, defId: null };
    const item = canvasState.items.find((i) => i.id === id);
    if (item) return { feature: null, lineKind: null, defId: item.defId };
    return null;
  }, [canvasState, selectedIds]);

  /**
   * DRIP DOWN EVERY BED, IN ONE TAP.
   *
   * Rory: "when it comes to drip on veg beds i want to be able to auto click a button and auto drip
   * irrigation is pasted neatly down the centre of each bed, then we add the main pipe etc."
   *
   * The laterals are mechanical — one line down the middle of each bed, identical every time, and
   * a chore to draw twenty of. The mainline is a route across the farm past everything else, which
   * only the farmer can choose; guessing it would run a pipe through the house. So this does the
   * chore and stops, and the summary says so.
   */
  const dripBeds = useMemo(() => {
    if (!canvasState) return [];
    return canvasState.items.flatMap((item) => {
      if (!(BED_DEF_IDS as readonly string[]).includes(item.defId)) return [];
      const def = ELEMENTS_BY_ID[item.defId];
      if (!def) return [];
      return [{
        id: item.id,
        x: item.x,
        y: item.y,
        wM: item.wM ?? def.wM,
        hM: item.hM ?? def.hM,
        rot: item.rot,
        round: def.shape !== 'rect',
        label: item.label,
      }];
    });
  }, [canvasState]);

  const onDripAllBeds = frame && canvasState && dripBeds.length > 0
    ? () => {
        const existing = canvasState.lines.filter((l) => l.kind === 'drip').map((l) => ({ points: l.points }));
        const result = dripLinesForBeds(dripBeds, existing, frame);
        setDripNote(bedDripSummary(result));
        if (!result.changed) return;
        // Drip rides the Water layer. Forcing it on is not a nicety: this app has shipped the
        // "created, saved, and invisible because the step that made it had its layer off" bug
        // more than once, and a farmer who presses a button and sees nothing concludes it is
        // broken rather than hidden.
        setActiveLayers((prev) => (prev.water ? prev : { ...prev, water: true }));
        setWaterInfrastructureVisibility((prev) => (prev.drip ? prev : { ...prev, drip: true }));
        handleChange((prev) => ({
          ...prev,
          // ONE commit for every bed, so twenty laterals cost one undo rather than twenty.
          lines: [
            ...prev.lines,
            ...result.lines.map((line) => ({ id: newId(), kind: 'drip' as const, points: [...line.points] })),
          ],
          updatedAt: new Date().toISOString(),
        }));
      }
    : null;

  // Commit a whole block in ONE handleChange, so seven beds cost one undo, not seven — the same
  // single-commit rule the group angle and group size controls follow.
  const onPlaceBedBlock = useCallback((
    placements: BedBlockPlacement[],
    paths: Array<Array<[number, number]>> = [],
  ) => {
    if (!placements.length) return;
    handleChange((prev) => ({
      ...prev,
      // The paths ride in the SAME commit as the beds. Splitting them would make undo take the
      // beds and leave their paths behind, which is worse than either half.
      lines: [
        ...prev.lines,
        ...paths.map((points) => ({ id: newId(), kind: 'bedpath' as const, points })),
      ],
      items: [
        ...prev.items,
        ...placements.map((b) => ({
          id: newId(),
          defId: BED_BLOCK_DEF_ID,
          x: b.x,
          y: b.y,
          wM: b.wM,
          hM: b.hM,
          status: 'proposed' as const,
          // Spread rather than assign: rot is deliberately absent at natural orientation, and
          // writing `rot: undefined` would put an explicit undefined into the saved JSON.
          ...(b.rot != null ? { rot: b.rot } : {}),
        })),
      ],
    }));
    setBedBlockArmed(false);
    handleSetTool('select');
  }, [handleChange, handleSetTool]);

  const bedBlockControl = useMemo(
    () => ({
      spec: bedBlockSpec,
      armed: bedBlockArmed,
      onSpecChange: (next: Partial<BedBlockSpec>) =>
        setBedBlockSpec((prev) => normaliseBedBlockSpec({ ...prev, ...next })),
      onArm: () => {
        // Arm as a PLACEMENT tool with no element chosen: every drag/edit handler in the canvas
        // already bails on `tool !== 'select'`, so this one line disables item dragging, vertex
        // editing and the marquee for the duration without any of them knowing this mode exists.
        handleSetTool('place');
        setPlaceDefId(null);
        setBedBlockArmed(true);
      },
      onCancel: () => handleSetTool('select'),
    }),
    [bedBlockSpec, bedBlockArmed, handleSetTool],
  );

  const selectedRectItems = canvasState
    ? canvasState.items.filter(
        (it) => (selectedIds.includes(it.id) || it.id === selectedId) && !!ELEMENTS_BY_ID[it.defId] && canTurn(ELEMENTS_BY_ID[it.defId]),
      )
    : [];
  const angleControl = selectedRectItems.length
    ? {
        deg: selectedRectItems[0].rot ?? 0,
        onRotate: (deg: number) => {
          const ids = new Set(selectedRectItems.map((it) => it.id));
          handleChange((prev) => ({
            ...prev,
            items: prev.items.map((it) => (ids.has(it.id) ? { ...it, rot: normaliseRotation(deg) } : it)),
            updatedAt: new Date().toISOString(),
          }));
        },
      }
    : null;

  // Size control (palette) — scale EVERY selected placed item about its own centre. Born from a
  // live editing session (Rory: "i want to be able to resize all these beds all at once but i
  // cant"): the drag grips resize one item, so a row of seven duplicated beds meant seven
  // identical drags. Positions never move — each bed grows or shrinks in place, so the row's
  // spacing (the layout work he was mid-way through) survives. Same 0.3–40 m bounds as the
  // drag-resize path (DesignCanvas startDragResize), same handleChange funnel, so one tap is
  // exactly one undo entry. Zones/lines riding along in the selection are left untouched — a
  // ring's size is its traced points, and "10% bigger" on a traced shape is a different feature.
  const selectedItemIdSet = canvasState
    ? new Set(selectedIds.filter((id) => canvasState.items.some((it) => it.id === id)))
    : new Set<string>();
  const selectedItems = canvasState ? canvasState.items.filter((it) => selectedItemIdSet.has(it.id)) : [];
  // Common committed value across the selection, or null when mixed — the palette field then
  // shows a '—' placeholder and only overwrites when the farmer actually types a number.
  const commonDim = (dim: 'wM' | 'hM'): number | null => {
    const vals = selectedItems
      .map((it) => it[dim] ?? ELEMENTS_BY_ID[it.defId]?.[dim])
      .filter((v): v is number => Number.isFinite(v));
    if (!vals.length) return null;
    return vals.every((v) => Math.abs(v - vals[0]) < 0.005) ? vals[0] : null;
  };
  const sizeControl = selectedItemIdSet.size
    ? {
        onScale: (factor: number) => {
          handleChange((prev) => ({
            ...prev,
            items: prev.items.map((it) => {
              if (!selectedItemIdSet.has(it.id)) return it;
              const def = ELEMENTS_BY_ID[it.defId];
              const wM = it.wM ?? def?.wM;
              const hM = it.hM ?? def?.hM;
              if (!Number.isFinite(wM) || !Number.isFinite(hM)) return it;
              const scaled = (v: number) => Math.min(40, Math.max(0.3, v * factor));
              return it.defId === 'gate'
                ? { ...it, wM: scaled(wM as number) }
                : { ...it, wM: scaled(wM as number), hM: scaled(hM as number) };
            }),
            updatedAt: new Date().toISOString(),
          }));
        },
        // Exact W/H in metres for the whole selection (Rory, after ± landed: "it rezises one way
        // how do we do the width now? … with beds we need to be specific" → "perhaps we can have
        // a group angle and a group width/height?"). A circle has one size, so either field sets
        // its diameter; rects and ponds take the dimension typed. Same bounds and undo funnel as ±.
        onSetDim: (dim: 'wM' | 'hM', value: number) => {
          if (!Number.isFinite(value)) return;
          const v = Math.min(40, Math.max(0.3, value));
          handleChange((prev) => ({
            ...prev,
            items: prev.items.map((it) => {
              if (!selectedItemIdSet.has(it.id)) return it;
              const def = ELEMENTS_BY_ID[it.defId];
              if (it.defId === 'gate' && dim === 'hM') return it;
              if (def?.shape === 'circle' && !canBeOval(def)) return { ...it, wM: v, hM: v };
              // A pond with only its catalogue size keeps the side that was not typed.
              if (def && canBeOval(def)) return { ...it, wM: it.wM ?? def.wM, hM: it.hM ?? def.hM, [dim]: v };
              return { ...it, [dim]: v };
            }),
            updatedAt: new Date().toISOString(),
          }));
        },
        wM: commonDim('wM'),
        hM: commonDim('hM'),
        lengthOnly: selectedItems.every((it) => it.defId === 'gate'),
      }
    : null;

  // SCALE CALIBRATION — the farmer's ground truth beats the projection. He measures a length he
  // knows with the canvas ruler, states what it really is, and every metre in the app follows:
  // item footprints, areas, spacings, tank sizing and every plan sheet all read through mPerPx.
  // Applied to the live frame immediately (no reload round-trip, exactly like applyCustomBase)
  // AND persisted as a multiplier so it survives reloads and follows to his other devices.
  // Geometry is untouched — saved points are normalised to the frame; only the metres they are
  // worth change, which is the thing in dispute.
  const onCalibrateScale = useCallback(
    (measuredM: number, trueM: number) => {
      if (!Number.isFinite(measuredM) || !Number.isFinite(trueM) || measuredM <= 0 || trueM <= 0) return;
      const factor = trueM / measuredM;
      handleChange((prev) => {
        // ON A CUSTOM BASE the correction belongs to the PHOTO's own calibration, not to
        // scaleFactor — scaleFactor is the satellite's correction and the custom-base frame
        // path ignores it BY DESIGN. Writing it here anyway produced the cruellest possible
        // behaviour: setFrame below patched the display instantly (looked fixed), then this
        // very save re-ran the frame effect, which recomputed mPerPx from the untouched
        // customBase.mPerPx — the act of saving the correction reverted it on screen
        // (Rory: "look what it did to the scale i inserted at the right scale").
        if (designBaseMode(prev) === 'photo' && prev.customBase) {
          const corrected = prev.customBase.mPerPx * factor;
          if (!Number.isFinite(corrected) || corrected <= 0) return prev;
          return {
            ...prev,
            customBase: { ...prev.customBase, mPerPx: corrected },
            updatedAt: new Date().toISOString(),
          };
        }
        const next = Math.min(MAX_SCALE_FACTOR, Math.max(MIN_SCALE_FACTOR, (prev.scaleFactor ?? 1) * factor));
        return { ...prev, scaleFactor: next, updatedAt: new Date().toISOString() };
      });
      setFrame((prev) => (prev ? { ...prev, mPerPx: scaledMPerPx(prev.mPerPx, factor) } : prev));
    },
    [handleChange],
  );

  // Wind control (palette, Sector step) — the farmer's confirm/override for the regional wind
  // used to phrase the "prevailing wind" question (lib/local-wind.ts's own policy note on why
  // summer_cooling, not the fire/berg wind, is what "prevailing" asks about). Independent of
  // DesignCanvas's own sectorModel (computed there for the overlay/dataNotes chip) — this needs
  // only the named-wind table, not the full sun/water/frost derivation, so resolveRegion is the
  // lighter, more direct call. Reads `glossySite` (the full SectorSite, incl. rainfallPattern —
  // the SAME object already passed to DesignCanvas as `sectorSite`), not the leaner local `site`
  // (SiteCtx) which has no rainfallPattern at all. null regional is a valid, honest outcome (no
  // regional table for this area) the control itself still renders for — see DesignPalette's
  // windControl doc comment.
  const regionalWind = useMemo(() => {
    if (lat == null || !Number.isFinite(lat)) return null;
    const region = resolveRegion(lat, lon, glossySite?.biome, glossySite?.rainfallPattern);
    return regionalPrevailingPick(region.namedWind);
  }, [lat, lon, glossySite?.biome, glossySite?.rainfallPattern]);
  const windControl = canvasState
    ? {
        regional: regionalWind,
        observation: canvasState.localWind ?? null,
        onSet: (observation: LocalWindObservation | null) => {
          handleChange((prev) => ({ ...prev, localWind: observation ?? undefined, updatedAt: new Date().toISOString() }));
        },
      }
    : null;

  // Tidy outline (lib/tidy-outline.ts) — offered only when exactly one ZONE or LINE is selected
  // (selectedId is already null for both "nothing selected" and "multiple selected" — see
  // selectedItemForAngle's doc comment above for the same convention; a placed item has no
  // ring/polyline to tidy, so it is excluded the same way angleControl excludes zones/lines).
  const selectedZoneForTidy = selectedId ? canvasState?.zones.find((z) => z.id === selectedId) ?? null : null;
  const selectedLineForTidy = selectedZoneForTidy ? null : selectedId ? canvasState?.lines.find((l) => l.id === selectedId) ?? null : null;

  // A swale's length is a readout of the line the farmer already traced, never a replacement
  // geometry. The width field is deliberately optional too: only a width the farmer enters is
  // saved and later printed. A drawing legibility floor may help a narrow mark be seen, but it
  // must never turn into a claimed construction dimension.
  const swaleControl = selectedLineForTidy?.kind === 'swale' && frame
    ? {
        widthM: selectedLineForTidy.widthM,
        lengthM: selectedLineForTidy.points.slice(1).reduce((total, point, index) => {
          const previous = selectedLineForTidy.points[index];
          return total + Math.hypot(
            (point[0] - previous[0]) * frame.imgW,
            (point[1] - previous[1]) * frame.imgH,
          ) * frame.mPerPx;
        }, 0),
        onSetWidth: (raw: string) => {
          const widthM = parseSwaleWidthM(raw);
          if (widthM === null) return false;
          if (widthM === selectedLineForTidy.widthM) return true;
          handleChange((prev) => ({
            ...prev,
            // Keep every traced point byte-for-byte as drawn. This control changes the stated
            // disturbed-ground width for presentation, not the farmer's mapped earthwork route.
            lines: prev.lines.map((line) => line.id === selectedLineForTidy.id ? { ...line, widthM } : line),
            updatedAt: new Date().toISOString(),
          }));
          return true;
        },
      }
    : null;
  // Tapping Tidy only COMPUTES and OPENS a preview — it never itself edits the design. See
  // DesignCanvas's tidyPreview prop for the overlay + confirm/cancel panel this feeds.
  const onTidySelected = (selectedZoneForTidy || selectedLineForTidy) && frame
    ? () => {
        const kind: 'zone' | 'line' = selectedZoneForTidy ? 'zone' : 'line';
        const shapePoints = selectedZoneForTidy ? selectedZoneForTidy.points : selectedLineForTidy!.points;
        const tidied = tidyOutline(shapePoints, { frame, closed: kind === 'zone' });
        // …AND THEN SQUARE IT (Rory: "i think tidy option should also work on making something
        // square — it's difficult to get things square or rectangular by inserting points").
        // One button, two operations, in the order that makes both work: dropping the redundant
        // points first means the squaring sees the walls the farmer meant rather than a wall
        // broken into three near-collinear fragments that each snap somewhere slightly different.
        //
        // Only rings, and only rings that were ALREADY nearly rectilinear — squareUp declines a
        // contour or an organic boundary itself, so a swale can be tidied without being flattened
        // into a polygon of right angles. Everything squareUp does is bounded and reversible, and
        // it hands back the array it was given when it declines, so this composes safely.
        const base = tidied.changed ? tidied.points : shapePoints;
        const squared = kind === 'zone' ? squareUp(base, { frame }) : null;
        const result = squared?.changed
          ? {
              ...tidied,
              points: squared.points,
              changed: true,
              // The farmer sees both halves of what one tap did, in the order it happened.
              reason: tidied.reason,
              maxMovedM: Math.max(tidied.maxMovedM, squared.maxMovedM),
            }
          : tidied;
        setSnapPreview(null); // only one pending preview action at a time
        setTidyPreview({ id: selectedId!, kind, result, squared: squared?.changed ? squared : null });
      }
    : null;
  // Confirm commits through handleChange — the SAME onChange/undo path every other edit in this
  // file uses (Delete/Duplicate/the Angle field/the drag handles all funnel through it too) — so
  // this is exactly ONE undo entry, and undo restores the pre-tidy points verbatim like any other
  // edit. Only offered when the preview actually changed something (result.changed); "nothing to
  // change" previews show no Confirm button at all (see DesignCanvas's canConfirm).
  const onConfirmTidy = tidyPreview && tidyPreview.result.changed
    ? () => {
        const preview = tidyPreview;
        handleChange((prev) => ({
          ...prev,
          zones: preview.kind === 'zone'
            ? prev.zones.map((z) => (z.id === preview.id ? { ...z, points: preview.result.points } : z))
            : prev.zones,
          lines: preview.kind === 'line'
            ? prev.lines.map((l) => (l.id === preview.id ? { ...l, points: preview.result.points } : l))
            : prev.lines,
          updatedAt: new Date().toISOString(),
        }));
        setTidyPreview(null);
      }
    : null;
  // Cancel changes nothing — just drops the preview. No handleChange call, so no undo entry is
  // created (there is nothing to undo: the design was never touched).
  const onCancelTidy = tidyPreview ? () => setTidyPreview(null) : null;

  // Snap every selected ring in one preview. Mixed selections (items or lines) disable the action;
  // a boundary may be part of a ring selection but is explicitly reported unchanged. The
  // single-ring engine remains the safety authority for every movable member.
  const selectedZonesForSnap: ZoneShape[] = selectedIds.length > 0 && canvasState
    ? selectedIds
        .map((id) => canvasState.zones.find((zone) => zone.id === id))
        .filter((zone): zone is ZoneShape => !!zone)
    : [];
  const snapSelectionIsRings = selectedZonesForSnap.length === selectedIds.length;
  const snapSelectionHasMovableRing = selectedZonesForSnap.some((zone) => zone.feature !== 'boundary');
  const toBulkSnapRing = (zone: ZoneShape): BulkSnapRing => ({
    id: zone.id,
    label: zone.name ?? (zone.feature ? GROUND_FEATURES[zone.feature].label : `Zone ${zone.zone}`),
    kind: (zone.feature ?? 'zone') as SnapRingKind,
    points: zone.points,
  });
  // Tapping Snap computes only. The original design stays untouched until the single Confirm.
  const onSnapSelected = snapSelectionIsRings && snapSelectionHasMovableRing && frame && canvasState
    ? () => {
        const rings = selectedZonesForSnap.map(toBulkSnapRing);
        const all = canvasState.zones.map(toBulkSnapRing);
        const near = snapSelectedRings(rings, all, { frame });
        // REACHING FURTHER, ON PURPOSE (Rory: "ok it doesnt work if its to far").
        //
        // The default reach is deliberately short — 1.5 m on a plain zone ring, 0.5 m on traced
        // ground — because two shapes traced 3 m apart were traced that way by a real finger and
        // closing that silently would be the app editing the farm. But refusing and saying nothing
        // useful is its own failure: the gap the farmer wants closed is usually the one just
        // outside the default, and "nothing happened" gives them nowhere to go.
        //
        // So when the short reach finds nothing, try a long one. If THAT finds something it is
        // offered as a normal preview with the distance named in the sentence, and it still only
        // happens on the farmer's confirm tap. Nothing is snapped further than they can see.
        const reached = near.changed
          ? null
          : snapSelectedRings(rings, all, { frame, toleranceM: SNAP_REACH_M });
        const result = near.changed ? near : (reached?.changed ? reached : near);
        setTidyPreview(null); // only one pending preview action at a time
        setCleanupPreview(null);
        setSnapPreview({ ids: [...selectedIds], result, reached: !near.changed && !!reached?.changed });
      }
    : null;
  // Confirm commits through handleChange — the SAME onChange/undo path onConfirmTidy (and every
  // other edit in this file) uses, so this is exactly ONE undo entry and undo restores the
  // pre-snap points verbatim like any other edit.
  const onConfirmSnap = snapPreview?.result.changed
    ? () => {
        const preview = snapPreview;
        const updates = new Map(preview.result.updates.map((update) => [update.id, update.points]));
        handleChange((prev) => ({
          ...prev,
          zones: prev.zones.map((zone) => {
            const points = updates.get(zone.id);
            return points ? { ...zone, points } : zone;
          }),
          updatedAt: new Date().toISOString(),
        }));
        setSnapPreview(null);
      }
    : null;
  // Cancel changes nothing — just drops the preview, same as onCancelTidy.
  const onCancelSnap = snapPreview ? () => setSnapPreview(null) : null;

  // Clean up (lib/align-items.ts) — offered only when 2+ PLACED ITEMS are selected and nothing
  // else is mixed into the selection (a zone or line caught in the same multi-select means there
  // is no group of PlacedItems to straighten, so this stays hidden — mirrors
  // selectedZoneForTidy/selectedZoneForSnap's "wrong shape kind => null" convention). Deliberately
  // NOT gated to exactly one item like Tidy/Snap — see lib/align-items.ts's module doc for why
  // this action is the one deliberately scoped to a group.
  const selectedItemsForCleanup: PlacedItem[] = selectedIds.length >= 2 && canvasState
    ? selectedIds.map((id) => canvasState.items.find((it) => it.id === id)).filter((it): it is PlacedItem => !!it)
    : [];
  // Tapping Clean up only COMPUTES and OPENS a preview — it never itself edits the design, same
  // as Tidy/Snap. See DesignCanvas's cleanupPreview prop for the overlay + confirm/cancel panel
  // this feeds.
  const onCleanupSelected =
    selectedItemsForCleanup.length === selectedIds.length && selectedItemsForCleanup.length >= 2 && frame
      ? () => {
          const inputItems: AlignInputItem[] = selectedItemsForCleanup.map((it) => ({
            id: it.id,
            x: it.x,
            y: it.y,
            rot: it.rot,
            shape: (ELEMENTS_BY_ID[it.defId]?.shape ?? 'rect') as 'rect' | 'circle',
          }));
          const result = alignAndDistribute(inputItems, { frame });
          setTidyPreview(null); // only one pending preview action at a time
          setSnapPreview(null);
          setCleanupPreview({ ids: selectedIds, result });
        }
      : null;
  // Confirm commits through handleChange — the SAME onChange/undo path every other edit in this
  // file uses, so this is exactly ONE undo entry and undo restores every pre-cleanup position AND
  // rotation verbatim, like any other edit. Only offered when the preview actually changed
  // something (result.changed); "nothing to change" previews show no Confirm button at all (see
  // DesignCanvas's canConfirm).
  const onConfirmCleanup = cleanupPreview && cleanupPreview.result.changed
    ? () => {
        const preview = cleanupPreview;
        const byId = new Map(preview.result.items.map((it) => [it.id, it]));
        handleChange((prev) => ({
          ...prev,
          items: prev.items.map((it) => {
            const aligned = byId.get(it.id);
            return aligned ? { ...it, x: aligned.x, y: aligned.y, rot: aligned.rot } : it;
          }),
          updatedAt: new Date().toISOString(),
        }));
        setCleanupPreview(null);
      }
    : null;
  // Cancel changes nothing — just drops the preview, same as onCancelTidy/onCancelSnap.
  const onCancelCleanup = cleanupPreview ? () => setCleanupPreview(null) : null;

  // Desktop keyboard shortcuts for the canvas (power-user / facilitator convenience; phones
  // don't have these keys). Cmd/Ctrl+Z = undo · Delete/Backspace = delete the selected
  // element · Escape = deselect. Ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A native modal traps focus, not window-level keyboard shortcuts. Never
      // let Undo/Delete/Paste reach the working drawing behind a saved view.
      if (document.querySelector('dialog[open]')) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        if (undoStack.current.length > 0) { e.preventDefault(); handleUndo(); }
        return;
      }
      // Redo: Cmd/Ctrl+Shift+Z (standard on both Mac and Windows), plus Ctrl+Y for the
      // non-Mac convention — mirrors the modifier-key detection undo already uses above.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && e.shiftKey) {
        if (redoStack.current.length > 0) { e.preventDefault(); handleRedo(); }
        return;
      }
      if (e.ctrlKey && (e.key === 'y' || e.key === 'Y')) {
        if (redoStack.current.length > 0) { e.preventDefault(); handleRedo(); }
        return;
      }
      // Cmd/Ctrl+C — copy selected placed items, polygons AND lines to the clipboard.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'c' || e.key === 'C')) {
        const sel = new Set(selectedIds);
        const copied = {
          items: (canvasState?.items ?? []).filter((it) => sel.has(it.id)),
          zones: (canvasState?.zones ?? []).filter((z) => sel.has(z.id)),
          lines: (canvasState?.lines ?? []).filter((l) => sel.has(l.id)),
        };
        if (copied.items.length || copied.zones.length || copied.lines.length) {
          e.preventDefault();
          clipboard.current = copied;
        }
        return;
      }
      // Cmd/Ctrl+V — paste copies, nudged down-right, and select the new ones.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'v' || e.key === 'V')) {
        const clip = clipboard.current;
        if (!clip.items.length && !clip.zones.length && !clip.lines.length) return;
        e.preventDefault();
        const offsetPt = (p: [number, number]): [number, number] => [
          Math.min(0.98, p[0] + 0.03),
          Math.min(0.98, p[1] + 0.03),
        ];
        const pastedItems: PlacedItem[] = clip.items.map((it) => ({
          ...it,
          id: newId(),
          x: Math.min(0.98, it.x + 0.03),
          y: Math.min(0.98, it.y + 0.03),
          status: 'proposed',
        }));
        const pastedZones: ZoneShape[] = clip.zones.map((z) => ({ ...z, id: newId(), points: z.points.map(offsetPt) }));
        const pastedLines: LineShape[] = clip.lines.map((l) => ({ ...l, id: newId(), points: l.points.map(offsetPt) }));
        handleChange((prev) => ({
          ...prev,
          items: [...prev.items, ...pastedItems],
          zones: [...prev.zones, ...pastedZones],
          lines: [...prev.lines, ...pastedLines],
          updatedAt: new Date().toISOString(),
        }));
        setSelectedIds([...pastedItems.map((p) => p.id), ...pastedZones.map((z) => z.id), ...pastedLines.map((l) => l.id)]);
        return;
      }
      // Cmd/Ctrl+D — duplicate the current selection in place (nudged), mirroring the palette's
      // Duplicate button. Reuses onDuplicateSelected so both paths run the exact same logic.
      if ((e.metaKey || e.ctrlKey) && (e.key === 'd' || e.key === 'D')) {
        if (onDuplicateSelected) {
          e.preventDefault();
          onDuplicateSelected();
        }
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedIds.length && onDeleteSelected) {
        e.preventDefault();
        onDeleteSelected();
        return;
      }
      if (e.key === 'Escape' && selectedIds.length) setSelectedIds([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleUndo, handleRedo, onDeleteSelected, onDuplicateSelected, selectedIds, canvasState, handleChange]);

  // Step navigation must NOT push an undo entry — otherwise Undo bounces the farmer
  // between wizard steps instead of reverting their last content edit (item/zone/line
  // change). It must ALSO not count as an edit: see saveCanvasNavigation below.
  const setStep = useCallback((step: WizardStep) => {
    if (step === 'review' && getSampleWorkspace() === 'rivier-uitsig') handleSetTool('select');
    // The farmer just navigated on purpose — the recovery hold above (glossyAutoBlocked) exists
    // only to stop an AUTOMATIC restore onto a step they never asked to see this load.
    setGlossyAutoBlocked(false);
    // The ground-feature chips live only on the Base step; clear any armed feature on a step
    // change so a still-armed 'house' can't silently stamp a plain zone drawn on another step.
    setAreaFeature(null);
    // Zone advice pins are only meaningful on the zones step — clear them on any step change.
    setZoneAdvice([]);
    // A shape selected before switching steps must not stay selected once its step locks it —
    // otherwise Delete/Backspace (app/design/page.tsx's keyboard handler acts on selectedIds
    // unconditionally) can still remove a shape the canvas is visibly rendering as inert/locked
    // context, the one gap step-locking's own pointer-level guards don't cover (adversarial
    // review of the step-locking feature, 2026-07-21).
    setSelectedIds([]);
    setActiveLayers(applyStepFocus(step));
    // Water's detailed switches are for explaining an already-dense drawing, never a way to
    // strand the next thing a farmer places. Returning to the Water step restores every
    // sublayer before its placement tools are offered.
    if (step === 'water') setWaterInfrastructureVisibility(DEFAULT_WATER_INFRASTRUCTURE_VISIBILITY);
    setCanvasState((prev) => {
      if (!prev) return prev;
      // NAVIGATION IS NOT AN EDIT. This used to go through persistCanvasState, which restamps
      // updatedAt AND counts rev forward — the two fields cloud sync ranks copies by. That is
      // what weaponises a stale snapshot: a device holding an out-of-date copy could promote it
      // to "newest" just by TAPPING A STEP, then win the merge and clobber a good cloud copy,
      // with the farmer never having touched their design. Same class of bug as the one that
      // already destroyed a user's zones.
      //
      // Chosen over dropping `step` from the synced payload because that is the bigger change:
      // step lives inside DesignCanvasState, which is stored/pushed/merged as ONE blob, so
      // excluding it would mean teaching push, reconcile AND the live listener to merge a single
      // field specially — three sync paths to keep in agreement, on working code we cannot
      // click-test. Writing the step through verbatim leaves the counters saying exactly what
      // they said before the tap, which is the truth, and touches one call site.
      const next = { ...prev, step };
      if (editVersion) versionSaver.current?.keep(next);
      else withSelfSaveFlag(() => saveCanvasNavigation(next));
      return next;
    });
  }, [handleSetTool]);

  // Step-by-step guide "Do this" → arm the matching palette tool for the current micro-task.
  const armSubStep = useCallback((arm: SubStepArm) => {
    if (!arm) return;
    switch (arm.kind) {
      case 'place':
        setAreaFeature(null);
        setPlaceDefId(arm.defId);
        handleSetTool('place');
        break;
      case 'line':
        setLineKind(arm.lineKind);
        handleSetTool('line');
        break;
      case 'zone':
        setAreaFeature(null);
        setZoneDraw(arm.zone);
        handleSetTool('zone');
        break;
      case 'area':
        setAreaFeature(arm.feature);
        handleSetTool('zone');
        break;
    }
  }, [handleSetTool]);

  // One-shot: a "+ Add → Lawn / Veg garden / New bed" tap on the farmer map deep-links here
  // as /design?add=<id>. Arm the matching ground-feature area tool on the Base step so the
  // farmer lands ready to draw the thing they picked (the discoverability handoff).
  const addParamHandled = useRef(false);
  useEffect(() => {
    if (addParamHandled.current || !canvasState) return;
    const add = params.get('add') as AddActionId | null;
    if (!add) return;
    addParamHandled.current = true;
    const feature = STUDIO_AREA_FOR[add];
    if (!feature) return;
    setStep('base');            // clears any armed feature…
    setAreaFeature(feature);    // …so set the picked one AFTER
    handleSetTool('zone');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasState]);

  // One-shot: the "Just beds & trees" quick start deep-links here as /design?simple=1 — drop
  // the farmer straight onto the Planting step in Guided mode (skip the water/zones planning
  // they said they don't want). The step guide then walks trees → beds → "Plan my crops".
  const simpleHandled = useRef(false);
  useEffect(() => {
    if (simpleHandled.current || !canvasState) return;
    if (params.get('simple') !== '1') return;
    simpleHandled.current = true;
    setStep('planting');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasState]);

  // Report stocktake opens the requested editing step without changing any geometry.
  const reportStepHandled = useRef('');
  useEffect(() => {
    if (!canvasState) return;
    const requested = params.get('reportStep');
    const visit = `${canvasState.siteId}:${requested}`;
    if (!requested || reportStepHandled.current === visit || !['base', 'zones', 'water', 'planting', 'structures', 'glossy'].includes(requested)) return;
    reportStepHandled.current = visit;
    setStep(requested as WizardStep);
  }, [canvasState, params, setStep]);

  // Arm a zone chip so the FARMER draws it — the tap-a-pin half of the guidance hybrid.
  // Never commits geometry.
  const armZoneFromAdvice = useCallback(
    (zone: 0 | 1 | 2 | 3 | 4 | 5) => {
      setZoneDraw(zone);
      setAreaFeature(null);
      handleSetTool('zone');
    },
    [handleSetTool],
  );

  // "Where do my zones go?" — run the INSTANT deterministic zone planner (no network) and
  // convert its rings to advice pins. Nothing lands in canvasState.zones.
  const runZoneAdvice = useCallback(() => {
    if (!canvasState || !frame) return;
    if (refLayers.boundary.length < 3) {
      setDetectError('Trace your boundary on the main map first.');
      return;
    }
    setDetectError(null);
    const structures = canvasState.items
      .filter((i) => ELEMENTS_BY_ID[i.defId]?.category === 'structure')
      .map((i) => ({ x: i.x, y: i.y, wM: i.wM ?? ELEMENTS_BY_ID[i.defId].wM, hM: i.hM ?? ELEMENTS_BY_ID[i.defId].hM }));
    const existingVeg = canvasState.items
      .filter((i) => {
        const def = ELEMENTS_BY_ID[i.defId];
        // 'earthworks' as well as 'growing': the intensive beds this planner keys off (keyhole
        // bed, herb spiral, banana circle, mulch bank) are earthworks now, and dropping them
        // would quietly stop the zone rings being pulled toward the farmer's real growing spots.
        return (def?.category === 'growing' || def?.category === 'earthworks')
          && !!def.zoneRec?.some((z) => z === 1 || z === 2);
      })
      .map((i) => ({ x: i.x, y: i.y }));
    const zoneOpts = {
      frame: { imgW: frame.imgW, imgH: frame.imgH, mPerPx: frame.mPerPx },
      driveway: refLayers.driveway,
      site,
      structures,
      existingVeg,
    };
    setZoneAdvice(zoneAdviceFromSuggestions(suggestZones(refLayers.boundary, refLayers.house, zoneOpts)));
  }, [canvasState, frame, refLayers, site]);

  const editItem = editItemId ? canvasState?.items.find((i) => i.id === editItemId) ?? null : null;

  const versionOwner = !rivierPractice && !fieldEditSample && !authLoading && user &&
    reviewReady?.uid === user.uid && reviewReady.siteId === siteId && canvasState?.siteId === siteId
    ? user.uid : null;
  const baseScope = versionOwner && !editVersion && terrainStep === 'base' && !versionLink && versions === null &&
    !fullVersion && !reviewToken && !areaFeature && params.get('reportStep') !== 'base'
    ? JSON.stringify([versionOwner,siteId]) : null;
  const [historyBase, setHistoryBase] = useState<{
    scope:string; selection?:SavedVersionSelection; year?:string; problem?:string;
  } | null>(null);
  const [editBase, setEditBase] = useState(false);
  useEffect(() => {
    if (terrainStep !== 'base') setEditBase(false);
  }, [terrainStep]);
  useEffect(() => {
    setEditBase(false);
    setHistoryBase(null);
  }, [siteId,versionOwner]);
  useEffect(() => {
    if (!baseScope || !versionOwner) return;
    let live = true;
    void (async () => {
      const {listStudioVersions,openStudioVersion} = await import('@/lib/studio-version-store');
      const saved = datedBaseMap(await listStudioVersions(versionOwner,siteId), siteId);
      if (!live) return;
      if (!saved) { setHistoryBase({scope:baseScope}); return; }
      const {entry, year} = saved;
      const source = await openStudioVersion(versionOwner,entry);
      if (!live) return;
      const plan = historicalBaseView(source);
      setHistoryBase({scope:baseScope, year, selection:{entry,plan}});
    })().catch(() => {
      if (live) setHistoryBase({scope:baseScope,problem:'Saved base unavailable. Showing the working drawing.'});
    });
    return () => { live = false; };
  },[baseScope,versionOwner,siteId]);
  const liveCanvas = useRef<LiveCanvas>(null);
  useLiveStudio({
    siteId, state: canvasState?.siteId === siteId ? canvasState : null, frame, canvas: liveCanvas,
    ready: !editVersion && !authLoading && !!user && reviewReady?.uid === user.uid && reviewReady.siteId === siteId,
    background: canvasState ? designBaseMode(canvasState) : 'satellite',
    hasPhoto: !!canvasState && basePhotoControls(canvasState).hasPhoto,
    imageReady: () => !!frame?.satDataUrl && (!canvasState || designBaseMode(canvasState) !== 'photo'
      || (loadedCustomBaseUrlRef.current === canvasState.customBase?.url && baseHeavyDone)),
    layers: activeLayers, panels: bottomShow.tools, selected: selectedIds,
    covered: reviewToken !== null || versions !== null || !!fullVersion || !!versionLink || printOpen || previewFilter !== null || showPhotoImport,
    drawing: !!sketch, unsaved: !!saveError || !!editItemId,
    setStep, setLayers: setActiveLayers, select: setSelectedIds, showWorkingDrawing: () => setEditBase(true),
    setBackground: mode => mode === 'photo' ? restoreCustomBase() : mode === 'blank' ? useBlankBase() : revertToSatellite(),
    setPanels: shown => changePanelStop(shown ? lastPanelStop.current : 'hidden'),
  }, hasSite && !rivierPractice && !fieldEditSample);
  if (!hasSite) return <EmptyState />;
  const leaveVersion = () => window.location.assign(versionEditUrl(window.location.href, null));
  if (editVersion && !versionOpened) {
    return <div role={versionProblem ? 'alert' : 'status'} style={{padding:16, display:'grid', gap:12, justifyItems:'start'}}>
      {versionProblem ?? 'Opening the saved version…'}
      <button type="button" style={{minHeight:44}} onClick={leaveVersion}>Open working drawing</button>
    </div>;
  }

  const siteName = placeName ?? `${lat.toFixed(4)}, ${lon.toFixed(4)}`;
  const stepName = (step: WizardStep) => isZulu ? translatedDesignStepLabel(t, step) : step === 'glossy' ? 'Preview & Export' : STEP_LABELS[step];
  // Floating Elements can cover the entire map tool rail. Keep Pen ahead of the
  // scrolling layout controls in that mode, without layering it over a draggable panel.
  const penInHeader = !isPhone && bottomShow.tools && effectiveWorkspaceMode === 'floating';
  const penButton = sketchScope && versionOwner && !sketch && (
    <button type="button" aria-label={tr('Pen and map notes', 'Ipeni namanothi emephu')}
      title={tr('Trace a line and add a note', 'Dweba umugqa bese ufaka inothi')}
      onClick={() => {
        setTool('select'); setSelectedIds([]);
        setInk({scope:sketchScope, controls:{drawing:false, draft:[], notes:[], onStroke:() => {}}});
      }}
      style={{...(penInHeader ? {flexShrink:0} : {position:'absolute' as const, left:12, top:252, zIndex:3}),
        width:44, minHeight:46, padding:0, borderRadius:14, background:'#163e35', color:'white',
        border:'1px solid #ffffff99', display:'grid', justifyItems:'center', alignContent:'center',
        gap:2, cursor:'pointer', fontSize:11, fontWeight:700}}>
      <Pencil size={16} aria-hidden />{tr('Pen', 'Ipeni')}
    </button>
  );
  // Passing Next's internal history state back bypasses its search-param sync.
  // Use null so the App Router publishes the new URL to useSearchParams.
  function openFullVersion(entry: import('@/lib/design-versions').VersionEntry, plan: DesignCanvasState) {
    const url = new URL(window.location.href);
    setVersions(null);
    if (!versionOwner) return;
    setFullVersion({ entry, plan, owner: versionOwner });
    url.searchParams.set('versionId', entry.id);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  function closeFullVersion() {
    // The full-screen viewer replaced the Versions dialog, so its original
    // opener may be gone. Return focus to the visible Versions control.
    if (fullVersion) requestAnimationFrame(() => versionsButton.current?.focus({preventScroll:true}));
    setVersions(null);
    setFullVersion(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('versionId');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  function closeVersions() {
    setVersions(null);
    if (versionLink) {
      const url = new URL(window.location.href);
      url.searchParams.delete('versionId');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }
  const historical = historyBase?.scope === baseScope ? historyBase : null;
  if (baseScope && user && !editBase && !historical) {
    return <div role="status" style={{padding:16}}>Checking saved base maps…
      <button type="button" onClick={() => setEditBase(true)}>Open working drawing</button></div>;
  }
  if (baseScope && user && !editBase && historical?.selection) {
    return <Suspense fallback={<div role="status">Opening saved base map…</div>}>
      <SavedVersionCanvas key={baseScope} initial={historical.selection} user={user}
        currentFrame={canvasState && designBaseMode(canvasState) === 'satellite' ? frame : null} flight="" baseYear={historical.year}
        site={glossySite} lat={lat} lon={lon} selected={() => {}} close={() => setStep('review')}
        navigation={<>
          <strong>{siteName} · {historical.year} base map</strong>
          <button type="button" style={{minHeight:44,padding:'0 12px',borderRadius:10,color:'white',background:'#174b39'}}
            onClick={() => window.location.assign(versionEditUrl(window.location.href, historical.selection!.entry.id))}>Edit this base map</button>
          <select aria-label="Choose a design view" value="base" style={{minHeight:44,maxWidth:'100%',color:DARK}}
            onChange={event => event.target.value === 'working' ? setEditBase(true) : setStep(event.target.value as WizardStep)}>
            {STEP_ORDER.map((step,index) => <option key={step} value={step}>{String(index+1).padStart(2,'0')} · {stepName(step)}{step === 'base' ? ' · ' + historical.year : ''}</option>)}
            <option value="working">Edit working base</option>
          </select>
        </>} />
    </Suspense>;
  }
  const phoneRivierOverview = rivierPractice && isPhone && canvasState?.step === 'review';

  return (
    <div
      style={{
        minHeight: '100dvh',
        // The app shell locks body scrolling. On a phone the Water guide extends below the map,
        // so give this page its own scroll container to reach the tank calculator above the palette.
        height: isPhone && (canvasState?.step === 'water' || canvasState?.step === 'base') ? '100dvh' : undefined,
        overflowY: isPhone && canvasState?.step === 'water' ? 'auto' : undefined,
        width: '100%',
        maxWidth: '100vw',
        overflowX: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        background: PAPER,
        color: DARK,
      }}
    >
      {versionLink && !versionOwner && <SavedVersionAccess loading={authLoading} signedIn={!!user}
        loginHref={'/login?from=' + encodeURIComponent('/design?' + params.toString())} close={closeFullVersion} />}
      {reviewToken !== null && <Suspense fallback={null}>
        <GardenOptions key={reviewToken} token={reviewToken} close={closeReview} siteName={siteName}
          owner={fieldEditActor.owner} locked={geometryLock || fieldEditSample} refs={refLayers}
          state={canvasState?.siteId === siteId ? canvasState : null} frame={frame} change={handleChange}
          loading={authLoading || (!!fieldEditActor.owner && (reviewReady?.uid !== fieldEditActor.owner || reviewReady?.siteId !== siteId))} />
      </Suspense>}
      {versionOwner && canvasState && versions !== null && reviewToken === null && <Suspense fallback={null}>
        <DesignVersions key={JSON.stringify([versionOwner,siteId,versions])} uid={versionOwner} state={canvasState}
          analysis={analysisControls} lon={lon} site={glossySite}
          siteName={siteName} requested={versions} openFull={openFullVersion} locked={geometryLock || !saved || !!saveError}
          close={closeVersions} change={(update, done, reject) => handleChange(update, () => {
            queueMicrotask(() => { setSelectedIds([]); setTool('select'); done(); });
          }, reject)} />
      </Suspense>}
      {fullVersion && versionOwner && user && fullVersion.owner === versionOwner && fullVersion.entry.siteId === siteId && <Suspense fallback={null}>
        <SavedVersionCanvas key={JSON.stringify([versionOwner,siteId])} initial={fullVersion} user={user}
          flight={params.get('flight') ?? ''} currentFrame={canvasState && designBaseMode(canvasState) === 'satellite' ? frame : null}
          initialAnalysis={analysisView(analysisQuery)} site={glossySite} lat={lat} lon={lon}
          selected={value => setFullVersion({...value, owner:versionOwner})} close={closeFullVersion}
          edit={id => window.location.assign(versionEditUrl(window.location.href, id))} />
      </Suspense>}
      {versionOpened && <div role="status" style={{display:'flex', flexWrap:'wrap', alignItems:'center', gap:8, padding:'6px 14px', background:'#f4e4b0', color:DARK}}>
        <strong>Editing saved version: {versionOpened.name}</strong>
        <span>{versionStatus.kind === 'failed' ? 'Not saved. ' + versionStatus.message : versionStatus.kind === 'saving' ? 'Saving…' : 'Saved'}</span>
        {versionStatus.kind === 'failed' && <button type="button" style={{minHeight:44}} onClick={() => void versionSaver.current?.retry()}>Try again</button>}
        <button type="button" style={{minHeight:44}} disabled={versionStatus.kind === 'saving'} onClick={leaveVersion}>Back to working drawing</button>
      </div>}
      {historical?.problem && <div role="alert">{historical.problem}</div>}
      {editBase && historical?.selection && <button type="button" style={{minHeight:44}} onClick={() => setEditBase(false)}>
        Editing working base · View {historical.year} base map
      </button>}
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          padding: '10px 14px',
          borderBottom: `1px solid rgba(11,18,11,0.12)`,
          background: PAPER,
          position: 'sticky',
          top: 0,
          zIndex: 20,
          width: '100%',
          maxWidth: '100%',
          minWidth: 0,
          boxSizing: 'border-box',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <MenuButton />
        <Link
          href="/farmer"
          aria-label={tr('Back to map', 'Buyela kumephu')}
          style={{
            display: isPhone && canvasState ? 'none' : 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 44,
            height: 44,
            borderRadius: 12,
            background: 'rgba(31,77,43,0.08)',
            color: 'var(--color-forest-800)',
          }}
        >
          <ArrowLeft size={20} />
        </Link>
        <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.2, minWidth: isPhone ? 0 : 100, flexShrink: 1 }}>
          <h1 style={{ fontWeight: 700, fontSize: 15, margin: 0, lineHeight: 'inherit' }}>{tr('Design Studio', 'Isitudiyo Sokuklama')}</h1>
          <span style={{ fontSize: 12, opacity: 0.65, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{siteName}</span>
        </div>
        {penInHeader && penButton}
        <span style={{ flexShrink: 0, display: isPhone ? 'none' : undefined }}>
          <LessonLink id="design:overview" label={tr('Learn', 'Funda')} />
        </span>
        <span style={{ marginLeft: 'auto' }} />
        {/* Keep layout controls outside the map. A centred overlay can cover the
            drone picker or Zoom to beds when both docks are open beside chat. */}
        {(!isPhone || (viewportWidth >= 560 && !phoneRivierOverview)) && !sketch && canvasState && canvasState.step !== 'glossy' && (
          <div
            role="group"
            aria-label={tr('Workspace layout', 'Ukuhlelwa kwendawo yokusebenza')}
            style={{ display: 'inline-flex', flexShrink: 0, alignItems: 'center', gap: 3 }}
          >
            {!isPhone && bottomShow.tools && simple && !rivierMap && (
              <button type="button" aria-pressed={simpleLayers}
                onClick={() => setSimpleLayers(open => !open)}
                style={{
                  minHeight: 34, padding: '4px 10px', borderRadius: 8, cursor: 'pointer',
                  border: '1px solid var(--border)', background: simpleLayers ? 'var(--color-forest-800)' : PAPER,
                  color: simpleLayers ? 'var(--on-forest-800)' : 'var(--color-forest-800)', fontSize: 12, fontWeight: 800,
                }}
              >{t('designPaletteLayers')}</button>
            )}
            {!isPhone && bottomShow.tools && !simple && DESIGN_WORKSPACE_MODES.map((layout) => (
              <button
                key={layout}
                type="button"
                aria-pressed={workspaceMode === layout}
                title={tr(`${layout[0].toUpperCase()}${layout.slice(1)} workspace`, `Indawo yokusebenza: ${layout === 'docked' ? 'amaphaneli amile' : layout === 'floating' ? 'amaphaneli antantayo' : 'iphaneli elingezansi'}`)}
                onClick={() => changeWorkspaceMode(layout)}
                style={{
                  minWidth: 54, minHeight: 34, padding: '4px 9px', borderRadius: 8,
                  border: 'none', background: workspaceMode === layout ? 'var(--color-forest-800)' : 'transparent',
                  color: workspaceMode === layout ? 'var(--on-forest-800)' : 'var(--color-forest-800)', cursor: 'pointer',
                  fontSize: 12, fontWeight: 800, textTransform: 'capitalize',
                }}
              >
                {layout === 'docked' ? 'Dock' : layout === 'floating' ? 'Float' : 'Tray'}
              </button>
            ))}
            <button type="button"
              onClick={() => changePanelStop(bottomShow.tools ? 'hidden' : lastPanelStop.current)}
              style={{
                whiteSpace: 'nowrap', minHeight: 34, padding: '4px 9px', borderRadius: 8,
                border: '1px solid var(--border)', background: PAPER, color: 'var(--color-forest-800)',
                cursor: 'pointer', fontSize: 12, fontWeight: 800,
              }}
            >
              {bottomShow.tools ? tr('Hide panels', 'Fihla amaphaneli') : tr('Show panels', 'Bonisa amaphaneli')}
            </button>
          </div>
        )}
        {versionOwner && !editVersion && <button ref={versionsButton} type="button" onClick={() => setVersions('')}
          style={{flexShrink:0, minHeight:isPhone ? 44 : 32, padding:'5px 12px', borderRadius:10,
            border:'1px solid var(--border)', background:PAPER, color:'var(--color-forest-800)', fontSize:13,
            cursor:'pointer', fontWeight:800}}>{tr('Versions', 'Izinguqulo')}</button>}
        {canvasState && canvasState.step !== 'glossy' && (
          <button
            type="button"
            onClick={() => setPreviewFilter(
              canvasState.step === 'water' ? 'water'
                : canvasState.step === 'earthworks' ? 'earthworks'
                : canvasState.step === 'zones' ? 'zones'
                : canvasState.step === 'planting' ? 'planting'
                : canvasState.step === 'structures' ? 'structures'
                : 'all',
            )}
            aria-label={tr('Preview map and choose a plan sheet', 'Buka imephu kusengaphambili bese ukhetha ishidi lohlelo')}
            style={{
              display: isPhone ? 'none' : 'inline-flex', alignItems: 'center', gap: 6,
              minHeight: 32, padding: '5px 12px', borderRadius: 10,
              border: '1px solid var(--border)', background: PAPER, color: 'var(--color-forest-800)',
              cursor: 'pointer', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap',
            }}
          >
            <ImageIcon size={15} /> {tr('Preview map', 'Buka imephu')}
          </button>
        )}
        {/* RETIRED — the Geometry Lock chip. It is jargon, it confused its own author, and the
            recommended Satellite Overlay style ignores it entirely (see isModelChromeStyle). Render
            behaviour belongs to the chosen STYLE, not to a header switch. */}
        {canvasState && (
          <Link
            href={`/facilitator/crops?canvasSite=${encodeURIComponent(canvasState.siteId)}`}
            aria-label={tr("Open this farm's production plan", 'Vula uhlelo lokukhiqiza lwaleli pulazi')}
            style={{
              display: isPhone ? 'none' : 'inline-flex', alignItems: 'center', gap: 6,
              minHeight: 32, padding: '5px 12px', borderRadius: 10,
              border: '1px solid var(--border)', background: PAPER, color: 'var(--color-forest-800)',
              fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap',
            }}
          >
            <Sprout size={15} /> {tr('Production plan', 'Uhlelo lokukhiqiza')}
          </Link>
        )}
        {canvasState && frame && (
          <button
            type="button"
            onClick={() => setPrintOpen(true)}
            aria-label={tr('Print / Export plan set', 'Phrinta / Khipha isethi yohlelo')}
            title={tr('Print / Export — export your exact maps as a PDF plan set or PNGs', 'Phrinta / Khipha — khipha amamephu akho abe yi-PDF noma amafayela e-PNG')}
            style={{
              display: isPhone ? 'none' : 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 32,
              padding: '5px 12px',
              borderRadius: 999,
              border: `1px solid var(--color-forest-800)`,
              background: 'transparent',
              color: 'var(--color-forest-800)',
              cursor: 'pointer',
              fontSize: 12,
              fontWeight: 800,
            }}
          >
            <Printer size={15} /> {tr('Print / Export', 'Phrinta / Khipha')}
          </button>
        )}
        {isPhone && canvasState && (
          <button
            type="button"
            aria-expanded={phoneActionsOpen}
            aria-controls="design-studio-more-actions"
            onClick={() => setPhoneActionsOpen((open) => !open)}
            style={{ flexShrink: 0, minHeight: 44, padding: '0 12px', borderRadius: 12, border: '1px solid #D8D0BB', background: PAPER, color: 'var(--color-forest-800)', fontWeight: 700, cursor: 'pointer' }}
          >
            {tr('More', 'Okunye')}
          </button>
        )}
        {buildInfo?.sha && !isPhone && (
          <div
            title={`Build source: ${buildInfo.source ?? 'unknown'}${buildInfo.branch ? ` · branch ${buildInfo.branch}` : ''}`}
            style={{
              display: 'none',
              alignItems: 'center',
              minHeight: 32,
              padding: '0 10px',
              borderRadius: 999,
              border: '1px solid var(--border)',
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
        <div
          title={saveError ?? undefined}
          style={{
            display: isPhone ? 'none' : 'flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 12,
            opacity: saveError ? 1 : 0.6,
            fontWeight: saveError ? 800 : 400,
            color: saveError ? '#B3261E' : undefined,
            maxWidth: 130,
            lineHeight: 1.15,
          }}
        >
          {saveError && <AlertTriangle size={12} style={{ flexShrink: 0 }} />}
          {saveError ? tr('NOT saved — storage full', 'AKUGCINWANGA — indawo yokugcina igcwele') : saved ? tr('Saved', 'Kugciniwe') : tr('Saving…', 'Kuyagcinwa…')}
        </div>
      </header>

      {isPhone && canvasState && (
        <div id="design-studio-more-actions" hidden={!phoneActionsOpen} style={{ padding: '10px 14px', borderBottom: '1px solid var(--border)', background: PAPER }}>
          <div role="group" aria-label={tr('Other Studio actions', 'Ezinye izenzo zesitudiyo')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link href="/farmer" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', border: '1px solid #D8D0BB', borderRadius: 10, color: 'var(--color-forest-800)', fontWeight: 700 }}>
              {tr('Back to map', 'Buyela kumephu')}
            </Link>
            <Link href={`/facilitator/crops?canvasSite=${encodeURIComponent(canvasState.siteId)}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 12px', border: '1px solid #D8D0BB', borderRadius: 10, color: 'var(--color-forest-800)', fontWeight: 700 }}>
              {tr('Production plan', 'Uhlelo lokukhiqiza')}
            </Link>
            {frame && <button type="button" onClick={() => { setPhoneActionsOpen(false); setPrintOpen(true); }} style={{ minHeight: 44, padding: '0 12px', border: '1px solid #D8D0BB', borderRadius: 10, background: PAPER, color: 'var(--color-forest-800)', fontWeight: 700, cursor: 'pointer' }}>
              {tr('Print / Export', 'Phrinta / Khipha')}
            </button>}
            {canvasState.step !== 'glossy' && (
              <button
                type="button"
                onClick={() => {
                  setPhoneActionsOpen(false);
                  setPreviewFilter(canvasState.step === 'water' ? 'water'
                    : canvasState.step === 'earthworks' ? 'earthworks'
                    : canvasState.step === 'zones' ? 'zones'
                    : canvasState.step === 'planting' ? 'planting'
                    : canvasState.step === 'structures' ? 'structures' : 'all');
                }}
                aria-label={tr('Preview map and choose a plan sheet', 'Buka imephu kusengaphambili bese ukhetha ishidi lohlelo')}
                style={{ minHeight: 44, padding: '0 12px', border: '1px solid #D8D0BB', borderRadius: 10, background: PAPER, color: 'var(--color-forest-800)', fontWeight: 700, cursor: 'pointer' }}
              >
                <ImageIcon size={15} /> {tr('Preview map', 'Buka imephu')}
              </button>
            )}
          </div>
        </div>
      )}

      {/* SAFE MODE (lib/crash-loop.ts). Amber, not red: nothing is broken and nothing is lost —
          the farmer's whole design is on screen and every measurement is its real value. Only the
          background photograph is missing, and only for this load. The button puts it back. */}
      {safeModeVisible && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            flexWrap: 'wrap',
            padding: '8px 14px',
            background: '#FDF4E3',
            borderBottom: '1px solid #E8D5A8',
            color: DARK,
            fontSize: 12.5,
          }}
        >
          <span style={{ fontWeight: 600 }}>
            {safeMode.reason === 'requested'
              ? tr('Light mode — your design is here, without the background photo.', 'Imodi elula — idizayini yakho ilapha, ngaphandle kwesithombe sangemuva.')
              : `${tr('The app kept closing on this design', 'Uhlelo beluvala njalo kule dizayini')}${(() => {
                  // The one-word note the dead load left behind (lib/crash-loop.ts). To the
                  // farmer it reads as plain honesty; in a screenshot it tells whoever is
                  // debugging WHICH step was in flight when iOS killed the page. The phase note
                  // itself stays in English on purpose — it is a debugging breadcrumb, not
                  // farmer-facing instruction.
                  const phase = lastCrashPhase(window.localStorage, safeMode.key);
                  return phase ? `${tr(' — last time while ', ' — okokugcina ngenkathi ')}${phase}` : '';
                })()}${tr(', so it opened without the background photo. Everything you drew is here, and your measurements are unchanged.', ', ngakho luvule ngaphandle kwesithombe sangemuva. Konke okudwebile kulapha, futhi izilinganiso zakho azishintshanga.')}`}
          </span>
          <button
            type="button"
            onClick={exitSafeMode}
            style={{
              minHeight: 36,
              padding: '0 12px',
              borderRadius: 9,
              border: '1px solid #C79A3C',
              background: '#FFFFFF',
              color: DARK,
              fontWeight: 700,
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            {tr('Try the photo again', 'Zama isithombe futhi')}
          </button>
        </div>
      )}

      {editError && (
        <div role="alert" style={{ padding: '8px 14px', background: '#FFF4D9', borderBottom: '1px solid #C79A3C', color: DARK, fontSize: 12.5 }}>
          {editError}
          <button type="button" onClick={() => setEditError(null)} style={{ marginLeft: 12, cursor: 'pointer' }}>Dismiss</button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          style={{
            padding: '8px 14px',
            background: '#FDECEA',
            borderBottom: '1px solid #F3B4AE',
            color: '#7A1C15',
            fontSize: 12.5,
            fontWeight: 600,
          }}
        >
          {saveError} {tr(
            'Your cached glossy renders are the usual culprit — they’ve been cleared automatically; if this persists, clear this site’s data.',
            'Imifanekiso ye-glossy egciniwe ivamise ukuba yimbangela — isusiwe ngokuzenzakalela; uma lokhu kuqhubeka, sula idatha yale sayithi.',
          )}
        </div>
      )}

      {printOpen && canvasState && frame && (
        <DesignPrintLazy
          state={canvasState}
          frame={frame}
          refLayers={refLayers}
          site={glossySite}
          placeName={placeName ?? siteName}
          onClose={() => setPrintOpen(false)}
        />
      )}

      {!chromeCollapsed && (
      <>
      {/* Auto-design is no longer a hero bar — it lives in the quiet Advanced (beta) sheet
          reached from the slim chrome row below. Guidance (wizard + advisor + zone advice)
          is the first-class path now. */}

      {/* The complete, clickable step rail below replaces the old desktop wizard card. On a
          phone the familiar compact wizard remains available above the sheet. */}
      {canvasState && canvasState.step !== 'glossy' && !phoneRivierOverview && (
        <details style={isPhone ? undefined : { display: 'none' }}>
          <summary style={{ cursor: 'pointer', color: 'var(--color-forest-800)', padding: '10px 16px', fontSize: 14, fontWeight: 700 }}>
            {tr('Step guide', 'Umhlahlandlela wezinyathelo')}
          </summary>
          <DesignWizard
            step={canvasState.step}
            setStep={setStep}
            state={canvasState}
            refLayersPresent={{
              boundary: refLayers.boundary.length > 2,
              house: refLayers.house.length > 2,
            }}
          />
        </details>
      )}
      {detectError && (
        <div
          style={{
            margin: '0 14px',
            padding: '8px 12px',
            borderRadius: 10,
            background: 'rgba(181,58,58,0.12)',
            color: '#B53A3A',
            fontSize: 12.5,
          }}
        >
          {detectError}
        </div>
      )}
      </>
      )}

      {/* Slim chrome toggle — reclaim canvas height (the design surface was cramped into
          ~half the screen). Collapsed: a one-line step nav + "Show steps"; expanded: a
          quiet "More space" that folds the auto-design bar + wizard away. */}
      {canvasState && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '3px 14px', minHeight: 34, borderBottom: chromeCollapsed ? '1px solid var(--border)' : 'none', background: PAPER, position: isPhone && topShow.stepNav ? 'sticky' : undefined, top: isPhone && topShow.stepNav ? 54 : undefined, zIndex: isPhone && topShow.stepNav ? 19 : undefined }}>
          {!isPhone && (
            <div style={{ display: 'flex', minWidth: 0, flex: '1 1 auto' }}>
              <CardsStepper step={canvasState.step} onStep={setStep} />
            </div>
          )}
          {isPhone && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: '1 1 auto', color: 'var(--color-forest-800)', fontSize: 12, fontWeight: 800 }}>
              <span style={{ flexShrink: 0 }}>{tr('Design views', 'Izingxenye zomklamo')}</span>
              <select
                aria-label={tr('Choose a design view', 'Khetha ingxenye yomklamo')}
                value={canvasState.step}
                onChange={(event) => { setPhoneActionsOpen(false); setStep(event.target.value as WizardStep); }}
                style={{ flex: '1 1 auto', minWidth: 0, maxWidth: '100%', minHeight: 44, padding: '0 6px', border: '1px solid #B9CCB4', borderRadius: 10, background: PAPER, color: 'var(--color-forest-800)', fontSize: 13, fontWeight: 700 }}
              >
                {STEP_ORDER.map((step, index) => <option key={step} value={step}>{String(index + 1).padStart(2, '0')} · {stepName(step)}</option>)}
              </select>
            </label>
          )}
          {phoneRivierOverview && <button type="button" lang="en"
            className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[var(--border)] px-2 text-sm font-semibold"
            onClick={() => setStep('planting')}>Edit beds</button>}
          {!cardsUi && chromeCollapsed && (() => {
            const idx = STEP_ORDER.indexOf(canvasState.step);
            const navBtn = (disabled: boolean): React.CSSProperties => ({
              width: 30, height: 30, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              borderRadius: 8, border: '1px solid var(--border)', background: PAPER,
              color: disabled ? 'var(--text-muted)' : 'var(--color-forest-800)', cursor: disabled ? 'default' : 'pointer',
              opacity: disabled ? 0.5 : 1, flexShrink: 0, padding: 0,
            });
            return (
              <>
                <button type="button" aria-label={tr('Previous step', 'Isinyathelo esedlule')} disabled={idx <= 0} onClick={() => idx > 0 && setStep(STEP_ORDER[idx - 1])} style={navBtn(idx <= 0)}>
                  <ChevronLeft size={16} />
                </button>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-forest-800)', whiteSpace: 'nowrap' }}>
                  {stepName(canvasState.step)}
                  <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}> · {idx + 1}/{STEP_ORDER.length}</span>
                </span>
                <button type="button" aria-label={tr('Next step', 'Isinyathelo esilandelayo')} disabled={idx >= STEP_ORDER.length - 1} onClick={() => idx < STEP_ORDER.length - 1 && setStep(STEP_ORDER[idx + 1])} style={navBtn(idx >= STEP_ORDER.length - 1)}>
                  <ChevronRight size={16} />
                </button>
              </>
            );
          })()}
          {!simple && (
          <span style={{ marginLeft: 'auto' }}>
            {/* THE TOP HANDLE. Was a two-state "More space" toggle, which could reclaim the wizard
                and nothing else — there was no way to get to just the map. Now a ladder: full →
                slim → hidden, one tap at a time, wrapping back. Simple has no ladder — one fixed
                layout, so this control does not exist there. */}
            <ChromeHandle
              stop={topStop}
              stops={TOP_STOPS}
              onChange={setTopStop}
              invert
              label={tr('Show or hide the steps and header', 'Bonisa noma fihla izinyathelo nesihloko')}
            />
          </span>
          )}
          <button
            type="button"
            onClick={() => setTopStop((c) => (c === 'full' ? 'slim' : 'full'))}
            style={{ display: 'none' }}
          >
            {chromeCollapsed ? <><ChevronDown size={15} /> {tr('Show steps', 'Bonisa izinyathelo')}</> : <><ChevronUp size={15} /> {tr('More space', 'Isikhala esengeziwe')}</>}
          </button>
        </div>
      )}

      {/* Canvas (middle). minHeight floor (not 0) so the map can never be squeezed to a sliver
          on a phone by the tool chrome below it — it always keeps ~45% of the screen.
          canvasWrapRef feeds the phone-only auto-collapse-top-chrome-on-drag effect above. */}
      <div
        ref={canvasWrapRef}
        style={{
          flex: 1,
          position: 'relative',
          // Base on a phone also has to show the line-up question and its arrows above the tools.
          minHeight: canvasState?.step === 'glossy' ? 'calc(100dvh - 132px)' : isPhone && canvasState?.step === 'base' ? '32dvh' : '45dvh',
          // Keep the map controls above the actual palette, including after a split resize.
          ...(isPhone && advisorVisibleRegion ? { '--map-bottom-inset': advisorVisibleRegion.bottomInset + 'px' } : {}),
          marginLeft: isPhone || canvasState?.step === 'glossy' ? 0 : elementsReservedPx,
          marginRight: isPhone || canvasState?.step === 'glossy' ? 0 : layersReservedPx,
        }}
      >
        {canvasState && frame && canvasState.step === 'glossy' && glossyAutoBlocked ? (
          // THE HOLD ITSELF (see glossyAutoBlocked above). Every legacy sheet's thumbnail gets
          // backfilled the moment DesignGlossy mounts — fine once, dangerous stacked on top of a
          // recovering photo bake. Two plain buttons, no image work: opening sheets is now a tap,
          // not an automatic restore this load already nearly died from.
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              padding: 24,
              textAlign: 'center',
              background: PAPER,
            }}
          >
            <p style={{ maxWidth: 360, color: DARK, fontSize: 14, lineHeight: 1.5 }}>
              Your design is here and unchanged. To keep this load light, your saved sheets
              didn&apos;t open on their own this time.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setGlossyAutoBlocked(false)}
                style={{
                  minHeight: 40,
                  padding: '0 16px',
                  borderRadius: 9,
                  border: 'none',
                  background: OCHRE,
                  color: '#FFFFFF',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                Open my sheets
              </button>
              <button
                type="button"
                onClick={() => setStep('review')}
                style={{
                  minHeight: 40,
                  padding: '0 16px',
                  borderRadius: 9,
                  border: '1px solid #C9BFA8',
                  background: '#FFFFFF',
                  color: DARK,
                  fontWeight: 600,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                Back to Review
              </button>
            </div>
          </div>
        ) : canvasState && frame && canvasState.step === 'glossy' && baseHeavyDone ? (
          // GATED ON baseHeavyDone SO THE TWO HEAVIEST PIPELINES ON THIS PAGE NEVER RUN
          // TOGETHER. On a photo farm the base-image effect above is fetching+decoding+baking
          // concurrently with this component's own mount — DesignGlossy reads every cached
          // render and backfills legacy thumbnails the instant it appears. Stacked, that is
          // the very first (never-safe-mode) load that killed Ubhejane. Falling through to the
          // plain canvas below for the handful of frames until the bake settles costs a visible
          // beat, not a crash; DesignGlossy then mounts once, not mid-bake.
          <DesignGlossyLazy
            state={canvasState}
            frame={frame}
            refLayers={refLayers}
            site={glossySite}
            placeName={siteName}
            geometryLock={geometryLock}
            onGeometryLockChange={setGeometryLock}
            onImportPhoto={rivierPractice ? undefined : () => setShowPhotoImport(true)}
            onLineUpPicture={() => { setStep('base'); setEditBase(true); }}
          />
        ) : canvasState && frame ? (
          <>
            {rivierMap && (isPhone || bottomShow.tools) && <RivierLayers dock={rivierDock} width={effectiveDesktopPanelLayout.layers}
              maxWidth={dockLayout?.layersMax ?? DESKTOP_LAYERS_PANEL_MAX}
              onAdvancedTarget={simple ? undefined : setRivierAdvancedLayers}
              wide={wide} onWide={setWide} alternative={alternative} onAlternative={canCompareImagery ? setAlternative : undefined}
              credit={aerial.image?.credit}
              onWidth={width => setDesktopPanelWidth('layers', width)}
              layers={activeLayers} toggle={key => setActiveLayers(prev => ({ ...prev, [key]: !prev[key] }))}
              satellite={satellite} onSatellite={setSatellite} failed={aerial.failed} retry={aerial.retry}
              safe={safeMode.active} loading={aerial.loading} imageryError={aerial.error} />}
            {sketchScope && versionOwner && sketch && (
              <MapNotes key={sketchScope} state={canvasState} siteName={siteName}
                change={handleChange} locked={geometryLock || !saved || !!saveError}
                controls={controls => setInk({scope:sketchScope, controls})} close={() => setInk(null)} />
            )}
            {!penInHeader && penButton}
            <DesignCanvas
              live={liveCanvas}
              sketch={sketch && versionOwner ? {...sketch, notes:readMapSketchNotes(canvasState.mapSketchNotes)} : undefined}
              historySession={!rivierPractice && !fieldEditSample && !authLoading && user && reviewReady?.uid === user.uid
                && reviewReady.siteId === siteId && designBaseMode(canvasState) === 'satellite'
                ? { user, siteId, requested: params.get('flight') ?? '' } : undefined}
              rivierView={rivierMap ? { wide, image: satellite ? aerial.image : undefined } : undefined}
              frame={frame}
              state={canvasState}
              onChange={(next) => handleChange(() => next)}
              tool={tool}
              placeDefId={placeDefId}
              placeSpeciesId={placeSpeciesId}
              zoneDraw={zoneDraw}
              areaFeature={areaFeature}
              lineKind={lineKind}
              activeLayers={activeLayers}
              movableLayers={movableLayers}
              waterInfrastructure={{ visibility: waterInfrastructureVisibility }}
              plantingSublayers={{ visibility: plantingSublayerVisibility }}
              layerElements={{ visibility: layerElementVisibility }}
              mapTextScale={mapTextScale}
              areaFill={areaFill}
              baseAlign={designBaseMode(canvasState) === 'photo' ? (canvasState?.customBase ?? null) : null}
              satelliteOffset={satelliteOffset}
              onComparing={setComparingSatellite}
              bedBlock={bedBlockArmed ? { spec: bedBlockSpec, defId: BED_BLOCK_DEF_ID } : null}
              onPlaceBedBlock={onPlaceBedBlock}
              onToggleSiteReferences={() => setActiveLayers((a) => ({ ...a, references: !a.references }))}
              onToggleSector={() => setActiveLayers((a) => ({ ...a, sector: !a.sector }))}
              // Satellite → drone photo → blank, on the canvas itself. These are the same three
              // handlers as the Base step, so blank cannot acquire a second, divergent scale rule.
              basePhoto={
                rivierMap ? {
                  mode: satellite && !safeMode.active && !aerial.failed ? 'satellite' : 'blank',
                  hasPhoto: false,
                  onSelect: mode => setSatellite(mode === 'satellite'),
                } : !rivierPractice && basePhotoControls(canvasState).canToggle
                  ? {
                      mode: designBaseMode(canvasState),
                      hasPhoto: basePhotoControls(canvasState).hasPhoto,
                      onSelect: (mode) => {
                        if (mode === 'photo') restoreCustomBase();
                        else if (mode === 'blank') useBlankBase();
                        else revertToSatellite();
                      },
                    }
                  : null
              }
              slopeDeg={locationData?.elevation?.slopeDeg}
              aspectDeg={locationData?.elevation?.aspectDeg}
              analysis={analysisControls?.view} lon={lon}
              sectorSite={glossySite}
              lat={rivierPractice ? undefined : lat}
              refLayers={refLayers}
              selectedId={selectedId}
              selectedIds={selectedIds}
              onSelect={handleSelect}
              onSelectMany={handleSelectMany}
              additiveSelect={!simple && multiSelectMode}
              onToggleAdditive={simple ? undefined : () => setMultiSelectMode((m) => !m)}
              onCalibrateScale={onCalibrateScale}
              onEditItem={setEditItemId}
              onToolChange={handleSetTool}
              tracedLayers={tracedLayers}
              tidyPreview={
                tidyPreview
                  ? {
                      kind: tidyPreview.kind,
                      tidiedPoints: tidyPreview.result.points,
                      // Both halves, in the order they happened, so "Tidy" never does something
                      // the sentence under it did not mention.
                      summary: [
                        tidyPreview.result.removed > 0 ? tidyOutlineSummary(tidyPreview.result) : null,
                        tidyPreview.squared ? squareUpSummary(tidyPreview.squared) : null,
                      ].filter(Boolean).join(' ') || tidyOutlineSummary(tidyPreview.result),
                      canConfirm: tidyPreview.result.changed,
                    }
                  : null
              }
              onConfirmTidy={onConfirmTidy ?? undefined}
              onCancelTidy={onCancelTidy ?? undefined}
              snapPreview={
                snapPreview
                  ? {
                      rings: snapPreview.result.updates.map(({ id, points }) => ({ id, points })),
                      summary: snapPreview.reached
                        ? `Nothing was within the usual reach, so this reaches up to ${SNAP_REACH_M} m. ${snapSelectedRingsSummary(snapPreview.result)}`
                        : snapSelectedRingsSummary(snapPreview.result),
                      canConfirm: snapPreview.result.changed,
                    }
                  : null
              }
              onConfirmSnap={onConfirmSnap ?? undefined}
              onCancelSnap={onCancelSnap ?? undefined}
              cleanupPreview={
                cleanupPreview
                  ? {
                      items: cleanupPreview.result.items,
                      summary: alignAndDistributeSummary(cleanupPreview.result),
                      canConfirm: cleanupPreview.result.changed,
                    }
                  : null
              }
              onConfirmCleanup={onConfirmCleanup ?? undefined}
              onCancelCleanup={onCancelCleanup ?? undefined}
            />
          </>
        ) : (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: DARK,
              opacity: 0.6,
            }}
          >
            Loading site…
          </div>
        )}

        {satelliteFailed && !safeMode.active && !rivierPractice && canvasState && canvasState.step !== 'glossy'
          && designBaseMode(canvasState) === 'satellite' && !frame?.satDataUrl && (
          <button type="button" onClick={() => setImageRetry(n => n + 1)}
            style={{ position: 'absolute', top: isPhone ? 10 : 62, left: '50%', transform: 'translateX(-50%)',
              maxWidth: 'calc(100% - 120px)', zIndex: 5, border: '1px solid #d5c6a9', borderRadius: 12,
              minHeight: 44, padding: '7px 12px', background: '#fffdf5', color: '#173927', fontSize: 13, cursor: 'pointer' }}>
            Satellite image unavailable. <strong>Try again</strong>
          </button>
        )}
        {/* The phone palette is fixed to the viewport, outside the canvas flex flow.
            Reserve its measured overlap only for this advice overlay, never for plan geometry. */}
        {!rivierPractice && bottomShow.advisor && canvasState && canvasState.step !== 'glossy' && (
          <div className={isPhone ? 'phone-advisor-region' : undefined}
            style={advisorRegionPresentation(isPhone, advisorVisibleRegion)}>
          <DesignAdvisorLazy
            state={canvasState}
            site={site}
            houseXY={houseXY}
            lastChangeId={canvasState.updatedAt}
            simple={simple}
          />
          </div>
        )}
        <style jsx>{`
          .phone-advisor-region > :global(div) {
            position: relative !important;
            min-height: 0;
            flex-shrink: 1;
            overflow-y: auto;
            pointer-events: auto !important;
          }
        `}</style>
      </div>

      {/* Keep the guide below the photo controls. A fixed guide and oversized
          docks used to cover the alignment buttons when the window narrowed. */}
      <div style={isPhone ? { display: 'contents' } : {
        marginLeft: elementsReservedPx, marginRight: layersReservedPx,
        maxHeight: '32dvh', overflowY: 'auto', overscrollBehavior: 'contain',
      }}>
      {/* Import your own photo — Base step only. Lets a farmer use a drone/aerial photo of their
          own land as the base to draw on, instead of the fetched satellite tile. See
          components/design/BasePhotoImport.tsx and CustomBaseImage (lib/design-canvas.ts). */}
      {rivierPractice && canvasState?.step === 'base' && (
        <p lang="en" className="px-3 pt-2 text-sm text-[var(--text-secondary)]">
          This practice layout uses a scaled drawing of approximate field outlines and example beds.
        </p>
      )}
      {!rivierPractice && (bottomShow.droneTools || bottomShow.droneEntry) && canvasState && canvasState.step === 'base' && (
        <div style={{ padding: '6px 12px 0' }}>
          {basePhotoControls(canvasState).canToggle ? (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
                minHeight: 40,
                padding: '6px 12px',
                borderRadius: 12,
                border: '1px solid rgba(192,122,30,0.35)',
                background: 'rgba(192,122,30,0.08)',
                fontSize: 12.5,
                color: DARK,
              }}
            >
              <ImageIcon size={15} style={{ flexShrink: 0, color: GOLD_DIM }} />
              {/* Three honest grounds for the same plan. Blank is the paper version: it removes
                  only imagery and carries the active m/px with it, so a farmer can compare their
                  working map with the sheet without their areas silently changing. */}
              <span style={{ display: 'inline-flex', borderRadius: 9, overflow: 'hidden', border: `1px solid ${OCHRE}`, flexShrink: 0 }}>
                {([['Satellite', 'satellite'], ['My photo', 'photo'], ['Blank', 'blank']] as const)
                  .filter(([, mode]) => mode !== 'photo' || basePhotoControls(canvasState).hasPhoto)
                  .map(([label, mode]) => {
                  const on = designBaseMode(canvasState) === mode;
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => {
                        if (mode === 'photo') restoreCustomBase();
                        else if (mode === 'blank') useBlankBase();
                        else revertToSatellite();
                      }}
                      style={{
                        minHeight: 30, padding: '4px 11px', border: 'none', cursor: 'pointer',
                        fontSize: 12.5, fontWeight: 700,
                        background: on ? OCHRE : PAPER, color: on ? PAPER : OCHRE,
                      }}
                    >
                      {label}
                    </button>
                  );
                  })}
              </span>
              {/* MICRO-ADJUSTMENT, in place, on the real map — not in a dialog. A drone shot and a
                  satellite tile disagree by a few metres and a few degrees more often than not
                  (different day, different heading, different georeferencing), and that only shows
                  up later, at full size, with the design already drawn on top. Move and TURN, never
                  resize: mPerPx came from the farmer's own two-point calibration on these pixels,
                  so a scale handle here would quietly restate every area and every yield on the
                  plan, while rotation cannot — turning an image does not change what a pixel is
                  worth on the ground. */}
              {bottomShow.droneTools && designBaseMode(canvasState) === 'photo' && canvasState.customBase && (
                <>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                    {([
                      ['◀', -BASE_NUDGE_STEP, 0, 'Nudge photo west'],
                      ['▲', 0, -BASE_NUDGE_STEP, 'Nudge photo north'],
                      ['▼', 0, BASE_NUDGE_STEP, 'Nudge photo south'],
                      ['▶', BASE_NUDGE_STEP, 0, 'Nudge photo east'],
                    ] as const).map(([glyph, ddx, ddy, label]) => (
                      <button key={glyph} type="button" title={`${label} — hold to keep going`} aria-label={label}
                        {...holdProps(() => nudgeBase(ddx, ddy))} style={STEP_BTN}
                      >
                        {glyph}
                      </button>
                    ))}
                  </span>
                  {/* THE ANGLE ADJUSTER (Rory: "this is good we just need a angle adjuster"). The
                      running total is shown because a farmer squaring a photo by eye needs to know
                      how far they have turned it and how to get back to square. */}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }} title={`Turn your photo to square it with the satellite (±${MAX_BASE_ROTATION}°)`}>
                    {([
                      ['↺', -BASE_ROTATE_STEP, 'Turn photo anticlockwise'],
                      ['↻', BASE_ROTATE_STEP, 'Turn photo clockwise'],
                    ] as const).map(([glyph, ddeg, label]) => (
                      <button key={glyph} type="button" title={`${label} — hold to keep turning`} aria-label={label}
                        {...holdProps(() => rotateBase(ddeg))} style={{ ...STEP_BTN, fontSize: 13 }}
                      >
                        {glyph}
                      </button>
                    ))}
                    <span style={{ fontSize: 12, opacity: 0.75, minWidth: 34, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {(liveAlign.rotationDeg ?? 0).toFixed(1)}°
                    </span>
                  </span>
                  {/* THE SIZE ADJUSTER (Rory: "i want to be able to adjust the size for micro
                      adjustments once inserted but we have to get the scaling right"). Unlike the
                      nudge and the angle, this one DOES move the metres — resizing a photo until
                      its features sit on the satellite underneath is a scale correction, and the
                      frame's metres-per-pixel is derived from it (customBaseMPerPx) so the app can
                      never measure the picture at a size it is not drawn at. Fade the photo with
                      See through while doing it and the two can be matched feature by feature. */}
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, flexShrink: 0 }} title="Resize your photo to match the satellite underneath. This is a SCALE correction — your measurements follow it.">
                    {([
                      ['−', 1 / BASE_SCALE_STEP, 'Make photo smaller'],
                      ['+', BASE_SCALE_STEP, 'Make photo bigger'],
                    ] as const).map(([glyph, factor, label]) => (
                      <button key={glyph} type="button" title={`${label} — hold to keep resizing`} aria-label={label}
                        {...holdProps(() => scaleBase(factor))} style={{ ...STEP_BTN, fontSize: 13 }}
                      >
                        {glyph}
                      </button>
                    ))}
                    {/* A SLIDER AS WELL AS THE STEPPERS (Rory: "i want a slider to increase the
                        size of the drone photo for micro adjustments to fit the satellite").
                        Matching a photo to satellite features is a continuous judgement made by
                        eye — you overshoot, come back, and settle — and that is a drag, not a
                        count of taps. The steppers stay for the last fine increment, where a
                        slider's pixel is coarser than one press. Both write through the same
                        clamped path, so the two can never disagree. */}
                    <input
                      type="range"
                      aria-label="Photo size"
                      min={MIN_BASE_SCALE}
                      max={MAX_BASE_SCALE}
                      step={0.01}
                      value={liveAlign.scale ?? 1}
                      onChange={(e) => stepAlign((a) => ({ ...a, scale: Number(e.target.value) }))}
                      onPointerUp={commitAlign}
                      onKeyUp={commitAlign}
                      onBlur={commitAlign}
                      style={{ width: 96 }}
                    />
                    <span style={{ fontSize: 12, opacity: 0.75, minWidth: 38, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {Math.round((liveAlign.scale ?? 1) * 100)}%
                    </span>
                  </span>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexShrink: 0 }} title={tr('Fade your photo to see the satellite underneath while you line them up', 'Fiphaza isithombe sakho ukuze ubone esesathelayithi ngaphansi ngesikhathi usiqondanisa')}>
                    <span style={{ fontSize: 12, opacity: 0.75 }}>{tr('See through', 'Bona okungaphansi')}</span>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={canvasState.customBase.opacity ?? 1}
                      onChange={(e) => setBaseOpacity(Number(e.target.value))}
                      style={{ width: 74 }}
                    />
                  </label>
                  {(canvasState.customBase.dx || canvasState.customBase.dy
                    || canvasState.customBase.rotationDeg
                    || (canvasState.customBase.opacity ?? 1) !== 1) && (
                    <button
                      type="button"
                      onClick={resetBaseAlign}
                      title="Put the photo back where it was imported — square, in place, fully opaque"
                      style={{ border: 'none', background: 'transparent', color: DARK, opacity: 0.65, fontWeight: 600, cursor: 'pointer', fontSize: 12, padding: '4px 4px' }}
                    >
                      Reset
                    </button>
                  )}
                </>
              )}
              {satelliteSource && (
                <span role="group" aria-label="Line up the satellite picture" lang="en"
                  style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  {comparingSatellite ? (
                    <span>To line up the picture, switch back to {SATELLITE_NAME[satelliteSource]} under Photos.</span>
                  ) : (
                    <>
                      <span role="status">
                        {pictureChecked
                          ? simple ? 'The picture lines up with your drawing.' : `${SATELLITE_NAME[satelliteSource]} picture lined up (${describeShift(wantedShift)})`
                          : pictureMoved
                            ? `Picture moved ${describeShift(wantedShift)}. Does your drawing sit on the same roof now?`
                            : 'Does your drawing sit on the same roof in the picture? If not, move the picture with the arrows. Your drawing stays as it is.'}
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                        {([
                          ['◀', -SATELLITE_SHIFT_STEP_M, 0, 'Move satellite picture west'],
                          ['▲', 0, SATELLITE_SHIFT_STEP_M, 'Move satellite picture north'],
                          ['▼', 0, -SATELLITE_SHIFT_STEP_M, 'Move satellite picture south'],
                          ['▶', SATELLITE_SHIFT_STEP_M, 0, 'Move satellite picture east'],
                        ] as const).map(([glyph, east, north, label]) => (
                          <button key={glyph} type="button" title={`${label}. Hold to keep going`} aria-label={label}
                            {...holdProps(() => nudgeSatellite(east, north))}
                            // A keyboard press has no pointer events, so it arrives here alone.
                            onClick={(e) => { if (e.detail === 0) { nudgeSatellite(east, north); commitShift(); } }}
                            style={{ ...STEP_BTN, width: 36, height: 36 }}
                          >
                            {glyph}
                          </button>
                        ))}
                      </span>
                      {!pictureChecked && (
                        <button type="button" onClick={() => saveShift(wantedShift, true)}
                          style={{ minHeight: 36, padding: '4px 14px', border: 0, borderRadius: 9,
                            background: GREEN, color: '#FFFFFF', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}>
                          Yes, it lines up
                        </button>
                      )}
                      {pictureMoved && !holdShift && (
                        <button type="button" onClick={() => saveShift(NO_SHIFT)}
                          style={{ border: 'none', background: 'transparent', color: DARK, opacity: 0.65, fontWeight: 600, cursor: 'pointer', fontSize: 12, padding: '4px 4px' }}>
                          Put picture back
                        </button>
                      )}
                    </>
                  )}
                </span>
              )}
              <span style={{ flex: 1, minWidth: 0 }} />
              {/* Adjusting used to mean living with whatever the first pass produced. This reopens
                  the aligner, where the photo can be moved, resized and faded against the
                  satellite before being re-applied. */}
              <button
                type="button"
                onClick={() => setShowPhotoImport(true)}
                style={{ border: 'none', background: 'transparent', color: GOLD_DIM, fontWeight: 700, cursor: 'pointer', fontSize: 12.5, padding: '4px 6px' }}
              >
                {designBaseMode(canvasState) === 'photo'
                  ? t('designPhotoAdjust')
                  : basePhotoControls(canvasState).hasPhoto ? t('designPhotoUseDifferent') : t('designPhotoUseAerial')}
              </button>
              {/* Destructive, so it is quiet, last in the row, and asks first. */}
              {basePhotoControls(canvasState).hasPhoto && (
                <button
                  type="button"
                  onClick={deleteCustomBase}
                  title={t('designPhotoRemoveTitle')}
                  style={{ border: 'none', background: 'transparent', color: '#B53A3A', fontWeight: 600, cursor: 'pointer', fontSize: 12.5, padding: '4px 6px' }}
                >
                  {t('designPhotoRemove')}
                </button>
              )}
              {/* Hides the STRIP, not the photo — "Remove photo" beside it is the one that
                  touches the design, which is why that one is red and asks first and this one is
                  a grey ×. Simple has no per-section dismiss — one fixed layout. */}
              {!simple && <SectionClose onClick={() => hideSection('droneTools')} what="the photo controls" />}
            </div>
          ) : (
            /* Was a dashed, small-text row sitting in a stack of similar-looking dashed hint rows,
               so it read as a tip rather than a control — Rory asked for a way to import a drone
               photo while looking straight at the button for it. Solid fill, a real label, and
               the question moved to a subtitle. The copy names Google Earth as well as a
               drone: rural-SA Mapbox/Esri imagery is often blurry, and nothing here cares where
               the aerial came from. */
            <button
              type="button"
              onClick={() => setShowPhotoImport(true)}
              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, padding: '8px 14px', borderRadius: 12, border: `1px solid ${OCHRE}`, background: 'rgba(192,122,30,0.12)', color: GOLD_DIM, cursor: 'pointer', textAlign: 'left' }}
            >
              <ImageIcon size={18} style={{ flexShrink: 0 }} />
              <span style={{ flex: 1, lineHeight: 1.3 }}>
                <span style={{ display: 'block', fontWeight: 800, fontSize: 14 }}>{tr('Use your own aerial photo', 'Sebenzisa isithombe sakho esithathwe phezulu')}</span>
                <span style={{ display: 'block', fontSize: 12, opacity: 0.85 }}>{tr('A drone shot or a Google Earth capture — sharper than this satellite view. Line it up and set the scale.', 'Isithombe sedrone noma esithathwe ku-Google Earth — sicace kakhulu kunalesi sesathelayithi. Siqondanise nesithombe esingaphansi bese usetha isikali.')}</span>
              </span>
              <ChevronRight size={18} style={{ flexShrink: 0 }} />
            </button>
          )}
        </div>
      )}

      {!rivierPractice && showPhotoImport && (
        <BasePhotoImportLazy
          onApply={applyCustomBase}
          onClose={() => setShowPhotoImport(false)}
          // The TRUE satellite as the backdrop. On a custom base frame.satDataUrl IS the farmer's
          // photo, so passing it here made the aligner show the photo as its own reference —
          // "line your photo up against your photo" (Rory: "theres no satelite underlay"). The
          // real satellite rides in frame.underlayDataUrl while a custom base is active.
          satDataUrl={canvasState?.useCustomBase ? frame?.underlayDataUrl ?? null : frame?.satDataUrl ?? null}
          // Adjusting reopens ON the farmer's photo with its calibrated scale carried, instead of
          // on a file picker (Rory: "i click adjust photo and it goes to add a new photo").
          //
          // THE PRISTINE ORIGINAL, never frame.satDataUrl. satDataUrl is the BAKED image: it has
          // the nudge and the angle already burned in, and (until the backdrop fill) transparent
          // gaps where the photo no longer covered the frame. Handing that back to the aligner
          // re-applied the alignment on top of itself on the next Use, and the aligner exports
          // JPEG — a format with no alpha — so those gaps would have been composited to solid
          // BLACK and uploaded to Storage as the farmer's new permanent base photo.
          initialPhotoDataUrl={canvasState?.useCustomBase
            ? (customBaseSourceRef.current?.url === canvasState.customBase?.url
              ? customBaseSourceRef.current?.dataUrl ?? null
              : null)
            : null}
          initialMPerPx={canvasState?.useCustomBase ? canvasState.customBase?.mPerPx ?? null : null}
          simple={simple}
        />
      )}

      {/* "Just beds & trees" quick path — for the farmer who doesn't want the full permaculture
          plan. Offered on the first (Base) step; jumps straight to Planting. */}
      {bottomShow.shortcuts && canvasState && canvasState.step === 'base' && (
        <div style={{ padding: '6px 12px 0', display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            onClick={() => setStep('planting')}
            style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '6px 12px', borderRadius: 12, border: '1px dashed rgba(31,77,43,0.4)', background: 'transparent', color: GREEN, cursor: 'pointer', textAlign: 'left', fontSize: 12.5 }}
          >
            <Sprout size={15} style={{ flexShrink: 0 }} />
            <span style={{ flex: 1 }}>
              <span style={{ fontWeight: 800 }}>{tr('Just want beds & trees?', 'Ufuna imibhede nezihlahla kuphela?')}</span> {tr('Skip ahead — place them, then plan your crops.', 'Yeqela phambili — kubeke, bese uhlela izitshalo zakho.')}
            </span>
            <ChevronRight size={16} style={{ flexShrink: 0 }} />
          </button>
          {!simple && <SectionClose onClick={() => hideSection('shortcuts')} what="the skip-ahead offer" />}
        </div>
      )}

      {/* DRIP DOWN EVERY BED — the Water step's one-tap chore button. Lives here, not on Planting,
          because this is where a farmer is thinking about water, and it is deliberately a plain
          labelled row rather than another glyph in the crowded tool strip. */}
      {bottomShow.shortcuts && canvasState && canvasState.step === 'water' && onDripAllBeds && (
        <div style={{ padding: '6px 12px 0', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={onDripAllBeds}
            style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '6px 14px', borderRadius: 12, border: `1px solid ${OCHRE}`, background: 'rgba(192,122,30,0.10)', color: GREEN, cursor: 'pointer', textAlign: 'left', fontSize: 12.5, flexShrink: 0 }}
          >
            <Droplets size={15} style={{ flexShrink: 0 }} />
            <span><span style={{ fontWeight: 800 }}>{tr('Drip all beds', 'Faka imigqa yokunisela kuyo yonke imibhede')}</span> — {tr('one line down the centre of each', 'umugqa owodwa phakathi nendawo embhedeni ngamunye')}</span>
          </button>
          {dripNote && (
            <span style={{ fontSize: 12, color: DARK, opacity: 0.75, flex: 1, minWidth: 0 }}>{dripNote}</span>
          )}
        </div>
      )}

      {/* Step-by-step guide — the walked micro-task checklist for the current step, with a
          "Do this" that arms the right tool and a "Why this matters" lesson. */}
      {/* bottomShow.stepBar was computed and then never read — the guide was the one band the
          ladder promised to fold and didn't. It is on the ladder now, and carries its own ×. */}
      {bottomShow.stepBar && canvasState && canvasState.step !== 'glossy' && canvasState.step !== 'review' && (
        <div style={isPhone ? {
          // The fixed mobile palette covers the end of these guides. Leave room to scroll Water's
          // tank calculator and Base's photo controls above it instead of hiding them.
          marginBottom: canvasState.step === 'water' ? 260 : canvasState.step === 'base' ? 220 : 0,
        } : {
          maxWidth: 560,
          margin: '0 auto 10px',
        }}>
          <StepGuideLazy
            onHide={simple ? undefined : () => hideSection('stepGuide')}
            step={canvasState.step}
            state={canvasState}
            ctx={{ hasBoundary: refLayers.boundary.length >= 3, hasHouse: refLayers.house.length >= 3 }}
            onArm={armSubStep}
            monthlyRainfallMm={locationData?.rainfall?.monthly}
            onDailyWaterUseLChange={(dailyWaterUseL) => {
              handleChange((prev) => ({
                ...prev,
                dailyWaterUseL,
                updatedAt: new Date().toISOString(),
              }));
            }}
            onNextStep={() => {
              const i = STEP_ORDER.indexOf(canvasState.step);
              if (i >= 0 && i < STEP_ORDER.length - 1) setStep(STEP_ORDER[i + 1]);
            }}
            planCropsHref={`/facilitator/crops?canvasSite=${encodeURIComponent(canvasState.siteId)}&auto=1`}
          />
        </div>
      )}

      </div>

      {/* Zone ADVICE (guided mode, zones step) — the guidance half of the hybrid. Lima's
          spatial suggestions as short text advice; tap a row to ARM that zone chip and draw
          it yourself. Nothing is committed to the canvas. */}
      {canvasState && canvasState.step === 'zones' && (
        <div style={{ padding: '8px 14px 0' }}>
          {zoneAdvice.length === 0 ? (
            <button
              type="button"
              onClick={runZoneAdvice}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                width: '100%',
                minHeight: 48,
                borderRadius: 12,
                border: `1.5px solid ${GREEN}`,
                background: 'transparent',
                color: GREEN,
                fontWeight: 700,
                fontSize: 14.5,
                cursor: 'pointer',
              }}
            >
              <Lightbulb size={18} /> Where do my zones go?
            </button>
          ) : (
            <div
              style={{
                border: `1px solid ${GOLD}`,
                borderRadius: 12,
                background: 'rgba(31,77,43,0.04)',
                padding: '8px 10px',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6 }}>
                <Lightbulb size={16} color={GREEN} style={{ flexShrink: 0, marginTop: 2 }} />
                <span style={{ flex: 1, fontSize: 12.5, lineHeight: 1.35, color: DARK }}>
                  Lima marked where each zone would work well. Tap a zone, then draw it yourself.
                </span>
                <SpeakButton
                  text="Lima marked where each zone would work well. Tap a zone, then draw it yourself."
                  size={16}
                  color={GREEN}
                />
                <button
                  type="button"
                  onClick={() => setZoneAdvice([])}
                  aria-label="Hide advice"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 3,
                    minHeight: 32,
                    padding: '0 6px',
                    background: 'transparent',
                    border: 'none',
                    color: '#8A7C63',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  <X size={13} /> Hide
                </button>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {zoneAdvice.map((pin) => (
                  <button
                    key={pin.id}
                    type="button"
                    onClick={() => armZoneFromAdvice(pin.zone)}
                    title={pin.note}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      maxWidth: '100%',
                      minHeight: 44,
                      padding: '4px 10px',
                      borderRadius: 999,
                      border: zoneDraw === pin.zone && tool === 'zone' ? `2px solid ${GREEN}` : '1px solid var(--border)',
                      background: '#FFFFFF',
                      color: DARK,
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span
                      aria-hidden
                      style={{
                        width: 16,
                        height: 16,
                        flexShrink: 0,
                        borderRadius: '50%',
                        background: ZONE_DEFS[pin.zone].color,
                        border: '1px solid rgba(11,18,11,0.25)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 9,
                        fontWeight: 800,
                        color: '#FFFFFF',
                      }}
                    >
                      {pin.zone}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {pin.note}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* THE WAY BACK. `hidden` must never be a dead end: with both edges down there would
          otherwise be no control on screen at all, and a canvas tap places an element rather than
          restoring chrome — so tapping the map to get out would silently edit the design. These
          rails are small, always present when their edge is hidden, and carry the same handle. */}
      {!topShow.stepNav && (
        <div style={{ position: 'fixed', top: 'calc(env(safe-area-inset-top, 0px) + 4px)', left: 0, right: 0, display: 'flex', justifyContent: 'center', zIndex: 30, pointerEvents: 'none' }}>
          <span style={{ pointerEvents: 'auto', background: PAPER, borderRadius: 999, padding: '0 12px', boxShadow: '0 4px 14px -6px rgba(0,0,0,0.35)', border: '1px solid var(--border)' }}>
            <ChromeHandle stop={topStop} stops={TOP_STOPS} onChange={setTopStop} invert label="Show the steps again" />
          </span>
        </div>
      )}
      {!bottomShow.tools && !sketch && (!simple || isPhone) && (
        <div style={{ position: 'fixed', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 4px)', left: 0, right: 0, display: 'flex', justifyContent: 'center', zIndex: 30, pointerEvents: 'none' }}>
          <span style={{ pointerEvents: 'auto', background: PAPER, borderRadius: 999, padding: '0 12px', boxShadow: '0 4px 14px -6px rgba(0,0,0,0.35)', border: '1px solid var(--border)' }}>
            <ChromeHandle stop={effectiveBottomStop} stops={BOTTOM_STOPS} onChange={changePanelStop} label="Show the tools again" />
          </span>
        </div>
      )}

      {/* Palette (docked bottom). bottomShow.tools is the last rung: without this gate the ladder's
          `hidden` still left the whole tool row on screen, so "just the map" was never actually
          reachable — the rail above is what brings it back.
          `!previewFilter` because the palette's floating mode portals itself to <body> at
          zIndex 900, ABOVE this page's Preview map overlay (zIndex 60) — so a parked Elements
          panel followed the farmer onto the preview screen and sat over the sheet buttons. The
          docked strip is covered by the opaque overlay anyway; only the portal escaped it.
          Unmounting is safe: floating mode and position live in localStorage, not in the
          component, so the panel comes back exactly where it was parked. */}
      {bottomShow.tools && canvasState && canvasState.step !== 'glossy' && !previewFilter && !phoneRivierOverview && (
        <DesignPalette
          analysis={analysisControls && frame && canvasState.siteId===siteId ? {
            ...analysisControls,
            waterEdit:versionOwner ? {change:handleChange,locked:geometryLock || !saved || !!saveError} : undefined,
            roofFrame:{state:canvasState,w:frame.imgW,h:frame.imgH,mPerPx:frame.mPerPx,house:refLayers.house},
          } : analysisControls}
          phoneSheetRef={setPhonePaletteElement}
          bottomStop={effectiveBottomStop}
          onBottomStopChange={changePanelStop}
          hiddenSections={simple ? undefined : { count: dismissed.length, onRestore: showAllSections }}
          step={canvasState.step}
          tool={tool}
          setTool={handleSetTool}
          placeDefId={placeDefId}
          setPlaceDefId={setPlaceDefId}
          placeSpeciesId={placeSpeciesId}
          setPlaceSpeciesId={setPlaceSpeciesId}
          zoneDraw={zoneDraw}
          setZoneDraw={setZoneDraw}
          selectedZone={selectedZone}
          areaFeature={areaFeature}
          setAreaFeature={setAreaFeature}
          lineKind={lineKind}
          setLineKind={setLineKind}
          activeLayers={activeLayers}
          layerSelection={{
            counts: layerSelectionCounts,
            onToggle: toggleLayerSelection,
            childCount: childSelectionCount,
            onToggleChild: toggleChildSelection,
          }}
          layerMovement={{ movable: movableLayers, onMovableChange: setMovableLayers }}
          waterInfrastructure={{
            visibility: waterInfrastructureVisibility,
            onVisibilityChange: setWaterInfrastructureVisibility,
          }}
          plantingSublayers={{
            visibility: plantingSublayerVisibility,
            onVisibilityChange: setPlantingSublayerVisibility,
          }}
          layerElements={{
            childrenByLayer: layerElementChildrenByLayer,
            visibility: layerElementVisibility,
            onVisibilityChange: setLayerElementVisibility,
          }}
          desktopAside={!isPhone}
          desktopPanelLayout={effectiveDesktopPanelLayout}
          onDesktopPanelWidthChange={setDesktopPanelWidth}
          workspaceMode={effectiveWorkspaceMode}
          textScaleControl={{ value: mapTextScale, onChange: setMapTextScale }}
          selectedIdentity={selectedIdentity}
          areaFillControl={{ value: areaFill, onChange: changeAreaFill }}
          bedBlockControl={bedBlockControl}
          fieldBlocksInUse={!!canvasState?.zones.some((zone) => zone.feature === 'staple_garden')}
          fieldBlocksPanel={frame && <div><FieldBlocksPanel
            state={canvasState}
            frame={frame}
            selectedId={selectedId}
            applyError={editError}
            onExport={(request, formCurrent) => {
              const expected = { state: canvasState, frame, selectedId, actor: fieldEditActor };
              if (!expected.state || !expected.frame || typeof request.allFields !== 'boolean'
                || typeof request.includeLabels !== 'boolean' || !request.allFields && !request.fieldId) {
                return Promise.resolve({ status: 'held' as const, message: 'Select the current saved field before exporting.' });
              }
              return deliverFieldLayoutExport({ state: expected.state, frame: expected.frame, actor: expected.actor,
                selection: request.allFields ? { kind: 'all' } : { kind: 'selected', fieldId: request.fieldId! },
                includeLabels: request.includeLabels,
                isCurrent: () => {
                  const live = fieldExportView.current;
                  return fieldExportMounted.current && live.state === expected.state && live.frame === expected.frame
                    && live.selectedId === expected.selectedId && live.actor.owner === expected.actor.owner
                    && live.actor.sample === expected.actor.sample && live.actor.loading === expected.actor.loading && formCurrent();
                } });
            }}
            onDraw={() => {
              setAreaFeature('staple_garden');
              setZoneDraw(3);
              handleSetTool('zone');
              setActiveLayers(a => ({ ...a, planting: true }));
            }}
            onSelect={id => { handleSetTool('select'); setSelectedIds([id]); }}
            onApply={(id, name, config, acknowledge) => {
              const expectedSource = fieldBlockSourceKey(canvasState, id, frame);
              const allocations = readFieldBlockAllocations(fieldEditActor);
              // Validate beside the form, then repeat against the actual queued
              // state/frame: a once-valid preview cannot adopt a replacement field.
              assertFieldBlockLayoutReadable(allocations);
              configureFieldBlock(canvasState, id, name, config, frame, fieldBlockAllocatedIds(allocations, canvasState));
              let appliedSource: string | null = null;
              handleChange(prev => {
                assertFieldBlockAllocationsCurrent(allocations);
                const currentFrame = fieldFrameRef.current;
                if (currentFrame && appliedSource && fieldBlockSourceKey(prev, id, currentFrame) === appliedSource) return prev;
                if (!currentFrame || fieldBlockSourceKey(prev, id, currentFrame) !== expectedSource)
                  throw Error('The field or map scale changed. Reload its settings before applying this layout.');
                const current = readFieldBlockAllocations(fieldEditActor);
                assertFieldBlockLayoutReadable(current);
                const next = configureFieldBlock(prev, id, name, config, currentFrame, fieldBlockAllocatedIds(current, prev));
                assertFieldBlockAllocationsCurrent(current);
                return next;
              }, result => {
                const currentFrame = fieldFrameRef.current;
                if (!currentFrame) return;
                appliedSource = fieldBlockSourceKey(result, id, currentFrame);
                // A result receipt is not a commit: the form consumes it only
                // when those exact source values reach its committed props.
                acknowledge?.(appliedSource);
              });
              handleSetTool('select');
              setActiveLayers(a => ({ ...a, planting: true }));
            }}
          /><FieldLayoutImportPanel contextKey={fieldImportContextKey} sample={fieldEditActor.sample}
            onDiscard={discardFieldLayoutImport}
            onRead={(file, formCurrent) => {
              const expected = { state: canvasState, frame, actor: fieldEditActor };
              return readFieldLayoutImportFile({ ...expected, file, formIsCurrent: formCurrent, isCurrent: () => {
                const live = fieldExportView.current;
                return fieldExportMounted.current && live.state === expected.state && live.frame === expected.frame
                  && live.actor === expected.actor;
              } });
            }}
            onAppend={(review, ids, formCurrent) => new Promise(resolve => {
              try {
                const action = beginFieldLayoutImportAppend(review, ids, newId, formCurrent);
                handleChange(prev => {
                  const currentFrame = fieldFrameRef.current;
                  if (!currentFrame) throw Error('The map reference is unavailable. Read the KML again.');
                  return action.apply(prev, currentFrame);
                }, written => {
                  try {
                    action.written(written);
                    setActiveLayers(value => ({ ...value, planting: true }));
                    resolve({ status: 'applied', message: `${ids.length} field outline${ids.length === 1 ? '' : 's'} saved. Select a field to choose beds or open ground.` });
                  } catch {
                    action.failed();
                    resolve({ status: 'held', message: 'The saved map changed during this action. Check its current field outlines before importing again.' });
                  }
                }, message => { action.failed(); resolve({ status: 'held', message }); });
              } catch (error) { resolve({ status: 'held', message: (error as Error).message }); }
            })}
          /></div>}
          setActiveLayers={setActiveLayers}
          onUndo={handleUndo}
          canUndo={undoStack.current.length > 0}
          onRedo={handleRedo}
          canRedo={redoStack.current.length > 0}
          onDeleteSelected={onDeleteSelected}
          onDuplicateSelected={onDuplicateSelected}
          onTidySelected={onTidySelected}
          onSnapSelected={onSnapSelected}
          onCleanupSelected={onCleanupSelected}
          angleControl={angleControl}
          sizeControl={sizeControl}
          swaleControl={swaleControl}
          windControl={windControl}
          // The biome NAME, never the registry key — the palette needs the name for
          // biomeClimates() and converts to a key itself for SpeciesPicker. Passing the key here
          // made biomeClimates fall through to "unknown biome, don't filter", which put temperate
          // apple/pear/plum/olive chips on a subtropical coast.
          siteBiome={site?.biome}
          siteMinTempC={plantingColdMinimum(locationData?.climate)}
          simple={simple}
          layerPanelTarget={gardenLayers ? undefined : simple ? null : rivierAdvancedLayers}
        />
      )}

      {/* Per-layer glossy preview overlay — opened by "Preview map" on any design step, so the
          farmer can generate a beautiful single-layer map without leaving their place in the flow. */}
      {canvasState && frame && previewFilter && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: PAPER, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
            <ImageIcon size={18} color={GOLD_DIM} />
            <span style={{ fontWeight: 800, color: GREEN, fontSize: 15 }}>{tr('Preview map', 'Buka imephu')}</span>
            <button
              type="button"
              onClick={() => setPreviewFilter(null)}
              style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 4, background: 'transparent', border: 'none', color: GREEN, fontSize: 14, fontWeight: 700, cursor: 'pointer', minHeight: 40, padding: '0 6px' }}
            >
              <X size={18} /> {tr('Close', 'Vala')}
            </button>
          </div>
          <div style={{ flex: 1, position: 'relative', minHeight: 0 }}>
            <DesignGlossyLazy
              state={previewCanvasState ?? canvasState}
              frame={frame}
              refLayers={refLayers}
              site={glossySite}
              placeName={siteName}
              geometryLock={geometryLock}
              onGeometryLockChange={setGeometryLock}
              initialFilter={previewFilter}
              onImportPhoto={rivierPractice ? undefined : () => setShowPhotoImport(true)}
            />
          </div>
        </div>
      )}

      {/* Item edit sheet */}
      {editItem && (
        <ItemEditSheet
          item={editItem}
          onCancel={() => setEditItemId(null)}
          onDelete={() => {
            const id = editItem.id;
            setEditItemId(null);
            handleChange((prev) => ({
              ...prev,
              items: prev.items.filter((i) => i.id !== id),
              updatedAt: new Date().toISOString(),
            }));
            setSelectedIds((prev) => prev.filter((x) => x !== id));
          }}
          onSave={(patch) => {
            const id = editItem.id;
            handleChange((prev) => ({
              ...prev,
              items: prev.items.map((i) => (i.id === id ? { ...i, ...patch } : i)),
              updatedAt: new Date().toISOString(),
            }));
            setEditItemId(null);
          }}
        />
      )}
    </div>
  );
}

interface ItemEditPatch {
  label?: string;
  note?: string;
  status?: ElementStatus;
  wM?: number;
  hM?: number;
  rot?: number;
}

function ItemEditSheet({
  item,
  onCancel,
  onDelete,
  onSave,
}: {
  item: PlacedItem;
  onCancel: () => void;
  onDelete: () => void;
  onSave: (patch: ItemEditPatch) => void;
}) {
  const { t } = useLanguage();
  const def = ELEMENTS_BY_ID[item.defId];
  // Width, length and angle apart: straight-sided things, and ponds, which are rarely dug round.
  const isRect = !!def && canTurn(def);
  const isGate = item.defId === 'gate';
  const [label, setLabel] = useState(item.label ?? '');
  const [note, setNote] = useState(item.note ?? '');
  const [status, setStatus] = useState<ElementStatus>(item.status === 'existing' ? 'existing' : 'proposed');
  const [wM, setWM] = useState(String(item.wM ?? def?.wM ?? 1));
  const [hM, setHM] = useState(String(item.hM ?? def?.hM ?? 1));
  const [rot, setRot] = useState(String(Math.round(item.rot ?? 0)));

  function handleSave() {
    const parsedW = parseFloat(wM);
    const parsedH = parseFloat(hM);
    const patch: ItemEditPatch = {
      label: label.trim() ? label.trim() : undefined,
      note: note.trim() ? note.trim() : undefined,
      status,
    };
    if (Number.isFinite(parsedW) && parsedW > 0) {
      patch.wM = parsedW;
      if (!isGate) patch.hM = isRect ? (Number.isFinite(parsedH) && parsedH > 0 ? parsedH : parsedW) : parsedW;
    }
    if (isRect) {
      const parsedRot = parseFloat(rot);
      if (Number.isFinite(parsedRot)) patch.rot = ((parsedRot % 360) + 360) % 360;
    }
    onSave(patch);
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        display: 'flex',
        alignItems: 'flex-end',
        background: 'rgba(11,18,11,0.45)',
      }}
      onClick={onCancel}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          background: PAPER,
          borderTopLeftRadius: 18,
          borderTopRightRadius: 18,
          padding: '16px 18px calc(18px + env(safe-area-inset-bottom))',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          maxHeight: '80dvh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {def?.art ? (
            <img src={def.art} alt="" aria-hidden style={{ width: 24, height: 24, objectFit: 'contain' }} />
          ) : (
            <span style={{ fontSize: 20 }}>{def?.icon}</span>
          )}
          <span style={{ fontWeight: 700, fontSize: 16, color: DARK }}>{def?.name ?? 'Item'}</span>
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
          Label
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={def?.name}
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(11,18,11,0.2)',
              padding: '0 12px',
              fontSize: 14,
              background: '#FFFFFF',
              color: DARK,
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
          Note
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. 5000 L"
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(11,18,11,0.2)',
              padding: '0 12px',
              fontSize: 14,
              background: '#FFFFFF',
              color: DARK,
            }}
          />
        </label>

        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
          {t('designStatus')}
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ElementStatus)}
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(11,18,11,0.2)',
              padding: '0 12px',
              fontSize: 14,
              background: '#FFFFFF',
              color: DARK,
            }}
          >
            <option value="proposed">{t('designStatusProposed')}</option>
            <option value="existing">{t('designStatusExisting')}</option>
          </select>
        </label>

        <div style={{ display: 'flex', gap: 10 }}>
          <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
            {isGate ? t('designElementGateLength') : isRect ? t('designElementWidth') : t('designElementSize')}
            <input
              type="number"
              inputMode="decimal"
              min={0.1}
              step={0.1}
              value={wM}
              onChange={(e) => setWM(e.target.value)}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(11,18,11,0.2)',
                padding: '0 12px',
                fontSize: 14,
                background: '#FFFFFF',
                color: DARK,
              }}
            />
          </label>
          {isRect && !isGate && (
            <label style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
              Height (m)
              <input
                type="number"
                inputMode="decimal"
                min={0.1}
                step={0.1}
                value={hM}
                onChange={(e) => setHM(e.target.value)}
                style={{
                  minHeight: 44,
                  borderRadius: 10,
                  border: '1px solid rgba(11,18,11,0.2)',
                  padding: '0 12px',
                  fontSize: 14,
                  background: '#FFFFFF',
                  color: DARK,
                }}
              />
            </label>
          )}
        </div>

        {isRect && (
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12.5, color: DARK }}>
            Angle (degrees)
            <input
              type="number"
              inputMode="decimal"
              step={1}
              value={rot}
              onChange={(e) => setRot(e.target.value)}
              style={{
                minHeight: 44,
                borderRadius: 10,
                border: '1px solid rgba(11,18,11,0.2)',
                padding: '0 12px',
                fontSize: 14,
                background: '#FFFFFF',
                color: DARK,
              }}
            />
          </label>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
          <button
            type="button"
            onClick={handleSave}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 10,
              border: 'none',
              background: GREEN,
              color: 'var(--on-forest)',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Save
          </button>
          <button
            type="button"
            onClick={onDelete}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid #B53A3A',
              background: 'transparent',
              color: '#B53A3A',
              fontWeight: 700,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Delete
          </button>
          <button
            type="button"
            onClick={onCancel}
            style={{
              flex: 1,
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(11,18,11,0.2)',
              background: 'transparent',
              color: DARK,
              fontWeight: 600,
              fontSize: 14,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// THE STUDIO ARRIVES IN PARTS — the bundle half of the crash fix.
//
// /design shipped 698 kB of gzipped JS in one piece (measured 15 August), and a phone that
// cannot afford to parse it dies before any of our code runs — the whole crash saga in
// lib/crash-loop.ts happens inside that window. Anything not needed to SHOW the farmer their
// design loads after it is shown instead. Same hand-rolled shape as DesignGlossyLazy below,
// generalised: the props type is inferred from the dynamic import, so these wrappers cannot
// drift out of sync with the components they stand in for.
function studioPart<P extends object>(
  load: () => Promise<{ default: React.ComponentType<P> }>,
): React.ComponentType<P> {
  return function StudioPart(props: P) {
    const [Comp, setComp] = useState<React.ComponentType<P> | null>(null);
    useEffect(() => {
      let cancelled = false;
      load().then((mod) => {
        if (!cancelled) setComp(() => mod.default);
      });
      return () => {
        cancelled = true;
      };
    }, []);
    // Nothing while loading, deliberately: all three users (advisor rung, step guide band,
    // photo-import modal) are additions around the canvas, and a spinner where guidance is
    // about to appear reads worse than the guidance arriving a beat late.
    if (!Comp) return null;
    return <Comp {...props} />;
  };
}

const DesignAdvisorLazy = studioPart(() => import('@/components/design/DesignAdvisor'));
const BasePhotoImportLazy = studioPart(() => import('@/components/design/BasePhotoImport'));
const StepGuideLazy = studioPart(() => import('@/components/design/StepGuide'));

// DesignGlossy is heavy (canvas compositing + AI client) — lazy-load it only when the
// farmer reaches the glossy step.
function DesignGlossyLazy(props: {
  state: DesignCanvasState;
  frame: CanvasFrame;
  refLayers: RefLayers;
  site: SectorSite | null;
  placeName?: string;
  geometryLock?: boolean;
  onGeometryLockChange?: Dispatch<SetStateAction<boolean>>;
  initialFilter?: GlossyLayerFilter;
  onImportPhoto?: () => void;
  onLineUpPicture?: () => void;
}) {
  const [Comp, setComp] = useState<React.ComponentType<typeof props> | null>(null);
  useEffect(() => {
    let cancelled = false;
    import('@/components/design/DesignGlossy').then((mod) => {
      if (!cancelled) setComp(() => mod.default as React.ComponentType<typeof props>);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!Comp) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        Loading glossy render…
      </div>
    );
  }
  return <Comp {...props} />;
}

// DesignPrint (the plan-set composer) pulls in jsPDF — lazy-load it only when the farmer
// opens Print / Export.
function DesignPrintLazy(props: {
  state: DesignCanvasState;
  frame: CanvasFrame;
  refLayers: RefLayers;
  site: SectorSite | null;
  placeName?: string;
  onClose: () => void;
}) {
  const [Comp, setComp] = useState<React.ComponentType<typeof props> | null>(null);
  useEffect(() => {
    let cancelled = false;
    import('@/components/design/DesignPrint').then((mod) => {
      if (!cancelled) setComp(() => mod.default as React.ComponentType<typeof props>);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!Comp) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(15,12,8,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--on-forest)', fontWeight: 700 }}>
        Loading Print / Export…
      </div>
    );
  }
  return <Comp {...props} />;
}

export default function DesignStudioPage() {
  return (
    <Suspense fallback={<div style={{ minHeight: '100dvh', background: PAPER }} />}>
      <DesignStudioInner />
    </Suspense>
  );
}
