/*
  Reads and writes CSV as spreadsheet tools save it: quoted fields, commas and
  line breaks inside quotes, doubled quotes, a BOM at the start, CRLF or LF
  line endings, and any language (the text is already decoded as UTF-8).
*/

export interface CsvTable { header: string[]; rows: { line: number; values: Record<string, string> }[] }

/** Splits CSV text into records. Each record keeps the line it started on, for the report. */
export function parseCsvRecords(text: string): { line: number; fields: string[] }[] {
  const s = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const out: { line: number; fields: string[] }[] = []
  let fields: string[] = []
  let field = ''
  let quoted = false
  let line = 1
  let start = 1
  let i = 0
  const endField = () => { fields.push(field); field = '' }
  const endRecord = () => {
    endField()
    // A blank line between records is not a record
    if (!(fields.length === 1 && fields[0] === '')) out.push({ line: start, fields })
    fields = []
  }
  while (i < s.length) {
    const c = s[i]
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 2; continue }
        quoted = false; i++; continue
      }
      if (c === '\n') line++
      field += c; i++; continue
    }
    if (c === '"' && field === '') { quoted = true; i++; continue }
    if (c === ',') { endField(); i++; continue }
    if (c === '\r' || c === '\n') {
      endRecord()
      i += c === '\r' && s[i + 1] === '\n' ? 2 : 1
      line++
      start = line
      continue
    }
    field += c; i++
  }
  if (field !== '' || fields.length) endRecord()
  return out
}

/** The first record is the header. Header names are trimmed and lowercased. */
export function parseCsv(text: string): CsvTable {
  const [head, ...rest] = parseCsvRecords(text)
  const header = (head?.fields ?? []).map(h => h.trim().toLowerCase())
  return {
    header,
    rows: rest.map(r => ({ line: r.line, values: Object.fromEntries(header.map((h, k) => [h, r.fields[k] ?? ''])) })),
  }
}

const quote = (v: string) => (/[",\r\n]/.test(v) || /^\s|\s$/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** CSV with a header, LF line endings and no BOM (the Supabase importer reads a BOM as part of the first column name). */
export function toCsv(header: string[], rows: Record<string, string | number | boolean | null | undefined>[]): string {
  const cell = (v: string | number | boolean | null | undefined) => (v === null || v === undefined ? '' : quote(String(v)))
  return [header.join(','), ...rows.map(r => header.map(h => cell(r[h])).join(','))].join('\n') + '\n'
}
