import './style.css';
import { DiscogsError, fetchCollection, type Credentials, type Release } from './discogs';
import { pickRandom } from './random';
import { clearAll, loadCachedCollection, loadCredentials, saveCachedCollection, saveCredentials } from './storage';

const app = document.querySelector<HTMLDivElement>('#app');
if (!app) throw new Error('Élément #app introuvable');

let credentials: Credentials | null = null;
let releases: Release[] = [];
let syncedAt: string | null = null;
let lastPick: Release | undefined;
let sortDescending = false;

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

const collator = new Intl.Collator('fr', { sensitivity: 'base', numeric: true });

function byArtistThenTitle(a: Release, b: Release): number {
  return collator.compare(a.artist, b.artist) || collator.compare(a.title, b.title);
}

async function sync(creds: Credentials): Promise<void> {
  const fetched = await fetchCollection(creds);
  const timestamp = new Date().toISOString();
  await saveCredentials(creds);
  saveCachedCollection({ username: creds.username, syncedAt: timestamp, releases: fetched });
  credentials = creds;
  releases = fetched;
  syncedAt = timestamp;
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
      await sync({ username: username.value.trim(), token: token.value.trim() });
      renderCollection();
    } catch (error) {
      renderSetup(errorMessage(error));
    }
  });

  app!.replaceChildren(h('main', { class: 'setup' }, form));
}

function openPicker(): void {
  const pick = pickRandom(releases, lastPick);
  if (!pick) return;
  lastPick = pick;

  document.querySelector('.overlay')?.remove();
  const close = h('button', { class: 'ghost' }, 'Fermer');
  const again = h('button', { class: 'primary' }, 'Relancer');
  const overlay = h(
    'div',
    { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Disque tiré au sort' },
    h(
      'div',
      { class: 'card pick' },
      cover(pick, 'pick-cover'),
      h('h2', {}, pick.artist),
      h('p', {}, pick.title),
      h('p', { class: 'muted' }, meta(pick)),
      h('div', { class: 'actions' }, close, again),
    ),
  );

  close.addEventListener('click', () => overlay.remove());
  again.addEventListener('click', () => {
    overlay.remove();
    openPicker();
  });
  document.body.append(overlay);
}

function renderCollection(error = ''): void {
  const status = h('p', { class: 'muted', role: 'status' }, syncedAt ? `Synchronisé le ${new Date(syncedAt).toLocaleString('fr-FR')}` : '');
  const errorLine = h('p', { class: 'error', role: 'alert' }, error);
  const refresh = h('button', { class: 'secondary' }, 'Actualiser');
  const logout = h('button', { class: 'ghost' }, 'Déconnexion');
  const pickButton = h('button', { class: 'primary big' }, 'Tirer au sort');
  pickButton.disabled = releases.length === 0;
  const search = h('input', { type: 'search', placeholder: 'Rechercher un artiste ou un album', 'aria-label': 'Rechercher' });
  const count = h('p', { class: 'muted' });
  const sortToggle = h('button', { type: 'button', class: 'sort-toggle' });
  const list = h('ul', { class: 'list' });

  const renderList = (): void => {
    const query = normalize(search.value.trim());
    const matches = (query
      ? releases.filter((r) => normalize(`${r.artist} ${r.title}`).includes(query))
      : [...releases]
    ).sort((a, b) => (sortDescending ? byArtistThenTitle(b, a) : byArtistThenTitle(a, b)));
    sortToggle.textContent = sortDescending ? 'Artiste Z → A' : 'Artiste A → Z';
    sortToggle.setAttribute('aria-label', sortDescending ? 'Trier par artiste de Z à A' : 'Trier par artiste de A à Z');
    count.textContent = `${matches.length} disque${matches.length > 1 ? 's' : ''} sur ${releases.length}`;
    list.replaceChildren(
      ...matches.map((release) =>
        h(
          'li',
          { class: 'item' },
          cover(release, 'item-cover'),
          h('div', { class: 'item-text' }, h('strong', {}, release.artist), h('span', {}, release.title), h('small', { class: 'muted' }, meta(release))),
        ),
      ),
    );
  };

  search.addEventListener('input', renderList);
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
      await sync(credentials);
      renderCollection();
    } catch (err) {
      renderCollection(errorMessage(err));
    }
  });

  logout.addEventListener('click', async () => {
    if (!confirm('Supprimer le compte Discogs de ce téléphone ?')) return;
    await clearAll();
    credentials = null;
    releases = [];
    syncedAt = null;
    lastPick = undefined;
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
      list,
    ),
  );
  renderList();
}

async function boot(): Promise<void> {
  app!.replaceChildren(h('p', { class: 'muted center' }, 'Chargement…'));
  try {
    credentials = await loadCredentials();
    if (!credentials) return renderSetup();

    const cache = loadCachedCollection();
    if (cache && cache.username === credentials.username) {
      releases = cache.releases;
      syncedAt = cache.syncedAt;
      return renderCollection();
    }

    await sync(credentials);
    renderCollection();
  } catch (error) {
    if (credentials) renderCollection(errorMessage(error));
    else renderSetup(errorMessage(error));
  }
}

void boot();
