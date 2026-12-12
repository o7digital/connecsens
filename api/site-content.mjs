import { createHash } from 'node:crypto';

const cms = 'https://directus-production-9d562552.up.railway.app';
const changedCopy = (text, baseline) => typeof text === 'string' && text.trim() &&
  createHash('sha256').update(text).digest('hex') !== baseline ? text : null;

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const path = typeof req.query.path === 'string' ? req.query.path : '';
  const token = process.env.DIRECTUS_READ_TOKEN;
  if (!token || path.length > 240 || !/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(path)) {
    return res.status(204).end();
  }
  const query = new URLSearchParams({
    'filter[route][_eq]': path, 'filter[status][_eq]': 'published',
    fields: 'id,route,status,headline,intro,article,baseline_headline,baseline_intro,baseline_article', limit: '1',
  });
  try {
    const upstream = await fetch(`${cms}/items/site_pages?${query}`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(3500), redirect: 'error',
    });
    if (!upstream.ok) return res.status(204).end();
    const result = (await upstream.json()).data?.[0];
    if (!result || result.route !== path || result.status !== 'published') return res.status(204).end();
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({
      id: result.id,
      headline: changedCopy(result.headline, result.baseline_headline),
      intro: changedCopy(result.intro, result.baseline_intro),
      article: changedCopy(result.article, result.baseline_article),
    });
  } catch {
    return res.status(204).end();
  }
}
