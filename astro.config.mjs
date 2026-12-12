import { defineConfig } from 'astro/config';

// Match the public Vercel URLs before Astro strips queries from prerendered routes.
/** @type {import('vite').Connect.NextHandleFunction} */
const resolveLocalRoutes = (request, _response, next) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  const path = url.pathname.replace(/\/$/, '');

  if (path === '/es') {
    request.url = '/';
  } else if (path === '/blog' || path === '/es/blog' || path === '/en/blog') {
    const lastPage = path === '/es/blog' ? 12 : 14;
    const query = url.searchParams.get('721c3133_page') ?? '';
    const page = /^(?:[2-9]|1[0-4])$/.test(query) && Number(query) <= lastPage ? query : '1';
    request.url = `${path}/page/${page}`;
  }

  next();
};

export default defineConfig({
  site: 'https://connecsens.vercel.app',
  output: 'static',
  build: { format: 'file' },
  compressHTML: false,
  devToolbar: { enabled: false },
  vite: {
    plugins: [
      {
        name: 'connecsens-local-routes',
        configureServer(server) {
          server.middlewares.use(resolveLocalRoutes);
        },
      },
    ],
  },
});
