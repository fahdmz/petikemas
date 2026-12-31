import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  ApiError,
  createTopup,
  getCatalog,
  getLedger,
  getTopup,
  getTopups,
  SERVER_ERROR,
  TOO_MANY,
  type CatalogApp,
  type LedgerEntry,
  type Topup,
} from './api'
import Balance from './Balance'
import { useFresh } from './motion'
import PaymentDialog from './PaymentDialog'
import { rupiah } from './rupiah'
import { time } from './waktu'

type Props = {
  balance: number | null
  balanceError: boolean
  refreshBalance: () => Promise<number | null>
}

const PRESETS = [50000, 100000, 250000]
const MIN = 10000
const MAX = 1000000
const STORAGE_KEY = 'topup'
const STATUS = { pending: 'Menunggu', paid: 'Berhasil', failed: 'Gagal', expired: 'Kedaluwarsa' }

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

function openTab() {
  const tab = window.open('', '_blank')
  if (tab) {
    tab.opener = null
    tab.document.title = 'Membuka pembayaran'
    tab.document.body.textContent = 'Membuka halaman pembayaran...'
  }
  return tab
}

const ledgerKey = (entry: LedgerEntry) => `${entry.kind}:${entry.created_at}`

export default function Saldo({ balance, balanceError, refreshBalance }: Props) {
  const [amount, setAmount] = useState(PRESETS[0])
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const [watching, setWatching] = useState(
    () => new URLSearchParams(window.location.search).get('topup') ?? storedTopup(),
  )
  const [popup, setPopup] = useState<Topup | null>(null)
  const [checkFailed, setCheckFailed] = useState(false)
  const [view, setView] = useState<'saldo' | 'pembayaran'>('saldo')
  const [ledger, setLedger] = useState<LedgerEntry[] | null>(null)
  const [ledgerError, setLedgerError] = useState(false)
  const [topups, setTopups] = useState<Topup[] | null>(null)
  const [topupsError, setTopupsError] = useState(false)
  const [apps, setApps] = useState<CatalogApp[] | null>(null)
  const [appsError, setAppsError] = useState(false)
  const latest = useRef(0)
  const showPending = useRef(true)
  const navigate = useNavigate()
  const freshEntries = useFresh(ledger && ledger.map(ledgerKey))
  const freshTopups = useFresh(topups && topups.map((item) => `${item.id}:${item.status}`))

  const loadHistory = useCallback(async () => {
    const seq = ++latest.current
    const [entries, payments] = await Promise.allSettled([getLedger(), getTopups()])
    if (seq !== latest.current) return
    setLedgerError(entries.status === 'rejected')
    if (entries.status === 'fulfilled') setLedger(entries.value)
    setTopupsError(payments.status === 'rejected')
    if (payments.status === 'fulfilled') setTopups(payments.value)
  }, [])

  useEffect(() => {
    refreshBalance()
    loadHistory()
  }, [refreshBalance, loadHistory])

  useEffect(() => {
    let ignore = false
    getCatalog().then(
      ({ apps }) => {
        if (!ignore) setApps(apps)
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
    if (!watching) return
    const id = watching
    let stopped = false
    let busy = false

    function finish() {
      if (storedTopup() === id) storeTopup(null)
      setWatching(null)
      navigate('/saldo', { replace: true })
    }

    async function check() {
      if (busy) return
      busy = true
      try {
        const topup = await getTopup(id)
        if (stopped) return
        setCheckFailed(false)
        if (topup.status === 'pending') {
          if (showPending.current) setPopup(topup)
          showPending.current = false
        } else {
          setPopup(topup)
          finish()
          refreshBalance()
          loadHistory()
        }
      } catch (error) {
        if (stopped) return
        if (error instanceof ApiError && error.status === 404) {
          setPopup(null)
          finish()
        } else {
          setCheckFailed(true)
        }
      } finally {
        busy = false
      }
    }

    function handleVisibility() {
      if (document.visibilityState === 'visible') check()
    }

    check()
    const timer = window.setInterval(check, 3000)
    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [watching, navigate, refreshBalance, loadHistory])

  function watch(id: string) {
    storeTopup(id)
    showPending.current = true
    setCheckFailed(false)
    setWatching(id)
  }

  function resume(topup: Topup) {
    watch(topup.id)
    showPending.current = false
    setPopup(topup)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const tab = openTab()
    setSending(true)
    setSendError('')
    try {
      const topup = await createTopup(amount)
      if (tab) tab.location.replace(topup.payment_link_url)
      watch(topup.id)
      loadHistory()
    } catch (error) {
      tab?.close()
      setSendError(
        error instanceof ApiError && error.status === 429
          ? TOO_MANY
          : 'Halaman pembayaran belum bisa dibuka. Coba lagi sebentar lagi.',
      )
    }
    setSending(false)
  }

  function handleClose() {
    if (popup?.status === 'pending') storeTopup(null)
    setPopup(null)
  }

  function handleRetry() {
    if (popup) setAmount(popup.amount)
    setPopup(null)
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

      <div className="saldo">
        <section>
          <p className="muted balance-label">Saldo sekarang</p>
          {balanceError ? (
            <p className="error balance-error" role="alert">
              {SERVER_ERROR}
            </p>
          ) : (
            <p className="balance">{balance === null ? '\u00a0' : <Balance amount={balance} />}</p>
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
            <p className="note">Pembayaran QRIS dibuka di tab baru, di halaman Sumopod.</p>
            {sendError && (
              <p className="error" role="alert">
                {sendError}
              </p>
            )}
          </form>
        </section>

        <section className="history">
          <h2>Riwayat</h2>
          <div className="views" role="group" aria-label="Pilih riwayat">
            <button type="button" aria-pressed={view === 'saldo'} onClick={() => setView('saldo')}>
              Saldo
            </button>
            <button
              type="button"
              aria-pressed={view === 'pembayaran'}
              onClick={() => setView('pembayaran')}
            >
              Pembayaran
            </button>
          </div>
          {view === 'saldo' && (
            <>
              {ready && ledger.length > 0 && (
                <table className="list">
                  <tbody>
                    {ledger.map((entry) => {
                      const { title, detail } = describe(entry)
                      const key = ledgerKey(entry)
                      return (
                        <tr key={key} className={freshEntries.has(key) ? 'fresh' : undefined}>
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
            </>
          )}
          {view === 'pembayaran' && (
            <>
              {topups && topups.length > 0 && (
                <table className="list">
                  <tbody>
                    {topups.map((item) => (
                      <tr
                        key={item.id}
                        className={
                          freshTopups.has(`${item.id}:${item.status}`) ? 'fresh' : undefined
                        }
                      >
                        <th scope="row">
                          {rupiah(item.amount)}
                          <span className="detail">{time(item.created_at)}, QRIS</span>
                        </th>
                        <td>
                          <div className="row-actions">
                            <span className={item.status === 'failed' ? 'error' : undefined}>
                              {STATUS[item.status]}
                            </span>
                            {item.status === 'pending' && (
                              <button
                                className="button-text"
                                type="button"
                                onClick={() => resume(item)}
                              >
                                Lanjutkan
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {topups && topups.length === 0 && <p className="muted">Belum ada pembayaran.</p>}
              {topupsError && (
                <p className="error spaced" role="alert">
                  {SERVER_ERROR}
                </p>
              )}
            </>
          )}
        </section>
      </div>

      {popup && (
        <PaymentDialog
          key={popup.id}
          topup={popup}
          balance={balance}
          checkFailed={checkFailed}
          onClose={handleClose}
          onRetry={handleRetry}
        />
      )}
    </main>
  )
}
