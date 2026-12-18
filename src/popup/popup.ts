import { openApp } from '../app/open';
import { loadOverview, setProtection } from '../app/summary';

/** The toolbar popup: is protection on, does anything need you, and a way into the full page. */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

async function render(): Promise<void> {
  const o = await loadOverview();
  const on = o.pasteMode !== 'off';
  const sw = $<HTMLInputElement>('protect');
  sw.checked = on;
  $('protect-state').textContent = on ? 'On' : 'Off';
  $('protect-hint').textContent = on
    ? 'Personal details are hidden when you paste into AI chats.'
    : 'Pasting into AI chats is not being checked.';

  const todo = $('todo');
  todo.className = o.needsYou ? 'todo due' : 'todo ok';
  todo.textContent = o.needsYou
    ? o.needsYou === 1
      ? '1 thing is waiting for you'
      : `${o.needsYou} things are waiting for you`
    : 'Nothing is waiting for you';
  $('open-remove').textContent = o.needsYou ? 'Take a look' : 'Remove my data';
}

$<HTMLInputElement>('protect').addEventListener('change', async (e) => {
  await setProtection((e.target as HTMLInputElement).checked);
  await render();
});

const open = (where: 'home' | 'remove' | 'clean') => async () => {
  await openApp(where);
  window.close();
};
$('open-home').addEventListener('click', open('home'));
$('open-remove').addEventListener('click', open('remove'));
$('open-clean').addEventListener('click', open('clean'));

void render();
