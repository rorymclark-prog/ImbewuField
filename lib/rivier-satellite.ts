import type { BasemapFrame } from './basemap-imagery';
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
