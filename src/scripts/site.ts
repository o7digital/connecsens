if ('ontouchstart' in window || navigator.maxTouchPoints > 0) document.documentElement.classList.add('has-touch');

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

function activate(trigger: HTMLElement, action: () => void) {
  trigger.addEventListener('click', action);
  trigger.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    action();
  });
}

const nav = document.querySelector<HTMLElement>('.site-nav');
const menu = nav?.querySelector<HTMLElement>('.mobile-menu');
const menuTrigger = nav?.querySelector<HTMLElement>('.mobile-menu-trigger');
const mobile = matchMedia('(max-width: 991px)');

if (nav && menu && menuTrigger) {
  const originalPosition = document.createComment('Mobile navigation');
  const overlay = document.createElement('div');
  overlay.className = 'mobile-menu-overlay';
  overlay.hidden = true;
  menu.before(originalPosition);
  nav.append(overlay);

  const setMenu = (open: boolean) => {
    menuTrigger.setAttribute('aria-expanded', String(open));
    menuTrigger.classList.toggle('is-open', open);
    menu.toggleAttribute('data-menu-open', open);
    overlay.hidden = !open;
    if (open) {
      overlay.append(menu);
      if (!reducedMotion.matches) menu.animate(
        [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }],
        { duration: 400, easing: 'ease' },
      );
    } else {
      originalPosition.after(menu);
    }
  };

  activate(menuTrigger, () => setMenu(overlay.hidden));
  mobile.addEventListener('change', () => setMenu(false));
  document.addEventListener('click', event => {
    if (!overlay.hidden && event.target instanceof Node && !nav.contains(event.target)) setMenu(false);
  });
  menu.addEventListener('click', event => {
    if (event.target instanceof Element && event.target.closest('a')) setMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !overlay.hidden) {
      setMenu(false);
      menuTrigger.focus();
    }
  });
}

for (const dropdown of document.querySelectorAll<HTMLElement>('.site-dropdown')) {
  const trigger = dropdown.querySelector<HTMLElement>('.dropdown-trigger');
  const panel = dropdown.querySelector<HTMLElement>('.dropdown-menu');
  if (!trigger || !panel) continue;

  const setOpen = (open: boolean) => {
    trigger.setAttribute('aria-expanded', String(open));
    trigger.classList.toggle('is-open', open);
    panel.classList.toggle('is-open', open);
  };

  trigger.setAttribute('role', 'button');
  trigger.tabIndex = 0;
  setOpen(false);
  activate(trigger, () => setOpen(!panel.classList.contains('is-open')));
  document.addEventListener('click', event => {
    if (event.target instanceof Node && !dropdown.contains(event.target)) setOpen(false);
  });
  dropdown.addEventListener('keydown', event => {
    if (event.key === 'Escape' && panel.classList.contains('is-open')) {
      event.preventDefault();
      setOpen(false);
      trigger.focus();
    }
  });
}

for (const [index, trigger] of Array.from(document.querySelectorAll<HTMLElement>('.rl_faq1_question')).entries()) {
  const answer = trigger.nextElementSibling;
  if (!(answer instanceof HTMLElement) || !answer.classList.contains('rl_faq1_answer')) continue;
  answer.id = `answer-${index + 1}`;
  answer.inert = true;
  answer.setAttribute('data-faq-interactive', '');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', answer.id);
  trigger.setAttribute('role', 'button');
  trigger.tabIndex = 0;
  activate(trigger, () => {
    const open = answer.inert;
    trigger.setAttribute('aria-expanded', String(open));
    answer.inert = !open;
    if (!open && answer.style.height === 'auto' && !reducedMotion.matches) {
      answer.style.height = `${answer.getBoundingClientRect().height}px`;
      answer.getBoundingClientRect();
    }
    answer.style.height = open ? (reducedMotion.matches ? 'auto' : `${answer.scrollHeight}px`) : '0';
  });
  answer.addEventListener('transitionend', event => {
    if (event.target === answer && event.propertyName === 'height' && !answer.inert) {
      answer.style.height = 'auto';
    }
  });
}

