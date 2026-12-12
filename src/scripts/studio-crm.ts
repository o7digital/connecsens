import { errorText, getElement, option, showMessage, studioRequest, textElement } from './studio-client';

type Resource = 'clients' | 'deals' | 'tasks';
interface RecordRow {
  id: string;
  [key: string]: unknown;
}
interface Stage { id: string; name: string }
interface Pipeline { id: string; name: string; stages: Stage[] }

const definitions = {
  clients: { singular: 'Contact', columns: ['Nom', 'Organisation', 'E-mail', 'Statut'], empty: 'Aucun contact pour le moment.' },
  deals: { singular: 'Opportunité', columns: ['Nom', 'Contact', 'Montant', 'Étape'], empty: 'Aucune opportunité pour le moment.' },
  tasks: { singular: 'Tâche', columns: ['Titre', 'Contact', 'Échéance', 'Statut'], empty: 'Aucune tâche pour le moment.' },
};
const statuses: Record<string, string> = { PROSPECT: 'Prospect', CLIENT: 'Client', LOST: 'Inactif', PENDING: 'À faire', IN_PROGRESS: 'En cours', DONE: 'Terminée' };
const priorities: Record<string, string> = { LOW: 'Basse', MEDIUM: 'Normale', HIGH: 'Haute', URGENT: 'Urgente' };
const string = (value: unknown) => typeof value === 'string' ? value : '';
const contactName = (row: RecordRow) => [string(row.firstName), string(row.name)].filter(Boolean).join(' ');
const dictionary = (obj: Record<string, string>) => Object.entries(obj).map(([value, label]) => option(value, label));

