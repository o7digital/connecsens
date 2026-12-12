export class StudioRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function studioRequest<T>(action: string, method = 'GET', body?: object, id?: string): Promise<T> {
  const query = new URLSearchParams({ action, ...(id && { id }) });
  const response = await fetch(`/api/studio?${query}`, {
    method, cache: 'no-store',
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && action !== 'login') document.dispatchEvent(new Event('studio-session-expired'));
    throw new StudioRequestError(response.status, data?.error || 'Le service ne répond pas. Réessaie dans un instant.');
  }
  return data as T;
}

export function getElement<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function showMessage(element: HTMLElement, message: string, error = false) {
  element.textContent = message;
  element.hidden = !message;
  element.classList.toggle('error', error);
}

export function errorText(error: unknown) {
  return error instanceof StudioRequestError ? error.message : 'La connexion a échoué. Réessaie dans un instant.';
}

export function option(value: string, label: string) {
  return new Option(label, value);
}

export function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, value: string) {
  const element = document.createElement(tag);
  element.textContent = value;
  return element;
}
