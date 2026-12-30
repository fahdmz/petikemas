import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  ApiError,
  createTopup,
  getCatalog,
  getLedger,
  getTopup,
  SERVER_ERROR,
  type CatalogApp,
  type LedgerEntry,
  type Topup,
} from './api'
import { rupiah } from './rupiah'

type Props = {
  balance: number | null
  balanceError: boolean
  refreshBalance: () => Promise<number | null>
}

type Notice = { kind: Topup['status'] | 'late' | 'error'; amount: number }

const PRESETS = [50000, 100000, 250000]
const MIN = 10000
const MAX = 1000000
const STORAGE_KEY = 'topup'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const MESSAGES = {
  pending: 'Menunggu pembayaran masuk.',
  late: 'Pembayaran belum masuk. Kalau kamu sudah bayar, muat ulang halaman ini.',
  failed: 'Pembayaran gagal. Saldo kamu tidak berubah.',
  expired: 'Waktu pembayaran habis. Saldo kamu tidak berubah.',
  error: SERVER_ERROR,
}

function storedTopup() {
  try {
    return sessionStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function storeTopup(id: string | null) {
  try {
    if (id) sessionStorage.setItem(STORAGE_KEY, id)
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    return
  }
}

function time(value: string) {
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${pad(date.getHours())}.${pad(date.getMinutes())}`
}

export default function Saldo({ balance, balanceError, refreshBalance }: Props) {
  const [amount, setAmount] = useState(PRESETS[0])
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [check, setCheck] = useState(0)
  const [ledger, setLedger] = useState<LedgerEntry[] | null>(null)
  const [ledgerError, setLedgerError] = useState(false)
  const [apps, setApps] = useState<CatalogApp[] | null>(null)
  const [appsError, setAppsError] = useState(false)
  const latest = useRef(0)
  const navigate = useNavigate()

  const loadLedger = useCallback(async () => {
    const seq = ++latest.current
    try {
      const list = await getLedger()
      if (seq === latest.current) {
        setLedger(list)
        setLedgerError(false)
      }
    } catch {
      if (seq === latest.current) setLedgerError(true)
    }
  }, [])

  useEffect(() => {
    refreshBalance()
    loadLedger()
  }, [refreshBalance, loadLedger])

  useEffect(() => {
    let ignore = false
    getCatalog().then(
      (list) => {
        if (!ignore) setApps(list)
      },
      () => {
        if (!ignore) setAppsError(true)
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('topup') ?? storedTopup()
    if (!id) return
    let stopped = false
    let timer = 0
    const deadline = Date.now() + 2 * 60 * 1000

    const finish = () => {
      if (storedTopup() === id) storeTopup(null)
      navigate('/saldo', { replace: true })
    }

    const poll = async () => {
      let pending = true
      try {
        const topup = await getTopup(id)
        if (stopped) return
        setNotice({ kind: topup.status, amount: topup.amount })
        if (topup.status !== 'pending') {
          finish()
          if (topup.status === 'paid') {
            refreshBalance()
            loadLedger()
          }
          return
        }
      } catch (error) {
        if (stopped) return
        if (error instanceof ApiError && error.status === 404) {
          setNotice(null)
          finish()
          return
        }
        pending = false
        setNotice({ kind: 'error', amount: 0 })
      }
      if (Date.now() < deadline) timer = window.setTimeout(poll, 3000)
      else if (pending) setNotice({ kind: 'late', amount: 0 })
    }

    poll()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [check, navigate, refreshBalance, loadLedger])

  useEffect(() => {
    function handleShow(event: PageTransitionEvent) {
      if (!event.persisted) return
      setSending(false)
      setCheck((value) => value + 1)
    }
    window.addEventListener('pageshow', handleShow)
    return () => window.removeEventListener('pageshow', handleShow)
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSending(true)
    setSendError(false)
    try {
      const topup = await createTopup(amount)
      storeTopup(topup.id)
      navigate('/saldo', { replace: true })
      window.location.assign(topup.payment_link_url)
    } catch {
      setSendError(true)
      setSending(false)
    }
  }

  const appName = (id: string) => apps?.find((item) => item.id === id)?.name ?? id

  function describe(entry: LedgerEntry) {
    const at = time(entry.created_at)
    switch (entry.kind) {
      case 'topup':
        return { title: 'Top up', detail: `${at}, QRIS` }
      case 'deploy':
        return { title: appName(entry.detail), detail: `${at}, deploy 30 hari` }
      case 'refund':
        return { title: appName(entry.detail), detail: `${at}, deploy gagal, saldo kembali` }
      case 'ai':
        return { title: 'AI', detail: `${at}, ${(entry.tokens ?? 0).toLocaleString('id-ID')} token` }
    }
  }

  const ready = ledger !== null && (apps !== null || appsError)

  return (
    <main className="app-page">
      <h1>Saldo</h1>

      {notice?.kind === 'paid' && (
        <div className="box notice" role="status">
          <p className="box-title">Pembayaran diterima</p>
          <p>Saldo kamu bertambah {rupiah(notice.amount)}.</p>
        </div>
      )}
      {notice && notice.kind !== 'paid' && (
        <p className={notice.kind === 'error' ? 'error notice' : 'muted notice'} role="status">
          {MESSAGES[notice.kind]}
        </p>
      )}

      <div className="saldo">
        <section>
          <p className="muted balance-label">Saldo sekarang</p>
          {balanceError ? (
            <p className="error balance-error" role="alert">
              {SERVER_ERROR}
            </p>
          ) : (
            <p className="balance">{balance === null ? '\u00a0' : rupiah(balance)}</p>
          )}

          <h2>Top up</h2>
          <form className="topup" onSubmit={handleSubmit}>
            <div className="presets" role="group" aria-label="Pilih jumlah">
              {PRESETS.map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={amount === value}
                  onClick={() => setAmount(value)}
                >
                  {rupiah(value)}
                </button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="jumlah">Atau ketik jumlah</label>
              <input
                id="jumlah"
                inputMode="numeric"
                autoComplete="off"
                aria-describedby="batas"
                value={amount ? rupiah(amount) : ''}
                onChange={(event) =>
                  setAmount(Number(event.target.value.replace(/\D/g, '').slice(0, 9)))
                }
              />
              <p id="batas" className="hint">
                {rupiah(MIN)} sampai {rupiah(MAX)}
              </p>
            </div>
            <button
              className="button-primary"
              type="submit"
              disabled={sending || amount < MIN || amount > MAX}
            >
              Lanjut ke pembayaran
            </button>
            <p className="note">Pembayaran QRIS dibuka di halaman Sumopod.</p>
            {sendError && (
              <p className="error" role="alert">
                Halaman pembayaran belum bisa dibuka. Coba lagi sebentar lagi.
              </p>
            )}
          </form>
        </section>

        <section className="history">
          <h2>Riwayat</h2>
          {ready && ledger.length > 0 && (
            <table className="list">
              <tbody>
                {ledger.map((entry, index) => {
                  const { title, detail } = describe(entry)
                  return (
                    <tr key={index}>
                      <th scope="row">
                        {title}
                        <span className="detail">{detail}</span>
                      </th>
                      <td>
                        {entry.amount < 0 ? '-' : '+'}
                        {rupiah(Math.abs(entry.amount))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          {ready && ledger.length === 0 && <p className="muted">Belum ada riwayat.</p>}
          {(ledgerError || appsError) && (
            <p className="error spaced" role="alert">
              {SERVER_ERROR}
            </p>
          )}
        </section>
      </div>
    </main>
  )
}
