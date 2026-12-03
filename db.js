export const statuses = { read: 'Przeczytane', reading: 'W trakcie', todo: 'Do przeczytania' };
export const normalize = value => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pl');
export const bookKey = book => JSON.stringify([normalize(book.title), normalize(book.author)]);

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open('czytam', 2);
  request.onupgradeneeded = event => {
    const db = request.result;
    if (event.oldVersion < 1) {
      const books = db.createObjectStore('books', { keyPath: 'id' });
      books.createIndex('uniqueBook', 'key', { unique: true });
      db.createObjectStore('series', { keyPath: 'key' });
    }
    if (event.oldVersion < 2) db.createObjectStore('settings');
  };
  request.onsuccess = () => {
    const db = request.result;
    db.onversionchange = () => db.close();
    resolve(db);
  };
  request.onerror = () => reject(request.error);
  request.onblocked = () => reject(new Error('Zamknij inne karty aplikacji i odśwież stronę.'));
});

async function transact(names, mode, action) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(names, mode);
    const stores = names.map(name => transaction.objectStore(name));
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(transaction.error || new Error('Zapis został przerwany.'));
    let result;
    try {
      result = action(...stores);
    } catch (error) {
      transaction.abort();
      reject(error);
    }
  });
}

export async function load() {
  const requests = await transact(['books', 'series'], 'readonly',
    (books, series) => [books.getAll(), series.getAll()]);
  return requests.map(request => request.result);
}

export async function loadAppearance() {
  const request = await transact(['settings'], 'readonly', settings => settings.get('appearance'));
  return request.result;
}

export const saveAppearance = appearance => transact(['settings'], 'readwrite',
  settings => appearance ? settings.put(appearance, 'appearance') : settings.delete('appearance'));

export const saveBook = book => transact(['books'], 'readwrite',
  books => books.put({ ...book, key: bookKey(book) }));
export async function insertBooks(books) {
  const counts = { added: 0, duplicates: 0 };
  await transact(['books'], 'readwrite', store => {
    for (const book of books) {
      const request = store.add({ ...book, key: bookKey(book) });
      request.onsuccess = () => { counts.added++; };
      request.onerror = event => {
        if (request.error?.name === 'ConstraintError') {
          event.preventDefault();
          counts.duplicates++;
        }
      };
    }
  });
  return counts;
}

export const removeBook = id => transact(['books'], 'readwrite', books => books.delete(id));
export const saveSeries = (key, total) => transact(['series'], 'readwrite',
  series => total === null ? series.delete(key) : series.put({ key, total }));

export const replaceLibrary = (books, series) => transact(['books', 'series'], 'readwrite', (bookStore, seriesStore) => {
  bookStore.clear();
  seriesStore.clear();
  books.forEach(book => bookStore.add({ ...book, key: bookKey(book) }));
  series.forEach(item => seriesStore.add(item));
});

export function validateBook(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Nieprawidłowy rekord książki.');
  const book = {};
  const limits = { id: 128, title: 500, author: 500, status: 30, cover: 2048, year: 4, series: 500,
    volume: 24, readDate: 10, description: 15000, note: 15000 };
  for (const [field, limit] of Object.entries(limits)) {
    const value = input[field] ?? '';
    if (typeof value !== 'string' || value.length > limit) throw new Error('Pole „' + field + '” jest nieprawidłowe.');
    book[field] = value.trim();
  }
  if (!book.id || !book.title || !book.author || !Object.hasOwn(statuses, book.status)) {
    throw new Error('Podaj tytuł, autora i poprawny status książki.');
  }
  if (book.year && (!/^\d{1,4}$/.test(book.year) || Number(book.year) < 1)) throw new Error('Wpisz poprawny rok wydania.');
  if (book.volume && (!/^\d+(?:\.\d+)?$/.test(book.volume) || !Number.isFinite(Number(book.volume)))) throw new Error('Wpisz poprawny numer tomu.');
  if (book.readDate) {
    const date = new Date(book.readDate + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(book.readDate) || book.readDate.startsWith('0000') ||
      Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== book.readDate) {
      throw new Error('Wpisz poprawną datę przeczytania.');
    }
  }
  if (book.cover) {
    let url;
    try { url = new URL(book.cover); } catch { throw new Error('Wpisz poprawny adres okładki.'); }
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Adres okładki musi używać HTTPS.');
  }
  return book;
}

export function validateBackup(input) {
  if (!input || input.version !== 1 || !Array.isArray(input.books) || !Array.isArray(input.series)) {
    throw new Error('Wybierz prawidłowy plik kopii zapasowej Czytam.');
  }
  const ids = new Set();
  const keys = new Set();
  const books = input.books.map(item => {
    const book = validateBook(item);
    const key = bookKey(book);
    if (ids.has(book.id) || keys.has(key)) throw new Error('Kopia zawiera powtarzające się książki.');
    ids.add(book.id);
    keys.add(key);
    return book;
  });
  const seriesKeys = new Set();
  const series = input.series.map(item => {
    if (!item || typeof item.key !== 'string' || !item.key || item.key.length > 500 ||
      normalize(item.key) !== item.key || !Number.isSafeInteger(item.total) || item.total < 1 || seriesKeys.has(item.key)) {
      throw new Error('Kopia zawiera nieprawidłowe dane serii.');
    }
    seriesKeys.add(item.key);
    return { key: item.key, total: item.total };
  });
  return { books, series };
}
