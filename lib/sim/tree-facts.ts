// Growth and fruit figures for the trees a design can hold, keyed by catalogue id.
//
// Picking months and years to first crop come from lib/perennial-harvest (sourced
// South African research) when it has them. Everything in TREE_EXAMPLES is an
// EXAMPLE ASSUMPTION: sizes, growth time, crown shape, fruit colour, kilograms and
// prices. None of it is measured at any site. The officer should replace it.

import { perennialHarvestFor, speciesIdForPlaced } from '../perennial-harvest';
import type { PlacedItem } from '../design-canvas';
import type { Basis, SimTree } from './types';

export interface TreeExample {
  heightM: number;
  yearsToMature: number;
  deciduous: boolean;
  form: SimTree['form'];
  fruitColor?: string;
  product: string;
  firstCropYear: number;
  fullBearingYear: number;
  /** Kilograms per plant per year at full bearing, low and high. */
  kg: [number, number];
  /** Rand per kilogram, low and high. */
  rand: [number, number];
}

const t = (
  heightM: number, yearsToMature: number, deciduous: boolean, form: SimTree['form'], fruitColor: string | undefined,
  firstCropYear: number, fullBearingYear: number, kg: [number, number], rand: [number, number], product = 'fruit',
): TreeExample => ({ heightM, yearsToMature, deciduous, form, fruitColor, product, firstCropYear, fullBearingYear, kg, rand });

export const TREE_EXAMPLES: Record<string, TreeExample> = {
  tree_citrus: t(4, 8, false, 'round', '#f59e0b', 3, 7, [20, 60], [8, 18]),
  tree_orange: t(4, 8, false, 'round', '#f59e0b', 3, 7, [20, 60], [8, 18]),
  tree_lemon: t(4, 8, false, 'round', '#facc15', 3, 7, [20, 60], [8, 18]),
  tree_grapefruit: t(5, 8, false, 'round', '#fbbf24', 3, 7, [20, 60], [6, 14]),
  tree_mango: t(8, 12, false, 'round', '#f59e0b', 4, 8, [20, 60], [8, 20]),
  tree_avocado: t(8, 10, false, 'round', '#3f6212', 3, 7, [15, 50], [15, 35]),
  tree_macadamia: t(9, 12, false, 'upright', '#92400e', 5, 9, [3, 12], [30, 70], 'nuts'),
  tree_guava: t(4, 6, false, 'round', '#d9f99d', 2, 6, [15, 40], [8, 18]),
  tree_litchi: t(7, 12, false, 'round', '#be123c', 5, 9, [15, 50], [20, 45]),
  tree_pawpaw: t(3.5, 3, false, 'palm', '#fb923c', 2, 3, [15, 35], [8, 18]),
  tree_moringa: t(4, 3, true, 'upright', undefined, 1, 2, [1, 4], [10, 30], 'leaves'),
  tree_natal_plum: t(2.5, 5, false, 'round', '#b91c1c', 3, 5, [2, 8], [10, 30]),
  tree_wild_plum: t(7, 12, true, 'round', '#b91c1c', 5, 10, [10, 40], [5, 15]),
  tree_waterberry: t(8, 12, false, 'round', '#581c87', 5, 10, [10, 30], [5, 15]),
  tree_marula: t(10, 15, true, 'round', '#eab308', 7, 12, [50, 200], [3, 8]),
  tree_kei_apple: t(4, 6, false, 'round', '#f59e0b', 3, 6, [5, 15], [10, 25]),
  tree_indigenous: t(8, 15, false, 'round', undefined, 0, 0, [0, 0], [0, 0], 'no crop counted'),
  tree_apple: t(4, 8, true, 'round', '#dc2626', 3, 7, [15, 40], [10, 22]),
  tree_pear: t(5, 8, true, 'upright', '#a3e635', 4, 8, [15, 40], [10, 22]),
  tree_plum: t(4, 6, true, 'round', '#7e22ce', 3, 6, [10, 30], [12, 28]),
  tree_peach: t(3.5, 6, true, 'round', '#fb7185', 3, 6, [15, 40], [10, 25]),
  tree_fig: t(4, 8, true, 'flat', '#6b21a8', 3, 6, [8, 25], [20, 45]),
  tree_pomegranate: t(3, 6, true, 'round', '#be123c', 3, 6, [8, 20], [15, 35]),
  tree_olive: t(4, 10, false, 'round', '#365314', 4, 9, [5, 20], [15, 35]),
  tree_other: t(5, 8, false, 'round', undefined, 0, 0, [0, 0], [0, 0], 'no crop counted'),
  banana_clump: t(3, 2, false, 'palm', '#facc15', 2, 3, [15, 40], [8, 16]),
  banana_circle: t(3, 2, false, 'palm', '#facc15', 2, 3, [30, 90], [8, 16]),
};

export interface TreeInfo {
  tree: SimTree;
  example: TreeExample;
  fullBearingYear: number;
  /** Where the picking months came from; null when none are recorded. */
  monthsSource: string | null;
  monthsBasis: Basis;
  /** Where the first crop year came from; null when it is an example. */
  firstCropSource: string | null;
}

export function treeInfo(item: Pick<PlacedItem, 'defId' | 'speciesId' | 'speciesHeightM' | 'speciesWidthM' | 'wM'>, defWidthM: number): TreeInfo {
  const example = TREE_EXAMPLES[item.defId] ?? TREE_EXAMPLES.tree_other;
  const data = perennialHarvestFor(speciesIdForPlaced(item as PlacedItem));
  const windows = data?.windows ?? [];
  const window = windows.find(w => /warm subtropical/i.test(w.region)) ?? windows[0];
  const first = data?.yearsToFirstCrop;
  const full = data?.yearsToFullBearing;
  const counted = example.kg[1] > 0;
  const firstCropYear = first ? Math.max(1, Math.round(first.value[0])) : counted ? example.firstCropYear : null;
  const fullBearingYear = Math.max(full ? Math.round(full.value[0]) : example.fullBearingYear, (firstCropYear ?? 0) + 1);
  return {
    example,
    fullBearingYear,
    monthsSource: window ? `${window.source.doc} (${window.region})` : null,
    monthsBasis: 'regional-assumption',
    firstCropSource: first ? first.source.doc : null,
    tree: {
      matureHeightM: item.speciesHeightM ?? example.heightM,
      matureWidthM: item.speciesWidthM ?? item.wM ?? defWidthM,
      yearsToMature: example.yearsToMature,
      deciduous: example.deciduous,
      form: example.form,
      fruitMonths: window ? [...window.months] : [],
      fruitColor: example.fruitColor,
      firstCropYear,
    },
  };
}
