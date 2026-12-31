export type User = { id: string; email: string }
export type CatalogApp = { id: string; name: string; description: string; price: number }
export type Model = { id: string; input_price: number; output_price: number }
export type Catalog = { apps: CatalogApp[]; models: Model[] }
export type ApiKey = { id: string; name: string; hint: string; created_at: string }
export type Deployment = {
  id: string
  app: string
  price: number
  status: 'creating' | 'running' | 'failed'
  address: string | null
  expires_at: string
}
export type LedgerEntry = {
  kind: 'topup' | 'deploy' | 'refund' | 'ai'
  amount: number
  created_at: string
  detail: string
  tokens?: number
}
export type Topup = {
  id: string
  amount: number
  status: 'pending' | 'paid' | 'failed' | 'expired'
  payment_link_url: string
  created_at: string
  expires_at: string
}

export const SERVER_ERROR = 'Server sedang bermasalah. Coba lagi sebentar lagi.'
export const TOO_MANY = 'Terlalu banyak percobaan. Tunggu sebentar, lalu coba lagi.'

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

let onUnauthorized: (() => void) | null = null

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) {
    const message = (await response.text()).trim()
    if (response.status === 401) onUnauthorized?.()
    throw new ApiError(response.status, message)
  }
  return response
}

function postCredentials(path: string, email: string, password: string) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

export async function register(email: string, password: string): Promise<string> {
  const response = await postCredentials('/register', email, password)
  return (await response.json()).signup_id
}

export function verifySignup(signupId: string, code: string) {
  return request('/register/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ signup_id: signupId, code }),
  })
}

export function login(email: string, password: string) {
  return postCredentials('/login', email, password)
}

export function logout() {
  return request('/logout', { method: 'POST' })
}

export async function getMe(): Promise<User | null> {
  try {
    const response = await request('/me')
    return await response.json()
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null
    throw error
  }
}

export async function getBalance(): Promise<number> {
  const response = await request('/balance')
  return (await response.json()).balance
}

export async function getCatalog(): Promise<Catalog> {
  const response = await request('/catalog')
  return response.json()
}

export async function getApiKeys(): Promise<ApiKey[]> {
  const response = await request('/api-keys')
  return response.json()
}

export async function createApiKey(name: string): Promise<{ id: string; key: string }> {
  const response = await request('/api-keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  return response.json()
}

export function deleteApiKey(id: string) {
  return request(`/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function getDeployments(): Promise<Deployment[]> {
  const response = await request('/deployments')
  return response.json()
}

export function createDeployment(app: string) {
  return request('/deployments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ app }),
  })
}

export function deleteDeployment(id: string) {
  return request(`/deployments/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export async function getLedger(): Promise<LedgerEntry[]> {
  const response = await request('/ledger')
  return response.json()
}

export async function createTopup(amount: number): Promise<{ id: string; payment_link_url: string }> {
  const response = await request('/topups', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount }),
  })
  return response.json()
}

export async function getTopups(): Promise<Topup[]> {
  const response = await request('/topups')
  return response.json()
}

export async function getTopup(id: string): Promise<Topup> {
  const response = await request(`/topups/${encodeURIComponent(id)}`)
  return response.json()
}

export function errorMessage(error: unknown) {
  switch (error instanceof ApiError ? error.status : 0) {
    case 400:
      return 'Periksa lagi email dan password kamu.'
    case 401:
      return 'Email atau password salah.'
    case 409:
      return 'Email ini sudah terdaftar. Coba masuk.'
    case 429:
      return TOO_MANY
    case 502:
      return 'Kode belum bisa dikirim. Coba lagi sebentar lagi.'
    default:
      return SERVER_ERROR
  }
}

export function codeErrorMessage(error: unknown) {
  switch (error instanceof ApiError ? error.status : 0) {
    case 400:
      return 'Kodenya salah. Cek lagi email terbaru dari kami.'
    case 410:
      return 'Kode sudah tidak berlaku. Kirim ulang kode untuk mendapat yang baru.'
    case 409:
      return 'Email ini sudah terdaftar. Coba masuk.'
    default:
      return SERVER_ERROR
  }
}
