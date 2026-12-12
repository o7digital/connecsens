import { CMS, mediaTypes, validId, validMediaSignature } from '../server/directus-media.mjs';

export default async function handler(req, res) {
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).end();
  const { id, signature } = req.query;
  const secret = process.env.STUDIO_SESSION_SECRET;
  const token = process.env.DIRECTUS_READ_TOKEN;
  if (!secret || !token || typeof id !== 'string' || !validId.test(id) || !validMediaSignature(id, signature, secret)) {
    return res.status(404).end();
  }
  try {
    const range = typeof req.headers.range === 'string' && /^bytes=\d{0,9}-\d{0,9}$/.test(req.headers.range) ? req.headers.range : null;
    const result = await fetch(`${CMS}/assets/${id}`, {
      method: req.method,
      headers: { Authorization: `Bearer ${token}`, ...(range && { Range: range }) },
      signal: AbortSignal.timeout(10000), redirect: 'error',
    });
    const type = result.headers.get('content-type')?.split(';')[0];
    if (!result.ok || !mediaTypes.has(type)) return res.status(404).end();
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    for (const header of ['accept-ranges', 'content-range', 'content-length']) {
      const value = result.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    return res.status(result.status).end(req.method === 'HEAD' ? undefined : Buffer.from(await result.arrayBuffer()));
  } catch {
    return res.status(502).end();
  }
}
