import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import { ensureOnline, requestId } from './models'
import type { Box, Credentials, HistoryFilter, Item, ItemDetails, Profile, Registration, StockEntry, StockInput } from './models'

export const historyPageSize = 30
export interface StockApi {
  profile(): Promise<Profile | null>
  signIn(credentials: Credentials): Promise<void>
  register(registration: Registration): Promise<void>
  signOut(): Promise<void>
  subscribe(profile: Profile, refresh: () => void): () => void
  onSessionChange(refresh: () => void): () => void
  inventory(): Promise<{ boxes: Box[]; items: Item[] }>
  add(input: StockInput, request: string): Promise<StockEntry>
  change(item: string, change: number, request: string): Promise<StockEntry>
  undo(entry: number, request: string): Promise<StockEntry>
  edit(item: string, details: ItemDetails, request: string): Promise<StockEntry>
  history(filter: HistoryFilter, page: number, scope: 'all' | 'own'): Promise<StockEntry[]>
  staff(): Promise<Profile[]>
  changeCode(code: string): Promise<void>
  setStaffActive(id: string, active: boolean): Promise<void>
  resetPassword(id: string, password: string): Promise<void>
  importStock(rows: StockInput[], request: string): Promise<number>
}

export function buildApi(url: string, key: string): StockApi {
  const supabase = createClient(url, key, { auth: { detectSessionInUrl: false } })
  const profileFields = 'id,name,phone,role,active'
  const itemFields = 'id,box_id,name,compatible_models,quantity'
  const logFields = 'id,item_id,user_id,action,change,old_qty,new_qty,undo_of,actor_name,model_name,box_id,created_at'

  async function invoke(name: string, body: Record<string, string>) {
    ensureOnline()
    const { error } = await supabase.functions.invoke(name, { body })
    if (error instanceof FunctionsHttpError) {
      const result = await error.context.json().catch(() => ({}))
      throw new Error(result.error ?? 'The service could not complete this request.')
    }
    if (error) throw new Error('The service could not be reached. Check your connection and try again.')
  }

  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    ensureOnline()
    const { data, error, status } = await supabase.rpc(name, args)
    if (status === 0) throw new Error('The server did not confirm the request. Reconnect and retry here.')
    if (error) throw new Error(error.message)
    return data as T
  }

  return {
    async profile() {
      const { data: { session }, error } = await supabase.auth.getSession()
      if (error) throw new Error(error.message)
      if (!session) return null
      const { data, error: readError } = await supabase.from('profiles').select(profileFields)
        .eq('id', session.user.id).maybeSingle()
      if (readError) throw new Error(readError.message)
      return data
    },
    async signIn(credentials) {
      ensureOnline()
      const { error } = await supabase.auth.signInWithPassword({
        email: `${credentials.phone}@smw.local`, password: credentials.password,
      })
      if (error) throw new Error(error.message)
    },
    register: (registration) => invoke('register-staff', registration),
    async signOut() {
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw new Error(error.message)
    },
    onSessionChange(refresh) {
      const { data } = supabase.auth.onAuthStateChange(() => window.setTimeout(refresh, 0))
      return () => data.subscription.unsubscribe()
    },
    subscribe(profile, refresh) {
      const channel = supabase.channel(`shop-inventory-${requestId()}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items' }, refresh)
      if (profile.role === 'owner') {
        channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'stock_log' }, refresh)
      }
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') refresh()
      })
      return () => { void supabase.removeChannel(channel) }
    },
    async inventory() {
      const batchSize = 500
      const itemPage = () => supabase.from('items').select(itemFields).order('id').limit(batchSize)
      const [boxes, firstPage] = await Promise.all([
        supabase.from('boxes').select('id,number,name').order('number'),
        itemPage(),
      ])
      if (boxes.error) throw new Error(boxes.error.message)
      if (!boxes.data.length) throw new Error('Your account no longer has access to stock.')

      const items: Item[] = []
      let page = firstPage
      while (true) {
        if (page.error) throw new Error(page.error.message)
        items.push(...page.data)
        if (page.data.length < batchSize) break
        page = await itemPage().gt('id', items[items.length - 1].id)
      }
      return { boxes: boxes.data, items }
    },
    add: (input, request) => rpc('add_stock', {
      p_box: input.box_id, p_name: input.name, p_models: input.compatible_models, p_quantity: input.quantity, p_request: request,
    }),
    change: (item, change, request) => rpc('change_stock', { p_item: item, p_change: change, p_request: request }),
    undo: (entry, request) => rpc('undo_stock', { p_log: entry, p_request: request }),
    edit: (item, details, request) => rpc('edit_item', {
      p_item: item, p_name: details.name, p_models: details.compatible_models, p_request: request,
    }),
    async history(filter, page, scope) {
      const start = filter.date ? new Date(`${filter.date}T00:00:00+05:30`) : null
      const end = start ? new Date(start.getTime() + 86_400_000) : null
      if (scope === 'own') {
        return rpc('my_stock_changes', {
          p_start: start?.toISOString() ?? null, p_end: end?.toISOString() ?? null, p_offset: page * historyPageSize,
        })
      }
      let query = supabase.from('stock_log').select(logFields)
        .order('created_at', { ascending: false }).order('id', { ascending: false })
        .range(page * historyPageSize, (page + 1) * historyPageSize - 1)
      if (filter.user) query = query.eq('user_id', filter.user)
      if (start && end) {
        query = query.gte('created_at', start.toISOString()).lt('created_at', end.toISOString())
      }
      const { data, error } = await query
      if (error) throw new Error(error.message)
      const originals = data.filter((entry) => entry.action !== 'undo').map((entry) => entry.id)
      if (!originals.length) return data
      const { data: undos, error: undoError } = await supabase.from('stock_log').select('undo_of').in('undo_of', originals)
      if (undoError) throw new Error(undoError.message)
      const undone = new Set(undos.map((entry) => entry.undo_of))
      return data.map((entry) => ({ ...entry, undone: undone.has(entry.id) }))
    },
    async staff() {
      const { data, error } = await supabase.from('profiles').select(profileFields).order('name')
      if (error) throw new Error(error.message)
      return data
    },
    changeCode: (code) => rpc('change_registration_code', { p_code: code }),
    setStaffActive: (id, active) => rpc('set_staff_active', { p_target: id, p_active: active }),
    resetPassword: (id, password) => invoke('reset-staff-password', { target: id, password }),
    importStock: (rows, request) => rpc('import_stock', { p_rows: rows, p_request: request }),
  }
}
