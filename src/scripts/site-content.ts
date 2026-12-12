const heading = document.querySelector<HTMLElement>('main h1');
const article = document.querySelector<HTMLElement>('main .blog-post_content .article_content');
const firstParagraph = heading?.parentElement?.querySelector<HTMLElement>('p') ??
  document.querySelector<HTMLElement>('main p');
const paragraph = firstParagraph && !article?.contains(firstParagraph) ? firstParagraph : null;

const allowed = new Set(['p', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'blockquote', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'a', 'hr', 'code', 'pre', 'img']);
const blocked = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed']);
const directusUrl = 'https://directus-production-9d562552.up.railway.app';

function richText(html: string) {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const result = document.createDocumentFragment();

  function append(node: Node, parent: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.textContent ?? ''));
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    const tag = node.tagName.toLowerCase();
    if (blocked.has(tag)) return;
    const element = allowed.has(tag) ? document.createElement(tag) : document.createDocumentFragment();
    if (tag === 'a' && element instanceof HTMLAnchorElement) {
      const href = node.getAttribute('href');
      if (href) {
        try {
          const url = new URL(href, location.href);
          if (['https:', 'http:', 'mailto:'].includes(url.protocol)) element.href = url.href;
        } catch { /* External data can contain an invalid URL. */ }
      }
    }
    if (element instanceof HTMLImageElement) {
      try {
        const url = new URL(node.getAttribute('src') || '', location.origin);
        if (!([location.origin, directusUrl].includes(url.origin) && url.pathname.startsWith('/assets/'))) return;
        element.src = url.href;
        element.alt = node.getAttribute('alt') || '';
        element.loading = 'lazy';
      } catch { return; }
    }
    if (element instanceof HTMLHeadingElement) element.className = `heading-style-${tag} is-blue blog-article-${tag}`;
    for (const child of node.childNodes) append(child, element);
    parent.appendChild(element);
  }

  for (const child of parsed.body.childNodes) append(child, result);
  return result;
}

const route = location.pathname.replace(/\/$/, '') || '/';
const pageNumber = new URLSearchParams(location.search).get('721c3133_page');
const path = /^(?:\/es|\/en)?\/blog$/.test(route) && pageNumber && /^\d{1,2}$/.test(pageNumber) && Number(pageNumber) > 1
  ? `${route}/page/${pageNumber}` : route;
if (heading) {
  fetch(`/api/site-content?path=${encodeURIComponent(path)}`, { cache: 'no-store' })
    .then(async response => {
      if (response.status !== 200) return;
      const data = await response.json();
      if (!data || typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id)) return;
      const applyCopy = (field: 'headline' | 'intro' | 'article', value: unknown) => {
        if (typeof value !== 'string' || !value.trim()) return;
        if (field === 'headline') {
          if (heading.textContent?.trim() !== value.trim()) heading.textContent = value;
        } else if (field === 'intro' && paragraph) {
          const copy = richText(value);
          // The original introduction is a paragraph. Keep it as the layout element.
          if (copy.childNodes.length === 1 && copy.firstChild instanceof HTMLParagraphElement) {
            paragraph.replaceChildren(...copy.firstChild.childNodes);
          } else {
            const sections = Array.from(copy.childNodes);
            paragraph.replaceChildren();
            sections.forEach((section, index) => {
              if (index) paragraph.append(document.createElement('br'));
              if (section instanceof HTMLParagraphElement) paragraph.append(...section.childNodes);
              else paragraph.append(section);
            });
          }
        } else if (field === 'article' && article) {
          article.replaceChildren(richText(value));
        }
      };
      applyCopy('headline', data.headline);
      applyCopy('intro', data.intro);
      applyCopy('article', data.article);
      if (window.parent === window) return;
      const { apply, setAttr } = await import('@directus/visual-editing');
      for (const [field, element] of [['headline', heading], ['intro', paragraph], ['article', article]] as const) {
        if (element) element.setAttribute('data-directus', setAttr({ collection: 'site_pages', item: data.id, fields: field, mode: 'drawer' }));
      }
      await apply({ directusUrl, onSaved: () => location.reload() });
    })
    .catch(() => {
      // The built-in page stays available when the editorial service is unreachable.
    });
}