export function createCrm() {
  const message = getElement('crm-message');
  const records = getElement('crm-records');
  const add = getElement<HTMLButtonElement>('crm-add');
  const dialog = getElement<HTMLDialogElement>('crm-dialog');
  const fields = getElement('crm-fields');
  const form = getElement<HTMLFormElement>('crm-form');
  const saveError = getElement('crm-save-error');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  let resource: Resource = 'clients';
  let contacts: RecordRow[] = [];
  let pipelines: Pipeline[] = [];
  let editId: string | undefined;
  let activeLoad = 0;

  function renderRows(rows: RecordRow[]) {
    if (!rows.length) {
      records.replaceChildren(textElement('p', definitions[resource].empty));
      return;
    }
    const table = document.createElement('table');
    const headers = table.createTHead().insertRow();
    for (const label of [...definitions[resource].columns, 'Actions']) headers.append(textElement('th', label));
    const tableBody = table.createTBody();
    for (const row of rows) {
      const contact = contacts.find(item => item.id === row.clientId);
      const stage = pipelines.find(item => item.id === row.pipelineId)?.stages.find(item => item.id === row.stageId);
      const values = resource === 'clients' ? [contactName(row), string(row.company), string(row.email), statuses[string(row.clientStatus)]]
        : resource === 'deals' ? [string(row.title), contact && contactName(contact), `${row.value ?? ''} ${string(row.currency)}`.trim(), stage?.name]
        : [string(row.title), contact && contactName(contact), string(row.dueDate).slice(0, 10), statuses[string(row.status)]];
      const tr = tableBody.insertRow();
      for (const value of values) tr.insertCell().textContent = value || '—';
      const button = textElement('button', 'Modifier');
      button.className = 'button quiet';
      button.type = 'button';
      button.addEventListener('click', () => edit(row));
      tr.insertCell().append(button);
    }
    records.replaceChildren(table);
  }

  async function load(next = resource) {
    const request = ++activeLoad;
    resource = next;
    add.disabled = true;
    records.replaceChildren();
    showMessage(message, 'Chargement du CRM…');
    for (const button of document.querySelectorAll<HTMLButtonElement>('[data-resource]')) {
      button.setAttribute('aria-pressed', String(button.dataset.resource === next));
    }
    try {
      const primary = await studioRequest<RecordRow[]>(next);
      const related = next === 'clients' ? primary : await studioRequest<RecordRow[]>('clients');
      const availablePipelines = next === 'deals' ? await studioRequest<Pipeline[]>('pipelines') : [];
      if (request !== activeLoad) return;
      contacts = related;
      pipelines = availablePipelines;
      renderRows(primary);
      const needsContact = next === 'tasks' && !contacts.length;
      add.disabled = needsContact || (next === 'deals' && !pipelines.length);
      add.textContent = next === 'clients' ? 'Ajouter un contact' : next === 'deals' ? 'Ajouter une opportunité' : 'Ajouter une tâche';
      showMessage(message, needsContact ? 'Ajoute un contact pour lui attribuer une tâche.' : '');
    } catch (error) {
      if (request === activeLoad) showMessage(message, errorText(error), true);
    }
  }

  function edit(row?: RecordRow) {
    editId = row?.id;
    fields.replaceChildren();
    getElement('crm-dialog-title').textContent = `${row ? 'Modifier' : 'Ajouter'} · ${definitions[resource].singular}`;
    showMessage(saveError, '');
    const field = (name: string, label: string, type: string, required = false, choices?: HTMLOptionElement[], fallback = '') => {
      const control = choices ? document.createElement('select') : document.createElement('input');
      if (control instanceof HTMLInputElement) {
        control.type = type;
        if (type === 'number') { control.min = '0'; control.step = '0.01'; }
        else if (type === 'text') control.maxLength = name === 'title' ? 180 : 120;
      } else if (choices) control.replaceChildren(...choices);
      control.name = name;
      control.required = required;
      const value = row?.[name];
      if (value != null || fallback) control.value = type === 'date' ? string(value).slice(0, 10) : String(value ?? fallback);
      const caption = textElement('label', label);
      caption.append(control);
      fields.append(caption);
      return control;
    };
    if (resource === 'clients') {
      field('firstName', 'Prénom', 'text');
      field('name', 'Nom', 'text', true);
      field('company', 'Organisation', 'text');
      field('email', 'E-mail', 'email');
      field('phone', 'Téléphone', 'tel');
      field('clientStatus', 'Statut', '', true, dictionary({ PROSPECT: 'Prospect', CLIENT: 'Client', LOST: 'Inactif' }), 'PROSPECT');
    } else {
      field('title', 'Titre', 'text', true);
      field('clientId', 'Contact', '', resource === 'tasks', [option('', 'Choisir un contact'), ...contacts.map(item => option(item.id, contactName(item)))]);
      if (resource === 'deals') {
        const pipeline = field('pipelineId', 'Pipeline', '', true, pipelines.map(item => option(item.id, item.name)));
        const stage = field('stageId', 'Étape', '', true, []) as HTMLSelectElement;
        const setStages = (preferred?: string) => {
          const options = pipelines.find(item => item.id === pipeline.value)?.stages ?? [];
          stage.replaceChildren(...options.map(item => option(item.id, item.name)));
          if (preferred && options.some(item => item.id === preferred)) stage.value = preferred;
        };
        setStages(string(row?.stageId));
        pipeline.addEventListener('change', () => setStages());
        field('value', 'Montant', 'number', true, undefined, '0');
        field('currency', 'Devise', '', true, ['EUR', 'USD', 'MXN', 'CAD'].map(value => option(value, value)), 'EUR');
        field('expectedCloseDate', 'Clôture prévue', 'date');
      } else {
        field('dueDate', 'Échéance', 'date');
        field('status', 'Statut', '', true, dictionary({ PENDING: 'À faire', IN_PROGRESS: 'En cours', DONE: 'Terminée' }), 'PENDING');
        field('priority', 'Priorité', '', true, dictionary(priorities), 'MEDIUM');
      }
    }
    dialog.showModal();
  }

  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-resource]')) {
    button.addEventListener('click', () => void load(button.dataset.resource as Resource));
  }
  getElement('crm-close').addEventListener('click', () => dialog.close());
  add.addEventListener('click', () => edit());
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const payload: Record<string, string | number> = {};
    for (const [key, value] of new FormData(form)) {
      const text = String(value).trim();
      if (text) payload[key] = key === 'value' ? Number(text) : text;
    }
    submit.disabled = true;
    showMessage(saveError, '');
    try {
      await studioRequest(resource, editId ? 'PATCH' : 'POST', payload, editId);
      dialog.close();
      await load();
      showMessage(message, 'Enregistré dans le CRM O7.');
    } catch (error) { showMessage(saveError, errorText(error), true); }
    finally { submit.disabled = false; }
  });
  return () => load();
}
