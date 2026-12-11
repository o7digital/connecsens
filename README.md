# Connec’Sens

Site statique bilingue généré avec Astro. Les routes sont dans `src/pages/`, les composants dans `src/components/` et les interactions dans `src/scripts/`. Les feuilles de style et les médias sont servis depuis `public/`.

- `/` et `/es` servent l’accueil espagnol. `/fr` sert l’accueil français.
- Les articles et la pagination du blog utilisent les URL existantes.
- Les formulaires préparent un message dans l’application de messagerie du visiteur, à destination du contact de Connec’Sens dans sa langue.

## Développement local

Avec Node.js 24, lancer `npm ci`, puis `npm run dev`. Ouvrir `http://localhost:4321` dans Firefox.

`npm run check` vérifie les composants et le TypeScript. `npm run build` génère le site dans `dist/`, le dossier publié par Vercel.
