/**
 * The page a grower asked for while offline, read back from the saved offline page's address.
 *
 * D8 (field-readiness review, 18 December 2026): a page never opened on this phone used to open
 * Home under the requested address. The service worker now sends such a request to
 * /offline?unavailable=<path>, and this decides what that query may name. Only a same-origin path
 * is accepted, so the notice can never become a link to another site, and /offline itself is
 * refused so the notice cannot point at the page it is shown on.
 */
export function unavailablePageFromSearch(search: string, origin: string): string | null {
  const raw = new URLSearchParams(search).get('unavailable');
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  let url: URL;
  try { url = new URL(raw, origin); } catch { return null; }
  if (url.origin !== origin || url.pathname === '/offline') return null;
  return url.pathname + url.search;
}
