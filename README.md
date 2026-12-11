# Connec’Sens

Site statique généré avec Astro à partir des pages de [Connec’Sens](https://www.connecsens.com/). Les routes se trouvent dans `src/pages/`, la mise en page dans `src/layouts/` et les composants communs dans `src/components/`. Les styles, médias et scripts Webflow sont conservés dans `public/assets/` pour reproduire le design et les interactions du site.

- `/` et `/es` servent l’accueil espagnol. `/fr` sert l’accueil français.
- Les URL des articles et la pagination du blog sont conservées.
- Les boutons de formulaire ouvrent les formulaires Webflow correspondants sur `www.connecsens.com`, où les envois sont traités.

## Développement local

Avec Node.js 24, lancer `npm ci`, puis `npm run dev`. Ouvrir `http://localhost:4321` dans Firefox.

`npm run check` vérifie les composants et le TypeScript. `npm run build` génère le site dans `dist/`, le dossier publié par Vercel.
