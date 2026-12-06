export interface ParsedCsvResult {
  headers: string[];
  rows: Record<string, string>[];
}

function splitCsvLines(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

const HEADER_ALIASES: Record<string, string> = {
  name: 'name',
  student_name: 'name',
  full_name: 'name',
  roll_number: 'roll_number',
  roll_no: 'roll_number',
  roll: 'roll_number',
  class_name: 'class_name',
  class: 'class_name',
  grade: 'class_name',
  section: 'section',
  sec: 'section',
  batch_name: 'batch_name',
  batch: 'batch_name',
  parent_name: 'parent_name',
  guardian_name: 'parent_name',
  father_name: 'parent_name',
  parent_phone: 'parent_phone',
  guardian_phone: 'parent_phone',
  parent_mobile: 'parent_phone',
  email: 'email',
  student_email: 'email',
  phone: 'phone',
  mobile: 'phone',
  student_phone: 'phone',
  dob: 'dob',
  date_of_birth: 'dob',
  address: 'address',
};

export function parseStudentCsv(rawText: string): ParsedCsvResult {
  const matrix = splitCsvLines(rawText);
  if (matrix.length < 2) {
    return { headers: [], rows: [] };
  }

  const rawHeaders = matrix[0];
  const mappedHeaders = rawHeaders.map((h) => {
    const normalized = h.trim().toLowerCase().replace(/[\s-]+/g, '_');
    return HEADER_ALIASES[normalized] || normalized;
  });

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i++) {
    const cells = matrix[i];
    const obj: Record<string, string> = {};
    mappedHeaders.forEach((key, colIdx) => {
      if (key) {
        obj[key] = (cells[colIdx] || '').trim();
      }
    });
    if (Object.values(obj).some((v) => v.length > 0)) {
      rows.push(obj);
    }
  }

  return { headers: mappedHeaders, rows };
}

export function sanitizeCsvCell(val: unknown): string {
  const str = val === null || val === undefined ? '' : String(val);
  // Prevent CSV formula injection (=, +, -, @, \t, \r)
  const trimmedLeading = str.replace(/^[\s]+/, '');
  const guarded = /^[=+\-@\t\r]/.test(trimmedLeading) ? `'${str}` : str;
  const escaped = guarded.replace(/"/g, '""');
  return /[",\n\r]/.test(escaped) ? `"${escaped}"` : escaped;
}

export function downloadSafeCsv(filename: string, headers: string[], rows: Array<Record<string, unknown>>) {
  const lines = [
    headers.map((h) => sanitizeCsvCell(h)).join(','),
    ...rows.map((r) => headers.map((h) => sanitizeCsvCell(r[h])).join(',')),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
