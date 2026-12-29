import { completeMonthlyRainfallMm } from '../../../lib/climate-temperature';
import { bearingToUnitVector } from '../../../lib/sector';
import { label } from './map-text';
import type { analyseSite } from './site-analysis';

type Analysis = ReturnType<typeof analyseSite>;
type Rain = { monthlyMm: number[]; source: string; basis: string };
type Point = [number, number];

const ink = '#143e33';
const gold = '#9b5b13';
const cream = '#fff6e3';
const centerX = 492;
const centerY = 524;
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const windSources: Record<Analysis['wind']['regionalSectors'][number]['sourceKey'], string> = {
  kruger2014: 'Kruger (2014)',
  'ams-bergwind': 'AMS Glossary of Meteorology',
  tshabalala2023: 'Tshabalala et al. (2023)',
};

function at(bearing: number, radius: number): Point {
  const [x, y] = bearingToUnitVector(bearing);
  return [centerX + x * radius, centerY + y * radius];
}

function point([x, y]: Point) {
  return `${x.toFixed(2)},${y.toFixed(2)}`;
}

function line(start: Point, end: Point, color: string, width: number, dash = '') {
  return `<path d="M${point(start)} L${point(end)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
}

function windArrow(bearing: number) {
  const tail = at(bearing, 290);
  const tip = at(bearing, 213);
  const [dx, dy] = bearingToUnitVector(bearing);
  const left: Point = [tip[0] + dx * 23 - dy * 11, tip[1] + dy * 23 + dx * 11];
  const right: Point = [tip[0] + dx * 23 + dy * 11, tip[1] + dy * 23 - dx * 11];
  const triangle = [tip, left, right].map(point).join(' ');
  return (
    line(tail, at(bearing, 232), cream, 12) +
    line(tail, at(bearing, 232), ink, 7) +
    `<polygon points="${triangle}" fill="${ink}" stroke="${cream}" stroke-width="2" stroke-linejoin="round"/>`
  );
}

function concise(value: string) {
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  return [...text].length > 40 ? [...text].slice(0, 39).join('') + '…' : text;
}

function millimetres(value: number) {
  return value >= 1e5 || (value > 0 && value < 0.1)
    ? value.toPrecision(3)
    : new Intl.NumberFormat('en', { maximumFractionDigits: 1 }).format(value);
}

export function sectorDiagram(analysis: Analysis, rain: Rain | null): { overlay: string; panel: string } {
  const overlay: string[] = [];
  const panel: string[] = [];
  let y = 167;
  function text(value: string, size = 17, bold = false) {
    panel.push(label(1007, y, value, size, ink, bold));
    y += size + 8;
  }

  if (analysis.sun.usable) {
    text('Solstice sun', 24, true);
    for (const path of [analysis.sun.summer, analysis.sun.winter].sort((a, b) =>
      a.season === b.season ? 0 : a.season === 'june' ? -1 : 1,
    )) {
      if (path.sunriseAzDeg === null || path.sunsetAzDeg === null) continue;
      const june = path.season === 'june';
      const dash = june ? '5 5' : '';
      // Keep sun ticks outside the inward wind arrows so both read over map linework.
      for (const bearing of [path.sunriseAzDeg, path.sunsetAzDeg]) {
        const inner = at(bearing, 345);
        const outer = at(bearing, 386);
        overlay.push(line(inner, outer, cream, 10), line(inner, outer, gold, 5, dash));
      }
      panel.push(line([1008, y - 6], [1042, y - 6], gold, 4, dash));
      const noonSide = path.noonSide === 'overhead' ? 'overhead' : path.noonSide === 'N' ? 'north' : 'south';
      panel.push(
        label(
          1053,
          y,
          `${june ? 'June' : 'December'} noon · ${path.noonAltitudeDeg.toFixed(1)}° · ${noonSide}`,
          17,
          ink,
          true,
        ),
      );
      y += 24;
      text(`Rise ${path.sunriseAzDeg.toFixed(1)}° · Set ${path.sunsetAzDeg.toFixed(1)}°`, 15);
    }
    text('True north bearings · unobstructed horizon', 15);
    y += 12;
  }

  const regional = analysis.wind.regionalSectors;
  const local = analysis.wind.localObservation;
  if (regional.length || local) {
    text('Wind direction', 24, true);
    if (regional.length) {
      text('Map arrows · regional assumptions', 16, true);
      for (const bearing of new Set(regional.map((wind) => wind.bearingDeg))) overlay.push(windArrow(bearing));
      for (const wind of regional) {
        const name = wind.title.toLowerCase();
        text(`${wind.fromLabel} · ${name[0].toUpperCase()}${name.slice(1)}`, 16);
      }
      for (const source of new Set(regional.map((wind) => windSources[wind.sourceKey]))) {
        text(`Source · ${source}`, 15);
      }
    }
    if (local) {
      const observed = [
        local.prevailingFrom && `usual from ${local.prevailingFrom}`,
        local.strongestFrom && `strongest from ${local.strongestFrom}`,
      ]
        .filter(Boolean)
        .join(' · ');
      text('Grower observation', 16, true);
      text(observed, 16);
    }
    y += 12;
  }

  if (rain && completeMonthlyRainfallMm(rain.monthlyMm)) {
    text('Monthly rainfall in mm', 24, true);
    const maximum = Math.max(...rain.monthlyMm);
    const readings = rain.monthlyMm.map(millimetres);
    // Decimal readings can exceed a 33px column. Keep all twelve on the same scale
    // and reserve a separate number column instead of dropping the wettest months.
    if (readings.some(reading => reading.length > 4)) {
      for (const [index, mm] of rain.monthlyMm.entries()) {
        const x = index < 6 ? 1007 : 1217;
        const row = y + (index % 6) * 23;
        const width = maximum > 0 ? (mm / maximum) * 84 : 0;
        panel.push(label(x, row + 13, months[index], 13, ink));
        panel.push(`<rect x="${x + 33}" y="${row + 3}" width="84" height="10" rx="2" fill="#eee5d6"/>`);
        if (width > 0)
          panel.push(`<rect x="${x + 33}" y="${row + 3}" width="${width}" height="10" rx="2" fill="#ad6b22"/>`);
        panel.push(label(x + 189, row + 13, readings[index], 13, ink, true, 'end'));
      }
    } else {
      const baseline = y + 100;
      panel.push(line([1007, y + 7], [1406, y + 7], '#ddc8a9', 1));
      panel.push(line([1007, baseline], [1406, baseline], '#bda682', 1));
      for (const [index, mm] of rain.monthlyMm.entries()) {
        const x = 1024 + index * 33;
        const height = maximum > 0 ? (mm / maximum) * 93 : 0;
        if (height > 0)
          panel.push(
            `<rect x="${x - 9}" y="${baseline - height}" width="18" height="${height}" rx="2" fill="#ad6b22"/>`,
          );
        panel.push(label(x, baseline - height - 6, readings[index], 12, ink, true, 'middle'));
        panel.push(label(x, baseline + 21, months[index], 13, ink, false, 'middle'));
      }
    }
    y += 148;
    if (rain.source.trim()) text(`Source · ${concise(rain.source)}`, 15);
    if (rain.basis.trim()) text(`Basis · ${concise(rain.basis)}`, 15);
  }

  return { overlay: overlay.join(''), panel: panel.join('') };
}
