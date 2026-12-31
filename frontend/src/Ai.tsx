import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import {
  ApiError,
  createApiKey,
  deleteApiKey,
  getApiKeys,
  getCatalog,
  SERVER_ERROR,
  TOO_MANY,
  type ApiKey,
  type Model,
} from './api'
import { MONTHS } from './bulan'
import { modelName } from './modelName'
import { rupiah } from './rupiah'

const API_URL: string = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080'
const MAX_NAME_BYTES = 50

function day(value: string) {
  const date = new Date(value)
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`
}

function example(model: string) {
  return `curl ${API_URL}/v1/chat/completions \\
  -H "Authorization: Bearer ptk_KEY_KAMU" \\
  -d '{"model":"${model}",
       "messages":[{"role":"user","content":"Halo"}]}'`
}

function NewKey({ value, onClose }: { value: string; onClose: () => void }) {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle')
  const code = useRef<HTMLElement>(null)

  useEffect(() => {
    if (copy !== 'copied') return
    const timer = window.setTimeout(() => setCopy('idle'), 2000)
    return () => window.clearTimeout(timer)
  }, [copy])

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopy('copied')
    } catch {
      window.getSelection()?.selectAllChildren(code.current!)
      setCopy('manual')
    }
  }

  return (
    <div className="new-key step" role="status">
      <p className="box-title">
        Salin key ini sekarang. Setelah ditutup, key tidak bisa dilihat lagi.
      </p>
      <div className="new-key-row">
        <code ref={code}>{value}</code>
        <button className="button-dark" type="button" onClick={handleCopy}>
          {copy === 'copied' ? 'Tersalin' : 'Salin'}
        </button>
        <button className="button-text" type="button" onClick={onClose}>
          Tutup
        </button>
      </div>
      {copy === 'manual' && <p className="note">Tekan Ctrl+C atau Cmd+C untuk menyalin.</p>}
    </div>
  )
}

