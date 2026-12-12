import { readFile } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';

const base = 'https://directus-production-9d562552.up.railway.app';
const site = 'https://connecsens.vercel.app';
const seed = process.argv[2];
const passwordFile = process.argv[3];
const tokenFile = process.argv[4];
if (!seed || !passwordFile || !tokenFile) throw new Error('Pass the seed, owner password file and website-reader token file.');

let token;
async function api(path, method = 'GET', data) {
  const response = await fetch(base + path, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) {
    const error = (await response.json().catch(() => ({}))).errors?.[0];
    throw new Error(`${method} ${path.split('?')[0]}: ${response.status} ${error?.extensions?.code ?? ''}`);
  }
  return response.status === 204 ? null : (await response.json()).data;
}

const password = (await readFile(passwordFile, 'utf8')).trim();
const readToken = (await readFile(tokenFile, 'utf8')).trim();
if (password.length < 30 || readToken.length < 43) throw new Error('Both private keys must be generated for this project.');
token = (await api('/auth/login', 'POST', {
  email: 'olivier.steineur@icloud.com', password, mode: 'json',
})).access_token;
console.log('Connec’Sens Directus owner authenticated');

const field = (name, type, meta = {}, schema = {}) => ({
  field: name, type, meta: { interface: 'input', ...meta }, schema: { is_nullable: true, ...schema },
});
const id = field('id', 'uuid', { hidden: true, special: ['uuid'] }, { is_primary_key: true, is_nullable: false });
const state = field('status', 'string', {
  interface: 'select-dropdown', width: 'half',
  options: { choices: [{ text: 'Publié', value: 'published' }, { text: 'Brouillon', value: 'draft' }, { text: 'Archivé', value: 'archived' }] },
}, { default_value: 'draft' });
const rich = (name, note) => field(name, 'text', { interface: 'input-rich-text-html', width: 'full', note });
const collection = 'site_pages';
const fields = [
  id, state, field('route', 'string', { readonly: true, required: true, width: 'half' }, { is_unique: true, is_nullable: false }),
  field('language', 'string', { readonly: true, width: 'half' }), field('headline', 'string', { width: 'full' }, { max_length: 400 }),
  rich('intro', 'Texte d’introduction. Les couleurs, images et espacements du site sont gérés par Astro.'),
  rich('article', 'Corps de l’article du blog. Un champ vide reprend le texte intégré au site.'),
  field('baseline_headline', 'string', { hidden: true, readonly: true }),
  field('baseline_intro', 'string', { hidden: true, readonly: true }),
  field('baseline_article', 'string', { hidden: true, readonly: true }),
];
const collections = await api('/collections');
if (!collections.some(item => item.collection === collection)) {
  await api('/collections', 'POST', { collection, schema: {}, meta: {
    icon: 'article', color: '#152e4a', display_template: '{{route}}', archive_field: 'status',
    archive_value: 'archived', unarchive_value: 'draft',
    preview_url: site + '{{route}}',
    translations: [{ language: 'fr-FR', translation: 'Pages du site' }, { language: 'en-US', translation: 'Website pages' }, {language: 'es-ES', translation: 'Páginas web'}],
  }, fields });
}
const knownFields = new Set((await api('/fields/site_pages')).map(item => item.field));
for (const definition of fields) {
  if (!knownFields.has(definition.field)) await api('/fields/site_pages', 'POST', definition);
}
const copyFields = ['headline', 'intro', 'article'];
const rows = JSON.parse(await readFile(seed, 'utf8')).map(item => ({
  ...item,
  ...Object.fromEntries(copyFields.map(name => [
    `baseline_${name}`, typeof item[name] === 'string' ? createHash('sha256').update(item[name]).digest('hex') : null,
  ])),
}));
const existing = new Map((await api('/items/site_pages?fields=id,route,headline,intro,article,baseline_headline,baseline_intro,baseline_article&limit=-1'))
  .map(item => [item.route, item]));
const missing = rows.filter(item => !existing.has(item.route));
for (let index = 0; index < missing.length; index += 40) {
  await api('/items/site_pages', 'POST', missing.slice(index, index + 40).map(item => ({
    ...item, id: randomUUID(), status: 'published',
  })));
}
const updates = rows.flatMap(item => {
  const current = existing.get(item.route);
  if (!current) return [];
  const update = {};
  for (const name of copyFields) {
    const baseline = `baseline_${name}`;
    if (current[baseline] || !item[baseline] || (current[name] != null && current[name] !== item[name])) continue;
    update[name] = item[name];
    update[baseline] = item[baseline];
  }
  return Object.keys(update).length ? [{ id: current.id, ...update }] : [];
});
for (let index = 0; index < updates.length; index += 20) {
  await api('/items/site_pages', 'PATCH', updates.slice(index, index + 20));
}

const policies = await api('/policies?limit=-1');
const permissions = await api('/permissions?limit=-1');
let reader = policies.find(item => item.name === 'ConnecSens website reader');
if (!reader) reader = await api('/policies', 'POST', { name: 'ConnecSens website reader', icon: 'public', admin_access: false, app_access: false });
if (!permissions.some(item => item.policy === reader.id && item.collection === collection && item.action === 'read')) {
  await api('/permissions', 'POST', {
    policy: reader.id, collection, action: 'read',
    fields: ['*'],
  });
}
const roles = await api('/roles?limit=-1');
let role = roles.find(item => item.name === 'ConnecSens website reader');
if (!role) role = await api('/roles', 'POST', { name: 'ConnecSens website reader', icon: 'public', policies: [{ policy: reader.id }] });
const readers = await api('/users?filter[first_name][_eq]=ConnecSens%20website%20reader&fields=id');
if (!readers.length) {
  await api('/users', 'POST', { first_name: 'ConnecSens website reader', status: 'active', role: role.id, token: readToken });
}

await api('/settings', 'PATCH', {
  project_name: 'Connec’Sens · Studio O7 Digital', project_descriptor: 'Contenu, CRM et réseaux sociaux',
  project_color: '#c64f39', project_url: site, default_language: 'fr-FR', default_appearance: 'light',
  public_note: 'Connec’Sens · Studio éditorial',
  visual_editor_urls: ['fr', 'es', 'en'].map(language => ({ url: `${site}/${language}` })),
});
console.log(`Directus ready: ${rows.length} WYSIWYG pages, ${missing.length} seeded.`);
