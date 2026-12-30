import { useEffect, useState } from 'react'
import { getHealth } from '../api/client'

const SHOW_AFTER_MS = 3_000
const RETRY_EVERY_MS = 3_000
const GIVE_UP_AFTER_MS = 120_000

export type ServerStatus = 'checking' | 'waking' | 'ready' | 'unreachable'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** The free host sleeps when idle, so ping it on load to start it while the form is filled in. */
export function useServerWake() {
  const [status, setStatus] = useState<ServerStatus>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    const { signal } = abort
    const slow = setTimeout(() => setStatus('waking'), SHOW_AFTER_MS)
    const deadline = Date.now() + GIVE_UP_AFTER_MS

    async function ping() {
      while (!signal.aborted && Date.now() < deadline) {
        const isUp = await getHealth(signal).then(
          () => true,
          () => false,
        )
        if (signal.aborted) return
        if (isUp) {
          clearTimeout(slow)
          setStatus('ready')
          return
        }
        await sleep(RETRY_EVERY_MS)
      }
      if (!signal.aborted) setStatus('unreachable')
    }
    ping()

    return () => {
      clearTimeout(slow)
      abort.abort()
    }
  }, [attempt])

  const retry = () => {
    setStatus('checking')
    setAttempt((count) => count + 1)
  }
  return { status, retry }
}
