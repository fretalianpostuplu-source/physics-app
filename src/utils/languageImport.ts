export interface ParsedWordRow {
  word: string;
  translation: string;
  example: string;
}

const WORD_HEADERS = new Set(['слово', 'word', 'term', 'выражение', 'термин']);
const TRANSLATION_HEADERS = new Set(['перевод', 'translation', 'значение', 'definition']);

function isHeaderRow(word: string, translation: string): boolean {
  return (
    WORD_HEADERS.has(word.trim().toLowerCase()) &&
    TRANSLATION_HEADERS.has(translation.trim().toLowerCase())
  );
}

async function loadXlsxModule() {
  const mod = (await import('xlsx')) as unknown as Record<string, unknown>;
  const candidate =
    typeof mod.read === 'function'
      ? mod
      : mod.default && typeof (mod.default as Record<string, unknown>).read === 'function'
        ? (mod.default as Record<string, unknown>)
        : null;

  if (!candidate) {
    throw new Error('Не удалось инициализировать модуль xlsx');
  }
  return candidate as typeof import('xlsx');
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function parseCsvText(rawText: string): ParsedWordRow[] {
  const clean = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = clean
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length === 0) return [];

  const first = lines[0];
  const delimiter = first.includes('\t')
    ? '\t'
    : first.includes(';')
      ? ';'
      : ',';

  const rows: ParsedWordRow[] = [];
  for (const line of lines) {
    const parts = parseCsvLine(line, delimiter);
    const word = (parts[0] ?? '').trim();
    const translation = (parts[1] ?? '').trim();
    const example = parts.slice(2).join(' — ').trim();
    if (!word || !translation) continue;
    if (rows.length === 0 && isHeaderRow(word, translation)) continue;
    rows.push({ word, translation, example });
  }
  return rows;
}

export function parseClipboardWords(rawText: string): ParsedWordRow[] {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const rows: ParsedWordRow[] = [];

  for (const line of lines) {
    let parts: string[];

    if (line.includes('\t')) {
      parts = line.split('\t');
    } else if (line.includes(';')) {
      parts = line.split(';');
    } else if (line.includes('|')) {
      parts = line.split('|');
    } else {
      parts = line.split(/\s+[—–-]\s+/);
    }

    const word = (parts[0] ?? '').trim();
    const translation = (parts[1] ?? '').trim();
    const example = parts.slice(2).join(' — ').trim();

    if (!word || !translation) continue;
    if (rows.length === 0 && isHeaderRow(word, translation)) continue;

    rows.push({ word, translation, example });
  }

  return rows;
}

export async function parseExcelWords(file: File): Promise<ParsedWordRow[]> {
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv') || lowerName.endsWith('.txt')) {
    const text = await file.text();
    return parseCsvText(text);
  }

  const XLSX = await loadXlsxModule();
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet) continue;

    const rawRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });

    const rows: ParsedWordRow[] = [];
    for (const rawRow of rawRows) {
      if (!Array.isArray(rawRow)) continue;
      const word = String(rawRow[0] ?? '').trim();
      const translation = String(rawRow[1] ?? '').trim();
      const example = String(rawRow[2] ?? '').trim();

      if (!word || !translation) continue;
      if (rows.length === 0 && isHeaderRow(word, translation)) continue;
      rows.push({ word, translation, example });
    }

    if (rows.length > 0) return rows;
  }

  return [];
}

export async function downloadExcelTemplate(): Promise<void> {
  const XLSX = await loadXlsxModule();
  const sheetData = [
    ['Слово', 'Перевод', 'Пример'],
    ['valve', 'клапан, вентиль', 'Close the main steam valve before maintenance.'],
    ['pressure sensor', 'датчик давления', 'The pressure sensor sends a 4–20 mA signal.'],
    ['relay', 'реле', 'Check the overload relay inside the cabinet.'],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(sheetData);
  sheet['!cols'] = [{ wch: 22 }, { wch: 26 }, { wch: 48 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Словарь');

  const out = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'shablon_slovar.xlsx';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
