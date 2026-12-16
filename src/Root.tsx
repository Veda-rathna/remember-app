import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import App, { Splash } from './App'
import { api, type User } from './lib/sync'
import { clearCache } from './lib/store'
import { lostChangesBody } from './lib/offline'
import { clearQueued } from './lib/outbox'
import { PENDING_URL_KEY } from './lib/urlActions'
import { ask } from './ui'

const Login = lazy(() => import('./pages/Login'))

const USER_KEY = 'remember.user'
const savedUser = (): User | null => { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null') } catch { return null } }

/** Decides between the login page and the app. Offline, a user who signed in before goes straight in. */
export default function Root() {
  const [user, setUser] = useState<User | null | undefined>(savedUser() ?? undefined)
  const [error, setError] = useState('')

  const check = useCallback(() => {
    setError('')
    api.me().then(({ user }) => { localStorage.setItem(USER_KEY, JSON.stringify(user)); setUser(user) }).catch((e) => {
      if (e.status === 401) { localStorage.removeItem(USER_KEY); setUser(null) }
      else if (!savedUser()) setError(e.status === 0 ? 'No internet connection. Connect and try again.' : e.message)
    })
  }, [])
  useEffect(check, [check])

  const signedIn = (u: User) => { localStorage.setItem(USER_KEY, JSON.stringify(u)); setUser(u) }
  const onSignedOut = useCallback(() => { localStorage.removeItem(USER_KEY); setUser(null) }, [])
  const signOut = useCallback(async (flush: () => Promise<boolean>, pending = 0) => {
    const saved = await flush().catch(() => false)
    if (!saved && !(await ask({ title: 'Sign out and lose unsaved changes?', body: lostChangesBody(pending), ok: 'Sign out anyway', cancel: 'Stay signed in', danger: true }))) return
    await api.logout().catch(() => {})
    if (user) { clearCache(user.id); void clearQueued(user.id) }
    onSignedOut()
  }, [user, onSignedOut])

  if (user === undefined) return <Splash error={error} onRetry={check} />
  if (user === null && location.search) { try { sessionStorage.setItem(PENDING_URL_KEY, location.search) } catch { /* ignore */ } }
  if (user === null) return <Suspense fallback={<Splash />}><Login onSignedIn={signedIn} /></Suspense>
  return <App key={user.id} user={user} onSignedOut={onSignedOut} signOut={signOut} />
}
