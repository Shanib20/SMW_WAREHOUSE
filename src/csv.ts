import { modelKey, modelsOf, splitModels, validateModels, wholeNumber } from './models.ts'
import type { Box, Item, StockInput } from './models.ts'

const headers = ['box', 'model', 'compatible_models', 'quantity']
export const csvLimit = 500

function parseCsv(text: string) {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let state: 'plain' | 'quoted' | 'closed' = 'plain'
  function finishCell() {
    row.push(cell)
    cell = ''
    state = 'plain'
  }
  function finishRow() {
    finishCell()
    rows.push(row)
    row = []
  }
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (state === 'quoted') {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"'
        index++
      } else if (char === '"') {
        state = 'closed'
      } else {
        cell += char
      }
    } else if (char === ',') {
      finishCell()
    } else if (char === '\n' || char === '\r') {
      finishRow()
      if (char === '\r' && text[index + 1] === '\n') index++
    } else if (char === '"' && state === 'plain' && cell === '') {
      state = 'quoted'
    } else {
      if (state === 'closed' || char === '"') throw new Error(`Invalid CSV quotes in record ${rows.length + 1}.`)
      cell += char
    }
  }
  if (state === 'quoted') throw new Error('The last CSV value is missing a closing quote.')
  if (row.length || cell || state === 'closed') finishRow()
  return rows
}

const formulaPrefix = /^'*\s*[=+\-@]/
const originalCell = (value: string) => (value.startsWith("'") && formulaPrefix.test(value) ? value.slice(1) : value).trim()
const csvCell = (value: string) => `"${(formulaPrefix.test(value) ? "'" + value : value).replace(/"/g, '""')}"`

export function stockCsv(boxes: Box[], items: StockInput[]) {
  return [headers.join(','), ...items.map((item) => [
    String(boxes.find((box) => box.id === item.box_id)?.number ?? item.box_id),
    csvCell(item.name),
    csvCell(item.compatible_models.join(';')),
    String(item.quantity),
  ].join(','))].join('\r\n') + '\r\n'
}

export function previewCsv(text: string, boxes: Box[], items: Item[]) {
  const [heading, ...records] = parseCsv(text.replace(/^\uFEFF/, ''))
  if (!heading || heading.length !== headers.length || heading.some((name, index) => name.trim().toLowerCase() !== headers[index])) {
    throw new Error(`The first row must be ${headers.join(',')}.`)
  }
  const rows: StockInput[] = []
  const errors: string[] = []
  const labels = new Set(items.flatMap((item) => modelsOf(item).map((name) => `${item.box_id}:${modelKey(name)}`)))
  const count = records.filter((row) => row.some((value) => value.trim())).length
  if (count < 1 || count > csvLimit) throw new Error(`Import between 1 and ${csvLimit} stock rows at a time.`)
  records.forEach((row, index) => {
    if (row.every((value) => !value.trim())) return
    if (row.length !== headers.length) {
      errors.push(`Record ${index + 2} · Expected four columns.`)
      return
    }
    const [boxValue, nameValue, modelsValue, quantityValue] = row.map(originalCell)
    const box = boxes.find((entry) => String(entry.number) === boxValue)
    const compatible_models = splitModels(modelsValue)
    const quantity = wholeNumber(quantityValue, 0)
    const modelError = validateModels(nameValue, compatible_models)
    const fail = (message: string) => errors.push(`Record ${index + 2} · ${message}`)
    if (!box) { fail('Use a box number from 1 to 5.'); return }
    if (modelError) { fail(modelError); return }
    if (quantity === null) { fail('Use a nonnegative whole number for quantity.'); return }
    const candidate = { box_id: box.id, name: nameValue, compatible_models, quantity }
    const keys = modelsOf(candidate).map((name) => `${box.id}:${modelKey(name)}`)
    if (keys.some((key) => labels.has(key))) { fail('A model or compatible model is already listed for this box.'); return }
    keys.forEach((key) => labels.add(key))
    rows.push(candidate)
  })
  return { rows, errors }
}
