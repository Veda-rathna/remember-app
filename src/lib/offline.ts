// Small pure helpers for working offline: counting unsaved edits, saying when we last synced,
// and deciding whether a copy saved by the service worker should be adopted.

/** Edits made since the last successful save: one more per edit, back to 0 once everything is saved. */
export const bumpPending = (n: number) => n + 1
export const pendingAfterPush = (n: number, stillDirty: boolean) => (stillDirty ? n : 0)

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Text of the bar under the header while offline. */
export function offlineText(pending: number): string {
  return pending > 0
    ? `Offline. ${plural(pending, 'change')} saved on this phone, they will sync when you're back online.`
    : "Offline. You can keep working; changes sync when you're back online."
}
/** Shorter wording for narrow phone screens. */
export function offlineShort(pending: number): string {
  return pending > 0 ? `Offline. ${plural(pending, 'change')} saved, will sync later.` : 'Offline. Changes sync when you are back.'
}

/** "just now", "2 minutes ago", "3 hours ago", "5 days ago". */
export function agoText(iso: string | undefined | null, now = Date.now()): string {
  if (!iso) return 'not yet'
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return 'not yet'
  const m = Math.floor((now - t) / 60_000)
  if (m < 1) return 'just now'
  if (m < 60) return `${plural(m, 'minute')} ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${plural(h, 'hour')} ago`
  return `${plural(Math.floor(h / 24), 'day')} ago`
}

/** Warning shown before signing out when some edits have not reached the server. */
export function lostChangesBody(pending: number): string {
  return pending > 0
    ? `${plural(pending, 'change')} ${pending === 1 ? 'has' : 'have'} not reached the server yet. Maybe there is no internet. If you sign out now, ${pending === 1 ? 'it is' : 'they are'} lost.`
    : 'Some changes have not reached the server yet. Maybe there is no internet. If you sign out now, they are lost.'
}

/** A copy of the data the service worker pushed while the app was closed (kept in IndexedDB). */
export interface SwEntry<T = unknown> { data: T; rev: number; dirty: boolean; syncedBySw?: boolean }

/**
 * Adopt the service worker's push only when this device still has unsaved edits at an older
 * revision, the worker saved them all, and the stored copy is the very same data.
 */
export function shouldAdoptSw(local: { rev: number; dirty: boolean }, entry: SwEntry | null | undefined, sameData: boolean): boolean {
  return !!entry && !!entry.syncedBySw && !entry.dirty && local.dirty && entry.rev > local.rev && sameData
}
