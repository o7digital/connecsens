import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

export const config = { maxDuration: 30 };

const cms = 'https://directus-production-9d562552.up.railway.app';
const crm = 'https://api.crm.o7digitalgroup.com/api';
const site = 'https://connecsens.vercel.app';
const tenantId = '66f35d5e-1c73-407f-aaae-6997c46ddc4a';
const owner = 'olivier.steineur@icloud.com';
const cookieName = '__Host-connecsens_studio';
const sessionLifetime = 8 * 60 * 60 * 1000;
const identifier = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const pageFields = 'id,route,language,status,headline,intro,article,baseline_intro,baseline_article';
const crmFields = {
  clients: ['name', 'firstName', 'company', 'email', 'phone', 'clientStatus'],
  deals: ['title', 'value', 'currency', 'pipelineId', 'stageId', 'clientId', 'expectedCloseDate'],
  tasks: ['title', 'clientId', 'dueDate', 'status', 'priority'],
};

class StudioError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function upstream(base, path, { token, method = 'GET', data } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Accept: 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(data !== undefined && { 'Content-Type': 'application/json' }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(13000),
    redirect: 'error',
  });
  if (!response.ok) {
    const messages = {
      400: 'Vérifie les champs saisis et la configuration du service.',
      401: 'Connexion refusée ou session expirée.',
      403: 'Ce compte n’a pas accès à cette opération.',
      404: 'Cet élément n’est plus disponible.',
      409: 'Cet élément a changé. Recharge-le avant de poursuivre.',
      422: 'Vérifie les champs saisis.',
      429: 'Trop de tentatives. Réessaie dans quelques minutes.',
    };
    throw new StudioError(messages[response.status] ? response.status : 502,
      messages[response.status] ?? 'Le service est momentanément indisponible.');
  }
  return response.status === 204 ? null : response.json();
}

