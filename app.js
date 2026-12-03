import { statuses, normalize, load, saveBook, removeBook, saveSeries, replaceLibrary, validateBook, validateBackup, loadAppearance, saveAppearance, insertBooks, bookKey } from './db.js';
import { catalogSources, catalogStreams, searchPage, fetchDescription } from './books-api.js';
import { parseBookList } from './bulk-import.js';

const paths = {
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h1m-1 6h1m-1 6h1"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  back: '<path d="m12 5-7 7 7 7M5 12h15"/>',
  calendar: '<rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 3v6m8-6v6M4 11h16"/>',
  book: '<path d="M12 7c-2-2-5-3-9-2v14c4-1 7 0 9 2 2-2 5-3 9-2V5c-4-1-7 0-9 2zm0 0v14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5"/>',
  chart: '<path d="M4 20h16M6 17v-6m6 6V5m6 12V8"/>',
  settings: '<path d="M10 3h4l.6 2.4 2 .9 2.2-1.1 2 3.5-1.7 1.6v2.5l1.7 1.6-2 3.5-2.2-1.1-2 .9L14 20h-4l-.6-2.3-2-.9-2.2 1.1-2-3.5 1.7-1.6v-2.5L3.2 8.7l2-3.5 2.2 1.1 2-.9z"/><circle cx="12" cy="11.5" r="2.7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  edit: '<path d="m14 6 4 4M4 20l4-.8L20 7l-4-4L4.8 15z"/>',
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
document.querySelectorAll('[data-icon]').forEach(node => { node.innerHTML = icon(node.dataset.icon); });

const main = document.querySelector('#main');
const dashboard = document.querySelector('#dashboard');
const details = document.querySelector('#details');
const detailsBody = document.querySelector('#details-body');
const statusIcons = { read: 'check', reading: 'book', todo: 'bookmark' };
const editor = document.querySelector('#editor');
const bookForm = document.querySelector('#book-form');
const formError = document.querySelector('#form-error');
const notice = document.querySelector('#notice');
const routes = ['biblioteka', 'szukaj', 'serie', 'statystyki', 'ustawienia'];
const state = { books: [], series: new Map(), filter: '', query: '', layout: 'list', sort: 'title', results: [], catalogQuery: '', catalogMode: 'auto', catalogAuthor: '', catalogMessage: '', streams: [] };
let editingId;
let detailId;
let appearance;
let photoUrl;
let noticeTimer;
let catalogRequest;
let bulkPreview;
let bulkRun = 0;
let descriptionRequest;
let pending = false;
let ready = false;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const compare = (a, b) => a.localeCompare(b, 'pl', { numeric: true });
const route = () => {
  const hash = location.hash.slice(1);
  return routes.includes(hash) ? hash : 'biblioteka';
};

function notify(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  notice.hidden = false;
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 4500);
}

async function refresh() {
  const [books, series] = await load();
  state.books = books.sort((a, b) => compare(a.title, b.title));
  state.series = new Map(series.map(({ key, total }) => [key, total]));
  cacheCovers();
}

function heading(title, description, action = '') {
  return '<div class="hero"><div><h1>' + title + '</h1><p>' + description + '</p></div>' + action + '</div>';
}

function addButton(label = 'Dodaj książkę', attributes = 'data-add') {
  return '<button class="primary" type="button" ' + attributes + '>' + icon('plus') + label + '</button>';
}

function empty(symbol, title, description, action = '') {
  return '<div class="empty"><span class="empty-icon" data-icon="">' + icon(symbol) +
    '</span><h2>' + title + '</h2><p class="muted">' + description + '</p>' + action + '</div>';
}

function cover(book) {
  return '<div class="cover" aria-hidden="true">' + icon('book') +
    (book.cover ? '<img alt="" loading="lazy" referrerpolicy="no-referrer" src="' + escape(book.cover) + '">' : '') + '</div>';
}

document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement && event.target.closest('.cover')) event.target.remove();
}, true);

function statusBadge(status) {
  return '<span class="badge status-' + status + '">' + icon(statusIcons[status]) + statuses[status] + '</span>';
}

function card(book) {
  const id = escape(book.id);
  const title = escape(book.title);
  const series = book.series ? '<p class="book-series">' + icon('layers') + '<span>' +
    escape(book.series + (book.volume ? ' · tom ' + book.volume : '')) + '</span></p>' : '';
  return '<article class="book library-book"><button class="book-cover-button" data-detail="' + id +
    '" aria-label="Szczegóły książki ' + title + '">' + cover(book) + '</button>' +
    '<div class="book-info"><h3><button data-detail="' + id + '">' + title + '</button></h3><p>' + escape(book.author) +
    '</p>' + series + '</div><div class="book-actions">' + statusBadge(book.status) +
    '<details class="book-menu"><summary aria-label="Menu książki ' + title + '">' + icon('more') + '</summary>' +
    '<button data-edit="' + id + '">Edytuj książkę</button></details></div></article>';
}

