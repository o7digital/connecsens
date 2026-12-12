import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const root = 'dist';
const output = 'server-pages';
await rm(output, { recursive: true, force: true });
for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !entry.name.endsWith('.html') || (entry.parentPath === root && entry.name === 'admin.html')) continue;
  const path = join(entry.parentPath, entry.name);
  const target = join(output, path.slice(root.length + 1));
  await mkdir(dirname(target), { recursive: true });
  await rename(path, target);
}
