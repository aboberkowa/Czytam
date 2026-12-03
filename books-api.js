export async function searchBooks(query, signal) {
  const url = new URL('https://openlibrary.org/search.json');
  url.search = new URLSearchParams({
    q: query,
    fields: 'key,title,author_name,first_publish_year,cover_i',
    limit: '20',
  });
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Katalog chwilowo nie odpowiada.');
  const result = await response.json();
  return result.docs.map(item => ({
    source: item.key,
    title: typeof item.title === 'string' ? item.title.slice(0, 500) : '',
    author: Array.isArray(item.author_name) ? item.author_name.join(', ').slice(0, 500) : '',
    year: Number.isInteger(item.first_publish_year) && item.first_publish_year > 0 && item.first_publish_year < 10000
      ? String(item.first_publish_year) : '',
    cover: Number.isSafeInteger(item.cover_i) && item.cover_i > 0
      ? 'https://covers.openlibrary.org/b/id/' + item.cover_i + '-M.jpg?default=false' : '',
  }));
}

export async function fetchDescription(source, signal) {
  if (!/^\/works\/OL\d+W$/.test(source || '')) return '';
  const response = await fetch('https://openlibrary.org' + source + '.json', { signal, credentials: 'omit' });
  if (!response.ok) return '';
  const { description } = await response.json();
  const value = typeof description === 'string' ? description : description?.value;
  return typeof value === 'string' ? value.slice(0, 15000) : '';
}
