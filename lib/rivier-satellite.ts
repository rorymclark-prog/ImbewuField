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
export function rivierSatelliteFrame(frame: BasemapFrame) {
  const { centerLng, centerLat, zoom, imgW, imgH } = frame;
  const unproject = makeMercatorUnprojector(centerLng, centerLat, zoom, imgW, imgH);
  const [west, north] = rivierGround(unproject([0, 0]));
  const [east, south] = rivierGround(unproject([1, 1]));
  const lat = (north + south) / 2;
  const height = (north - south) / Math.cos(lat * Math.PI / 180) * imgW / (east - west);
  return {
    centerLng: (west + east) / 2, centerLat: lat,
    zoom: Math.log2(360 * imgW / (512 * (east - west))),
    imgW, imgH: Math.round(height),
  };
}
