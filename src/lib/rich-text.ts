const allowed = new Set(['p', 'strong', 'b', 'em', 'i', 'u', 's', 'span', 'br', 'blockquote', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'a', 'hr', 'code', 'pre', 'img']);
const blocked = new Set(['script', 'style', 'template', 'iframe', 'object', 'embed']);
const cms = 'https://directus-production-9d562552.up.railway.app';

export function richText(html: string, articleStyle = false) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const result = document.createDocumentFragment();

  function append(node: Node, parent: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.textContent ?? ''));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const source = node as Element;
    const tag = source.tagName.toLowerCase();
    if (blocked.has(tag)) return;
    const element = allowed.has(tag) ? document.createElement(tag) : document.createDocumentFragment();
    if (element instanceof HTMLAnchorElement) {
      const href = source.getAttribute('href');
      if (href) {
        try {
          const url = new URL(href, location.href);
          if (['https:', 'http:', 'mailto:'].includes(url.protocol)) element.setAttribute('href', href);
        } catch { /* Imported text can contain an invalid URL. */ }
      }
    }
    if (element instanceof HTMLImageElement) {
      const src = source.getAttribute('src');
      if (!src) return;
      try {
        const url = new URL(src, location.origin);
        if (![location.origin, cms].includes(url.origin) || !url.pathname.startsWith('/assets/')) return;
        element.setAttribute('src', src);
        element.alt = source.getAttribute('alt') || '';
        element.loading = 'lazy';
      } catch { return; }
    }
    if (articleStyle && element instanceof HTMLHeadingElement) element.className = `heading-style-${tag} is-blue blog-article-${tag}`;
    for (const child of source.childNodes) append(child, element);
    parent.appendChild(element);
  }

  for (const child of template.content.childNodes) append(child, result);
  return result;
}
