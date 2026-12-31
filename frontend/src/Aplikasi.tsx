import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { Link } from 'react-router'
import {
  ApiError,
  deleteDeployment,
  getCatalog,
  getDeployments,
  SERVER_ERROR,
  type CatalogApp,
  type Deployment,
} from './api'
import { useFresh } from './motion'
import { rupiah } from './rupiah'
import type { Deploy } from './useDeploy'

type Props = { deploy: Deploy; refreshBalance: () => Promise<number | null> }

const DAY = 24 * 60 * 60 * 1000

function daysLeft(expiresAt: string) {
  return Math.max(0, Math.ceil((Date.parse(expiresAt) - Date.now()) / DAY))
}

export default function Aplikasi({ deploy, refreshBalance }: Props) {
  const [catalog, setCatalog] = useState<CatalogApp[] | null>(null)
  const [catalogError, setCatalogError] = useState(false)
  const [deployments, setDeployments] = useState<Deployment[] | null>(null)
  const [listError, setListError] = useState(false)
  const [confirm, setConfirm] = useState<{ deployment: Deployment } | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(false)
  const latest = useRef(0)
  const opener = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const { deploying } = deploy

  const reload = useCallback(async () => {
    const seq = ++latest.current
    try {
      const list = await getDeployments()
      if (seq === latest.current) {
        setDeployments(list)
        setListError(false)
      }
      return list
    } catch {
      if (seq === latest.current) setListError(true)
      return null
    }
  }, [])

  useEffect(() => {
    let ignore = false
    getCatalog().then(
      ({ apps }) => {
        if (!ignore) setCatalog(apps)
      },
      () => {
        if (!ignore) setCatalogError(true)
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload, deploying])

  const rows = (deployments ?? []).filter(
    (item) =>
      item.status !== 'failed' &&
      !(item.app === deploying?.app && !deploying.knownIds.includes(item.id)),
  )
  const fresh = useFresh(
    deployments && rows.filter((item) => item.status === 'running').map((item) => item.id),
  )
  const creating = rows.some((item) => item.status === 'creating')

  useEffect(() => {
    if (!creating) return
    let stopped = false
    let timer = window.setTimeout(poll, 3000)
    async function poll() {
      const list = await reload()
      if (list && !list.some((item) => item.status === 'creating')) refreshBalance()
      if (!stopped) timer = window.setTimeout(poll, 3000)
    }
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [creating, reload, refreshBalance])

  function closeConfirm() {
    setConfirm(null)
    opener.current?.focus()
  }

  useEffect(() => {
    if (!confirm || deleting) return
    cancelButton.current?.focus()
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeConfirm()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [confirm, deleting])

  function openConfirm(deployment: Deployment, event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget
    setDeleteError(false)
    setConfirm({ deployment })
  }

  async function handleDelete(id: string) {
    setDeleteError(false)
    setDeleting(true)
    try {
      await deleteDeployment(id)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleteError(true)
        setDeleting(false)
        return
      }
    }
    setDeployments((list) => list && list.filter((item) => item.id !== id))
    setConfirm(null)
    setDeleting(false)
    heading.current?.focus()
    reload()
    refreshBalance()
  }

  const appName = (id: string) => catalog?.find((item) => item.id === id)?.name ?? id
  const ready = catalog !== null || catalogError
  const empty = deployments !== null && rows.length === 0 && !deploying && deploy.failed.length === 0

  function startDeploy(item: CatalogApp) {
    deploy.start(item, (deployments ?? []).map((entry) => entry.id), reload)
  }

  const deployDisabled = deploying !== null || deployments === null

  return (
    <main className="app-page">
      <h1>Aplikasi</h1>

      <section>
        <h2 ref={heading} tabIndex={-1}>
          Milik kamu
        </h2>
        {ready && !empty && (
          <table className="list">
            <tbody>
              {deploying && (
                <tr>
                  <th scope="row">
                    {appName(deploying.app)}
                    <span className="detail">Sedang disiapkan, beberapa detik lagi</span>
                    <span className="progress" />
                  </th>
                  <td>
                    <span className="muted">Tunggu sebentar</span>
                  </td>
                </tr>
              )}
              {deploy.failed.map((entry) => {
                const item = catalog?.find((app) => app.id === entry.app)
                return (
                  <tr key={entry.app}>
                    <th scope="row">
                      {appName(entry.app)}
                      <span className="detail">
                        Gagal menyala, {rupiah(entry.price)} sudah kembali
                      </span>
                    </th>
                    <td>
                      <button
                        className="button-text"
                        type="button"
                        disabled={!item || deployDisabled}
                        onClick={() => item && startDeploy(item)}
                      >
                        Coba lagi
                      </button>
                    </td>
                  </tr>
                )
              })}
              {rows.map((item) => (
                <tr key={item.id} className={fresh.has(item.id) ? 'fresh' : undefined}>
                  <th scope="row">
                    {appName(item.app)}
                    <span className="detail">
                      {item.status === 'creating'
                        ? 'Sedang disiapkan, beberapa detik lagi'
                        : `Berjalan, sisa ${daysLeft(item.expires_at)} hari`}
                    </span>
                    {item.status === 'creating' && <span className="progress" />}
                  </th>
                  <td>
                    {item.status === 'creating' ? (
                      <span className="muted">Tunggu sebentar</span>
                    ) : (
                      <div className="row-actions">
                        {item.address && (
                          <a href={`http://${item.address}`} target="_blank" rel="noopener noreferrer">
                            Buka
                          </a>
                        )}
                        <button
                          className="button-text danger"
                          type="button"
                          disabled={deleting}
                          onClick={(event) => openConfirm(item, event)}
                        >
                          Hapus
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {empty && catalog && catalog.length > 0 && (
          <div className="box">
            <p className="box-title">Kamu belum punya aplikasi</p>
            <p>
              Pilih satu dari daftar di bawah, mulai{' '}
              {rupiah(Math.min(...catalog.map((item) => item.price)))}.
            </p>
          </div>
        )}
        {listError && (
          <p className="error spaced" role="alert">
            {SERVER_ERROR}
          </p>
        )}
        {confirm && (
          <div className="box spaced step" role="alertdialog" aria-label="Hapus aplikasi">
            <p className="box-title">Hapus {appName(confirm.deployment.app)}?</p>
            <p>Datanya ikut terhapus dan sisa harinya tidak dikembalikan.</p>
            <div className="box-actions">
              <button
                className="button-danger"
                type="button"
                disabled={deleting}
                onClick={() => handleDelete(confirm.deployment.id)}
              >
                Hapus
              </button>
              <button
                ref={cancelButton}
                className="button-secondary"
                type="button"
                disabled={deleting}
                onClick={closeConfirm}
              >
                Batal
              </button>
            </div>
            {deleteError && (
              <p className="error spaced" role="alert">
                {SERVER_ERROR}
              </p>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Deploy aplikasi baru</h2>
        {catalog && (
          <table className="list">
            <tbody>
              {catalog.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    {item.name}
                    <span className="detail">
                      {item.description.replace(/\.$/, '')}. {rupiah(item.price)} untuk 30 hari
                    </span>
                  </th>
                  <td>
                    <button
                      className="button-primary button-inline"
                      type="button"
                      disabled={deployDisabled}
                      onClick={() => startDeploy(item)}
                    >
                      Deploy
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {(catalogError || deploy.error) && (
          <p className="error spaced" role="alert">
            {deploy.error || SERVER_ERROR}
          </p>
        )}
        {deploy.shortfall && (
          <div className="box spaced" role="alert">
            <p className="box-title">Saldo kamu kurang</p>
            <p>
              {deploy.shortfall.name} {rupiah(deploy.shortfall.price)}, saldo kamu{' '}
              {rupiah(deploy.shortfall.balance)}.
            </p>
            <div className="box-actions">
              <Link className="button-primary button-inline" to="/saldo">
                Top up saldo
              </Link>
            </div>
          </div>
        )}
        <p className="note">Dibayar dari saldo. Kalau aplikasi gagal menyala, saldo kembali otomatis.</p>
      </section>
    </main>
  )
}
