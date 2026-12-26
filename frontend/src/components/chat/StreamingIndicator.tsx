import { useEffect, useState } from 'react'
import { useStore } from '@/store'
import { formatGenerationDuration } from '@/lib/generationDuration'
import styles from './StreamingIndicator.module.css'

export default function StreamingIndicator() {
  const startedAt = useStore((s) => s.streamingStartedAt)
  // Fallback anchor for renders that precede the store stamp (e.g. recovery
  // before the server timestamp lands) so the timer still counts from mount.
  const [mountTime] = useState(() => Date.now())
  const anchor = startedAt ?? mountTime

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 100)
    return () => window.clearInterval(timer)
  }, [anchor])

  return (
    <div className={styles.indicator} role="status" aria-label="Waiting for response">
      {formatGenerationDuration(Math.max(0, now - anchor))}
    </div>
  )
}
