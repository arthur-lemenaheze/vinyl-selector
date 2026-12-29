import './style.css';
import {
  DiscogsError,
  fetchCollection,
  fetchReleaseDetails,
  type Credentials,
  type Release,
  type ReleaseDetails,
} from './discogs';
import { pickRandom } from './random';
import { deezerSearchUrl, fetchDeezerAlbumUrl } from './deezer';
import { groupByInitial } from './letters';
import {
  compareText,
  countBy,
  dimensions,
  distinctValues,
  filterReleases,
  formatsOf,
  hasActiveFilters,
  NO_FILTERS,
  pickPool,
  type Filters,
} from './library';
import {
  clearAll,
  loadCachedCollection,
  loadCachedDetails,
  loadCredentials,
  loadListened,
  loadListenedDates,
  saveCachedCollection,
  saveCachedDetails,
  saveCredentials,
  saveListened,
  saveListenedDates,
} from './storage';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Élément #app introuvable');

type Tab = 'collection' | 'stats' | 'history';

const FILTER_LABELS: Record<keyof Filters, string> = {
  genre: 'Genre',
  style: 'Style',
  decade: 'Décennie',
  format: 'Format',
};

let credentials: Credentials | null = null;
let releases: Release[] = [];
let syncedAt: string | null = null;
let lastPickId: number | undefined;
let sortDescending = false;
let searchText = '';
let filters: Filters = { ...NO_FILTERS };
let listened = new Set<number>();
let listenedDates: Partial<Record<number, string>> = {};
let tab: Tab = 'collection';
let refreshList: (() => void) | null = null;
let syncController: AbortController | null = null;
let sheetController: AbortController | null = null;
let sheetKeyHandler: ((event: KeyboardEvent) => void) | null = null;
let shuffleTimer: number | undefined;
let settleTimer: number | undefined;
let pickerKeyHandler: ((event: KeyboardEvent) => void) | null = null;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function errorMessage(error: unknown): string {
  if (error instanceof DiscogsError) return error.message;
  if (error instanceof TypeError) return 'Connexion impossible. Vérifie ta connexion internet.';
  return 'Une erreur inattendue est survenue.';
}

