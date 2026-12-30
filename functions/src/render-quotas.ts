export const MAX_SHEETS_PER_DAY = 8;
export const MAX_JOBS_PER_DAY = 3;
// Whole-app, all users combined. Deliberately LOW by default: if nobody ever tunes it, the worst
// case is a small bill and some farmers seeing the (free, instant, deterministic) exact maps
// instead of the AI ones — not an unbounded charge. Override live, without a deploy, by setting
// `dailySheetBudget` on app_config/renders.
export const GLOBAL_SHEETS_PER_DAY_DEFAULT = 40; // ~$20/day worst case at current gpt-image pricing
// Owner renders are counted in the global total (they cost real money too) but are exempt from
// the global CAP — otherwise a busy day of user traffic would lock Rory out of his own testing.
// Owner/tester accounts: much higher personal caps so heavy testing on the owner's OWN OpenAI
// account isn't blocked, while every real user keeps the 30-sheet / 6-job daily cost guard. Still
// bounded (not unlimited) so a runaway loop can't spend without end; the kill switch + OpenAI
// funding remain the ultimate backstops.
export const OWNER_UIDS = new Set(['76wIa3J81KZmXhVyqFJ0l0PaztG2', 'fyw5OeCBAsTFmCVQon2CcXPWQhA3']);
export const OWNER_SHEETS_PER_DAY = 600;
export const OWNER_JOBS_PER_DAY = 300;

export function assertBatchCapacity(
  uid: string,
  sheets: number,
  jobs: number,
  usage: { sheets?: number; jobs?: number },
  globalUsed: number,
  dailyLimit = GLOBAL_SHEETS_PER_DAY_DEFAULT,
) {
  const owner = OWNER_UIDS.has(uid);
  const remaining = Math.min(
    (owner ? OWNER_SHEETS_PER_DAY : MAX_SHEETS_PER_DAY) - (usage.sheets ?? 0),
    owner ? Infinity : dailyLimit - globalUsed,
  );
  if (!(sheets <= remaining && jobs + (usage.jobs ?? 0) <= (owner ? OWNER_JOBS_PER_DAY : MAX_JOBS_PER_DAY)))
    throw Object.assign(
      Error(
        'This entire batch will not fit today’s remaining render quota. Choose fewer sheets or wait. No charge.',
      ),
      { status: 409 },
    );
}
