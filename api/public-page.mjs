import { readFile } from 'node:fs/promises';
import { contentRoute, publishedCopy, validRoute } from '../server/public-content.mjs';

const directory = new URL('../server-pages/', import.meta.url);
const escape = text => text.replace(/[&<>"]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

function updateSeo(html, seo) {
  if (!seo?.seo_title && !seo?.seo_description) return html;
  const close = html.indexOf('</head>');
  if (close < 0) return html;
  let head = html.slice(0, close);
  if (seo.seo_title) head = head.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escape(seo.seo_title)}</title>`);
  const fields = [
    ['description', seo.seo_description], ['og:title', seo.seo_title], ['og:description', seo.seo_description],
    ['twitter:title', seo.seo_title], ['twitter:description', seo.seo_description],
  ];
  for (const [name, text] of fields) {
    if (!text) continue;
    const tag = `<meta ${name.startsWith('og:') ? 'property' : 'name'}="${name}" content="${escape(text)}">`;
    const pattern = new RegExp(`<meta\\b[^>]*\\b(?:name|property)=["']${name}["'][^>]*>`, 'i');
    head = pattern.test(head) ? head.replace(pattern, () => tag) : head + tag;
  }
  return head + html.slice(close);
}

export default async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end();
  const route = typeof req.query.route === 'string' ? req.query.route.replace(/\/$/, '') || '/' : '';
  if (!validRoute.test(route) || route.length > 240) return res.status(404).end();
  const filename = route === '/' || route === '/es' ? 'index.html' : `${route.slice(1)}.html`;
  let html;
  try { html = await readFile(new URL(filename, directory), 'utf8'); }
  catch {
    const fallback = await readFile(new URL('404.html', directory), 'utf8').catch(() => 'Page introuvable');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.status(404).end(req.method === 'HEAD' ? undefined : fallback);
  }
  const custom = await publishedCopy(contentRoute(route), 'seo_title,seo_description');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  if (req.query.studioPreview !== '1' && custom) res.setHeader('Vercel-CDN-Cache-Control', 'public, s-maxage=30, stale-while-revalidate=90');
  return res.status(200).end(req.method === 'HEAD' ? undefined : updateSeo(html, custom));
}
