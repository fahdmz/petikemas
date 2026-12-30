import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router'
import { getMe, SERVER_ERROR, type User } from './api'
import AuthForm from './AuthForm'
import LoggedIn from './LoggedIn'

type Session =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; user: User | null }

export default function App() {
  const [session, setSession] = useState<Session>({ status: 'loading' })

  useEffect(() => {
    let ignore = false
    getMe().then(
      (user) => {
        if (!ignore) setSession({ status: 'ready', user })
      },
      () => {
        if (!ignore) setSession({ status: 'error' })
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  function setUser(user: User | null) {
    setSession({ status: 'ready', user })
  }

  if (session.status === 'ready' && session.user) {
    return <LoggedIn user={session.user} onLogout={() => setUser(null)} />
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
            {SERVER_ERROR}
          </p>
        </main>
      )}
      {session.status === 'ready' && (
        <Routes>
          <Route path="/" element={<Navigate to="/masuk" replace />} />
          <Route path="/masuk" element={<AuthForm key="masuk" mode="masuk" onLogin={setUser} />} />
          <Route path="/daftar" element={<AuthForm key="daftar" mode="daftar" onLogin={setUser} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </>
  )
}
