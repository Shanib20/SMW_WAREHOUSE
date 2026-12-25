import { lazy, StrictMode, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { buildApi } from './api'
import type { StockApi } from './api'
import { AuthScreen } from './AuthScreen'
import { BoxScreen, Inventory } from './Inventory'
import { count, errorText } from './models'
import type { Box, Item, Profile, StockEntry } from './models'
import { StockDialog } from './StockDialog'
import type { StockIntent } from './StockDialog'
import { ErrorLine, Icon, Logo } from './ui'
import './styles.css'

const History = lazy(() => import('./History').then((module) => ({ default: module.History })))
const Manage = lazy(() => import('./Manage').then((module) => ({ default: module.Manage })))

const demoMode = import.meta.env.DEV && import.meta.env.MODE === 'demo'
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const api = demoMode ? (await import('./demo')).demoApi : url && key ? buildApi(url, key) : null

function Shop({ api, profile, online, logout }: {
  api: StockApi; profile: Profile; online: boolean; logout: () => void
}) {
  const [route, setRoute] = useState(location.hash.slice(1) || 'stock')
  const [inventory, setInventory] = useState<{ boxes: Box[]; items: Item[] }>({ boxes: [], items: [] })
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [intent, setIntent] = useState<StockIntent>()
  const [notice, setNotice] = useState<{ message: string; entry?: StockEntry }>()
  const refreshTimer = useRef<number | undefined>(undefined)
  const owner = profile.role === 'owner'
  const ownerRoute = route === 'history' || route === 'manage'
  const visibleRoute = !owner && ownerRoute ? 'stock' : route
  const box = inventory.boxes.find((candidate) => visibleRoute === `box-${candidate.id}`)

  const refresh = useCallback(() => {
    clearTimeout(refreshTimer.current)
    refreshTimer.current = window.setTimeout(() => setVersion((number) => number + 1), 100)
  }, [])

  useEffect(() => {
    function changeRoute() {
      setRoute(location.hash.slice(1) || 'stock')
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('hashchange', changeRoute)
    return () => window.removeEventListener('hashchange', changeRoute)
  }, [])

  useEffect(() => {
    const unsubscribe = api.subscribe(profile, refresh)
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 30_000)
    window.addEventListener('focus', refresh)
    return () => {
      unsubscribe()
      clearInterval(timer)
      clearTimeout(refreshTimer.current)
      window.removeEventListener('focus', refresh)
    }
  }, [api, profile, refresh])

  useEffect(() => {
    if (!online) return
    let current = true
    void api.inventory().then((data) => {
      if (current) { setInventory(data); setError('') }
    }).catch((failure: unknown) => {
      if (current) setError(errorText(failure))
    }).finally(() => {
      if (current) setLoading(false)
    })
    return () => { current = false }
  }, [api, version, online])

  function complete(entry: StockEntry) {
    setIntent(undefined)
    const message = entry.action === 'undo' ? `Undone · ${entry.model_name}` :
      entry.action === 'edit' ? `Updated ${entry.model_name}` : `${entry.model_name} · ${count(entry.new_qty)} left`
    setNotice({ message, entry: entry.action === 'undo' ? undefined : entry })
    refresh()
  }

  return <>
    <header className="topbar">
      <div className="site-width topbar-inner">
        <Logo />
        <button type="button" className="text-button logout" onClick={logout}>
          <Icon name="logout" /> Log out
        </button>
      </div>
      <div className="identity-bar">
        <div className="site-width identity-inner">
          <span className="account-name"><Icon name="person" /><span className="profile-name">{profile.name}</span></span>
          <span className={owner ? 'role-tag owner' : 'role-tag'}>{owner ? 'Owner' : 'Staff'}</span>
        </div>
      </div>
      <div className="nav-bar">
        <div className="site-width nav-row">
          <nav aria-label="Shop">
            <a href="#stock" aria-current={visibleRoute === 'stock' || visibleRoute.startsWith('box-') ? 'page' : undefined}>Stock</a>
            {owner ? <>
              <a href="#history" aria-current={visibleRoute === 'history' ? 'page' : undefined}>History</a>
              <a href="#manage" aria-current={visibleRoute === 'manage' ? 'page' : undefined}>Manage</a>
            </> : <a href="#changes" aria-current={visibleRoute === 'changes' ? 'page' : undefined}>My changes</a>}
          </nav>
          {demoMode && <span className="demo-label">Sample data</span>}
        </div>
      </div>
    </header>
    <main className="site-width page">
      {!online && <div className="offline" role="status">You’re offline. Stock changes are paused until you reconnect.</div>}
      {error && <div className="load-error"><ErrorLine message={error} /><button className="text-button" onClick={refresh}>Retry</button></div>}
      <Suspense fallback={<p className="empty-panel" role="status">Loading view…</p>}>
        {visibleRoute === 'history' || (!owner && visibleRoute === 'changes') ? (
          <History api={api} boxes={inventory.boxes} owner={owner} refresh={version} online={online} undo={(entry) => setIntent({ kind: 'undo', entry })} />
        ) : visibleRoute === 'manage' ? (
          <Manage api={api} demo={demoMode} boxes={inventory.boxes} items={inventory.items} online={online}
            edit={(item) => setIntent({ kind: 'edit', item })} updated={(message) => { setNotice({ message }); refresh() }} />
        ) : loading ? <p className="empty-panel" role="status">Loading stock…</p> : box ? (
          <BoxScreen box={box} {...inventory} online={online} act={setIntent} />
        ) : <Inventory {...inventory} online={online && !!inventory.boxes.length} act={setIntent} />}
      </Suspense>
    </main>
    {notice && <div className="toast">
      <span role="status">{notice.message}</span>
      {notice.entry && <button className="text-button" disabled={!online}
        onClick={() => notice.entry && setIntent({ kind: 'undo', entry: notice.entry })}>Undo</button>}
      <button className="icon-button" aria-label="Dismiss message" onClick={() => setNotice(undefined)}><Icon name="close" /></button>
    </div>}
    {intent && <StockDialog intent={intent} api={api} {...inventory} close={() => setIntent(undefined)} complete={complete} />}
  </>
}

function ConnectedApp({ api }: { api: StockApi }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [online, setOnline] = useState(navigator.onLine)
  const sequence = useRef(0)
  const hadSession = useRef(false)

  const checkProfile = useCallback(async () => {
    const request = ++sequence.current
    try {
      const person = await api.profile()
      if (request !== sequence.current) return
      if (!person && hadSession.current) setError('Your shop session ended. Sign in again or ask the owner to check your access.')
      if (person) {
        hadSession.current = true
        setError('')
      }
      setProfile((previous) => previous && person && previous.id === person.id && previous.name === person.name &&
        previous.role === person.role ? previous : person)
    } catch (failure) {
      if (request === sequence.current) setError(errorText(failure))
    } finally {
      if (request === sequence.current) setLoading(false)
    }
  }, [api])

  useEffect(() => {
    const unsubscribe = api.onSessionChange(() => void checkProfile())
    function network() {
      setOnline(navigator.onLine)
      if (navigator.onLine) void checkProfile()
    }
    const poll = () => { if (navigator.onLine && !document.hidden) void checkProfile() }
    const timer = window.setInterval(poll, 15_000)
    window.addEventListener('online', network)
    window.addEventListener('offline', network)
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', poll)
    void checkProfile()
    return () => {
      sequence.current++
      unsubscribe()
      clearInterval(timer)
      window.removeEventListener('online', network)
      window.removeEventListener('offline', network)
      window.removeEventListener('focus', poll)
      document.removeEventListener('visibilitychange', poll)
    }
  }, [api, checkProfile])

  async function verifyLogin() {
    const person = await api.profile()
    if (!person) {
      await api.signOut()
      throw new Error('This account cannot access the shop. Ask the owner to check your access.')
    }
    await checkProfile()
  }

  async function logout() {
    try {
      await api.signOut()
      hadSession.current = false
      setError('')
      setProfile(null)
      location.hash = 'stock'
    } catch (failure) {
      setError(errorText(failure))
    }
  }

  if (loading) return <main className="site-width page"><p role="status">Opening stock…</p></main>
  if (!profile) return <AuthScreen api={api} demo={demoMode} onLogin={verifyLogin} sessionError={error} />
  return <>
    {error && <div className="site-width"><ErrorLine message={error} /></div>}
    <Shop api={api} key={profile.id} profile={profile} online={online} logout={() => void logout()} />
  </>
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {api ? <ConnectedApp api={api} /> : <div className="auth-shell">
      <header className="auth-brand-bar"><div className="site-width"><Logo /></div></header>
      <main className="site-width auth-main">
        <div className="auth-card"><h1>Website setup required</h1><p>Set the Supabase URL and publishable key, or run <code>npm run demo</code> to open the sample inventory.</p></div>
      </main>
    </div>}
  </StrictMode>,
)
