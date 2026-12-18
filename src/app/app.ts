import { cleanPanel } from './clean';
import { el } from './dom';
import { homePanel } from './home';
import type { Where } from './open';
import { removePanel } from './remove';
import { settingsPanel } from './settings';
import { loadSettings, saveSettings } from '../core/storage';
import type { Settings } from '../core/types';

/* ---------- shell ---------- */

/** Links and bookmarks from earlier versions keep working. */
const LEGACY: Record<string, Where> = { agent: 'remove', optouts: 'remove', text: 'clean', files: 'clean' };

async function main() {
  let settings = await loadSettings();
  const getSettings = () => settings;
  const update = async (next: Settings) => {
    await saveSettings(next);
    settings = await loadSettings();
  };

  const go = (where: Where) => show(where);

  const tabs: [Where, string, () => HTMLElement][] = [
    ['home', 'Home', () => homePanel(go)],
    ['remove', 'Remove my data', () => removePanel()],
    ['clean', 'Clean', () => cleanPanel(getSettings)],
    ['settings', 'Settings', () => settingsPanel(getSettings, update)]
  ];

  const nav = document.getElementById('tabs') as HTMLElement;
  const main = document.getElementById('main') as HTMLElement;

  function show(id: string) {
    const wanted = LEGACY[id] ?? id;
    const tab = tabs.find((t) => t[0] === wanted) ?? (tabs[0] as (typeof tabs)[number]);
    nav.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab[0])));
    main.replaceChildren(tab[2]());
    history.replaceState(null, '', `#${tab[0]}`);
    window.scrollTo(0, 0);
  }

  for (const [id, label] of tabs) {
    const b = el('button', { type: 'button', role: 'tab', 'data-tab': id }, label);
    b.addEventListener('click', () => show(id));
    nav.append(b);
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1)));
  show(location.hash.slice(1));
}

void main();