function cover(release: Release, className: string): HTMLElement {
  if (!release.cover) return h('div', { class: `${className} placeholder`, 'aria-hidden': 'true' }, '♪');
  return h('img', { class: className, src: release.cover, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
}

function meta(release: Release): string {
  return [release.year, release.format].filter(Boolean).join(' · ');
}

function byArtistThenTitle(a: Release, b: Release): number {
  return compareText(a.artist, b.artist) || compareText(a.title, b.title);
}

function isListened(release: Release): boolean {
  return listened.has(release.id);
}

function setListened(release: Release, value: boolean): void {
  if (value) {
    listened.add(release.id);
    listenedDates[release.id] = new Date().toISOString();
  } else {
    listened.delete(release.id);
    delete listenedDates[release.id];
  }
  saveListened(listened);
  saveListenedDates(listenedDates);
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function sync(creds: Credentials, onProgress?: (loaded: number, total: number) => void): Promise<void> {
  const controller = new AbortController();
  syncController = controller;
  try {
    const fetched = await fetchCollection(creds, { signal: controller.signal, onProgress });
    const timestamp = new Date().toISOString();
    await saveCredentials(creds);
    saveCachedCollection({ username: creds.username, syncedAt: timestamp, releases: fetched });
    credentials = creds;
    releases = fetched;
    syncedAt = timestamp;
  } finally {
    if (syncController === controller) syncController = null;
  }
}

function renderSetup(message = ''): void {
  const username = h('input', {
    id: 'username',
    type: 'text',
    autocomplete: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    required: '',
  });
  const token = h('input', { id: 'token', type: 'password', autocomplete: 'off', required: '' });
  const submit = h('button', { type: 'submit', class: 'primary' }, 'Se connecter');
  const form = h(
    'form',
    { class: 'card' },
    h('h1', {}, 'Vinyl Selector'),
    h(
      'p',
      { class: 'muted' },
      'Renseigne ton nom d’utilisateur Discogs et un token personnel. Ils restent uniquement sur ce téléphone.',
    ),
    h('label', { for: 'username' }, 'Nom d’utilisateur Discogs', username),
    h('label', { for: 'token' }, 'Token personnel', token),
    h(
      'p',
      { class: 'hint' },
      'Discogs : Paramètres → Developers → Generate new token.',
    ),
    h('p', { class: 'error', role: 'alert' }, message),
    submit,
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    submit.disabled = true;
    submit.textContent = 'Connexion…';
    try {
      await sync({ username: username.value.trim(), token: token.value.trim() }, (loaded, total) => {
        submit.textContent = `Chargement ${loaded}/${total}`;
      });
      renderCollection();
    } catch (error) {
      renderSetup(errorMessage(error));
    }
  });

  app!.replaceChildren(h('main', { class: 'setup' }, form));
}

function closePicker(): void {
  document.querySelector('.pick-overlay')?.remove();
  clearInterval(shuffleTimer);
  clearTimeout(settleTimer);
  shuffleTimer = undefined;
  settleTimer = undefined;
  if (pickerKeyHandler) document.removeEventListener('keydown', pickerKeyHandler);
  pickerKeyHandler = null;
}

function showRelease(slot: HTMLElement, release: Release): void {
  slot.replaceChildren(
    cover(release, 'pick-cover'),
    h('h2', {}, release.artist),
    h('p', { class: 'pick-title' }, release.title),
    h('p', { class: 'muted' }, meta(release)),
  );
}

function openPicker(): void {
  const pool = pickPool(filterReleases(releases, filters), listened);
  const previous = pool.find((r) => r.id === lastPickId);
  const pick = pickRandom(pool, previous);
  if (!pick) return;
  lastPickId = pick.id;

  closePicker();
  const slot = h('div', { class: 'pick-info' });
  const listenButton = h('button', { class: 'secondary' }, '');
  const details = h('button', { class: 'secondary' }, 'Fiche');
  const close = h('button', { class: 'ghost' }, 'Fermer');
  const again = h('button', { class: 'primary' }, 'Relancer');
  const actions = h('div', { class: 'actions pick-actions' }, listenButton, details, close, again);
  actions.hidden = true;
  const card = h('div', { class: 'card pick shuffling' }, slot, actions);
  const overlay = h(
    'div',
    { class: 'overlay pick-overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Disque tiré au sort' },
    card,
  );

  const syncListenLabel = (): void => {
    listenButton.textContent = isListened(pick) ? 'Non écouté' : 'Marquer écouté';
  };
  listenButton.addEventListener('click', () => {
    setListened(pick, !isListened(pick));
    syncListenLabel();
    refreshList?.();
  });
  details.addEventListener('click', () => openSheet(pick));
  close.addEventListener('click', closePicker);
  again.addEventListener('click', openPicker);
  pickerKeyHandler = (event) => {
    if (event.key === 'Escape') closePicker();
  };
  document.addEventListener('keydown', pickerKeyHandler);
  document.body.append(overlay);

  const tick = (): void => showRelease(slot, pickRandom(pool) ?? pick);
  tick();
  shuffleTimer = window.setInterval(tick, 90);
  settleTimer = window.setTimeout(() => {
    clearInterval(shuffleTimer);
    shuffleTimer = undefined;
    card.classList.remove('shuffling');
    showRelease(slot, pick);
    syncListenLabel();
    actions.hidden = false;
  }, 1300);
}

function confirmDialog(message: string, confirmLabel: string): Promise<boolean> {
  document.querySelector('.confirm')?.remove();
  return new Promise((resolve) => {
    const cancel = h('button', { class: 'ghost' }, 'Annuler');
    const ok = h('button', { class: 'primary' }, confirmLabel);
    const overlay = h(
      'div',
      { class: 'overlay confirm', role: 'dialog', 'aria-modal': 'true', 'aria-label': message },
      h('div', { class: 'card' }, h('p', {}, message), h('div', { class: 'actions' }, cancel, ok)),
    );

    const finish = (result: boolean): void => {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
      resolve(result);
    };
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') finish(false);
    };
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    document.addEventListener('keydown', onKey);
    document.body.append(overlay);
    ok.focus();
  });
}

function externalLinks(release: Release): { node: HTMLElement; deezer: HTMLAnchorElement } {
  const deezer = h('a', { class: 'link-btn', href: deezerSearchUrl(release.artist, release.title), target: '_blank', rel: 'noopener' }, 'Deezer');
  const node = h(
    'div',
    { class: 'links' },
    h('a', { class: 'link-btn', href: `https://www.discogs.com/release/${release.id}`, target: '_blank', rel: 'noopener' }, 'Discogs'),
    deezer,
  );
  return { node, deezer };
}

function detailNodes(release: Release, details: ReleaseDetails): HTMLElement[] {
  const rows: [string, string][] = [
    ['Label', details.labels.join(', ') || release.label],
    ['Pays', details.country],
    ['Sortie', details.released],
    ['Genres', release.genres.join(', ')],
    ['Styles', release.styles.join(', ')],
    ['Format', formatsOf(release).join(', ')],
  ];
  const facts = h('dl', { class: 'facts' });
  for (const [term, value] of rows) {
    if (value) facts.append(h('dt', {}, term), h('dd', {}, value));
  }
  const tracks = details.tracklist.length
    ? h(
        'ol',
        { class: 'tracklist' },
        ...details.tracklist.map((track) =>
          h(
            'li',
            {},
            h('span', { class: 'track-pos' }, track.position),
            h('span', { class: 'track-title' }, track.title),
            h('small', { class: 'muted' }, track.duration),
          ),
        ),
      )
    : h('p', { class: 'muted' }, 'Tracklist indisponible.');
  return [facts, tracks];
}

async function loadSheetDetails(release: Release, signal: AbortSignal): Promise<ReleaseDetails> {
  const cached = loadCachedDetails(release.id);
  if (cached) return cached;
  if (!credentials) throw new Error('Identifiants introuvables.');
  const details = await fetchReleaseDetails(credentials, release.id, { signal });
  saveCachedDetails(release.id, details);
  return details;
}

function closeSheet(): void {
  document.querySelector('.sheet-overlay')?.remove();
  sheetController?.abort();
  sheetController = null;
  if (sheetKeyHandler) document.removeEventListener('keydown', sheetKeyHandler);
  sheetKeyHandler = null;
}

function openSheet(release: Release): void {
  closePicker();
  closeSheet();

  const body = h('div', { class: 'sheet-body' }, h('p', { class: 'muted' }, 'Chargement de la fiche…'));
  const listenButton = h('button', { class: 'secondary' }, '');
  const syncListenLabel = (): void => {
    listenButton.textContent = isListened(release) ? 'Marquer non écouté' : 'Marquer écouté';
  };
  syncListenLabel();
  listenButton.addEventListener('click', () => {
    setListened(release, !isListened(release));
    syncListenLabel();
    refreshList?.();
  });
  const close = h('button', { class: 'sheet-close', type: 'button', 'aria-label': 'Fermer' }, '×');
  close.addEventListener('click', closeSheet);
  const links = externalLinks(release);

  const sheet = h(
    'div',
    { class: 'card sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': release.title },
    close,
    h(
      'div',
      { class: 'sheet-head' },
      cover(release, 'sheet-cover'),
      h(
        'div',
        {},
        h('h2', {}, release.artist),
        h('p', { class: 'pick-title' }, release.title),
        h('p', { class: 'muted' }, meta(release)),
      ),
    ),
    links.node,
    listenButton,
    body,
  );
  document.body.append(h('div', { class: 'overlay sheet-overlay' }, sheet));

  sheetKeyHandler = (event) => {
    if (event.key === 'Escape') closeSheet();
  };
  document.addEventListener('keydown', sheetKeyHandler);

  const controller = new AbortController();
  sheetController = controller;
  // En cas d'échec, le lien reste sur la recherche Deezer.
  fetchDeezerAlbumUrl(release.artist, release.title, { signal: controller.signal })
    .then((url) => {
      if (url) links.deezer.href = url;
    })
    .catch(() => undefined);
  loadSheetDetails(release, controller.signal)
    .then((details) => body.replaceChildren(...detailNodes(release, details)))
    .catch((error: unknown) => {
      if (!isAbortError(error)) body.replaceChildren(h('p', { class: 'error', role: 'alert' }, errorMessage(error)));
    });
}

function releaseItem(release: Release): HTMLElement {
  const item = h(
    'li',
    { class: 'item' },
    cover(release, 'item-cover'),
    h(
      'div',
      { class: 'item-text' },
      h('strong', {}, release.artist),
      h('span', {}, release.title),
      h('small', { class: 'muted' }, meta(release)),
    ),
  );
  if (isListened(release)) {
    item.classList.add('listened');
    item.append(h('span', { class: 'badge' }, '✓ Écouté'));
  }
  item.addEventListener('click', () => openSheet(release));
  return item;
}

function barRows(entries: [string, number][]): HTMLElement {
  const max = Math.max(1, ...entries.map(([, count]) => count));
  return h(
    'div',
    { class: 'bars' },
    ...entries.map(([label, count]) => {
      const fill = h('span', { class: 'bar-fill' });
      fill.style.width = `${(count / max) * 100}%`;
      return h(
        'div',
        { class: 'bar-row' },
        h('span', { class: 'bar-label' }, label),
        h('span', { class: 'bar' }, fill),
        h('span', { class: 'bar-count' }, String(count)),
      );
    }),
  );
}

function tabBar(active: Tab): HTMLElement {
  const makeTab = (id: Tab, label: string): HTMLButtonElement => {
    const button = h('button', { type: 'button', class: id === active ? 'tab active' : 'tab' }, label);
    if (id === active) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => {
      tab = id;
      render();
    });
    return button;
  };
  return h(
    'nav',
    { class: 'tabbar', 'aria-label': 'Navigation' },
    makeTab('collection', 'Collection'),
    makeTab('history', 'Historique'),
    makeTab('stats', 'Statistiques'),
  );
}

