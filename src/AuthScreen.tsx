import { useState } from 'react'
import type { FormEvent } from 'react'
import type { StockApi } from './api'
import { errorText, passwordIsValid } from './models'
import { ErrorLine, Icon, Logo, PasswordField } from './ui'

export function AuthScreen({ api, demo, onLogin, sessionError }: {
  api: StockApi; demo: boolean; onLogin: () => Promise<void>; sessionError: string
}) {
  const [register, setRegister] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function login(sample?: string) {
    setBusy(true)
    setError('')
    try {
      const credentials = { phone: sample ?? phone.trim(), password }
      if (register) {
        if (!passwordIsValid(password)) throw new Error('Use at least 8 characters and at most 72 bytes for the password.')
        await api.register({ ...credentials, name: name.trim(), code: code.trim() })
        setRegister(false)
      }
      await api.signIn(credentials)
      await onLogin()
    } catch (failure) {
      setError(errorText(failure))
    } finally {
      setBusy(false)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void login()
  }

  return (
    <div className="auth-shell">
      <header className="auth-brand-bar"><div className="site-width"><Logo /></div></header>
      <main className="site-width auth-main">
        <div className="auth-card">
          <div className="auth-heading">
            <h1>{register ? 'Create a staff account' : 'Sign in to stock'}</h1>
            <p className="muted">{register ? 'Get the registration code from the shop owner.' : 'Use your shop account to check and update cover stock.'}</p>
          </div>
          <ErrorLine message={error || sessionError} />
          {demo ? <div className="form-stack">
            <p className="field-note">Sample data · Changes are saved in this browser.</p>
            <button className="button primary" disabled={busy} onClick={() => void login('0000000000')}>Continue as sample owner</button>
            <button className="button secondary" disabled={busy} onClick={() => void login('0000000001')}>Continue as sample staff</button>
          </div> :
            <>
              <form className="form-stack" onSubmit={submit}>
                {register && <label>Your name<input autoComplete="name" placeholder="Enter your name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} required disabled={busy} /></label>}
                <label>Phone number
                  <input type="tel" inputMode="numeric" autoComplete="username" pattern="[0-9]{10}" maxLength={10}
                    placeholder="10 digits" value={phone} onChange={(event) => setPhone(event.target.value)} required disabled={busy} />
                </label>
                <PasswordField key={register ? 'register' : 'sign-in'} autoComplete={register ? 'new-password' : 'current-password'}
                  minLength={register ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required disabled={busy} />
                {register && <label>Registration code
                  <input type="password" autoComplete="off" value={code} onChange={(event) => setCode(event.target.value)} maxLength={64} required disabled={busy} />
                </label>}
                <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
              </form>
              <div className="auth-footer">
                <button type="button" className={register ? 'text-button auth-switch back' : 'text-button auth-switch'}
                  disabled={busy} onClick={() => { setRegister(!register); setError('') }}>
                  {register && <Icon name="arrow_back" />}
                  {register ? 'Back to sign in' : 'Register as staff'}
                  {!register && <Icon name="arrow_forward" />}
                </button>
                {!register && <p className="field-note">Forgot your password? Ask the shop owner to reset it.</p>}
              </div>
            </>}
        </div>
      </main>
    </div>
  )
}
