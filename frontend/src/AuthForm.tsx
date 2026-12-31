import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import CodeForm from './CodeForm'
import { errorMessage, getMe, login, register, type User } from './api'

type Props = { mode: 'masuk' | 'daftar'; onLogin: (user: User) => void }

export default function AuthForm({ mode, onLogin }: Props) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [signupId, setSignupId] = useState('')

  const isRegister = mode === 'daftar'
  const title = isRegister ? 'Daftar' : 'Masuk'

  async function finish() {
    const user = await getMe()
    if (!user) throw new Error('no session after login')
    onLogin(user)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending(true)
    try {
      if (isRegister) {
        setSignupId(await register(email, password))
        setPending(false)
      } else {
        await login(email, password)
        await finish()
      }
    } catch (error) {
      setError(errorMessage(error))
      setPending(false)
    }
  }

  if (signupId) {
    return (
      <CodeForm
        email={email.trim()}
        signupId={signupId}
        onResend={async () => setSignupId(await register(email, password))}
        onBack={() => setSignupId('')}
        onVerified={finish}
      />
    )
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
          {isRegister && (
            <p className="hint">Kami kirim kode ke email ini untuk memastikan ini milik kamu.</p>
          )}
        </div>
        <div className="field">
          <div className="field-head">
            <label htmlFor="password">Password</label>
            <button className="button-text" type="button" onClick={() => setVisible(!visible)}>
              {visible ? 'Sembunyikan' : 'Tampilkan'}
            </button>
          </div>
          <input
            id="password"
            name="password"
            type={visible ? 'text' : 'password'}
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
          {isRegister ? 'Kirim kode' : title}
        </button>
      </form>
      <p className="auth-switch">
        {isRegister ? 'Sudah punya akun? ' : 'Belum punya akun? '}
        <Link to={isRegister ? '/masuk' : '/daftar'}>{isRegister ? 'Masuk' : 'Daftar'}</Link>
      </p>
    </main>
  )
}