function renderDetails() {
  const book = state.books.find(item => item.id === detailId);
  if (!book) return;
  const wasOpen = detailsBody.querySelector('details')?.open ?? true;
  detailsBody.innerHTML = '<div class="details-intro">' + cover(book) + '<div><h3>' + escape(book.title) +
    '</h3><p>' + escape(book.author) + '</p>' +
    (book.series ? '<p class="book-series">' + icon('layers') + '<span>' + escape(book.series +
      (book.volume ? ' · tom ' + book.volume : '')) + '</span></p>' : '') +
    (book.year ? '<p class="book-series">' + icon('calendar') + '<span>Rok wydania: ' + escape(book.year) + '</span></p>' : '') +
    '</div></div><div class="detail-statuses" role="group" aria-label="Zmień status książki">' +
    Object.entries(statuses).map(([key, label]) => '<button data-detail-status="' + key + '" class="status-' + key +
      '" aria-pressed="' + (book.status === key) + '">' + icon(statusIcons[key]) + label + '</button>').join('') +
    '</div><details class="panel synopsis"' + (wasOpen ? ' open' : '') + '><summary>Opis fabuły</summary><p>' +
    escape(book.description || 'Brak opisu.') + '</p></details>' +
    (book.note ? '<section class="panel synopsis"><h3>Moja notatka</h3><p>' + escape(book.note) + '</p></section>' : '');
}

function openDetails(id) {
  detailId = id;
  detailsBody.replaceChildren();
  renderDetails();
  details.showModal();
}

details.addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (!button || pending) return;
  if (button.hasAttribute('data-back')) details.close();
  if (button.hasAttribute('data-detail-edit')) {
    details.close();
    openEditor(state.books.find(item => item.id === detailId), detailId);
  }
  const status = button.dataset.detailStatus;
  if (status) {
    const book = state.books.find(item => item.id === detailId);
    if (book.status === status) return;
    await mutate(() => saveBook({ ...book, status }), 'Zmieniono status książki.');
    detailsBody.querySelector('[data-detail-status="' + status + '"]')?.focus();
  }
});
details.addEventListener('cancel', event => { if (pending) event.preventDefault(); });

function counts() {
  const result = { read: 0, reading: 0, todo: 0 };
  state.books.forEach(book => { result[book.status]++; });
  return result;
}

function libraryDashboard() {
  const totals = counts();
  return '<h1>Moja biblioteka</h1><div class="filters" role="group" aria-label="Filtruj według statusu">' +
    Object.entries(statuses).map(([key, label]) =>
      '<button class="filter status-' + key + '" data-filter="' + key + '" aria-pressed="' + (state.filter === key) +
      '">' + icon(statusIcons[key]) + '<strong>' + totals[key] + '</strong><span>' + label + '</span></button>').join('') + '</div>';
}

