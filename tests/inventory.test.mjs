import assert from 'node:assert/strict'
import { test } from 'node:test'
import { previewCsv, stockCsv } from '../src/csv.ts'
import { boxes, findInBox, matches, wholeNumber } from '../src/models.ts'

const shared = {
  id: 'shared', box_id: 2, name: 'Redmi Note 13', compatible_models: ['Poco X6 Neo'], quantity: 2,
}
const header = 'box,model,compatible_models,quantity\r\n'

test('search and exact matching share stock across compatible model names', () => {
  assert.equal(matches(shared, ' POC O x6 nEO '), true)
  assert.equal(findInBox([shared], 2, 'POCOX6NEO'), shared)
  assert.equal(findInBox([shared], 1, 'POCOX6NEO'), undefined)
  assert.equal(findInBox([shared], 2, 'Poco X6'), undefined)
})

test('quantity accepts integers and validates stock bounds', () => {
  assert.equal(wholeNumber('0', 0), 0)
  assert.equal(wholeNumber('0', 1), null)
  assert.equal(wholeNumber('2147483647', 1), 2_147_483_647)
  for (const invalid of ['', '-1', '1.5', '1e2', '2147483648']) {
    assert.equal(wholeNumber(invalid, 0), null)
  }
})

test('CSV handles BOM, quotes, commas, semicolons, and zero stock', () => {
  const result = previewCsv('\uFEFF' + header + '1,"Galaxy, ""Demo""","Model 1; Model 2",0\r\n', boxes, [])
  assert.deepEqual(result, {
    rows: [{ box_id: 1, name: 'Galaxy, "Demo"', compatible_models: ['Model 1', 'Model 2'], quantity: 0 }],
    errors: [],
  })
})

test('CSV previews report bad box numbers, quantities, and existing or repeated aliases', () => {
  const result = previewCsv(header + [
    '2,Poco X6 Neo,,1',
    '5,Vivo Demo,Alias,1',
    '5,alias,,1',
    '6,Invalid box,,1',
    '1,Invalid count,,-1',
  ].join('\n'), boxes, [shared])
  assert.equal(result.rows.length, 1)
  assert.deepEqual(result.errors.map((error) => error.slice(0, 8)), ['Record 2', 'Record 4', 'Record 5', 'Record 6'])
})

test('CSV rejects malformed quotes and missing headers', () => {
  assert.throws(() => previewCsv(header + '1,"Galaxy,,0', boxes, []), /closing quote/)
  assert.throws(() => previewCsv('quantity,model\n1,Phone', boxes, []), /first row/)
})

test('CSV export guards formula-leading labels while retaining stock values on re-import', () => {
  const rows = [{ box_id: 5, name: '=Demo', compatible_models: ["'+Alias", 'Vivo "Case"'], quantity: 8 }]
  const text = stockCsv(boxes, rows)
  assert.ok(text.includes('"\'=Demo"'))
  assert.deepEqual(previewCsv(text, boxes, []).rows, rows)
})
