import { createHash } from 'node:crypto';
import { CMS } from './directus-media.mjs';

export const validRoute = /^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/;
export function contentRoute(route) {
  if (route === '/') return '/es';
  return route.replace(/^((?:\/es|\/en)?\/blog)\/page\/1$/, '$1');
}

export async function publishedCopy(path, fields) {
  const token = process.env.DIRECTUS_READ_TOKEN;
  if (!token) return null;
  const query = new URLSearchParams({
    'filter[route][_eq]': path, 'filter[status][_eq]': 'published', fields: `route,status,${fields}`, limit: '1',
  });
  try {
    const upstream = await fetch(`${CMS}/items/site_pages?${query}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(2200), redirect: 'error',
    });
    const row = upstream.ok && (await upstream.json()).data?.[0];
    return row && row.route === path && row.status === 'published' ? row : null;
  } catch { return null; }
}

export function changedCopy(text, baseline) {
  return typeof text === 'string' && text.trim() && createHash('sha256').update(text).digest('hex') !== baseline ? text : null;
}