function library() {
  const sorts = { title: 'Tytuł', author: 'Autor', series: 'Seria i tom', readDate: 'Data przeczytania' };
  return '<div class="library-tools"><div class="library-search-row"><div class="searchbox">' + icon('search') +
    '<input id="library-search" type="search" aria-label="Szukaj w bibliotece" placeholder="Szukaj w bibliotece…" value="' +
    escape(state.query) + '"></div><div class="layout-toggle" role="group" aria-label="Widok książek">' +
    [['grid', 'Siatka okładek'], ['list', 'Lista książek']].map(([key, label]) => '<button data-layout="' + key +
      '" aria-pressed="' + (state.layout === key) + '" aria-label="' + label + '" title="' + label + '">' +
      icon(key) + '</button>').join('') + '</div></div><label class="sort-label">Sortuj według <select id="sort-books">' +
    Object.entries(sorts).map(([key, label]) => '<option value="' + key + '"' +
      (state.sort === key ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></label></div><div id="library-list"></div>' +
    '<button class="fab primary" type="button" data-add aria-label="Dodaj książkę" title="Dodaj książkę">' + icon('plus') + '</button>';
}

function renderLibraryList() {
  const query = normalize(state.query);
  const books = state.books.filter(book =>
    (!state.filter || book.status === state.filter) &&
    [book.title, book.author, book.series].some(value => normalize(value).includes(query)));
  const byTitle = (a, b) => compare(a.title, b.title);
  const byVolume = (a, b) =>
    (a.volume ? Number(a.volume) : Infinity) - (b.volume ? Number(b.volume) : Infinity) || byTitle(a, b);
  const sorting = {
    title: byTitle,
    author: (a, b) => compare(a.author, b.author) || byTitle(a, b),
    series: (a, b) => Number(!a.series) - Number(!b.series) || compare(a.series, b.series) || byVolume(a, b),
    readDate: (a, b) => b.readDate.localeCompare(a.readDate) || byTitle(a, b),
  };
  books.sort(sorting[state.sort]);
  const title = statuses[state.filter] || 'Wszystkie książki';
  document.querySelector('#library-list').innerHTML = '<div class="section-head"><h2>' + title +
    '</h2><small aria-live="polite">Pozycje: ' + books.length + '</small></div>' +
    (books.length ? '<div class="book-list layout-' + state.layout + '">' + books.map(card).join('') + '</div>' :
      state.books.length || query || state.filter
        ? empty('search', 'Brak pasujących książek', 'Zmień zapytanie lub wybierz inną kategorię.')
        : empty('book', 'Twoja biblioteka jest pusta', 'Dodaj książkę ręcznie lub znajdź ją w katalogu.',
          '<a href="#szukaj" class="catalog-link">Przejdź do katalogu →</a>'));
}

dashboard.addEventListener('click', event => {
  const filter = event.target.closest('[data-filter]')?.dataset.filter;
  if (!filter) return;
  state.filter = state.filter === filter ? '' : filter;
  dashboard.querySelectorAll('[data-filter]').forEach(item => {
    item.setAttribute('aria-pressed', item.dataset.filter === state.filter);
  });
  renderLibraryList();
});

function catalog() {
  const modes = { auto: 'Automatycznie', title: 'Tytuł', author: 'Autor lub nazwisko', isbn: 'ISBN' };
  return heading('Szukaj książek', 'Przeszukaj Bibliotekę Narodową, połączone katalogi BN i Open Library.', addButton('Dodaj ręcznie')) +
    '<form class="search-form stack" id="catalog-form"><div class="searchbox">' + icon('search') +
    '<input name="query" type="search" required maxlength="250" aria-label="Szukaj w katalogach" placeholder="Tytuł, autor lub ISBN" value="' +
    escape(state.catalogQuery) + '"></div><button class="primary">Szukaj</button>' +
    '<label class="catalog-mode">Szukaj według <select name="mode">' + Object.entries(modes).map(([key, label]) =>
      '<option value="' + key + '"' + (state.catalogMode === key ? ' selected' : '') + '>' + label + '</option>').join('') +
    '</select></label><label class="catalog-author"' + (state.catalogMode === 'title' ? '' : ' hidden') +
    '>Autor (opcjonalnie)<input name="catalogAuthor" maxlength="250" value="' + escape(state.catalogAuthor) +
    '"></label></form><div class="stack" id="catalog-results"></div>';
}

function catalogDiagnostics() {
  if (!state.streams.length) return '';
  const rows = Object.entries(catalogSources).map(([source, label]) => {
    const streams = state.streams.filter(stream => stream.source === source);
    const received = streams.reduce((sum, stream) => sum + stream.records, 0);
    const books = new Set(streams.flatMap(stream => stream.books.map(book => book.key))).size;
    const total = streams.length === 1 ? streams[0].total : null;
    const errors = [...new Set(streams.map(stream => stream.error).filter(Boolean))];
    return '<li><strong>' + label + '</strong> · książki: ' + books + ' · rekordy API: ' + received +
      (total == null ? '' : ' · zgłoszona suma: ' + total) +
      (errors.length ? '<br><span class="form-error">' + escape(errors.join(' · ')) + '</span>' : '') + '</li>';
  });
  return '<details class="panel catalog-diagnostics"' + (state.diagnosticsOpen ? ' open' : '') +
    '><summary>Diagnostyka źródeł</summary><ul>' + rows.join('') +
    '</ul><p class="muted">Liczba rekordów obejmuje wszystkie odebrane strony i zapytania. Liczba książek usuwa powtórzenia w obrębie źródła.</p></details>';
}

function renderCatalogResults() {
  const results = document.querySelector('#catalog-results');
  if (!results) return;
  const previous = results.querySelector('.catalog-diagnostics');
  if (previous) state.diagnosticsOpen = previous.open || state.streams.some(stream => stream.error);
  const retry = state.streams.some(stream => stream.error);
  const more = state.streams.some(stream => !stream.error && stream.cursor !== null);
  const actions = (more ? '<button data-next-page' + (state.catalogLoading ? ' disabled' : '') + '>Pokaż więcej wyników</button>' : '') +
    (retry ? '<button data-retry-catalog' + (state.catalogLoading ? ' disabled' : '') + '>Ponów niedostępne źródła</button>' : '');
  results.innerHTML = (state.catalogMessage ? '<p class="panel" role="status">' + escape(state.catalogMessage) + '</p>' : '') +
    catalogDiagnostics() + state.results.map((book, index) => {
      const subtitle = [book.author || 'Autor nieznany', book.year, book.summary].filter(Boolean).join(' · ');
      const sources = [...book.sources].map(source => catalogSources[source]).join(' · ');
      return '<article class="book">' + cover(book) + '<div class="book-info"><h3>' + escape(book.title) +
        '</h3><p class="muted">' + escape(subtitle) + '</p><small>' + escape(sources) +
        '</small></div><div class="book-actions"><button data-result="' + index + '" aria-label="Dodaj: ' +
        escape(book.title) + '">Dodaj</button></div></article>';
    }).join('') + (actions ? '<div class="actions">' + actions + '</div>' : '');
}

function combineCatalogResults() {
  const unique = new Map();
  const length = Math.max(0, ...state.streams.map(stream => stream.books.length));
  for (let index = 0; index < length; index++) {
    for (const stream of state.streams) {
      const book = stream.books[index];
      if (!book) continue;
      const existing = unique.get(book.key);
      if (!existing) unique.set(book.key, { ...book, sources: new Set([stream.source]) });
      else {
        existing.sources.add(stream.source);
        for (const key of ['author', 'year', 'description', 'series', 'volume', 'cover']) {
          if (!existing[key] && book[key]) existing[key] = book[key];
        }
      }
    }
  }
  state.results = [...unique.values()];
  if (state.catalogMode === 'title' || state.catalogMode === 'auto') {
    const query = normalize(state.catalogQuery);
    const rank = book => {
      const title = normalize(book.title);
      return title === query ? 0 : title.startsWith(query + ' ') ? 1 : title.includes(query) ? 2 : 3;
    };
    state.results.sort((a, b) => rank(a) - rank(b));
  }
}

async function loadCatalogPage(retry = false) {
  catalogRequest?.abort();
  const request = new AbortController();
  catalogRequest = request;
  state.catalogLoading = true;
  state.catalogMessage = state.results.length ? 'Pobieram wyniki…' : 'Szukam w katalogach…';
  renderCatalogResults();
  const upcoming = state.streams.filter(stream => stream.cursor !== null && Boolean(stream.error) === retry);
  await Promise.all(upcoming.map(async stream => {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    request.signal.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, 13000);
    try {
      const page = await searchPage(stream, controller.signal);
      if (request.signal.aborted) return;
      stream.records += page.records;
      stream.books.push(...page.books);
      stream.cursor = page.next;
      stream.total = page.total;
      stream.error = '';
    } catch (error) {
      if (!request.signal.aborted) stream.error = controller.signal.aborted ? 'Przekroczono czas odpowiedzi.' : error.message;
    } finally {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', cancel);
    }
  }));
  if (request.signal.aborted) return;
  combineCatalogResults();
  state.catalogLoading = false;
  const failed = state.streams.some(stream => stream.error);
  state.diagnosticsOpen ||= failed;
  state.catalogMessage = state.results.length ? 'Wyniki: ' + state.results.length + (failed ? ' · część źródeł niedostępna' : '') :
    failed ? 'Brak wyników z dostępnych źródeł. Sprawdź diagnostykę lub dodaj książkę ręcznie.' :
      'Brak książek na pobranych stronach. Możesz zmienić zapytanie lub sprawdzić kolejną stronę, jeśli jest dostępna.';
  renderCatalogResults();
}

function seriesGroups() {
  const groups = new Map();
  for (const book of state.books) {
    if (!book.series) continue;
    const key = normalize(book.series);
    if (!groups.has(key)) groups.set(key, { key, name: book.series, books: [], total: state.series.get(key) });
    groups.get(key).books.push(book);
  }
  return [...groups.values()].sort((a, b) => compare(a.name, b.name));
}

function seriesPage() {
  const groups = seriesGroups();
  return heading('Serie', 'Tomy i postęp czytania.') + '<div class="stack">' +
    (groups.length ? groups.map(group => {
      const completed = group.books.filter(book => book.status === 'read').length;
      const denominator = Math.max(group.total || 0, group.books.length);
      const authors = [...new Map(group.books.map(book => [normalize(book.author), book.author])).values()].join(' · ');
      const books = group.books.sort((a, b) =>
        (a.volume ? Number(a.volume) : Infinity) - (b.volume ? Number(b.volume) : Infinity) || compare(a.title, b.title));
      return '<section class="panel series-card"><div class="series-intro">' + cover(books[0]) +
        '<div><h2>' + escape(group.name) + '</h2><p class="muted">' + escape(authors) + '</p>' +
        '<p class="series-count">Przeczytane tomy: ' + completed + ' / ' + denominator +
        (group.total ? ' · pełna seria: ' + group.total : ' · w bibliotece') + '</p>' +
        '<progress value="' + completed + '" max="' + denominator + '" aria-label="Postęp serii ' + escape(group.name) +
        '"></progress></div></div><ul class="series-volumes">' + books.map(book =>
          '<li><button data-detail="' + escape(book.id) + '"><span class="volume">' + escape(book.volume || '—') +
          '</span><span class="volume-title">' + escape(book.title) + '</span>' + statusBadge(book.status) +
          '</button></li>').join('') + '</ul><div class="series-tools"><button data-total="' + escape(group.key) +
        '">Pełna liczba tomów</button>' + addButton('Dodaj tom', 'data-series="' + escape(group.name) + '"') +
        '</div></section>';
    }).join('') : empty('layers', 'Brak serii', 'Wpisz nazwę serii i numer tomu w formularzu książki.')) + '</div>';
}

function breakdown(title, values, format = value => value) {
  const list = [...values].sort(([a], [b]) => b.localeCompare(a));
  return '<section class="panel"><h2>' + title + '</h2>' + (list.length
    ? '<ul class="breakdown">' + list.map(([key, count]) => '<li><span>' +
      escape(format(key)) + '</span><strong>' + count + '</strong></li>').join('') + '</ul>'
    : '<p class="muted">Dodaj datę przeczytania, aby zobaczyć podsumowanie.</p>') + '</section>';
}

function monthlyChart(months, years) {
  const available = [...years.keys()].sort().reverse();
  if (!available.length) return '';
  const year = available.includes(state.chartYear) ? state.chartYear : available[0];
  const values = Array.from({ length: 12 }, (_, index) =>
    months.get(year + '-' + String(index + 1).padStart(2, '0')) || 0);
  const peak = Math.max(1, ...values);
  const labels = ['Sty', 'Lut', 'Mar', 'Kwi', 'Maj', 'Cze', 'Lip', 'Sie', 'Wrz', 'Paź', 'Lis', 'Gru'];
  return '<section class="panel chart-panel"><div class="chart-heading"><h2>Przeczytane książki</h2>' +
    '<select id="chart-year" aria-label="Rok wykresu">' + available.map(option =>
      '<option' + (option === year ? ' selected' : '') + '>' + option + '</option>').join('') +
    '</select></div><ol class="chart" aria-label="Książki przeczytane w roku ' + year + '">' + values.map((value, index) =>
      '<li aria-label="' + labels[index] + ': ' + value + '"><div class="bar-track" aria-hidden="true">' +
      '<div class="bar" style="--height:' + (value / peak * 100) + '%">' +
      (value ? '<span>' + value + '</span>' : '') + '</div></div><span aria-hidden="true">' + labels[index] + '</span></li>').join('') +
    '</ol></section>';
}

function statistics() {
  const totals = counts();
  totals.authors = new Set(state.books.flatMap(book => book.author.split(',').map(normalize)).filter(Boolean)).size;
  const groups = seriesGroups();
  const complete = groups.filter(group => {
    const numbered = group.books.filter(book => book.volume).map(book => Number(book.volume));
    return group.total === group.books.length && new Set(numbered).size === numbered.length &&
      group.books.every(book => book.status === 'read');
  }).length;
  const months = new Map();
  const years = new Map();
  for (const { status, readDate } of state.books) {
    if (status !== 'read' || !readDate) continue;
    const month = readDate.slice(0, 7);
    const year = readDate.slice(0, 4);
    months.set(month, (months.get(month) || 0) + 1);
    years.set(year, (years.get(year) || 0) + 1);
  }
  const formatMonth = new Intl.DateTimeFormat('pl', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const metrics = [[statuses.read, totals.read, 'check'], [statuses.reading, totals.reading, 'book'], [statuses.todo, totals.todo, 'bookmark'],
    ['Autorzy', totals.authors, 'book'], ['Serie', groups.length, 'layers'], ['Ukończone serie', complete, 'check']];
  return heading('Statystyki', 'Podsumowanie Twojej biblioteki.') + '<div class="metrics">' +
    metrics.map(([label, total, symbol]) => '<div class="metric">' + icon(symbol) + '<strong>' + total + '</strong><span>' + label + '</span></div>').join('') +
    '</div><div class="stack">' + monthlyChart(months, years) + breakdown('Według miesięcy', months, month => formatMonth.format(new Date(month + '-01T00:00:00Z'))) +
    breakdown('Według lat', years) + '</div>';
}

const defaultAppearance = { target: 'header', dim: 32, blur: 0 };

function settings() {
  const { target, dim, blur } = appearance || defaultAppearance;
  return heading('Ustawienia', 'Wygląd i kopie zapasowe.') +
    '<section class="panel stack"><h2>Wygląd aplikacji</h2><form id="appearance-form">' +
    '<label>Zdjęcie z galerii<input name="photo" type="file" accept="image/*"></label>' +
    '<p class="muted">' + (appearance ? 'Własne zdjęcie zapisane na tym urządzeniu.' :
      'Aktualnie wyświetla się domyślne zdjęcie nagłówka.') + '</p>' +
    '<label>Użyj zdjęcia jako tła <select name="target"><option value="header"' + (target === 'header' ? ' selected' : '') +
    '>Nagłówek</option><option value="app"' + (target === 'app' ? ' selected' : '') + '>Cała aplikacja</option></select></label>' +
    '<label>Przyciemnienie <span class="range-value">' + dim + '%</span><input type="range" id="photo-dim" name="dim" min="0" max="85" value="' + dim + '"></label>' +
    '<label>Rozmycie <span class="range-value">' + blur + ' px</span><input type="range" id="photo-blur" name="blur" min="0" max="18" value="' + blur + '"></label>' +
    '<div class="actions"><button type="submit" class="primary">Zapisz wygląd</button>' +
    '<button type="button" data-reset-appearance>Przywróć domyślny wygląd</button></div></form></section>' +
    '<section class="panel stack"><h2>Kopie zapasowe</h2><p class="muted">Plik JSON zawiera książki i ustawienia serii. Import zastępuje obecną bibliotekę po potwierdzeniu.</p>' +
    '<div class="actions"><button data-export="json">Eksportuj JSON</button><button data-import>Importuj JSON</button>' +
    '<button data-export="csv">Eksportuj CSV</button><input id="import-file" type="file" accept=".json,application/json" hidden></div></section>' +
    '<section class="panel stack"><h2>Dodaj wiele książek</h2><form id="bulk-form">' +
    '<label>Plik CSV lub TXT<input name="bulkFile" type="file" accept=".csv,.txt,text/csv,text/plain"></label>' +
    '<label>Lub wklej listę<textarea name="bulkText" rows="4" placeholder="Tytuł — Autor"></textarea></label>' +
    '<p class="muted">Wpisz jedną książkę w wierszu lub użyj CSV z kolumnami Tytuł i Autor. Nowe pozycje trafią do kategorii „Do przeczytania”.</p>' +
    '<div class="actions"><button type="submit">Sprawdź listę</button></div></form>' +
    '<div id="bulk-preview" aria-live="polite"></div></section>';
}

function showBulkPreview(message = '') {
  const view = document.querySelector('#bulk-preview');
  if (!view) return;
  view.innerHTML = message ? '<p class="form-error">' + escape(message) + '</p>' : '';
  if (!bulkPreview || message) return;
  const { books, duplicates, invalid } = bulkPreview;
  view.innerHTML = '<p>Do dodania: <strong>' + books.length + '</strong> · duplikaty: ' + duplicates +
    ' · nieprawidłowe wiersze: ' + invalid.length + '</p>' +
    (invalid.length ? '<p class="muted">Sprawdź wiersze: ' + invalid.slice(0, 15).join(', ') +
      (invalid.length > 15 ? '…' : '') + '</p>' : '') +
    (books.length ? '<ul>' + books.slice(0, 5).map(book => '<li>' + escape(book.title + ' — ' + book.author) +
      '</li>').join('') + (books.length > 5 ? '<li>…</li>' : '') +
      '</ul><button class="primary" data-commit-bulk>Dodaj te książki</button>' : '');
}

async function previewBulk(form) {
  const { bulkFile, bulkText } = Object.fromEntries(new FormData(form));
  bulkPreview = null;
  const run = ++bulkRun;
  showBulkPreview();
  try {
    if (bulkFile.size && bulkText.trim()) throw new Error('Wybierz plik albo wklej listę. Usuń drugie źródło.');
    if (bulkFile.size > 2000000) throw new Error('Plik jest zbyt duży (maks. 2 MB).');
    let text = bulkText;
    if (bulkFile.size) {
      try { text = await bulkFile.text(); } catch { throw new Error('Nie udało się odczytać pliku. Zapisz go na urządzeniu lub wklej jego treść.'); }
    }
    const { books, invalid } = parseBookList(text);
    const existing = new Set(state.books.map(bookKey));
    const unique = books.filter(book => {
      const key = bookKey(book);
      if (existing.has(key)) return false;
      existing.add(key);
      return true;
    });
    if (!form.isConnected || run !== bulkRun) return;
    bulkPreview = { books: unique, duplicates: books.length - unique.length, invalid };
    showBulkPreview();
  } catch (error) {
    if (form.isConnected && run === bulkRun) showBulkPreview(failure(error));
  }
}

function newBookId() {
  return crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

async function commitBulk() {
  if (!bulkPreview?.books.length || pending) return;
  const books = bulkPreview.books.map(book => validateBook({ ...book, id: newBookId(), status: 'todo' }));
  let result;
  await mutate(async () => { result = await insertBooks(books); }, () =>
    'Dodano: ' + result.added + (result.duplicates ? ' · pominięto duplikaty: ' + result.duplicates : '') + '.');
}

function applyAppearance() {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  const { photo, target, dim, blur } = appearance || defaultAppearance;
  photoUrl = photo ? URL.createObjectURL(photo) : null;
  document.body.dataset.photo = photo ? target : 'default';
  const style = document.body.style;
  style.setProperty('--user-photo', photoUrl ? 'url("' + photoUrl + '")' : 'none');
  style.setProperty('--photo-dim', dim / 100);
  style.setProperty('--photo-blur', blur + 'px');
}

async function validatePhoto(file) {
  if (file.size > 25 * 1024 * 1024) throw new Error('Wybierz zdjęcie o rozmiarze do 25 MB.');
  if (file.type === 'image/svg+xml') throw new Error('Wybierz zdjęcie z galerii.');
  const url = URL.createObjectURL(file);
  const image = new Image();
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('Nie udało się otworzyć zdjęcia. Wybierz inny plik.'));
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function submitAppearance(form) {
  const { photo: file, target, dim, blur } = Object.fromEntries(new FormData(form));
  const photo = file.size ? file : appearance?.photo;
  if (!photo) {
    notify('Najpierw wybierz zdjęcie z galerii.');
    return;
  }
  await mutate(async () => {
    if (file.size) await validatePhoto(file);
    const next = { photo, target, dim: Number(dim), blur: Number(blur) };
    await saveAppearance(next);
    appearance = next;
    applyAppearance();
  }, 'Zapisano wygląd aplikacji.');
}

function render() {
  if (!ready) return;
  const page = route();
  document.body.dataset.page = page;
  dashboard.innerHTML = page === 'biblioteka' ? libraryDashboard() : '';
  document.querySelectorAll('nav a, .settings').forEach(link => {
    if (link.hash === '#' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const views = { biblioteka: library, szukaj: catalog, serie: seriesPage, statystyki: statistics, ustawienia: settings };
  main.innerHTML = views[page]();
  if (page === 'biblioteka') renderLibraryList();
  if (page === 'szukaj') renderCatalogResults();
  bulkPreview = null;
  if (details.open) renderDetails();
}

function openEditor(book = {}, id) {
  editingId = id;
  bookForm.reset();
  for (const [field, value] of Object.entries(book)) {
    const input = bookForm.elements.namedItem(field);
    if (input) input.value = value;
  }
  formError.textContent = '';
  document.querySelector('#editor-title').textContent = id ? 'Edytuj książkę' : 'Dodaj książkę';
  document.querySelector('#delete-book').hidden = !id;
  editor.showModal();
  bookForm.elements.title.focus();
}

async function openResult(book) {
  openEditor(book);
  if (!book.source) return;
  const request = new AbortController();
  descriptionRequest = request;
  const timeout = setTimeout(() => request.abort(), 9000);
  try {
    const description = await fetchDescription(book.source, request.signal);
    if (descriptionRequest === request && editor.open && !bookForm.elements.description.value) {
      bookForm.elements.description.value = description;
    }
  } catch {
    // The rest of the catalog metadata can still be saved.
  } finally {
    clearTimeout(timeout);
    if (descriptionRequest === request) descriptionRequest = null;
  }
}

function failure(error) {
  return error.name === 'ConstraintError' ? 'Książka o tym tytule i autorze jest już w bibliotece.' :
    error.message || 'Nie udało się zapisać danych.';
}

async function mutate(action, message, inEditor = false) {
  if (pending) return;
  pending = true;
  const submit = bookForm.querySelector('[type=submit]');
  submit.disabled = true;
  try {
    await action();
    await refresh();
    if (inEditor && editor.open) editor.close();
    render();
    notify(typeof message === 'function' ? message() : message);
  } catch (error) {
    if (inEditor) formError.textContent = failure(error);
    else {
      render();
      notify(failure(error));
    }
  } finally {
    pending = false;
    submit.disabled = false;
  }
}

bookForm.addEventListener('submit', event => {
  event.preventDefault();
  try {
    const id = editingId || newBookId();
    const book = validateBook({ ...Object.fromEntries(new FormData(bookForm)), id });
    mutate(() => saveBook(book), 'Zapisano książkę.', true);
  } catch (error) {
    formError.textContent = failure(error);
  }
});

editor.addEventListener('close', () => {
  descriptionRequest?.abort();
  descriptionRequest = null;
});
editor.addEventListener('cancel', event => { if (pending) event.preventDefault(); });
editor.querySelector('[data-close]').addEventListener('click', () => { if (!pending) editor.close(); });
document.querySelector('#delete-book').addEventListener('click', () => {
  if (!pending && editingId && confirm('Usunąć tę książkę z biblioteki?')) {
    mutate(() => removeBook(editingId), 'Usunięto książkę.', true);
  }
});

function download(content, extension, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'czytam.' + extension;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function exportLibrary(format) {
  const books = state.books.map(({ key, ...book }) => book);
  if (format === 'json') {
    const series = [...state.series].map(([key, total]) => ({ key, total }));
    download(JSON.stringify({ version: 1, books, series }, null, 2), 'json', 'application/json');
    return;
  }
  const columns = ['id', 'title', 'author', 'cover', 'year', 'description', 'status', 'series', 'volume', 'readDate', 'note'];
  const header = ['ID', 'Tytuł', 'Autor', 'Okładka', 'Rok wydania', 'Opis fabuły', 'Status', 'Seria', 'Numer tomu', 'Data przeczytania', 'Notatka'];
  const quote = value => {
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
    return '"' + safe.replace(/"/g, '""') + '"';
  };
  const rows = books.map(book => columns.map(field => quote(field === 'status' ? statuses[book.status] : book[field])).join(','));
  download('\uFEFF' + [header.map(quote).join(','), ...rows].join('\r\n'), 'csv', 'text/csv;charset=utf-8');
}

main.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || pending) return;
  if (!state.catalogLoading && button.hasAttribute('data-next-page')) loadCatalogPage();
  if (!state.catalogLoading && button.hasAttribute('data-retry-catalog')) loadCatalogPage(true);
  if (button.hasAttribute('data-commit-bulk')) commitBulk();
  const { detail, layout, edit, add, series, result, total, export: format, import: importFile } = button.dataset;
  if (layout) {
    state.layout = layout;
    main.querySelectorAll('[data-layout]').forEach(item => {
      item.setAttribute('aria-pressed', item.dataset.layout === layout);
    });
    renderLibraryList();
  }
  if (detail !== undefined) openDetails(detail);
  if (button.hasAttribute('data-reset-appearance')) {
    mutate(async () => {
      await saveAppearance(null);
      appearance = null;
      applyAppearance();
    }, 'Przywrócono domyślny wygląd.');
  }
  if (edit !== undefined) {
    const menu = button.closest('details');
    if (menu) menu.open = false;
    openEditor(state.books.find(book => book.id === edit), edit);
  }
  if (add !== undefined) openEditor();
  if (series !== undefined) openEditor({ series });
  if (result !== undefined) openResult(state.results[Number(result)]);
  if (format !== undefined) exportLibrary(format);
  if (importFile !== undefined) document.querySelector('#import-file').click();
  if (total !== undefined) {
    const value = prompt('Podaj pełną liczbę tomów, jeśli jest znana. Puste pole usuwa zapisaną liczbę.', state.series.get(total) ?? '');
    if (value === null) return;
    const number = Number(value.trim());
    if (value.trim() && (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(number) || number < 1)) {
      notify('Podaj dodatnią, całkowitą liczbę tomów.');
      return;
    }
    mutate(() => saveSeries(total, value.trim() ? number : null), 'Zapisano dane serii.');
  }
});

main.addEventListener('input', event => {
  const { id, value } = event.target;
  if (event.target.closest('#bulk-form')) {
    bulkRun++;
    bulkPreview = null;
    showBulkPreview();
  }
  if (id === 'photo-dim' || id === 'photo-blur') {
    event.target.closest('label').querySelector('.range-value').textContent = value + (id === 'photo-dim' ? '%' : ' px');
  }
  if (id !== 'library-search') return;
  state.query = event.target.value;
  renderLibraryList();
});

main.addEventListener('change', async event => {
  const input = event.target;
  if (input.name === 'mode' && input.form?.id === 'catalog-form') {
    input.form.querySelector('.catalog-author').hidden = input.value !== 'title';
  }
  if (input.id === 'sort-books') {
    state.sort = input.value;
    renderLibraryList();
  }
  if (input.id === 'chart-year') {
    state.chartYear = input.value;
    render();
    document.querySelector('#chart-year')?.focus();
  }
  if (input.id === 'import-file' && input.files[0]) {
    const file = input.files[0];
    input.value = '';
    try {
      let data;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('Plik nie zawiera poprawnego JSON.'); }
      const { books, series } = validateBackup(data);
      if (confirm('Zastąpić obecną bibliotekę kopią? Książki w kopii: ' + books.length + '.')) {
        await mutate(() => replaceLibrary(books, series), 'Zaimportowano bibliotekę.');
      }
    } catch (error) {
      notify(failure(error));
    }
  }
});

main.addEventListener('submit', async event => {
  if (event.target.id === 'bulk-form') {
    event.preventDefault();
    if (!pending) await previewBulk(event.target);
    return;
  }
  if (event.target.id === 'appearance-form') {
    event.preventDefault();
    if (!pending) await submitAppearance(event.target);
    return;
  }
  if (event.target.id !== 'catalog-form') return;
  event.preventDefault();
  const form = new FormData(event.target);
  const query = form.get('query').trim();
  if (!query) return;
  catalogRequest?.abort();
  state.catalogQuery = query;
  state.catalogMode = form.get('mode');
  state.catalogAuthor = form.get('catalogAuthor').trim();
  state.results = [];
  state.streams = [];
  state.diagnosticsOpen = false;
  state.catalogLoading = false;
  try {
    state.streams = catalogStreams(query, state.catalogMode, state.catalogAuthor).map(stream => ({
      ...stream, books: [], records: 0, total: null, error: '',
    }));
    await loadCatalogPage();
  } catch (error) {
    state.catalogMessage = failure(error);
    renderCatalogResults();
  }
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

try {
  await refresh();
  appearance = await loadAppearance();
  applyAppearance();
  ready = true;
  render();
} catch (error) {
  main.textContent = 'Nie udało się otworzyć biblioteki. ' + failure(error);
}

function cacheCovers() {
  const worker = navigator.serviceWorker?.controller;
  if (!worker) return;
  const urls = [...new Set(state.books.map(book => book.cover).filter(Boolean))];
  if (urls.length) worker.postMessage({ type: 'covers', urls });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(() => {
    cacheCovers();
    navigator.serviceWorker.addEventListener('controllerchange', cacheCovers);
  }).catch(() => { /* Online use remains available if registration fails. */ });
}
