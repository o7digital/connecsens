import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const config = { maxDuration: 60 };
const backend = 'https://olivia.o7digitalgroup.com/connecsens';
const siteOrigin = 'https://connecsens.vercel.app';
const cookieName = 'connecsens_olivia';
const version = '3.6.0';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const send = (code, body) => res.status(code).json(body);
  const key = process.env.OLIVIA_GATEWAY_KEY;
  if (!key || key.length < 43) return send(503, { error: 'Olivia unavailable' });
  const origins = new Set([siteOrigin, ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]
    .filter(Boolean).map(domain => `https://${domain}`)]);
  if ((req.headers.origin && !origins.has(req.headers.origin)) || req.headers['sec-fetch-site'] === 'cross-site') {
    return send(403, { error: 'Invalid origin' });
  }

  const sign = value => createHmac('sha256', key).update(value).digest('hex');
  const equal = (actual, expected) => {
    if (typeof actual !== 'string' || actual.length !== expected.length) return false;
    const left = Buffer.from(actual);
    const right = Buffer.from(expected);
    return left.length === right.length && timingSafeEqual(left, right);
  };

  try {
    if (req.method === 'GET' && req.query.action === 'status') {
      const response = await fetch(`${backend}/health`, { signal: AbortSignal.timeout(5000), redirect: 'error' });
      const data = await response.json();
      const available = response.ok && data.site === 'connecsens' && data.version === version && data.provider_configured === true;
      return send(available ? 200 : 503, { available, version });
    }

    const cookie = req.headers.cookie?.split(';').map(value => value.trim())
      .find(value => value.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1) ?? '';
    const [id, expiry, signature] = cookie.split('.');
    const valid = /^[a-f0-9]{32}$/.test(id) && /^\d+$/.test(expiry) && Number(expiry) > Date.now() &&
      Number(expiry) <= Date.now() + 3600000 && equal(signature, sign(`session:${id}.${expiry}`));
    if (req.method === 'GET' && req.query.action === 'session') {
      const visitor = valid ? id : randomBytes(16).toString('hex');
      if (!valid) {
        const expires = Date.now() + 3600000;
        const token = `${visitor}.${expires}.${sign(`session:${visitor}.${expires}`)}`;
        res.setHeader('Set-Cookie', `${cookieName}=${token}; HttpOnly; SameSite=Strict; Secure; Path=/api/olivia; Max-Age=3600`);
      }
      return send(200, { identity: sign(`widget:${visitor}`), version });
    }

    if (req.method !== 'POST' || req.query.action !== 'chat') return send(404, { error: 'Not found' });
    if (!origins.has(req.headers.origin)) return send(403, { error: 'Origin required' });
    if (!valid || !equal(req.headers['x-olivia-widget-identity'], sign(`widget:${id}`))) {
      return send(401, { error: 'Session expired' });
    }
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) return send(415, { error: 'JSON required' });
    const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
    if (Buffer.byteLength(raw) > 16000) return send(413, { error: 'Request too large' });
    let body;
    try { body = JSON.parse(raw); } catch { return send(400, { error: 'Invalid JSON' }); }
    if (!body || Array.isArray(body) || typeof body !== 'object' ||
      Object.keys(body).some(field => !['message', 'consent', 'language', 'conversationId'].includes(field)) ||
      body.consent !== true || typeof body.message !== 'string' || !body.message.trim() || body.message.length > 4000 ||
      !['fr', 'es', 'en'].includes(body.language) || !/^[a-f0-9-]{36}$/.test(body.conversationId)) {
      return send(400, { error: 'Invalid message' });
    }
    const response = await fetch(`${backend}/chat`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(55000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        message: body.message.trim(), consent: true, language: body.language,
        conversation_id: sign(`conversation:${id}:${body.conversationId}`).slice(0, 48),
        session_id: id, client_hash: sign(`client:${req.headers['x-vercel-forwarded-for'] || id}`),
      }),
    });
    if (!response.ok) return send(response.status === 429 ? 429 : 502, { error: 'Olivia unavailable' });
    const data = await response.json();
    if (data.clientCode !== 'connecsens' || data.version !== version || typeof data.reply !== 'string' ||
      !data.reply.trim() || data.reply.length > 16000) return send(502, { error: 'Unexpected Olivia response' });
    return send(200, { reply: data.reply, version });
  } catch {
    return send(503, { error: 'Olivia unavailable' });
  }
}
