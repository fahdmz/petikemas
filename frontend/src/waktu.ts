import { useEffect, useState } from 'react'
import { MONTHS } from './bulan'

export function time(value: string) {
  const date = new Date(value)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${pad(date.getHours())}.${pad(date.getMinutes())}`
}

export function useSecondsUntil(target: number) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [target])

  return Math.max(0, Math.ceil((target - now) / 1000))
}

export function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
