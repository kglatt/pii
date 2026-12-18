/**
 * A small notice shown on the page. It lives in a closed shadow root so the
 * page's styles cannot change it and its styles cannot leak into the page.
 * All text is set with textContent, never as HTML.
 */

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  message: string;
  detail?: string;
  actions?: ToastAction[];
  timeoutMs?: number;
}

const CSS = `
:host { all: initial; }
.toast {
  position: fixed; right: 16px; bottom: 16px; z-index: 2147483647;
  max-width: 340px; box-sizing: border-box; padding: 12px 14px;
  background: #14213d; color: #fff; border-radius: 10px;
  font: 13px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
  box-shadow: 0 6px 24px rgba(0,0,0,.3);
}
.msg { font-weight: 600; }
.detail { margin-top: 2px; opacity: .85; word-break: break-word; }
.actions { margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap; }
button {
  font: inherit; cursor: pointer; border-radius: 6px; padding: 4px 10px;
  border: 1px solid rgba(255,255,255,.5); background: transparent; color: #fff;
}
button.primary { background: #fca311; border-color: #fca311; color: #14213d; font-weight: 600; }
`;

let current: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

export function dismissToast(): void {
  if (timer) clearTimeout(timer);
  current?.remove();
  current = null;
}

export function showToast(opts: ToastOptions): void {
  dismissToast();
  const host = document.createElement('div');
  host.setAttribute('data-pii-scrub', 'toast');
  const root = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = CSS;

  const box = document.createElement('div');
  box.className = 'toast';
  box.setAttribute('role', 'status');

  const msg = document.createElement('div');
  msg.className = 'msg';
  msg.textContent = opts.message;
  box.append(msg);

  if (opts.detail) {
    const d = document.createElement('div');
    d.className = 'detail';
    d.textContent = opts.detail;
    box.append(d);
  }

  if (opts.actions?.length) {
    const row = document.createElement('div');
    row.className = 'actions';
    opts.actions.forEach((a, i) => {
      const b = document.createElement('button');
      b.textContent = a.label;
      if (i === 0) b.className = 'primary';
      // Keep keyboard focus (and the text cursor) in the page's text box.
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        dismissToast();
        a.onClick();
      });
      row.append(b);
    });
    box.append(row);
  }

  root.append(style, box);
  (document.body ?? document.documentElement).append(host);
  current = host;
  timer = setTimeout(dismissToast, opts.timeoutMs ?? (opts.actions?.length ? 15000 : 5000));
}
