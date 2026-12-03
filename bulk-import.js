import { normalize } from './db.js';

function splitRows(text, delimiter) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  let closed = false;
  let line = 1;
  let rowLine = 1;
  const cell = () => {
    row.push(value.trim());
    value = '';
    closed = false;
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') { quoted = false; closed = true; }
      else { value += char; if (char === '\n') line++; }
    } else if (char === delimiter) {
      cell();
    } else if (char === '\n') {
      cell();
      if (row.some(Boolean)) rows.push({ line: rowLine, row });
      row = [];
      rowLine = ++line;
    } else if (char === '"' && !closed && !value.trim()) {
      quoted = true;
      value = '';
    } else if (!closed || char === ' ') {
      value += char;
    } else {
      throw new Error('Nieprawidłowy cudzysłów w wierszu ' + rowLine + '.');
    }
  }
  if (quoted) throw new Error('Niezamknięty cudzysłów w wierszu ' + rowLine + '.');
  cell();
  if (row.some(Boolean)) rows.push({ line: rowLine, row });
  return rows;
}

function delimiterFor(text) {
  let quoted = false;
  let visible = '';
  for (const char of text.trimStart()) {
    if (char === '"') quoted = !quoted;
    else if (!quoted && char === '\n') break;
    else if (!quoted) visible += char;
  }
  return ['\t', ';', '|'].find(delimiter => visible.includes(delimiter)) ||
    (/\s+[—–-]\s+/.test(visible) ? '' : visible.includes(',') ? ',' : '');
}

export function parseBookList(input) {
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (!text.trim()) throw new Error('Wybierz plik lub wklej listę książek.');
  if (text.length > 2000000) throw new Error('Lista jest zbyt długa (maks. 2 MB).');
  const delimiter = delimiterFor(text);
  let rows;
  if (delimiter) {
    rows = splitRows(text, delimiter);
  } else {
    rows = text.split('\n').flatMap((line, index) =>
      line.trim() ? [{ line: index + 1, row: line.trim().split(/\s+[—–-]\s+/) }] : []);
  }
  const header = rows[0]?.row.map(normalize) || [];
  const titleIndex = header.findIndex(name => ['tytuł', 'tytul', 'title'].includes(name));
  const authorIndex = header.findIndex(name => ['autor', 'autorzy', 'author', 'authors'].includes(name));
  const hasHeader = titleIndex >= 0 && authorIndex >= 0;
  if (hasHeader) rows.shift();
  if (rows.length > 5000) throw new Error('Jednorazowo można sprawdzić do 5000 wierszy.');
  const books = [];
  const invalid = [];
  for (const { line, row } of rows) {
    const title = row[hasHeader ? titleIndex : 0]?.trim();
    const author = row[hasHeader ? authorIndex : 1]?.trim();
    if ((!hasHeader && row.length !== 2) || !title || !author || title.length > 500 || author.length > 500) {
      invalid.push(line);
    } else {
      books.push({ title, author });
    }
  }
  return { books, invalid };
}
