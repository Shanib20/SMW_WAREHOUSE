import type { StockApi } from './api'
import { historyPageSize } from './api'
import { boxes, ensureOnline, findInBox, integerLimit, modelKey, modelsOf, requestId } from './models'
import type { Action, Item, Profile, StockEntry, StockInput } from './models'

type DemoEntry = StockEntry & { request: string; before?: Item }
type DemoData = { people: Profile[]; items: Item[]; entries: DemoEntry[]; imports: Record<string, number> }
const storageKey = 'smw-demo-inventory-v1'
const sessionKey = 'smw-demo-session'
const refreshEvent = 'smw-demo-refresh'
const initial: DemoData = {
  people: [
    { id: 'owner', name: 'Sample Owner', role: 'owner', phone: '0000000000', active: true },
    { id: 'staff', name: 'Sample Staff', role: 'staff', phone: '0000000001', active: true },
  ],
  items: [
    { id: 'demo-01', box_id: 1, name: 'Galaxy A15', compatible_models: ['Galaxy A15 5G'], quantity: 12 },
    { id: 'demo-02', box_id: 1, name: 'Galaxy A35', compatible_models: [], quantity: 7 },
    { id: 'demo-03', box_id: 1, name: 'Galaxy M14', compatible_models: [], quantity: 0 },
    { id: 'demo-04', box_id: 2, name: 'Redmi Note 13 5G', compatible_models: ['Poco X6 Neo'], quantity: 8 },
    { id: 'demo-05', box_id: 2, name: 'Redmi 13C', compatible_models: ['Poco C65'], quantity: 16 },
    { id: 'demo-06', box_id: 3, name: 'Realme C67', compatible_models: [], quantity: 6 },
    { id: 'demo-07', box_id: 3, name: 'Oppo A58', compatible_models: [], quantity: 3 },
    { id: 'demo-08', box_id: 4, name: 'OnePlus Nord CE 3 Lite', compatible_models: [], quantity: 9 },
    { id: 'demo-09', box_id: 4, name: 'Infinix Hot 40', compatible_models: [], quantity: 5 },
    { id: 'demo-10', box_id: 5, name: 'Vivo Y28', compatible_models: [], quantity: 11 },
    { id: 'demo-11', box_id: 5, name: 'Vivo T3x', compatible_models: [], quantity: 0 },
  ],
  entries: [],
  imports: {},
}

function read(): DemoData {
  const value = localStorage.getItem(storageKey)
  return value ? JSON.parse(value) as DemoData : structuredClone(initial)
}

function publish() {
  window.dispatchEvent(new Event(refreshEvent))
}

function listen(callback: () => void) {
  window.addEventListener(refreshEvent, callback)
  window.addEventListener('storage', callback)
  return () => {
    window.removeEventListener(refreshEvent, callback)
    window.removeEventListener('storage', callback)
  }
}

function current(data = read()) {
  const id = sessionStorage.getItem(sessionKey) ?? 'owner'
  return data.people.find((profile) => profile.id === id && profile.active) ?? null
}

function requirePerson(data: DemoData, owner = false) {
  const person = current(data)
  if (!person || (owner && person.role !== 'owner')) throw new Error('Your account does not have access to this action.')
  return person
}

function save(data: DemoData) {
  localStorage.setItem(storageKey, JSON.stringify(data))
  publish()
}

function record(data: DemoData, actor: Profile, item: Item, action: Action, old: number, request: string,
    undoOf: number | null = null, before?: Item) {
  const entry: DemoEntry = {
    id: data.entries.length + 1, item_id: item.id, user_id: actor.id, action, change: item.quantity - old,
    old_qty: old, new_qty: item.quantity, undo_of: undoOf, actor_name: actor.name, model_name: item.name,
    box_id: item.box_id, created_at: new Date().toISOString(), request, before,
  }
  data.entries.push(entry)
  return entry
}

function changeItem(item: Item, delta: number) {
  const old = item.quantity
  if (old + delta < 0) throw new Error('There is not enough stock to complete this change.')
  if (old + delta > integerLimit) throw new Error('The resulting quantity is too large.')
  item.quantity += delta
  return old
}

function getItem(data: DemoData, id: string) {
  const item = data.items.find((entry) => entry.id === id)
  if (!item) throw new Error('This stock item was not found.')
  return item
}

function checkClash(data: DemoData, input: StockInput) {
  if (modelsOf(input).some((model) => findInBox(data.items, input.box_id, model))) {
    throw new Error('One of these names already belongs to an item in this box.')
  }
}

function mutate(request: string, update: (data: DemoData, actor: Profile) => DemoEntry, owner = false) {
  ensureOnline()
  const data = read()
  const actor = requirePerson(data, owner)
  const previous = data.entries.find((entry) => entry.request === request && entry.user_id === actor.id)
  if (previous) return previous
  const entry = update(data, actor)
  save(data)
  return entry
}