export default function Ai() {
  const [keys, setKeys] = useState<ApiKey[] | null>(null)
  const [listError, setListError] = useState(false)
  const [name, setName] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')
  const [newKey, setNewKey] = useState<{ id: string; key: string } | null>(null)
  const [confirm, setConfirm] = useState<{ apiKey: ApiKey } | null>(null)
  const [revoking, setRevoking] = useState(false)
  const [revokeError, setRevokeError] = useState(false)
  const [models, setModels] = useState<Model[] | null>(null)
  const [modelsError, setModelsError] = useState(false)
  const latest = useRef(0)
  const opener = useRef<HTMLButtonElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  const reload = useCallback(async () => {
    const seq = ++latest.current
    try {
      const list = await getApiKeys()
      if (seq === latest.current) {
        setKeys(list)
        setListError(false)
      }
    } catch {
      if (seq === latest.current) setListError(true)
    }
  }, [])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    let ignore = false
    getCatalog().then(
      ({ models }) => {
        if (!ignore) setModels(models)
      },
      () => {
        if (!ignore) setModelsError(true)
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  function closeConfirm() {
    setConfirm(null)
    opener.current?.focus()
  }

  useEffect(() => {
    if (!confirm || revoking) return
    cancelButton.current?.focus()
    function handleKey(event: KeyboardEvent) {
      if (event.key === 'Escape') closeConfirm()
    }
    document.addEventListener('keydown', handleKey)
    return () => document.removeEventListener('keydown', handleKey)
  }, [confirm, revoking])

  function openConfirm(apiKey: ApiKey, event: MouseEvent<HTMLButtonElement>) {
    opener.current = event.currentTarget
    setRevokeError(false)
    setConfirm({ apiKey })
  }

  async function handleRevoke(id: string) {
    setRevokeError(false)
    setRevoking(true)
    try {
      await deleteApiKey(id)
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        setRevokeError(true)
        setRevoking(false)
        return
      }
    }
    setKeys((list) => list && list.filter((item) => item.id !== id))
    setNewKey((current) => (current?.id === id ? null : current))
    setConfirm(null)
    setRevoking(false)
    heading.current?.focus()
    reload()
  }

  const trimmed = name.trim()
  const createDisabled =
    creating || !trimmed || new TextEncoder().encode(trimmed).length > MAX_NAME_BYTES

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (createDisabled) return
    setCreating(true)
    setCreateError('')
    try {
      setNewKey(await createApiKey(trimmed))
      setName('')
      reload()
    } catch (error) {
      setCreateError(error instanceof ApiError && error.status === 429 ? TOO_MANY : SERVER_ERROR)
    }
    setCreating(false)
  }

  function closeNewKey() {
    setNewKey(null)
    heading.current?.focus()
  }

  return (
    <main className="app-page ai">
      <h1>AI</h1>
      <p className="subtitle">Panggil model AI dari program kamu. Biayanya dipotong dari saldo.</p>

      <section className="keys">
        <h2 ref={heading} tabIndex={-1}>
          API key
        </h2>
        {newKey && <NewKey key={newKey.id} value={newKey.key} onClose={closeNewKey} />}
        {keys && keys.length > 0 && (
          <table className="list">
            <tbody>
              {keys.map((item) => (
                <tr key={item.id}>
                  <th scope="row">
                    {item.name}
                    <span className="detail">
                      ptk_…{item.hint}, dibuat {day(item.created_at)}
                    </span>
                  </th>
                  <td>
                    <button
                      className="button-text danger"
                      type="button"
                      disabled={revoking}
                      onClick={(event) => openConfirm(item, event)}
                    >
                      Cabut
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {keys && keys.length === 0 && <p className="muted empty">Belum ada API key.</p>}
        {listError && (
          <p className="error spaced" role="alert">
            {SERVER_ERROR}
          </p>
        )}
        {confirm && (
          <div className="box spaced step" role="alertdialog" aria-label="Cabut key">
            <p className="box-title">Cabut key {confirm.apiKey.name}?</p>
            <p>Program yang memakai key ini langsung tidak bisa memakai AI.</p>
            <div className="box-actions">
              <button
                className="button-danger"
                type="button"
                disabled={revoking}
                onClick={() => handleRevoke(confirm.apiKey.id)}
              >
                Cabut
              </button>
              <button
                ref={cancelButton}
                className="button-secondary"
                type="button"
                disabled={revoking}
                onClick={closeConfirm}
              >
                Batal
              </button>
            </div>
            {revokeError && (
              <p className="error spaced" role="alert">
                {SERVER_ERROR}
              </p>
            )}
          </div>
        )}
        <form className="key-form" onSubmit={handleCreate}>
          <div className="field">
            <label htmlFor="nama-key">Nama key baru</label>
            <input
              id="nama-key"
              autoComplete="off"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <button className="button-primary button-inline" type="submit" disabled={createDisabled}>
            Buat key
          </button>
        </form>
        {createError && (
          <p className="error spaced" role="alert">
            {createError}
          </p>
        )}
      </section>

      <div className="ai-columns">
        <section className="example">
          <h2>Contoh pemakaian</h2>
          {models && models.length > 0 && <pre tabIndex={0}>{example(models[0].id)}</pre>}
          {modelsError && (
            <p className="error" role="alert">
              {SERVER_ERROR}
            </p>
          )}
        </section>
        {models && models.length > 0 && (
          <section className="prices">
            {models.map((model) => (
              <div key={model.id}>
                <h2>Harga {modelName(model.id)}</h2>
                <table className="list">
                  <tbody>
                    <tr>
                      <th scope="row">
                        Pertanyaan<span className="detail">Per 1.000 token</span>
                      </th>
                      <td>{rupiah(model.input_price)}</td>
                    </tr>
                    <tr>
                      <th scope="row">
                        Jawaban<span className="detail">Per 1.000 token</span>
                      </th>
                      <td>{rupiah(model.output_price)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  )
}
