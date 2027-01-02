// How small a group of growers may be before a figure about them is withheld.
// No imports, so the app's own test run can check it.

// Match the app's published MEL minimum, and suppress both sides of each
// partition when one side is small. Using the same width for consent and
// evidence bands limits what subtracting aggregate measures can reveal.
export const privacyMinimum = 5;

export type Band = { lower: number; upper: number };
export function countBand(count: number): Band | null {
  if (count < privacyMinimum) return null;
  const lower = Math.floor(count / privacyMinimum) * privacyMinimum;
  return { lower, upper: lower + privacyMinimum - 1 };
}

/** Which organisations may show a figure on their own row. Hiding a group of two
 * is useless if the total minus the rows still shown gives it away, so when the
 * hidden remainder is small the next smallest group is hidden with it. */
export function shownGroups(counts: { id: string; growers: number }[]): Set<string> {
  const large = counts.filter(group => group.growers >= privacyMinimum)
    .sort((a, b) => a.growers - b.growers || (a.id < b.id ? -1 : 1));
  const hidden = counts.filter(group => group.growers < privacyMinimum).reduce((sum, group) => sum + group.growers, 0);
  if (hidden > 0 && hidden < privacyMinimum) large.shift();
  return new Set(large.map(group => group.id));
}
