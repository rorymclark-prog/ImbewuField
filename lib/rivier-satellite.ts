import { ESRI_ATTRIBUTION, MAPBOX_ATTRIBUTION, type BasemapFrame, type BasemapProvider } from './basemap-imagery';
import { makeMercatorUnprojector } from './design-canvas';
import { RIVIER_UITSIG_SITE } from './rivier-uitsig-layout';

// Inverse of the original KML's local tangent plane. Fitted to the four
// field rings, independent of the farm's illustrative beds and practice ID.
export function rivierGround([lng, lat]: [number, number]): [number, number] {
  const east = (lng - RIVIER_UITSIG_SITE.lon) * 111320 * Math.cos(RIVIER_UITSIG_SITE.lat * Math.PI / 180);
  const north = (lat - RIVIER_UITSIG_SITE.lat) * 111320;
  return [30.09999997 + east / 97035.852, -29.427964143 + north / 110840.483];
}

// Preserve the drawing's metres on BOTH axes. Mercator has a different
// scale at the real latitude and the KML uses unequal metres per degree.
export function rivierSatelliteFrame(frame: BasemapFrame, wide = false) {
  const { centerLng, centerLat, zoom, imgW, imgH } = frame;
  const unproject = makeMercatorUnprojector(centerLng, centerLat, zoom, imgW, imgH);
  const [west, north] = rivierGround(unproject([0, 0]));
  const [east, south] = rivierGround(unproject([1, 1]));
  const lat = (north + south) / 2;
  const height = (north - south) / Math.cos(lat * Math.PI / 180) * imgW / (east - west);
  return {
    centerLng: (west + east) / 2, centerLat: lat,
    // Sample twice the ground in both directions while retaining the same pixel budget.
    zoom: Math.log2(360 * imgW / (512 * (east - west))) - (wide ? 1 : 0),
    imgW, imgH: Math.round(height),
  };
}

// A camera target only. The farmer chooses their own pin and corners on the real map.
export const RIVIER_MAP_LINK = '/farmer?locate=rivier-uitsig';
export const RIVIER_MAP_CAMERA = { longitude: 30.1026, latitude: -29.42726, zoom: 14.2 };

// Esri World Imagery Metadata 2026_r11, layer 5, SRC_DATE for a point inside
// each field. This archive is a reference, never a timestamp for a live tile.
export const RIVIER_IMAGE_NOTE = 'Esri’s November 2026 archive shows 23 March 2025 near V01 and 15 July 2025 near F01–F03. Live tiles may change.';
export const RIVIER_MAPBOX_DATE_NOTE = 'Mapbox capture date unknown.';
export const RIVIER_DOCK_MIN_WIDTH = 960;
const RIVIER_CANVAS_MIN_GUTTER = 380;

export interface RivierImageryProvenance {
  active?: BasemapProvider;
  providerLabel: string;
  captureDateNote: string;
  fallbackNotice: string | null;
}

/**
 * Single source of truth for provider name & capture-date honesty inside RivierLayers.
 * Always names the active provider when loaded, flags Esri->Mapbox failover (e.g. ArcGIS 498),
 * and states clearly when capture dates are reference archive dates vs unknown.
 */
export function describeRivierImageryProvenance(input: {
  satellite: boolean;
  safe: boolean;
  loading: boolean;
  failed: boolean;
  alternative: boolean;
  canCompare: boolean;
  credit?: string;
  imageryError?: string;
}): RivierImageryProvenance {
  if (input.safe) {
    return {
      providerLabel: 'Paper (safe mode)',
      captureDateNote: 'Satellite imagery is paused in safe mode.',
      fallbackNotice: null,
    };
  }
  if (!input.satellite) {
    return {
      providerLabel: 'Paper',
      captureDateNote: '',
      fallbackNotice: null,
    };
  }
  if (input.failed) {
    return {
      providerLabel: 'Satellite unavailable',
      captureDateNote: 'Showing outlines and beds on paper. Tap Satellite to retry.',
      fallbackNotice: input.imageryError ?? null,
    };
  }
  if (!input.credit) {
    return {
      providerLabel: input.alternative ? 'Mapbox (loading…)' : 'Esri / Mapbox (loading…)',
      captureDateNote: '',
      fallbackNotice: null,
    };
  }
  if (input.credit === MAPBOX_ATTRIBUTION) {
    const fellBackFromEsri = !input.alternative && input.canCompare;
    return {
      active: 'mapbox',
      providerLabel: input.credit,
      captureDateNote: RIVIER_MAPBOX_DATE_NOTE,
      fallbackNotice: !fellBackFromEsri ? null : input.loading ? 'Trying Esri…'
        : (input.imageryError ?? 'Esri unavailable.') + ' Showing Mapbox. Tap Esri to retry.',
    };
  }
  if (input.credit !== ESRI_ATTRIBUTION) {
    return { providerLabel: input.credit, captureDateNote: 'Capture date unknown.', fallbackNotice: null };
  }
  return {
    active: 'esri',
    providerLabel: input.credit,
    captureDateNote: RIVIER_IMAGE_NOTE,
    fallbackNotice: !input.alternative ? null : input.loading ? 'Trying Mapbox…'
      : (input.imageryError ?? 'Mapbox unavailable.') + ' Showing Esri. Tap Mapbox to retry.',
  };
}

/**
 * Keeps the right-hand Layers panel and left-hand Elements panel usable on narrower desktops
 * (>= 960 px) without collapsing the drawing canvas below 380 px or shrinking below panel mins.
 */
export function computeRivierDesktopPanelLayout(
  viewportWidth: number,
  layout: { elements: number; layers: number },
  bounds: { elementsMin: number; elementsMax: number; layersMin: number; layersMax: number },
): { elements: number; layers: number; layersMax: number } {
  const dockedGaps = 48;
  const layersMaxForViewport = Math.max(
    bounds.layersMin,
    Math.min(bounds.layersMax, viewportWidth - bounds.elementsMin - RIVIER_CANVAS_MIN_GUTTER - dockedGaps),
  );
  const layers = Math.round(Math.min(layersMaxForViewport, Math.max(bounds.layersMin, layout.layers)));
  const elementsMaxForViewport = Math.max(
    bounds.elementsMin,
    Math.min(bounds.elementsMax, viewportWidth - layers - RIVIER_CANVAS_MIN_GUTTER - dockedGaps),
  );
  const elements = Math.round(Math.min(elementsMaxForViewport, Math.max(bounds.elementsMin, layout.elements)));
  return { elements, layers, layersMax: layersMaxForViewport };
}
