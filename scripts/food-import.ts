/*
  Checks the food list before it is loaded into Supabase.

    npm run food:check -- "C:\path\to\food-data"

  Reads foods.csv, food_names.csv and food_portions.csv from that folder (keep it
  outside the repo: food data is never committed), checks every row
  (src/food/checks.ts), prints a report, and writes into the same folder:
    clean/foods.csv, clean/food_names.csv, clean/food_portions.csv  ready to upload
    held.csv                                                        every held row and why
*/
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { parseCsv, toCsv } from '../src/food/csv.ts'
import { checkAll, FOOD_COLUMNS, NAME_COLUMNS, PORTION_COLUMNS, type Held } from '../src/food/checks.ts'

const dir = process.argv[2] ? resolve(process.argv[2]) : ''
if (!dir) { console.error('Give the folder with the three CSV files, e.g. npm run food:check -- "C:\\food-data"'); process.exit(1) }
const repo = resolve(import.meta.dirname, '..').toLowerCase()
if (dir.toLowerCase() === repo || dir.toLowerCase().startsWith(repo + sep)) {
  console.error('That folder is inside the repo. Food data is never committed: keep it in a folder outside the repo.')
  process.exit(1)
}

function read(file: string, columns: readonly string[]) {
  const path = join(dir, file)
  if (!existsSync(path)) { console.error(`Missing ${path}`); process.exit(1) }
  const bytes = readFileSync(path)
  const text = new TextDecoder('utf-8').decode(bytes)
  // A spreadsheet's plain "CSV" on Windows isn't UTF-8, and Hindi comes out broken
  if (text.includes('\uFFFD')) {
    console.error(`${file} is not saved as UTF-8, so non-English text would be broken. In Excel use "CSV UTF-8"; in Google Sheets any CSV download is fine.`)
    process.exit(1)
  }
  const table = parseCsv(text)
  const missing = columns.filter(c => !table.header.includes(c))
  if (missing.length) { console.error(`${file} has no column ${missing.join(', ')}`); process.exit(1) }
  const extra = table.header.filter(h => h && !columns.includes(h))
  if (extra.length) console.warn(`Note: ${file} has columns that aren't loaded: ${extra.join(', ')}`)
  return table.rows
}

const result = checkAll(
  read('foods.csv', FOOD_COLUMNS),
  read('food_names.csv', NAME_COLUMNS),
  read('food_portions.csv', PORTION_COLUMNS),
)

const out = join(dir, 'clean')
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'foods.csv'), toCsv([...FOOD_COLUMNS], result.foods as unknown as Record<string, string>[]))
writeFileSync(join(out, 'food_names.csv'), toCsv([...NAME_COLUMNS], result.names as unknown as Record<string, string>[]))
writeFileSync(join(out, 'food_portions.csv'), toCsv([...PORTION_COLUMNS], result.portions as unknown as Record<string, string>[]))
writeFileSync(join(dir, 'held.csv'), toCsv(['table', 'line', 'id', 'kind', 'reasons'],
  result.held.map(h => ({ ...h, reasons: h.reasons.join('; ') }))))

const KIND: Record<Held['kind'], string> = { rejected: 'rejected', look: 'held for a look', follows: 'held with its food' }
console.log('\nFood list check\n')
console.log('Table           Read  Passed  Held')
for (const [t, c] of Object.entries(result.counts)) console.log(`${t.padEnd(14)} ${String(c.read).padStart(5)} ${String(c.passed).padStart(7)} ${String(c.held).padStart(5)}`)
console.log(`\nFoods with a blank kcal: ${result.foods.filter(f => f.kcal === null).length}`)
if (result.held.length) {
  console.log('\nHeld rows')
  for (const h of result.held) console.log(`  ${h.table} line ${h.line} (${h.id}), ${KIND[h.kind]}: ${h.reasons.join('; ')}`)
}
console.log(`\nClean files: ${out}`)
console.log(`Held rows:   ${join(dir, 'held.csv')}\n`)
