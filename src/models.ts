export type Role = 'owner' | 'staff'
export type Box = { id: number; number: number; name: string }
export type Profile = { id: string; name: string; phone: string; role: Role; active: boolean }
export type Item = {
  id: string
  box_id: number
  name: string
  compatible_models: string[]
  quantity: number
}
export type Action = 'create' | 'increase' | 'decrease' | 'undo' | 'edit' | 'import'
export type StockEntry = {
  id: number
  item_id: string
  user_id: string
  action: Action
  change: number
  old_qty: number
  new_qty: number
  undo_of: number | null
  actor_name: string
  model_name: string
  box_id: number
  created_at: string
  undone?: boolean
}
export type StockInput = Omit<Item, 'id'>
export type ItemDetails = Pick<Item, 'name' | 'compatible_models'>
export type Credentials = { phone: string; password: string }
export type Registration = Credentials & { name: string; code: string }
export type HistoryFilter = { user: string; date: string }

export const boxes: Box[] = [
  { id: 1, number: 1, name: 'Samsung' },
  { id: 2, number: 2, name: 'Redmi / Poco' },
  { id: 3, number: 3, name: 'Oppo / Realme / Narzo' },
  { id: 4, number: 4, name: 'OnePlus / iQOO / Infinix / Huawei' },
  { id: 5, number: 5, name: 'Vivo' },
]

export const integerLimit = 2_147_483_647
export const modelKey = (name: string) => name.toLowerCase().replace(/\s+/g, '')
export const modelsOf = (item: ItemDetails) => [item.name, ...item.compatible_models]
export const matches = (item: ItemDetails, query: string) => modelsOf(item).some((model) => modelKey(model).includes(modelKey(query)))
export const findInBox = (items: Item[], box: number, name: string) => items.find(
  (item) => item.box_id === box && modelsOf(item).some((model) => modelKey(model) === modelKey(name)),
)
export const alphabetical = (a: Item, b: Item) => a.name.localeCompare(b.name, 'en', { numeric: true })
export const splitModels = (input: string) => input.split(';').map((value) => value.trim()).filter(Boolean)
export const passwordIsValid = (value: string) => value.length >= 8 && new TextEncoder().encode(value).length <= 72
export const count = (value: number) => value.toLocaleString('en-IN')

export function requestId() {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = [...bytes].map((value) => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

export function ensureOnline() {
  if (!navigator.onLine) throw new Error('You’re offline. Reconnect before making a change.')
}

export function validateModels(name: string, models: string[]) {
  if (!name.trim() || name.trim().length > 100) return 'Enter a model name of 1 to 100 characters.'
  if (models.length > 20 || models.some((value) => value.length > 100)) {
    return 'Use up to 20 compatible model names, each up to 100 characters.'
  }
  return ''
}

export function wholeNumber(raw: string, minimum: number) {
  const value = Number(raw)
  return /^\d+$/.test(raw) && Number.isSafeInteger(value) && value >= minimum && value <= integerLimit ? value : null
}
