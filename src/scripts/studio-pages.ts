import { richText } from '../lib/rich-text';
import { addVideo, mediaUrl, renderVisualContent, replaceMedia, visibleTargets, type VisualContent, type VisualTarget } from '../lib/visual-content';
import { errorText, getElement, option, showMessage, studioRequest } from './studio-client';

interface StudioPage {
  id: string;
  route: string;
  language: string;
  status: 'draft' | 'published' | 'archived';
  headline: string;
  legacy?: { headline: string | null; intro: string | null; article: string | null };
  visual_content?: VisualContent | null;
  seo_title?: string | null;
  seo_description?: string | null;
  seo_locked?: boolean;
}

type Inspector = 'text' | 'seo' | 'media';
const empty = (): VisualContent => ({ text: {}, media: {} });
const markerStyles = `
  [data-cs-target] { cursor: pointer !important; }
  [data-cs-target="text"] { outline: 1px solid #32834c !important; background-color: #8ce4a44a !important; }
  [data-cs-target="photo"], [data-cs-target="video"] { outline: 2px solid #286bc1 !important; outline-offset: 2px; }
  [data-cs-target][data-cs-selected] { outline-width: 3px !important; outline-offset: 2px; }
  [data-cs-protected] [data-cs-target] { outline: 2px solid #c23b45 !important; background-color: #ed9a9a36 !important; cursor: default !important; }
`;

function publicUrl(route: string) {
  if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(route)) return '/fr';
  return route.replace(/^((?:\/en|\/es)?\/blog)\/page\/(\d+)$/, '$1?721c3133_page=$2');
}

function cleanHtml(editor: HTMLElement) {
  const clean = document.createElement('div');
  clean.append(richText(editor.innerHTML));
  return clean.innerHTML;
}

function insertedFiles(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const read = new FileReader();
    read.onload = () => resolve(String(read.result).split(',', 2)[1] ?? '');
    read.onerror = () => reject(read.error);
    read.readAsDataURL(file);
  });
}

