import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { errorMessage, getMe, login, register, type User } from './api'

type Props = { mode: 'masuk' | 'daftar'; onLogin: (user: User) => void }

export default function AuthForm({ mode, onLogin }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)

  const isRegister = mode === 'daftar'
  const title = isRegister ? 'Daftar' : 'Masuk'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    try {
      if (isRegister) await register(email, password)
      await login(email, password)
      const user = await getMe()
      if (!user) throw new Error('no session after login')
      onLogin(user)
    } catch (error) {
      setError(errorMessage(error))
      setPending(false)
    }
  }

  return (
    <main className="auth">
      <h1>{title}</h1>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            aria-describedby={isRegister ? 'password-hint' : undefined}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {isRegister && (
            <p id="password-hint" className="hint">
              Minimal 8 karakter
            </p>
          )}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="button-primary" type="submit" disabled={pending}>
          {title}
        </button>
      </form>
      <p className="auth-switch">
        {isRegister ? 'Sudah punya akun? ' : 'Belum punya akun? '}
        <Link to={isRegister ? '/masuk' : '/daftar'}>{isRegister ? 'Masuk' : 'Daftar'}</Link>
      </p>
    </main>
  )
}
