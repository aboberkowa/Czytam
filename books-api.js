import { bnRelayUrl } from './catalog-config.js';

const pageSize = 20;
const openLibrary = 'https://openlibrary.org';
const bn = 'https://data.bn.org.pl';
const bookKinds = new Set(['książka', 'e-book', 'audiobook', 'nagrania dźwiękowe', 'dokument elektroniczny', 'starodruk']);
export const catalogSources = {
  bn: 'Biblioteka Narodowa',
  network: 'Połączone katalogi BN',
  ol: 'Open Library',
};

const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const trimMarc = value => clean(value).replace(/[ /;:,]+$/, '');
const clipped = (value, limit) => clean(value).slice(0, limit);
const field = (record, ...tags) => tags.flatMap(tag =>
  (record.marc?.fields ?? []).flatMap(entry => entry[tag]?.subfields ? [entry[tag].subfields] : []));
const sub = (fields, code) => fields.flatMap(group => group.map(item => item[code]).filter(Boolean));
const year = value => clean(value).match(/\b[1-9]\d{3}\b/)?.[0] ?? '';

function isbnOf(input) {
  const value = input.replace(/^ISBN(?:-1[03])?\s*:?[\s-]*/i, '').replace(/[\s-]/g, '').toUpperCase();
  return /^(\d{9}[\dX]|97[89]\d{10})$/.test(value) ? value : '';
}

export function catalogStreams(query, mode, author = '') {
  const isbn = isbnOf(query);
  const type = mode === 'auto' ? (isbn ? 'isbn' : 'auto') : mode;
  if (type === 'isbn' && !isbn) throw new Error('Wpisz ISBN-10 lub ISBN-13. Możesz użyć spacji i łączników.');
  const value = type === 'isbn' ? isbn : query;
  const extraAuthor = type === 'title' ? author : '';
  const bnFields = type === 'auto' ? ['title', 'author'] : [type === 'isbn' ? 'isbnIssn' : type];
  return [
    ...['bn', 'network'].flatMap(source => bnFields.map(key => ({ source, key, value, author: extraAuthor, cursor: 0 }))),
    { source: 'ol', key: type === 'auto' ? 'q' : type, value, author: extraAuthor, cursor: 1 },
  ];
}

async function json(url, signal) {
  const response = await fetch(url, { signal, credentials: 'omit', headers: { Accept: 'application/json' } });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  try { return await response.json(); } catch { throw new Error('Odpowiedź API nie jest poprawnym JSON.'); }
}

async function libraryPage(stream, signal) {
  const url = new URL('/search.json', openLibrary);
  url.search = new URLSearchParams({
    [stream.key]: stream.value,
    fields: 'key,title,author_name,first_publish_year,cover_i,edition_count',
    lang: 'pl',
    limit: String(pageSize),
    page: String(stream.cursor),
  });
  if (stream.author) url.searchParams.set('author', stream.author);
  const result = await json(url, signal);
  if (!Array.isArray(result.docs)) throw new Error('Nieznany format odpowiedzi Open Library.');
  const total = result.numFound ?? result.num_found;
  return {
    records: result.docs.length,
    total: Number.isSafeInteger(total) ? total : null,
    next: result.docs.length && (Number.isSafeInteger(total) ? stream.cursor * pageSize < total : result.docs.length === pageSize)
      ? stream.cursor + 1 : null,
    books: result.docs.filter(item => clean(item.title) && typeof item.key === 'string').map(item => ({
      key: 'ol:' + item.key,
      source: item.key,
      title: clipped(item.title, 500),
      author: Array.isArray(item.author_name) ? clipped(item.author_name.join(', '), 500) : '',
      year: year(item.first_publish_year),
      summary: Number.isInteger(item.edition_count) && item.edition_count > 1 ? item.edition_count + ' wydań w katalogu' : '',
      cover: Number.isSafeInteger(item.cover_i) && item.cover_i > 0
        ? 'https://covers.openlibrary.org/b/id/' + item.cover_i + '-M.jpg?default=false' : '',
    })),
  };
}

function personalName(value) {
  const name = trimMarc(value);
  const [last, given] = name.split(',').map(clean);
  return given ? given + ' ' + last : name;
}

