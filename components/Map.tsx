'use client';
import { savedRainfallFields } from '@/lib/saved-places';
import { useSavedPlaceWriteContext, savedPlaceWriteContextIsCurrent } from '@/lib/length-unit-preference';

import { numberLabel } from '@/lib/format-figures';
import { useRef, useState, useCallback, useEffect, useMemo, type PointerEvent as ReactPointerEvent } from 'react';
import ReactMapGL, {
  Source, Layer, Marker, Popup, ScaleControl,
  type MapRef, type MapMouseEvent, type LayerProps,
} from 'react-map-gl';
import { OFFLINE_MAP_STYLE } from '@/lib/map-offline-style';
import MapboxDraw from '@mapbox/mapbox-gl-draw';
import turfArea from '@turf/area';
import turfLength from '@turf/length';
import 'mapbox-gl/dist/mapbox-gl.css';
import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';
import type { SiteData, WaterData, LocationData } from '@/lib/types';
import { loadPlaces, savePlace, deletePlace, updatePlacePosition, generateId, promptNearbyUpdate, mergeIncomingPlaces, featuresForPlace, PLACE_LABELS, placeColor, resolveColor, type SavedPlace, type PlaceLabel } from '@/lib/saved-places';
import { useAppConfirm } from '@/components/AppConfirm';
import { loadWaterPoints, saveWaterPoint, deleteWaterPoint, generateWaterPointId, mergeIncomingWaterPoints, WATER_POINT_CATEGORIES, categoryColor, type WaterPoint } from '@/lib/water-points';
import { loadSiteElements, saveSiteElement, deleteSiteElement, getElementMeta, ELEMENT_TYPES, reconcileSiteElements, subscribeSiteElementsLive, type SiteElement, type SiteElementType } from '@/lib/site-elements';
import { designSiteIdFromLocation } from '@/lib/design-studio';
import {
  ZONE_COLORS,
  ZONE_DEFS,
} from '@/lib/design-elements';
import {
  MAP_COLOR_BOUNDARY_STROKE,
  MAP_COLOR_BOUNDARY_FILL,
  MAP_COLOR_WATER_STROKE,
  MAP_COLOR_WATER_FILL,
  MAP_COLOR_ALERT
} from '@/lib/map-colors';
import { DESIGN_CANVAS_CHANGED_EVENT } from '@/lib/design-canvas';
import {
  ARCGIS_API_KEY,
  ESRI_ATTRIBUTION,
  ESRI_MAX_NATIVE_ZOOM,
  ESRI_TILE_URL,
} from '@/lib/basemap-imagery';
import { buildDesignOverlay, type DesignOverlay } from '@/lib/design-overlay';
import { MapPin, Trash2, Loader2, ChevronUp, ChevronDown, ChevronRight, Layers, AlertTriangle, LocateFixed, PenLine, Droplets, Bookmark, Check, X, Search, CornerDownLeft, Mountain, Box, Hand, Home, Sprout, PenTool, Plus, Minus, HelpCircle, Undo2, Pipette, Share2, Move, Square, Grid, Printer, MapPinOff } from 'lucide-react';
import mapboxgl from 'mapbox-gl';
import Link from 'next/link';
import EmptyState from '@/components/EmptyState';
import { saveSharedSite, loadSharedSite } from '@/lib/site-share';
import { CONTOUR_CASING, CONTOUR_CASING_EXTRA, CONTOUR_CORE, CONTOUR_CORE_MAJOR, CONTOUR_LABEL, CONTOUR_LABEL_HALO } from '@/lib/contour-cartography';
import SpeakButton from './SpeakButton';
import { useLanguage, translate } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { getFirebase } from '@/lib/firebase/init';
import { subscribeUserMapData, createShapeSyncTransport } from '@/lib/user-sync';
import { activeAccountLocalStorageKey, accountLocalStorageKey, activeAccountUid } from '@/lib/account-local-storage';
import { isSampleMode } from '@/lib/sample-mode';
import { RIVIER_MAP_CAMERA } from '@/lib/rivier-satellite';
import { createShapeSyncController, shapeSyncKeys, shapeSyncNotice, type ShapeSyncController, type ShapeSyncStatus } from '@/lib/shape-sync/controller';
import { createDrawShapeAdapter, type DrawLike, type DrawShapeAdapter, type PropertyEdit, type ReticleSession } from '@/lib/shape-sync/draw-adapter';
import type { ConflictView, ResolveChoice } from '@/lib/shape-sync/protocol';
import { usePhoneViewport } from '@/lib/use-phone-viewport';
import { useAppLevel } from '@/lib/app-level';
import { mapboxPlaceSearchUrl, readMapboxPlaceResults, type PlaceSearchArea } from '@/lib/place-search';



const TOKEN = process.env.NEXT_PUBLIC_MAPBOX_TOKEN!;

// Drawn parcels + water are persisted here so a refresh never loses the farmer's
// work (was the #1 complaint — "20 minutes of drawing gone on refresh").
const FARM_KEY = 'imbewu_farm_shapes';

// Random ids for shape sync v2 (device, op, store and shape ids). Never derived from geometry,
// so two coincident shapes are always two shapes.
function newSyncId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  const bytes = new Uint8Array(16);
  try { crypto.getRandomValues(bytes); } catch { for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256); }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Farmer-facing wording for a preserved shape-sync conflict (English; translations are gate G9).
const SHAPE_CONFLICT_TEXT: Record<ConflictView['kind'], string> = {
  'concurrent-edit': 'Changed on two devices at the same time.',
  'delete-vs-edit': 'Deleted on one device after it was changed on another.',
  'edit-after-delete': 'Changed on one device after it was deleted on another.',
  'missing-target': 'Changed on a device that was offline for a long time; the original is gone.',
  'legacy-divergence': 'An older version of the app has a different copy of this shape.',
  'id-collision': 'Two different shapes arrived with the same identity.',
};

// Per-parcel colour palette — each new parcel gets the next entry, cycling if > 6.
// Even-index entries hatch at 45°, odd at 135° so adjacent parcels are always distinct.
const ROLE_COLOR: Record<string, string> = {
  farmer: '#1F4D2B', mentor: '#235E86', student: '#C07A1E',
  ngo: '#6B35A0', funder: '#B83A18', admin: '#5C5040',
};

export interface PeopleMarker {
  id: string;
  lat: number;
  lon: number;
  name: string;
  role: string;
  photoUrl?: string | null;
}

const LAND_PALETTE = [
  { r:  46, g: 107, b:  58, a: 200, edge: MAP_COLOR_BOUNDARY_STROKE },  // 0 bright green   45°
  { r: 160, g: 116, b:  36, a: 200, edge: '#D4A830' },  // 1 amber/ochre    135°
  { r: 130, g:  65, b:  30, a: 200, edge: '#C07838' },  // 2 sienna/brown    45°
  { r:  72, g: 136, b:  72, a: 200, edge: '#6CC86C' },  // 3 sage green     135°
  { r: 130, g: 172, b:  40, a: 200, edge: '#A8D820' },  // 4 lime            45°
  { r:  90, g:  58, b: 138, a: 200, edge: '#9870D4' },  // 5 lavender       135°
] as const;
const WATER_PALETTE = [
  { r:  35, g:  94, b: 134, a: 220, edge: '#5BB4EC' },  // 0 sky blue        45°
  { r:  28, g: 136, b: 126, a: 220, edge: '#38B8AC' },  // 1 teal           135°
  { r:  40, g:  76, b: 174, a: 220, edge: '#5090E0' },  // 2 deep blue       45°
] as const;
// Helper: hatch angle alternates by index (even = 45°, odd = 135°)
function hatchOn(x: number, y: number, sz: number, idx: number): boolean {
  return idx % 2 === 0 ? (x + y) % sz < 2 : (sz + x - y) % sz < 2;
}

// A "static" MapboxDraw mode: features are DISPLAYED but completely non-interactive
// (no select, no vertex-drag). We switch into it while reticle-drawing/editing so
// panning the map can't accidentally grab and move an existing boundary/water shape.
const StaticMode = {
  onSetup(this: { setActionableState?: () => void }) {
    this.setActionableState?.();
    return {};
  },
  toDisplayFeatures(_state: unknown, geojson: unknown, display: (g: unknown) => void) {
    display(geojson);
  },
};

// Touch / coarse-pointer device? On phones a "tap to add a corner" fires at the end of
// every pan, dropping stray corners — so on touch the ONLY way to add a corner is the
// big ＋ button (drops at the crosshair). Desktop mice keep click-to-place.
const IS_COARSE = typeof window !== 'undefined' &&
  ((window.matchMedia?.('(pointer: coarse)').matches ?? false) || 'ontouchstart' in window || navigator.maxTouchPoints > 0);

// Touch-friendly control height (bumped ~⅓): big tap targets on phones, compact on desktop.
const TOUCH_H = IS_COARSE ? 56 : 40;
const TOUCH_FS = IS_COARSE ? 18 : 15; // button font-size

const terrainSource = { type: 'raster-dem' as const, url: 'mapbox://mapbox.mapbox-terrain-dem-v1', tileSize: 512, maxzoom: 14 };

// Contours are drawn as CASED lines: a dark casing layer beneath a bright core. The old green
// (#7aaa50 / #b8d470) measured 1.02:1 and 1.07:1 worst-case against real farm imagery — green
// linework on green land. Mapbox has no per-layer casing, so each core gets a wider dark twin
// mounted directly beneath it. Palette and the full audit live in lib/contour-cartography.ts.
const contourMinorCasing: LayerProps = {
  id: 'contour-minor-casing', type: 'line', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 0],
  paint: {
    'line-color': CONTOUR_CASING,
    'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5 + CONTOUR_CASING_EXTRA, 15, 1.2 + CONTOUR_CASING_EXTRA],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 13, 0.35, 15, 0.5],
  },
};
// Minor contours (10m interval) — fade in at zoom 12, fully visible at 14
const contourMinor: LayerProps = {
  id: 'contour-minor', type: 'line', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 0],
  paint: {
    'line-color': CONTOUR_CORE,
    'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 1.2],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 13, 0.6, 15, 0.85],
  },
};
const contourMajorCasing: LayerProps = {
  id: 'contour-major-casing', type: 'line', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 1],
  paint: {
    'line-color': CONTOUR_CASING,
    'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8 + CONTOUR_CASING_EXTRA, 15, 2 + CONTOUR_CASING_EXTRA],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 0.4, 15, 0.55],
  },
};
// Major contours (50m/100m interval)
const contourMajor: LayerProps = {
  id: 'contour-major', type: 'line', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 1],
  paint: {
    'line-color': CONTOUR_CORE_MAJOR,
    'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 15, 2],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 0.7, 15, 1],
  },
};
// Labels on major contours — appear earlier; minor labels at zoom 14+
const contourLabel: LayerProps = {
  id: 'contour-label', type: 'symbol', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 1], minzoom: 10,
  layout: {
    'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
    'symbol-placement': 'line',
    'text-font': ['DIN Offc Pro Regular', 'Arial Unicode MS Regular'],
    'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9, 15, 12],
    'text-letter-spacing': 0.05,
    'symbol-spacing': 300,
  },
  paint: { 'text-color': CONTOUR_LABEL, 'text-halo-color': CONTOUR_LABEL_HALO, 'text-halo-width': 2 },
};
// Minor contour labels at high zoom
const contourLabelMinor: LayerProps = {
  id: 'contour-label-minor', type: 'symbol', source: 'contours', 'source-layer': 'contour',
  filter: ['==', ['get', 'index'], 0], minzoom: 14,
  layout: {
    'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
    'symbol-placement': 'line',
    'text-font': ['DIN Offc Pro Regular', 'Arial Unicode MS Regular'],
    'text-size': 9,
    'text-letter-spacing': 0.03,
    'symbol-spacing': 400,
  },
  paint: { 'text-color': CONTOUR_LABEL, 'text-halo-color': CONTOUR_LABEL_HALO, 'text-halo-width': 1.5 },
};

// ── Fine (5m minor / 25m major) contours — server-generated geojson isolines from
// /api/contours, swapped in above FINE_CONTOUR_MIN_ZOOM in place of the fixed-10m
// Mapbox vector tileset above. Same styling, no `source-layer` (geojson sources don't
// have one) and reading from the 'contours-fine' source instead of 'contours'.
const FINE_CONTOUR_MIN_ZOOM = 15;
const contourFineMinorCasing: LayerProps = {
  id: 'contour-fine-minor-casing', type: 'line', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 0],
  paint: {
    'line-color': CONTOUR_CASING,
    'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5 + CONTOUR_CASING_EXTRA, 15, 1.2 + CONTOUR_CASING_EXTRA],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 13, 0.35, 15, 0.5],
  },
};
const contourFineMinor: LayerProps = {
  id: 'contour-fine-minor', type: 'line', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 0],
  paint: {
    'line-color': CONTOUR_CORE,
    'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.5, 15, 1.2],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 11, 0, 13, 0.6, 15, 0.85],
  },
};
const contourFineMajorCasing: LayerProps = {
  id: 'contour-fine-major-casing', type: 'line', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 1],
  paint: {
    'line-color': CONTOUR_CASING,
    'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8 + CONTOUR_CASING_EXTRA, 15, 2 + CONTOUR_CASING_EXTRA],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 0.4, 15, 0.55],
  },
};
const contourFineMajor: LayerProps = {
  id: 'contour-fine-major', type: 'line', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 1],
  paint: {
    'line-color': CONTOUR_CORE_MAJOR,
    'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 15, 2],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], 7, 0, 10, 0.7, 15, 1],
  },
};
const contourFineLabel: LayerProps = {
  id: 'contour-fine-label', type: 'symbol', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 1], minzoom: 10,
  layout: {
    'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
    'symbol-placement': 'line',
    'text-font': ['DIN Offc Pro Regular', 'Arial Unicode MS Regular'],
    'text-size': ['interpolate', ['linear'], ['zoom'], 10, 9, 15, 12],
    'text-letter-spacing': 0.05,
    'symbol-spacing': 300,
  },
  paint: { 'text-color': CONTOUR_LABEL, 'text-halo-color': CONTOUR_LABEL_HALO, 'text-halo-width': 2 },
};
const contourFineLabelMinor: LayerProps = {
  id: 'contour-fine-label-minor', type: 'symbol', source: 'contours-fine',
  filter: ['==', ['get', 'index'], 0], minzoom: 14,
  layout: {
    'text-field': ['concat', ['to-string', ['get', 'ele']], 'm'],
    'symbol-placement': 'line',
    'text-font': ['DIN Offc Pro Regular', 'Arial Unicode MS Regular'],
    'text-size': 9,
    'text-letter-spacing': 0.03,
    'symbol-spacing': 400,
  },
  paint: { 'text-color': CONTOUR_LABEL, 'text-halo-color': CONTOUR_LABEL_HALO, 'text-halo-width': 1.5 },
};

// ── Design-on-map overlay layers (read-only). Data-driven colours/widths come from each
// feature's properties (see lib/design-overlay.ts). Split by geometry type + a `dashed`
// flag because Mapbox line-dasharray isn't data-driven per feature. ──
const designFillLayer: LayerProps = {
  id: 'design-fill', type: 'fill',
  filter: ['==', ['geometry-type'], 'Polygon'],
  paint: { 'fill-color': ['get', 'fill'], 'fill-opacity': 0.28 },
};
const designOutlineLayer: LayerProps = {
  id: 'design-outline', type: 'line',
  filter: ['==', ['geometry-type'], 'Polygon'],
  layout: { 'line-join': 'round' },
  paint: { 'line-color': ['get', 'stroke'], 'line-width': 2, 'line-opacity': 0.9 },
};
const designLineSolidLayer: LayerProps = {
  id: 'design-line-solid', type: 'line',
  filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!=', ['get', 'dashed'], true]],
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: { 'line-color': ['get', 'stroke'], 'line-width': ['get', 'width'], 'line-opacity': 0.95 },
};
const designLineDashedLayer: LayerProps = {
  id: 'design-line-dashed', type: 'line',
  filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'dashed'], true]],
  layout: { 'line-join': 'round', 'line-cap': 'round' },
  paint: { 'line-color': ['get', 'stroke'], 'line-width': ['get', 'width'], 'line-opacity': 0.95, 'line-dasharray': [2, 2] },
};
// Small centroid labels for the design's zones/ground features (each polygon feature carries
// its `label` prop — see lib/design-map-layer.ts). Same font stack as the contour labels so
// nothing new is fetched from the style.
const designLabelLayer: LayerProps = {
  id: 'design-label', type: 'symbol',
  filter: ['==', ['geometry-type'], 'Polygon'],
  layout: {
    'text-field': ['get', 'label'],
    'text-font': ['DIN Offc Pro Regular', 'Arial Unicode MS Regular'],
    'text-size': 10.5,
    'text-letter-spacing': 0.02,
  },
  paint: { 'text-color': '#FFFFFF', 'text-halo-color': 'rgba(6,16,10,0.85)', 'text-halo-width': 1.2 },
};

interface Props {
  onLocationSelect: (lat: number, lon: number) => void;
  traceRivier?: boolean;
  selectedLocation: { lat: number; lon: number } | null;
  loading: boolean;
  onMapCapture?: (base64: string) => void;
  /** Fired once when mapbox-gl finishes initialising — the farmer page's crash guard settles on it. */
  onMapReady?: () => void;
  onSiteDrawn?: (site: SiteData | null) => void;
  onWaterDrawn?: (water: WaterData | null) => void;
  onCaptureClick?: () => void;
  jumpTo?: { lat: number; lon: number } | null;
  onJumpComplete?: () => void;
  onDrawingChange?: (active: boolean) => void;
  locationData?: LocationData | null;
  onPlaceSelect?: (info: { name: string; id: string } | null) => void;
  // Which place the farmer currently has open. The panel's parcel and water lists scope
  // to it — without this they listed every feature on the account, so opening one place
  // showed another's land (each row correctly chip-labelled with the other place's name,
  // which is why it read as informative rather than broken). Owned by the parent because
  // selection also happens there (restoring the main site on load), not only from the map.
  activePlaceId?: string | null;
  people?: PeopleMarker[];
  showPeople?: boolean;
  onTogglePeople?: () => void;
  // Design-on-map overlay (read-only): the current site's saved Design Studio design drawn
  // over the satellite. Visibility is owned by the map itself — a "My design" chip in the
  // labels pill, ON by default whenever a design exists (Phase 3 of the one-surface plan;
  // the old parent-owned `showDesign` prop is gone with the parent's separate button).
  // onDesignPresenceChange still reports whether a design exists for this site.
  onDesignPresenceChange?: (present: boolean) => void;
  // Guided pin mode (onboarding): show a single instruction bar telling a novice to search
  // their town or tap their home, in place of the "Find your land" pill. Self-retires the
  // instant a pin exists (parent passes `guided && !selected`).
  guided?: boolean;
}

// Placement-time prompt vocabularies for the site element sheet — common
// JoJo tank sizes (SA market) and common SA fruit tree species. "Banana
// (single plant)" is kept distinct from a guild-planting banana circle
// concept (that's a FacilitatorCanvas-only element) — this just names the
// species at a single 🌳 tree marker.
// Simple mode's on-map element palette: the same two point elements the reduced "+ Add"
// catalog offers directly on the map (a tree and a water tank) — every other element type
// (borehole, beehive, compost, gate, nursery, tap, pond/dam) stays reachable in All tools.
const SIMPLE_ELEMENT_TYPES: SiteElementType[] = ['tree', 'jojo_tank'];

const TANK_SIZE_OPTIONS_L = [750, 1000, 2500, 5000, 10000];
const TREE_SPECIES_OPTIONS = ['Mango', 'Avocado', 'Lemon', 'Orange', 'Banana (single plant)', 'Mulberry', 'Pawpaw', 'Natal plum', 'Wild plum', 'Waterberry', 'Other tree'];

const PLACE_PREVIEW_EVIDENCE_ERROR = 'Tap the exact farm location on the map before saving or capturing.';
const PLACE_PREVIEW_SHARE_ERROR = 'Tap the exact farm location on the map before sharing.';

type PlaceNamingDraft = { lat: number; lon: number; selectionGeneration: number };

