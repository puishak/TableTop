// Natural, case-insensitive comparison: "img2" < "img10" (spec B-4).
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function naturalCompare(a: string, b: string): number {
  const c = collator.compare(a, b);
  if (c !== 0) return c;
  // Stable tie-break for names differing only by case/accents.
  return a < b ? -1 : a > b ? 1 : 0;
}
