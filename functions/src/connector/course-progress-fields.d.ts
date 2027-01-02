// Only the enrolment calculator imports this type in Functions. The app's
// complete database module pulls browser-only device stores into the build.
// The app's typecheck compares this projection against the database row.
export interface CourseProgress {
  id: string;
  profile_id: string;
  module: string;
  done: boolean;
}

// lib/cohort-series.ts reads these columns for the app's funder dashboard and for
// get_portfolio_overview. Keep to the columns that arithmetic uses.
type Weighed = { kg: number | null; quantity?: number; unit?: import('../../../lib/farm-records').RecordUnit };
export type ProductionLog = Weighed & { logged_at: string };
export type SalesLog = Weighed & { sold_at: string; amount: number };
export type ExpenseLog = { spent_at: string; amount: number };
