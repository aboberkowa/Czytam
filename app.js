import { statuses, normalize, load, saveBook, removeBook, saveSeries, replaceLibrary, validateBook, validateBackup } from './db.js';
import { searchBooks, fetchDescription } from './books-api.js';

const paths = {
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
const editor = document.querySelector('#editor');
const bookForm = document.querySelector('#book-form');
const formError = document.querySelector('#form-error');
const notice = document.querySelector('#notice');
const routes = ['biblioteka', 'szukaj', 'serie', 'statystyki', 'ustawienia'];
const state = { books: [], series: new Map(), filter: '', query: '', results: [], catalogQuery: '', catalogMessage: '' };
let editingId;
let noticeTimer;
let catalogRequest;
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

main.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) event.target.remove();
}, true);

function card(book) {
  const detail = [book.author, book.year, book.series && (book.series + (book.volume ? ' · tom ' + book.volume : ''))].filter(Boolean).join(' · ');
  const options = Object.entries(statuses).map(([key, label]) =>
    '<option value="' + key + '"' + (book.status === key ? ' selected' : '') + '>' + label + '</option>').join('');
  return '<article class="book">' + cover(book) + '<div class="book-info"><h3>' + escape(book.title) +
    '</h3><p class="muted">' + escape(detail) + '</p></div><div class="book-actions">' +
    '<select data-status="' + escape(book.id) + '" aria-label="Status książki ' + escape(book.title) + '">' + options + '</select>' +
    '<button class="icon-button" data-edit="' + escape(book.id) + '" aria-label="Edytuj książkę ' + escape(book.title) +
    '" title="Edytuj książkę">' + icon('edit') + '</button></div></article>';
}

function counts() {
  const result = { read: 0, reading: 0, todo: 0 };
  state.books.forEach(book => { result[book.status]++; });
  return result;
}

function library() {
  const totals = counts();
  return heading('Moja biblioteka', 'Twoje książki i historia czytania.', addButton()) +
    '<div class="filters" role="group" aria-label="Filtruj według statusu">' +
    Object.entries(statuses).map(([key, label]) =>
      '<button class="filter" data-filter="' + key + '" aria-pressed="' + (state.filter === key) +
      '"><strong>' + totals[key] + '</strong><span>' + label + '</span></button>').join('') +
    '</div><div class="searchbox">' + icon('search') +
    '<input id="library-search" type="search" aria-label="Szukaj w bibliotece" placeholder="Szukaj po tytule, autorze lub serii" value="' +
    escape(state.query) + '"></div><div id="library-list"></div>';
}

function renderLibraryList() {
  const query = normalize(state.query);
  const books = state.books.filter(book =>
    (!state.filter || book.status === state.filter) &&
    [book.title, book.author, book.series].some(value => normalize(value).includes(query)));
  const title = statuses[state.filter] || 'Wszystkie książki';
  document.querySelector('#library-list').innerHTML = '<div class="section-head"><h2>' + title +
    '</h2><small aria-live="polite">Pozycje: ' + books.length + '</small></div>' +
    (books.length ? '<div class="stack">' + books.map(card).join('') + '</div>' :
      state.books.length || query || state.filter
        ? empty('search', 'Brak pasujących książek', 'Zmień zapytanie lub wybierz inną kategorię.')
        : empty('book', 'Twoja biblioteka jest pusta', 'Dodaj książkę ręcznie lub znajdź ją w katalogu.',
          '<a href="#szukaj" class="catalog-link">Przejdź do katalogu →</a>'));
}

function catalog() {
  return heading('Szukaj książek', 'Pobierz dostępne dane z Open Library.', addButton('Dodaj ręcznie')) +
    '<form class="search-form stack" id="catalog-form"><div class="searchbox">' + icon('search') +
    '<input name="query" type="search" required maxlength="250" aria-label="Szukaj w Open Library" placeholder="Tytuł, autor lub ISBN" value="' +
    escape(state.catalogQuery) + '"></div><button class="primary">Szukaj</button></form><div class="stack" id="catalog-results"></div>';
}

function renderCatalogResults() {
  const results = document.querySelector('#catalog-results');
  if (!results) return;
  results.innerHTML = (state.catalogMessage ? '<p class="panel" role="status">' + escape(state.catalogMessage) + '</p>' : '') +
    state.results.map((book, index) => '<article class="book">' + cover(book) + '<div class="book-info"><h3>' +
      escape(book.title || 'Tytuł nieznany') + '</h3><p class="muted">' +
      escape([book.author || 'Autor nieznany', book.year].filter(Boolean).join(' · ')) +
      '</p></div><div class="book-actions"><button data-result="' + index + '">Dodaj</button></div></article>').join('');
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
      const books = group.books.sort((a, b) =>
        (a.volume ? Number(a.volume) : Infinity) - (b.volume ? Number(b.volume) : Infinity) || compare(a.title, b.title));
      return '<section class="panel"><h2>' + escape(group.name) + '</h2><p class="muted">Przeczytane tomy: ' +
        completed + ' / ' + denominator + (group.total ? ' · pełna seria: ' + group.total + ' tomów' : ' · w bibliotece') +
        '</p><progress value="' + completed + '" max="' + denominator + '" aria-label="Postęp serii ' + escape(group.name) +
        '"></progress><div class="series-tools"><button data-total="' + escape(group.key) +
        '">Pełna liczba tomów</button>' + addButton('Dodaj tom', 'data-series="' + escape(group.name) + '"') +
        '</div><div class="stack">' + books.map(card).join('') + '</div></section>';
    }).join('') : empty('layers', 'Brak serii', 'Wpisz nazwę serii i numer tomu w formularzu książki.')) + '</div>';
}

