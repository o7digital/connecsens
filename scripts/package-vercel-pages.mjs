import { access, cp } from 'node:fs/promises';

const pages = 'server-pages';
const output = '.vercel/output/functions/api/public-page.func';
await access(`${pages}/index.html`);
await access(`${pages}/404.html`);
await access(`${output}/.vc-config.json`);
await cp(pages, `${output}/server-pages`, { recursive: true });
