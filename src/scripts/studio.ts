import { createCrm } from './studio-crm';
import { errorText, getElement, showMessage, StudioRequestError, studioRequest } from './studio-client';
import { createPageEditor } from './studio-pages';
import { createBuffer, createMindMap } from './studio-social';

const signIn = getElement('sign-in');
const studio = getElement('studio');
const login = getElement<HTMLFormElement>('login-form');
const loginError = getElement('login-error');
const password = getElement<HTMLInputElement>('login-password');
const reveal = getElement<HTMLButtonElement>('show-password');
const submit = login.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const logout = getElement<HTMLButtonElement>('studio-logout');
const mobileNav = getElement<HTMLButtonElement>('mobile-nav');
const sidebar = getElement('studio-sidebar');
const account = getElement('account-email');
const breadcrumb = getElement('breadcrumb');
const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-panel]'));
const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-nav]'));
const loaders = { site: createPageEditor(), crm: createCrm(), carte: createMindMap(), buffer: createBuffer() };
let active = false;

function setMobileNav(open: boolean) {
  sidebar.dataset.open = String(open);
  mobileNav.setAttribute('aria-expanded', String(open));
}

function setSection() {
  if (!active) return;
  const hash = location.hash.slice(1);
  const nav = links.find(link => link.dataset.nav === hash) ?? links[0];
  const section = nav?.dataset.nav ?? 'accueil';
  for (const link of links) {
    if (link === nav) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  for (const panel of panels) panel.hidden = panel.dataset.panel !== section;
  breadcrumb.textContent = nav?.textContent?.trim().replace(/^[◈▤◉⌘▱]\s*/, '') || 'Vue d’ensemble';
  setMobileNav(false);
  window.scrollTo(0, 0);
  if (Object.hasOwn(loaders, section)) void loaders[section as keyof typeof loaders]();
}

function openStudio(email: string) {
  active = true;
  signIn.hidden = true;
  studio.hidden = false;
  account.textContent = email;
  login.reset();
  setSection();
}

mobileNav.addEventListener('click', () => setMobileNav(mobileNav.getAttribute('aria-expanded') !== 'true'));
window.addEventListener('hashchange', setSection);
document.addEventListener('keydown', event => { if (event.key === 'Escape') setMobileNav(false); });
reveal.addEventListener('click', () => {
  const visible = password.type === 'password';
  password.type = visible ? 'text' : 'password';
  reveal.textContent = visible ? 'Masquer' : 'Afficher';
  reveal.setAttribute('aria-pressed', String(visible));
});

login.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  showMessage(loginError, '');
  try {
    const session = await studioRequest<{ email: string }>('login', 'POST', Object.fromEntries(new FormData(login)));
    openStudio(session.email);
  } catch (error) {
    showMessage(loginError, errorText(error), true);
    password.select();
  } finally { submit.disabled = false; }
});

logout.addEventListener('click', async () => {
  logout.disabled = true;
  try {
    await studioRequest('logout', 'POST');
    location.replace(location.pathname);
  } catch (error) {
    logout.textContent = errorText(error);
    logout.disabled = false;
  }
});
document.addEventListener('studio-session-expired', () => {
  if (active) location.reload();
});

studioRequest<{ email: string }>('session').then(session => openStudio(session.email)).catch(error => {
  if (!(error instanceof StudioRequestError && error.status === 401)) showMessage(loginError, errorText(error), true);
});
