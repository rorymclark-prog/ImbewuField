/** Notes remain reported claims. A save date or a municipality name cannot verify a buyer. */
export interface MarketEvidence {
  notes?: string;
  source?: string;
  observedOn?: string;
}

export function normaliseMarketEvidence(value: unknown): MarketEvidence | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const row = value as Record<string, unknown>;
  const text = (input: unknown, max: number) => typeof input === 'string'
    ? input.trim().replace(/\s+/g, ' ').slice(0, max) || undefined : undefined;
  const notes = text(row.notes, 2000);
  const source = text(row.source, 240);
  const date = typeof row.observedOn === 'string' ? row.observedOn.trim() : '';
  const observedOn = date && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && !Number.isNaN(Date.parse(`${date}T00:00:00Z`))
    && new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date
    ? date : undefined;
  return notes || source || observedOn ? { notes, source, observedOn } : undefined;
}
