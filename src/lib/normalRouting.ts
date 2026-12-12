export type NormalAppRoute = 'landing' | 'workspace' | 'not_found';

/**
 * Resolve URL pathnames in normal application mode into explicit views.
 * Invalid routes map to 'not_found' rather than silently falling back to '/'.
 */
export function resolveNormalAppRoute(pathname: string): NormalAppRoute {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/index.html') {
    return 'landing';
  }
  if (normalized === '/workspace' || normalized.startsWith('/workspace/')) {
    return 'workspace';
  }
  return 'not_found';
}
