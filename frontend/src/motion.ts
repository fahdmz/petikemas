import { useEffect, useRef, useState } from 'react'

export function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function useCountUp(value: number) {
  const [shown, setShown] = useState(value)
  const current = useRef(value)

  useEffect(() => {
    const from = current.current
    if (from === value) return
    const start = performance.now()
    const duration = reducedMotion() ? 0 : 600
    let frame = requestAnimationFrame(step)
    function step(now: number) {
      const progress = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1
      current.current = Math.round(from + (value - from) * (1 - (1 - progress) ** 3))
      setShown(current.current)
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    return () => cancelAnimationFrame(frame)
  }, [value])

  return shown
}

export function useFresh(keys: string[] | null) {
  const known = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const joined = keys?.join('|')

  useEffect(() => {
    if (joined === undefined) return
    const list = joined ? joined.split('|') : []
    const added = known.current ? list.filter((key) => !known.current!.has(key)) : []
    known.current = new Set(list)
    if (added.length > 0) setFresh(new Set(added))
  }, [joined])

  return fresh
}