function breakdown(title, values, format = value => value) {
  const list = [...values].sort(([a], [b]) => b.localeCompare(a));
  return '<section class="panel"><h2>' + title + '</h2>' + (list.length
    ? '<ul class="breakdown">' + list.map(([key, count]) => '<li><span>' +
      escape(format(key)) + '</span><strong>' + count + '</strong></li>').join('') + '</ul>'
    : '<p class="muted">Dodaj datę przeczytania, aby zobaczyć podsumowanie.</p>') + '</section>';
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
  const metrics = [[statuses.read, totals.read], [statuses.reading, totals.reading], [statuses.todo, totals.todo],
    ['Autorzy', totals.authors], ['Serie', groups.length], ['Ukończone serie', complete]];
  return heading('Statystyki', 'Podsumowanie Twojej biblioteki.') + '<div class="metrics">' +
    metrics.map(([label, total]) => '<div class="metric"><strong>' + total + '</strong><span>' + label + '</span></div>').join('') +
    '</div><div class="stack">' + breakdown('Według miesięcy', months, month => formatMonth.format(new Date(month + '-01T00:00:00Z'))) +
    breakdown('Według lat', years) + '</div>';
}

function settings() {
  return heading('Ustawienia', 'Zarządzaj kopiami zapasowymi biblioteki.') +
    '<section class="panel stack"><h2>Kopie zapasowe</h2><p class="muted">Plik JSON zawiera książki i ustawienia serii. Import zastępuje obecną bibliotekę po potwierdzeniu.</p>' +
    '<div class="actions"><button data-export="json">Eksportuj JSON</button><button data-import>Importuj JSON</button>' +
    '<button data-export="csv">Eksportuj CSV</button><input id="import-file" type="file" accept=".json,application/json" hidden></div></section>';
}

function render() {
  if (!ready) return;
  const page = route();
  document.querySelectorAll('nav a, .settings').forEach(link => {
    if (link.hash === '#' + page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const views = { biblioteka: library, szukaj: catalog, serie: seriesPage, statystyki: statistics, ustawienia: settings };
  main.innerHTML = views[page]();
  if (page === 'biblioteka') renderLibraryList();
  if (page === 'szukaj') renderCatalogResults();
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
    notify(message);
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
    const id = editingId || (crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)),
      byte => byte.toString(16).padStart(2, '0')).join(''));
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
  const { filter, edit, add, series, result, total, export: format, import: importFile } = button.dataset;
  if (filter !== undefined) {
    state.filter = state.filter === filter ? '' : filter;
    main.querySelectorAll('[data-filter]').forEach(item => item.setAttribute('aria-pressed', item.dataset.filter === state.filter));
    renderLibraryList();
  }
  if (edit !== undefined) openEditor(state.books.find(book => book.id === edit), edit);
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
  if (event.target.id !== 'library-search') return;
  state.query = event.target.value;
  renderLibraryList();
});

main.addEventListener('change', async event => {
  const input = event.target;
  if (input.dataset.status !== undefined) {
    const book = state.books.find(item => item.id === input.dataset.status);
    if (pending) { input.value = book.status; return; }
    await mutate(() => saveBook({ ...book, status: input.value }), 'Zmieniono status książki.');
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
  if (event.target.id !== 'catalog-form') return;
  event.preventDefault();
  const query = new FormData(event.target).get('query').trim();
  if (!query) return;
  catalogRequest?.abort();
  const request = new AbortController();
  catalogRequest = request;
  state.catalogQuery = query;
  state.results = [];
  state.catalogMessage = 'Szukam w katalogu…';
  renderCatalogResults();
  const timeout = setTimeout(() => request.abort(), 12000);
  try {
    const results = await searchBooks(query, request.signal);
    if (catalogRequest !== request) return;
    state.results = results;
    state.catalogMessage = results.length ? '' : 'Brak wyników. Zmień zapytanie lub dodaj książkę ręcznie.';
  } catch {
    if (catalogRequest !== request) return;
    state.catalogMessage = 'Katalog jest niedostępny. Sprawdź połączenie lub dodaj książkę ręcznie.';
  } finally {
    clearTimeout(timeout);
    if (catalogRequest === request) renderCatalogResults();
  }
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo(0, 0);
});

try {
  await refresh();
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