export default function PermaMap({ onLocationSelect: onSelectLocation, selectedLocation, loading, onMapCapture, onMapReady, onSiteDrawn, onWaterDrawn, onCaptureClick, jumpTo, onJumpComplete, onDrawingChange, locationData, onPlaceSelect, activePlaceId, people, showPeople, onTogglePeople, onDesignPresenceChange, guided, traceRivier }: Props) {
  const appConfirm = useAppConfirm();
  const placeSaveContext = useSavedPlaceWriteContext();
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const placePreviewOnly = useRef(false);
  // A nearby-place answer must belong to the point and naming sheet the farmer
  // actually opened, even after a preview -> own-point round trip.
  const placeSaveIntent = useRef<{ generation: number; pointKey: string; draft: PlaceNamingDraft | null }>({ generation: 0, pointKey: '', draft: null });
  const selectedPointKey = selectedLocation ? `${selectedLocation.lat},${selectedLocation.lon}` : '';
  if (placeSaveIntent.current.pointKey !== selectedPointKey) {
    placeSaveIntent.current.pointKey = selectedPointKey;
    ++placeSaveIntent.current.generation;
  }
  const placeCaptureFrame = useRef<{ generation: number; ready: boolean; cleanup: (() => void) | null }>({ generation: 0, ready: true, cleanup: null });
  const placePreviewShareCenter = useRef<{ lng: number; lat: number } | null>(null);
  const [placePreviewActive, setPlacePreviewActive] = useState(false);
  const onLocationSelect = useCallback((lat: number, lon: number) => {
    ++placeSaveIntent.current.generation;
    // A map tap selects a farmer's own point but need not move the camera away
    // from the temporary geocoder centre. Share the selected point thereafter.
    if (placePreviewOnly.current || placePreviewShareCenter.current) {
      placePreviewShareCenter.current = { lng: lon, lat };
      // Cancel the lookup flight before an own point is used for reticle placement
      // or site imagery. A tap alone otherwise leaves the old provider camera.
      const map = mapRef.current;
      placeCaptureFrame.current.cleanup?.(); placeCaptureFrame.current.cleanup = null;
      const generation = ++placeCaptureFrame.current.generation;
      placeCaptureFrame.current.ready = false;
      map?.stop();
      // jumpTo changes coordinates before the canvas is repainted. Capture must
      // wait for this camera's completed frame, not an earlier location's idle.
      const nativeMap = map?.getMap();
      const ready = () => {
        if (generation === placeCaptureFrame.current.generation && !placePreviewOnly.current) {
          placeCaptureFrame.current.ready = true;
          placeCaptureFrame.current.cleanup = null;
        }
      };
      nativeMap?.once('idle', ready);
      placeCaptureFrame.current.cleanup = () => { nativeMap?.off('idle', ready); };
      map?.jumpTo({ center: [lon, lat] });
    }
    placePreviewOnly.current = false;
    setPlacePreviewActive(false);
    // The selected point resolves these instructions, not unrelated search or
    // imagery failures that still need the farmer's attention.
    setSearchError(error => error === PLACE_PREVIEW_EVIDENCE_ERROR || error === PLACE_PREVIEW_SHARE_ERROR ? '' : error);
    onSelectLocation(lat, lon);
  }, [onSelectLocation]);
  const allowMapEvidence = useCallback(() => {
    if (!placePreviewOnly.current) return true;
    setSearchError(PLACE_PREVIEW_EVIDENCE_ERROR);
    return false;
  }, []);
  const allowMapCapture = useCallback(() => {
    if (!allowMapEvidence()) return false;
    if (!placeCaptureFrame.current.ready) {
      setSearchError('Map imagery is still updating for your selected farm. Please try capture again when it finishes.');
      return false;
    }
    setSearchError('');
    return true;
  }, [allowMapEvidence]);
  const isPhone = usePhoneViewport();
  // Simple / All tools (lib/app-level.ts). Simple keeps finding/choosing land, tracing the
  // boundary, a reduced Add menu, the satellite/map basemap switch, locate-me and the site
  // panel opener; it hides the expert map chrome (contours, terrain/3D, HD imagery, the
  // native/custom edit-engine picker, printing, the elevation readout and the Labels overlay
  // pill). All tools is the map exactly as it was.
  const simple = useAppLevel() === 'simple';
  const mapRef = useRef<MapRef>(null);
  const mapViewportRef = useRef<HTMLDivElement | null>(null);
  const drawRef = useRef<MapboxDraw | null>(null);
  // ux-14/desk-10/nav-14: on a phone or locked-down machine without WebGL the map area used to
  // be a blank beige (or black, in dark mode) slab with no message, icon or next step — "Map is
  // not supported by this browser" only ever reached the console. Checked once on mount (the
  // capability does not change mid-session) plus a live catch on the Map constructor itself,
  // since mapboxgl.supported() misses some GPU/driver failures that only surface at init.
  const [mapSupported, setMapSupported] = useState(true);
  useEffect(() => {
    try { if (!mapboxgl.supported()) setMapSupported(false); }
    catch { setMapSupported(false); }
  }, []);
  const [style, setStyle] = useState<'satellite-streets-v12' | 'outdoors-v12'>('satellite-streets-v12');
  const [connected,setConnected]=useState(true),[canvasOnly,setCanvasOnly]=useState(false);
  // w24-10: with no Mapbox token the `mapbox://` style URL makes the Map constructor throw after
  // the canvas and its mouse handlers are attached but before the transform is sized, so a
  // pointer already resting over the mount point (in-app navigation) hit a 0x0 transform and
  // threw `Invalid LngLat object: (NaN, NaN)` from unproject. No token means no mapbox:// style
  // can load anyway, so use the token-free canvas style and never build the half-made map.
  const offlineCanvas=!connected||canvasOnly||!TOKEN;
  useEffect(()=>{const update=()=>setConnected(navigator.onLine);update();window.addEventListener('online',update);window.addEventListener('offline',update);return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update);};},[]);
  // Default to Esri ("HD") wherever a licensed key is configured, and to Mapbox otherwise.
  //
  // This was opt-in, on the reasoning that Esri has DATA GAPS which render an opaque "Map data not
  // yet available" grey tile — a farmer with no photo at all is worse off than one with a soft
  // photo. That risk was real when written, but it lives at z19 and above: Esri serves an identical
  // 2 521-byte placeholder there, and the Source below is clamped to `maxzoom={ESRI_MAX_NATIVE_ZOOM}`
  // (18), so MapLibre overzooms a real z18 tile instead of ever requesting the placeholder. Re-tested
  // 2026-07-29 at z18 across eight rural sites in seven provinces — Ubhejane (KZN), Mthatha, Polokwane,
  // Upington, Bloemfontein, Nelspruit, Rustenburg, Ceres — all eight returned real imagery
  // (13–18 kB); none returned the placeholder.
  //
  // Which leaves the reason to switch: Mapbox has no real detail at the zoom this map is used at
  // over rural South Africa, which is the market. Its tile bytes FALL as zoom rises (z14 55.7 kB →
  // z20 12.3 kB) — one coarse image enlarged repeatedly. Esri resolves individual trees, footpaths
  // and fence lines on the same ground. A farmer tracing a boundary needs to SEE the fence.
  //
  // Eight sites is not all of South Africa, so the toggle stays and this stays reversible: anywhere
  // Esri is worse, HD switches straight back to Mapbox.
  const [hdImagery, setHdImagery] = useState(Boolean(ARCGIS_API_KEY));
  const [contours, setContours] = useState(!traceRivier);
  // Fine (5m) contour geojson fetched from /api/contours once zoomed past FINE_CONTOUR_MIN_ZOOM.
  // null = not loaded yet / fetch failed → render falls back to the fixed-10m vector 'contours' source.
  const [fineContours, setFineContours] = useState<GeoJSON.FeatureCollection | null>(null);
  const fineContourTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [terrain3d, setTerrain3d] = useState(false);  // flat by default — 3D can block close-zoom needed to draw boundaries
  const [show3dWarning, setShow3dWarning] = useState(false);
  const [placeSaved, setPlaceSaved] = useState(false);  // "✓ Saved" feedback for the Save-place tool
  const [zoom, setZoom] = useState(traceRivier ? RIVIER_MAP_CAMERA.zoom : 5.2);
  // Boundary-edit engine: 'native' = Mapbox's built-in mapbox-gl-draw vertex editing;
  // 'custom' = big press-and-drag numbered handles. Toggleable so they can be compared.
  const [editEngine, setEditEngine] = useState<'native' | 'custom'>('custom');
  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('imbewu-edit-engine') : null;
    if (saved === 'native' || saved === 'custom') setEditEngine(saved);
  }, []);
  const chooseEngine = useCallback((e: 'native' | 'custom') => {
    setEditEngine(e);
    try { window.localStorage.setItem('imbewu-edit-engine', e); } catch {}
  }, []);
  // Map-view toggles (Sat/Topo/HD/Contours/3D) live behind a "Layers" expander so the
  // toolbar stays uncluttered on phones — collapsed by default.
  const [layersOpen, setLayersOpen] = useState(false);
  const drawTypeRef = useRef<'site' | 'water'>('site');
  const [activeDraw, setActiveDraw] = useState<null | 'site' | 'water'>(null); // currently drawing
  const [editingFeatureId, setEditingFeatureId] = useState<string | null>(null);
  // ── Google-Earth-style "drop a pin under the crosshair" drawing (phone-friendly) ──
  const [pinDraw, setPinDraw] = useState<null | 'site' | 'water'>(null);   // reticle-draw active for this type
  const [draftPoints, setDraftPoints] = useState<[number, number][]>([]);  // committed [lng,lat] corners
  const [mapCenter, setMapCenter] = useState<[number, number]>([25, -29]); // live centre = reticle position (drives reprojection)
  const movePending = useRef(false); // coalesce reticle reprojection to one update per animation frame
  const zoomPending = useRef(false); // coalesce zoom state (below) to one update per animation frame
  const [siteStats, setSiteStats] = useState<SiteData | null>(null);
  const [waterStats, setWaterStats] = useState<WaterData | null>(null);
  const [locating, setLocating] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [searchArea, setSearchArea] = useState<PlaceSearchArea>('south-africa');
  const searchAreaRef = useRef(searchArea); searchAreaRef.current = searchArea;
  const searchEpoch = useRef(0);
  const placeLookup = useRef<AbortController | null>(null);
  const placeSuggestions = useRef<AbortController | null>(null);
  // Search autofill: live suggestions as the user types (Mapbox geocoding)
  type Place = { name: string; lon: number; lat: number; searchEpoch?: number };
  const [suggestions, setSuggestions] = useState<Place[]>([]);
  const [worldwideResults, setWorldwideResults] = useState<Place[]>([]);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Recent searches — shown when the (empty) search box is focused
  const [recents, setRecents] = useState<Place[]>([]);
  const [showRecents, setShowRecents] = useState(false);
  useEffect(() => {
    try {
      const r = JSON.parse(
        localStorage.getItem(activeAccountLocalStorageKey('imbewu-recent-searches')) ?? '[]',
      );
      if (Array.isArray(r)) setRecents(r);
    } catch {}
  }, []);
  const pushRecent = useCallback((p: Place) => {
    setRecents((prev) => {
      const next = [p, ...prev.filter((q) => q.name !== p.name)].slice(0, 6);
      try {
        localStorage.setItem(
          activeAccountLocalStorageKey('imbewu-recent-searches'),
          JSON.stringify(next),
        );
      } catch {}
      return next;
    });
  }, []);
  // Hillshade / terrain relief overlay — shows hills, valleys & slope direction across the map
  const [hillshade, setHillshade] = useState(false);
  const [hoverElevation, setHoverElevation] = useState<number | null>(null);
  const [savedPins, setSavedPins] = useState<SavedPlace[]>([]);
  const [hideGuide, setHideGuide] = useState(false);
  const guidePlace = traceRivier && selectedLocation && !placePreviewActive
    ? savedPins.find(pin => designSiteIdFromLocation(pin) === designSiteIdFromLocation(selectedLocation)) : undefined;
  // A just-saved pin must own the ring, the same as when opening a saved place.
  useEffect(() => {
    if (guidePlace && !activePlaceId && !isSampleMode()) onPlaceSelect?.({ id: guidePlace.id, name: guidePlace.name });
  }, [guidePlace, activePlaceId, onPlaceSelect]);
  const [activePin, setActivePin] = useState<string | null>(null);
  const [movingPin, setMovingPin] = useState<string | null>(null);
  const [customPlaceColor, setCustomPlaceColor] = useState('');
  const [waterPoints, setWaterPoints] = useState<WaterPoint[]>([]);
  const [waterPointNaming, setWaterPointNaming] = useState<WaterPoint | null>(null);
  const [wpName, setWpName] = useState('');
  const [wpCategory, setWpCategory] = useState('');
  const [droppingWaterPoint, setDroppingWaterPoint] = useState(false);
  // ── Site Elements palette: same reticle-drop UX as water points, one marker per tap ──
  const [siteElements, setSiteElements] = useState<SiteElement[]>([]);
  const [droppingElement, setDroppingElement] = useState<SiteElementType | null>(null); // armed type, reticle-drop active
  const [elementEditing, setElementEditing] = useState<SiteElement | null>(null); // element open in the rename/note sheet
  const [elName, setElName] = useState('');
  const [elNote, setElNote] = useState('');
  // Structured fields — capacity for jojo_tank, species+count for tree. Seeded
  // from the element whenever the sheet opens (see the two setElementEditing
  // call sites below), same pattern as elName/elNote.
  const [elLitres, setElLitres] = useState<number | undefined>(undefined);
  const [elSpecies, setElSpecies] = useState('');
  const [elCount, setElCount] = useState(1);
  const [elTankCustomOpen, setElTankCustomOpen] = useState(false);
  const [elTreeCustomOpen, setElTreeCustomOpen] = useState(false);
  const [pendingDeleteElement, setPendingDeleteElement] = useState<string | null>(null);
  const pendingElementTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [shareState, setShareState] = useState<'idle'|'saving'|'copied'|'error'>('idle');
  const [placesOpen, setPlacesOpen] = useState(false);
  const [sectionParcels, setSectionParcels] = useState(false);
  const [sectionWater, setSectionWater] = useState(false);
  const [sectionElements, setSectionElements] = useState(false);
  const [showShapeLabels, setShowShapeLabels] = useState(false);
  const [showPlaceLabels, setShowPlaceLabels] = useState(true);
  const [showFeatures, setShowFeatures] = useState(true);  // all drawn polygon boundaries + hatching
  const [showHatch, setShowHatch] = useState(true);         // hatch fill pattern only
  const [toolbarMin, setToolbarMin] = useState(true);  // start collapsed so the map is clear on arrival; tap "☰ Tools" to open
  // ── Reticle EDIT: edit an existing shape with the SAME "move the map under the
  // crosshair" motion used for drawing — no tiny dot-dragging. Tap a corner to lift it
  // onto the crosshair, move the map, tap Place to drop it. ──
  const [editPin, setEditPin] = useState<null | { id: string; type: 'site' | 'water' }>(null);
  const [editPoints, setEditPoints] = useState<[number, number][]>([]); // working ring (open — no closing dup)
  const [selCorner, setSelCorner] = useState<number | null>(null);      // index currently lifted onto the crosshair
  const editOriginal = useRef<[number, number][] | null>(null);          // snapshot for Cancel
  const editNameRef = useRef<{ name?: string; category?: string; hatchIdx?: number; placeId?: string; siteId?: string } | null>(null); // snapshot across edit
  const nativeEditBackupRef = useRef<GeoJSON.Feature | null>(null);      // snapshot for native-edit Undo
  // ── Shape sync v2 (lib/shape-sync/*). The draw store is presentation; these turn each farmer
  // action into one typed op. See docs/shape-sync-v2/AUDIT.md for every call site below.
  const shapeSyncRef = useRef<ShapeSyncController | null>(null);
  const shapeAdapterRef = useRef<DrawShapeAdapter | null>(null);
  const reticleSessionRef = useRef<ReticleSession | null>(null);       // active reticle edit (draft lift)
  const propertyEditRef = useRef<PropertyEdit | null>(null);           // basis captured when the name sheet OPENS
  const [shapeConflicts, setShapeConflicts] = useState<ConflictView[]>([]);
  const [shapeSyncStatus, setShapeSyncStatus] = useState<ShapeSyncStatus | null>(null);
  const [conflictsOpen, setConflictsOpen] = useState(false);
  const shapeSyncNoticeNow = shapeSyncNotice(shapeSyncStatus);

  // Saved-place pins: load + keep in sync with the Places tab
  useEffect(() => {
    const refresh = () => setSavedPins(loadPlaces());
    refresh();
    window.addEventListener('permamap-places-changed', refresh);
    return () => window.removeEventListener('permamap-places-changed', refresh);
  }, [user?.uid]);

  // Water infrastructure points: load + keep in sync
  useEffect(() => {
    const refresh = () => setWaterPoints(loadWaterPoints());
    refresh();
    window.addEventListener('imbewu-water-points-changed', refresh);
    return () => window.removeEventListener('imbewu-water-points-changed', refresh);
  }, [user?.uid]);

  // Site elements (JoJo tanks, taps, beehives, etc): load + keep in sync, keyed per site
  const siteIdForElements = useMemo(() => designSiteIdFromLocation(locationData ?? null), [locationData]);
  useEffect(() => {
    const refresh = () => setSiteElements(loadSiteElements(siteIdForElements));
    refresh();
    window.addEventListener('imbewu-site-elements-changed', refresh);
    return () => window.removeEventListener('imbewu-site-elements-changed', refresh);
  }, [siteIdForElements, user?.uid]);

  // Cross-device sync for site elements. site-elements.ts used to be push-only (no pull
  // path), so a JoJo tank/beehive added on one device never reached another. Reconcile
  // local+remote once per (user, site) then subscribe for realtime remote writes; both
  // fire 'imbewu-site-elements-changed', which the loader effect above already listens
  // for → the element appears without a reload. Keyed on siteId too: the Firestore doc
  // is per-site (site_elements_{siteId}), so switching sites must re-reconcile/re-subscribe.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;
    reconcileSiteElements(uid, siteIdForElements).catch(() => {});
    const unsub = subscribeSiteElementsLive(uid, siteIdForElements);
    return () => unsub();
  }, [user?.uid, siteIdForElements]);

  // The draw.create handler is registered once inside ensureDraw (which only ever runs
  // once per map instance), so it can't close over siteIdForElements directly — that
  // value would go stale the first time the farmer switches sites without a reload.
  // This ref is the one source of truth the handler reads at tag time.
  const activeSiteIdRef = useRef(siteIdForElements);
  useEffect(() => { activeSiteIdRef.current = siteIdForElements; }, [siteIdForElements]);

  // Same pattern, same reason, for the open PLACE. featuresForPlace already filters the panel by
  // placeId — but nothing ever STAMPED one at creation, so every parcel a farmer drew came out
  // with placeId undefined, and an undefined placeId deliberately shows under every place (so a
  // farmer's own land can never appear to vanish). The filter was therefore doing nothing for
  // real data: Ubhejane Crèche listed the parcels drawn at Carl and Sandy's and vice versa
  // (Rory: "still the labeled place doesnt show the connected parcels they jus all bundled
  // together with other places"). Stamping at creation is what makes the existing filter bite.
  const activePlaceIdRef = useRef(activePlaceId);
  useEffect(() => { activePlaceIdRef.current = activePlaceId; }, [activePlaceId]);

  // ── Design-on-map overlay (read-only) ──────────────────────────────────────────
  // The current site's saved Design Studio design, projected onto the live map. Keyed per
  // site (same siteId as site elements) and refreshed on the same change event the Studio
  // dispatches, so a design edited in the Studio shows up here without a reload. null when
  // this site has no saved design — the parent uses that to disable its Design toggle.
  const [designOverlay, setDesignOverlay] = useState<DesignOverlay | null>(null);
  useEffect(() => {
    const refresh = () => setDesignOverlay(buildDesignOverlay(siteIdForElements));
    refresh();
    window.addEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(DESIGN_CANVAS_CHANGED_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, [siteIdForElements, user?.uid]);

  const designPresent = !!designOverlay;
  useEffect(() => { onDesignPresenceChange?.(designPresent); }, [designPresent, onDesignPresenceChange]);

  // "My design" visibility — toggled from the labels pill below, exactly like its
  // Shapes/Hatching/Places neighbours (session-scoped React state, same persistence as they
  // have). Defaults ON: when a design exists it should greet the farmer without a hunt for a
  // switch; when none exists the chip and the layer are absent regardless of this flag.
  const [showDesignLayer, setShowDesignLayer] = useState(true);
  const designLayerVisible = showDesignLayer && designPresent;

  // Save the currently selected point as a place (right from the map tools).
  // Save place = drop a pin at the spot, then name it + pick a label (sets colour).
  // editingPlaceId: when non-null, the naming sheet is editing an existing saved place.
  const [namingPlace, setNamingPlace] = useState<PlaceNamingDraft | null>(null);
  const [placeName, setPlaceName] = useState('');
  const [placeLabel, setPlaceLabel] = useState<PlaceLabel>('field');
  const [editingPlaceId, setEditingPlaceId] = useState<string | null>(null);

  const saveCurrentPlace = useCallback(() => {
    if (!selectedLocation || !allowMapEvidence() || selectedPointKey !== placeSaveIntent.current.pointKey) return;
    const draft = { lat: selectedLocation.lat, lon: selectedLocation.lon, selectionGeneration: placeSaveIntent.current.generation };
    placeSaveIntent.current.draft = draft;
    setEditingPlaceId(null);
    setNamingPlace(draft);
    setPlaceName(locationData?.biome?.name ?? '');
    setPlaceLabel('field');
  }, [selectedLocation, selectedPointKey, locationData, allowMapEvidence]);

  // Open the naming sheet to edit an existing saved place (rename/recolour)
  const startEditPlace = useCallback((p: SavedPlace) => {
    const draft = { lat: p.lat, lon: p.lon, selectionGeneration: placeSaveIntent.current.generation };
    placeSaveIntent.current.draft = draft;
    setEditingPlaceId(p.id);
    setNamingPlace(draft);
    setPlaceName(p.name);
    setPlaceLabel(p.label ?? 'field');
    setCustomPlaceColor(p.color ?? '');
  }, []);

  const closePlaceNaming = useCallback(() => {
    placeSaveIntent.current.draft = null;
    setEditingPlaceId(null);
    setNamingPlace(null);
  }, []);

  const confirmSavePlace = useCallback(async () => {
    if (!namingPlace) return;
    const context = placeSaveContext.current;
    const existingId = editingPlaceId;
    const isCurrent = () => savedPlaceWriteContextIsCurrent(context)
      && placeSaveIntent.current.draft === namingPlace
      && (existingId !== null || (allowMapEvidence()
        && namingPlace.selectionGeneration === placeSaveIntent.current.generation));
    if (!isCurrent()) return;
    const existing = existingId ? savedPins.find((p) => p.id === existingId) : null;
    // Save-time duplicate guard — shared authority in lib/saved-places.ts promptNearbyUpdate.
    // Only for brand-new pin saves: the explicit edit flow (existingId set via startEditPlace) is
    // already an update of a known id. When the farmer opts to update the nearby place, its id
    // (and savedAt/notes) survive so coordinate-keyed downstream data doesn't fork.
    const nearby = existingId ? null : await promptNearbyUpdate(namingPlace.lat, namingPlace.lon, appConfirm);
    if (!isCurrent()) return;
    const target = existing ?? nearby;
    const saved = savePlace({
      id: target?.id ?? generateId(),
      name: placeName.trim() || target?.name || 'My place',
      lat: namingPlace.lat, lon: namingPlace.lon,
      biome: target?.biome ?? locationData?.biome?.name ?? '',
      ...savedRainfallFields(locationData?.rainfall, target),
      elevation: target?.elevation ?? locationData?.elevation?.elevation ?? 0,
      label: placeLabel,
      color: customPlaceColor || undefined,
      savedAt: target?.savedAt ?? new Date().toISOString(),
      // Not editable in this sheet — carry existing notes through instead of dropping them.
      notes: target?.notes,
    }, { isCurrent });
    if (!saved) return;
    setSavedPins(saved);
    closePlaceNaming();
    if (!existingId) { setPlaceSaved(true); setTimeout(() => setPlaceSaved(false), 2500); }
  }, [namingPlace, placeName, placeLabel, customPlaceColor, locationData, editingPlaceId, savedPins, appConfirm, placeSaveContext, allowMapEvidence, closePlaceNaming]);

  // Lima coach-marks — a quick guide that auto-shows the first time the tools
  // panel is opened, and reopens any time via the "?" in the panel header.
  const [guideOpen, setGuideOpen] = useState(false);
  const guideSeen = useRef(false);
  useEffect(() => {
    try { guideSeen.current = !!localStorage.getItem('imbewu_map_tips_seen'); } catch { /* ignore */ }
  }, []);
  const openPanel = useCallback(() => {
    setToolbarMin(false);
    if (!guideSeen.current) { setGuideOpen(true); guideSeen.current = true; try { localStorage.setItem('imbewu_map_tips_seen', '1'); } catch { /* ignore */ } }
  }, []);

  const MIN_ZOOM = 4;
  const MAX_ZOOM = 24; // Max mapbox allows — zoom right in for small-plot design. Beyond ~z19
  // the satellite imagery is upscaled (soft, no new detail) but zoom still works for placing corners.

  const WATER_AVG_DEPTH = 1.5; // m — assumed average depth for capacity estimate

  // Recompute site + water stats from ALL drawn features of each type (summed), propagate up.
  // SITE = sum across ALL site polygons (multiple parcels supported).
  // WATER = sum across all water-storage polygons.
  const recompute = useCallback(() => {
    const draw = drawRef.current;
    if (!draw) return;
    const all = draw.getAll();
    // Shape sync v2: recompute is STATS ONLY. It no longer persists the draw store or pushes it —
    // the v1 whole-collection pushShapes here was the data-loss defect. Persistence happens per
    // farmer action through shapeAdapterRef (typed ops, durable queue); the controller keeps
    // FARM_KEY as a derived cache of its view and is bound to the account it was created for.
    const polygons = all.features.filter(
      (f: GeoJSON.Feature) => f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon'
    );
    const sitePolys = polygons.filter((f: GeoJSON.Feature) => f.properties?.featureType !== 'water');
    const waterPolys = polygons.filter((f: GeoJSON.Feature) => f.properties?.featureType === 'water');

    // Site = SUM of all land parcels drawn
    if (sitePolys.length) {
      const totalAreaM2 = sitePolys.reduce((sum: number, f: GeoJSON.Feature) => sum + turfArea(f), 0);
      // Sum perimeters across all parcels
      const totalPerimeterKm = sitePolys.reduce((sum: number, f: GeoJSON.Feature) => {
        try { return sum + turfLength(f as GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>, { units: 'kilometers' }); }
        catch { return sum; }
      }, 0);
      const site: SiteData = {
        areaM2: Math.round(totalAreaM2),
        areaHa: Math.round((totalAreaM2 / 10000) * 100) / 100,
        perimeterM: Math.round(totalPerimeterKm * 1000),
        perimeterKm: Math.round(totalPerimeterKm * 100) / 100,
        count: sitePolys.length,
        features: sitePolys.map((f: GeoJSON.Feature) => ({
          name: f.properties?.name as string | undefined,
          category: f.properties?.category as string | undefined,
          areaHa: Math.round((turfArea(f) / 10000) * 100) / 100,
        })),
      };
      setSiteStats(site);
      onSiteDrawn?.(site);
    } else {
      setSiteStats(null);
      onSiteDrawn?.(null);
    }

    // Water = sum of all water-storage polygons
    if (waterPolys.length) {
      const areaM2 = waterPolys.reduce((sum: number, f: GeoJSON.Feature) => sum + turfArea(f), 0);
      const water: WaterData = {
        count: waterPolys.length,
        areaM2: Math.round(areaM2),
        estVolumeKL: Math.round(areaM2 * WATER_AVG_DEPTH),
        avgDepthM: WATER_AVG_DEPTH,
        features: waterPolys.map((f: GeoJSON.Feature) => ({
          name: f.properties?.name as string | undefined,
          category: f.properties?.category as string | undefined,
          estVolumeKL: Math.round(turfArea(f) * WATER_AVG_DEPTH),
        })),
      };
      setWaterStats(water);
      onWaterDrawn?.(water);
    } else {
      setWaterStats(null);
      onWaterDrawn?.(null);
    }
  }, [onSiteDrawn, onWaterDrawn]);

  // Lazily create the single MapboxDraw instance (handles both feature types via featureType prop)
  const ensureDraw = useCallback((): MapboxDraw | null => {
    const map = mapRef.current?.getMap();
    if (!map) return null;
    if (drawRef.current) return drawRef.current;
    // A remount (StrictMode double-invoke, route unmount/remount) needs a fresh
    // teardown flag so this new instance can persist shapes again.
    tearingDownRef.current = false;

    // Generate 8×8 diagonal hatch sprites — one per palette entry, alternating 45°/135°.
    // Must be added before map.addControl so fill-pattern references are valid when layers attach.
    if (!map.hasImage('imbewu-hatch-land-0')) {
      const mkSprite = (r: number, g: number, b: number, a: number, idx: number) => {
        const sz = 8; const d = new Uint8ClampedArray(sz * sz * 4);
        for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
          const on = hatchOn(x, y, sz, idx); const i = (y * sz + x) * 4;
          d[i] = on ? r : 0; d[i+1] = on ? g : 0; d[i+2] = on ? b : 0; d[i+3] = on ? a : 0;
        }
        return { width: sz, height: sz, data: d };
      };
      LAND_PALETTE.forEach((p, i) => map.addImage(`imbewu-hatch-land-${i}`,  mkSprite(p.r, p.g, p.b, p.a, i)));
      WATER_PALETTE.forEach((p, i) => map.addImage(`imbewu-hatch-water-${i}`, mkSprite(p.r, p.g, p.b, p.a, i)));
    }

    // Touch screens need much bigger, easier-to-grab corner dots than a mouse. On a phone
    // a finger covers ~44px, so tiny 8px vertices are nearly impossible to drag accurately —
    // this was the #1 complaint vs Google Earth. Bump the visual size AND the invisible
    // hit area (touchBuffer) so a roughly-aimed tap still grabs the nearest corner.
    const vtxRadius = IS_COARSE ? 13 : 8;       // draggable corner dots
    const midRadius = IS_COARSE ? 10 : 7;       // "add a corner here" mid-dots

    const draw = new MapboxDraw({
      displayControlsDefault: false,
      userProperties: true, // required: exposes user_featureType to style filter expressions
      modes: { ...MapboxDraw.modes, static: StaticMode as unknown as typeof MapboxDraw.modes.simple_select },
      // How close a click/tap must land to grab a vertex. Defaults (2 / 25) are too tight
      // for fingers — widen the touch buffer so corners are easy to catch on a phone.
      clickBuffer: 4,
      touchBuffer: 40,
      // Polygon style: dark casing + diagonal hatch fill + bright edge + white vertex handles.
      // Layers render in array order (first = bottom). Land/water split so blue always paints
      // on top of green where a water feature overlaps a land parcel.
      styles: [
        // Dark casing — thick under-stroke that survives on any satellite background colour
        { id: 'gl-draw-poly-casing-land',  type: 'line', filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'user_featureType', 'water']], layout: { 'line-join': 'round' }, paint: { 'line-color': '#0d1f12', 'line-width': 9 } },
        { id: 'gl-draw-poly-casing-water', type: 'line', filter: ['all', ['==', '$type', 'Polygon'], ['==', 'user_featureType', 'water']], layout: { 'line-join': 'round' }, paint: { 'line-color': '#071422', 'line-width': 9 } },
        // Diagonal hatch fill — colour + angle varies per feature via hatchIdx user property.
        // fill-color: transparent is required; without it Mapbox applies a default black fill behind the pattern
        { id: 'gl-draw-poly-fill-land', type: 'fill', filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'user_featureType', 'water']],
          paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-pattern': ['match', ['%', ['number', ['get', 'user_hatchIdx'], 0], LAND_PALETTE.length],
            0, 'imbewu-hatch-land-0', 1, 'imbewu-hatch-land-1', 2, 'imbewu-hatch-land-2',
            3, 'imbewu-hatch-land-3', 4, 'imbewu-hatch-land-4', 'imbewu-hatch-land-5'] } as object },
        { id: 'gl-draw-poly-fill-water', type: 'fill', filter: ['all', ['==', '$type', 'Polygon'], ['==', 'user_featureType', 'water']],
          paint: { 'fill-color': 'rgba(0,0,0,0)', 'fill-pattern': ['match', ['%', ['number', ['get', 'user_hatchIdx'], 0], WATER_PALETTE.length],
            0, 'imbewu-hatch-water-0', 1, 'imbewu-hatch-water-1', 'imbewu-hatch-water-2'] } as object },
        // Bright edge — colour matches the hatch palette entry for that feature
        { id: 'gl-draw-poly-stroke-land', type: 'line', filter: ['all', ['==', '$type', 'Polygon'], ['!=', 'user_featureType', 'water']],
          layout: { 'line-join': 'round' }, paint: { 'line-width': 3.5,
            'line-color': ['match', ['%', ['number', ['get', 'user_hatchIdx'], 0], LAND_PALETTE.length],
              0, MAP_COLOR_BOUNDARY_STROKE, 1, '#D4A830', 2, '#C07838', 3, '#6CC86C', 4, '#A8D820', '#9870D4'] } },
        { id: 'gl-draw-poly-stroke-water', type: 'line', filter: ['all', ['==', '$type', 'Polygon'], ['==', 'user_featureType', 'water']],
          layout: { 'line-join': 'round' }, paint: { 'line-width': 3.5,
            'line-color': ['match', ['%', ['number', ['get', 'user_hatchIdx'], 0], WATER_PALETTE.length],
              0, '#5BB4EC', 1, '#38B8AC', '#5090E0'] } },
        // In-progress line while adding corners
        { id: 'gl-draw-line', type: 'line', filter: ['all', ['==', '$type', 'LineString'], ['!=', 'mode', 'static']], paint: { 'line-color': MAP_COLOR_BOUNDARY_STROKE, 'line-width': 2.5 } },
        // Vertex handles — white dots with dark-green stroke (larger on touch devices)
        { id: 'gl-draw-point',          type: 'circle', filter: ['all', ['==', '$type', 'Point'], ['==', 'meta', 'vertex']],   paint: { 'circle-radius': vtxRadius, 'circle-color': '#fff', 'circle-stroke-color': '#2E6B3A', 'circle-stroke-width': 2.5 } },
        { id: 'gl-draw-point-midpoint', type: 'circle', filter: ['all', ['==', '$type', 'Point'], ['==', 'meta', 'midpoint']], paint: { 'circle-radius': midRadius, 'circle-color': '#fff', 'circle-stroke-color': '#2E6B3A', 'circle-stroke-width': 2,   'circle-opacity': 0.85 } },
      ],
    });

    map.addControl(draw as unknown as mapboxgl.IControl);
    drawRef.current = draw;

    // Tag each newly created polygon with the type that was being drawn, then switch to vertex-edit mode
    map.on('draw.create', (e: { features: GeoJSON.Feature[] }) => {
      const type = drawTypeRef.current;
      let createdId: string | null = null;
      const createdIds: string[] = [];
      e.features.forEach((f) => {
        if (f.id != null) {
          const fid = String(f.id);
          draw.setFeatureProperty(fid, 'featureType', type);
          // Assign the next palette slot based on how many features of this type already exist
          const existingCount = draw.getAll().features.filter((feat: GeoJSON.Feature) =>
            (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon') &&
            (type === 'water' ? feat.properties?.featureType === 'water' : feat.properties?.featureType !== 'water') &&
            feat.id !== f.id
          ).length;
          draw.setFeatureProperty(fid, 'hatchIdx', existingCount);
          draw.setFeatureProperty(fid, 'siteId', activeSiteIdRef.current);
          // Belongs to the place the farmer has open — see activePlaceIdRef.
          if (activePlaceIdRef.current) draw.setFeatureProperty(fid, 'placeId', activePlaceIdRef.current);
          createdId = fid;
          createdIds.push(fid);
        }
      });
      // Native draw_polygon is not reachable from this file today (activeDraw is only ever set to
      // null); kept defensively. The create op is recorded AFTER the props above are stamped.
      shapeAdapterRef.current?.recordDrawCreate(createdIds);
      setActiveDraw(null);
      recompute();
      // Drop into direct_select so the user can drag vertices immediately
      if (createdId) {
        const id = createdId;
        setTimeout(() => {
          try { draw.changeMode('direct_select', { featureId: id }); } catch {}
          shapeAdapterRef.current?.beginNativeEdit(id);
          setEditingFeatureId(id);
        }, 120);
      }
    });
    // Authoring events are user-driven: with the pinned Mapbox GL 3.25.0 / Draw 1.5.1, programmatic
    // add/delete/set/deleteAll emit no draw.create/update/delete (they can still emit
    // draw.selectionchange and draw.render). The adapter ignores anything fired while painting remote
    // state or tearing down.
    map.on('draw.update', (e: { features?: GeoJSON.Feature[] }) => {
      shapeAdapterRef.current?.recordDrawUpdate(e?.features ?? []);
      recompute();
    });
    map.on('draw.delete', (e: { features?: GeoJSON.Feature[] }) => {
      shapeAdapterRef.current?.recordDrawDelete(e?.features ?? []);
      recompute();
    });

    // Track native entry/exit of direct_select so the edit bar appears even when the
    // user taps a shape directly (without going through our Edit button).
    map.on('draw.modechange', (e: { mode: string }) => {
      if (e.mode === 'direct_select') {
        // Use a short delay: selectionchange fires after modechange, so getSelectedIds()
        // isn't populated yet at the moment this event fires.
        setTimeout(() => {
          // Don't activate native editing while a custom reticle edit is active — a stray
          // tap on a background polygon while dragging a corner would otherwise switch to
          // native direct_select and show midpoint dots that look like new corners.
          if (editPinRef.current) return;
          const ids = draw.getSelectedIds();
          if (ids.length > 0) {
            const f = draw.get(ids[0]);
            nativeEditBackupRef.current = f ? (JSON.parse(JSON.stringify(f)) as GeoJSON.Feature) : null;
            // Capture the edit basis NOW: remote redraws are deferred while editing, so the
            // farmer edits what they see and the ops must claim exactly that base.
            shapeAdapterRef.current?.beginNativeEdit(String(ids[0]));
            setEditingFeatureId(ids[0]);
          }
        }, 60);
      } else {
        setEditingFeatureId(null);
      }
    });

    return draw;
  }, [recompute]);

  // Restore persisted parcels + water once the map is ready (survives refresh).
  const restoredRef = useRef(false);
  // True while tearing down on unmount. The pinned Draw's programmatic deleteAll() emits no
  // draw.delete authoring event, but teardown is still presentation: if any handler does run
  // during it, the adapter must record nothing (an empty collection would wipe saved shapes
  // every time the user navigates away from the map).
  const tearingDownRef = useRef(false);
  // True while painting a Firestore-sourced shape onto the map — suppresses the
  // persist+push inside recompute so a remote change doesn't echo back into a loop.
  const applyingRemoteRef = useRef(false);
  // (v1's mergeReadyRef is gone: it only gated whole-collection pushes, which v2 never makes.)
  // Set when a live remote shape update arrives while the user is mid-edit; flushed when
  // they finish so we don't yank a feature out from under an in-progress vertex drag.
  const pendingRemoteRedrawRef = useRef(false);
  // One adapter for the component's lifetime; it always talks to the CURRENT controller.
  if (!shapeAdapterRef.current) {
    shapeAdapterRef.current = createDrawShapeAdapter({
      getController: () => shapeSyncRef.current,
      getDraw: () => drawRef.current as unknown as DrawLike | null,
      isPresentation: () => applyingRemoteRef.current || tearingDownRef.current,
      newShapeId: () => `shp-${newSyncId()}`,
      onRecordFailure: (result, context) => console.error('[shape-sync]', context, result),
    });
  }
  // Pass 2: what the draw store is painted from. The controller VIEW (confirmed ⊕ pending), never
  // the raw FARM_KEY while a controller exists — FARM_KEY may legitimately still hold RAW v1 content
  // that could not be backed up (status.rawCacheHeld), and painting that would hide pending shapes.
  // Draw always receives exactly { type, features }: the derived cache's in-band marker (and any
  // other foreign member) never reaches mapbox-gl-draw.
  const readPaintCollection = (): GeoJSON.FeatureCollection | null => {
    const controller = shapeSyncRef.current;
    if (controller) return { type: 'FeatureCollection', features: controller.view().features };
    try {
      const raw = localStorage.getItem(activeAccountLocalStorageKey(FARM_KEY));
      const fc = raw ? JSON.parse(raw) : null;
      return Array.isArray(fc?.features) ? { type: 'FeatureCollection', features: fc.features } : null;
    } catch { return null; }
  };
  const restoreShapes = useCallback(() => {
    if (restoredRef.current) return;
    const draw = ensureDraw();
    if (!draw) return;
    try {
      const fc = readPaintCollection();
      if (fc?.features?.length) {
        applyingRemoteRef.current = true;
        try { draw.set(fc); } finally { applyingRemoteRef.current = false; }
        recompute();
      }
    } catch { /* ignore corrupt/blocked storage */ }
    restoredRef.current = true;
  }, [ensureDraw, recompute]);

  // Force the drawn shapes to match localStorage RIGHT NOW (used when a live Firestore
  // update arrives from another browser). Unlike restoreShapes this isn't one-shot.
  // draw.set() emits no authoring draw.create/update/delete with the pinned Draw (it can emit
  // draw.selectionchange/draw.render); applyingRemoteRef still marks the paint as presentation
  // for the adapter and the synchronous recompute() that follows.
  const redrawShapesFromStorage = useCallback(() => {
    const draw = ensureDraw();
    if (!draw) return; // map not ready — the restore poller will pick up localStorage
    // Don't yank the draw store out from under an in-progress edit/draw — defer until done.
    // Includes reticle-draw (pinDraw) and reticle-edit (editPin): those use 'static' mode
    // internally so the native mode check alone would miss them.
    let mode = ''; try { mode = draw.getMode(); } catch {}
    if (mode === 'direct_select' || mode === 'draw_polygon' || editingFeatureId || pinDraw || editPin) {
      pendingRemoteRedrawRef.current = true;
      return;
    }
    try {
      const fc = readPaintCollection();
      applyingRemoteRef.current = true;
      draw.set(fc ?? { type: 'FeatureCollection', features: [] });
      restoredRef.current = true;
      recompute();
    } catch { /* ignore */ }
    finally { applyingRemoteRef.current = false; }
  }, [ensureDraw, recompute, editingFeatureId, pinDraw, editPin]);

  // A native edit session ends whenever the native edit UI closes (Save, Escape, delete, mode exit).
  useEffect(() => {
    if (!editingFeatureId) shapeAdapterRef.current?.endNativeEdit();
  }, [editingFeatureId]);

  // When the user finishes ALL editing sessions, flush any remote shape update we deferred.
  useEffect(() => {
    if (!editingFeatureId && !pinDraw && !editPin && pendingRemoteRedrawRef.current) {
      pendingRemoteRedrawRef.current = false;
      redrawShapesFromStorage();
    }
  }, [editingFeatureId, pinDraw, editPin, redrawShapesFromStorage]);

  // Stable handle to the latest redraw callback, so the sync subscription can depend on
  // uid alone and not re-subscribe (re-reconcile) every time the callback identity changes.
  const redrawRef = useRef(redrawShapesFromStorage);
  redrawRef.current = redrawShapesFromStorage;

  // ── Shape sync v2 controller + cross-device subscription (ONE effect, so every callback is
  // bound to the controller of the account it was created for — never "whatever is current").
  // Defined BEFORE the account-switch effect below: controller.start() writes this namespace's
  // FARM_KEY view first, and that effect then paints it.
  useEffect(() => {
    const uid = user?.uid ?? null;
    const sample = isSampleMode();
    const synced = !!uid && !sample;
    // Bind keys once. Signed-in: uid-scoped keys + Firestore transport. Sample / signed-out: the
    // exact keys v1 used (activeAccountLocalStorageKey — bare in sample, guest-suffixed signed out)
    // and NO transport, so nothing can leave the device (sample-mode safety layer 2 still applies).
    const keys = shapeSyncKeys(synced
      ? (base) => accountLocalStorageKey(base, uid)
      : (base) => activeAccountLocalStorageKey(base));
    const isCurrent = synced
      ? () => !isSampleMode() && activeAccountUid() === uid && (getFirebase()?.auth?.currentUser?.uid ?? null) === uid
      : sample
        ? () => isSampleMode()
        : () => !isSampleMode() && activeAccountUid() === null;
    const controller = createShapeSyncController({
      keys,
      storage: window.localStorage,
      transport: synced ? createShapeSyncTransport(uid as string) : null,
      isCurrent,
      now: () => Date.now(),
      randomId: newSyncId,
      // 'local' changes came FROM the draw store, so only remote/reset changes are repainted.
      onView: (reason) => { if (reason !== 'local') redrawRef.current(); },
      onConflicts: setShapeConflicts,
      onStatus: setShapeSyncStatus,
      // Deleting the v1 island after an atomic full ingest protects old clients on reopen, but it is
      // a server-data change with product impact: OFF until gate G13 approves it.
      drainLegacyIsland: false,
    });
    shapeSyncRef.current = controller;
    controller.start();
    const onOnline = () => controller.nudge();
    window.addEventListener('online', onOnline);
    // Another tab of this account wrote journal rows / the confirmed-state cache: re-read them.
    const onStorage = (e: StorageEvent) => { if (e.storageArea === window.localStorage) controller.refresh(); };
    window.addEventListener('storage', onStorage);
    const unsub = synced ? subscribeUserMapData(uid as string, {
      onPlaces: () => window.dispatchEvent(new CustomEvent('permamap-places-changed')),
      onWater:  () => window.dispatchEvent(new CustomEvent('imbewu-water-points-changed')),
      shapeSync: {
        onRemoteState: (raw) => controller.receiveRemote(raw),
        // The island is REMOTE content, but the controller journals it as ordinary ops and publishes
        // 'local' — which onView above deliberately skips (local authoring echoes). A Draw that was
        // already ready and painted before this bootstrap read would therefore stay empty, and an
        // unresolved/offline first flush never re-publishes. Repaint only when THIS ingest added ops,
        // only for the still-current controller, through the guarded redraw (no Draw yet → the restore
        // poller paints later; native/reticle edit → deferred until it ends). Local edits stay unpainted.
        onLegacyIsland: (island) => {
          const ingested = controller.ingestLegacyIsland(island.shapesJson, island.version);
          if (ingested.ok && ingested.opIds.length > 0 && shapeSyncRef.current === controller) redrawRef.current();
        },
        onReady: () => { void controller.flush(); },
      },
    }) : null;
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('storage', onStorage);
      unsub?.();
      controller.dispose();
      if (shapeSyncRef.current === controller) shapeSyncRef.current = null;
      shapeAdapterRef.current?.reset();
      reticleSessionRef.current = null;
      propertyEditRef.current = null;
    };
  }, [user?.uid]);

  // A direct A → B sign-in can keep this component instance alive briefly. Reset the
  // draw store from the newly selected namespace immediately, bypassing the normal
  // "defer while editing" rule: an edit session itself belongs to the old account and
  // must not keep its geometry resident after the owner changes.
  useEffect(() => {
    pendingRemoteRedrawRef.current = false;
    // Draft sessions belong to the previous owner: dropped, never recorded as ops.
    shapeAdapterRef.current?.reset();
    reticleSessionRef.current = null;
    propertyEditRef.current = null;
    setEditingFeatureId(null);
    setPinDraw(null);
    setEditPin(null);
    const draw = ensureDraw();
    if (!draw) {
      restoredRef.current = false;
      return;
    }
    try {
      const fc = readPaintCollection();
      applyingRemoteRef.current = true;
      draw.set(fc ?? { type: 'FeatureCollection', features: [] });
      restoredRef.current = true;
      recompute();
    } catch {
      applyingRemoteRef.current = true;
      draw.set({ type: 'FeatureCollection', features: [] });
      restoredRef.current = true;
      recompute();
    } finally {
      applyingRemoteRef.current = false;
    }
  }, [user?.uid, ensureDraw, recompute]);

  // Poll for the map being ready, then restore saved shapes once. More reliable than
  // onLoad (which can miss when the style is cached or the page bounces during nav).
  useEffect(() => {
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const map = mapRef.current?.getMap();
      // The app's contour/terrain/hillshade sources keep isStyleLoaded() perpetually
      // false, so don't gate on it — once the map exists and has had a beat to settle
      // (≈1s), the draw control can be added and shapes restored.
      if (map && (map.isStyleLoaded() || tries >= 5)) { restoreShapes(); clearInterval(iv); }
      else if (tries > 50) clearInterval(iv); // ~10s safety cap
    }, 200);
    return () => clearInterval(iv);
  }, [restoreShapes]);

  // Fine (5m) contours: debounced fetch to /api/contours for the current viewport, once
  // zoomed past FINE_CONTOUR_MIN_ZOOM (farm-scale). Falls back silently to the fixed-10m
  // Mapbox vector contours (still mounted in JSX below) on any error or while loading —
  // this whole feature is additive/revertible behind the existing `contours` toggle.
  useEffect(() => {
    if (!contours) { setFineContours(null); return; }
    let cancelled = false;
    let attachedMap: mapboxgl.Map | null = null;
    let moveHandler: (() => void) | null = null;
    let pollId: ReturnType<typeof setInterval> | null = null;

    const requestFineContours = (map: mapboxgl.Map) => {
      if (fineContourTimer.current) clearTimeout(fineContourTimer.current);
      fineContourTimer.current = setTimeout(async () => {
        if (cancelled) return;
        if (map.getZoom() < FINE_CONTOUR_MIN_ZOOM) { setFineContours(null); return; }
        const b = map.getBounds();
        if (!b) return;
        try {
          const url = `/api/contours?minLon=${b.getWest()}&minLat=${b.getSouth()}&maxLon=${b.getEast()}&maxLat=${b.getNorth()}&interval=5&major=25`;
          const res = await fetch(url);
          if (!res.ok) { if (!cancelled) setFineContours(null); return; }
          const json = await res.json();
          if (!cancelled) setFineContours(json);
        } catch {
          if (!cancelled) setFineContours(null);
        }
      }, 500);
    };

    let tries = 0;
    pollId = setInterval(() => {
      tries += 1;
      const map = mapRef.current?.getMap();
      if (map) {
        attachedMap = map;
        moveHandler = () => requestFineContours(map);
        map.on('moveend', moveHandler);
        requestFineContours(map);
        if (pollId) clearInterval(pollId);
      } else if (tries > 50) {
        if (pollId) clearInterval(pollId);
      }
    }, 200);

    return () => {
      cancelled = true;
      if (pollId) clearInterval(pollId);
      if (fineContourTimer.current) clearTimeout(fineContourTimer.current);
      if (attachedMap && moveHandler) attachedMap.off('moveend', moveHandler);
    };
  }, [contours]);

  // (Cross-device subscription moved into the shape sync v2 effect above, bound to its controller.)

  // cancelDraw: reliably exits an in-progress polygon draw.
  // Calling draw.changeMode('simple_select') while in draw_polygon discards any
  // incomplete polygon (mapbox-gl-draw cleans it up automatically when < 3 vertices
  // are placed; with ≥ 3 it just closes the draw without completing). Either way
  // the tool turns off and the user is unstuck.
  const cancelDraw = useCallback(() => {
    const draw = drawRef.current;
    if (draw) {
      try { draw.changeMode('simple_select'); } catch {}
    }
    setActiveDraw(null);
    // NOTE: setDraftPt intentionally NOT called — it does not exist in this component.
  }, []);

  const finishEditing = useCallback(() => {
    const draw = drawRef.current;
    if (draw) try { draw.changeMode('simple_select'); } catch {}
    setEditingFeatureId(null);
  }, []);

  // ── Reticle drawing: pan/zoom the map under a fixed crosshair, tap ＋ to drop a corner ──
  const startPinDraw = useCallback((type: 'site' | 'water') => {
    if (!allowMapEvidence()) return;
    const draw = ensureDraw();
    // Lock every existing parcel/water shape (static mode) so panning under the
    // crosshair can't accidentally select or drag one — fixes "drawing water moved
    // my boundary". The new shape is drawn as the reticle overlay, not in the draw store.
    if (draw) try { draw.changeMode('static'); } catch {}
    const map = mapRef.current?.getMap();
    if (map) {
      const c = map.getCenter(); setMapCenter([c.lng, c.lat]);
      // Force a clean top-down view + lock rotation/tilt so the crosshair always equals
      // the true drop point and the farmer can't accidentally tilt mid-draw.
      map.easeTo({ pitch: 0, bearing: 0, duration: 200 });
      try { map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); } catch {}
    }
    drawTypeRef.current = type;
    setActiveDraw(null);
    setEditingFeatureId(null);
    setDraftPoints([]);
    setPinDraw(type);
  }, [ensureDraw, allowMapEvidence]);

  // The NextStepCoach fires 'imbewu-arm-draw' to send a farmer straight into boundary
  // tracing from the report ("Trace now"). Arming the draw collapses the sheet via the
  // parent's drawing effect, so one tap lands them on the map with the reticle up.
  useEffect(() => {
    const arm = (e: Event) => startPinDraw((e as CustomEvent).detail === 'water' ? 'water' : 'site');
    window.addEventListener('imbewu-arm-draw', arm);
    return () => window.removeEventListener('imbewu-arm-draw', arm);
  }, [startPinDraw]);

  // The shared "+ Add" sheet (spec §2.3) arms a point element (tree/tank/tap) the same way
  // the elements palette does — reticle-drop. Guarded by ELEMENT_TYPES so a bogus detail is
  // a no-op. Opens the tools panel so the reticle drop-bar has its usual chrome around it.
  useEffect(() => {
    const armEl = (e: Event) => {
      const type = (e as CustomEvent).detail as SiteElementType;
      if (ELEMENT_TYPES.includes(type)) { setToolbarMin(false); setDroppingElement(type); }
    };
    window.addEventListener('imbewu-arm-element', armEl);
    return () => window.removeEventListener('imbewu-arm-element', armEl);
  }, []);

  // Re-enable map rotation after a reticle-draw session ends
  const unlockRotation = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (map) try { map.dragRotate.enable(); map.touchZoomRotate.enableRotation(); } catch {}
  }, []);

  // Append a corner, deduping a tap that lands on the previous corner (zero-length edge)
  const pushCorner = (prev: [number, number][], lng: number, lat: number): [number, number][] => {
    const last = prev[prev.length - 1];
    if (last && Math.abs(last[0] - lng) < 1e-7 && Math.abs(last[1] - lat) < 1e-7) return prev;
    return [...prev, [lng, lat]];
  };

  const addPin = useCallback(() => {
    if (!allowMapEvidence()) return;
    const map = mapRef.current?.getMap();
    if (!map) return;
    // Drop at the exact crosshair pixel (screen centre), not getCenter() — they can
    // diverge under terrain/tilt. This guarantees the dot lands under the crosshair.
    const cont = map.getContainer();
    const p = map.unproject([cont.clientWidth / 2, cont.clientHeight / 2]);
    setDraftPoints((prev) => pushCorner(prev, p.lng, p.lat));
  }, [allowMapEvidence]);

  // "Walk it with GPS": drop a corner at the farmer's actual position. They stand
  // on each corner of the land, tap, and walk to the next — no map-panning needed.
  const [gpsAdding, setGpsAdding] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const gpsErrTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showGpsError = useCallback((msg: string) => {
    setGpsError(msg);
    if (gpsErrTimer.current) clearTimeout(gpsErrTimer.current);
    gpsErrTimer.current = setTimeout(() => setGpsError(''), 2000);
  }, []);
  const addPinFromGPS = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showGpsError(t('mapGpsUnavailable'));
      return;
    }
    setGpsAdding(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { longitude: lng, latitude: lat } = pos.coords;
        setDraftPoints((prev) => pushCorner(prev, lng, lat));
        const map = mapRef.current?.getMap();
        if (map) map.easeTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), 18), duration: 600 });
        setGpsAdding(false);
      },
      () => { setGpsAdding(false); showGpsError(t('mapGpsFailed')); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }, [showGpsError, t]);

  const undoPin = useCallback(() => {
    setDraftPoints((prev) => prev.slice(0, -1));
  }, []);

  const cancelPinDraw = useCallback(() => {
    // Release the static lock placed on existing shapes when drawing started.
    try { drawRef.current?.changeMode('simple_select'); } catch {}
    setPinDraw(null);
    setDraftPoints([]);
    unlockRotation();
  }, [unlockRotation]);

  const finishPinDraw = useCallback(() => {
    const draw = ensureDraw();
    if (!draw || draftPoints.length < 3) return;
    // Leave static lock so the freshly-added shape (and the others) are editable again.
    try { draw.changeMode('simple_select'); } catch {}
    const type = drawTypeRef.current;
    const ring = [...draftPoints, draftPoints[0]]; // close the ring
    // Same properties v1 stamped one by one after draw.add (hatchIdx = count of this type before
    // the add, which is what v1's "excluding itself" count after the add evaluated to).
    const existingCount = draw.getAll().features.filter((feat: GeoJSON.Feature) =>
      (feat.geometry.type === 'Polygon' || feat.geometry.type === 'MultiPolygon') &&
      (type === 'water' ? feat.properties?.featureType === 'water' : feat.properties?.featureType !== 'water')
    ).length;
    const properties: Record<string, unknown> = { featureType: type, hatchIdx: existingCount, siteId: activeSiteIdRef.current };
    // Belongs to the place the farmer has open — see activePlaceIdRef.
    if (activePlaceIdRef.current) properties.placeId = activePlaceIdRef.current;
    const feature: GeoJSON.Feature<GeoJSON.Polygon> = {
      type: 'Feature', properties,
      geometry: { type: 'Polygon', coordinates: [ring] },
    };
    // Stable shp-… id set on Feature.id + one durable 'create' op.
    const id: string | null = shapeAdapterRef.current?.addNewShape(feature, 'reticle-create') ?? null;
    setPinDraw(null);
    setDraftPoints([]);
    unlockRotation();
    recompute();
    // Immediately let the farmer name + categorise what they just drew.
    if (id != null) openShapeNaming(id, type);
    // Leave the finished shape placed. Refining is done via "✎ Edit", which uses the
    // same crosshair motion as drawing — no tiny-dot dragging.
  }, [ensureDraw, draftPoints, recompute, unlockRotation]);

  // ── Reticle EDIT helpers ──────────────────────────────────────────────────
  // Read the live crosshair (screen-centre) position as [lng, lat].
  const crosshairLngLat = useCallback((): [number, number] | null => {
    const map = mapRef.current?.getMap();
    if (!map) return null;
    const cont = map.getContainer();
    const p = map.unproject([cont.clientWidth / 2, cont.clientHeight / 2]);
    return [p.lng, p.lat];
  }, []);

  // Enter reticle-edit for an existing polygon: pull its corners into editPoints and
  // render our own overlay (we remove it from MapboxDraw while editing, re-add on Done).
  const startReticleEdit = useCallback((featureId: string, type: 'site' | 'water') => {
    const draw = ensureDraw();
    if (!draw) return;
    const f = draw.get(featureId) as GeoJSON.Feature<GeoJSON.Polygon> | undefined;
    if (!f || f.geometry?.type !== 'Polygon') return;
    // Lift the shape into a draft session (adapter snapshots the WHOLE feature and the edit basis,
    // then removes it from the draw store). Presentation only — never a tombstone.
    const session = shapeAdapterRef.current?.beginReticleEdit(featureId) ?? null;
    if (!session) return; // not a shape this account's sync knows: refuse rather than edit what can't be saved
    reticleSessionRef.current = session;
    const ring = (f.geometry.coordinates[0] as [number, number][]).map((c) => [c[0], c[1]] as [number, number]);
    // Drop the closing duplicate vertex so we edit an open ring
    if (ring.length > 1) {
      const a = ring[0], b = ring[ring.length - 1];
      if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9) ring.pop();
    }
    editOriginal.current = ring.map((c) => [c[0], c[1]] as [number, number]);
    editNameRef.current = { name: f.properties?.name as string | undefined, category: f.properties?.category as string | undefined, hatchIdx: f.properties?.hatchIdx as number | undefined, placeId: f.properties?.placeId as string | undefined, siteId: f.properties?.siteId as string | undefined };
    // Lock remaining shapes so tapping them doesn't accidentally activate a different layer
    try { draw.changeMode('static'); } catch {}
    const map = mapRef.current?.getMap();
    if (map) {
      try { map.dragRotate.disable(); map.touchZoomRotate.disableRotation(); map.dragPan.disable(); } catch {}
      // Zoom to FIT the whole shape (flat, top-down) so every corner handle is on-screen
      // and reachable — a big parcel previously left corners off the edge of the map.
      const lngs = ring.map((c) => c[0]); const lats = ring.map((c) => c[1]);
      const sw: [number, number] = [Math.min(...lngs), Math.min(...lats)];
      const ne: [number, number] = [Math.max(...lngs), Math.max(...lats)];
      try {
        map.fitBounds([sw, ne], { padding: { top: 90, bottom: 140, left: 60, right: 60 }, pitch: 0, bearing: 0, duration: 400, maxZoom: 21 });
      } catch {
        map.easeTo({ center: [(sw[0] + ne[0]) / 2, (sw[1] + ne[1]) / 2], pitch: 0, bearing: 0, duration: 300 });
      }
    }
    drawTypeRef.current = type;
    setActiveDraw(null);
    setPinDraw(null);
    setEditingFeatureId(null);
    setDraftPoints([]);
    setEditPoints(ring);
    setSelCorner(null);
    setEditPin({ id: featureId, type });
  }, [ensureDraw]);

  // Enter Mapbox's NATIVE built-in editing (mapbox-gl-draw direct_select): drag vertices,
  // native midpoints to add a corner, native delete. Uses the enlarged dots + touchBuffer.
  const startNativeEdit = useCallback((featureId: string) => {
    const draw = ensureDraw();
    if (!draw) return;
    const f = draw.get(featureId);
    nativeEditBackupRef.current = f ? (JSON.parse(JSON.stringify(f)) as GeoJSON.Feature) : null;
    setEditPin(null); setEditPoints([]); setSelCorner(null);
    setActiveDraw(null); setPinDraw(null);
    try { draw.changeMode('direct_select', { featureId }); } catch {}
    shapeAdapterRef.current?.beginNativeEdit(featureId); // programmatic changeMode emits no modechange
    setEditingFeatureId(featureId);
  }, [ensureDraw]);

  // Router: the ✎ Edit buttons call this; it picks the chosen engine. Simple mode always uses
  // the big-handle custom engine — the native/Mapbox-tool picker is an expert control hidden
  // there (see `simple` above) — without touching the farmer's stored engine preference, so
  // switching back to All tools restores whatever they had chosen.
  const startEdit = useCallback((featureId: string, type: 'site' | 'water') => {
    if (!simple && editEngine === 'native') startNativeEdit(featureId);
    else startReticleEdit(featureId, type);
  }, [editEngine, simple, startNativeEdit, startReticleEdit]);

  // Custom-engine corner dragging via raw pointer events — grabs INSTANTLY (no
  // tap-and-hold delay that the library's built-in marker drag has on touch).
  // Quick tap (down+up, no move) just selects the corner; press+move drags it.
  const dragRef = useRef<{ i: number; pointerId: number } | null>(null);
  const onCornerPointerDown = useCallback((i: number, e: ReactPointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    setSelCorner(i);
    dragRef.current = { i, pointerId: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch {}
  }, []);
  const onCornerPointerMove = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    // Prevent the map from receiving move events and panning while we're dragging a corner.
    e.stopPropagation();
    e.preventDefault();
    const map = mapRef.current?.getMap();
    if (!map) return;
    const rect = map.getContainer().getBoundingClientRect();
    const ll = map.unproject([e.clientX - rect.left, e.clientY - rect.top]);
    setEditPoints((pts) => { const n = pts.slice(); n[d.i] = [ll.lng, ll.lat]; return n; });
  }, []);
  const onCornerPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (d && d.pointerId === e.pointerId) {
      try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {}
      dragRef.current = null;
    }
  }, []);

  // Insert a new corner adjacent to the selected one (if any), else nearest the crosshair.
  // The new corner is placed at the midpoint of the edge after the selected corner so the
  // user can immediately drag it to the right position.
  const addEditCorner = useCallback(() => {
    setEditPoints((pts) => {
      if (pts.length < 2) {
        const at = crosshairLngLat();
        if (!at) return pts;
        setSelCorner(pts.length);
        return [...pts, at];
      }
      // If a corner is selected, insert on the edge AFTER it (between selCorner and selCorner+1).
      // Snap to the current selCorner value via a ref-safe read inside the updater closure.
      const sel = selCornerRef.current;
      let insertAfter: number;
      let newPt: [number, number];
      if (sel !== null) {
        insertAfter = sel;
        const a = pts[sel];
        const b = pts[(sel + 1) % pts.length];
        newPt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      } else {
        // No selection — fall back to edge nearest the crosshair
        const at = crosshairLngLat();
        if (!at) return pts;
        let best = 0, bestD = Infinity;
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
          const d = (mx - at[0]) ** 2 + (my - at[1]) ** 2;
          if (d < bestD) { bestD = d; best = i; }
        }
        insertAfter = best;
        newPt = at;
      }
      const next = [...pts.slice(0, insertAfter + 1), newPt, ...pts.slice(insertAfter + 1)];
      setSelCorner(insertAfter + 1);
      return next;
    });
  }, [crosshairLngLat]);

  // Remove the lifted corner (kept ≥3 so it stays a polygon)
  const removeEditCorner = useCallback(() => {
    setEditPoints((pts) => {
      if (selCorner == null || pts.length <= 3) return pts;
      return pts.filter((_, i) => i !== selCorner);
    });
    setSelCorner(null);
  }, [selCorner]);

  // Commit the edited ring back into MapboxDraw and recompute stats
  const finishReticleEdit = useCallback(() => {
    const draw = ensureDraw();
    const edit = editPin;
    if (!draw || !edit || editPoints.length < 3) return;
    // Re-add under the SAME id with EVERY original property, foreign member and inner ring; only
    // the outer ring changes. v1 rebuilt it from five named props under a fresh id. As in v1, an
    // untagged legacy shape is stamped with featureType / the active siteId (only when missing).
    shapeAdapterRef.current?.finishReticleEdit(reticleSessionRef.current, editPoints, {
      featureType: edit.type, siteId: activeSiteIdRef.current ?? null,
    });
    reticleSessionRef.current = null;
    editNameRef.current = null;
    setEditPin(null);
    setEditPoints([]);
    setSelCorner(null);
    editOriginal.current = null;
    unlockRotation();
    const mapInst = mapRef.current?.getMap();
    if (mapInst) try { mapInst.dragPan.enable(); draw.changeMode('simple_select'); } catch {}
    recompute();
  }, [ensureDraw, editPin, editPoints, recompute, unlockRotation]);

  // Abandon edits — restore the original shape unchanged
  const cancelReticleEdit = useCallback(() => {
    const draw = ensureDraw();
    // Put back the EXACT lifted feature (same id, all properties, original geometry). Zero ops.
    shapeAdapterRef.current?.cancelReticleEdit(reticleSessionRef.current);
    reticleSessionRef.current = null;
    editNameRef.current = null;
    setEditPin(null);
    setEditPoints([]);
    setSelCorner(null);
    editOriginal.current = null;
    unlockRotation();
    const mapInst2 = mapRef.current?.getMap();
    if (mapInst2 && draw) try { mapInst2.dragPan.enable(); draw.changeMode('simple_select'); } catch {}
    recompute();
  }, [ensureDraw, recompute, unlockRotation]);

  // Remove only the polygons of one type
  const clearType = useCallback((type: 'site' | 'water') => {
    const draw = drawRef.current;
    if (!draw) return;
    const all = draw.getAll();
    // Currently unreferenced in this file. Semantics if wired: one explicit delete per shape the
    // farmer can SEE, each with its own base — shapes another device added meanwhile survive.
    const ids = all.features
      .filter((f: GeoJSON.Feature) => (f.properties?.featureType === 'water' ? 'water' : 'site') === type && f.id != null)
      .map((f: GeoJSON.Feature) => String(f.id));
    shapeAdapterRef.current?.deleteShapes(ids, 'clear-type');
    setEditingFeatureId(null);
    recompute();
  }, [recompute]);

  // Full teardown (used on unmount)
  const clearDraw = useCallback(() => {
    const map = mapRef.current?.getMap();
    const draw = drawRef.current;
    if (!map || !draw) return;
    tearingDownRef.current = true; // don't let the deleteAll below wipe persisted shapes
    shapeAdapterRef.current?.reset(); // teardown is presentation: no ops, draft sessions dropped
    draw.deleteAll();
    map.removeControl(draw as unknown as mapboxgl.IControl);
    drawRef.current = null;
    setSiteStats(null);
    setWaterStats(null);
    onSiteDrawn?.(null);
    onWaterDrawn?.(null);
    setActiveDraw(null);
  }, [onSiteDrawn, onWaterDrawn]);

  // Keep the latest edit-cancel reachable from the (once-registered) Escape handler.
  const cancelEditRef = useRef(cancelReticleEdit);
  cancelEditRef.current = cancelReticleEdit;
  const editPinRef = useRef(editPin);
  editPinRef.current = editPin;
  // Stable ref so addEditCorner's setEditPoints updater can read the current selCorner
  // without needing it as a dependency (which would recreate the callback every tap).
  const selCornerRef = useRef(selCorner);
  selCornerRef.current = selCorner;
  // Keep cancelPinDraw reachable from the Escape handler so Escape restores draw mode + rotation.
  const cancelPinDrawRef = useRef(cancelPinDraw);
  cancelPinDrawRef.current = cancelPinDraw;

  // Escape key cancels an in-progress draw (fix 2: Escape-to-cancel)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Cancel reticle-edit if active (restores the original shape)
        if (editPinRef.current) cancelEditRef.current();
        // Cancel reticle-draw if active — route through ref so we get changeMode + unlockRotation
        setPinDraw((prev) => { if (prev !== null) cancelPinDrawRef.current(); return prev !== null ? null : prev; });
        // Cancel draw mode if active
        setActiveDraw((prev) => {
          if (prev !== null) {
            const draw = drawRef.current;
            if (draw) try { draw.changeMode('simple_select'); } catch {}
            return null;
          }
          return prev;
        });
        // Also exit editing mode
        setEditingFeatureId((prev) => {
          if (prev !== null) {
            const draw = drawRef.current;
            if (draw) try { draw.changeMode('simple_select'); } catch {}
            return null;
          }
          return prev;
        });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const [searchResult, setSearchResult] = useState('');

  const cancelPlaceLookup = useCallback(() => {
    placeLookup.current?.abort(); placeLookup.current = null; setSearching(false);
  }, []);
  const cancelPlaceSuggestions = useCallback(() => {
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    suggestTimer.current = null; placeSuggestions.current?.abort(); placeSuggestions.current = null;
    setSuggestions([]);
  }, []);
  const chooseSearchArea = useCallback((area: PlaceSearchArea) => {
    searchEpoch.current += 1; searchAreaRef.current = area;
    cancelPlaceLookup(); cancelPlaceSuggestions(); setWorldwideResults([]);
    setSearchError(''); setSearchResult(''); setShowRecents(false); setSearchArea(area);
  }, [cancelPlaceLookup, cancelPlaceSuggestions]);
  useEffect(() => () => {
    placeLookup.current?.abort(); placeSuggestions.current?.abort();
    placeSaveIntent.current.draft = null;
    ++placeSaveIntent.current.generation;
    placeCaptureFrame.current.cleanup?.();
    ++placeCaptureFrame.current.generation;
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
  }, []);
  const previewPlaceResult = useCallback((place: Place) => {
    if (place.searchEpoch !== searchEpoch.current) return;
    ++searchEpoch.current; cancelPlaceLookup(); cancelPlaceSuggestions(); setWorldwideResults([]);
    ++placeSaveIntent.current.generation;
    placeCaptureFrame.current.cleanup?.(); placeCaptureFrame.current.cleanup = null;
    ++placeCaptureFrame.current.generation; placeCaptureFrame.current.ready = false;
    placePreviewOnly.current = true; setPlacePreviewActive(true);
    setSearchQuery(place.name.split(',').slice(0, 2).join(',')); setShowRecents(false); setSearchError('');
    mapRef.current?.flyTo({ center: [place.lon, place.lat], zoom: 14, duration: 1600 });
    setSearchResult(place.name);
  }, [cancelPlaceLookup, cancelPlaceSuggestions]);

  const handleSearch = useCallback(async (query: string) => {
    const q = query.trim();
    if (!q || searchAreaRef.current !== searchArea) return;
    cancelPlaceLookup(); cancelPlaceSuggestions(); setWorldwideResults([]);
    const epoch = ++searchEpoch.current, request = new AbortController();
    placeLookup.current = request;
    const current = () => placeLookup.current === request && !request.signal.aborted
      && searchEpoch.current === epoch && searchAreaRef.current === searchArea;
    setSearching(true);
    setSearchError('');
    setSearchResult('');

    // 1. Try parsing as coordinates: "-33.9, 18.4" / "33°55'S 18°26'E"
    const coordSimple = q.match(/^(-?\d+\.?\d*)\s*[,\s]\s*(-?\d+\.?\d*)$/);
    const coordDMS = q.match(/^(\d+\.?\d*)[°\s]+(\d*\.?\d*)?['\s]*([NSns])[,\s]+(\d+\.?\d*)[°\s]+(\d*\.?\d*)?['\s]*([EWew])$/);
    if (coordSimple) {
      const lat = parseFloat(coordSimple[1]);
      const lon = parseFloat(coordSimple[2]);
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        mapRef.current?.flyTo({ center: [lon, lat], zoom: 13, duration: 1600 });
        onLocationSelect(lat, lon);
        setSearching(false);
        return;
      }
    }
    if (coordDMS) {
      let lat = parseFloat(coordDMS[1]) + (parseFloat(coordDMS[2] || '0') / 60);
      let lon = parseFloat(coordDMS[4]) + (parseFloat(coordDMS[5] || '0') / 60);
      if (coordDMS[3].toUpperCase() === 'S') lat = -lat;
      if (coordDMS[6].toUpperCase() === 'W') lon = -lon;
      mapRef.current?.flyTo({ center: [lon, lat], zoom: 13, duration: 1600 });
      onLocationSelect(lat, lon);
      setSearching(false);
      return;
    }

    // Temporary geocoder results only move the camera. The grower selects the
    // actual farm with a separate map tap; do not copy these results to recents,
    // saved places, country confirmations or crop-planning permissions.
    if (searchArea === 'worldwide') {
      try {
        if (!TOKEN) throw new Error('Map search unavailable');
        const response = await fetch(mapboxPlaceSearchUrl(q, TOKEN, searchArea, false), { signal: request.signal });
        if (!response.ok) throw new Error('Map search unavailable');
        const list = readMapboxPlaceResults(await response.json());
        if (!current()) return;
        setWorldwideResults(list.map(place => ({ ...place, searchEpoch: epoch })));
        if (!list.length) setSearchError('No matching places. Add a country or enter coordinates.');
      } catch { if (current()) setSearchError('Place search is unavailable. Try again or enter coordinates.'); }
      finally { if (current()) setSearching(false); }
      return;
    }

    const flyAndSelect = (lat: number, lon: number, name: string) => {
      mapRef.current?.flyTo({ center: [lon, lat], zoom: 13, duration: 1600 });
      onLocationSelect(lat, lon);
      setSearchResult(name);
      pushRecent({ name, lon, lat });
    };

    // 2. Nominatim first — OSM has far better coverage of SA game reserves, farms, nature areas
    try {
      let place = null;
      for (const params of [
        `countrycodes=za`,                        // SA only
        `countrycodes=za,ls,sz,bw,na,mz,zw`,     // SA + immediate neighbours
        `viewbox=15,-35,33,-22&bounded=1`,        // hard SA bbox fallback
      ]) {
        const nmRes = await fetch(
          `https://nominatim.openstreetmap.org/search?` +
          `q=${encodeURIComponent(q)}&format=json&limit=1&addressdetails=0&${params}`,
          { headers: { 'Accept-Language': 'en', 'User-Agent': 'ImbewuField/1.0' }, signal: request.signal }
        );
        const nmJson = await nmRes.json();
        if (!current()) return;
        if (nmJson[0]) { place = nmJson[0]; break; }
      }
      if (place && current()) {
        const lat = parseFloat(place.lat);
        const lon = parseFloat(place.lon);
        flyAndSelect(lat, lon, place.display_name?.split(',').slice(0, 2).join(',') ?? q);
        setSearching(false);
        return;
      }
    } catch { if (!current()) return; /* fall through to Mapbox */ }

    // 3. Mapbox fallback — better for urban addresses, street numbers
    try {
      const mbRes = await fetch(mapboxPlaceSearchUrl(q, TOKEN, searchArea, false), { signal: request.signal });
      const mbJson = await mbRes.json();
      if (!current()) return;
      const mbFeature = readMapboxPlaceResults(mbJson)[0];
      if (mbFeature) {
        previewPlaceResult({ ...mbFeature, searchEpoch: epoch });
        return;
      }
    } catch { if (!current()) return; /* fall through */ }

    if (!current()) return;
    setSearchError(t('searchErrorNotFound'));
    setSearching(false);
  }, [onLocationSelect, t, searchArea, cancelPlaceLookup, cancelPlaceSuggestions, pushRecent, previewPlaceResult]);

  // ── Autofill: debounced place suggestions while typing (Mapbox geocoding) ──
  const fetchSuggestions = useCallback((q: string) => {
    cancelPlaceSuggestions();
    if (searchAreaRef.current !== searchArea) return;
    const query = q.trim();
    const epoch = searchEpoch.current;
    // Don't suggest for very short or coordinate-looking input
    if (!TOKEN || query.length < 3 || /^-?\d/.test(query)) { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(async () => {
      const request = new AbortController(); placeSuggestions.current = request;
      const current = () => placeSuggestions.current === request && !request.signal.aborted
        && searchEpoch.current === epoch && searchAreaRef.current === searchArea;
      try {
        const res = await fetch(mapboxPlaceSearchUrl(query, TOKEN, searchArea, true), { signal: request.signal });
        if (!res.ok) throw new Error('Place suggestions unavailable');
        const json = await res.json();
        if (current()) setSuggestions(readMapboxPlaceResults(json).map(place => ({ ...place, searchEpoch: epoch })));
      } catch { if (current()) setSuggestions([]); }
    }, 250);
  }, [searchArea, cancelPlaceSuggestions]);

  const selectSuggestion = useCallback((s: Place) => {
    if (searchAreaRef.current !== searchArea || (s.searchEpoch !== undefined && s.searchEpoch !== searchEpoch.current)) return;
    if (s.searchEpoch !== undefined) { previewPlaceResult(s); return; }
    // Only previously saved recents reach this branch. Fresh Mapbox responses
    // are temporary in both scopes and use the preview path above.
    if (searchArea === 'worldwide') return;
    ++searchEpoch.current; cancelPlaceLookup(); cancelPlaceSuggestions(); setWorldwideResults([]);
    setSearchQuery(s.name.split(',').slice(0, 2).join(','));
    setSuggestions([]);
    setShowRecents(false);
    setSearchError('');
    mapRef.current?.flyTo({ center: [s.lon, s.lat], zoom: 14, duration: 1600 });
    pushRecent({ name: s.name.split(',').slice(0, 2).join(','), lon: s.lon, lat: s.lat });
    onLocationSelect(s.lat, s.lon);
  }, [onLocationSelect, pushRecent, searchArea, cancelPlaceLookup, cancelPlaceSuggestions, previewPlaceResult]);

  const goToMyLocation = useCallback(() => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        mapRef.current?.flyTo({ center: [lon, lat], zoom: 13, duration: 1800 });
        onLocationSelect(lat, lon);
        setLocating(false);
      },
      () => setLocating(false),
      { timeout: 8000, enableHighAccuracy: true },
    );
  }, [onLocationSelect]);

  const handleShare = async () => {
    if (placePreviewOnly.current) { setSearchError(PLACE_PREVIEW_SHARE_ERROR); return; }
    const draw = drawRef.current
    const mapInst = mapRef.current
    if (!draw || !mapInst) return
    setShareState('saving')
    try {
      const center = placePreviewShareCenter.current ?? mapInst.getCenter()
      const code = await saveSharedSite({
        geojson: draw.getAll() as GeoJSON.FeatureCollection,
        places: loadPlaces(),
        waterPoints: loadWaterPoints(),
        mapCenter: [center.lng, center.lat],
        mapZoom: mapInst.getZoom(),
      })
      const url = `${window.location.origin}/farmer?share=${code}`
      await navigator.clipboard.writeText(url)
      setShareState('copied')
      setTimeout(() => setShareState('idle'), 3000)
    } catch {
      setShareState('error')
      setTimeout(() => setShareState('idle'), 2500)
    }
  }

  const handleSharePlace = async (place: SavedPlace) => {
    if (placePreviewOnly.current) { setSearchError(PLACE_PREVIEW_SHARE_ERROR); return; }
    const draw = drawRef.current;
    const mapInst = mapRef.current;
    if (!draw || !mapInst) return;
    setPlaceShareId(place.id);
    setPlaceShareStatus('saving');
    try {
      const allFeatures = draw.getAll().features.filter(
        (f) => (f.properties?.placeId === place.id)
      );
      const geojson: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: allFeatures };
      const waterPoints = loadWaterPoints().filter(() => true); // include all for now
      const center = placePreviewShareCenter.current ? { lng: place.lon, lat: place.lat } : mapInst.getCenter();
      const code = await saveSharedSite({
        geojson,
        places: [place],
        waterPoints,
        mapCenter: [center.lng, center.lat],
        mapZoom: mapInst.getZoom(),
        label: place.name,
      });
      const url = `${window.location.origin}/farmer?share=${code}`;
      await navigator.clipboard.writeText(url);
      setPlaceShareStatus('copied');
      setTimeout(() => { setPlaceShareId(null); setPlaceShareStatus('idle'); }, 3000);
    } catch {
      setPlaceShareStatus('error');
      setTimeout(() => { setPlaceShareId(null); setPlaceShareStatus('idle'); }, 2500);
    }
  };

  // Fly to saved place
  useEffect(() => {
    if (!jumpTo) return;
    mapRef.current?.flyTo({ center: [jumpTo.lon, jumpTo.lat], zoom: 13, duration: 1600 });
    onJumpComplete?.();
  }, [jumpTo, onJumpComplete]);

  // Cleanup on unmount
  useEffect(() => () => { clearDraw(); }, [clearDraw]);

  // Repaint the map when the PWA is resumed from background or the page is shown
  // (standalone home-screen apps suspend the WebGL canvas → blank until resized).
  useEffect(() => {
    const repaint = () => { try { mapRef.current?.getMap()?.resize(); } catch {} };
    const onVis = () => { if (document.visibilityState === 'visible') repaint(); };
    window.addEventListener('pageshow', repaint);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('pageshow', repaint);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);

  // Mapbox observes window resizing, not a status row changing its container.
  // Resize only the paint viewport; keep the map, Draw and saved geometry intact.
  useEffect(() => {
    const viewport = mapViewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    let observing = true;
    const observer = new ResizeObserver(() => {
      if (!observing) return;
      try { mapRef.current?.getMap()?.resize(); } catch {}
    });
    observer.observe(viewport);
    return () => { observing = false; observer.disconnect(); };
  }, [mapSupported]);

  // Sync draw layer visibility with the Shapes (showFeatures) and Hatching (showHatch) toggles.
  // Hide via layout `visibility` (definitive — a hidden layer draws nothing), and CRUCIALLY
  // re-apply on Draw's own `draw.render` event: MapboxDraw re-renders its layers on every
  // store change / mode change and resets their state, which is why earlier paint/filter
  // approaches "didn't work" — nothing was re-applying after Draw's render. We also re-apply
  // on `styledata` (basemap/style switches re-add the draw layers).
  useEffect(() => {
    const rawMap = mapRef.current?.getMap();
    if (!rawMap) return;
    const apply = () => {
      const borders = showFeatures ? 'visible' : 'none';
      const fill = (showFeatures && showHatch) ? 'visible' : 'none';
      try {
        // MapboxDraw renders each style layer into TWO real layers (`<id>.cold` / `<id>.hot`),
        // so getLayer('gl-draw-poly-fill-land') is null — the prior bug that made every toggle
        // attempt a silent no-op. Scan the live style and match by prefix to catch both.
        const layers = rawMap.getStyle()?.layers ?? [];
        for (const layer of layers) {
          const id = layer.id;
          if (!id.startsWith('gl-draw-poly-')) continue;
          rawMap.setLayoutProperty(id, 'visibility', id.includes('poly-fill') ? fill : borders);
        }
      } catch { /* layers not ready yet — draw.render/styledata will retry */ }
    };
    apply();
    rawMap.on('styledata', apply);
    rawMap.on('draw.render', apply);
    return () => { rawMap.off('styledata', apply); rawMap.off('draw.render', apply); };
  }, [showFeatures, showHatch]);

  // Print a clean BASE MAP for the farmer to sketch on by hand: satellite + contours +
  // boundary/house OUTLINES, with the hatch fill removed (the fill makes a busy print).
  // Hatch fill layers are hidden directly for the capture, then restored to the live state.
  const printBaseMap = useCallback(() => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    const fillIds = (map.getStyle()?.layers ?? [])
      .filter((l) => l.id.startsWith('gl-draw-poly-') && l.id.includes('poly-fill'))
      .map((l) => l.id);
    fillIds.forEach((id) => { try { map.setLayoutProperty(id, 'visibility', 'none'); } catch {} });
    map.once('idle', () => {
      let dataUrl = '';
      try { dataUrl = map.getCanvas().toDataURL('image/png'); } catch {}
      const restore = (showFeatures && showHatch) ? 'visible' : 'none';
      fillIds.forEach((id) => { try { map.setLayoutProperty(id, 'visibility', restore); } catch {} });
      if (!dataUrl) return;
      const w = window.open('', '_blank');
      if (!w) return;
      w.document.write(`<!doctype html><html><head><title>${t('mapPrintWindowTabTitle')}</title>`
        + `<style>@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}`
        + `body{margin:0;font-family:Georgia,serif;color:#20190f}`
        + `h1{font-size:16px;margin:0 0 4px}.s{font-size:11px;color:#6b5a42;margin:0 0 8px}`
        + `img{width:100%;height:auto;border:1px solid #d8cdb6;border-radius:6px}</style></head>`
        + `<body><h1>${t('mapPrintWindowHeading')}</h1>`
        + `<div class="s">${t('mapPrintWindowInstructions')}</div>`
        + `<img src="${dataUrl}" onload="setTimeout(function(){window.print();},300)"/></body></html>`);
      w.document.close();
    });
    map.triggerRepaint();
  }, [showFeatures, showHatch, t]);

  // Tell the parent when reticle drawing is active (so it can hide the mobile "Results" FAB).
  // Also broadcast globally so the Lima FAB (rendered in the root layout) can step aside.
  useEffect(() => {
    // Reticle boundary/water draw, ring edit, OR point-element drop — all put a
    // bottom-anchored action bar up, so bottom FABs (Results, + Add) must step aside.
    const active = pinDraw !== null || editPin !== null || droppingElement !== null;
    onDrawingChange?.(active);
    if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('imbewu-drawing', { detail: active }));
    // On unmount (e.g. navigating away mid-draw), tell the world drawing stopped
    // so the persistent Lima FAB (in the root layout) doesn't stay hidden forever.
    return () => {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('imbewu-drawing', { detail: false }));
    };
  }, [pinDraw, editPin, droppingElement, onDrawingChange]);

  // Reset the Cancel-confirm whenever a draw session ends
  useEffect(() => { if (!pinDraw) setCancelArmed(false); }, [pinDraw]);

  // Fade out the top instruction banner after 6 s so it doesn't block the view
  const [hintFaded, setHintFaded] = useState(false);
  const hintFadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (hintFadeTimer.current) clearTimeout(hintFadeTimer.current);
    if (pinDraw) {
      setHintFaded(false);
      hintFadeTimer.current = setTimeout(() => setHintFaded(true), 6000);
    } else {
      setHintFaded(false);
    }
    return () => { if (hintFadeTimer.current) clearTimeout(hintFadeTimer.current); };
  }, [pinDraw]);

  // Restore a shared site from the ?share=<code> URL param once the map is ready.
  // Uses the same polling approach as restoreShapes — mapRef is safe to read inside effects.
  const shareRestored = useRef(false);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('share');
    if (!code) return;
    let tries = 0;
    const iv = setInterval(() => {
      tries += 1;
      const mapInst = mapRef.current?.getMap();
      if (mapInst && (mapInst.isStyleLoaded() || tries >= 5)) {
        clearInterval(iv);
        if (shareRestored.current) return;
        shareRestored.current = true;
        loadSharedSite(code).then((data) => {
          if (!data) return;
          // ADDITIVE import under deterministic ids. v1 did draw.set(shared), replacing the farmer's
          // own shapes in the store and then (recompute → pushShapes) in the cloud. Re-opening the
          // link imports nothing twice and never resurrects an imported shape the farmer deleted.
          const imported = shapeSyncRef.current?.importShared(data.geojson, code);
          if (imported && imported.imported > 0) redrawRef.current();
          // Merge (not overwrite) the shared places/water points into localStorage — a raw
          // full-array setItem here bypassed loadPlaces()/mergeItems()/local tombstones
          // entirely, so importing a shared site could silently clobber places this device
          // added locally since its last sync, or resurrect a place it had just deleted. These
          // go through the same union-by-id/newest-updatedAt-wins/tombstone-aware merge path
          // every other write in this app uses (lib/user-sync.ts's mergeItems, via
          // lib/saved-places.ts's mergeIncomingPlaces / lib/water-points.ts's
          // mergeIncomingWaterPoints) — the shared places/water points still arrive, they just
          // can't clobber or resurrect local state that outranks them. Each helper fires its
          // own 'permamap-places-changed' / 'imbewu-water-points-changed' event.
          mergeIncomingPlaces(data.places);
          mergeIncomingWaterPoints(data.waterPoints);
          setSavedPins(loadPlaces());
          mapInst.flyTo({ center: data.mapCenter as [number, number], zoom: data.mapZoom });
          history.replaceState(null, '', window.location.pathname);
        }).catch(() => {/* silent on share-load fail */});
      } else if (tries > 50) clearInterval(iv);
    }, 200);
    return () => clearInterval(iv);
  }, []);

  const handleMouseMove = useCallback((e: MapMouseEvent) => {
    const map = mapRef.current?.getMap();
    if (!map) return;
    try {
      const elev = (map as unknown as { queryTerrainElevation: (c: [number, number]) => number | null })
        .queryTerrainElevation([e.lngLat.lng, e.lngLat.lat]);
      setHoverElevation(elev !== null ? Math.round(elev) : null);
    } catch {
      setHoverElevation(null);
    }
  }, []);

  const handleClick = useCallback((e: MapMouseEvent) => {
    setActivePin(null);
    if (pinDraw) {
      // Touch: only the ＋ button adds a corner — a map "click" also fires at the end of
      // a pan gesture, so click-to-add would scatter stray corners while panning.
      if (IS_COARSE) return;
      setDraftPoints((prev) => pushCorner(prev, e.lngLat.lng, e.lngLat.lat));
      return;
    }
    if (activeDraw || editingFeatureId || editPin) return;
    // A tap on the map ANALYSES that point (NASA/soil/topo). Editing a drawn shape is done
    // via its ✎ Edit button — NOT by tapping the map, otherwise a tap inside the boundary
    // would re-enter vertex-edit and the farmer could never analyse the inside of their land.
    onLocationSelect(e.lngLat.lat, e.lngLat.lng);
    onPlaceSelect?.(null);
  }, [onLocationSelect, onPlaceSelect, activeDraw, editingFeatureId, pinDraw, editPin]);

  // Reticle colours — shared by draw (pinDraw) and edit (editPin)
  const reticleType = pinDraw ?? editPin?.type ?? null;
  const draftColor = reticleType === 'water' ? MAP_COLOR_WATER_STROKE : '#48A864';
  const draftStroke = reticleType === 'water' ? '#7FC4F0' : '#5DCF80';
  // Project committed corners to screen pixels for the SVG preview overlay.
  // mapCenter changes on every map move → component re-renders → these recompute, staying in sync.
  // A screen-space SVG (not a GL source) works with 3D terrain on — no draping crash.
  void mapCenter;
  const map = mapRef.current?.getMap();
  const container = map?.getContainer();
  const draftScreen: [number, number][] = (pinDraw && map)
    ? draftPoints.map((p) => { const q = map.project(p as [number, number]); return [q.x, q.y]; })
    : [];
  const reticleScreen: [number, number] = container
    ? [container.clientWidth / 2, container.clientHeight / 2]
    : [0, 0];
  // Edit overlay: project the working ring to screen pixels (closed outline, terrain-safe SVG)
  const editScreen: Array<{ x: number; y: number; i: number }> = (editPin && map)
    ? editPoints.map((p, i) => { const q = map.project(p as [number, number]); return { x: q.x, y: q.y, i }; })
    : [];
  // Live area readout while editing (m² / ha)
  const editAreaHa = (editPin && editPoints.length >= 3)
    ? Math.round((turfArea({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...editPoints, editPoints[0]]] } }) / 10000) * 100) / 100
    : null;

  // Helper: get all site polygons with their IDs for per-shape edit buttons
  const getSiteFeatures = useCallback((): Array<{ id: string; areaHa: number; name?: string; category?: string; centroid: [number, number] | null; bbox: [number, number, number, number]; placeId?: string; hatchIdx: number }> => {
    const draw = drawRef.current;
    if (!draw) return [];
    const all = draw.getAll();
    return all.features
      .filter((f: GeoJSON.Feature) =>
        (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon') &&
        f.properties?.featureType !== 'water' &&
        f.id != null
      )
      .map((f: GeoJSON.Feature) => {
        const ring = (f.geometry as GeoJSON.Polygon).coordinates?.[0] ?? [];
        const n = ring.length;
        const centroid: [number, number] | null = n > 0
          ? [ring.reduce((s, c) => s + c[0], 0) / n, ring.reduce((s, c) => s + c[1], 0) / n]
          : null;
        const lons = ring.map((c) => c[0]), lats = ring.map((c) => c[1]);
        const bbox: [number, number, number, number] = n > 0
          ? [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
          : [0, 0, 0, 0];
        return {
          id: String(f.id),
          areaHa: Math.round((turfArea(f) / 10000) * 100) / 100,
          name: f.properties?.name as string | undefined,
          category: f.properties?.category as string | undefined,
          centroid, bbox,
          placeId: f.properties?.placeId as string | undefined,
          hatchIdx: (f.properties?.hatchIdx as number) ?? 0,
        };
      });
  }, []);

  // We track siteFeatures as a derived list rebuilt whenever siteStats changes
  const [siteFeatures, setSiteFeatures] = useState<Array<{ id: string; areaHa: number; name?: string; category?: string; centroid: [number, number] | null; bbox: [number, number, number, number]; placeId?: string; hatchIdx: number }>>([]);
  useEffect(() => {
    setSiteFeatures(getSiteFeatures());
  }, [siteStats, getSiteFeatures]);

  // Per-water-store list (id + capacity) so each can be edited/deleted individually
  const getWaterFeatures = useCallback((): Array<{ id: string; estVolumeKL: number; name?: string; category?: string; centroid: [number, number] | null; bbox: [number, number, number, number]; placeId?: string; hatchIdx: number }> => {
    const draw = drawRef.current;
    if (!draw) return [];
    return draw.getAll().features
      .filter((f: GeoJSON.Feature) =>
        (f.geometry.type === 'Polygon' || f.geometry.type === 'MultiPolygon') &&
        f.properties?.featureType === 'water' && f.id != null)
      .map((f: GeoJSON.Feature) => {
        const ring = (f.geometry as GeoJSON.Polygon).coordinates?.[0] ?? [];
        const n = ring.length;
        const centroid: [number, number] | null = n > 0
          ? [ring.reduce((s, c) => s + c[0], 0) / n, ring.reduce((s, c) => s + c[1], 0) / n]
          : null;
        const lons = ring.map((c) => c[0]), lats = ring.map((c) => c[1]);
        const bbox: [number, number, number, number] = n > 0
          ? [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)]
          : [0, 0, 0, 0];
        return {
          id: String(f.id), estVolumeKL: Math.round(turfArea(f) * WATER_AVG_DEPTH),
          name: f.properties?.name as string | undefined,
          category: f.properties?.category as string | undefined,
          centroid, bbox,
          placeId: f.properties?.placeId as string | undefined,
          hatchIdx: (f.properties?.hatchIdx as number) ?? 0,
        };
      });
  }, []);
  const [waterFeatures, setWaterFeatures] = useState<Array<{ id: string; estVolumeKL: number; name?: string; category?: string; centroid: [number, number] | null; bbox: [number, number, number, number]; placeId?: string; hatchIdx: number }>>([]);
  useEffect(() => { setWaterFeatures(getWaterFeatures()); }, [waterStats, getWaterFeatures]);

  // Set of place IDs that have at least one drawn feature (site or water).
  // Deliberately built from the UNSCOPED lists — it answers "does this place own
  // anything", which every place needs regardless of which one is open.
  const pinsWithFeatures = useMemo(() => new Set([
    ...siteFeatures.flatMap(sf => sf.placeId ? [sf.placeId] : []),
    ...waterFeatures.flatMap(wf => wf.placeId ? [wf.placeId] : []),
  ]), [siteFeatures, waterFeatures]);

  // What the panel LISTS: only the open place's land and water. Everything else on the
  // map — fit-bounds, the toolbar's has-anything checks, pinsWithFeatures — keeps using
  // the full lists, because those are about the account, not about the open place.
  const visibleSiteFeatures = useMemo(
    () => featuresForPlace(siteFeatures, activePlaceId),
    [siteFeatures, activePlaceId],
  );
  const visibleWaterFeatures = useMemo(
    () => featuresForPlace(waterFeatures, activePlaceId),
    [waterFeatures, activePlaceId],
  );
  // Section headers must total the rows actually on screen, or the count contradicts the
  // list. Summing the already-rounded per-row areas (rather than re-deriving from
  // geometry) is what makes header and rows agree digit for digit.
  const visibleSiteAreaHa = useMemo(
    () => Math.round(visibleSiteFeatures.reduce((sum, sf) => sum + sf.areaHa, 0) * 100) / 100,
    [visibleSiteFeatures],
  );
  const visibleWaterKL = useMemo(
    () => visibleWaterFeatures.reduce((sum, wf) => sum + wf.estVolumeKL, 0),
    [visibleWaterFeatures],
  );

  // ── Name & categorise a drawn parcel / water store (opens after drawing, and any
  // time via the row's name). Stored on the feature so it persists + shows in lists. ──
  const SHAPE_CATEGORIES: Record<'site' | 'water', string[]> = {
    site: ['Home plot', 'Vegetable garden', 'Staple crop plot', 'Field', 'Orchard', 'Grazing', 'Other'],
    // 'Dam / pond' was missing — every other water category (Roof/Swale/Contour
    // bank/Road run-off/Earthwork) got silently reclassified as a dam/pond
    // downstream anyway (lib/design-studio.ts's classifyFeature short-circuited
    // ALL water-tool shapes to 'water_body' regardless of category — fixed
    // alongside this), so there was no explicit way to say "this really is one".
    water: ['Dam / pond', 'Roof', 'Swale', 'Contour bank', 'Road run-off', 'Earthwork', 'Other'],
  };
  const [shapeNaming, setShapeNaming] = useState<{ id: string; type: 'site' | 'water' } | null>(null);
  const [shapeName, setShapeName] = useState('');
  const [shapeCategory, setShapeCategory] = useState('');
  const [shapeNamePlaceId, setShapeNamePlaceId] = useState<string | null>(null);
  const [placeShareId, setPlaceShareId] = useState<string | null>(null);
  const [placeShareStatus, setPlaceShareStatus] = useState<'idle'|'saving'|'copied'|'error'>('idle');
  const openShapeNaming = useCallback((id: string, type: 'site' | 'water', overrideName?: string, overrideCat?: string) => {
    const draw = drawRef.current;
    const f = draw?.get(id);
    setShapeName(overrideName !== undefined ? overrideName : (f?.properties?.name as string) ?? '');
    setShapeCategory(overrideCat !== undefined ? overrideCat : (f?.properties?.category as string) ?? '');
    // Default to the open place, so a farmer who types a name and saves without noticing the
    // "Link to place" chips still gets a correctly-linked parcel. The chips become a correction,
    // not the only route to one.
    setShapeNamePlaceId((f?.properties?.placeId as string) ?? activePlaceIdRef.current ?? null);
    // Basis is captured when the sheet OPENS: a concurrent remote rename that arrives while the
    // farmer is typing becomes a conflict, not a silent overwrite. During a reticle edit this binds
    // to the lifted draft (v1 lost the rename there, and its recompute deleted the shape remotely).
    propertyEditRef.current = shapeAdapterRef.current?.beginPropertyEdit(id) ?? null;
    setShapeNaming({ id, type });
  }, []);
  const confirmShapeNaming = useCallback(() => {
    if (!shapeNaming) return;
    const edit = propertyEditRef.current?.shapeId === shapeNaming.id ? propertyEditRef.current : null;
    propertyEditRef.current = null;
    // No basis means the shape is not in this account's synced view (e.g. an A→B switch closed
    // over a stale sheet). Never write a rename that cannot be saved without saying so.
    if (!edit) console.error('[shape-sync] rename not recorded: no edit basis for', shapeNaming.id);
    shapeAdapterRef.current?.commitPropertyEdit(edit, {
      name: shapeName.trim() || undefined,
      category: shapeCategory || undefined,
      placeId: shapeNamePlaceId ?? undefined,
    });
    setShapeNaming(null);
    recompute();
    setSiteFeatures(getSiteFeatures());
    setWaterFeatures(getWaterFeatures());
  }, [shapeNaming, shapeName, shapeCategory, shapeNamePlaceId, recompute, getSiteFeatures, getWaterFeatures]);

  // Delete a single drawn feature by id (one parcel / one water store)
  const deleteFeature = useCallback((featureId: string) => {
    const draw = drawRef.current;
    if (!draw) return;
    shapeAdapterRef.current?.deleteShapes([featureId], 'delete'); // tombstone with this view's base
    setEditingFeatureId((prev) => (prev === featureId ? null : prev));
    setPendingDelete(null);
    recompute();
  }, [recompute]);

  // Shape sync v2: the farmer decides every preserved conflict. A resolution changes the view
  // without a draw-store event, so repaint explicitly (redraw still defers during an edit).
  const resolveShapeConflict = useCallback((conflict: ConflictView, choice: ResolveChoice) => {
    const result = shapeSyncRef.current?.resolve(conflict.shapeId, conflict.conflictId, choice);
    if (result?.ok) redrawRef.current();
  }, []);
  // Local export of everything the controller holds (confirmed state, pending queue, the verbatim
  // v1 backup, quarantined features) — the farmer's own data, written to their own device.
  const downloadShapeRecovery = useCallback(() => {
    const json = shapeSyncRef.current?.exportRecovery();
    if (!json) return;
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `imbewu-map-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }, []);

  // Two-tap delete: first tap arms (button shows "Sure?"), second tap within 3.5s deletes.
  // Stops an accidental 🗑 from wiping a boundary the farmer spent minutes drawing.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const pendingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Cancel needs a confirm once ≥3 corners exist (so an accidental tap doesn't bin the work)
  const [cancelArmed, setCancelArmed] = useState(false);
  const requestDelete = useCallback((featureId: string) => {
    if (pendingTimer.current) clearTimeout(pendingTimer.current);
    setPendingDelete((cur) => {
      if (cur === featureId) { deleteFeature(featureId); return null; }
      pendingTimer.current = setTimeout(() => setPendingDelete(null), 3500);
      return featureId;
    });
  }, [deleteFeature]);

  // Two-tap delete for a placed site element — mirrors requestDelete/pendingDelete above,
  // scoped separately since elements live outside the mapbox-gl-draw feature store.
  const requestDeleteElement = useCallback((id: string) => {
    if (pendingElementTimer.current) clearTimeout(pendingElementTimer.current);
    setPendingDeleteElement((cur) => {
      if (cur === id) {
        if (deleteSiteElement(siteIdForElements, id)) {
          setSiteElements(loadSiteElements(siteIdForElements));
          setElementEditing((e) => (e?.id === id ? null : e));
        }
        return null;
      }
      pendingElementTimer.current = setTimeout(() => setPendingDeleteElement(null), 3500);
      return id;
    });
  }, [siteIdForElements]);

  // Opens the element sheet, seeding both the free-text fields and the
  // structured capacity/species/count fields from whatever the element
  // already has — shared by the marker tap, the drop-list edit button, and
  // the "Place here" placement flow below, so all three stay in sync.
  const openElementEditor = (el: SiteElement) => {
    setElementEditing(el);
    setElName(el.label ?? '');
    setElNote(el.note ?? '');
    setElLitres(el.litres);
    setElSpecies(el.species ?? '');
    setElCount(el.count ?? 1);
    setElTankCustomOpen(false);
    setElTreeCustomOpen(false);
  };

  // ux-14/desk-10/nav-14: no message, icon or action where the map used to just be blank. The
  // site report and crop plan are unaffected by a missing map, so point there instead of a dead
  // end — this farmer's data is not lost, only the map canvas is unavailable on this device.
  if (!mapSupported) {
    return (
      <div className="relative w-full h-full flex items-center justify-center" style={{ background: 'var(--bg-0)' }}>
        <EmptyState
          icon={MapPinOff}
          title={t('mapUnsupportedTitle')}
          message={t('mapUnsupportedMessage')}
          actions={
            <>
              <Link href="/reports" className="inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-display font-semibold" style={{ minHeight: 44, background: 'var(--color-forest-800)', color: 'var(--on-forest-800)' }}>
                {t('mapUnsupportedOpenReports')}
              </Link>
              <Link href="/design/lite" className="inline-flex items-center justify-center rounded-lg px-3.5 py-2 text-sm font-display" style={{ minHeight: 44, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                {t('mapUnsupportedOpenLiteDesign')}
              </Link>
            </>
          }
        />
      </div>
    );
  }

  return (
    <div data-map-workspace className="relative flex w-full h-full min-h-0 flex-col">
      {traceRivier && !hideGuide && !pinDraw && !editPin && !droppingElement && !editingFeatureId &&
        <section lang="en" aria-label="My boundary" style={{ background: '#193625', color: '#fffefa', display: 'flex',
          flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '9px 14px', fontSize: 14, maxHeight: '30%', overflow: 'auto' }}>
          <div style={{ flex: '1 1 190px' }}>
            <strong>{guidePlace?.name ?? 'Your own map · Rivier Uitsig area'}</strong>
            <div>{!selectedLocation || placePreviewActive ? 'Pan and zoom, then tap inside your property or open a saved pin.'
              : !guidePlace ? 'Save this point as a place before tracing.'
              : !locationData ? (loading ? 'Loading the selected site…' : 'Tap the site again to load its details.')
              : IS_COARSE ? 'Move the map under the crosshair. Add each corner, then tap Done.'
              : 'Click each corner of your boundary, then choose Done.'}</div>
          </div>
          {selectedLocation && !placePreviewActive && !guidePlace && !activePlaceId &&
            <button type="button" className="rounded-full px-4 min-h-11 font-bold" style={{ color: '#193625', background: '#f7dd93' }}
              onClick={saveCurrentPlace}>{t('savePlaceButton')}</button>}
          {guidePlace && activePlaceId === guidePlace.id && locationData && !loading &&
            designSiteIdFromLocation(guidePlace) === siteIdForElements && <>
              <button type="button" className="rounded-full px-4 min-h-11 font-bold" style={{ color: '#193625', background: '#f7dd93' }}
                onClick={() => startPinDraw('site')}>{t('drawLandBoundaryButton')}</button>
              {visibleSiteFeatures.filter(f => f.placeId === guidePlace.id).map((f,i) =>
                <button type="button" key={f.id} className="min-h-11 px-2 underline"
                  onClick={() => startReticleEdit(f.id, 'site')}>Edit {f.name || 'boundary ' + (i + 1)}</button>)}
            </>}
          <button type="button" aria-label="Hide boundary guide" className="min-h-11 min-w-11" onClick={() => setHideGuide(true)}><X size={18}/></button>
        </section>}
      {/* A separate flow row keeps status out of both the app navigation and
          the map toolbar. Long decision trays scroll without covering the map. */}
      <div data-map-sync-region role="region" aria-label="Map sync messages and decisions"
        className="min-w-0 shrink-0 overflow-y-auto overscroll-contain" style={{ maxHeight: '40%' }}
        tabIndex={!pinDraw && !editPin && shapeConflicts.length > 0 ? 0 : undefined}>
      {/* ── Shape sync v2: durability + preserved conflicts. Never silent: a change that is not yet
           safe on this device, a paused sync, or two versions of a shape are all shown here. Ordinary
           'info' (saved on this device only / waiting / syncing) is a non-blocking status line: the
           strip passes pointer events through, only the alert and the conflict tray take them. ── */}
      {!pinDraw && !editPin && (shapeConflicts.length > 0 || (shapeSyncNoticeNow && shapeSyncNoticeNow.level !== 'ok')) && (
        <div className="mx-auto w-full font-sans flex flex-col gap-2"
          style={{ maxWidth: 'min(420px, 100%)', padding: '8px 12px', boxSizing: 'border-box', pointerEvents: 'none' }}>
          {/* Pass 2: ONE pure source of wording (lib/shape-sync/controller shapeSyncNotice). It can
              never say "synced" while anything is pending, volatile, held, deferred or blocked. */}
          {shapeSyncNoticeNow && (shapeSyncNoticeNow.level === 'warn' || shapeSyncNoticeNow.level === 'error') && (
            <div role="alert" className="rounded-xl px-3 py-2 flex items-center gap-2" style={{ background: 'rgba(28,14,10,0.94)', border: `1px solid ${shapeSyncNoticeNow.level === 'error' ? 'rgba(212,110,66,0.7)' : 'rgba(212,168,83,0.7)'}`, color: '#F4E3C0', fontSize: 13, pointerEvents: 'auto' }}>
              <span className="flex-1">{shapeSyncNoticeNow.text}</span>
              {shapeSyncNoticeNow.offerBackup && (
                <button onClick={downloadShapeRecovery} className="rounded-lg px-2.5 py-1.5 font-semibold" style={{ background: 'rgba(247,242,233,0.12)', border: '1px solid rgba(234,243,226,0.25)', color: '#EAF3E2', cursor: 'pointer' }}>
                  Download backup
                </button>
              )}
            </div>
          )}
          {shapeSyncNoticeNow && shapeSyncNoticeNow.level === 'info' && (
            <div role="status" aria-live="polite" className="self-center rounded-full px-3 py-1" style={{ background: 'rgba(28,14,10,0.78)', color: '#F4E3C0', fontSize: 13 }}>
              {shapeSyncNoticeNow.text}
            </div>
          )}
          {shapeConflicts.length > 0 && (
            <div className="rounded-xl p-2" style={{ background: 'rgba(16,22,14,0.94)', border: '1px solid rgba(212,168,83,0.6)', boxShadow: '0 8px 24px rgba(0,0,0,0.45)', pointerEvents: 'auto' }}>
              <button onClick={() => setConflictsOpen((o) => !o)} className="w-full flex items-center gap-2 px-1.5 py-1 font-semibold" style={{ background: 'transparent', border: 'none', color: '#F4E3C0', fontSize: 14, cursor: 'pointer' }}>
                <AlertTriangle size={15} />
                <span className="flex-1 text-left">{shapeConflicts.length === 1 ? '1 shape needs your decision' : `${shapeConflicts.length} shapes need your decision`}</span>
                <ChevronDown size={15} style={{ transform: conflictsOpen ? 'rotate(180deg)' : 'none' }} />
              </button>
              {conflictsOpen && shapeConflicts.map((c) => {
                const name = (c.current?.properties?.name ?? c.other?.properties?.name ?? 'Unnamed shape') as string;
                const btn: React.CSSProperties = { background: 'rgba(247,242,233,0.1)', border: '1px solid rgba(234,243,226,0.22)', color: '#EAF3E2', borderRadius: 9, padding: '6px 10px', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' };
                return (
                  <div key={c.conflictId} className="mt-2 rounded-lg p-2" style={{ background: 'rgba(247,242,233,0.06)' }}>
                    <div style={{ color: '#fff', fontWeight: 700, fontSize: 13.5 }}>{name}</div>
                    <div style={{ color: 'rgba(234,243,226,0.7)', fontSize: 12.5, marginBottom: 6 }}>{SHAPE_CONFLICT_TEXT[c.kind]}</div>
                    <div className="flex flex-wrap gap-1.5">
                      <button style={btn} onClick={() => resolveShapeConflict(c, 'keep-current')}>{c.live ? 'Keep this version' : 'Keep it deleted'}</button>
                      {c.other
                        ? <button style={btn} onClick={() => resolveShapeConflict(c, 'use-branch')}>{c.live ? 'Use the other version' : 'Restore it'}</button>
                        : <button style={btn} onClick={() => resolveShapeConflict(c, 'use-branch')}>Delete it</button>}
                      {c.other && c.live && <button style={btn} onClick={() => resolveShapeConflict(c, 'keep-both')}>Keep both</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      </div>
      <div ref={mapViewportRef} data-map-viewport className="relative min-h-0 w-full flex-1">
      {offlineCanvas&&<div role="status" style={{position:'absolute',bottom:80,left:12,maxWidth:'calc(100% - 24px)',zIndex:10,padding:'8px 12px',borderRadius:10,background:'var(--bg-1)',color:'var(--text-primary)',fontSize:14,pointerEvents:'none'}}>{t('mapOfflineCanvasStatus')}</div>}
      <ReactMapGL
        ref={mapRef}
        mapboxAccessToken={TOKEN}
        initialViewState={traceRivier ? RIVIER_MAP_CAMERA : { longitude: 25, latitude: -29, zoom: 5.2 }}
        mapStyle={offlineCanvas ? OFFLINE_MAP_STYLE : `mapbox://styles/mapbox/${style}`}
        terrain={!offlineCanvas && terrain3d ? { source: 'mapbox-dem', exaggeration: 1.5 } : undefined}
        minZoom={MIN_ZOOM}
        maxZoom={MAX_ZOOM}
        dragRotate={false}
        touchPitch={false}
        onLoad={(e) => {
          onMapReady?.();
          try { e.target.touchZoomRotate.disableRotation(); } catch {}
          // iOS "Add to Home Screen" launches the map before the container has its
          // final size, leaving a blank canvas — force a couple of resizes to repaint.
          const m = e.target;
          m.resize();
          setTimeout(() => m.resize(), 250);
          setTimeout(() => m.resize(), 800);
        }}
        preserveDrawingBuffer
        onClick={handleClick}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverElevation(null)}
        onZoom={(e) => {
          if (zoomPending.current) return;
          // Same coalescing as onMove below: a pinch or scroll zoom fires this on every
          // animation frame, and pushing React state that often stutters the map on cheap
          // Android phones. `zoom` itself must stay in React state — it drives the fine-contour
          // Source swap and the +/- zoom buttons below — so coalesce the updates to 1/frame
          // instead of turning it into an imperative ref read.
          const z = e.viewState.zoom;
          zoomPending.current = true;
          requestAnimationFrame(() => { zoomPending.current = false; setZoom(z); });
        }}
        onMove={(e) => {
          if ((!pinDraw && !editPin) || movePending.current) return;
          // Defer out of render phase (react-map-gl can fire onMove mid-render) + coalesce to 1/frame.
          // Keeps the draft/edit SVG overlay reprojected as the map pans. Corners move by dragging
          // their markers directly, so nothing tracks the map centre here.
          const { longitude, latitude } = e.viewState;
          movePending.current = true;
          requestAnimationFrame(() => { movePending.current = false; setMapCenter([longitude, latitude]); });
        }}
        cursor={pinDraw ? 'grab' : !activeDraw ? (loading ? 'wait' : 'crosshair') : 'default'}
        style={{ width: '100%', height: '100%' }}
      >
        <ScaleControl position="bottom-right" maxWidth={120} unit="metric" />
        {!offlineCanvas && <Source id="mapbox-dem" {...terrainSource} />}

        {/* Hillshade relief — shades hills/valleys so slope shape & direction read at a glance */}
        {!offlineCanvas && hillshade && (
          <Source id="hillshade-dem" type="raster-dem" url="mapbox://mapbox.mapbox-terrain-dem-v1" tileSize={512} maxzoom={14}>
            <Layer id="hillshade-layer" type="hillshade"
              paint={{ 'hillshade-exaggeration': 0.55, 'hillshade-shadow-color': '#08120a', 'hillshade-highlight-color': '#eef3df', 'hillshade-accent-color': '#1a2e16' }} />
          </Source>
        )}

        {/* Esri World Imagery — alternative high-res satellite (often sharper than Maxar in rural areas).
            This used the OPEN server.arcgisonline.com endpoint from the repo's first commit. That
            endpoint is ArcGIS Online content, licensed for "personal or noncommercial use" — where
            noncommercial means the service is provided at no charge and generates no income.
            ImbewuField invoices farmers and sells paid renders, so this was a live licence breach on
            the main map, quietly, for months. It now uses the licensed ArcGIS Location Platform
            endpoint and only renders when a key is configured; without one the toggle is hidden
            entirely rather than silently drawing nothing. */}
        {!offlineCanvas && hdImagery && ARCGIS_API_KEY && (
          <Source
            id="esri-imagery"
            type="raster"
            tiles={[`${ESRI_TILE_URL}/{z}/{y}/{x}?token=${encodeURIComponent(ARCGIS_API_KEY)}`]}
            tileSize={256}
            maxzoom={ESRI_MAX_NATIVE_ZOOM}
            attribution={ESRI_ATTRIBUTION}
          >
            <Layer id="esri-imagery-layer" type="raster" paint={{ 'raster-resampling': 'linear' }} />
          </Source>
        )}

        {/* Below FINE_CONTOUR_MIN_ZOOM, or whenever the fine fetch hasn't produced data yet
            (still loading / errored / bbox too large), keep the fixed-10m Mapbox vector
            contours as the always-available fallback. */}
        {!offlineCanvas && contours && (zoom < FINE_CONTOUR_MIN_ZOOM || !fineContours) && (
          <Source id="contours" type="vector" url="mapbox://mapbox.mapbox-terrain-v2">
            {/* Casings mount FIRST — Mapbox paints in mount order, so these sit beneath. */}
            <Layer {...contourMinorCasing} />
            <Layer {...contourMajorCasing} />
            <Layer {...contourMinor} />
            <Layer {...contourMajor} />
            <Layer {...contourLabel} />
            <Layer {...contourLabelMinor} />
          </Source>
        )}

        {/* Fine (5m minor / 25m major) contours — site-scale, generated server-side from the
            terrain-RGB DEM. Swapped in above FINE_CONTOUR_MIN_ZOOM once the fetch succeeds. */}
        {contours && zoom >= FINE_CONTOUR_MIN_ZOOM && fineContours && (
          <Source id="contours-fine" type="geojson" data={fineContours}>
            <Layer {...contourFineMinorCasing} />
            <Layer {...contourFineMajorCasing} />
            <Layer {...contourFineMinor} />
            <Layer {...contourFineMajor} />
            <Layer {...contourFineLabel} />
            <Layer {...contourFineLabelMinor} />
          </Source>
        )}

        {/* ── Design-on-map overlay (READ-ONLY) — the farmer's saved Design Studio design
            drawn over the satellite. Non-interactive: not in interactiveLayerIds, so it
            never intercepts a location-select tap. react-map-gl removes the source/layers
            automatically when hidden or on unmount. ── */}
        {designLayerVisible && designOverlay && (
          <Source id="design-overlay" type="geojson" data={designOverlay.collection}>
            <Layer {...designFillLayer} />
            <Layer {...designOutlineLayer} />
            <Layer {...designLineSolidLayer} />
            <Layer {...designLineDashedLayer} />
            <Layer {...designLabelLayer} />
          </Source>
        )}

        {/* Design element markers (read-only) — emoji footprints from the saved design.
            pointer-events off so a tap falls through to the map (location select). */}
        {designLayerVisible && designOverlay && designOverlay.items.map((it) => (
          <Marker key={`design-${it.id}`} longitude={it.lng} latitude={it.lat} anchor="center">
            <div
              title={it.label}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' }}
            >
              <div className="flex items-center justify-center rounded-full"
                style={{ width: 26, height: 26, background: it.color, border: '2px solid rgba(255,255,255,0.85)', boxShadow: '0 1px 4px rgba(6,16,10,0.5)', fontSize: 13, lineHeight: 1 }}>
                <span aria-hidden="true">{it.icon}</span>
              </div>
            </div>
          </Marker>
        ))}

        {/* Water infrastructure point markers */}
        {!activeDraw && waterPoints.map((wp) => (
          <Marker key={wp.id} longitude={wp.lon} latitude={wp.lat} anchor="center">
            <button
              onClick={(e) => { e.stopPropagation(); setWaterPointNaming(wp); setWpName(wp.name); setWpCategory(wp.category); }}
              title={wp.name || wp.category || 'Water point'}
              className="flex flex-col items-center group"
              style={{ cursor: 'pointer' }}
            >
              <span className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-xs font-display font-medium whitespace-nowrap mb-0.5"
                style={{ background: 'rgba(6,16,10,0.9)', border: '1px solid rgba(91,158,212,0.5)', color: '#8FC7E8', transition: 'opacity 0.15s' }}>
                {wp.name || wp.category || 'Water point'}
              </span>
              <div className="flex items-center justify-center rounded-full"
                style={{ width: 20, height: 20, background: categoryColor(wp.category), border: '2px solid rgba(255,255,255,0.8)', boxShadow: '0 1px 4px rgba(6,16,10,0.5)' }}>
                <Droplets size={10} style={{ color: '#fff' }} />
              </div>
            </button>
          </Marker>
        ))}

        {/* Site element markers (JoJo tanks, taps, beehives, etc) */}
        {!activeDraw && siteElements.map((el) => {
          const meta = getElementMeta(el.type);
          const display = el.label || meta.label;
          return (
            <Marker key={el.id} longitude={el.lon} latitude={el.lat} anchor="center">
              <button
                onClick={(e) => { e.stopPropagation(); openElementEditor(el); }}
                title={`${display}${el.note ? ` — ${el.note}` : ''}`}
                className="flex flex-col items-center group"
                style={{ cursor: 'pointer', padding: 6 }}
              >
                <span className="opacity-0 group-hover:opacity-100 px-1.5 py-0.5 rounded text-xs font-display font-medium whitespace-nowrap mb-0.5"
                  style={{ background: 'rgba(6,16,10,0.9)', border: `1px solid ${meta.color}80`, color: meta.color, transition: 'opacity 0.15s' }}>
                  {display}{el.note ? ` — ${el.note}` : ''}
                </span>
                <div className="flex items-center justify-center rounded-full"
                  style={{ width: 28, height: 28, background: meta.color, border: '2px solid rgba(255,255,255,0.85)', boxShadow: '0 1px 4px rgba(6,16,10,0.5)', fontSize: 14, lineHeight: 1 }}>
                  <span aria-hidden="true">{meta.icon}</span>
                </div>
              </button>
            </Marker>
          );
        })}

        {/* ── "Move pin" drag bar — shown when movingPin is active ── */}
        {movingPin && (() => {
          const p = savedPins.find(pin => pin.id === movingPin);
          if (!p) return null;
          return (
            <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-3 font-sans z-[25]"
              style={{ bottom: 'calc(72px + env(safe-area-inset-bottom) + 12px)', background: 'rgba(16,22,14,0.9)', backdropFilter: 'blur(14px)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '10px 14px' }}>
              <Move size={16} style={{ color: 'rgba(234,243,226,0.55)', flexShrink: 0 }} />
              <span style={{ fontSize: 13.5, fontWeight: 700, color: '#EAF3E2' }}>
                {t('movePinBarText')} <span style={{ color: resolveColor(p) }}>{p.name}</span> {t('movePinBarSuffix')}
              </span>
              <button onClick={() => setMovingPin(null)}
                className="flex items-center justify-center active:scale-90 transition-all"
                style={{ width: 32, height: 32, borderRadius: 9, background: 'rgba(247,242,233,0.12)', border: '1px solid rgba(234,243,226,0.18)', cursor: 'pointer' }}>
                <Check size={14} style={{ color: MAP_COLOR_BOUNDARY_STROKE }} />
              </button>
            </div>
          );
        })()}

        {/* Saved-place pins — click to fly in */}
        {!activeDraw && savedPins.map((p) => (
          <Marker
            key={p.id} longitude={p.lon} latitude={p.lat} anchor="bottom"
            draggable={movingPin === p.id}
            onDragEnd={(e) => {
              updatePlacePosition(p.id, e.lngLat.lat, e.lngLat.lng);
              setSavedPins(loadPlaces());
              setMovingPin(null);
            }}
          >
            <div className="flex flex-col items-center group" style={{ transform: 'translateY(2px)' }}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (movingPin) return;
                  mapRef.current?.flyTo({ center: [p.lon, p.lat], zoom: 17, duration: 900 });
                  onLocationSelect(p.lat, p.lon);
                  onPlaceSelect?.({ name: p.name, id: p.id });
                }}
                // A label faded to opacity-0 is still a live tap target sitting directly over the
                // pin, so it is taken out of the hit test until it is actually on screen — hover
                // hands it back on desktop, where the fade is a reveal rather than a hide.
                className={`u-tap-target px-2 py-1 rounded-lg text-xs font-display font-bold whitespace-nowrap mb-1 transition-opacity ${(showPlaceLabels && !(showFeatures && pinsWithFeatures.has(p.id))) || activePin === p.id || movingPin === p.id ? 'opacity-100' : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'}`}
                // Grows UPWARDS only (~22px tall → 44px of hit area). The pin sits 4px below and
                // does a different job; the two must not fight over the same band.
                style={{ '--tap-inset': '-22px -14px 0px -14px', background: 'rgba(6,16,10,0.92)', border: `1.5px solid ${resolveColor(p)}`, color: '#fff', boxShadow: '0 2px 8px rgba(0,0,0,0.5)', cursor: 'pointer' } as React.CSSProperties}>
                {p.name}
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); if (movingPin) return; setActivePin(prev => prev === p.id ? null : p.id); }}
                className="u-tap-target"
                // …and the pin grows DOWNWARDS only, into the empty map below it (anchor="bottom").
                style={{ '--tap-inset': '0px -16px -24px -16px', cursor: 'pointer', background: 'none', border: 'none', padding: 0, display: 'flex' } as React.CSSProperties}>
                <MapPin size={activePin === p.id ? 26 : 22}
                  style={{
                    color: resolveColor(p), fill: resolveColor(p),
                    filter: activePin === p.id
                      ? `drop-shadow(0 0 6px ${resolveColor(p)}99) drop-shadow(0 1px 2px rgba(32,25,15,0.4))`
                      : movingPin === p.id
                      ? 'drop-shadow(0 0 8px rgba(255,255,255,0.5)) drop-shadow(0 1px 2px rgba(32,25,15,0.4))'
                      : 'drop-shadow(0 1px 2px rgba(32,25,15,0.4))',
                    transition: 'all 0.15s',
                  }} />
              </button>
            </div>
          </Marker>
        ))}

        {/* ── People face-photo markers ── */}
        {showPeople && (people ?? []).map(p => (
          <Marker key={p.id} latitude={p.lat} longitude={p.lon} anchor="bottom">
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
              <div style={{
                width: 40, height: 40, borderRadius: '50%', overflow: 'hidden',
                border: `2.5px solid ${ROLE_COLOR[p.role] ?? '#5C5040'}`,
                background: ROLE_COLOR[p.role] ?? '#5C5040',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              }}>
                {p.photoUrl
                  ? <img data-photo-preview src={p.photoUrl} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  : <span style={{ color: 'white', fontWeight: 700, fontSize: 15, fontFamily: 'system-ui' }}>
                      {(p.name?.[0] ?? '?').toUpperCase()}
                    </span>
                }
              </div>
              <div style={{
                background: 'rgba(20,20,20,0.78)', color: 'white',
                fontSize: 9.5, fontFamily: 'var(--font-sans)', fontWeight: 600,
                padding: '1px 5px', borderRadius: 4, whiteSpace: 'nowrap', maxWidth: 72,
                overflow: 'hidden', textOverflow: 'ellipsis',
              }}>{p.name}</div>
            </div>
          </Marker>
        ))}

        {/* ── Tap-action Popup for active place pin ── */}
        {activePin && !movingPin && (() => {
          const p = savedPins.find(pin => pin.id === activePin);
          if (!p) return null;
          return (
            <Popup
              longitude={p.lon} latitude={p.lat}
              anchor="bottom" offset={50}
              closeButton={false} closeOnClick={false}
              onClose={() => setActivePin(null)}
              style={{ padding: 0, background: 'transparent', boxShadow: 'none' }}
            >
              <div className="flex items-center font-sans" style={{ background: 'var(--bg-0)', border: '1px solid rgba(32,25,15,0.1)', borderRadius: 14, overflow: 'hidden', boxShadow: '0 6px 24px rgba(0,0,0,0.25)', whiteSpace: 'nowrap' }}>
                <button
                  onClick={() => { mapRef.current?.flyTo({ center: [p.lon, p.lat], zoom: 17, duration: 900 }); onLocationSelect(p.lat, p.lon); onPlaceSelect?.({ name: p.name, id: p.id }); setActivePin(null); }}
                  className="flex items-center gap-1.5 active:bg-stone-100 transition-colors"
                  style={{ padding: '10px 14px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: 13, fontWeight: 600 }}>
                  <LocateFixed size={14} style={{ color: 'var(--color-forest-800)' }} />{t('placePopupGoTo')}
                </button>
                <div style={{ width: 1, height: 32, background: 'rgba(32,25,15,0.08)' }} />
                <button
                  onClick={() => { startEditPlace(p); setActivePin(null); }}
                  className="flex items-center gap-1.5 active:bg-stone-100 transition-colors"
                  style={{ padding: '10px 14px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: 13, fontWeight: 600 }}>
                  <PenLine size={14} style={{ color: 'var(--color-forest-800)' }} />{t('placePopupEdit')}
                </button>
                <div style={{ width: 1, height: 32, background: 'rgba(32,25,15,0.08)' }} />
                <button
                  onClick={() => { setMovingPin(p.id); setActivePin(null); }}
                  className="flex items-center gap-1.5 active:bg-stone-100 transition-colors"
                  style={{ padding: '10px 14px', background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-primary)', fontSize: 13, fontWeight: 600 }}>
                  <Move size={14} style={{ color: 'var(--color-forest-800)' }} />{t('placePopupMove')}
                </button>
                <div style={{ width: 1, height: 32, background: 'rgba(32,25,15,0.08)' }} />
                <button
                  onClick={() => { deletePlace(p.id); setSavedPins(loadPlaces()); setActivePin(null); }}
                  className="flex items-center gap-1.5 active:bg-red-50 transition-colors"
                  style={{ padding: '10px 14px', background: 'transparent', border: 'none', cursor: 'pointer', color: MAP_COLOR_ALERT, fontSize: 13, fontWeight: 600 }}>
                  <Trash2 size={14} />{t('mapDeleteButton')}
                </button>
                <div style={{ width: 1, height: 32, background: 'rgba(32,25,15,0.08)' }} />
                <button
                  onClick={() => handleSharePlace(p)}
                  disabled={placeShareId === p.id && placeShareStatus === 'saving'}
                  className="flex items-center gap-1.5 active:bg-stone-100 transition-colors relative"
                  style={{ padding: '10px 14px', background: 'transparent', border: 'none', cursor: 'pointer', color: placeShareId === p.id && placeShareStatus === 'copied' ? '#1F4D2B' : '#20190F', fontSize: 13, fontWeight: 600 }}>
                  {placeShareId === p.id && placeShareStatus === 'saving'
                    ? <Loader2 size={14} className="animate-spin" style={{ color: 'var(--text-primary)' }} />
                    : <Share2 size={14} style={{ color: placeShareId === p.id && placeShareStatus === 'copied' ? '#1F4D2B' : '#20190F' }} />}
                  {placeShareId === p.id && placeShareStatus === 'copied' ? t('mapCopiedToast') : t('mapShareButton')}
                </button>
              </div>
            </Popup>
          );
        })()}

        {selectedLocation && !activeDraw && (
          <Marker longitude={selectedLocation.lon} latitude={selectedLocation.lat} anchor="bottom">
            <div className="relative">
              {loading && <div className="absolute -inset-3 rounded-full border-2 border-accent-green animate-ping opacity-60" />}
              <div className="w-4 h-4 rounded-full bg-red-500 border-2 border-white shadow-lg" />
            </div>
          </Marker>
        )}

        {/* Committed corner dots as native Markers — they lock to the ground and never
            drift while panning (an SVG overlay lagged a frame behind the map). */}
        {pinDraw && draftPoints.map((p, i) => (
          <Marker key={i} longitude={p[0]} latitude={p[1]} anchor="center">
            <div style={{ width: 13, height: 13, borderRadius: '50%', background: draftStroke, border: '2px solid #fff', boxShadow: '0 1px 4px rgba(0,0,0,0.55)' }} />
          </Marker>
        ))}

        {/* Custom-engine edit: big corner handles — grab and drag INSTANTLY (raw pointer
            events, no hold delay). Quick tap selects (gold ring) for the 🗑 Remove button. */}
        {editPin && editPoints.map((p, i) => (
          <Marker key={i} longitude={p[0]} latitude={p[1]} anchor="center">
            <div
              onPointerDown={(e) => onCornerPointerDown(i, e)}
              onPointerMove={onCornerPointerMove}
              onPointerUp={onCornerPointerUp}
              onPointerCancel={onCornerPointerUp}
              aria-label={`${t('editCornerLabel')} ${i + 1}`}
              style={{
                width: 40, height: 40, borderRadius: '50%', cursor: 'grab',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: draftColor, color: '#06160a',
                border: selCorner === i ? '3px solid var(--gold)' : '3px solid #fff',
                fontSize: 15, fontWeight: 800, lineHeight: 1, touchAction: 'none',
                boxShadow: selCorner === i ? '0 0 0 3px rgba(212,168,83,0.4), 0 2px 8px rgba(0,0,0,0.6)' : '0 2px 8px rgba(0,0,0,0.6)',
              }}>
              {i + 1}
            </div>
          </Marker>
        ))}
      </ReactMapGL>

      {/* ── Reticle-draw preview overlay (screen-space SVG — terrain-safe, no GL source) ── */}
      {pinDraw && (
        <svg className="absolute inset-0 pointer-events-none" width="100%" height="100%" style={{ zIndex: 7 }}>
          {draftScreen.length >= 2 && (
            <polygon
              points={[...draftScreen, reticleScreen].map(([x, y]) => `${x},${y}`).join(' ')}
              fill={draftColor} fillOpacity={0.2} stroke="none" />
          )}
          {draftScreen.length >= 1 && (
            <polyline
              points={[...draftScreen, reticleScreen].map(([x, y]) => `${x},${y}`).join(' ')}
              fill="none" stroke={draftStroke} strokeWidth={2.5} strokeDasharray="6 4" strokeLinejoin="round" />
          )}
        </svg>
      )}

      {/* ── Edit overlay: closed outline of the working ring (terrain-safe screen SVG) ── */}
      {editPin && editScreen.length >= 2 && (
        <svg className="absolute inset-0 pointer-events-none" width="100%" height="100%" style={{ zIndex: 7 }}>
          <polygon
            points={editScreen.map(({ x, y }) => `${x},${y}`).join(' ')}
            fill={draftColor} fillOpacity={0.18} stroke={draftStroke} strokeWidth={2.5} strokeLinejoin="round" />
        </svg>
      )}

      {/* ── Reticle crosshair (fixed at map centre while drawing) ── */}
      {pinDraw && (
        <div className="absolute left-1/2 top-1/2 pointer-events-none"
          style={{ transform: 'translate(-50%, -50%)', zIndex: 8 }}>
          <svg width="54" height="54" viewBox="0 0 54 54" fill="none">
            <circle cx="27" cy="27" r="20" stroke={draftStroke} strokeWidth="2" opacity="0.5" />
            <circle cx="27" cy="27" r="3.5" fill={draftStroke} stroke="#fff" strokeWidth="1.5" />
            <line x1="27" y1="2" x2="27" y2="14" stroke={draftStroke} strokeWidth="2" />
            <line x1="27" y1="40" x2="27" y2="52" stroke={draftStroke} strokeWidth="2" />
            <line x1="2" y1="27" x2="14" y2="27" stroke={draftStroke} strokeWidth="2" />
            <line x1="40" y1="27" x2="52" y2="27" stroke={draftStroke} strokeWidth="2" />
          </svg>
        </div>
      )}

      {/* ── Reticle-draw action bar (phone-first, big touch targets) ── */}
      {pinDraw && (
        <>
          {/* Top hint — fades after 6 s so it stops blocking the view */}
          <div role="status" aria-live="polite" className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-center pointer-events-none"
            style={{ top: 14, zIndex: 20, maxWidth: 'calc(100vw - 24px)',
              background: 'rgba(6,16,10,0.88)', border: `1px solid ${draftStroke}66`, backdropFilter: 'blur(8px)',
              opacity: hintFaded ? 0 : 1, transition: 'opacity 1s' }}>
            <span className="font-display" style={{ fontSize: 12, color: draftStroke }}>
              {draftPoints.length === 0
                ? t(pinDraw === 'water' ? 'pinDrawHintStartWater' : 'pinDrawHintStart')
                : draftPoints.length < 3
                ? `${draftPoints.length} ${draftPoints.length === 1 ? t('pinDrawHintOneCorner') : t('pinDrawHintTwoCorners')}`
                : `${draftPoints.length} ${t('pinDrawHintReady')}`}
            </span>
          </div>

          {/* GPS error (e.g. permission denied) */}
          {gpsError && (
            <div className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-center pointer-events-none"
              style={{ top: 56, zIndex: 20, maxWidth: 'calc(100vw - 24px)',
                background: 'rgba(28,14,10,0.92)', border: '1px solid rgba(212,110,66,0.6)', backdropFilter: 'blur(8px)' }}>
              <span className="text-xs font-sans" style={{ color: 'var(--orange)' }}>{gpsError}</span>
            </div>
          )}

          {/* Bottom controls — FIXED to the visible viewport (iOS Safari 100vh extends
              below the toolbar, so an absolute bottom bar lands off-screen). */}
          <div className="fixed left-1/2 -translate-x-1/2 flex items-stretch gap-1.5"
            style={{ bottom: 'calc(78px + env(safe-area-inset-bottom))', zIndex: 45, width: 'min(440px, calc(100vw - 20px))' }}>
            <button
              onClick={() => {
                if (draftPoints.length >= 3 && !cancelArmed) { setCancelArmed(true); setTimeout(() => setCancelArmed(false), 3000); return; }
                cancelPinDraw();
              }}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={cancelArmed
                ? { flex: '0 1 52px', minWidth: 0, padding: '9px 0', background: 'rgba(212,110,66,0.95)', border: '1.5px solid rgba(212,110,66,0.9)', color: '#fff' }
                : { flex: '0 1 52px', minWidth: 0, padding: '9px 0', background: 'rgba(28,14,10,0.94)', border: '1.5px solid rgba(212,110,66,0.85)', color: 'var(--orange)' }}>
              <X size={17} />
              <span style={{ fontSize: 12.5, marginTop: 3 }}>{cancelArmed ? t('mapDrawDiscard') : t('drawCancelButton')}</span>
            </button>

            <button onClick={undoPin} disabled={draftPoints.length === 0}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={{ flex: '0 1 44px', minWidth: 0, padding: '9px 0', opacity: draftPoints.length === 0 ? 0.45 : 1,
                background: 'rgba(10,18,12,0.94)', border: '1.5px solid rgba(58,104,48,0.7)', color: 'var(--text-secondary)' }}>
              <span style={{ fontSize: 16, lineHeight: 1 }}>↶</span>
              <span style={{ fontSize: 12.5, marginTop: 3 }}>{t('drawUndoButton')}</span>
            </button>

            {/* Walk it with GPS — drop a corner at the farmer's actual position */}
            <button onClick={addPinFromGPS} disabled={gpsAdding}
              title={t('mapGpsDrawTitle')}
              className="flex flex-col items-center justify-center rounded-2xl font-sans transition-all active:scale-95"
              style={{ flex: '0 1 44px', minWidth: 0, padding: '9px 0', cursor: gpsAdding ? 'wait' : 'pointer',
                background: 'rgba(10,18,12,0.94)', border: '1.5px solid rgba(168,216,138,0.6)', color: MAP_COLOR_BOUNDARY_FILL }}>
              {gpsAdding ? <Loader2 size={17} className="animate-spin" /> : <LocateFixed size={17} />}
              <span style={{ fontSize: 12, marginTop: 3, fontWeight: 600 }}>GPS</span>
            </button>

            {/* Primary: drop a corner under the crosshair. Label ellipsizes (never spills
                onto Finish) on very narrow phones; full text shows from ~360px up. */}
            <button onClick={addPin}
              className="flex items-center justify-center gap-1.5 rounded-2xl font-display font-bold transition-all active:scale-95"
              style={{ flex: '1 1 0%', minWidth: 0, overflow: 'hidden', padding: '13px 8px', background: draftColor, color: '#06160a',
                boxShadow: `0 6px 20px ${draftColor}66`, fontSize: 13 }}>
              <Plus size={20} strokeWidth={2.4} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('drawAddCornerButton')}</span>
            </button>

            <button onClick={finishPinDraw} disabled={draftPoints.length < 3}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={{ flex: '0 1 56px', minWidth: 0, padding: '9px 0', opacity: draftPoints.length < 3 ? 0.5 : 1,
                background: draftPoints.length < 3 ? 'rgba(22,37,20,0.7)' : '#1F4D2B',
                border: '1.5px solid rgba(31,77,43,0.6)', color: draftPoints.length < 3 ? 'rgba(232,240,230,0.4)' : 'var(--on-forest)' }}>
              <Check size={17} />
              <span style={{ fontSize: 12, marginTop: 3 }}>{t('drawFinishButton')}</span>
            </button>
          </div>
        </>
      )}

      {/* ── Water point drop mode: crosshair + Place here ── */}
      {droppingWaterPoint && (
        <>
          {/* Top hint */}
          <div role="status" aria-live="polite" className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-center pointer-events-none"
            style={{ top: 14, zIndex: 20, maxWidth: 'calc(100vw - 24px)',
              background: 'rgba(6,16,10,0.88)', border: '1px solid rgba(35,94,134,0.5)', backdropFilter: 'blur(8px)' }}>
            <span className="font-display" style={{ fontSize: 12, color: '#8FC7E8' }}>
              {t('waterDropHint')}
            </span>
          </div>
          {/* Blue crosshair */}
          <div className="absolute left-1/2 top-1/2 pointer-events-none"
            style={{ transform: 'translate(-50%, -50%)', zIndex: 8 }}>
            <svg width="54" height="54" viewBox="0 0 54 54" fill="none">
              <circle cx="27" cy="27" r="20" stroke={MAP_COLOR_WATER_STROKE} strokeWidth="2" opacity="0.5" />
              <circle cx="27" cy="27" r="3.5" fill={MAP_COLOR_WATER_STROKE} stroke="#fff" strokeWidth="1.5" />
              <line x1="27" y1="2" x2="27" y2="14" stroke={MAP_COLOR_WATER_STROKE} strokeWidth="2" />
              <line x1="27" y1="40" x2="27" y2="52" stroke={MAP_COLOR_WATER_STROKE} strokeWidth="2" />
              <line x1="2" y1="27" x2="14" y2="27" stroke={MAP_COLOR_WATER_STROKE} strokeWidth="2" />
              <line x1="40" y1="27" x2="52" y2="27" stroke={MAP_COLOR_WATER_STROKE} strokeWidth="2" />
            </svg>
          </div>
          {/* Action bar */}
          <div className="absolute left-0 right-0 flex gap-2 px-3"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom) + 12px)', zIndex: 30 }}>
            <button onClick={() => setDroppingWaterPoint(false)}
              className="flex items-center justify-center gap-1.5 font-sans font-semibold"
              style={{ flex: '0 0 auto', minWidth: 72, padding: '10px 14px', borderRadius: 13, background: 'rgba(6,16,10,0.88)', border: '1px solid rgba(234,243,226,0.16)', color: '#EAF3E2', fontSize: 14, cursor: 'pointer' }}>
              <X size={15} />Cancel
            </button>
            <button onClick={() => {
              if (!allowMapEvidence()) return;
              const map = mapRef.current?.getMap();
              if (!map) return;
              const center = map.getCenter();
              const newPoint: WaterPoint = {
                id: generateWaterPointId(),
                name: '',
                category: '',
                lat: center.lat,
                lon: center.lng,
                createdAt: new Date().toISOString(),
              };
              saveWaterPoint(newPoint);
              setDroppingWaterPoint(false);
              setWaterPointNaming(newPoint);
              setWpName('');
              setWpCategory('');
            }}
              className="flex-1 flex items-center justify-center gap-2 font-sans font-bold"
              style={{ height: 48, borderRadius: 13, background: '#235E86', border: 'none', color: '#fff', fontSize: 15, cursor: 'pointer' }}>
              <MapPin size={17} />{t('waterDropPlaceButton')}
            </button>
          </div>
        </>
      )}

      {/* ── Site element drop mode: crosshair + Place here (mirrors water point drop mode exactly) ── */}
      {droppingElement && (
        <>
          {/* Top hint */}
          <div className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-center pointer-events-none"
            style={{ top: 14, zIndex: 20, maxWidth: 'calc(100vw - 24px)',
              background: 'rgba(6,16,10,0.88)', border: `1px solid ${getElementMeta(droppingElement).color}80`, backdropFilter: 'blur(8px)' }}>
            <span className="font-display" style={{ fontSize: 12, color: getElementMeta(droppingElement).color }}>
              {t('waterDropHint')}
            </span>
          </div>
          {/* Crosshair, tinted to the element's accent colour */}
          <div className="absolute left-1/2 top-1/2 pointer-events-none"
            style={{ transform: 'translate(-50%, -50%)', zIndex: 8 }}>
            <svg width="54" height="54" viewBox="0 0 54 54" fill="none">
              <circle cx="27" cy="27" r="20" stroke={getElementMeta(droppingElement).color} strokeWidth="2" opacity="0.5" />
              <circle cx="27" cy="27" r="3.5" fill={getElementMeta(droppingElement).color} stroke="#fff" strokeWidth="1.5" />
              <line x1="27" y1="2" x2="27" y2="14" stroke={getElementMeta(droppingElement).color} strokeWidth="2" />
              <line x1="27" y1="40" x2="27" y2="52" stroke={getElementMeta(droppingElement).color} strokeWidth="2" />
              <line x1="2" y1="27" x2="14" y2="27" stroke={getElementMeta(droppingElement).color} strokeWidth="2" />
              <line x1="40" y1="27" x2="52" y2="27" stroke={getElementMeta(droppingElement).color} strokeWidth="2" />
            </svg>
          </div>
          {/* Action bar */}
          <div className="absolute left-0 right-0 flex gap-2 px-3"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom) + 12px)', zIndex: 30 }}>
            <button onClick={() => setDroppingElement(null)}
              className="flex items-center justify-center gap-1.5 font-sans font-semibold"
              style={{ flex: '0 0 auto', minWidth: 72, padding: '10px 14px', borderRadius: 13, background: 'rgba(6,16,10,0.88)', border: '1px solid rgba(234,243,226,0.16)', color: '#EAF3E2', fontSize: 14, cursor: 'pointer' }}>
              <X size={15} />Cancel
            </button>
            <button onClick={() => {
              if (!allowMapEvidence()) return;
              const map = mapRef.current?.getMap();
              if (!map || !droppingElement) return;
              const center = map.getCenter();
              const newElement: SiteElement = {
                id: generateId(),
                type: droppingElement,
                lat: center.lat,
                lon: center.lng,
                createdAt: new Date().toISOString(),
              };
              const saved = saveSiteElement(siteIdForElements, newElement);
              if (!saved) return;
              setSiteElements(loadSiteElements(siteIdForElements));
              setDroppingElement(null);
              setElementEditing(saved);
              setElName('');
              setElNote('');
              setElLitres(droppingElement === 'jojo_tank' ? 5000 : undefined);
              setElSpecies('');
              setElCount(1);
              setElTankCustomOpen(false);
              setElTreeCustomOpen(false);
            }}
              className="flex-1 flex items-center justify-center gap-2 font-sans font-bold"
              style={{ height: 48, borderRadius: 13, background: getElementMeta(droppingElement).color, border: 'none', color: '#fff', fontSize: 15, cursor: 'pointer' }}>
              <MapPin size={17} />{t('waterDropPlaceButton')}
            </button>
          </div>
        </>
      )}

      {/* ── Custom-engine EDIT action bar (press & drag the corners) ── */}
      {editPin && (
        <>
          {/* Top hint */}
          <div role="status" aria-live="polite" className="absolute left-1/2 -translate-x-1/2 px-4 py-2 rounded-full text-center pointer-events-none"
            style={{ top: 14, zIndex: 20, maxWidth: 'calc(100vw - 24px)',
              background: 'rgba(6,16,10,0.88)', border: `1px solid ${draftStroke}66`, backdropFilter: 'blur(8px)' }}>
            <span className="font-display" style={{ fontSize: 12, color: draftStroke }}>
              {selCorner == null
                ? `${t('editHintDrag')}${editAreaHa != null ? ` · ${editAreaHa} ha` : ''}`
                : `${t('editCornerLabel')} ${selCorner + 1} ${t('editHintCornerSelected')} · ${editAreaHa ?? ''} ha`}
            </span>
          </div>

          <div className="fixed left-1/2 -translate-x-1/2 flex items-stretch gap-1.5"
            style={{ bottom: 'calc(78px + env(safe-area-inset-bottom))', zIndex: 45, width: 'min(480px, calc(100vw - 20px))' }}>
            <button onClick={cancelReticleEdit}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={{ flex: '0 1 50px', minWidth: 0, padding: '9px 0', background: 'rgba(212,110,66,0.16)', border: '1px solid rgba(212,110,66,0.5)', color: 'var(--orange)' }}>
              <X size={17} />
              <span style={{ fontSize: 11, marginTop: 3 }}>{t('drawCancelButton')}</span>
            </button>
            <button onClick={removeEditCorner} disabled={selCorner == null || editPoints.length <= 3}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={{ flex: '0 1 50px', minWidth: 0, padding: '9px 0', opacity: (selCorner == null || editPoints.length <= 3) ? 0.4 : 1,
                background: 'rgba(212,110,66,0.16)', border: '1px solid rgba(212,110,66,0.5)', color: 'var(--orange)' }}>
              <Trash2 size={15} />
              <span style={{ fontSize: 11, marginTop: 3 }}>{t('editRemoveCornerButton')}</span>
            </button>
            <button onClick={() => openShapeNaming(editPin.id, editPin.type, editNameRef.current?.name, editNameRef.current?.category)}
              className="flex flex-col items-center justify-center rounded-2xl font-display transition-all active:scale-95"
              style={{ flex: '0 1 50px', minWidth: 0, padding: '9px 0', background: 'rgba(22,37,20,0.85)', border: `1px solid ${draftStroke}66`, color: draftStroke }}>
              <PenLine size={15} />
              <span style={{ fontSize: 11, marginTop: 3 }}>{t('nativeEditRenameButton')}</span>
            </button>
            <button onClick={addEditCorner}
              className="flex items-center justify-center gap-1 rounded-2xl font-display font-bold transition-all active:scale-95"
              style={{ flex: '1 1 0%', minWidth: 0, overflow: 'hidden', padding: '10px 6px', background: 'rgba(22,37,20,0.85)', border: `1px solid ${draftStroke}99`, color: draftStroke, fontSize: 12 }}>
              <span style={{ fontSize: 16, lineHeight: 1, flexShrink: 0 }}>＋</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t('editAddCornerButton')}</span>
            </button>
            <button onClick={finishReticleEdit}
              className="flex flex-col items-center justify-center rounded-2xl font-display font-bold transition-all active:scale-95"
              style={{ flex: '0 1 50px', minWidth: 0, padding: '9px 0', background: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.6)', color: 'var(--on-forest-800)' }}>
              <Check size={17} />
              <span style={{ fontSize: 11, marginTop: 3 }}>{t('editDoneButton')}</span>
            </button>
          </div>
        </>
      )}

      {/* ── Unified toolbar ────────────────────── */}
      {/*
        On mobile: constrained to screen width minus a small right margin so the
        zoom slider (right:12px, width ~36px) doesn't overlap. We cap at calc(100vw - 56px).
        On desktop: max-width 380px keeps the original appearance.
        Hidden entirely while drawing/editing so it can't overlap the instruction
        banner or crowd the map — the bottom action bar is all you need then.
      */}
      {/* Guided pin instruction bar (onboarding) — replaces the Tools pill for a novice:
          one instruction + Search / Use-my-location. Self-retires when a pin is dropped
          (parent passes `guided && !selected`). */}
      {guided && toolbarMin && !pinDraw && !editPin && !activeDraw && (
        <div
          className="absolute font-sans"
          style={{
            top: 12, left: 12, right: 12, zIndex: 10,
            background: 'rgba(22,30,18,0.86)', border: '1px solid rgba(234,243,226,0.12)',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 8px 24px -10px rgba(0,0,0,0.5)', borderRadius: 14, padding: '12px 14px',
          }}
        >
          <div className="flex items-start gap-2.5" style={{ marginBottom: 10 }}>
            <span className="flex items-center justify-center flex-shrink-0" style={{ width: 26, height: 26, borderRadius: 8, background: '#1F4D2B', color: MAP_COLOR_BOUNDARY_FILL }}>
              <Sprout size={15} strokeWidth={1.7} />
            </span>
            <span style={{ color: 'var(--on-forest)', fontSize: 14.5, fontWeight: 600, lineHeight: 1.35, flex: 1, minWidth: 0 }}>{t('guidedBarSearch')}</span>
            <SpeakButton text={t('guidedBarSearch')} color="var(--on-forest)" />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => {
                setToolbarMin(false);
                requestAnimationFrame(() => (document.querySelector('.map-search-input') as HTMLInputElement | null)?.focus());
              }}
              className="flex-1 flex items-center justify-center gap-1.5 active:scale-95"
              style={{ minHeight: 44, borderRadius: 11, border: '1px solid rgba(234,243,226,0.18)', background: 'rgba(234,243,226,0.10)', color: 'var(--on-forest)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
            >
              <Search size={16} /> {t('searchPlaceholder')}
            </button>
            <button
              onClick={goToMyLocation}
              className="flex-1 flex items-center justify-center gap-1.5 active:scale-95"
              style={{ minHeight: 44, borderRadius: 11, border: '1px solid rgba(234,243,226,0.18)', background: 'rgba(234,243,226,0.10)', color: 'var(--on-forest)', fontSize: 13.5, fontWeight: 600, cursor: 'pointer' }}
            >
              <LocateFixed size={16} /> {t('guidedBarLocate')}
            </button>
          </div>
        </div>
      )}

      {!pinDraw && !editPin && !activeDraw && toolbarMin && !guided && (
        <button
          onClick={openPanel}
          aria-label={t('mapShowTools')}
          className="absolute top-3 left-3 flex items-center font-sans transition-all active:scale-95"
          style={{
            zIndex: 10, height: 48, padding: '0 16px', gap: 9, borderRadius: 14,
            background: 'rgba(22,30,18,0.86)', border: '1px solid rgba(234,243,226,0.12)',
            backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
            boxShadow: '0 8px 24px -10px rgba(0,0,0,0.5)',
            color: 'var(--on-forest)', fontSize: 14.5, fontWeight: 600,
          }}
        >
          <span className="flex items-center justify-center" style={{ width: 26, height: 26, borderRadius: 8, background: '#1F4D2B', color: MAP_COLOR_BOUNDARY_FILL }}><Sprout size={15} strokeWidth={1.7} /></span>
          {t('toolbarMinButton')}
        </button>
      )}

      {!pinDraw && !editPin && !activeDraw && !toolbarMin && (
      <div
        className="absolute top-3 left-3 flex flex-col gap-2.5 rounded-2xl"
        style={{
          zIndex: 10,
          background: 'rgba(22,30,18,0.86)',
          border: '1px solid rgba(234,243,226,0.12)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          boxShadow: '0 18px 50px -16px rgba(0,0,0,0.6)',
          maxWidth: 'min(340px, calc(100vw - 60px))',
          width: '100%',
          padding: 16,
          boxSizing: 'border-box',
          // Never taller than the map — scroll inside the panel so nothing spills off-screen.
          maxHeight: 'calc(100% - 24px)',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
        }}
      >
        {/* Header — brand + collapse */}
        <div className="flex items-center justify-between" style={{ marginBottom: 2 }}>
          <div className="flex items-center gap-2.5">
            <div className="flex items-center justify-center" style={{ width: 30, height: 30, borderRadius: 9, background: '#1F4D2B', color: MAP_COLOR_BOUNDARY_FILL }}>
              <Sprout size={17} strokeWidth={1.7} />
            </div>
            <span className="font-display" style={{ fontWeight: 600, fontSize: 17, color: 'var(--on-forest)' }}>{t('toolbarHeader')}</span>
          </div>
          <div className="flex items-center gap-1.5">
            {/* Share this site — saves draw + places + water, copies URL */}
            <button
              onClick={handleShare}
              disabled={shareState === 'saving'}
              title={t('shareButtonTitle')}
              aria-label={t('shareButtonTitle')}
              className="flex items-center justify-center flex-shrink-0 relative transition-all active:scale-90"
              style={{
                width: 38, height: 38, borderRadius: 11,
                background: 'rgba(247,242,233,0.08)',
                border: '1px solid rgba(234,243,226,0.16)',
                cursor: shareState === 'saving' ? 'default' : 'pointer',
              }}
            >
              {shareState === 'saving'
                ? <Loader2 size={15} className="animate-spin" style={{ color: 'rgba(234,243,226,0.55)' }} />
                : <Share2 size={15} style={{ color: shareState === 'copied' ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.55)' }} />}
              {shareState === 'copied' && (
                <span className="absolute pointer-events-none font-sans font-bold whitespace-nowrap"
                  style={{
                    top: 44, right: 0,
                    background: 'var(--bg-0)', color: 'var(--text-primary)',
                    fontSize: 12, borderRadius: 8, padding: '5px 10px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.35)', zIndex: 20,
                  }}>
                  {t('shareCopiedToast')}
                </span>
              )}
              {shareState === 'error' && (
                <span className="absolute pointer-events-none font-sans font-bold whitespace-nowrap"
                  style={{
                    top: 44, right: 0,
                    background: 'var(--bg-0)', color: MAP_COLOR_ALERT,
                    fontSize: 12, borderRadius: 8, padding: '5px 10px',
                    boxShadow: '0 4px 12px rgba(0,0,0,0.35)', zIndex: 20,
                  }}>
                  {t('shareFailedToast')}
                </span>
              )}
            </button>
            {/* Lima quick-guide — reopen the coach-marks any time */}
            <button
              onClick={() => setGuideOpen(true)}
              aria-label={t('mapGuideButton')}
              title={t('mapGuideTitle')}
              className="flex items-center justify-center rounded-full transition-all active:scale-95 u-tap-target"
              style={{ width: 26, height: 26, background: 'rgba(168,216,138,0.14)', border: '1px solid rgba(168,216,138,0.3)', color: MAP_COLOR_BOUNDARY_FILL, cursor: 'pointer', '--tap-inset': '-9px' } as React.CSSProperties}
            >
              <HelpCircle size={15} strokeWidth={1.9} />
            </button>
            <button
              onClick={() => setToolbarMin(true)}
              aria-label={t('mapHideTools')}
              className="flex items-center gap-1 transition-all active:scale-95"
              style={{ background: 'transparent', border: 'none', color: 'rgba(234,243,226,0.55)', fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: 'var(--font-sans)' }}
            >
              {t('toolbarHideButton')} <ChevronUp size={14} />
            </button>
          </div>
        </div>

        {/* Search row */}
        <div className="relative">
        <label lang="en" className="flex items-center gap-2 font-sans" style={{ minHeight: 44, marginBottom: 6, color: '#EAF3E2', fontSize: 14 }}>
          Search area
          <select aria-label="Place search area" value={searchArea}
            onChange={e => chooseSearchArea(e.target.value as PlaceSearchArea)}
            style={{ flex: 1, minWidth: 0, minHeight: 44, padding: '8px', borderRadius: 9,
              border: '1px solid rgba(234,243,226,0.3)', background: '#12311f', color: '#EAF3E2', fontSize: 14 }}>
            <option value="south-africa">South Africa</option>
            <option value="worldwide">Worldwide</option>
          </select>
        </label>
        <form onSubmit={(e) => { e.preventDefault(); setSuggestions([]); handleSearch(searchQuery); }}
          className="flex items-center gap-2.5"
          style={{ height: 50, padding: '0 8px 0 15px', borderRadius: 13,
            background: 'rgba(247,242,233,0.1)',
            border: `1px solid ${searchError ? 'rgba(212,110,66,0.7)' : 'rgba(234,243,226,0.16)'}` }}>
          <Search size={19} style={{ color: 'rgba(234,243,226,0.55)', flexShrink: 0 }} strokeWidth={2} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => { const v = e.target.value; ++searchEpoch.current; cancelPlaceLookup(); setWorldwideResults([]); setSearchQuery(v); setSearchError(''); setSearchResult(''); setShowRecents(false); fetchSuggestions(v); }}
            onFocus={() => { if (searchArea === 'south-africa' && !searchQuery.trim() && recents.length) setShowRecents(true); }}
            onBlur={() => setTimeout(() => { cancelPlaceSuggestions(); setShowRecents(false); }, 150)}
            placeholder={t('searchPlaceholder')}
            className="map-search-input flex-1 font-sans outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] min-w-0"
            style={{ background: 'transparent', border: 'none', color: '#e8f0e6', fontSize: 15 }}
          />
          <button
            type="submit"
            disabled={searching || !searchQuery.trim()}
            aria-label={t('mapSearchButton')}
            className="flex items-center justify-center transition-all flex-shrink-0 active:scale-95"
            style={{ width: 34, height: 34, borderRadius: 9, border: 'none',
              background: searching || !searchQuery.trim() ? 'rgba(46,107,58,0.5)' : '#2E6B3A',
              color: '#fff', cursor: searchQuery.trim() ? 'pointer' : 'default' }}
          >
            {searching ? <Loader2 size={16} className="animate-spin" /> : <CornerDownLeft size={17} strokeWidth={2.2} />}
          </button>
        </form>
        {/* Autofill dropdown */}
        {suggestions.length > 0 && (
          <div className="absolute left-0 right-0 rounded-lg overflow-hidden z-50"
            style={{ top: 'calc(100% + 4px)', background: 'rgba(6,16,10,0.97)', border: '1px solid rgba(58,104,48,0.6)', boxShadow: '0 8px 28px rgba(0,0,0,0.55)' }}>
            {suggestions.map((s, i) => (
              <button key={i}
                onMouseDown={(e) => { e.preventDefault(); selectSuggestion(s); }}
                className="flex items-start gap-2 w-full text-left transition-all"
                style={{ padding: '12px', borderBottom: i < suggestions.length - 1 ? '1px solid rgba(58,104,48,0.25)' : 'none',
                  background: 'transparent', color: '#dce8da', fontSize: 16, lineHeight: 1.3 }}>
                <MapPin size={14} style={{ opacity: 0.6, flexShrink: 0 }} />
                <span style={{ minWidth: 0 }}>{s.name}</span>
              </button>
            ))}
          </div>
        )}
        {/* Recent searches — shown when the empty search box is focused */}
        {searchArea === 'south-africa' && showRecents && suggestions.length === 0 && recents.length > 0 && (
          <div className="absolute left-0 right-0 rounded-lg overflow-hidden z-50"
            style={{ top: 'calc(100% + 4px)', background: 'rgba(6,16,10,0.97)', border: '1px solid rgba(58,104,48,0.6)', boxShadow: '0 8px 28px rgba(0,0,0,0.55)' }}>
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'rgba(232,240,230,0.55)', fontFamily: 'var(--font-sans)', textTransform: 'uppercase', letterSpacing: '0.06em', borderBottom: '1px solid rgba(58,104,48,0.25)' }}>{t('recentSearchesHeader')}</div>
            {recents.map((r, i) => (
              <button key={i}
                onMouseDown={(e) => { e.preventDefault(); selectSuggestion(r); }}
                className="flex items-center gap-2 w-full text-left transition-all"
                style={{ padding: '12px', borderBottom: i < recents.length - 1 ? '1px solid rgba(58,104,48,0.25)' : 'none',
                  background: 'transparent', color: '#dce8da', fontSize: 16, lineHeight: 1.3 }}>
                <MapPin size={13} style={{ opacity: 0.5, flexShrink: 0 }} />
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
              </button>
            ))}
          </div>
        )}
        </div>
        {(searchArea === 'worldwide' || placePreviewActive) && <div lang="en" className="font-sans" style={{ color: '#EAF3E2', fontSize: 12, lineHeight: 1.4 }}>
          <p>Search for a place, view the area, then tap your exact farm location. Confirm the site country separately.</p>
          {worldwideResults.length > 0 && <section aria-label="Worldwide place results" style={{ maxHeight: 184, overflowY: 'auto', marginTop: 8 }}>
            {worldwideResults.map((place, i) => <button key={i} type="button" onClick={() => selectSuggestion(place)}
              style={{ display: 'block', width: '100%', minHeight: 44, padding: 10, textAlign: 'left',
                background: 'rgba(247,242,233,0.1)', color: '#EAF3E2', border: '1px solid rgba(234,243,226,0.16)', fontSize: 14 }}>
              View area: {place.name}
            </button>)}
          </section>}
        </div>}
        {searchError && <p lang={searchArea === 'worldwide' ? 'en' : undefined} className="text-xs font-sans" style={{ color: 'var(--orange)', marginTop: -4 }}>{searchError}</p>}
        {searchResult && <p className="text-xs font-sans truncate" style={{ color: 'var(--teal)', marginTop: -4 }}>↳ {searchResult}</p>}

        {/* Layers expander — keeps the rarely-changed map-view toggles tucked away
            so the toolbar isn't a wall of tiny buttons on a phone. */}
        <button onClick={() => setLayersOpen((o) => !o)}
          className="flex items-center justify-between font-sans transition-all"
          style={{ background: 'rgba(247,242,233,0.1)', border: '1px solid rgba(234,243,226,0.16)',
            borderRadius: 13, color: '#EAF3E2', height: 48, fontSize: 14.5, fontWeight: 600, padding: '0 15px' }}>
          <span className="flex items-center gap-2.5 min-w-0">
            <Layers size={19} strokeWidth={1.8} style={{ color: MAP_COLOR_BOUNDARY_FILL, flexShrink: 0 }} />
            {/* Collapsed: summarise the active layers (e.g. "Satellite · Contours") */}
            <span className="truncate">{layersOpen ? t('layersButtonOpen') : [
              style === 'satellite-streets-v12' ? t('layerToggleSatellite') : t('layerToggleTopo'),
              hdImagery ? t('layerToggleHD') : null, contours ? t('layerToggleContours') : null,
              hillshade ? t('layerToggleRelief') : null, terrain3d ? t('layerToggle3D') : null,
            ].filter(Boolean).join(' · ')}</span>
          </span>
          <ChevronDown size={16} style={{ color: 'rgba(234,243,226,0.6)', flexShrink: 0, transition: 'transform 0.2s', transform: layersOpen ? 'rotate(180deg)' : 'none' }} />
        </button>

        {layersOpen && (() => {
          // One consistent chip treatment for every layer toggle — green when on,
          // calm paper-tint when off (replaces the old clashing teal/ochre/blue).
          const chip = (on: boolean): React.CSSProperties => ({
            ...(on
              ? { background: 'rgba(168,216,138,0.32)', border: '1.5px solid rgba(168,216,138,0.7)', color: MAP_COLOR_BOUNDARY_FILL }
              : { background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: '#EAF3E2' }),
            borderRadius: 9, height: 40, padding: '0 13px', fontSize: 13, fontWeight: 600,
            display: 'inline-flex', alignItems: 'center', gap: 6,
          });
          return (
          <div className="flex gap-1.5 flex-wrap font-sans">
            {!simple && <button onClick={()=>setCanvasOnly(!canvasOnly)} className="transition-all" style={chip(offlineCanvas)}>{t('mapOfflineCanvas')}</button>}
            {(['satellite-streets-v12', 'outdoors-v12'] as const).map((s, i) => (
              <button key={s} onClick={() => {setCanvasOnly(false);setStyle(s);}} className="transition-all" style={chip(style === s)}>
                {style === s && <Check size={13} strokeWidth={2.4} />}{[t('layerToggleSatellite'), t('layerToggleTopo')][i]}
              </button>
            ))}
            {/* Hidden without a key: the layer cannot draw, and a toggle that visibly does nothing
                is worse than no toggle. See the Source below for why the key is required. */}
            {!simple && ARCGIS_API_KEY && (
              <button onClick={() => setHdImagery(!hdImagery)}
                title={t('mapLayerHDTitle')}
                className="transition-all" style={chip(hdImagery)}>
                {hdImagery && <Check size={13} strokeWidth={2.4} />}{t('layerToggleHD')}
              </button>
            )}
            {!simple && (
            <button onClick={() => setContours(!contours)} className="transition-all" style={chip(contours)}>
              {contours && <Check size={13} strokeWidth={2.4} />}{t('layerToggleContours')}
            </button>
            )}
            {!simple && (
            <button onClick={() => setHillshade(!hillshade)}
              title={t('mapLayerReliefTitle')}
              className="transition-all" style={chip(hillshade)}>
              <Mountain size={13} strokeWidth={1.9} />{t('layerToggleRelief')}
            </button>
            )}
            {!simple && (
            <button
              onClick={() => {
                const next = !terrain3d;
                setTerrain3d(next);
                if (!next) {
                  setShow3dWarning(false);
                  mapRef.current?.easeTo({ pitch: 0, bearing: 0, duration: 400 });
                } else {
                  setShow3dWarning(true);
                  setTimeout(() => setShow3dWarning(false), 7000);
                }
              }}
              title={terrain3d ? '3D terrain on — switch off for closer top-down zoom' : '3D terrain off (flat)'}
              className="transition-all" style={chip(terrain3d)}>
              <Box size={13} strokeWidth={1.9} />{t('layerToggle3D')}
            </button>
            )}
          </div>
          );
        })()}

        {/* Heads-up: 3D tilts the map and can stop you zooming in close enough to draw */}
        {!simple && layersOpen && show3dWarning && (
          <div className="rounded-lg font-sans"
            style={{ background: 'rgba(212,168,83,0.14)', border: '1px solid rgba(212,168,83,0.45)',
              color: 'var(--gold)', fontSize: TOUCH_FS - 2, padding: '8px 12px', lineHeight: 1.45 }}>
            <AlertTriangle size={13} className="inline mr-1" /> {t('threeDWarning')}
          </div>
        )}

        {!simple && layersOpen && (
          <div>
            <div style={{ fontSize: 11, fontFamily: 'var(--font-sans)', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.45)', marginBottom: 8, paddingLeft: 2 }}>
              {t('editToolSectionLabel')}
            </div>
            <div className="flex gap-2">
              {([['custom', t('editEngineBigHandles'), Hand], ['native', t('editEngineMapboxTool'), PenTool]] as const).map(([key, label, Icon]) => (
                <button key={key} onClick={() => chooseEngine(key)}
                  className="flex-1 flex items-center justify-center gap-2 font-sans transition-all"
                  style={{
                    ...(editEngine === key
                      ? { background: 'rgba(168,216,138,0.32)', border: '1.5px solid rgba(168,216,138,0.7)', color: MAP_COLOR_BOUNDARY_FILL }
                      : { background: 'rgba(247,242,233,0.07)', border: '1px solid rgba(234,243,226,0.16)', color: '#EAF3E2' }),
                    borderRadius: 11, minHeight: 44, fontSize: 13, fontWeight: 600,
                  }}>
                  <Icon size={16} strokeWidth={1.8} />{label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* thin separator */}
        <div style={{ height: 1, background: 'rgba(234,243,226,0.1)' }} />

        {/* Actions row — always wraps */}
        <div>
          <div style={{ fontSize: 11, fontFamily: 'var(--font-sans)', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.45)', marginBottom: 10, paddingLeft: 2 }}>
            {t('toolsSectionLabel')}
          </div>
          <div className="flex gap-1.5 flex-wrap font-sans">
          {/* Add to my map — the shared "+ Add" door (spec §2.3). Farmer page hosts the sheet;
              this row just asks it to open. Loud (Gold) so it reads as the primary action. */}
          <button onClick={() => window.dispatchEvent(new CustomEvent('imbewu-open-add'))}
            className="flex items-center gap-2 transition-all active:scale-95"
            style={{
              background: '#F7C97E', border: '1px solid #E0A94A',
              borderRadius: 13, height: 48, padding: '0 15px', fontSize: 14.5, fontWeight: 700,
              color: '#3A2A12', cursor: 'pointer',
            }}>
            <Plus size={19} strokeWidth={2.2} style={{ color: '#3A2A12' }} /> {t('addToolsPanelRow')}
          </button>

          {/* My location */}
          <button onClick={goToMyLocation} disabled={locating}
            className="flex items-center gap-2 transition-all active:scale-95"
            style={{
              background: 'rgba(247,242,233,0.07)', border: '1px solid rgba(234,243,226,0.16)',
              borderRadius: 13, height: 48, padding: '0 15px', fontSize: 14.5, fontWeight: 600,
              color: locating ? 'rgba(234,243,226,0.5)' : '#EAF3E2',
            }}>
            {locating ? <Loader2 size={18} className="animate-spin" style={{ color: MAP_COLOR_BOUNDARY_FILL }} /> : <LocateFixed size={19} strokeWidth={1.8} style={{ color: MAP_COLOR_BOUNDARY_FILL }} />} {t('locateMeButton')}
          </button>

          {/* Save the current spot as a place */}
          <button onClick={saveCurrentPlace} disabled={!selectedLocation}
            title={selectedLocation ? t('mapSaveSpotTitle') : t('mapSelectSpotTitle')}
            className="flex items-center gap-2 transition-all active:scale-95"
            style={{
              background: placeSaved ? 'rgba(168,216,138,0.32)' : 'rgba(247,242,233,0.07)',
              border: `1.5px solid ${placeSaved ? 'rgba(168,216,138,0.7)' : 'rgba(234,243,226,0.16)'}`,
              borderRadius: 13, height: 48, padding: '0 15px', fontSize: 14.5, fontWeight: 600,
              color: placeSaved ? MAP_COLOR_BOUNDARY_FILL : '#EAF3E2', opacity: selectedLocation ? 1 : 0.5,
            }}>
            {placeSaved ? <Check size={18} strokeWidth={2.2} style={{ color: MAP_COLOR_BOUNDARY_FILL }} /> : <Bookmark size={18} strokeWidth={1.8} style={{ color: MAP_COLOR_BOUNDARY_FILL }} />}{placeSaved ? t('savePlaceConfirmedButton') : t('savePlaceButton')}
          </button>

          {/* Print a clean base map (no hatch) for the farmer to sketch on by hand */}
          {!simple && (
          <button onClick={printBaseMap}
            title={lang === 'zu'
              ? `${t('mapPrintBaseTitle')}\nEnglish source: ${translate('en', 'mapPrintBaseTitle')}`
              : t('mapPrintBaseTitle')}
            className="flex items-center gap-2 transition-all active:scale-95"
            style={{
              background: 'rgba(247,242,233,0.07)', border: '1px solid rgba(234,243,226,0.16)',
              borderRadius: 13, height: 48, padding: '0 15px', fontSize: 14.5, fontWeight: 600, color: '#EAF3E2',
            }}>
            <Printer size={18} strokeWidth={1.8} style={{ color: MAP_COLOR_BOUNDARY_FILL }} /> {t('printBaseMapButton')}
          </button>
          )}

          {/* ── Places section — collapsible ── */}
          <div className="w-full">
            <button
              onClick={() => setPlacesOpen((o) => !o)}
              className="w-full flex items-center justify-between active:opacity-70 transition-all"
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 2px' }}>
              <div className="flex items-center gap-1.5">
                <ChevronDown size={13} style={{ color: 'rgba(234,243,226,0.4)', transition: 'transform 0.2s', transform: placesOpen ? 'rotate(0deg)' : 'rotate(-90deg)', flexShrink: 0 }} />
                <span className="font-sans" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.5)' }}>
                  {t('placesSectionLabel')}{savedPins.length ? ` · ${savedPins.length}` : ''}
                </span>
              </div>
              <button onClick={(e) => { e.stopPropagation(); setShowPlaceLabels((v) => !v); }}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 4px' }}>
                <MapPin size={11} style={{ color: showPlaceLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.3)' }} />
                <span className="font-sans" style={{ fontSize: 11, fontWeight: 700, color: showPlaceLabels ? '#EAF3E2' : 'rgba(234,243,226,0.3)' }}>{t('placesLabelsToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showPlaceLabels ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showPlaceLabels ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showPlaceLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            </button>
            {placesOpen && (
              <div className="w-full flex flex-col gap-1 mt-1.5">
                {savedPins.length === 0 ? (
                  <div className="px-3 py-2 rounded-lg font-sans"
                    // Fixed light colour, not var(--text-muted): this panel is a dark glass overlay
                    // on the map in every theme (its siblings below use rgba(234,243,226,...) for
                    // the same reason), but --text-muted resolves to a dark earth/slate tone —
                    // dark-on-dark, worst in dark mode (~2.5:1). rgba(234,243,226,0.65) matches the
                    // sibling rows' colour family and clears 4.5:1 against this panel's background.
                    style={{ background: 'rgba(22,37,20,0.5)', border: '1px solid rgba(58,104,48,0.3)', color: 'rgba(234,243,226,0.65)', fontSize: 13 }}>
                    {t('noSavedPlacesMessage')}
                  </div>
                ) : savedPins.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 font-sans"
                    style={{ background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '10px 10px 10px 12px' }}>
                    <button onClick={() => startEditPlace(p)} title={t('mapEditPlaceTitle')}
                      className="flex items-center justify-center flex-shrink-0 active:scale-90 transition-all rounded-[9px]"
                      style={{ width: 36, height: 36, background: placeColor(p.label), cursor: 'pointer', border: 'none' }}>
                      <MapPin size={16} strokeWidth={2} style={{ color: '#fff' }} />
                    </button>
                    <button
                      onClick={() => {
                        mapRef.current?.flyTo({ center: [p.lon, p.lat], zoom: 15, duration: 1400 });
                        onLocationSelect(p.lat, p.lon);
                        onPlaceSelect?.({ name: p.name, id: p.id });
                        setPlacesOpen(false);
                        setSectionParcels(true);
                      }}
                      className="flex-1 min-w-0 text-left transition-all"
                      style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
                      <div className="truncate" style={{ fontSize: 15.5, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>{p.name}</div>
                      <div style={{ fontSize: 12.5, color: 'rgba(234,243,226,0.55)' }}>{p.elevation === null ? 'Elevation not known' : `${p.elevation} m elev.`}</div>
                    </button>
                    <button onClick={() => startEditPlace(p)} title={t('mapEditPlaceTitle')}
                      className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                      style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}>
                      <PenLine size={15} style={{ color: 'rgba(234,243,226,0.55)' }} />
                    </button>
                    <button onClick={() => { deletePlace(p.id); setSavedPins(loadPlaces()); }}
                      aria-label={`${t('mapDeleteButton')} ${p.name}`} title={t('mapDeletePlaceTitle')}
                      className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                      style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}>
                      <Trash2 size={15} style={{ color: 'rgba(224,150,130,0.85)' }} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Drawing in progress — native edit-engine only; Simple locks to the custom engine. */}
          {!simple && activeDraw && (
            <>
              <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg text-xs font-sans"
                style={activeDraw === 'water'
                  ? { background: 'rgba(91,158,212,0.18)', border: '1px solid rgba(91,158,212,0.55)', color: 'var(--blue)', minHeight: 32 }
                  : { background: 'rgba(31,77,43,0.18)', border: '1px solid rgba(31,77,43,0.55)', color: 'var(--color-forest-700)', minHeight: 32 }}>
                <span className="w-1.5 h-1.5 rounded-full animate-pulse flex-shrink-0" style={{ background: activeDraw === 'water' ? '#235E86' : '#2D6B3C' }} />
                {t(activeDraw === 'water' ? 'drawingInProgressWater' : 'drawingInProgressBoundary')} · {t('drawingInProgressInstruction')}
              </div>
              <button onClick={cancelDraw}
                className="min-h-11 px-2 py-1 rounded-lg text-xs font-display transition-all"
                style={{ background: 'rgba(212,110,66,0.15)', border: '1px solid rgba(212,110,66,0.4)', color: 'var(--orange)', minHeight: 32 }}>
                <X size={13} className="inline mr-1" />{t('drawCancelButton')}
              </button>
            </>
          )}

          {/* Vertex editing — native edit-engine only; Simple locks to the custom engine. */}
          {!simple && editingFeatureId && !activeDraw && (
            <>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-sans"
                style={{ background: 'rgba(212,168,83,0.14)', border: '1px solid rgba(212,168,83,0.4)', color: 'var(--gold)', minHeight: 32, fontSize: 11 }}>
                Drag dots to reshape · mid-dot adds a corner
              </div>
              <button onClick={() => {
                  const draw = drawRef.current;
                  // Pass 2: the adapter's ACTIVE native session is the only source of truth (its
                  // backup is the shape this session edits; nativeEditBackupRef can be stale after
                  // draw.create). No untracked draw-store revert: an unrecorded revert would be
                  // captured by the next vertex drag as an edit and overwrite newer geometry.
                  const session = shapeAdapterRef.current?.activeNative() ?? null;
                  if (!draw || !session) return;
                  const id = session.shapeId;
                  try {
                    // Typed 'native-undo' op reverting this session's own changes (same id).
                    if (shapeAdapterRef.current?.nativeUndo()) {
                      draw.changeMode('direct_select', { featureId: id });
                      setEditingFeatureId(id);
                    }
                  } catch { /* ignore */ }
                  recompute();
                }}
                className="min-h-11 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-display font-semibold transition-all"
                style={{ background: 'rgba(91,158,212,0.12)', border: '1px solid rgba(91,158,212,0.35)', color: '#7FC4F0', minHeight: 32, opacity: nativeEditBackupRef.current ? 1 : 0.4 }}>
                <Undo2 size={12} className="inline mr-1" />{t('nativeEditUndoButton')}
              </button>
              <button onClick={() => {
                  const f = drawRef.current?.get(editingFeatureId);
                  const type = f?.properties?.featureType === 'water' ? 'water' : 'site';
                  openShapeNaming(editingFeatureId, type);
                }}
                className="min-h-11 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-display font-semibold transition-all"
                style={{ background: 'rgba(168,216,138,0.12)', border: '1px solid rgba(168,216,138,0.35)', color: MAP_COLOR_BOUNDARY_FILL, minHeight: 32 }}>
                <PenLine size={12} className="inline mr-1" />{t('nativeEditRenameButton')}
              </button>
              <button onClick={() => requestDelete(editingFeatureId)}
                className="min-h-11 flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-display font-semibold transition-all"
                style={pendingDelete === editingFeatureId
                  ? { background: 'rgba(212,110,66,0.9)', border: '1px solid rgba(212,110,66,0.7)', color: '#fff', minHeight: 32 }
                  : { background: 'rgba(212,110,66,0.16)', border: '1px solid rgba(212,110,66,0.5)', color: 'var(--orange)', minHeight: 32 }}>
                <Trash2 size={12} className="inline mr-1" />{pendingDelete === editingFeatureId ? t('nativeEditConfirmDeleteButton') : t('nativeEditDeleteButton')}
              </button>
              <button onClick={finishEditing}
                className="min-h-11 flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-display font-semibold transition-all"
                style={{ background: 'var(--color-forest-800)', border: '1px solid rgba(31,77,43,0.6)', color: 'var(--on-forest-800)', minHeight: 32 }}>
                <Check size={12} className="inline mr-1" />{t('nativeEditSaveButton')}
              </button>
            </>
          )}

          {/* ── Site / Land parcel section — collapsible ── */}
          {!activeDraw && !editingFeatureId && !pinDraw && !editPin && (
            <div className="w-full">
              <button
                onClick={() => setSectionParcels((o) => !o)}
                className="w-full flex items-center justify-between active:opacity-70 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 2px' }}>
                <div className="flex items-center gap-1.5">
                  <ChevronDown size={13} style={{ color: 'rgba(234,243,226,0.4)', transition: 'transform 0.2s', transform: sectionParcels ? 'rotate(0deg)' : 'rotate(-90deg)', flexShrink: 0 }} />
                  <span className="font-sans" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.5)' }}>
                    {t('parcelsSectionLabel')}{visibleSiteFeatures.length ? ` · ${visibleSiteFeatures.length}` : ''}
                  </span>
                  {visibleSiteFeatures.length > 0 && <span className="font-sans" style={{ fontSize: 11.5, color: 'rgba(234,243,226,0.4)' }}>{visibleSiteAreaHa} ha</span>}
                </div>
              </button>
              {/* Toggle row — sits below section header, wraps on narrow panels */}
              {!simple && (
              <div className="flex flex-wrap items-center gap-0.5 pl-4 pb-1">
                <button onClick={() => setShowFeatures((v) => !v)}
                  className="flex items-center gap-1 active:scale-95 transition-all"
                  style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 4px' }}>
                  <Square size={10} style={{ color: showFeatures ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.3)' }} />
                  <span className="font-sans" style={{ fontSize: 11, fontWeight: 700, color: showFeatures ? '#EAF3E2' : 'rgba(234,243,226,0.3)' }}>{t('labelsShapesToggle')}</span>
                  <span className="flex items-center rounded-full flex-shrink-0"
                    style={{ width: 22, height: 13, padding: 2, background: showFeatures ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showFeatures ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                    <span style={{ width: 9, height: 9, borderRadius: '50%', background: showFeatures ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                  </span>
                </button>
                {showFeatures && (
                  <button onClick={() => setShowHatch((v) => !v)}
                    className="flex items-center gap-1 active:scale-95 transition-all"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 4px' }}>
                    <Grid size={10} style={{ color: showHatch ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.3)' }} />
                    <span className="font-sans" style={{ fontSize: 11, fontWeight: 700, color: showHatch ? '#EAF3E2' : 'rgba(234,243,226,0.3)' }}>{t('labelsHatchToggle')}</span>
                    <span className="flex items-center rounded-full flex-shrink-0"
                      style={{ width: 22, height: 13, padding: 2, background: showHatch ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showHatch ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: showHatch ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                    </span>
                  </button>
                )}
                {showFeatures && (
                  <button onClick={() => setShowShapeLabels((v) => !v)}
                    className="flex items-center gap-1 active:scale-95 transition-all"
                    style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 4px' }}>
                    <Layers size={10} style={{ color: showShapeLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.3)' }} />
                    <span className="font-sans" style={{ fontSize: 11, fontWeight: 700, color: showShapeLabels ? '#EAF3E2' : 'rgba(234,243,226,0.3)' }}>{t('parcelsLabelsToggle')}</span>
                    <span className="flex items-center rounded-full flex-shrink-0"
                      style={{ width: 22, height: 13, padding: 2, background: showShapeLabels ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showShapeLabels ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: showShapeLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                    </span>
                  </button>
                )}
              </div>
              )}
              {sectionParcels && (
                <>
                  {visibleSiteFeatures.length > 0 ? (
                    <div className="w-full flex flex-col gap-1.5 mt-1.5">
                      {visibleSiteFeatures.map((sf, idx) => (
                        <div key={sf.id} className="flex items-center gap-3 font-sans"
                          style={{ background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '13px 13px 13px 15px' }}>
                          <div className="flex-shrink-0 rounded-[4px]" style={{ width: 10, height: 34, background: LAND_PALETTE[sf.hatchIdx % LAND_PALETTE.length].edge }} />
                          <button onClick={() => openShapeNaming(sf.id, 'site')} className="flex-1 min-w-0 text-left" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
                            <div className="flex items-center gap-1.5" style={{ fontSize: 15.5, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                              <span className="truncate">{sf.name || `${t('parcelDefaultName')} ${idx + 1}`}</span>
                              <PenLine size={13} style={{ color: 'rgba(234,243,226,0.4)', flexShrink: 0 }} />
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap" style={{ fontSize: 12.5, color: 'rgba(234,243,226,0.55)' }}>
                              <span>{sf.category ? `${sf.category} · ` : ''}{t('parcelLandLabel')} · {sf.areaHa} ha</span>
                              {sf.placeId && (() => { const pl = savedPins.find(p => p.id === sf.placeId); return pl ? <span style={{ fontSize: 10.5, fontWeight: 700, color: resolveColor(pl), background: `${resolveColor(pl)}22`, borderRadius: 6, padding: '1px 6px', border: `1px solid ${resolveColor(pl)}44` }}>{pl.name}</span> : null; })()}
                            </div>
                          </button>
                          <button onClick={() => startEdit(sf.id, 'site')}
                            className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                            style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}
                            title={t('mapEditShapeTitle')}><PenLine size={15} style={{ color: MAP_COLOR_BOUNDARY_FILL }} /></button>
                          <button onClick={() => requestDelete(sf.id)}
                            className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                            style={pendingDelete === sf.id
                              ? { width: 'auto', padding: '0 10px', height: 38, borderRadius: 11, background: MAP_COLOR_ALERT, border: '1px solid ${MAP_COLOR_ALERT}', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
                              : { width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}
                            aria-label={`${t('nativeEditDeleteButton')} ${t('parcelDefaultName')}`} title={t('nativeEditDeleteButton')}>{pendingDelete === sf.id ? t('mapDeleteConfirmShort') : <Trash2 size={15} style={{ color: 'rgba(224,150,130,0.85)' }} />}</button>
                        </div>
                      ))}
                      <button onClick={() => startPinDraw('site')}
                        className="w-full flex items-center justify-center gap-2 font-sans font-bold active:scale-95"
                        style={{ fontSize: 14.5, height: 48, borderRadius: 13, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: MAP_COLOR_BOUNDARY_FILL, cursor: 'pointer' }}>
                        <Plus size={17} />{t('parcelAddButton')}
                      </button>
                    </div>
                  ) : (
                    <div className="mt-1.5">
                      <button onClick={() => startPinDraw('site')}
                        className="w-full flex items-center justify-center gap-2 font-sans transition-all active:scale-95"
                        style={{ height: 52, borderRadius: 14, border: 'none', background: '#C07A1E', color: '#1a1205', fontSize: 15, fontWeight: 800, boxShadow: '0 6px 16px -6px rgba(192,122,30,0.7)', cursor: 'pointer' }}>
                        <PenTool size={19} strokeWidth={2} />{t('drawLandBoundaryButton')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Water harvesting — collapsible ── */}
          {!activeDraw && !editingFeatureId && !pinDraw && !editPin && !droppingWaterPoint && !droppingElement && (
            <div className="w-full">
              <button
                onClick={() => setSectionWater((o) => !o)}
                className="w-full flex items-center justify-between active:opacity-70 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 2px' }}>
                <div className="flex items-center gap-1.5">
                  <ChevronDown size={13} style={{ color: 'rgba(234,243,226,0.4)', transition: 'transform 0.2s', transform: sectionWater ? 'rotate(0deg)' : 'rotate(-90deg)', flexShrink: 0 }} />
                  <span className="font-sans" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.5)' }}>
                    {t('waterSectionLabel')}{visibleWaterFeatures.length ? ` · ${visibleWaterFeatures.length}` : ''}
                  </span>
                  {visibleWaterFeatures.length > 0 && <span className="font-sans" style={{ fontSize: 11.5, color: 'rgba(234,243,226,0.4)' }}>~{numberLabel(visibleWaterKL)} kL</span>}
                </div>
              </button>
              {sectionWater && (
                <>
                  {/* Water POINTS carry no placeId, so they keep the rich branch alive even
                      when this place has no traced water area — otherwise scoping the areas
                      would silently take the farmer's pumps and taps off the panel too. */}
                  {visibleWaterFeatures.length > 0 || waterPoints.length > 0 ? (
                    <div className="w-full flex flex-col gap-1.5 mt-1.5">
                      {visibleWaterFeatures.map((wf, idx) => (
                        <div key={wf.id} className="flex items-center gap-3 font-sans"
                          style={{ background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '13px 13px 13px 15px' }}>
                          <div className="flex-shrink-0 rounded-[4px]" style={{ width: 10, height: 34, background: WATER_PALETTE[wf.hatchIdx % WATER_PALETTE.length].edge }} />
                          <button onClick={() => openShapeNaming(wf.id, 'water')} className="flex-1 min-w-0 text-left" style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
                            <div className="flex items-center gap-1.5" style={{ fontSize: 15.5, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>
                              <span className="truncate">{wf.name || `${t('waterAreaDefaultName')} ${idx + 1}`}</span>
                              <PenLine size={13} style={{ color: 'rgba(234,243,226,0.4)', flexShrink: 0 }} />
                            </div>
                            <div className="flex items-center gap-1.5 flex-wrap" style={{ fontSize: 12.5, color: 'rgba(234,243,226,0.55)' }}>
                              <span>{wf.category ? `${wf.category} · ` : ''}~{numberLabel(wf.estVolumeKL)} kL</span>
                              {wf.placeId && (() => { const pl = savedPins.find(p => p.id === wf.placeId); return pl ? <span style={{ fontSize: 10.5, fontWeight: 700, color: resolveColor(pl), background: `${resolveColor(pl)}22`, borderRadius: 6, padding: '1px 6px', border: `1px solid ${resolveColor(pl)}44` }}>{pl.name}</span> : null; })()}
                            </div>
                          </button>
                          <button onClick={() => startEdit(wf.id, 'water')}
                            className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                            style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}
                            title={t('mapEditShapeTitle')}><PenLine size={15} style={{ color: MAP_COLOR_WATER_FILL }} /></button>
                          <button onClick={() => requestDelete(wf.id)}
                            className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                            style={pendingDelete === wf.id
                              ? { width: 'auto', padding: '0 10px', height: 38, borderRadius: 11, background: MAP_COLOR_ALERT, border: '1px solid ${MAP_COLOR_ALERT}', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
                              : { width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}
                            aria-label={`${t('nativeEditDeleteButton')} ${t('waterAreaDefaultName')}`} title={t('nativeEditDeleteButton')}>{pendingDelete === wf.id ? t('mapDeleteConfirmShort') : <Trash2 size={15} style={{ color: 'rgba(224,150,130,0.85)' }} />}</button>
                        </div>
                      ))}
                      {/* Water infrastructure points */}
                      {waterPoints.length > 0 && (
                        <div>
                          <div className="font-sans mb-1.5" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.4)', paddingLeft: 2 }}>{t('waterInfrastructureSectionLabel')}</div>
                          {waterPoints.map((wp) => (
                            <div key={wp.id} className="flex items-center gap-3 font-sans mb-1.5"
                              style={{ background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '10px 13px 10px 15px' }}>
                              <div className="flex-shrink-0 rounded-full" style={{ width: 10, height: 10, background: categoryColor(wp.category) }} />
                              <div className="flex-1 min-w-0">
                                <div className="truncate" style={{ fontSize: 14, fontWeight: 700, color: '#EAF3E2' }}>{wp.name || wp.category || t('waterPointAddButton')}</div>
                                {wp.category && wp.name && <div style={{ fontSize: 12, color: 'rgba(234,243,226,0.5)' }}>{wp.category}</div>}
                              </div>
                              <button onClick={() => { setWaterPointNaming(wp); setWpName(wp.name); setWpCategory(wp.category); }}
                                className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                                style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}>
                                <PenLine size={15} style={{ color: MAP_COLOR_WATER_FILL }} />
                              </button>
                              <button onClick={() => { deleteWaterPoint(wp.id); setWaterPoints(loadWaterPoints()); }}
                                className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                                style={{ width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}>
                                <Trash2 size={15} style={{ color: 'rgba(224,150,130,0.85)' }} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex gap-2">
                        <button onClick={() => startPinDraw('water')}
                          className="flex-1 flex items-center justify-center gap-2 font-sans font-bold active:scale-95"
                          style={{ fontSize: 14, height: 48, borderRadius: 13, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: MAP_COLOR_WATER_FILL, cursor: 'pointer' }}>
                          <Plus size={16} />{t('waterAreaAddButton')}
                        </button>
                        <button onClick={() => setDroppingWaterPoint(true)}
                          className="flex-1 flex items-center justify-center gap-2 font-sans font-bold active:scale-95"
                          style={{ fontSize: 14, height: 48, borderRadius: 13, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: MAP_COLOR_WATER_FILL, cursor: 'pointer' }}>
                          <Pipette size={16} />{t('waterPointAddButton')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex gap-2 mt-1.5">
                      <button onClick={() => startPinDraw('water')}
                        className="flex-1 flex items-center justify-center gap-2 font-sans font-bold transition-all active:scale-95"
                        style={{ height: 48, borderRadius: 13, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: MAP_COLOR_WATER_FILL, fontSize: 14, cursor: 'pointer' }}>
                        <Droplets size={16} strokeWidth={2} />{t('waterAreaAddButton')}
                      </button>
                      <button onClick={() => setDroppingWaterPoint(true)}
                        className="flex-1 flex items-center justify-center gap-2 font-sans font-bold active:scale-95"
                        style={{ height: 48, borderRadius: 13, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', color: MAP_COLOR_WATER_FILL, fontSize: 14, cursor: 'pointer' }}>
                        <Pipette size={16} />{t('waterPointAddButton')}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ── Site Elements — collapsible palette of placeable infrastructure icons ── */}
          {!activeDraw && !editingFeatureId && !pinDraw && !editPin && !droppingWaterPoint && !droppingElement && (
            <div className="w-full">
              <button
                onClick={() => setSectionElements((o) => !o)}
                className="w-full flex items-center justify-between active:opacity-70 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '3px 2px' }}>
                <div className="flex items-center gap-1.5">
                  <ChevronDown size={13} style={{ color: 'rgba(234,243,226,0.4)', transition: 'transform 0.2s', transform: sectionElements ? 'rotate(0deg)' : 'rotate(-90deg)', flexShrink: 0 }} />
                  <span className="font-sans" style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(234,243,226,0.5)' }}>
                    {t('siteElementsHeader')}{siteElements.length ? ` · ${siteElements.length}` : ''}
                  </span>
                </div>
              </button>
              {sectionElements && (
                <div className="w-full flex flex-col gap-1.5 mt-1.5">
                  {/* Palette — tap an icon to arm reticle-drop mode for that element type.
                      Simple shows only the tree/water-tank pair the reduced Add menu also
                      offers; every other element type stays reachable in All tools. */}
                  <div className="flex flex-wrap gap-1.5">
                    {(simple ? SIMPLE_ELEMENT_TYPES : ELEMENT_TYPES).map((type) => {
                      const meta = getElementMeta(type);
                      return (
                        <button key={type} onClick={() => setDroppingElement(type)}
                          title={meta.label}
                          className="flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95"
                          style={{ width: 60, height: 56, borderRadius: 13, background: 'rgba(247,242,233,0.07)', border: `1px solid ${meta.color}55`, cursor: 'pointer' }}>
                          <span style={{ fontSize: 18, lineHeight: 1 }} aria-hidden="true">{meta.icon}</span>
                          <span className="font-sans text-center px-0.5" style={{ fontSize: 9.5, fontWeight: 700, color: 'rgba(234,243,226,0.65)', lineHeight: 1.15 }}>
                            {meta.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {/* Placed elements list */}
                  {siteElements.length > 0 && (
                    <div className="flex flex-col gap-1.5 mt-1">
                      {siteElements.map((el) => {
                        const meta = getElementMeta(el.type);
                        return (
                          <div key={el.id} className="flex items-center gap-3 font-sans"
                            style={{ background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', borderRadius: 14, padding: '10px 10px 10px 12px' }}>
                            <button onClick={() => openElementEditor(el)}
                              title={t('siteElementEditTitle')}
                              className="flex items-center justify-center flex-shrink-0 active:scale-90 transition-all rounded-[9px]"
                              style={{ width: 36, height: 36, background: meta.color, cursor: 'pointer', border: 'none', fontSize: 16 }}>
                              <span aria-hidden="true">{meta.icon}</span>
                            </button>
                            <button
                              onClick={() => openElementEditor(el)}
                              className="flex-1 min-w-0 text-left transition-all"
                              style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: 0 }}>
                              <div className="truncate" style={{ fontSize: 15.5, fontWeight: 800, color: '#fff', lineHeight: 1.2 }}>{el.label || meta.label}</div>
                              {(() => {
                                const detail = el.type === 'jojo_tank' && el.litres
                                  ? `${numberLabel(el.litres)} L`
                                  : el.type === 'tree' && el.species
                                    ? `${el.species}${el.count && el.count > 1 ? ` ×${el.count}` : ''}`
                                    : el.note;
                                return detail ? <div className="truncate" style={{ fontSize: 12.5, color: 'rgba(234,243,226,0.55)' }}>{detail}</div> : null;
                              })()}
                            </button>
                            <button onClick={() => requestDeleteElement(el.id)}
                              aria-label={`${t('nativeEditDeleteButton')} ${el.label || meta.label}`} title={t('nativeEditDeleteButton')}
                              className="flex items-center justify-center flex-shrink-0 transition-all active:scale-90"
                              style={pendingDeleteElement === el.id
                                ? { width: 'auto', padding: '0 10px', height: 38, borderRadius: 11, background: MAP_COLOR_ALERT, border: '1px solid ${MAP_COLOR_ALERT}', color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
                                : { width: 38, height: 38, borderRadius: 11, background: 'rgba(247,242,233,0.08)', border: '1px solid rgba(234,243,226,0.16)', cursor: 'pointer' }}>
                              {pendingDeleteElement === el.id ? t('mapDeleteConfirmShort') : <Trash2 size={15} style={{ color: 'rgba(224,150,130,0.85)' }} />}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Capture */}
          {onMapCapture && selectedLocation && (
            <button
              onClick={() => {
                if (!allowMapCapture()) return;
                const canvas = mapRef.current?.getCanvas();
                if (!canvas) return;
                try { onMapCapture(canvas.toDataURL('image/jpeg', 0.88).split(',')[1]); }
                catch { onMapCapture(canvas.toDataURL().split(',')[1]); }
                onCaptureClick?.();
              }}
              className="flex items-center gap-[11px] w-full font-sans transition-all active:scale-[0.98]"
              style={{ background: 'rgba(22,30,18,0.86)', backdropFilter: 'blur(16px)', border: '1px solid rgba(168,216,138,0.28)', borderRadius: 15, padding: '9px 14px 9px 9px', boxShadow: '0 14px 36px -12px rgba(0,0,0,0.6)', cursor: 'pointer' }}>
              <div className="flex items-center justify-center flex-shrink-0 rounded-full" style={{ width: 42, height: 42, background: '#2E6B3A' }}>
                <Sprout size={18} strokeWidth={1.8} style={{ color: '#CDEBB6' }} />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <div style={{ fontSize: 14.5, fontWeight: 800, color: '#EAF3E2', lineHeight: 1.25 }}>{t('askLimaButton')}</div>
                <div style={{ fontSize: 12, color: 'rgba(234,243,226,0.5)', lineHeight: 1.3 }}>{t('askLimaSubtitle')}</div>
              </div>
              <ChevronRight size={18} style={{ color: 'rgba(234,243,226,0.4)', flexShrink: 0 }} />
            </button>
          )}
          </div>
        </div>

        {/* Elevation readout */}
        {!simple && hoverElevation !== null && (
          <div className="flex items-center gap-2 pt-1" style={{ borderTop: '1px solid rgba(234,243,226,0.1)' }}>
            <Mountain size={12} style={{ color: 'rgba(234,243,226,0.5)' }} />
            <span className="text-xs font-sans" style={{ color: 'rgba(234,243,226,0.55)' }}>elev</span>
            <span className="text-xs font-sans font-semibold" style={{ color: MAP_COLOR_BOUNDARY_FILL }}>
              {hoverElevation}m
            </span>
            <span className="text-xs font-sans" style={{ color: 'rgba(234,243,226,0.4)' }}>asl</span>
          </div>
        )}
      </div>
      )}

      {/* ── Zoom control — big +/− buttons + a non-interactive fill bar, bottom-right
           above the Details button. (A rotated range input is undraggable on touch.) ── */}
      <div
        className="absolute flex flex-col items-center gap-1.5 select-none"
        style={{
          right: 12, bottom: 'calc(96px + env(safe-area-inset-bottom))',
          background: 'rgba(22,30,18,0.86)', border: '1px solid rgba(234,243,226,0.12)',
          backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)',
          borderRadius: 16, padding: '8px 6px', boxShadow: '0 8px 24px -10px rgba(0,0,0,0.5)',
          zIndex: 5,
        }}
      >
        <button
          onClick={() => mapRef.current?.zoomTo(Math.min(MAX_ZOOM, zoom + 1), { duration: 300 })}
          className="rounded-lg flex items-center justify-center leading-none transition-all active:scale-90"
          style={{ width: 40, height: 40, fontSize: 22, background: 'transparent', border: 'none', color: '#EAF3E2' }}
          title={t('zoomInTitle')} aria-label={t('zoomInAriaLabel')}
        >+</button>

        {/* Vertical fill bar — shows current zoom, not draggable */}
        <div className="relative rounded-full overflow-hidden" style={{ width: 5, height: 84, background: 'rgba(234,243,226,0.16)' }}>
          <div className="absolute left-0 right-0 bottom-0 rounded-full" style={{
            height: `${Math.round(((zoom - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 100)}%`,
            background: MAP_COLOR_BOUNDARY_FILL,
          }} />
        </div>

        <button
          onClick={() => mapRef.current?.zoomTo(Math.max(MIN_ZOOM, zoom - 1), { duration: 300 })}
          className="rounded-lg flex items-center justify-center leading-none transition-all active:scale-90"
          style={{ width: 40, height: 40, fontSize: 22, background: 'transparent', border: 'none', color: '#EAF3E2' }}
          title={t('zoomOutTitle')} aria-label={t('zoomOutAriaLabel')}
        >−</button>

        <span className="text-xs font-sans font-semibold" style={{ color: 'rgba(234,243,226,0.6)' }}>
          z{zoom.toFixed(1)}
        </span>
      </div>

      {/* ── First-tap / click hint ──────────────── */}
      {!selectedLocation && !activeDraw && !pinDraw && (
        <div
          className="absolute left-1/2 -translate-x-1/2 pointer-events-none flex items-center gap-2.5 rounded-full"
          style={{
            zIndex: 15,
            bottom: 72, padding: '11px 18px',
            background: 'rgba(22,30,18,0.86)',
            border: '1px solid rgba(234,243,226,0.16)',
            backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)',
            boxShadow: '0 8px 24px -10px rgba(0,0,0,0.5)',
            whiteSpace: 'nowrap',
          }}
        >
          <span className="relative flex h-2 w-2 flex-shrink-0">
            <span
              className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-70"
              style={{ background: MAP_COLOR_BOUNDARY_FILL }}
            />
            <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: MAP_COLOR_BOUNDARY_FILL }} />
          </span>
          <span className="font-display italic" style={{ fontSize: 15, fontWeight: 500, color: '#EAF3E2' }}>
            {t('firstTapHint')}
          </span>
        </div>
      )}

      {/* ── Labels pill — visible when panel is minimised (section headers carry toggles when panel is open) ── */}
      {/* `toolsPillShowing` mirrors the "Find your land" button's own render condition above
          (!pinDraw && !editPin && !activeDraw && toolbarMin && !guided). Derived rather than
          guessed, so the two cannot drift apart and start overlapping again. */}
      {!simple && toolbarMin && !pinDraw && !editPin && (siteFeatures.length > 0 || waterFeatures.length > 0 || savedPins.length > 0 || designPresent) && (() => {
        const toolsPillShowing = !activeDraw && !guided;
        return (
        <div className="absolute flex items-center gap-1 font-sans transition-all"
          style={{
            // ITS OWN ROW, UNDER THE TOOLS PILL.
            //
            // The maxWidth below was added to stop this bar clipping off the right of a phone,
            // and it worked — by letting the bar span the whole width, which then ran it straight
            // over the "Find your land" button at top-left. Rory, with a zoomed screenshot:
            // "Find your land is still covered". Two fixes for the same strip, each undoing the
            // other, because both were reasoning about one edge of the screen at a time.
            //
            // So when that button is on screen, this drops below it: the button is 48px tall at
            // top-3, so it ends at 60 and 68 clears it. When it is not (drawing, guided mode),
            // the top row is free and the bar sits back up at 14.
            //
            // Desktop-only: Rory, 16 Aug — "this label section must go up but not for the phone
            // where it would compete with the other modal" (the guided "Find your land" banner,
            // which is full-width on phone and already sits flush against this pill at top:14 in
            // the guided+has-saved-data state — moving phone up further would only worsen that
            // pre-existing overlap, so phone keeps the exact 68/14 split above, untouched).
            // On desktop the map pane is its own column (not full viewport width) and the
            // "Find your land" button is a fixed ~166px-wide island at top-left, so even this
            // pill's widest realistic content (all 6 toggle groups) leaves hundreds of px of
            // horizontal clearance — there's no phone-style edge-to-edge collision to guard
            // against, so it can sit flush with the button's own row (14) permanently instead of
            // conditionally dropping to 68.
            top: isPhone ? (toolsPillShowing ? 68 : 14) : 14,
            right: 14, zIndex: 10, background: 'rgba(16,22,14,0.88)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', borderRadius: 999, padding: '5px 8px 5px 11px', boxShadow: '0 4px 16px rgba(0,0,0,0.4)',
            // On a phone the pill is wider than the screen and its left end clips off-screen.
            // Cap it to the viewport (14px margins) and let its CONTENT scroll sideways instead.
            maxWidth: 'calc(100vw - 28px)', overflowX: 'auto', overflowY: 'hidden', whiteSpace: 'nowrap', WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none' }}>
          <span className="hidden sm:inline" style={{ fontSize: 10, fontWeight: 700, color: 'rgba(234,243,226,0.35)', letterSpacing: '0.1em', textTransform: 'uppercase', marginRight: 2 }}>{t('labelsPillHeader')}</span>
          {(siteFeatures.length > 0 || waterFeatures.length > 0) && (<>
            {/* Shapes — show/hide all drawn polygon boundaries + hatching */}
            <button onClick={() => setShowFeatures((v) => !v)}
              className="flex items-center gap-1 active:scale-95 transition-all"
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
              <Square size={11} style={{ color: showFeatures ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
              <span style={{ fontSize: 12, fontWeight: 700, color: showFeatures ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsShapesToggle')}</span>
              <span className="flex items-center rounded-full flex-shrink-0"
                style={{ width: 26, height: 15, padding: 2, background: showFeatures ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showFeatures ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                <span style={{ width: 11, height: 11, borderRadius: '50%', background: showFeatures ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
              </span>
            </button>
            {/* Hatching — show/hide fill pattern while keeping border lines */}
            {showFeatures && (
              <button onClick={() => setShowHatch((v) => !v)}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
                <Grid size={11} style={{ color: showHatch ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: showHatch ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsHatchToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showHatch ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showHatch ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showHatch ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            )}
            {/* Labels chip — only shown when shapes are visible */}
            {showFeatures && (
              <button onClick={() => setShowShapeLabels((v) => !v)}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
                <Layers size={11} style={{ color: showShapeLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: showShapeLabels ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsParcelsAndWaterToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showShapeLabels ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showShapeLabels ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showShapeLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            )}
          </>)}
          {savedPins.length > 0 && (
            <>
              {(siteFeatures.length > 0 || waterFeatures.length > 0) && <div style={{ width: 1, height: 18, background: 'rgba(234,243,226,0.1)' }} />}
              <button onClick={() => setShowPlaceLabels((v) => !v)}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
                <MapPin size={11} style={{ color: showPlaceLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: showPlaceLabels ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsPlacesToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showPlaceLabels ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showPlaceLabels ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showPlaceLabels ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            </>
          )}
          {/* My design — the read-only Design Studio overlay (Phase 3, one-surface plan).
              Only offered when this site actually has a saved, geo-registered design. */}
          {designPresent && (
            <>
              {(siteFeatures.length > 0 || waterFeatures.length > 0 || savedPins.length > 0) && <div style={{ width: 1, height: 18, background: 'rgba(234,243,226,0.1)' }} />}
              <button onClick={() => setShowDesignLayer((v) => !v)}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
                <PenTool size={11} style={{ color: showDesignLayer ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: showDesignLayer ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsDesignToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showDesignLayer ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showDesignLayer ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showDesignLayer ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            </>
          )}
          {people && people.length > 0 && onTogglePeople && (
            <>
              <div style={{ width: 1, height: 18, background: 'rgba(234,243,226,0.1)' }} />
              <button onClick={onTogglePeople}
                className="flex items-center gap-1 active:scale-95 transition-all"
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '2px 5px' }}>
                <Sprout size={11} style={{ color: showPeople ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.35)' }} />
                <span style={{ fontSize: 12, fontWeight: 700, color: showPeople ? '#EAF3E2' : 'rgba(234,243,226,0.35)' }}>{t('labelsPeopleToggle')}</span>
                <span className="flex items-center rounded-full flex-shrink-0"
                  style={{ width: 26, height: 15, padding: 2, background: showPeople ? '#1F4D2B' : 'rgba(234,243,226,0.12)', justifyContent: showPeople ? 'flex-end' : 'flex-start', transition: 'all 0.2s' }}>
                  <span style={{ width: 11, height: 11, borderRadius: '50%', background: showPeople ? MAP_COLOR_BOUNDARY_STROKE : 'rgba(234,243,226,0.5)', display: 'block', transition: 'all 0.2s' }} />
                </span>
              </button>
            </>
          )}
        </div>
        );
      })()}

      {/* ── Floating shape chips — placed outside the GLOBAL site bbox, plus optional place-name bubble ── */}
      {showFeatures && !pinDraw && !editPin && map && (() => {
        const CHIP_W = 160, CHIP_H = 34, PAD = 10;
        const container = map.getContainer();
        const CW = container?.clientWidth ?? 800;
        const CH = container?.clientHeight ?? 600;

        // Global bbox across all site + water features
        let gMinX = Infinity, gMaxX = -Infinity, gMinY = Infinity, gMaxY = -Infinity;
        const allFeatureBboxes = [
          ...siteFeatures.filter(sf => sf.centroid).map(sf => sf.bbox),
          ...waterFeatures.filter(wf => wf.centroid).map(wf => wf.bbox),
        ];
        for (const bb of allFeatureBboxes) {
          const sw = map.project([bb[0], bb[1]]);
          const ne = map.project([bb[2], bb[3]]);
          gMinX = Math.min(gMinX, sw.x, ne.x);
          gMaxX = Math.max(gMaxX, sw.x, ne.x);
          gMinY = Math.min(gMinY, sw.y, ne.y);
          gMaxY = Math.max(gMaxY, sw.y, ne.y);
        }
        if (!isFinite(gMinX)) return null; // no features

        // Build a unified list of chips with computed positions
        const chips: Array<{
          id: string; type: 'land' | 'water';
          cx: number; cy: number;       // chip centre (screen px)
          anchorX: number; anchorY: number;  // polygon centroid (screen px)
          inside: boolean;              // always false now
          label: string; sub: string;
        }> = [];

        const placeChip = (
          centroid: [number, number],
          _bbox: [number, number, number, number],
          type: 'land' | 'water',
          id: string, label: string, sub: string,
        ) => {
          const cp = map.project(centroid);
          // Find nearest edge of the GLOBAL bbox and push chip there
          const edges = [
            { dist: gMaxX - cp.x, cx: gMaxX + PAD + CHIP_W / 2, cy: cp.y },
            { dist: cp.x - gMinX, cx: gMinX - PAD - CHIP_W / 2, cy: cp.y },
            { dist: cp.y - gMinY, cx: cp.x,                      cy: gMinY - PAD - CHIP_H / 2 },
            { dist: gMaxY - cp.y, cx: cp.x,                      cy: gMaxY + PAD + CHIP_H / 2 },
          ].sort((a, b) => a.dist - b.dist);

          let cx = cp.x, cy = cp.y;
          for (const e of edges) {
            if (e.cx + CHIP_W / 2 < CW - 8 && e.cx - CHIP_W / 2 > 8 && e.cy + CHIP_H / 2 < CH - 60 && e.cy - CHIP_H / 2 > 8) {
              cx = e.cx; cy = e.cy; break;
            }
          }
          chips.push({ id, type, cx, cy, anchorX: cp.x, anchorY: cp.y, inside: false, label, sub });
        };

        for (const sf of siteFeatures) {
          if (sf.centroid) placeChip(sf.centroid, sf.bbox, 'land', sf.id, sf.name || 'Parcel', `${sf.areaHa} ha`);
        }
        for (const wf of waterFeatures) {
          if (wf.centroid) placeChip(wf.centroid, wf.bbox, 'water', wf.id, wf.name || 'Water', `${numberLabel(wf.estVolumeKL)} kL`);
        }

        // Overlap resolution — push colliding chips apart vertically (3 passes)
        chips.sort((a, b) => a.cy - b.cy);
        for (let pass = 0; pass < 3; pass++) {
          for (let i = 0; i < chips.length - 1; i++) {
            const a = chips[i], b = chips[i + 1];
            if (Math.abs(a.cx - b.cx) < CHIP_W + 6) {
              const gap = b.cy - a.cy;
              const needed = CHIP_H + 6;
              if (gap < needed) {
                const push = (needed - gap) / 2 + 1;
                a.cy -= push;
                b.cy += push;
              }
            }
          }
        }

        return (
          <>
            {/* Place-name bubble — outside the site to the right (or left if right is off-screen) */}
            {showPlaceLabels && (() => {
              const NAME_W = 196, NAME_H = 34;
              const pinsWithSite = savedPins.filter(p =>
                siteFeatures.some(sf => sf.placeId === p.id) || waterFeatures.some(wf => wf.placeId === p.id)
              );
              return pinsWithSite.map(p => {
                // right-side preferred; fall back to left if it would clip the viewport
                const rightX = gMaxX + PAD + NAME_W / 2;
                const leftX  = gMinX - PAD - NAME_W / 2;
                const pnX = (rightX + NAME_W / 2 < CW - 8) ? rightX : leftX;
                const pnY = gMinY + NAME_H / 2 + PAD;
                return (
                  // MUST stay clickable: this overlay is the VISIBLE place label when a place
                  // has linked features (the Marker label is hidden then). Clicking it zooms to
                  // the place + loads its report. Do NOT re-add `pointer-events-none` here —
                  // that silently breaks "tap the place label to open it" (a recurring regression).
                  <button key={`pname-${p.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (movingPin) return;
                      mapRef.current?.flyTo({ center: [p.lon, p.lat], zoom: 17, duration: 900 });
                      onLocationSelect(p.lat, p.lon);
                      onPlaceSelect?.({ name: p.name, id: p.id });
                    }}
                    className="u-tap-target absolute select-none font-display font-bold whitespace-nowrap"
                    style={{
                      left: pnX,
                      top: pnY,
                      transform: 'translate(-50%, -50%)',
                      // Standing alone over open imagery, so it can grow on every side: ~26px of
                      // pill becomes ~54px of hit area, comfortably past the 44px floor. Nothing
                      // else is placed within 10px of it — the shape chips are pointer-events-none
                      // and the marker pair is elsewhere on screen.
                      '--tap-inset': '-14px',
                      background: 'rgba(6,16,10,0.90)',
                      border: `1.5px solid ${resolveColor(p)}`,
                      borderRadius: 10,
                      padding: '4px 12px',
                      fontSize: 13,
                      color: '#fff',
                      boxShadow: '0 2px 10px rgba(0,0,0,0.5)',
                      zIndex: 8,
                      cursor: 'pointer',
                    } as React.CSSProperties}>
                    {p.name}
                  </button>
                );
              });
            })()}

            {/* SVG leader lines + chip divs — only when showShapeLabels is on */}
            {showShapeLabels && (<>
              {/* SVG leader lines (always outside now) */}
              <svg className="absolute inset-0 pointer-events-none w-full h-full" style={{ zIndex: 6 }}>
                {chips.map(c => (
                  <g key={c.id}>
                    <line
                      x1={c.anchorX} y1={c.anchorY} x2={c.cx} y2={c.cy}
                      stroke={c.type === 'land' ? 'rgba(155,230,107,0.5)' : 'rgba(124,198,242,0.5)'}
                      strokeWidth="1.5" strokeDasharray="3 3"
                    />
                    <circle cx={c.anchorX} cy={c.anchorY} r="4"
                      fill={c.type === 'land' ? MAP_COLOR_BOUNDARY_STROKE : MAP_COLOR_WATER_FILL} stroke="#0d1f12" strokeWidth="1.5" />
                  </g>
                ))}
              </svg>

              {/* Chip divs */}
              {chips.map(c => (
                <div key={c.id} className="absolute pointer-events-none select-none flex items-center gap-1.5"
                  style={{
                    left: c.cx, top: c.cy, transform: 'translate(-50%,-50%)',
                    background: c.type === 'land' ? '#1F4D2B' : '#235E86',
                    border: `1.5px solid ${c.type === 'land' ? MAP_COLOR_BOUNDARY_STROKE : MAP_COLOR_WATER_FILL}`,
                    borderRadius: 999, padding: '5px 12px 5px 5px',
                    boxShadow: '0 4px 14px rgba(0,0,0,0.55)',
                    zIndex: 7, whiteSpace: 'nowrap',
                  }}>
                  <span className="flex items-center justify-center rounded-full flex-shrink-0"
                    style={{ width: 24, height: 24, background: c.type === 'land' ? 'rgba(46,107,58,0.9)' : 'rgba(27,74,120,0.9)' }}>
                    {c.type === 'land'
                      ? <Home size={13} strokeWidth={2} style={{ color: MAP_COLOR_BOUNDARY_STROKE }} />
                      : <Droplets size={13} strokeWidth={2} style={{ color: MAP_COLOR_WATER_FILL }} />}
                  </span>
                  <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>{c.label}</span>
                  <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginLeft: 3 }}>{c.sub}</span>
                </div>
            ))}
            </>)}
          </>
        );
      })()}

      {/* ── Save-place naming sheet — name it + pick a label (sets the pin colour) ── */}
      {namingPlace && (
        <>
          <div className="fixed inset-0 z-[70]" style={{ background: 'rgba(6,16,10,0.55)', backdropFilter: 'blur(2px)' }}
            onClick={closePlaceNaming} aria-hidden="true" />
          <div className="fixed left-1/2 -translate-x-1/2 z-[71] w-full"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom))', maxWidth: 'min(420px, calc(100vw - 24px))' }}>
            <div className="rounded-2xl p-4 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 -4px 24px rgba(32,25,15,0.2)' }}>
              <div className="flex items-center gap-2 mb-3">
                <MapPin size={16} style={{ color: resolveColor({ label: placeLabel, color: customPlaceColor || undefined }) }} />
                <span className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>{editingPlaceId ? t('savePlaceSheetTitleEdit') : t('savePlaceSheetTitleNew')}</span>
              </div>
              <input value={placeName} onChange={(e) => setPlaceName(e.target.value)} autoFocus
                placeholder={t('savePlaceNamePlaceholder')}
                className="w-full font-sans rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-3"
                style={{ fontSize: 15, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
              <div className="text-xs font-sans uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{t('savePlaceLabelHeader')}</div>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {PLACE_LABELS.map((l) => {
                  const on = placeLabel === l.v && !customPlaceColor;
                  return (
                    <button key={l.v} onClick={() => { setPlaceLabel(l.v); setCustomPlaceColor(''); }}
                      className="flex flex-col items-center gap-1.5 py-2.5 rounded-xl font-sans font-semibold transition-all"
                      style={{ fontSize: 12, background: on ? l.color : 'rgba(226,216,196,0.4)', color: on ? '#fff' : '#5C5040', border: `1px solid ${on ? l.color : '#E2D8C4'}`, cursor: 'pointer' }}>
                      <MapPin size={16} style={{ color: on ? '#fff' : l.color }} />{l.name}
                    </button>
                  );
                })}
              </div>
              {/* Custom pin colour */}
              <div className="flex items-center gap-2 mb-4">
                <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600 }}>{t('savePlaceCustomColourLabel')}</span>
                <label className="flex items-center gap-2 flex-1 rounded-xl cursor-pointer transition-all"
                  style={{ padding: '6px 10px', background: customPlaceColor ? `${customPlaceColor}22` : 'rgba(226,216,196,0.3)', border: `1.5px solid ${customPlaceColor || '#E2D8C4'}` }}>
                  <input type="color" value={customPlaceColor || placeColor(placeLabel)} onChange={(e) => setCustomPlaceColor(e.target.value)}
                    className="w-6 h-6 rounded cursor-pointer" style={{ border: 'none', background: 'transparent', padding: 0 }} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: customPlaceColor ? '#20190F' : '#755942' }}>
                    {customPlaceColor ? customPlaceColor.toUpperCase() : t('savePlacePickColourPrompt')}
                  </span>
                  {customPlaceColor && (
                    <button onClick={(e) => { e.preventDefault(); setCustomPlaceColor(''); }}
                      style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)', fontSize: 18, lineHeight: 1 }}>×</button>
                  )}
                </label>
              </div>
              <div className="flex gap-2">
                <button onClick={closePlaceNaming}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  {t('savePlaceCancelButton')}
                </button>
                <button onClick={confirmSavePlace}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--color-forest-800)', border: 'none', color: 'var(--on-forest-800)', cursor: 'pointer' }}>
                  <Check size={15} />{t('savePlaceConfirmButton')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Name & categorise a drawn parcel / water store ── */}
      {shapeNaming && (
        <>
          <div className="fixed inset-0 z-[70]" style={{ background: 'rgba(6,16,10,0.55)', backdropFilter: 'blur(2px)' }}
            onClick={() => setShapeNaming(null)} aria-hidden="true" />
          <div className="fixed left-1/2 -translate-x-1/2 z-[71] w-full"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom))', maxWidth: 'min(420px, calc(100vw - 24px))' }}>
            <div className="rounded-2xl p-4 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 -4px 24px rgba(32,25,15,0.2)' }}>
              <div className="flex items-center gap-2 mb-3">
                {shapeNaming.type === 'water'
                  ? <Droplets size={16} style={{ color: 'var(--blue)' }} />
                  : <PenTool size={16} style={{ color: 'var(--color-forest-800)' }} />}
                <span className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>
                  {t(shapeNaming.type === 'water' ? 'shapeNamingTitleWater' : 'shapeNamingTitleLand')}
                </span>
              </div>
              <input value={shapeName} onChange={(e) => setShapeName(e.target.value)} autoFocus
                placeholder={t(shapeNaming.type === 'water' ? 'shapeNamingPlaceholderWater' : 'shapeNamingPlaceholderLand')}
                className="w-full font-sans rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-3"
                style={{ fontSize: 15, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
              <div className="text-xs font-sans uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{t('shapeNamingCategoryHeader')}</div>
              <div className="flex flex-wrap gap-2 mb-4">
                {SHAPE_CATEGORIES[shapeNaming.type].map((c) => {
                  const on = shapeCategory === c;
                  const accent = shapeNaming.type === 'water' ? '#235E86' : '#1F4D2B';
                  return (
                    <button key={c} onClick={() => setShapeCategory(on ? '' : c)}
                      className="px-3 py-2 rounded-xl font-sans font-semibold transition-all"
                      style={{ fontSize: 13, background: on ? accent : 'rgba(226,216,196,0.4)', color: on ? '#fff' : '#5C5040', border: `1px solid ${on ? accent : '#E2D8C4'}`, cursor: 'pointer' }}>
                      {c}
                    </button>
                  );
                })}
              </div>
              {savedPins.length > 0 && (
                <>
                  <div className="text-xs font-sans uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{t('shapeNamingLinkToPlaceHeader')}</div>
                  <div className="flex flex-wrap gap-2 mb-4">
                    {savedPins.map((pin) => {
                      const on = shapeNamePlaceId === pin.id;
                      return (
                        <button key={pin.id} onClick={() => setShapeNamePlaceId(on ? null : pin.id)}
                          className="flex items-center gap-1.5 rounded-full font-sans font-semibold transition-all"
                          style={{ fontSize: 12.5, padding: '5px 12px 5px 8px', background: on ? resolveColor(pin) : 'rgba(226,216,196,0.4)', color: on ? '#fff' : '#5C5040', border: `1px solid ${on ? resolveColor(pin) : '#E2D8C4'}`, cursor: 'pointer' }}>
                          <MapPin size={12} style={{ color: on ? '#fff' : resolveColor(pin) }} />
                          {pin.name}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
              <div className="flex gap-2">
                <button onClick={() => setShapeNaming(null)}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  {t('shapeNamingSkipButton')}
                </button>
                <button onClick={confirmShapeNaming}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--color-forest-800)', border: 'none', color: 'var(--on-forest-800)', cursor: 'pointer' }}>
                  <Check size={15} />{t('shapeNamingConfirmButton')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Water infrastructure point naming sheet ── */}
      {waterPointNaming && (
        <>
          <div className="fixed inset-0 z-[70]" style={{ background: 'rgba(6,16,10,0.55)', backdropFilter: 'blur(2px)' }}
            onClick={() => setWaterPointNaming(null)} aria-hidden="true" />
          <div className="fixed left-1/2 -translate-x-1/2 z-[71] w-full"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom))', maxWidth: 'min(420px, calc(100vw - 24px))' }}>
            <div className="rounded-2xl p-4 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 -4px 24px rgba(32,25,15,0.2)' }}>
              <div className="flex items-center gap-2 mb-3">
                <Pipette size={16} style={{ color: 'var(--blue)' }} />
                <span className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>
                  {t('waterPointNamingTitle')}
                </span>
              </div>
              <input value={wpName} onChange={(e) => setWpName(e.target.value)} autoFocus
                placeholder={t('waterPointNamingPlaceholder')}
                className="w-full font-sans rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-3"
                style={{ fontSize: 15, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
              <div className="text-xs font-sans uppercase tracking-wider mb-2" style={{ color: 'var(--text-muted)', letterSpacing: '0.08em' }}>{t('waterPointNamingTypeHeader')}</div>
              <div className="flex flex-wrap gap-2 mb-4">
                {WATER_POINT_CATEGORIES.map((c) => {
                  const on = wpCategory === c.v;
                  return (
                    <button key={c.v} onClick={() => setWpCategory(on ? '' : c.v)}
                      className="px-3 py-2 rounded-xl font-sans font-semibold transition-all"
                      style={{ fontSize: 13, background: on ? c.color : 'rgba(226,216,196,0.4)', color: on ? '#fff' : '#5C5040', border: `1px solid ${on ? c.color : '#E2D8C4'}`, cursor: 'pointer' }}>
                      {c.v}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <button onClick={() => {
                  deleteWaterPoint(waterPointNaming.id);
                  setWaterPoints(loadWaterPoints());
                  setWaterPointNaming(null);
                }}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: MAP_COLOR_ALERT, cursor: 'pointer' }}>
                  {t('waterPointNamingDeleteButton')}
                </button>
                <button onClick={() => setWaterPointNaming(null)}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  {t('waterPointNamingSkipButton')}
                </button>
                <button onClick={() => {
                  const updated: WaterPoint = { ...waterPointNaming, name: wpName.trim(), category: wpCategory as WaterPoint['category'] };
                  saveWaterPoint(updated);
                  setWaterPoints(loadWaterPoints());
                  setWaterPointNaming(null);
                }}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: '#235E86', border: 'none', color: '#fff', cursor: 'pointer' }}>
                  <Check size={15} />{t('waterPointNamingConfirmButton')}
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Site element rename/note sheet (mirrors the water point naming sheet) ── */}
      {elementEditing && (
        <>
          <div className="fixed inset-0 z-[70]" style={{ background: 'rgba(6,16,10,0.55)', backdropFilter: 'blur(2px)' }}
            onClick={() => { setElementEditing(null); setPendingDeleteElement(null); }} aria-hidden="true" />
          <div className="fixed left-1/2 -translate-x-1/2 z-[71] w-full"
            style={{ bottom: 'calc(72px + env(safe-area-inset-bottom))', maxWidth: 'min(420px, calc(100vw - 24px))' }}>
            <div className="rounded-2xl p-4 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 -4px 24px rgba(32,25,15,0.2)' }}>
              <div className="flex items-center gap-2 mb-3">
                <span style={{ fontSize: 18, lineHeight: 1 }} aria-hidden="true">{getElementMeta(elementEditing.type).icon}</span>
                <span className="font-display font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)' }}>
                  {getElementMeta(elementEditing.type).label}
                </span>
              </div>
              <input value={elName} onChange={(e) => setElName(e.target.value)} autoFocus
                placeholder={t('elementEditingNamePlaceholder').replace('{label}', getElementMeta(elementEditing.type).label)}
                className="w-full font-sans rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-3"
                style={{ fontSize: 15, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />

              {elementEditing.type === 'jojo_tank' && (
                <div className="mb-3">
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {TANK_SIZE_OPTIONS_L.map((l) => (
                      <button key={l} type="button" onClick={() => { setElLitres(l); setElTankCustomOpen(false); }}
                        className="px-3 py-1.5 rounded-full font-sans font-semibold"
                        style={elLitres === l ? { fontSize: 13, background: '#1F4D2B', border: '1px solid #1F4D2B', color: '#fff', cursor: 'pointer' } : { fontSize: 13, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        {numberLabel(l)} L
                      </button>
                    ))}
                    <button type="button" onClick={() => setElTankCustomOpen((o) => !o)}
                      className="px-3 py-1.5 rounded-full font-sans font-semibold"
                      style={elTankCustomOpen ? { fontSize: 13, background: '#1F4D2B', border: '1px solid #1F4D2B', color: '#fff', cursor: 'pointer' } : { fontSize: 13, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      {t('elementEditingCustomButton')}
                    </button>
                  </div>
                  {elTankCustomOpen && (
                    <input type="number" min={0} step={100} value={elLitres ?? ''}
                      onChange={(e) => setElLitres(Math.max(0, parseInt(e.target.value, 10) || 0))}
                      placeholder={t('elementEditingLitresPlaceholder')} autoFocus
                      className="w-full font-sans rounded-xl px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]"
                      style={{ fontSize: 14, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
                  )}
                </div>
              )}

              {elementEditing.type === 'tree' && (
                <div className="mb-3">
                  <div className="flex flex-wrap gap-1.5 mb-1.5">
                    {TREE_SPECIES_OPTIONS.map((s) => (
                      <button key={s} type="button" onClick={() => { setElSpecies(s); setElTreeCustomOpen(false); }}
                        className="px-3 py-1.5 rounded-full font-sans font-semibold"
                        style={elSpecies === s ? { fontSize: 13, background: '#1F4D2B', border: '1px solid #1F4D2B', color: '#fff', cursor: 'pointer' } : { fontSize: 13, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                        {s}
                      </button>
                    ))}
                    <button type="button" onClick={() => { setElTreeCustomOpen((o) => !o); setElSpecies(''); }}
                      className="px-3 py-1.5 rounded-full font-sans font-semibold"
                      style={elTreeCustomOpen ? { fontSize: 13, background: '#1F4D2B', border: '1px solid #1F4D2B', color: '#fff', cursor: 'pointer' } : { fontSize: 13, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      {t('elementEditingOtherButton')}
                    </button>
                  </div>
                  {elTreeCustomOpen && (
                    <input type="text" value={elSpecies} onChange={(e) => setElSpecies(e.target.value)}
                      placeholder={t('elementEditingSpeciesPlaceholder')} autoFocus
                      className="w-full font-sans rounded-xl px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-1.5"
                      style={{ fontSize: 14, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
                  )}
                  <div className="flex items-center justify-between px-0.5">
                    <span className="font-sans" style={{ fontSize: 13, color: 'var(--text-muted)' }}>{t('elementEditingHowMany')}</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setElCount((c) => Math.max(1, c - 1))}
                        aria-label={lang === 'zu'
                          ? `${t('elementCountFewerZuDraft')}. ${translate('zu', 'designStudioZuluDraftBadge')} / unreviewed isiZulu draft. English: ${translate('en', 'elementCountFewer')}`
                          : t('elementCountFewer')}
                        className="flex items-center justify-center rounded-lg u-tap-target"
                        style={{ width: 28, height: 28, background: 'var(--bg-1)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer', '--tap-inset': '-8px' } as React.CSSProperties}>
                        <Minus size={14} />
                      </button>
                      <span className="font-sans font-semibold w-6 text-center" style={{ fontSize: 15, color: 'var(--text-primary)' }}>{elCount}</span>
                      <button type="button" onClick={() => setElCount((c) => c + 1)}
                        aria-label={lang === 'zu'
                          ? `${t('elementCountMoreZuDraft')}. ${translate('zu', 'designStudioZuluDraftBadge')} / unreviewed isiZulu draft. English: ${translate('en', 'elementCountMore')}`
                          : t('elementCountMore')}
                        className="flex items-center justify-center rounded-lg u-tap-target"
                        style={{ width: 28, height: 28, background: 'var(--bg-1)', border: '1px solid #D8CBB2', color: 'var(--text-secondary)', cursor: 'pointer', '--tap-inset': '-8px' } as React.CSSProperties}>
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <input value={elNote} onChange={(e) => setElNote(e.target.value)}
                placeholder={t('elementEditingNotePlaceholder')}
                className="w-full font-sans rounded-xl px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)] mb-4"
                style={{ fontSize: 15, background: 'var(--input-bg)', border: '1px solid #D8CBB2', color: 'var(--text-primary)' }} />
              <div className="flex gap-2">
                <button onClick={() => requestDeleteElement(elementEditing.id)}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={pendingDeleteElement === elementEditing.id
                    ? { fontSize: 14, background: MAP_COLOR_ALERT, border: '1px solid ${MAP_COLOR_ALERT}', color: '#fff', cursor: 'pointer' }
                    : { fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: MAP_COLOR_ALERT, cursor: 'pointer' }}>
                  {pendingDeleteElement === elementEditing.id ? t('mapDeleteConfirmShort') : t('mapDeleteButton')}
                </button>
                <button onClick={() => { setElementEditing(null); setPendingDeleteElement(null); }}
                  className="px-4 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: 'var(--bg-1)', border: '1px solid var(--border)', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  {t('waterPointNamingSkipButton')}
                </button>
                <button onClick={() => {
                  const updated: SiteElement = {
                    ...elementEditing,
                    label: elName.trim() || undefined,
                    note: elNote.trim() || undefined,
                    litres: elementEditing.type === 'jojo_tank' ? elLitres : elementEditing.litres,
                    species: elementEditing.type === 'tree' ? (elSpecies.trim() || undefined) : elementEditing.species,
                    count: elementEditing.type === 'tree' ? elCount : elementEditing.count,
                  };
                  const saved = saveSiteElement(siteIdForElements, updated);
                  if (!saved) return;
                  setSiteElements(loadSiteElements(siteIdForElements));
                  setElementEditing(null);
                  setPendingDeleteElement(null);
                }}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl font-sans font-semibold" style={{ fontSize: 14, background: getElementMeta(elementEditing.type).color, border: 'none', color: '#fff', cursor: 'pointer' }}>
                  <Check size={15} />Save
                </button>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── Lima's quick guide (coach-marks) — plain-language tool tips ── */}
      {guideOpen && (
        <>
          <div className="fixed inset-0 z-[72]" style={{ background: 'rgba(6,16,10,0.55)', backdropFilter: 'blur(2px)' }}
            onClick={() => setGuideOpen(false)} aria-hidden="true" />
          <div className="fixed left-1/2 -translate-x-1/2 z-[73] w-full px-3"
            style={{ top: '50%', transform: 'translate(-50%, -50%)', maxWidth: 'min(420px, calc(100vw - 24px))' }}>
            <div className="rounded-2xl p-5 font-sans" style={{ background: 'var(--bg-1)', border: '1px solid var(--border)', boxShadow: '0 12px 40px rgba(32,25,15,0.28)', maxHeight: 'calc(100dvh - 24px)', overflowY: 'auto' }}>
              {/* Lima header */}
              <div className="flex items-center gap-2.5 mb-1">
                <div className="flex items-center justify-center rounded-xl flex-shrink-0" style={{ width: 36, height: 36, background: '#1F4D2B' }}>
                  <Sprout size={20} style={{ color: MAP_COLOR_BOUNDARY_FILL }} strokeWidth={1.7} />
                </div>
                <div>
                  <div className="font-display italic font-semibold" style={{ fontSize: 16, color: 'var(--text-primary)', lineHeight: 1.1 }}>Lima</div>
                  <div className="font-sans" style={{ fontSize: 12, color: 'var(--text-muted)' }}>{t('mapGuideHeading')}</div>
                </div>
              </div>
              <p className="font-sans mb-3" style={{ fontSize: 13.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {t('mapGuideIntro')}
              </p>
              {lang === 'zu' && (
                <p className="font-sans mb-3" style={{ fontSize: 12.5, color: '#765A18', lineHeight: 1.4 }}>
                  {t('mapGuideZuluDraftNotice')}
                </p>
              )}

              {/* Tool tips */}
              <div className="space-y-2.5 mb-4">
                {([
                  [Search, 'mapGuideSearchTitle', 'mapGuideSearchDescription'],
                  [PenTool, 'mapGuideBoundaryTitle', 'mapGuideBoundaryDescription'],
                  [Droplets, 'mapGuideHarvestTitle', 'mapGuideHarvestDescription'],
                  [Pipette, 'mapGuideWaterPointTitle', 'mapGuideWaterPointDescription'],
                  [MapPin, 'mapGuidePlaceTitle', 'mapGuidePlaceDescription'],
                  [Layers, 'mapGuideLayersTitle', 'mapGuideLayersDescription'],
                ] as const).map(([Icon, title, desc], i) => (
                  <div key={i} className="flex gap-3 items-start">
                    <div className="flex items-center justify-center rounded-lg flex-shrink-0 mt-0.5" style={{ width: 30, height: 30, background: 'rgba(31,77,43,0.08)' }}>
                      <Icon size={16} style={{ color: 'var(--color-forest-800)' }} strokeWidth={1.8} />
                    </div>
                    <div className="min-w-0">
                      <div className="font-display font-semibold" style={{ fontSize: 14, color: 'var(--text-primary)', lineHeight: 1.2 }}>{t(title)}</div>
                      <div className="font-sans" style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.4 }}>{t(desc)}</div>
                    </div>
                  </div>
                ))}
              </div>

              <button onClick={() => setGuideOpen(false)}
                className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-sans font-semibold"
                style={{ fontSize: 15, background: 'var(--color-forest-800)', border: 'none', color: 'var(--on-forest-800)', cursor: 'pointer' }}>
                <Check size={15} />{t('mapGuideClose')}
              </button>
            </div>
          </div>
        </>
      )}
      </div>
    </div>
  );
}
