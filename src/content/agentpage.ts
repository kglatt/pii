import { sameFields } from '../agent/gate';
import { hostOf } from '../agent/guard';
import { readPage } from '../agent/reader';

/**
 * Injected on demand into the one tab the agent drives. It reads the page and, when
 * told to, fills and submits the opt-out form. It never decides anything: the service
 * worker decides, and this only carries out an approved submission, refusing if the
 * page would send anything the person did not approve.
 */

interface SubmitArg {
  fields: Record<string, string>;
  allowedHosts: string[];
  passthrough: string[];
}

type SubmitResult = { ok: true } | { ok: false; error: string };

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function pickForm(doc: Document): HTMLFormElement | null {
  const forms = Array.from(doc.forms);
  const score = (f: HTMLFormElement) => f.querySelectorAll('input[required], input[name]').length;
  return forms.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function submit(arg: SubmitArg): SubmitResult {
  const form = pickForm(document);
  if (!form) return { ok: false, error: 'the page has no form' };

  const actionHost = hostOf(form.action || location.href);
  if (!actionHost || !arg.allowedHosts.includes(actionHost)) {
    return { ok: false, error: `the form posts to ${actionHost ?? 'an unknown address'}, which is not one of the supported sites` };
  }

  // 1. The approved fields: fill them, or for hidden ones check they already hold the approved value.
  for (const [name, value] of Object.entries(arg.fields)) {
    const control = form.querySelector<Control>(`[name="${CSS.escape(name)}"]`);
    if (!control) return { ok: false, error: `the form has no "${name}" field` };
    if (control instanceof HTMLInputElement && control.type === 'hidden') {
      if (control.value !== value) return { ok: false, error: `the hidden "${name}" field holds something other than what was approved` };
    } else {
      control.value = value;
      control.dispatchEvent(new Event('input', { bubbles: true }));
      control.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 2. Everything else the form could send: empty ones are switched off so they are not sent at all,
  //    and anything the page pre-filled that was not approved stops the submission.
  for (const control of Array.from(form.elements) as Control[]) {
    const name = control.getAttribute('name');
    if (!name || name in arg.fields || arg.passthrough.includes(name)) continue;
    if (control instanceof HTMLInputElement && ['submit', 'button', 'reset', 'image'].includes(control.type)) continue;
    if (control instanceof HTMLInputElement && ['checkbox', 'radio'].includes(control.type) && !control.checked) continue;
    if (control.value !== '') return { ok: false, error: `the page pre-filled "${name}", which was not approved` };
    control.disabled = true;
  }

  // 3. Last look: what the browser is about to send must be exactly what was approved.
  const sending: Record<string, string> = {};
  for (const [k, v] of new FormData(form).entries()) if (typeof v === 'string' && !arg.passthrough.includes(k)) sending[k] = v;
  if (!sameFields(sending, arg.fields)) return { ok: false, error: 'the form would send something other than what was approved' };

  form.requestSubmit();
  return { ok: true };
}

(globalThis as unknown as { __onepiiAgent: unknown }).__onepiiAgent = {
  read: () => readPage(document),
  submit
};
