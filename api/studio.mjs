import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { changedCopy } from '../server/public-content.mjs';
import { CMS as cms, mediaLimit, mediaMatches, publicMediaUrl, validId as identifier } from '../server/directus-media.mjs';

export const config = { maxDuration: 30 };

const site = 'https://connecsens.vercel.app';
const owner = 'olivier.steineur@icloud.com';
const cookieName = '__Host-connecsens_studio';
const sessionLifetime = 8 * 60 * 60 * 1000;
const pageFields = 'id,route,language,status,headline,intro,article,baseline_headline,baseline_intro,baseline_article,visual_content,seo_title,seo_description,seo_locked';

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

function body(req, limit = 520000) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw new StudioError(415, 'Format JSON requis.');
  const raw = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  if (Buffer.byteLength(raw) > limit) throw new StudioError(413, 'Ce contenu dépasse la taille permise.');
  try {
    const data = JSON.parse(raw);
    if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('object required');
    return data;
  } catch {
    throw new StudioError(400, 'Les données envoyées sont invalides.');
  }
}

function editedPage(data) {
  const { status, visual, title, description, locked } = data;
  const key = /^(?:[a-z0-9]+-\d+\/)*[a-z0-9]+-\d+$/;
  if (!['draft', 'published', 'archived'].includes(status) || typeof title !== 'string' || title.length > 120 ||
      typeof description !== 'string' || description.length > 320 || typeof locked !== 'boolean' ||
      !visual || !visual.text || !visual.media || Array.isArray(visual.text) || Array.isArray(visual.media) ||
      typeof visual.text !== 'object' || typeof visual.media !== 'object') {
    throw new StudioError(400, 'Vérifie le statut et les champs de la page.');
  }
  const text = Object.entries(visual.text);
  const media = Object.entries(visual.media);
  if (text.length > 500 || media.length > 150 || text.some(([id, value]) => !key.test(id) || id.length > 500 || typeof value !== 'string' || value.length > 48000) ||
      media.some(([id, value]) => !key.test(id) || id.length > 500 || !value || typeof value.url !== 'string' || value.url.length > 2200 ||
        !/^(?:https:\/\/|\/api\/media\?|\/assets\/)/i.test(value.url) || typeof value.alt !== 'string' || value.alt.length > 220)) {
    throw new StudioError(400, 'Un texte ou une adresse de média est invalide.');
  }
  return { status, visual_content: { text: Object.fromEntries(text), media: Object.fromEntries(media) }, seo_title: title.trim() || null, seo_description: description.trim() || null, seo_locked: locked };
}

async function upload(req, session, secret) {
  const { filename, type, content } = body(req, 4_020_000);
  if (typeof filename !== 'string' || !filename.trim() || filename.length > 180 || typeof content !== 'string' ||
      content.length > Math.ceil(mediaLimit / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(content)) {
    throw new StudioError(400, 'Sélectionne un fichier photo ou vidéo de 3 Mo maximum.');
  }
  const bytes = Buffer.from(content, 'base64');
  if (bytes.length > mediaLimit || !mediaMatches(bytes, type)) throw new StudioError(400, 'Format non pris en charge. Utilise JPG, PNG, WebP, AVIF, MP4 ou WebM.');
  const form = new FormData();
  form.append('file', new Blob([bytes], { type }), filename.replace(/[\\/]/g, '-'));
  const response = await fetch(`${cms}/files`, {
    method: 'POST', headers: { Authorization: `Bearer ${session.token}` }, body: form,
    redirect: 'error', signal: AbortSignal.timeout(16000),
  });
  const id = response.ok ? (await response.json()).data?.id : null;
  if (!id || !identifier.test(id)) throw new StudioError(502, 'L’importation a échoué. Réessaie dans un instant.');
  return { url: publicMediaUrl(id, secret) };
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
    if (action === 'upload' && req.method === 'POST') return res.status(200).json(await upload(req, session, secret));
    if (action === 'page' && id && ['GET', 'PATCH'].includes(req.method)) {
      const path = `/items/site_pages/${id}?fields=${pageFields}`;
      const previous = (await cmsRequest(path, session.token)).data;
      let page = previous;
      if (req.method === 'PATCH') {
        const data = editedPage(body(req));
        if (previous.seo_locked && data.seo_locked && JSON.stringify(previous.visual_content ?? { text: {}, media: {} }) !== JSON.stringify(data.visual_content)) {
          throw new StudioError(409, 'Désactive la protection SEO avant de modifier le texte ou les médias.');
        }
        page = (await cmsRequest(path, session.token, 'PATCH', data)).data;
      }
      return res.status(200).json({ ...page, legacy: {
        headline: changedCopy(page.headline, page.baseline_headline), intro: changedCopy(page.intro, page.baseline_intro),
        article: changedCopy(page.article, page.baseline_article),
      } });
    }
    throw new StudioError(404, 'Fonction indisponible.');
  } catch (err) {
    if (err.status === 401 && action !== 'login') setCookie(res, key, null);
    return res.status(err.status || 502).json({ error: err instanceof StudioError ? err.message : 'Le Studio ne peut pas joindre ce service. Réessaie dans un instant.' });
  }
}