function setCookie(res, key, session) {
  let value = '';
  if (session) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(JSON.stringify(session)), cipher.final()]);
    value = Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }
  res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${session ? Math.ceil((session.until - Date.now()) / 1000) : 0}`);
}

function getSession(req, key) {
  const value = req.headers.cookie?.split(/;\s*/).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!value || value.length > 3900) return null;
  try {
    const bytes = Buffer.from(value, 'base64url');
    const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    const session = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]));
    return session.until > Date.now() && session.email === owner ? session : null;
  } catch {
    return null;
  }
}

function withTokens(session, auth) {
  if (!auth?.access_token || !auth.refresh_token || !Number.isFinite(auth.expires)) throw new StudioError(502, 'Connexion momentanément indisponible.');
  return { ...session, token: auth.access_token, refresh: auth.refresh_token, renewAt: Date.now() + auth.expires };
}

function body(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new StudioError(415, 'Format JSON requis.');
  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  if (Buffer.byteLength(raw) > 520000) throw new StudioError(413, 'Ce contenu dépasse la taille permise.');
  try {
    const data = JSON.parse(raw);
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('object required');
    return data;
  } catch {
    throw new StudioError(400, 'Les données envoyées sont invalides.');
  }
}

function editedPage(data) {
  const fields = {};
  if (typeof data.headline === 'string' && data.headline.trim().length <= 400 && data.headline.trim()) fields.headline = data.headline.trim();
  if (['draft', 'published', 'archived'].includes(data.status)) fields.status = data.status;
  for (const field of ['intro', 'article']) {
    if (typeof data[field] === 'string' && data[field].length <= 480000) fields[field] = data[field] || null;
  }
  if (!fields.headline || !fields.status || Object.keys(fields).length !== Object.keys(data).length) {
    throw new StudioError(400, 'Vérifie le titre, le statut et la taille du contenu.');
  }
  return fields;
}

let crmConnection;
async function crmToken() {
  const email = process.env.STUDIO_CRM_EMAIL;
  const password = process.env.STUDIO_CRM_PASSWORD;
  if (!email || !password) throw new StudioError(503, 'Le connecteur CRM est en cours de configuration.');
  if (!crmConnection || crmConnection.until <= Date.now()) {
    const result = await upstream(crm, '/auth/login', { method: 'POST', data: { email, password } });
    const { user } = await upstream(crm, '/auth/me', { token: result.token });
    if (user?.tenantId !== tenantId || user.email !== email) throw new StudioError(403, 'Compte CRM non autorisé pour Connec’Sens.');
    crmConnection = { token: result.token, until: Date.now() + 5 * 60 * 1000 };
  }
  return crmConnection.token;
}

async function crmAction(action, req, id) {
  const method = req.method;
  const read = method === 'GET';
  const token = await crmToken();
  const request = (path, data) => upstream(crm, path, { token, method, data });
  if (Object.hasOwn(crmFields, action) && ((read && !id) || (method === 'POST' && !id) || (method === 'PATCH' && id))) {
    let value;
    if (!read) {
      value = body(req);
      if (!Object.keys(value).length || Object.keys(value).some(field => !crmFields[action].includes(field))) {
        throw new StudioError(400, 'Ce champ n’est pas modifiable dans le Studio.');
      }
    }
    return request(`/${action}${id ? `/${id}` : ''}`, value);
  }
  if (action === 'pipelines' && read && !id) {
    const pipelines = await request('/pipelines');
    return Promise.all(pipelines.map(pipeline => request(`/pipelines/${pipeline.id}`)));
  }
  if (action === 'maps' && !id && (read || method === 'POST')) {
    return request('/editorial/maps', read ? undefined : body(req));
  }
  if (action === 'buffer' && read && !id) {
    const marketing = await request('/marketing');
    if (marketing.tenantId !== tenantId) throw new StudioError(403, 'Espace marketing non autorisé.');
    const buffer = marketing.setup?.buffer;
    return {
      configured: Boolean(buffer?.apiKeyConfigured || buffer?.apiKey),
      organizationId: buffer?.organizationId || '',
      campaigns: marketing.campaigns.filter(row => row.kind === 'SOCIAL').map(({ id, version, title, document, dispatches }) => ({
        id, version, title, text: document?.socialText || '', mediaUrl: document?.mediaUrl || '',
        sent: (dispatches ?? []).filter(dispatch => dispatch.state === 'CONFIRMED').length,
      })),
    };
  }
  if (action === 'buffer-connection' && !id && method === 'PATCH') {
    const { apiKey, organizationId = '' } = body(req);
    if (typeof apiKey !== 'string' || !apiKey.trim() || apiKey.length > 500 || typeof organizationId !== 'string' || organizationId.length > 180) {
      throw new StudioError(400, 'Saisis la clé API du compte Buffer de Connec’Sens.');
    }
    return request('/marketing/connections', { provider: 'buffer', config: { apiKey: apiKey.trim(), organizationId: organizationId.trim() } });
  }
  if (action === 'buffer-channels' && !id && read) return request('/marketing/buffer/channels');
  if (action === 'buffer-draft' && ((method === 'POST' && !id) || (method === 'PATCH' && id))) {
    const { title, text, mediaUrl = '', version } = body(req);
    if (typeof title !== 'string' || !title.trim() || title.length > 180 || typeof text !== 'string' || !text.trim() || text.length > 5000 ||
      typeof mediaUrl !== 'string' || mediaUrl.length > 2000 || (mediaUrl && !mediaUrl.startsWith('https://')) || (id && !Number.isInteger(version))) {
      throw new StudioError(400, 'Renseigne un titre, le texte de la publication et une URL HTTPS si nécessaire.');
    }
    if (id) {
      const marketing = await upstream(crm, '/marketing', { token });
      if (!marketing.campaigns.some(row => row.id === id && row.kind === 'SOCIAL')) throw new StudioError(404, 'Brouillon social introuvable.');
    }
    const result = await request(`/marketing/campaigns${id ? `/${id}` : ''}`, {
      title: title.trim(), kind: 'SOCIAL', status: 'DRAFT', timezone: 'Europe/Paris',
      document: { socialText: text, mediaUrl }, ...(id && { version }),
    });
    return { id: result.id, version: result.version };
  }
  if (action === 'buffer-send' && method === 'POST' && id) {
    const { version, channelIds } = body(req);
    if (!Number.isInteger(version) || !Array.isArray(channelIds) || channelIds.length < 1 || channelIds.length > 20 ||
      channelIds.some(channel => typeof channel !== 'string' || channel.length > 180)) {
      throw new StudioError(400, 'Sélectionne au moins un canal Buffer.');
    }
    const result = await request(`/marketing/campaigns/${id}/dispatch`, { version, channelIds, action: 'BUFFER_DRAFT' });
    return { confirmed: result.results.filter(row => row.state === 'CONFIRMED').length, total: result.results.length };
  }
  throw new StudioError(404, 'Fonction indisponible.');
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const secret = process.env.STUDIO_SESSION_SECRET;
  if (!secret || secret.length < 43) return res.status(503).json({ error: 'Le Studio est en cours de configuration.' });
  const key = createHash('sha256').update(secret).digest();
  const origin = req.headers.origin;
  const allowedOrigins = [site, ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map(value => `https://${value}`)];
  if (req.headers['sec-fetch-site'] === 'cross-site' || (req.method !== 'GET' && !allowedOrigins.includes(origin))) {
    return res.status(403).json({ error: 'Requête non autorisée.' });
  }
  const action = req.query.action;
  const id = req.query.id;
  if (id !== undefined && (typeof id !== 'string' || !identifier.test(id))) return res.status(400).json({ error: 'Identifiant invalide.' });
  const cmsRequest = (path, token, method, data) => upstream(cms, path, { token, method, data });
  try {
    if (req.method === 'POST' && action === 'login') {
      const value = body(req);
      const email = typeof value.email === 'string' ? value.email.trim().toLowerCase() : '';
      if (email !== owner || typeof value.password !== 'string' || !value.password || value.password.length > 256) {
        throw new StudioError(401, 'Adresse e-mail ou mot de passe incorrect.');
      }
      const { data } = await cmsRequest('/auth/login', null, 'POST', { email, password: value.password, mode: 'json' });
      const session = withTokens({ email, until: Date.now() + sessionLifetime }, data);
      setCookie(res, key, session);
      return res.status(200).json({ email });
    }
    let session = getSession(req, key);
    if (req.method === 'POST' && action === 'logout') {
      setCookie(res, key, null);
      if (session) await cmsRequest('/auth/logout', null, 'POST', { refresh_token: session.refresh, mode: 'json' }).catch(() => null);
      return res.status(204).end();
    }
    if (!session) throw new StudioError(401, 'Connecte-toi au Studio pour continuer.');
    if (session.renewAt < Date.now() + 10000) {
      const { data } = await cmsRequest('/auth/refresh', null, 'POST', { refresh_token: session.refresh, mode: 'json' });
      session = withTokens(session, data);
      setCookie(res, key, session);
    }
    if (action === 'session' && req.method === 'GET') {
      const { data } = await cmsRequest('/users/me?fields=id,email', session.token);
      if (data?.email?.toLowerCase() !== owner) throw new StudioError(403, 'Compte non autorisé.');
      return res.status(200).json({ email: session.email });
    }
    if (action === 'pages' && req.method === 'GET' && !id) {
      const { data } = await cmsRequest('/items/site_pages?fields=id,route,language,status,headline&sort=route&limit=400', session.token);
      return res.status(200).json(data);
    }
    if (action === 'page' && id && ['GET', 'PATCH'].includes(req.method)) {
      const path = `/items/site_pages/${id}?fields=${pageFields}`;
      const data = req.method === 'PATCH' ? editedPage(body(req)) : undefined;
      const page = await cmsRequest(path, session.token, req.method, data);
      const { baseline_intro, baseline_article, ...copy } = page.data;
      return res.status(200).json({ ...copy, hasIntro: Boolean(baseline_intro || copy.intro), hasArticle: Boolean(baseline_article || copy.article) });
    }
    const { data: profile } = await cmsRequest('/users/me?fields=id,email', session.token);
    if (profile?.email?.toLowerCase() !== owner) throw new StudioError(403, 'Compte non autorisé.');
    return res.status(200).json(await crmAction(action, req, id));
  } catch (err) {
    if (err.status === 401 && action !== 'login') setCookie(res, key, null);
    return res.status(err.status || 502).json({ error: err instanceof StudioError ? err.message : 'Le Studio ne peut pas joindre ce service. Réessaie dans un instant.' });
  }
}
