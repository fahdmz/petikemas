import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import { errorMessage, getMe, type User } from './api'
import Aplikasi from './Aplikasi'
import AuthForm from './AuthForm'

type Session =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; user: User | null }

export default function App() {
  const [session, setSession] = useState<Session>({ status: 'loading' })

  useEffect(() => {
    let ignore = false
    getMe().then(
      (user) => {
        if (!ignore) setSession({ status: 'ready', user })
      },
      (error) => {
        if (!ignore) setSession({ status: 'error', message: errorMessage(error) })
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  function setUser(user: User | null) {
    setSession({ status: 'ready', user })
  }

  return (
    <>
      <header className="header">
        <div className="header-inner">
          <Link className="brand" to="/">
            <img src="/petikemas-icon.svg" alt="" width="34" height="28" />
            PetiKemas
          </Link>
        </div>
      </header>
      {session.status === 'error' && (
        <main className="page">
          <p className="error" role="alert">
            {session.message}
          </p>
        </main>
      )}
      {session.status === 'ready' && <Pages user={session.user} setUser={setUser} />}
    </>
  )
}

type PagesProps = { user: User | null; setUser: (user: User | null) => void }

function Pages({ user, setUser }: PagesProps) {
  const toApp = <Navigate to="/aplikasi" replace />
  const toLogin = <Navigate to="/masuk" replace />

  return (
    <Routes>
      <Route path="/" element={toLogin} />
      <Route
        path="/masuk"
        element={user ? toApp : <AuthForm key="masuk" mode="masuk" onLogin={setUser} />}
      />
      <Route
        path="/daftar"
        element={user ? toApp : <AuthForm key="daftar" mode="daftar" onLogin={setUser} />}
      />
      <Route
        path="/aplikasi"
        element={user ? <Aplikasi user={user} onLogout={() => setUser(null)} /> : toLogin}
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
