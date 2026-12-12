import { readFile } from 'node:fs/promises';

const cms = 'https://directus-production-9d562552.up.railway.app';
const passwordFile = process.argv[2];
if (!passwordFile) throw new Error('Pass the private owner password file.');
const password = (await readFile(passwordFile, 'utf8')).trim();
let token;
async function request(path, method = 'GET', data) {
  const response = await fetch(cms + path, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(data && { 'Content-Type': 'application/json' }) },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`${method} ${path.split('?')[0]}: HTTP ${response.status}`);
  return response.status === 204 ? null : (await response.json()).data;
}
const login = await request('/auth/login', 'POST', { email: 'olivier.steineur@icloud.com', password, mode: 'json' });
token = login.access_token;
try {
  const fields = new Set((await request('/fields/site_pages')).map(field => field.field));
  const definitions = [
    { field: 'visual_content', type: 'json', meta: { hidden: true }, schema: { is_nullable: true } },
    { field: 'seo_title', type: 'string', meta: { interface: 'input' }, schema: { max_length: 120, is_nullable: true } },
    { field: 'seo_description', type: 'text', meta: { interface: 'input-multiline' }, schema: { is_nullable: true } },
    { field: 'seo_locked', type: 'boolean', meta: { interface: 'boolean' }, schema: { default_value: false, is_nullable: false } },
  ];
  for (const field of definitions) if (!fields.has(field.field)) await request('/fields/site_pages', 'POST', field);
  const reader = (await request('/policies?limit=-1')).find(policy => policy.name === 'ConnecSens website reader');
  if (!reader) throw new Error('The dedicated website reader policy is missing.');
  const permissions = await request(`/permissions?filter[policy][_eq]=${reader.id}&limit=-1`);
  if (!permissions.some(permission => permission.collection === 'directus_files' && permission.action === 'read')) {
    await request('/permissions', 'POST', { policy: reader.id, collection: 'directus_files', action: 'read', fields: ['*'] });
  }
  console.log('Visual content fields, SEO fields and dedicated file reader verified');
} finally {
  await request('/auth/logout', 'POST', { refresh_token: login.refresh_token, mode: 'json' });
}
