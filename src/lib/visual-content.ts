import { richText } from './rich-text';

export type MediaChange = { url: string; alt: string };
export type VisualContent = { text: Record<string, string>; media: Record<string, MediaChange> };
export type VisualTarget = { key: string; node: HTMLElement; kind: 'text' | 'photo' | 'video' };

const textSelector = 'h1,h2,h3,h4,h5,h6,p,li,figcaption,blockquote';
const ignored = 'form, [hidden], [aria-hidden="true"], [data-studio-ignore], noscript';

export function visibleTargets(doc: Document): VisualTarget[] {
  const main = doc.querySelector('main');
  if (!main) return [];
  const targets: VisualTarget[] = [];
  for (const node of main.querySelectorAll<HTMLElement>(`${textSelector},img,video`)) {
    if (node.closest(ignored)) continue;
    const kind = node.tagName === 'IMG' ? 'photo' : node.tagName === 'VIDEO' ? 'video' : 'text';
    if (kind === 'text' && (!node.textContent?.trim() || node.querySelector(`${textSelector},img,video`))) continue;
    const parts: string[] = [];
    let current: Element | null = node;
    while (current && current !== main) {
      const tag = current.localName;
      let index = 1;
      for (let sibling = current.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
        if (sibling.localName === tag) index++;
      }
      parts.unshift(`${tag}-${index}`);
      current = current.parentElement;
    }
    targets.push({ key: node.dataset.csMediaId || parts.join('/'), kind, node });
  }
  return targets;
}

export function mediaUrl(value: string, origin = location.origin) {
  try {
    const url = new URL(value, origin);
    return url.protocol === 'https:' || (url.origin === origin && url.pathname.startsWith('/assets/')) ? url : null;
  } catch { return null; }
}

export function replaceMedia(target: VisualTarget, change: MediaChange) {
  const url = mediaUrl(change.url);
  if (!url) return;
  if (target.kind === 'photo') {
    const image = target.node as HTMLImageElement;
    image.closest('picture')?.querySelectorAll('source').forEach(source => source.removeAttribute('srcset'));
    image.removeAttribute('srcset');
    image.removeAttribute('sizes');
    image.src = url.href;
    image.alt = change.alt;
  } else if (target.kind === 'video') {
    const video = target.node as HTMLVideoElement;
    video.src = url.href;
    video.load();
  }
}

export function addVideo(doc: Document, key: string): VisualTarget | undefined {
  const main = doc.querySelector('main');
  if (!main || !/^studioextra-\d+$/.test(key)) return;
  const section = doc.createElement('section');
  section.className = 'studio-added-video';
  const video = doc.createElement('video');
  video.dataset.csMediaId = key;
  video.controls = true;
  video.preload = 'metadata';
  section.append(video);
  main.append(section);
  return { key, kind: 'video', node: video };
}

export function renderVisualContent(doc: Document, changes?: VisualContent) {
  const targets = visibleTargets(doc);
  for (const key of Object.keys(changes?.media ?? {})) {
    if (!key.startsWith('studioextra-') || targets.some(target => target.key === key)) continue;
    const target = addVideo(doc, key);
    if (target) targets.push(target);
  }
  if (!changes) return;
  for (const target of targets) {
    if (target.kind === 'text' && typeof changes.text?.[target.key] === 'string') {
      target.node.replaceChildren(richText(changes.text[target.key]));
    }
    const medium = changes.media?.[target.key];
    if (medium && target.kind !== 'text') replaceMedia(target, medium);
  }
}
