/**
 * Compact elapsed-time label for a generation: tenths of a second under a
 * minute (`12.3s`), then `1m 5.4s` / `1h 2m`. Shared by the live waiting
 * timer and the persisted duration in the message meta pill so the two
 * read consistently.
 */
export function formatGenerationDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0s'
  const totalTenths = Math.round(ms / 100)
  const totalSeconds = Math.floor(totalTenths / 10)
  const tenth = totalTenths % 10
  if (totalSeconds < 60) return `${totalSeconds}.${tenth}s`
  const totalMinutes = Math.floor(totalSeconds / 60)
  if (totalMinutes < 60) return `${totalMinutes}m ${totalSeconds % 60}.${tenth}s`
  const hours = Math.floor(totalMinutes / 60)
  return `${hours}h ${totalMinutes % 60}m`
}
