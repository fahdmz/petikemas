import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ApiError, codeErrorMessage, errorMessage, verifySignup } from './api'
import { clock, useSecondsUntil } from './waktu'

type Props = {
  email: string
  signupId: string
  onResend: () => Promise<void>
  onBack: () => void
  onVerified: () => Promise<void>
}

const CODE_LENGTH = 6
const RESEND_WAIT = 60 * 1000

export default function CodeForm({ email, signupId, onResend, onBack, onVerified }: Props) {
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [resent, setResent] = useState(false)
  const [resendAt, setResendAt] = useState(() => Date.now() + RESEND_WAIT)
  const wait = useSecondsUntil(resendAt)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    input.current?.focus()
  }, [])

  async function verify(value: string) {
    setError('')
    setPending(true)
    try {
      await verifySignup(signupId, value)
      await onVerified()
    } catch (error) {
      setError(codeErrorMessage(error))
      setCode('')
      setPending(false)
      input.current?.focus()
    }
  }

  function handleChange(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, CODE_LENGTH)
    setCode(digits)
    if (digits.length === CODE_LENGTH && !pending) verify(digits)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (code.length === CODE_LENGTH && !pending) verify(code)
  }

  async function handleResend() {
    setError('')
    setResent(false)
    setPending(true)
    try {
      await onResend()
      setCode('')
      setResent(true)
      setResendAt(Date.now() + RESEND_WAIT)
    } catch (error) {
      setError(errorMessage(error))
      if (error instanceof ApiError && error.status === 429) setResendAt(Date.now() + RESEND_WAIT)
    }
    setPending(false)
    input.current?.focus()
  }

  return (
    <main className="auth step">
      <h1>Cek email kamu</h1>
      <p className="code-intro">
        Kode 6 angka sudah dikirim ke <strong>{email}</strong>. Kodenya berlaku 10 menit.
      </p>
      <form className="form" onSubmit={handleSubmit} noValidate>
        <div className="field">
          <label htmlFor="code">Kode</label>
          <input
            ref={input}
            id="code"
            className="code-input"
            inputMode="numeric"
            autoComplete="one-time-code"
            value={code}
            readOnly={pending}
            onChange={(event) => handleChange(event.target.value)}
          />
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {resent && !error && (
          <p className="hint" role="status">
            Kode baru sudah dikirim.
          </p>
        )}
        <button
          className="button-primary"
          type="submit"
          disabled={pending || code.length < CODE_LENGTH}
        >
          Selesaikan pendaftaran
        </button>
      </form>
      <div className="code-actions">
        <button
          className="button-text"
          type="button"
          disabled={pending || wait > 0}
          onClick={handleResend}
        >
          {wait > 0 ? `Kirim ulang dalam ${clock(wait)}` : 'Kirim ulang kode'}
        </button>
        <button className="button-text" type="button" disabled={pending} onClick={onBack}>
          Ganti email
        </button>
      </div>
    </main>
  )
}