export function createPageEditor() {
  const language = getElement<HTMLSelectElement>('page-language');
  const search = getElement<HTMLInputElement>('page-search');
  const choice = getElement<HTMLSelectElement>('page-list');
  const pageMessage = getElement('page-message');
  const feedback = getElement('edit-feedback');
  const editor = getElement('visual-editor');
  const frame = getElement<HTMLIFrameElement>('page-preview');
  const viewport = getElement('visual-viewport');
  const wrap = getElement('visual-frame-wrap');
  const save = getElement<HTMLButtonElement>('page-save');
  const status = getElement<HTMLSelectElement>('page-status');
  const publicLink = getElement<HTMLAnchorElement>('view-page');
  const textCopy = getElement('visual-text-copy');
  const seoTitle = getElement<HTMLInputElement>('seo-title');
  const seoDescription = getElement<HTMLTextAreaElement>('seo-description');
  const seoLocked = getElement<HTMLInputElement>('seo-locked');
  const mediaSelect = getElement<HTMLSelectElement>('media-select');
  const mediaAddress = getElement<HTMLInputElement>('media-url');
  const mediaAlt = getElement<HTMLInputElement>('media-alt');
  const mediaFile = getElement<HTMLInputElement>('media-file');
  const mediaApply = getElement<HTMLButtonElement>('media-apply');
  const mediaAdd = getElement<HTMLButtonElement>('media-add');
  const mediaMessage = getElement('media-feedback');
  let pages: StudioPage[] = [];
  let page: StudioPage | null = null;
  let working = empty();
  let all: VisualTarget[] = [];
  let selected: VisualTarget | undefined;
  let device = 1440;
  let mode = 'edit';
  let dirty = false;
  let saving = false;
  let sequence = 0;

  function warn(message: string, error = false) { showMessage(feedback, message, error); }
  function updateSave() { save.disabled = saving || !dirty || !page; }
  function changed() { dirty = true; updateSave(); warn('Modifications à enregistrer.'); }
  function resize() {
    const scale = Math.min(1, Math.max(0.15, (viewport.clientWidth - 20) / device));
    const height = Math.max(420, Math.round(window.innerHeight * 0.68));
    wrap.style.width = `${device * scale}px`;
    wrap.style.height = `${height}px`;
    frame.style.width = `${device}px`;
    frame.style.height = `${height / scale}px`;
    frame.style.transform = `scale(${scale})`;
    getElement('visual-size').textContent = `${device} px`;
  }
  new ResizeObserver(resize).observe(viewport);

  function inspector(kind: Inspector) {
    for (const name of ['text', 'seo', 'media'] as const) getElement(`inspector-${name}`).hidden = name !== kind;
  }

  function refreshMarkers() {
    if (!frame.contentDocument?.documentElement) return;
    frame.contentDocument.documentElement.toggleAttribute('data-cs-protected', seoLocked.checked);
    for (const target of all) {
      if (mode === 'edit') target.node.setAttribute('data-cs-target', target.kind);
      else target.node.removeAttribute('data-cs-target');
      const current = selected === target && mode === 'edit';
      target.node.toggleAttribute('data-cs-selected', current);
      if (target.kind !== 'text') continue;
      if (current && !seoLocked.checked) target.node.setAttribute('contenteditable', 'true');
      else target.node.removeAttribute('contenteditable');
    }
    const editable = selected?.kind === 'text' && mode === 'edit' && !seoLocked.checked;
    textCopy.contentEditable = String(editable);
    getElement('text-format').hidden = !editable;
    mediaFile.disabled = mediaApply.disabled = mediaAdd.disabled = mode !== 'edit' || seoLocked.checked;
  }

  function choose(target: VisualTarget, focus = false) {
    selected = target;
    refreshMarkers();
    if (target.kind === 'text') {
      inspector('text');
      const title = target.node.textContent?.trim().slice(0, 75) || 'Texte sélectionné';
      getElement('text-hint').textContent = seoLocked.checked ? 'Cette zone est protégée. Tu peux lever la protection dans l’onglet SEO.' : title;
      textCopy.replaceChildren(richText(cleanHtml(target.node)));
      textCopy.hidden = false;
      if (focus && !seoLocked.checked) target.node.focus();
    } else {
      inspector('media');
      mediaSelect.value = target.key;
      const change = working.media[target.key];
      const node = target.node as HTMLImageElement | HTMLVideoElement;
      mediaAddress.value = change?.url ?? (node.currentSrc || node.getAttribute('src') || '');
      mediaAlt.value = change?.alt ?? (target.kind === 'photo' ? (node as HTMLImageElement).alt : '');
      mediaAlt.parentElement!.hidden = target.kind !== 'photo';
      mediaFile.accept = target.kind === 'photo' ? 'image/jpeg,image/png,image/webp,image/avif' : 'video/mp4,video/webm';
      showMessage(mediaMessage, '');
    }
  }

  function editText(target: VisualTarget, origin: HTMLElement) {
    if (target.kind !== 'text' || seoLocked.checked || mode !== 'edit') return;
    const html = cleanHtml(origin);
    working.text[target.key] = html;
    const other = origin === target.node ? textCopy : target.node;
    other.replaceChildren(richText(html));
    changed();
  }

  function paste(event: ClipboardEvent) {
    if (!event.clipboardData) return;
    event.preventDefault();
    const doc = (event.currentTarget as HTMLElement).ownerDocument;
    doc.execCommand('insertText', false, event.clipboardData.getData('text/plain'));
  }

  const frameListeners: (() => void)[] = [];
  function wire<Kind extends keyof HTMLElementEventMap>(target: HTMLElement, type: Kind, listener: (event: HTMLElementEventMap[Kind]) => void) {
    target.addEventListener(type, listener);
    frameListeners.push(() => target.removeEventListener(type, listener));
  }

  frame.addEventListener('load', () => {
    for (const remove of frameListeners.splice(0)) remove();
    const doc = frame.contentDocument;
    if (!doc?.querySelector('main') || !page) return;
    const old = page.legacy;
    const h1 = doc.querySelector('main h1');
    const article = doc.querySelector('main .blog-post_content .article_content');
    const intro = h1?.parentElement?.querySelector('p') ?? doc.querySelector('main p');
    if (old?.headline && h1) h1.textContent = old.headline;
    if (old?.article && article) article.replaceChildren(richText(old.article, true));
    if (old?.intro && intro && !article?.contains(intro)) {
      const html = richText(old.intro);
      intro.replaceChildren(...(html.childElementCount === 1 && html.firstElementChild?.tagName === 'P' ? html.firstElementChild.childNodes : html.childNodes));
    }
    renderVisualContent(doc, working);
    all = visibleTargets(doc);
    const style = doc.createElement('style');
    style.textContent = markerStyles;
    doc.head.append(style);
    const media = all.filter(target => target.kind !== 'text');
    mediaSelect.replaceChildren(option('', 'Choisir un média'), ...media.map((target, index) => option(target.key,
      `${target.kind === 'photo' ? 'Photo' : 'Vidéo'} · ${(target.node as HTMLImageElement).alt || index + 1}`)));
    seoTitle.placeholder = doc.title;
    seoDescription.placeholder = doc.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
    for (const target of all) {
      wire(target.node, 'click', event => {
        if (mode !== 'edit' || (selected === target && target.kind === 'text' && !seoLocked.checked)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (selected !== target) choose(target, true);
      });
      if (target.kind === 'text') {
        wire(target.node, 'input', () => editText(target, target.node));
        wire(target.node, 'paste', paste);
      }
    }
    wire(doc.documentElement, 'click', event => {
      if ((event.target as Element | null)?.closest?.('a')) event.preventDefault();
    });
    wire(doc.documentElement, 'submit', event => event.preventDefault());
    resize();
    refreshMarkers();
  });

  function updateList() {
    const query = search.value.trim().toLocaleLowerCase('fr');
    const results = pages.filter(row => (!language.value || row.language === language.value) &&
      `${row.headline ?? ''} ${row.route}`.toLocaleLowerCase('fr').includes(query));
    choice.replaceChildren(...results.map(row => option(row.id, `${row.headline || row.route} · ${row.route}`)));
    if (results.some(row => row.id === page?.id)) choice.value = page!.id;
    else choice.selectedIndex = -1;
    return results;
  }

  async function selectPage(id: string) {
    if (!id) return;
    if (dirty && !window.confirm('Changer de page sans enregistrer les modifications ?')) { updateList(); return; }
    const request = ++sequence;
    showMessage(pageMessage, 'Chargement de la page…');
    try {
      const row = await studioRequest<StudioPage>('page', 'GET', undefined, id);
      if (request !== sequence) return;
      page = row;
      working = structuredClone(row.visual_content ?? empty());
      dirty = false;
      selected = undefined;
      all = [];
      textCopy.hidden = true;
      getElement('text-hint').textContent = 'Clique sur une zone verte pour modifier le texte directement sur la page.';
      status.value = row.status;
      seoTitle.value = row.seo_title ?? '';
      seoDescription.value = row.seo_description ?? '';
      seoLocked.checked = Boolean(row.seo_locked);
      const url = new URL(publicUrl(row.route), location.origin);
      publicLink.href = url.href;
      url.searchParams.set('studioPreview', '1');
      frame.src = url.href;
      getElement('route-label').textContent = row.route;
      editor.hidden = false;
      showMessage(pageMessage, '');
      inspector('text');
      warn('Clique sur un texte ou un média dans la page.');
      updateList();
      updateSave();
    } catch (error) {
      if (request === sequence) showMessage(pageMessage, errorText(error), true);
    }
  }

  search.addEventListener('input', updateList);
  language.addEventListener('change', () => {
    const results = updateList();
    if (page && !results.some(row => row.id === page?.id)) void selectPage(results[0]?.id ?? '');
  });
  choice.addEventListener('change', () => void selectPage(choice.value));
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-inspector]')) button.addEventListener('click', () => inspector(button.dataset.inspector as Inspector));
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-device]')) button.addEventListener('click', () => {
    device = Number(button.dataset.device);
    for (const other of document.querySelectorAll<HTMLButtonElement>('[data-device]')) other.setAttribute('aria-pressed', String(other === button));
    resize();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-visual-mode]')) button.addEventListener('click', () => {
    mode = button.dataset.visualMode ?? 'edit';
    for (const other of document.querySelectorAll<HTMLButtonElement>('[data-visual-mode]')) other.setAttribute('aria-pressed', String(other === button));
    editor.classList.toggle('show-preview', mode === 'preview');
    refreshMarkers();
    resize();
  });
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-command]')) {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      if (selected?.kind !== 'text' || !button.dataset.command || seoLocked.checked) return;
      const frameDoc = selected.node.ownerDocument;
      const target = frameDoc.activeElement === selected.node ? selected.node : textCopy;
      target.focus();
      target.ownerDocument.execCommand(button.dataset.command);
      editText(selected, target);
    });
  }
  textCopy.addEventListener('input', () => { if (selected) editText(selected, textCopy); });
  textCopy.addEventListener('paste', paste);
  for (const field of [seoTitle, seoDescription, seoLocked, status]) field.addEventListener('input', () => { changed(); refreshMarkers(); });
  mediaSelect.addEventListener('change', () => {
    const target = all.find(item => item.key === mediaSelect.value);
    if (target) { choose(target); target.node.scrollIntoView({ block: 'center' }); }
  });

  function setMedia(target: VisualTarget, address: string) {
    if (seoLocked.checked || mode !== 'edit') return;
    const url = mediaUrl(address);
    if (!url) { showMessage(mediaMessage, 'Renseigne une URL HTTPS valide.', true); return; }
    const change = { url: address, alt: mediaAlt.value.trim() };
    working.media[target.key] = change;
    replaceMedia(target, change);
    changed();
    showMessage(mediaMessage, 'Média remplacé dans l’aperçu. Enregistre la page pour publier le changement.');
  }
  mediaApply.addEventListener('click', () => {
    if (selected && selected.kind !== 'text') setMedia(selected, mediaAddress.value.trim());
    else showMessage(mediaMessage, 'Sélectionne d’abord une photo ou une vidéo.', true);
  });
  mediaAdd.addEventListener('click', () => {
    if (!frame.contentDocument || seoLocked.checked || mode !== 'edit') return;
    let number = 1;
    while (all.some(item => item.key === `studioextra-${number}`)) number++;
    const target = addVideo(frame.contentDocument, `studioextra-${number}`);
    if (!target) return;
    all.push(target);
    mediaSelect.append(option(target.key, 'Nouvelle vidéo'));
    wire(target.node, 'click', event => { if (mode === 'edit') { event.preventDefault(); choose(target); } });
    choose(target);
    target.node.scrollIntoView({ block: 'center' });
    showMessage(mediaMessage, 'Importe une vidéo ou indique son URL HTTPS.');
  });
  mediaFile.addEventListener('change', async () => {
    const file = mediaFile.files?.[0];
    const target = selected;
    if (!file || !target || target.kind === 'text') return;
    if (file.size > 3_000_000) { showMessage(mediaMessage, 'Le fichier dépasse 3 Mo. Tu peux aussi utiliser son URL HTTPS.', true); mediaFile.value = ''; return; }
    const pageId = page?.id;
    mediaFile.disabled = true;
    showMessage(mediaMessage, 'Importation…');
    try {
      const result = await studioRequest<{ url: string }>('upload', 'POST', { filename: file.name, type: file.type, content: await insertedFiles(file) });
      if (page?.id !== pageId || selected !== target) return;
      mediaAddress.value = result.url;
      setMedia(target, result.url);
    } catch (error) { showMessage(mediaMessage, errorText(error), true); }
    finally { mediaFile.value = ''; refreshMarkers(); }
  });

  save.addEventListener('click', async () => {
    if (!page || saving || !dirty) return;
    const id = page.id;
    saving = true;
    updateSave();
    try {
      page = await studioRequest<StudioPage>('page', 'PATCH', {
        status: status.value, title: seoTitle.value, description: seoDescription.value, locked: seoLocked.checked, visual: working,
      }, id);
      dirty = false;
      warn(page.status === 'published' ? 'Enregistré. Les modifications sont publiées.' : 'Enregistré en privé. Le site affiche son contenu d’origine.');
    } catch (error) { warn(errorText(error), true); }
    finally { saving = false; updateSave(); }
  });
  window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });

  return async function loadPages() {
    if (pages.length) { resize(); return; }
    try {
      pages = await studioRequest<StudioPage[]>('pages');
      const results = updateList();
      const first = results.find(row => row.route === '/fr') ?? results[0];
      if (first) await selectPage(first.id);
    } catch (error) { showMessage(pageMessage, errorText(error), true); }
  };
}
