export type User = { id: string; email: string }

class ApiError extends Error {
  status: number

  constructor(status: number) {
    super(`HTTP ${status}`)
    this.status = status
  }
}

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(response.status)
  return response
}

function postCredentials(path: string, email: string, password: string) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
}

export function register(email: string, password: string) {
  return postCredentials('/register', email, password)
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

export function errorMessage(error: unknown) {
  switch (error instanceof ApiError ? error.status : 0) {
    case 400:
      return 'Periksa lagi email dan password kamu.'
    case 401:
      return 'Email atau password salah.'
    case 409:
      return 'Email ini sudah terdaftar. Coba masuk.'
    default:
      return 'Server sedang bermasalah. Coba lagi sebentar lagi.'
  }
}
