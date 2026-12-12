import { richText } from '../lib/rich-text';
import { errorText, getElement, showMessage, studioRequest, textElement } from './studio-client';

interface StudioPage {
  id: string;
  route: string;
  language: string;
  status: 'draft' | 'published' | 'archived';
  headline: string;
  intro: string | null;
  article: string | null;
  hasIntro: boolean;
  hasArticle: boolean;
}

function publicRoute(route: string) {
  if (!/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/.test(route)) return '/fr';
  return route.replace(/^((?:\/en|\/es)?\/blog)\/page\/(\d+)$/, '$1?721c3133_page=$2');
}

export function createPageEditor() {
  const language = getElement<HTMLSelectElement>('page-language');
  const search = getElement<HTMLInputElement>('page-search');
  const list = getElement('page-list');
  const count = getElement('page-count');
  const message = getElement('page-message');
  const form = getElement<HTMLFormElement>('page-editor');
  const headline = getElement<HTMLInputElement>('page-title');
  const status = form.elements.namedItem('status') as HTMLSelectElement;
  const intro = getElement('copy-intro');
  const article = getElement('copy-article');
  const preview = getElement<HTMLIFrameElement>('page-preview');
  const previewToggle = getElement<HTMLButtonElement>('preview-toggle');
  const viewPage = getElement<HTMLAnchorElement>('view-page');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  let rows: StudioPage[] = [];
  let selected: StudioPage | null = null;
  let selectedRequest = 0;
  let originalCopy = { intro: '', article: '' };

  function renderList() {
    const query = search.value.trim().toLocaleLowerCase('fr');
    const matches = rows.filter(row => (!language.value || row.language === language.value) &&
      `${row.headline ?? ''} ${row.route}`.toLocaleLowerCase('fr').includes(query));
    count.textContent = `${matches.length} ${matches.length === 1 ? 'page' : 'pages'}`;
    list.replaceChildren(...matches.map(row => {
      const button = textElement('button', row.headline || row.route);
      button.type = 'button';
      button.append(textElement('small', row.route));
      button.setAttribute('aria-pressed', String(row.id === selected?.id));
      button.addEventListener('click', () => void selectPage(row.id));
      return button;
    }));
  }

  function setPreview(open: boolean) {
    preview.hidden = !open;
    previewToggle.setAttribute('aria-expanded', String(open));
    previewToggle.textContent = open ? 'Fermer l’aperçu' : 'Aperçu';
    if (open && selected) preview.src = publicRoute(selected.route);
    else preview.removeAttribute('src');
  }

  async function selectPage(id: string) {
    const request = ++selectedRequest;
    setPreview(false);
    form.hidden = true;
    showMessage(message, 'Chargement de la page…');
    try {
      const row = await studioRequest<StudioPage>('page', 'GET', undefined, id);
      if (request !== selectedRequest) return;
      selected = row;
      headline.value = row.headline ?? '';
      status.value = row.status;
      intro.replaceChildren(richText(row.intro ?? ''));
      article.replaceChildren(richText(row.article ?? ''));
      originalCopy = { intro: intro.innerHTML, article: article.innerHTML };
      document.querySelector<HTMLElement>('[data-rich-field="intro"]')!.hidden = !row.hasIntro;
      document.querySelector<HTMLElement>('[data-rich-field="article"]')!.hidden = !row.hasArticle;
      getElement('route-label').textContent = `${row.language} · ${row.route}`;
      viewPage.href = publicRoute(row.route);
      renderList();
      showMessage(message, '');
      form.hidden = false;
    } catch (error) {
      if (request === selectedRequest) showMessage(message, errorText(error), true);
    }
  }

  language.addEventListener('change', renderList);
  search.addEventListener('input', renderList);
  previewToggle.addEventListener('click', () => setPreview(preview.hidden));

  for (const button of form.querySelectorAll<HTMLButtonElement>('[data-command]')) {
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => {
      const editor = button.closest('[data-rich-field]')?.querySelector<HTMLElement>('[contenteditable]');
      editor?.focus();
      if (editor && button.dataset.command) document.execCommand(button.dataset.command, false, button.dataset.value);
    });
  }
  for (const editor of [intro, article]) {
    editor.addEventListener('paste', event => {
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      event.preventDefault();
      const html = clipboard.getData('text/html');
      const paste = document.createElement('div');
      if (html) paste.append(richText(html));
      else paste.textContent = clipboard.getData('text/plain');
      document.execCommand('insertHTML', false, paste.innerHTML);
    });
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected || submit.disabled) return;
    const id = selected.id;
    const data: Record<string, string> = { headline: headline.value, status: status.value };
    for (const [field, editor] of [['intro', intro], ['article', article]] as const) {
      if (originalCopy[field] === editor.innerHTML) continue;
      const cleaned = document.createElement('div');
      cleaned.append(richText(editor.innerHTML));
      data[field] = cleaned.textContent?.trim() || cleaned.querySelector('img') ? cleaned.innerHTML : '';
    }
    submit.disabled = true;
    showMessage(message, 'Enregistrement…');
    try {
      const row = await studioRequest<StudioPage>('page', 'PATCH', data, id);
      rows = rows.map(item => item.id === id ? row : item);
      renderList();
      if (selected?.id !== id) return;
      selected = row;
      originalCopy = { intro: intro.innerHTML, article: article.innerHTML };
      if (!preview.hidden) preview.src = publicRoute(row.route);
      showMessage(message, row.status === 'published' ? 'Enregistré. Le contenu est à jour sur le site.' : 'Enregistré. Le site affiche son contenu d’origine pour cette page.');
    } catch (error) {
      if (selected?.id === id) showMessage(message, errorText(error), true);
    } finally { submit.disabled = false; }
  });

  return async function loadPages() {
    if (rows.length) return;
    try {
      rows = await studioRequest<StudioPage[]>('pages');
      renderList();
      const first = rows.find(row => row.route === '/fr');
      if (first) await selectPage(first.id);
    } catch (error) { showMessage(message, errorText(error), true); }
  };
}
