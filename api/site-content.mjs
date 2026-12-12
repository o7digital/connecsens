import { changedCopy, contentRoute, publishedCopy, validRoute } from '../server/public-content.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).end();
  const path = typeof req.query.path === 'string' ? req.query.path : '';
  if (path.length > 240 || !validRoute.test(path)) return res.status(204).end();
  const result = await publishedCopy(contentRoute(path), 'id,headline,intro,article,baseline_headline,baseline_intro,baseline_article,visual_content');
  if (!result) return res.status(204).end();
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({
    id: result.id,
    headline: changedCopy(result.headline, result.baseline_headline),
    intro: changedCopy(result.intro, result.baseline_intro),
    article: changedCopy(result.article, result.baseline_article),
    visual: result.visual_content,
  });
}
