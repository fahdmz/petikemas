import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { getBalance, logout, SERVER_ERROR, setUnauthorizedHandler, type User } from './api'
import Aplikasi from './Aplikasi'
import { rupiah } from './rupiah'
import Saldo from './Saldo'
import { useDeploy } from './useDeploy'

type Props = { user: User; onLogout: () => void }

export default function LoggedIn({ user, onLogout }: Props) {
  const [balance, setBalance] = useState<number | null>(null)
  const [balanceError, setBalanceError] = useState(false)
  const [logoutError, setLogoutError] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const latest = useRef(0)

  const refreshBalance = useCallback(async () => {
    const seq = ++latest.current
    try {
      const value = await getBalance()
      if (seq === latest.current) {
        setBalance(value)
        setBalanceError(false)
      }
      return value
    } catch {
      if (seq === latest.current) setBalanceError(true)
      return null
    }
  }, [])

  const deploy = useDeploy(refreshBalance)
  const { clearShortfall } = deploy
  const { pathname } = useLocation()

  useEffect(() => {
    if (pathname !== '/aplikasi') clearShortfall()
  }, [pathname, deploy.shortfall, clearShortfall])

  useEffect(() => {
    setUnauthorizedHandler(onLogout)
    return () => setUnauthorizedHandler(null)
  }, [onLogout])

  useEffect(() => {
    refreshBalance()
  }, [refreshBalance])

  async function handleLogout() {
    setLogoutError(false)
    setLoggingOut(true)
    try {
      await logout()
      onLogout()
    } catch {
      setLogoutError(true)
      setLoggingOut(false)
    }
  }

  return (
    <>
      <header className="header">
        <div className="header-inner header-app">
          <Link className="brand" to="/aplikasi">
            <img src="/petikemas-icon.svg" alt="" width="34" height="28" />
            PetiKemas
          </Link>
          <nav className="nav" aria-label="Utama">
            <NavLink to="/aplikasi">Aplikasi</NavLink>
            <NavLink to="/saldo">Saldo</NavLink>
            <NavLink to="/ai">AI</NavLink>
          </nav>
          <div className="account">
            {balance !== null && !balanceError && <span>{rupiah(balance)}</span>}
            <span className="email">{user.email}</span>
            <button className="button-text" type="button" onClick={handleLogout} disabled={loggingOut}>
              Keluar
            </button>
            {(balanceError || logoutError) && (
              <span className="error" role="alert">
                {SERVER_ERROR}
              </span>
            )}
          </div>
        </div>
      </header>
      <Routes>
        <Route path="/aplikasi" element={<Aplikasi deploy={deploy} refreshBalance={refreshBalance} />} />
        <Route
          path="/saldo"
          element={
            <Saldo balance={balance} balanceError={balanceError} refreshBalance={refreshBalance} />
          }
        />
        <Route path="/ai" element={<TitlePage title="AI" />} />
        <Route path="*" element={<Navigate to="/aplikasi" replace />} />
      </Routes>
    </>
  )
}

function TitlePage({ title }: { title: string }) {
  return (
    <main className="app-page">
      <h1>{title}</h1>
    </main>
  )
}
