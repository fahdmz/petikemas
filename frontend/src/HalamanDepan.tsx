import { Fragment, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { getCatalog, SERVER_ERROR, type Catalog } from './api'
import { modelName } from './modelName'
import { rupiah } from './rupiah'

export default function HalamanDepan() {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [catalogError, setCatalogError] = useState(false)

  useEffect(() => {
    let ignore = false
    getCatalog().then(
      (value) => {
        if (!ignore) setCatalog(value)
      },
      () => {
        if (!ignore) setCatalogError(true)
      },
    )
    return () => {
      ignore = true
    }
  }, [])

  return (
    <>
      <section className="hero">
        <div className="page">
          <h1>Jalankan aplikasi dan AI, bayar pakai rupiah.</h1>
          <p>
            Top up saldo lewat QRIS, pilih aplikasi, dan langsung pakai. Tidak perlu mengatur server.
          </p>
          <Link className="button-dark button-inline" to="/daftar">
            Daftar
          </Link>
        </div>
      </section>
      <main className="landing">
        {catalog && (
          <>
            <section>
              <h2>Aplikasi</h2>
              <table className="list landing-apps">
                <tbody>
                  {catalog.apps.map((app) => (
                    <tr key={app.id}>
                      <th scope="row">
                        {app.name}
                        <span className="detail">{app.description.replace(/\.$/, '')}</span>
                      </th>
                      <td>{rupiah(app.price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="note">Harga untuk 30 hari.</p>
            </section>
            <section>
              <h2>AI</h2>
              <table className="list landing-models">
                <tbody>
                  {catalog.models.map((model) => (
                    <Fragment key={model.id}>
                      <tr>
                        <th scope="row">
                          {modelName(model.id)}, pertanyaan
                          <span className="detail">Per 1.000 token masuk</span>
                        </th>
                        <td>{rupiah(model.input_price)}</td>
                      </tr>
                      <tr>
                        <th scope="row">
                          {modelName(model.id)}, jawaban
                          <span className="detail">Per 1.000 token keluar</span>
                        </th>
                        <td>{rupiah(model.output_price)}</td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
              <p className="note">Dibayar sesuai pemakaian.</p>
            </section>
          </>
        )}
        {catalogError && (
          <p className="error" role="alert">
            {SERVER_ERROR}
          </p>
        )}
      </main>
    </>
  )
}
