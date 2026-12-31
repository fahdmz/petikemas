import { useEffect, useRef } from 'react'
import { SERVER_ERROR, type Topup } from './api'
import Balance from './Balance'
import { rupiah } from './rupiah'
import { clock, useSecondsUntil } from './waktu'

type Props = {
  topup: Topup
  balance: number | null
  checkFailed: boolean
  onClose: () => void
  onRetry: () => void
}

const TITLES = {
  pending: 'Menunggu pembayaran',
  paid: 'Pembayaran berhasil',
  failed: 'Pembayaran gagal',
  expired: 'Waktu pembayaran habis',
}

function TimeLeft({ expiresAt }: { expiresAt: string }) {
  const seconds = useSecondsUntil(Date.parse(expiresAt))
  return (
    <p className="time-left" role="timer">
      Sisa waktu <strong>{clock(seconds)}</strong>
    </p>
  )
}

export default function PaymentDialog({ topup, balance, checkFailed, onClose, onRetry }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { status } = topup

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="payment-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      {status === 'pending' && <div className="progress" />}
      <div key={status} className="step">
        <div role="status">
          <h2 id="payment-title">{TITLES[status]}</h2>
          <p className="balance">{rupiah(topup.amount)}</p>
          {status === 'pending' && (
            <p className="muted">
              Selesaikan pembayaran di tab Sumopod. Popup ini berubah sendiri setelah pembayaran
              masuk.
            </p>
          )}
          {status === 'paid' && (
            <p className="muted">
              Sudah masuk ke saldo kamu.
              {balance !== null && (
                <>
                  {' '}
                  Saldo sekarang{' '}
                  <strong>
                    <Balance amount={balance} />
                  </strong>
                  .
                </>
              )}
            </p>
          )}
          {(status === 'failed' || status === 'expired') && (
            <p className="muted">Saldo kamu tidak berubah.</p>
          )}
        </div>
        {status === 'pending' && <TimeLeft expiresAt={topup.expires_at} />}
        {status === 'pending' && checkFailed && (
          <p className="error spaced" role="alert">
            {SERVER_ERROR}
          </p>
        )}
        <div className="dialog-actions">
          {status === 'pending' && (
            <>
              <a
                className="button-primary button-inline"
                href={topup.payment_link_url}
                target="_blank"
                rel="noopener noreferrer"
              >
                Buka halaman pembayaran
              </a>
              <button className="button-secondary" type="button" onClick={onClose}>
                Tutup
              </button>
            </>
          )}
          {status === 'paid' && (
            <button className="button-primary" type="button" onClick={onClose}>
              Selesai
            </button>
          )}
          {(status === 'failed' || status === 'expired') && (
            <>
              <button className="button-primary button-inline" type="button" onClick={onRetry}>
                Coba lagi
              </button>
              <button className="button-secondary" type="button" onClick={onClose}>
                Tutup
              </button>
            </>
          )}
        </div>
      </div>
    </dialog>
  )
}
