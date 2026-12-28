/** One independently grantable slice of a farmer's record. */
export type ConsentScope = 'production' | 'sales' | 'expenses' | 'training' | 'surveys' | 'location';

export interface FarmerConsent {
  /** Firebase Auth UID and the consent document ID. */
  uid: string;
  /** Organisation to which this consent was granted. */
  org_id: string | null;
  scopes: Partial<Record<ConsentScope, boolean>>;
  /** ISO timestamp of the first grant of any scope. */
  granted_at: string | null;
  /** ISO timestamp of complete withdrawal, regardless of scope flags. */
  revoked_at: string | null;
  /** ISO timestamp required on every write. */
  updated_at: string;
}

/** A missing or revoked record grants no scope. */
export function hasConsent(consent: Pick<FarmerConsent, 'revoked_at' | 'scopes'> | null | undefined, scope: ConsentScope): boolean {
  if (!consent || consent.revoked_at) return false;
  return consent.scopes?.[scope] === true;
}