export const demoApi: StockApi = {
  async profile() { return current() },
  async signIn(credentials) {
    const person = read().people.find((profile) => profile.phone === credentials.phone && profile.active)
    if (!person) throw new Error('That sample account is disabled.')
    sessionStorage.setItem(sessionKey, person.id)
    publish()
  },
  async signOut() { sessionStorage.setItem(sessionKey, 'signed-out'); publish() },
  async register() { throw new Error('Staff registration is available on the connected website.') },
  onSessionChange: listen,
  subscribe: (_profile, callback) => listen(callback),
  async inventory() {
    const data = read()
    requirePerson(data)
    return { boxes, items: data.items }
  },
  async add(input, request) {
    return mutate(request, (data, actor) => {
      const existing = findInBox(data.items, input.box_id, input.name)
      if (existing) {
        const labels = new Set(modelsOf(existing).map(modelKey))
        if (input.compatible_models.some((model) => !labels.has(modelKey(model)))) {
          throw new Error('This item already exists. The owner can edit its compatible models in Manage.')
        }
        const old = changeItem(existing, input.quantity)
        return record(data, actor, existing, 'increase', old, request)
      }
      checkClash(data, input)
      const item = { id: requestId(), ...input }
      data.items.push(item)
      return record(data, actor, item, 'create', 0, request)
    })
  },
  async change(id, delta, request) {
    return mutate(request, (data, actor) => {
      const item = getItem(data, id)
      const old = changeItem(item, delta)
      return record(data, actor, item, delta < 0 ? 'decrease' : 'increase', old, request)
    })
  },
  async undo(id, request) {
    return mutate(request, (data, actor) => {
      const entry = data.entries.find((row) => row.id === id)
      if (!entry || (actor.role === 'staff' && entry.user_id !== actor.id)) throw new Error('You can only undo stock changes you made.')
      if (entry.action === 'undo' || data.entries.some((row) => row.undo_of === id)) throw new Error('This change has already been undone.')
      const item = getItem(data, entry.item_id)
      const later = data.entries.filter((row) => row.item_id === item.id && row.id > id)
      if (entry.before) {
        if (later.some((row) => row.before)) throw new Error('The model details have changed since this edit.')
        checkClash({ ...data, items: data.items.filter((other) => other.id !== item.id) }, entry.before)
        const before = { ...item }
        item.name = entry.before.name
        item.compatible_models = entry.before.compatible_models
        return record(data, actor, item, 'undo', item.quantity, request, id, before)
      }
      if ((entry.action === 'create' || entry.action === 'import') && later.some((row) => row.change !== 0)) {
        throw new Error('Other changes have been made to this item. Update its current stock instead.')
      }
      const old = changeItem(item, -entry.change)
      return record(data, actor, item, 'undo', old, request, id)
    })
  },
  async edit(id, details, request) {
    return mutate(request, (data, actor) => {
      const item = getItem(data, id)
      const before = { ...item }
      const next = { ...item, ...details }
      checkClash({ ...data, items: data.items.filter((other) => other.id !== id) }, next)
      Object.assign(item, details)
      return record(data, actor, item, 'edit', item.quantity, request, null, before)
    }, true)
  },
  async history(filter, page, scope) {
    const data = read()
    const actor = requirePerson(data, scope === 'all')
    const undone = new Set(data.entries.map((row) => row.undo_of))
    const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
    return data.entries.filter((entry) => (
      (scope === 'all' || entry.user_id === actor.id) &&
      (!filter.user || filter.user === entry.user_id) &&
      (!filter.date || filter.date === indiaDate.format(new Date(entry.created_at)))
    )).reverse().slice(page * historyPageSize, (page + 1) * historyPageSize)
      .map((entry) => ({ ...entry, undone: undone.has(entry.id) }))
  },
  async staff() {
    const data = read()
    requirePerson(data, true)
    return data.people
  },
  async changeCode() { throw new Error('Connect Supabase to set a real registration code.') },
  async resetPassword() { throw new Error('Connect Supabase to reset staff passwords.') },
  async setStaffActive(id, active) {
    ensureOnline()
    const data = read()
    requirePerson(data, true)
    const person = data.people.find((profile) => profile.id === id && profile.role === 'staff')
    if (!person) throw new Error('Staff account not found.')
    person.active = active
    save(data)
  },
  async importStock(rows, request) {
    ensureOnline()
    const data = read()
    const actor = requirePerson(data, true)
    if (data.imports[request] !== undefined) return data.imports[request]
    for (const row of rows) {
      checkClash(data, row)
      const item = { id: requestId(), ...row }
      data.items.push(item)
      record(data, actor, item, 'import', 0, requestId())
    }
    data.imports[request] = rows.length
    save(data)
    return rows.length
  },
}
