import { CONTOUR_FLOOR, contourCenter, downhillCenter, rainTerrain, type RainLayout } from '@/lib/swale-practice';

export const EDGE = 5.05;
export const SOIL_BASE = -1.27;
export const profileCrossX = -1.2;

export function cutSample(layout: RainLayout, along: number, depth = 0) {
  const z = layout === 'contour' ? contourCenter(profileCrossX) + along : along;
  const x = layout === 'contour' ? profileCrossX + depth : downhillCenter(z) + depth;
  return rainTerrain(layout, x, z);
}

export function contourWaterLevel(pool: number) {
  return CONTOUR_FLOOR + .26 * pool;
}

export function waterEdge(x: number, level: number, side: -1 | 1) {
  const center = contourCenter(x);
  let near = 0, far = 1.12;
  for (let i = 0; i < 13; i++) {
    const middle = (near + far) / 2;
    if (rainTerrain('contour', x, center + side * middle) < level) near = middle;
    else far = middle;
  }
  return center + side * near;
}
