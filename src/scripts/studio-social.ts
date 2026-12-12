import { errorText, getElement, option, showMessage, studioRequest, textElement } from './studio-client';

interface Node {
  id: string; title: string; notes: string; color: string; x: number; y: number;
}
interface EditorialMap {
  id: string; revision: number; title: string; root: string;
  nodes: Node[]; edges: { id: string; from: string; to: string; label: string }[];
  strokes: { id: string; points: { x: number; y: number }[] }[];
}

export function createMindMap() {
  const selector = getElement<HTMLSelectElement>('map-select');
  const message = getElement('map-message');
  const workspace = getElement('map-workspace');
  const nodes = getElement('map-nodes');
  const editor = getElement<HTMLFormElement>('map-editor');
  const mapTitle = editor.elements.namedItem('mapTitle') as HTMLInputElement;
  const title = editor.elements.namedItem('title') as HTMLInputElement;
  const notes = editor.elements.namedItem('notes') as HTMLTextAreaElement;
  const save = editor.querySelector<HTMLButtonElement>('[type="submit"]')!;
  let maps: EditorialMap[] = [];
  let current: EditorialMap | null = null;
  let selected: Node | undefined;

  function updateText() {
    if (!current || !selected) return;
    current.title = mapTitle.value.trim();
    selected.title = title.value.trim();
    selected.notes = notes.value;
  }

  function renderNodes(next?: string) {
    workspace.hidden = !current;
    if (!current) return;
    const currentMap = current;
    selected = current.nodes.find(item => item.id === (next ?? currentMap.root));
    mapTitle.value = current.title;
    title.value = selected?.title ?? '';
    notes.value = selected?.notes ?? '';
    const graph = document.createElement('div');
    graph.className = 'map-graph';
    const xs = current.nodes.map(node => node.x);
    const ys = current.nodes.map(node => node.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    const x = (value: number) => minX === maxX ? 500 : 150 + (value - minX) * 700 / (maxX - minX);
    const y = (value: number) => minY === maxY ? 300 : 70 + (value - minY) * 460 / (maxY - minY);
    const namespace = 'http://www.w3.org/2000/svg';
    const edges = document.createElementNS(namespace, 'svg');
    edges.setAttribute('viewBox', '0 0 1000 600');
    edges.setAttribute('preserveAspectRatio', 'none');
    edges.setAttribute('aria-hidden', 'true');
    const byId = new Map(current.nodes.map(node => [node.id, node]));
    for (const edge of current.edges) {
      const from = byId.get(edge.from), to = byId.get(edge.to);
      if (!from || !to) continue;
      const line = document.createElementNS(namespace, 'line');
      for (const [name, value] of Object.entries({ x1: x(from.x), y1: y(from.y), x2: x(to.x), y2: y(to.y) })) {
        line.setAttribute(name, String(value));
      }
      edges.append(line);
    }
    graph.append(edges, ...current.nodes.map(node => {
      const button = textElement('button', node.title || 'Sans titre');
      button.type = 'button';
      button.dataset.color = node.color;
      button.classList.toggle('map-root', node.id === currentMap.root);
      button.style.left = `${x(node.x) / 10}%`;
      button.style.top = `${y(node.y) / 6}%`;
      button.setAttribute('aria-pressed', String(node.id === selected?.id));
      button.addEventListener('click', () => { updateText(); renderNodes(node.id); });
      return button;
    }));
    nodes.replaceChildren(graph);
  }

  function displayMaps(id?: string) {
    selector.replaceChildren(...maps.map(map => option(map.id, map.title)));
    current = maps.find(map => map.id === id) ?? maps[0] ?? null;
    selector.value = current?.id ?? '';
    renderNodes();
    showMessage(message, maps.length ? '' : 'Crée une carte pour commencer.');
  }

  selector.addEventListener('change', () => displayMaps(selector.value));
  getElement('map-new').addEventListener('click', () => {
    const root = crypto.randomUUID();
    current = { id: crypto.randomUUID(), revision: 0, title: 'Nouvelle carte', root, nodes: [{ id: root, title: 'Thème principal', notes: '', color: 'blue', x: 740, y: 450 }], edges: [], strokes: [] };
    selector.append(option(current.id, current.title));
    selector.value = current.id;
    renderNodes();
    mapTitle.focus();
  });
  getElement('map-add').addEventListener('click', () => {
    if (!current || !selected || current.nodes.length >= 150) return;
    updateText();
    const index = current.nodes.length;
    const node = { id: crypto.randomUUID(), title: 'Nouvelle idée', notes: '', color: 'green', x: 430 + index % 4 * 300, y: 180 + Math.floor(index % 24 / 4) * 175 };
    current.nodes.push(node);
    current.edges.push({ id: crypto.randomUUID(), from: selected.id, to: node.id, label: '' });
    renderNodes(node.id);
    title.select();
  });
  editor.addEventListener('submit', async event => {
    event.preventDefault();
    if (!current || save.disabled) return;
    updateText();
    const id = current.id;
    const selectedId = selected?.id;
    save.disabled = true;
    try {
      const value = await studioRequest<EditorialMap>('maps', 'POST', current);
      maps = [value, ...maps.filter(item => item.id !== id)];
      displayMaps(id);
      renderNodes(selectedId);
      showMessage(message, 'Carte enregistrée dans le CRM O7.');
    } catch (error) { showMessage(message, errorText(error), true); }
    finally { save.disabled = false; }
  });
  return async function load() {
    showMessage(message, 'Chargement de la carte…');
    try {
      const result = await studioRequest<{ maps: EditorialMap[] }>('maps');
      maps = result.maps;
      displayMaps(current?.id);
    } catch (error) { showMessage(message, errorText(error), true); }
  };
}

interface BufferDraft { id: string; version: number; title: string; text: string; mediaUrl: string; sent: number }
interface BufferWorkspace { configured: boolean; organizationId: string; campaigns: BufferDraft[] }
interface Channel { id: string; name: string; displayName?: string; service: string }

export function createBuffer() {
  const message = getElement('buffer-message');
  const connectionText = getElement('buffer-connection');
  const connector = getElement<HTMLFormElement>('buffer-connect');
  const channelPanel = getElement('buffer-channels');
  const channelList = getElement('channels-list');
  const drafts = getElement('buffer-drafts');
  const form = getElement<HTMLFormElement>('buffer-draft');
  const send = getElement<HTMLButtonElement>('buffer-send');
  const connect = connector.querySelector<HTMLButtonElement>('[type="submit"]')!;
  const save = form.querySelector<HTMLButtonElement>('[type="submit"]')!;
  let selected: BufferDraft | undefined;
  let connected = false;
  let dirty = false;

  function toggleSend() {
    send.disabled = !selected || !connected || dirty || !channelList.querySelector('input:checked');
  }

  function select(row?: BufferDraft) {
    selected = row;
    dirty = false;
    for (const field of ['title', 'text', 'mediaUrl'] as const) {
      (form.elements.namedItem(field) as HTMLInputElement).value = row?.[field] ?? '';
    }
    toggleSend();
  }

  async function load() {
    try {
      const value = await studioRequest<BufferWorkspace>('buffer');
      (connector.elements.namedItem('organizationId') as HTMLInputElement).value = value.organizationId;
      connectionText.textContent = value.configured ? 'Clé enregistrée. Vérification des canaux…' : 'Connecte le compte Buffer de Connec’Sens pour charger les canaux.';
      drafts.replaceChildren(...(value.campaigns.length ? value.campaigns.map(draft => {
        const button = textElement('button', draft.title);
        button.type = 'button';
        if (draft.sent) button.append(textElement('small', `${draft.sent} brouillon(s) transféré(s)`));
        button.addEventListener('click', () => select(draft));
        return button;
      }) : [textElement('p', 'Aucun brouillon social pour le moment.')]));
      connected = false;
      channelPanel.hidden = true;
      channelList.replaceChildren();
      if (value.configured) {
        const result = await studioRequest<{ organization: { name: string }; channels: Channel[] }>('buffer-channels');
        connectionText.textContent = result.channels.length ? `Connecté à ${result.organization.name}` : 'Compte connecté. Aucun canal disponible.';
        connected = Boolean(result.channels.length);
        channelPanel.hidden = !connected;
        channelList.replaceChildren(...result.channels.map(channel => {
          const label = document.createElement('label');
          const input = document.createElement('input');
          input.type = 'checkbox'; input.value = channel.id;
          label.append(input, `${channel.displayName || channel.name} · ${channel.service}`);
          return label;
        }));
      }
      toggleSend();
    } catch (error) { showMessage(message, errorText(error), true); }
  }

  channelList.addEventListener('change', toggleSend);
  getElement('buffer-new').addEventListener('click', () => select());
  form.addEventListener('input', () => { dirty = true; toggleSend(); });
  connector.addEventListener('submit', async event => {
    event.preventDefault();
    if (connect.disabled) return;
    connect.disabled = true;
    try {
      await studioRequest('buffer-connection', 'PATCH', Object.fromEntries(new FormData(connector)));
      (connector.elements.namedItem('apiKey') as HTMLInputElement).value = '';
      showMessage(message, 'Configuration enregistrée.');
      await load();
    } catch (error) { showMessage(message, errorText(error), true); }
    finally { connect.disabled = false; }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form)) as Record<'title' | 'text' | 'mediaUrl', string>;
      const result = await studioRequest<{ id: string; version: number }>('buffer-draft', selected ? 'PATCH' : 'POST', { ...values, version: selected?.version }, selected?.id);
      select({ ...values, ...result, sent: selected?.sent ?? 0 });
      showMessage(message, 'Brouillon enregistré dans le CRM O7.');
      await load();
    } catch (error) { showMessage(message, errorText(error), true); }
    finally { save.disabled = false; }
  });
  send.addEventListener('click', async () => {
    if (!selected || send.disabled) return;
    const channelIds = Array.from(channelList.querySelectorAll<HTMLInputElement>('input:checked'), item => item.value);
    send.disabled = true;
    try {
      const result = await studioRequest<{ confirmed: number; total: number }>('buffer-send', 'POST', { version: selected.version, channelIds }, selected.id);
      showMessage(message, `${result.confirmed} sur ${result.total} transférés dans Buffer.${result.confirmed < result.total ? ' Vérifie les autres dans Buffer.' : ''}`, result.confirmed < result.total);
      await load();
    } catch (error) { showMessage(message, errorText(error), true); }
    finally { toggleSend(); }
  });
  return load;
}
