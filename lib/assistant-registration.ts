// A source photo is evidence, not a survey. This fit records where known image controls land;
// it never moves saved design points, calibrates metres, or fills unphotographed ground.
export type RegistrationControl = { source: [number, number]; target: [number, number] };
export type AffineRegistration = { matrix: [number, number, number, number, number, number]; rmsPixels: number; maxErrorPixels: number; controls: RegistrationControl[] };
function solve(matrix: number[][], values: number[]): number[] {
  const rows = matrix.map((r, i) => [...r, values[i]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    if (Math.abs(rows[pivot][col]) < 1e-10) throw Error('Choose controls spread across the photograph, away from one straight line.');
    [rows[pivot], rows[col]] = [rows[col], rows[pivot]];
    const scale = rows[col][col]; for (let k = col; k < 4; k++) rows[col][k] /= scale;
    for (let row = 0; row < 3; row++) if (row !== col) { const factor = rows[row][col]; for (let k = col; k < 4; k++) rows[row][k] -= factor * rows[col][k]; }
  }
  return rows.map(r => r[3]);
}
export function fitPhotoRegistration(controls: RegistrationControl[], sourceWidth: number, sourceHeight: number, targetWidth: number, targetHeight: number): AffineRegistration {
  if (![sourceWidth,sourceHeight,targetWidth,targetHeight].every(n => Number.isFinite(n) && n > 0 && n <= 30000) || controls.length < 3 || controls.length > 20) throw Error('Use 3–20 observed controls and valid image/frame dimensions.');
  const normal = [[0,0,0],[0,0,0],[0,0,0]], vx = [0,0,0], vy = [0,0,0];
  for (const control of controls) {
    const { source: [x,y], target: [u,v] } = control;
    if (![x,y,u,v].every(Number.isFinite) || x < 0 || y < 0 || x > sourceWidth || y > sourceHeight || u < 0 || v < 0 || u > targetWidth || v > targetHeight) throw Error('Each control must lie on the source photo and reference frame.');
    const row = [x / sourceWidth, y / sourceHeight, 1];
    for (let i = 0; i < 3; i++) { vx[i] += row[i] * u; vy[i] += row[i] * v; for (let j = 0; j < 3; j++) normal[i][j] += row[i] * row[j]; }
  }
  const a = solve(normal, vx), b = solve(normal, vy);
  const matrix: AffineRegistration['matrix'] = [a[0]/sourceWidth,b[0]/sourceWidth,a[1]/sourceHeight,b[1]/sourceHeight,a[2],b[2]];
  if (Math.abs(matrix[0]*matrix[3]-matrix[1]*matrix[2]) < 1e-12) throw Error('These controls collapse the photo. Check the matched landmarks.');
  const errors = controls.map(({ source: [x,y], target: [u,v] }) => Math.hypot(matrix[0]*x+matrix[2]*y+matrix[4]-u,matrix[1]*x+matrix[3]*y+matrix[5]-v));
  return { matrix, rmsPixels: Math.sqrt(errors.reduce((sum, e) => sum + e*e, 0)/errors.length), maxErrorPixels: Math.max(...errors), controls: controls.map(c => ({ source: [...c.source], target: [...c.target] })) };
}

// A comparison overlay may stop at the edge of the garden. A working background
// must cover every corner without reflection or invented pixels outside the photo.
export function coversStudioFrame(matrix: number[], width: number, height: number, frame: {imgW:number;imgH:number}) {
  if (!Array.isArray(matrix) || matrix.length !== 6 || !matrix.every(Number.isFinite) ||
      ![width,height,frame.imgW,frame.imgH].every(n=>Number.isSafeInteger(n) && n > 0 && n <= 30000)) return false;
  const [a,b,c,d,e,f] = matrix;
  const det = a*d-b*c;
  if (!Number.isFinite(det) || det < 1e-12) return false;
  // Affine transforms preserve convexity. Only floating point noise at a matched edge is allowed.
  const eps = 1e-7;
  return [0,frame.imgW].every(x => [0,frame.imgH].every(y => {
    const u = (d*(x-e)-c*(y-f))/det;
    const v = (a*(y-f)-b*(x-e))/det;
    return u >= -eps && v >= -eps && u <= width+eps && v <= height+eps;
  }));
}

// A durable registration ID is a locator only. Never persist a download credential.
export const registeredBasePrefix = 'imbewu-registration:';
export function registeredBaseId(url: string) {
  const id = url.slice(registeredBasePrefix.length);
  return url.startsWith(registeredBasePrefix) && /^[a-f0-9]{64}$/.test(id) ? id : null;
}

// Some rotated drone exports fill the unphotographed corner with solid grey.
// Require a straight diagonal between two edges, a flat interior and a different
// exterior. A roof, a shadow or just a dark photograph must not become a hole.
export function photoFootprint({ data, width, height }: { data: ArrayLike<number>; width: number; height: number }): string | undefined {
  if (width < 64 || height < 64) return;
  const points: number[][] = [];
  for (const [x, y, dx, dy] of [[0, 0, 1, 1], [1, 0, -1, 1], [1, 1, -1, -1], [0, 1, 1, -1]]) {
    const index = (u: number, v: number) => 4 * ((y * (height - 1) + dy * v) * width + x * (width - 1) + dx * u);
    const start = index(0, 0);
    const grey = data[start];
    const blank = (u: number, v: number) => {
      const i = index(u, v);
      return data[i + 3] === 255 && Math.abs(data[i] - grey) <= 4
        && Math.abs(data[i + 1] - grey) <= 4 && Math.abs(data[i + 2] - grey) <= 4;
    };
    let w = 0, h = 0;
    if (grey <= 72 && blank(0, 0)) {
      while (w < width && blank(w, 0)) w++;
      while (h < height && blank(0, h)) h++;
    }
    let wedge = w >= 12 && h >= 12 && w < width - 6 && h < height - 6;
    // A JPEG ripple on either axis can shorten a run by several pixels. Fit
    // both intercepts from the interior scanlines, then check every row below.
    // Never use a fit to excuse a textured interior or a non-diagonal edge.
    if (wedge && h >= 32 && w >= 32) {
      let sum = 0, moment = 0, variance = 0, rows = 0;
      const inset = Math.floor(h / 8);
      for (let v = inset; v < h - inset; v++) {
        let run = 0;
        while (run < width && blank(run, v)) run++;
        const offset = v - (h - 1) / 2;
        sum += run;
        moment += offset * run;
        variance += offset * offset;
        rows++;
      }
      const slope = moment / variance;
      const across = Math.round(sum / rows - slope * (h - 1) / 2);
      const down = Math.round(-across / slope);
      if (Math.abs(across - w) <= 8 && Math.abs(down - h) <= 8 &&
          across < width - 6 && down < height - 6) {
        w = across;
        h = down;
      }
    }
    let extent = 1;
    if (wedge) {
      for (let v = 0; v < h; v++) {
        const edge = Math.round(w * (1 - v / h));
        // Allow a wider compression fringe only on the fitted diagonals.
        const inner = edge - (w >= 32 && h >= 32 ? 8 : 5);
        for (let u = 0; u < inner; u++) {
          if (!blank(u, v)) { wedge = false; break; }
        }
        // A JPEG edge may start a few pixels early on the first scanline.
        // Measure the diagonal across all rows rather than amplifying that error.
        for (let u = Math.max(0, edge - 5); u < edge + 5; u++) {
          if (blank(u, v)) extent = Math.max(extent, (u + 1) / w + (v + 1) / h);
        }
        if (!wedge || blank(edge + 5, v)) { wedge = false; break; }
      }
    }
    if (!wedge) points.push([x, y]);
    else {
      // Allow for the compressed edge pixels. Coordinates are fractions of
      // the original image, before its existing registration transform.
      const alongX = [x + dx * Math.min(1, (w * extent + 1) / width), y];
      const alongY = [x, y + dy * Math.min(1, (h * extent + 1) / height)];
      points.push(...(dx === dy ? [alongY, alongX] : [alongX, alongY]));
    }
  }
  return points.length > 4 ? points.map(point => point.join(',')).join(' ') : undefined;
}
