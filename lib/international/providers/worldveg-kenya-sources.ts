import { unknown, type CountrySource } from '../countries/types';

/** Original PDF read on 12 November 2026, pp34–35 (PDF pages38–39).
 * Its 30–45cm spacing has no named axes. Its 4–6 weeks concerns bed preparation,
 * not seedling age. Neither supports a density or nursery-duration default. */
export const WORLDVEG_KENYA_CABBAGE_SOURCE: CountrySource = {
  id: 'worldveg-ke-24-1077-cabbage', category: 'agricultural-extension',
  authority: 'World Vegetable Center, Kenya Country Office',
  title: 'Agroecological vegetable production. A field manual for Kenya. (24-1077)',
  url: 'https://worldveg.org/wp-content/uploads/2024/06/24-1077_Agroecology-Kenya_compressed-82.pdf',
  coverage: 'Kenya; cabbage discussion names central Kenya as a favourable context, without defining a boundary.',
  resolution: unknown('No geographic boundary or site suitability was established.'),
  units: { status: 'known', value: 'True-leaf stage for transplanting; no numeric planner defaults imported.' },
  updateCadence: unknown('No update schedule is stated in the inspected manual.'),
  licence: { status: 'known', value: 'CC BY-SA 3.0 Unported; https://creativecommons.org/licenses/by-sa/3.0/' },
  attribution: 'Rapando N, Pawera L, Barare M, Wangungu C, Ramasamy S. 2024. Agroecological vegetable production. A field manual for Kenya. World Vegetable Center. Publication 24-1077, pp34–35. Planning interpretation by ImbewuField; original source unchanged.',
  accessRequirements: { status: 'known', value: 'Public PDF; no sign-in required.' },
  missingDataBehavior: 'Density, yield, nursery duration, harvest duration, occupancy, turnaround and entry months remain unknown.',
  verification: 'content-read', accessedOn: '2026-11-12', publishedOn: null, publishedMonth: '2024-06', reviewDueOn: null,
  verifiedClaim: 'The cabbage section describes transplanting seedlings to the field at 4–5 true leaves.',
  limitations: 'Method reference only. Central Kenya is a favourable context, not an exclusive boundary or site certification. No dated local agronomy review, planting permission, density, yield or calendar default is established.',
};

/** Original 24-1077 PDF page26, printed page22, read on 12 November 2026.
 * Seed count is not a final stand, and a spacing range is not a chosen density. */
export const WORLDVEG_KENYA_COWPEA_SOURCE: CountrySource = {
  ...WORLDVEG_KENYA_CABBAGE_SOURCE,
  id: 'worldveg-ke-24-1077-cowpea',
  coverage: 'Kenya field manual; cowpea-leaf production section. No individual farm or variety suitability was established.',
  units: { status: 'known', value: 'Direct-sowing method; row and in-row spacing ranges in cm, conditional on growth habit.' },
  attribution: 'Rapando N, Pawera L, Barare M, Wangungu C, Ramasamy S. 2024. Agroecological vegetable production. A field manual for Kenya. World Vegetable Center. Publication 24-1077, pp21–22. Planning interpretation by ImbewuField; original source unchanged.',
  verifiedClaim: 'The cowpea-leaf section describes direct sowing and distinguishes spacing for spreading versus erect/semi-erect varieties.',
  missingDataBehavior: 'No density, yield or calendar is supplied. Seeds per hill do not establish final surviving plants per station.',
  limitations: 'Conditional method and spacing reference only. Growth habit and leaf-production purpose are grower-supplied, not verified variety identity or suitability. No numeric planner defaults, local agronomy review or planting permission is established.',
};
