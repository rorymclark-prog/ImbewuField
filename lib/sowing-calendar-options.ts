// Shared catalogue labels and calendar options used in the app and assistant.
import type { RainPattern } from './crop-catalog';

/** Short name of the sowing calendar (a frost regime, not rain timing). */
export const SOWING_CALENDAR_LABEL: Record<RainPattern, string> = {
  summer: 'Winter frost',
  'mild-frost': 'Light frost at most',
  'all-year': 'Hot area, no frost',
  winter: 'Winter rainfall',
};

/**
 * The calendars a grower can pick from, in the order they are offered: coldest first,
 * the Cape's winter-rain calendar last. `where` names places a grower can recognise
 * their own area in; it is a reading aid, not a rule about who may choose what.
 */
export const SOWING_CALENDAR_OPTIONS: readonly { value: RainPattern; label: string; where: string }[] = [
  { value: 'summer', label: SOWING_CALENDAR_LABEL.summer, where: 'Highveld, Midlands, Karoo' },
  { value: 'mild-frost', label: SOWING_CALENDAR_LABEL['mild-frost'], where: 'warm areas and mild coasts' },
  { value: 'all-year', label: SOWING_CALENDAR_LABEL['all-year'], where: 'Lowveld, Limpopo valley, KZN coast' },
  { value: 'winter', label: SOWING_CALENDAR_LABEL.winter, where: 'Western Cape' },
];
