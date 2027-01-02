// Older history layers each re-run the layer beneath several times, so the same
// complete validation repeated thousands of times inside one read-only pass.
// The read scope that owns the pass opens and closes this memo.
let depth = 0;
const observed = new Map<string, unknown>();

export function enterReadMemo(): void {
  depth++;
}
export function leaveReadMemo(): void {
  if (--depth === 0) observed.clear();
}
/** Share one disk-only check or reading across the current outermost read scope.
 * Outside a scope it always runs. A failure is never remembered, and nothing
 * survives the scope. */
export function oncePerReadScope<T>(key: string, observe: () => T): T {
  if (depth === 0) return observe();
  if (observed.has(key)) return observed.get(key) as T;
  const result = observe();
  observed.set(key, result);
  return result;
}