function render(): void {
  if (tab === 'stats') renderStats();
  else if (tab === 'history') renderHistory();
  else renderCollection();
}

function renderHistory(): void {
  refreshList = null;
  const played = releases
    .filter(isListened)
    .sort((a, b) => (listenedDates[b.id] ?? '').localeCompare(listenedDates[a.id] ?? '') || byArtistThenTitle(a, b));
  const items = played.map((release) => {
    const date = listenedDates[release.id];
    const item = h(
      'li',
      { class: 'item listened' },
      cover(release, 'item-cover'),
      h(
        'div',
        { class: 'item-text' },
        h('strong', {}, release.artist),
        h('span', {}, release.title),
        h(
          'small',
          { class: 'muted' },
          date ? `Écouté le ${new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'Date inconnue',
        ),
      ),
    );
    item.addEventListener('click', () => openSheet(release));
    return item;
  });

  app!.replaceChildren(
    h(
      'main',
      { class: 'collection stats' },
      h(
        'header',
        {},
        h('h1', {}, 'Historique'),
        h('p', { class: 'muted' }, `${played.length} disque${played.length > 1 ? 's' : ''} écouté${played.length > 1 ? 's' : ''}`),
      ),
      played.length
        ? h('ul', { class: 'list' }, ...items)
        : h('p', { class: 'muted center' }, 'Aucun disque marqué comme écouté pour le moment.'),
      tabBar('history'),
    ),
  );
}

function renderStats(): void {
  refreshList = null;
  const total = releases.length;
  const listenedCount = releases.filter(isListened).length;
  const percent = total ? Math.round((listenedCount / total) * 100) : 0;

  const reset = h('button', { class: 'ghost' }, 'Remettre à zéro');
  reset.disabled = listenedCount === 0;
  reset.addEventListener('click', async () => {
    const confirmed = await confirmDialog('Effacer l’historique des disques écoutés ?', 'Effacer');
    if (!confirmed) return;
    listened = new Set();
    listenedDates = {};
    saveListened(listened);
    saveListenedDates(listenedDates);
    renderStats();
  });

  const section = (title: string, body: HTMLElement): HTMLElement => h('section', { class: 'card stat-card' }, h('h2', {}, title), body);
  const decades = countBy(releases, dimensions.decade).sort(([a], [b]) =>
    a === 'Inconnue' ? 1 : b === 'Inconnue' ? -1 : a.localeCompare(b),
  );

  app!.replaceChildren(
    h(
      'main',
      { class: 'collection stats' },
      h(
        'header',
        {},
        h('h1', {}, 'Statistiques'),
        h('p', { class: 'muted' }, `${total} disque${total > 1 ? 's' : ''} dans la collection`),
      ),
      section(
        'Écoutés',
        h(
          'div',
          {},
          h('p', {}, `${listenedCount} sur ${total} (${percent} %)`),
          barRows([
            ['Écoutés', listenedCount],
            ['Non écoutés', total - listenedCount],
          ]),
          reset,
        ),
      ),
      section('Genres', barRows(countBy(releases, dimensions.genre).slice(0, 10))),
      section('Décennies', barRows(decades)),
      section('Labels', barRows(countBy(releases, dimensions.label).slice(0, 10))),
      section('Formats', barRows(countBy(releases, dimensions.format).slice(0, 8))),
      tabBar('stats'),
    ),
  );
}

function renderCollection(error = ''): void {
  const status = h('p', { class: 'muted', role: 'status' }, syncedAt ? `Synchronisé le ${new Date(syncedAt).toLocaleString('fr-FR')}` : '');
  const errorLine = h('p', { class: 'error', role: 'alert' }, error);
  const refresh = h('button', { class: 'secondary' }, 'Actualiser');
  const logout = h('button', { class: 'ghost' }, 'Déconnexion');
  const pickButton = h('button', { class: 'primary big' }, 'Tirer au sort');
  pickButton.disabled = filterReleases(releases, filters).length === 0;
  const search = h('input', { type: 'search', placeholder: 'Rechercher un artiste ou un album', 'aria-label': 'Rechercher' });
  search.value = searchText;
  const count = h('p', { class: 'muted' });
  const sortToggle = h('button', { type: 'button', class: 'sort-toggle' });
  const letterNav = h('nav', { class: 'letter-nav', 'aria-label': 'Aller à une lettre' });
  const list = h('ul', { class: 'list' });
  const selects = (Object.keys(FILTER_LABELS) as (keyof Filters)[]).map((key) => {
    const values = distinctValues(releases, dimensions[key]);
    if (filters[key] && !values.includes(filters[key])) filters = { ...filters, [key]: '' };
    const select = h('select', { 'aria-label': FILTER_LABELS[key] });
    select.append(h('option', { value: '' }, `${FILTER_LABELS[key]} : tous`));
    for (const value of values) select.append(h('option', { value }, value));
    select.value = filters[key];
    select.addEventListener('change', () => {
      filters = { ...filters, [key]: select.value };
      renderCollection();
    });
    return select;
  });
  const resetFilters = h('button', { class: 'ghost reset-filters' }, 'Effacer les filtres');
  resetFilters.hidden = !hasActiveFilters(filters);
  resetFilters.addEventListener('click', () => {
    filters = { ...NO_FILTERS };
    renderCollection();
  });
  const filtersBox = h('div', { class: 'filters' }, ...selects, resetFilters);

  const renderList = (): void => {
    const query = normalize(search.value.trim());
    const base = filterReleases(releases, filters);
    const matches = (query
      ? base.filter((r) => normalize(`${r.artist} ${r.title}`).includes(query))
      : [...base]
    ).sort((a, b) => (sortDescending ? byArtistThenTitle(b, a) : byArtistThenTitle(a, b)));
    sortToggle.textContent = sortDescending ? 'Artiste Z → A' : 'Artiste A → Z';
    sortToggle.setAttribute('aria-label', sortDescending ? 'Trier par artiste de Z à A' : 'Trier par artiste de A à Z');
    count.textContent = `${matches.length} disque${matches.length > 1 ? 's' : ''} sur ${releases.length}`;
    const rows: HTMLElement[] = [];
    const chips: HTMLButtonElement[] = [];
    for (const group of groupByInitial(matches, (r) => r.artist)) {
      const header = h('li', { class: 'letter' }, group.letter);
      const chip = h('button', { type: 'button', class: 'letter-chip' }, group.letter);
      chip.addEventListener('click', () => header.scrollIntoView({ block: 'start', behavior: 'smooth' }));
      chips.push(chip);
      rows.push(header, ...group.items.map(releaseItem));
    }
    list.replaceChildren(...rows);
    letterNav.replaceChildren(...chips);
  };

  search.addEventListener('input', () => {
    searchText = search.value;
    renderList();
  });
  sortToggle.addEventListener('click', () => {
    sortDescending = !sortDescending;
    renderList();
  });
  pickButton.addEventListener('click', openPicker);

  refresh.addEventListener('click', async () => {
    if (!credentials) return;
    refresh.disabled = true;
    refresh.textContent = 'Actualisation…';
    try {
      await sync(credentials, (loaded, total) => {
        refresh.textContent = `Actualisation ${loaded}/${total}`;
      });
      renderCollection();
    } catch (err) {
      if (!isAbortError(err)) renderCollection(errorMessage(err));
    }
  });

  logout.addEventListener('click', async () => {
    const confirmed = await confirmDialog('Supprimer le compte Discogs de ce téléphone ?', 'Supprimer');
    if (!confirmed) return;
    syncController?.abort();
    await clearAll();
    credentials = null;
    releases = [];
    syncedAt = null;
    lastPickId = undefined;
    listened = new Set();
    listenedDates = {};
    filters = { ...NO_FILTERS };
    searchText = '';
    tab = 'collection';
    refreshList = null;
    renderSetup();
  });

  app!.replaceChildren(
    h(
      'main',
      { class: 'collection' },
      h('header', {}, h('h1', {}, 'Ma collection'), status, errorLine, h('div', { class: 'actions' }, refresh, logout)),
      pickButton,
      search,
      h('div', { class: 'sort-row' }, count, sortToggle),
      filtersBox,
      letterNav,
      list,
      tabBar('collection'),
    ),
  );
  refreshList = renderList;
  renderList();
}

async function boot(): Promise<void> {
  const placeholder = h('p', { class: 'muted center' }, 'Chargement…');
  app!.replaceChildren(placeholder);
  try {
    listened = loadListened();
    listenedDates = loadListenedDates();
    credentials = await loadCredentials();
    if (!credentials) return renderSetup();

    const cache = loadCachedCollection();
    if (cache && cache.username === credentials.username) {
      releases = cache.releases;
      syncedAt = cache.syncedAt;
      return renderCollection();
    }

    await sync(credentials, (loaded, total) => {
      placeholder.textContent = `Chargement ${loaded}/${total}`;
    });
    renderCollection();
  } catch (error) {
    if (credentials) renderCollection(errorMessage(error));
    else renderSetup(errorMessage(error));
  }
}

void boot();
