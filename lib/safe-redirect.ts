// bug-13: the login page's `from` deep-link target (e.g. ?from=/farmer?panel=Water) must stay
// inside this app. `fromParam.startsWith('/')` alone let `//evil.com` through — browsers resolve
// a leading `//` as protocol-relative, so router.push('//evil.com') sent a signed-in user
// straight off this app right after they authenticated. A leading backslash is rejected too:
// some browsers normalise `/\evil.com` the same way as `//evil.com` when resolving a URL.
export function safeLoginRedirect(fromParam: string | null | undefined): string | null {
  if (!fromParam) return null;
  if (!fromParam.startsWith('/') || fromParam.startsWith('//') || fromParam.includes('\\')) {
    return null;
  }
  return fromParam;
}

// Review links can arrive from chat. Keep only the identifiers the review page reads
// so unrelated query parameters and private download links never travel through login.
export function mapReviewLoginHref(search: string): string {
  const params = new URLSearchParams(search);
  const target = new URLSearchParams();
  for (const key of ['batch', 'map', 'compare']) {
    const value = params.get(key);
    if (value && /^[a-f0-9]{64}$/.test(value)) target.set(key, value);
  }
  return '/login?from=' + encodeURIComponent('/map-review' + (target.size ? '?' + target : ''));
}
