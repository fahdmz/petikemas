import { useState } from 'react'
import { errorMessage, logout, type User } from './api'

type Props = { user: User; onLogout: () => void }

export default function Aplikasi({ user, onLogout }: Props) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  async function handleLogout() {
    setError('')
    setPending(true)
    try {
      await logout()
      onLogout()
    } catch (error) {
      setError(errorMessage(error))
      setPending(false)
    }
  }

  return (
    <main className="page">
      <h1>Aplikasi</h1>
      <p>{user.email}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="button-secondary" type="button" onClick={handleLogout} disabled={pending}>
        Keluar
      </button>
    </main>
  )
}
