import { useState, type FormEvent } from 'react'
import { api, type User } from '../lib/sync'
import { LineIcon } from '../ui'

export default function Login({ onSignedIn }: { onSignedIn: (u: User) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hadLocalData = !!localStorage.getItem('remember.v1')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address, like name@example.com.')
    if (mode === 'signup' && password.length < 8) return setError('Password must be at least 8 characters.')
    setBusy(true)
    try {
      const { user } = mode === 'signup' ? await api.signup(email, password, name) : await api.login(email, password)
      onSignedIn(user)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const switchTo = (m: 'login' | 'signup') => { setMode(m); setError('') }

  return (
    <main className="auth-wrap">
      <form className="auth-card" onSubmit={submit} noValidate>
        <h1 className="auth-brand"><LineIcon name="logo" size={34} /> Remember</h1>
        <p className="auth-tag">Bills, tasks, assets and money, in one place.</p>
        <div className="tabs auth-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'tab on' : 'tab'} onClick={() => switchTo('login')}>Sign in</button>
          <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'tab on' : 'tab'} onClick={() => switchTo('signup')}>Create account</button>
        </div>
        {mode === 'signup' && (
          <label className="field"><span className="field-label">Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="Optional" />
          </label>
        )}
        <label className="field"><span className="field-label">Email</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" required autoFocus />
        </label>
        <label className="field"><span className="field-label">Password</span>
          <span className="pw-row">
            <input type={show ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={mode === 'signup' ? 8 : undefined} />
            <button type="button" className="btn ghost sm" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide' : 'Show'}</button>
          </span>
          {mode === 'signup' && <span className="hint">At least 8 characters.</span>}
        </label>
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="btn primary auth-submit" disabled={busy || !email || !password}>
          {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
        </button>
        {hadLocalData && (
          <p className="hint auth-note">Data already saved in this browser will be moved into the account you sign in to, so it is safe on every device.</p>
        )}
      </form>
    </main>
  )
}
