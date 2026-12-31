import { useCallback, useState } from 'react'
import { ApiError, createDeployment, SERVER_ERROR, TOO_MANY, type CatalogApp } from './api'

type Deploying = { app: string; knownIds: string[] }
type Failed = { app: string; price: number }
type Shortfall = { name: string; price: number; balance: number }

export type Deploy = ReturnType<typeof useDeploy>

export function useDeploy(refreshBalance: () => Promise<number | null>) {
  const [deploying, setDeploying] = useState<Deploying | null>(null)
  const [failed, setFailed] = useState<Failed[]>([])
  const [shortfall, setShortfall] = useState<Shortfall | null>(null)
  const [error, setError] = useState('')
  const clearShortfall = useCallback(() => setShortfall(null), [])

  async function start(item: CatalogApp, knownIds: string[], reload: () => Promise<unknown>) {
    setDeploying({ app: item.id, knownIds })
    setFailed((list) => list.filter((entry) => entry.app !== item.id))
    setShortfall(null)
    setError('')

    let failure: unknown
    try {
      await createDeployment(item.id)
    } catch (error) {
      failure = error
    }
    const [balance] = await Promise.all([refreshBalance(), reload()])

    if (failure) {
      const status = failure instanceof ApiError ? failure.status : 0
      const message = failure instanceof ApiError ? failure.message : ''
      if (status === 402 && balance !== null) {
        setShortfall({ name: item.name, price: item.price, balance })
      } else if (status === 500 && message === 'deployment failed, balance refunded') {
        setFailed((list) => [{ app: item.id, price: item.price }, ...list])
      } else if (status === 409) {
        setError('Kamu sudah punya 5 aplikasi. Hapus satu dulu untuk menambah yang baru.')
      } else if (status === 429) {
        setError(TOO_MANY)
      } else {
        setError(SERVER_ERROR)
      }
    }
    setDeploying(null)
  }

  return { deploying, failed, shortfall, error, start, clearShortfall }
}