function bnBook(record) {
  const monograph = /^[aij]m$/.test(record.marc?.leader?.slice(6, 8) || '');
  if (record.deleted || !(bookKinds.has(record.kind) || (!record.kind && monograph))) return null;
  const titleField = field(record, '245').slice(0, 1);
  const title = [sub(titleField, 'a')[0], ...sub(titleField, 'n'), ...sub(titleField, 'p')].map(trimMarc).filter(Boolean).join('. ') ||
    trimMarc(String(record.title ?? '').split(' / ')[0]);
  if (!title || !Number.isSafeInteger(record.id)) return null;
  const people = field(record, '100');
  const corporate = field(record, '110');
  const coauthors = field(record, '700').filter(person => person.some(item => /^autor$/i.test(trimMarc(item.e)) || item['4'] === 'aut'));
  const contributors = [...new Set([...sub([...people, ...coauthors], 'a').map(personalName), ...sub(corporate, 'a').map(trimMarc)])];
  const seriesFields = field(record, '490', '830');
  // Only infer a series when the record contains a single distinct series statement.
  const seriesNames = [...new Set(sub(seriesFields, 'a').map(value => trimMarc(value.split(' / ')[0])).filter(Boolean))];
  const volumes = [...new Set(sub(seriesFields, 'v').map(value => clean(value).match(/^(?:(?:t\.|tom|cz\.|część)\s*)?(\d+(?:\.\d+)?)\s*\.?$/i)?.[1]).filter(Boolean))];
  return {
    key: 'bn:' + record.id,
    title: clipped(title, 500),
    author: clipped(contributors.join(', '), 500),
    year: year(record.publicationYear),
    description: sub(field(record, '520'), 'a').join('\n\n').slice(0, 15000),
    series: seriesNames.length === 1 ? clipped(seriesNames[0], 500) : '',
    volume: seriesNames.length === 1 && volumes.length === 1 ? volumes[0] : '',
    summary: clipped(sub(field(record, '250'), 'a').map(trimMarc).join(' · ') || record.kind, 160),
    cover: '',
  };
}

async function bnPage(stream, signal) {
  const collection = stream.source === 'bn' ? 'institutions' : 'networks';
  const upstream = new URL('/api/' + collection + '/bibs.json', bn);
  const url = bnRelayUrl ? new URL(bnRelayUrl, location.href) : new URL(upstream);
  const query = new URLSearchParams({ [stream.key]: stream.value, limit: String(pageSize) });
  if (stream.author) query.set('author', stream.author);
  if (stream.cursor) query.set('sinceId', String(stream.cursor));
  if (bnRelayUrl) query.set('collection', collection);
  url.search = query;
  let result;
  try {
    result = await json(url, signal);
  } catch (error) {
    if (error instanceof TypeError && !bnRelayUrl && !signal.aborted) {
      throw new Error('Brak dostępu z przeglądarki (CORS lub sieć). BN wymaga skonfigurowanego pośrednika.');
    }
    throw error;
  }
  if (!Array.isArray(result.bibs)) throw new Error('Nieznany format odpowiedzi BN.');
  let next = null;
  if (result.bibs.length && typeof result.nextPage === 'string') {
    // BN provides an inclusive sinceId. Only pass its cursor back to the same collection.
    const link = new URL(result.nextPage, upstream);
    const cursor = Number(link.searchParams.get('sinceId'));
    if (link.origin === upstream.origin && link.pathname === upstream.pathname &&
      Number.isSafeInteger(cursor) && cursor > stream.cursor) next = cursor;
  }
  return { records: result.bibs.length, total: null, next, books: result.bibs.map(bnBook).filter(Boolean) };
}

export const searchPage = (stream, signal) =>
  stream.source === 'ol' ? libraryPage(stream, signal) : bnPage(stream, signal);

export async function fetchDescription(source, signal) {
  if (!/^\/works\/OL\d+W$/.test(source || '')) return '';
  const { description } = await json(new URL(source + '.json', openLibrary), signal);
  const value = typeof description === 'string' ? description : description?.value;
  return typeof value === 'string' ? value.slice(0, 15000) : '';
}
