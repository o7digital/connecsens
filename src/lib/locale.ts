export type SiteLanguage = 'fr-FR' | 'es-ES' | 'en';

const englishPaths: Record<string, string> = {
  '/fr': '/en',
  '/a-propos': '/en/about',
  '/nos-offres': '/en/services',
  '/conctact': '/en/contact',
  '/blog': '/en/blog',
  '/politique-de-confidentialite': '/en/privacy-policy',
  '/informations-legales': '/en/legal-notice',
};

const alternateSpanishSlugs = new Map([
  ['posture-de-dirigeant-ce-qui-distingue-ceux-qui-font-grandir-organisation', 'postura-de-dirigeant-ce-qui-distingue-ceux-qui-font-grandir-organisation'],
  ['comment-choisir-son-coach-de-dirigeant-7-criteres-essentiels', 'comment-choisir-son-coach-de-dirigeant-7-criteres-essentiels-1hsek'],
  ['tracez-votre-voie-manager-dans-incertitude-guide-dirigeant', 'tracez-votre-voie-manager-dans-incertitude-guide-dirigeant-1ihbh'],
]);

export function languagePaths(frenchPath: string, spanishPath: string) {
  for (const [frenchSlug, spanishSlug] of alternateSpanishSlugs) {
    const fr = `/articles-de-blog/${frenchSlug}`;
    const es = `/es/articles-de-blog/${spanishSlug}`;
    if (fr === frenchPath || es === spanishPath) return { fr, es, en: englishPath(fr) };
  }
  return { fr: frenchPath, es: spanishPath, en: englishPath(frenchPath) };
}

export function englishPath(frenchPath: string) {
  if (frenchPath.startsWith('/articles-de-blog/')) return frenchPath.replace('/articles-de-blog/', '/en/articles/');
  if (frenchPath.startsWith('/newsletter/')) return '/en' + frenchPath;
  return englishPaths[frenchPath] ?? '/en';
}

export function localPath(path: string, language: SiteLanguage) {
  if (language === 'en') return englishPath(path);
  if (language === 'es-ES') return path === '/fr' ? '/es' : '/es' + path;
  return path;
}