if (!reducedMotion.matches) {
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting || !(target instanceof HTMLElement)) continue;
      const transform = target instanceof HTMLImageElement ? 'translateY(-45px)' : 'translateX(-45px)';
      target.animate([{ opacity: 0, transform }, { opacity: 1, transform: 'none' }], {
        duration: 650,
        easing: 'ease-out',
      });
      target.classList.remove('reveal-pending');
      observer.unobserve(target);
    }
  }, { threshold: 0.15 });

  for (const target of document.querySelectorAll<HTMLElement>('[data-reveal]')) {
    target.classList.add('reveal-pending');
    observer.observe(target);
  }
}

for (const wrapper of document.querySelectorAll('.wrapper')) {
  const text = wrapper.querySelector<HTMLElement>('.desc');
  const container = wrapper.querySelector('.desc-wrapper');
  const button = wrapper.querySelector<HTMLElement>('.more-info');
  if (!text || !container || !button || text.scrollHeight <= 200) continue;

  button.classList.add('visible');
  button.setAttribute('aria-expanded', 'false');
  button.addEventListener('click', event => {
    event.preventDefault();
    const expanded = container.classList.toggle('expanded');
    button.classList.toggle('expand', expanded);
    button.setAttribute('aria-expanded', String(expanded));
  });
}

for (const input of document.querySelectorAll<HTMLInputElement>('[data-phone-countries]')) {
  const init = (window as Window & {
    intlTelInput?: (input: HTMLInputElement, settings: { preferredCountries: string[] }) => { getNumber(): string };
  }).intlTelInput;
  if (!init) continue;

  const phone = init(input, { preferredCountries: input.dataset.phoneCountries?.split(',') ?? [] });
  input.form?.addEventListener('formdata', event => {
    if (input.value) event.formData.set(input.name, phone.getNumber() || input.value);
  });
}

document.addEventListener('submit', event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.matches('[data-compose-mail]')) return;

  event.preventDefault();
  const body = Array.from(new FormData(form), ([name, value]) => `${name}: ${String(value)}`).join('\r\n');
  const subject = encodeURIComponent(form.dataset.subject ?? '');
  const status = form.querySelector<HTMLElement>('[data-email-status]') ??
    form.parentElement?.querySelector<HTMLElement>('[data-newsletter-status]');

  if (status) {
    status.textContent = document.documentElement.lang === 'en'
      ? 'Send the prepared draft from your email application.'
      : document.documentElement.lang === 'es-ES'
      ? 'Envía el mensaje preparado desde tu aplicación de correo.'
      : 'Envoyez le message préparé depuis votre application de messagerie.';
    status.hidden = false;
  }

  window.location.href = `${form.action}?subject=${subject}&body=${encodeURIComponent(body)}`;
});

const contactMessages = {
  fr: {
    sent: 'Merci. Votre message a été envoyé.',
    error: 'Votre message n’a pas pu être envoyé. Réessayez dans un instant.',
  },
  es: {
    sent: 'Gracias. Tu mensaje se ha enviado.',
    error: 'No se pudo enviar tu mensaje. Vuelve a intentarlo en un momento.',
  },
  en: {
    sent: 'Thank you. Your message has been sent.',
    error: 'Your message could not be sent. Please try again in a moment.',
  },
};

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-contact-form]')) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const status = form.querySelector<HTMLElement>('[data-contact-status]');
  if (!button || !status) continue;
  const locale = document.documentElement.lang;
  const messages = locale.startsWith('en') ? contactMessages.en
    : locale.startsWith('es') ? contactMessages.es : contactMessages.fr;

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    form.setAttribute('aria-busy', 'true');
    status.hidden = true;
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
      });
      if (!response.ok) throw new Error('Contact submission failed');
      form.reset();
      status.textContent = messages.sent;
    } catch {
      status.textContent = messages.error;
    } finally {
      form.removeAttribute('aria-busy');
      button.disabled = false;
      status.hidden = false;
    }
  });
}
