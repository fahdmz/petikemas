import { useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation } from 'react-router'
import { getMe, SERVER_ERROR, type User } from './api'
import AuthForm from './AuthForm'
import HalamanDepan from './HalamanDepan'
import LoggedIn from './LoggedIn'

const PRIVATE_PATHS = ['/aplikasi', '/saldo', '/ai']

const TITLES: Record<string, string> = {
  '/masuk': 'Masuk',
  '/daftar': 'Daftar',
  '/aplikasi': 'Aplikasi',
  '/saldo': 'Saldo',
  '/ai': 'AI',
}

type Session =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; user: User | null }

export default function App() {
  const [session, setSession] = useState<Session>({ status: 'loading' })
  const { pathname } = useLocation()
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/'

  useEffect(() => {
    const name = TITLES[path]
    document.title = name ? `${name} - PetiKemas` : 'PetiKemas'
  }, [path])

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
          {session.status === 'ready' && path === '/' && (
            <Link className="header-link" to="/masuk">
              Masuk
            </Link>
          )}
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
          <Route path="/" element={<HalamanDepan />} />
          <Route path="/masuk" element={<AuthForm key="masuk" mode="masuk" onLogin={setUser} />} />
          <Route path="/daftar" element={<AuthForm key="daftar" mode="daftar" onLogin={setUser} />} />
          {PRIVATE_PATHS.map((path) => (
            <Route key={path} path={path} element={<Navigate to="/masuk" replace />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      )}
    </>
  )
}
