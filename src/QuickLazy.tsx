// The plain-words box for places that load it on demand (Home, Add menu): a plain placeholder shows meanwhile.
import { lazy, Suspense, type ComponentProps } from 'react'

const QuickAdd = lazy(() => import('./QuickAdd'))
export const QuickModal = lazy(() => import('./QuickAdd').then((m) => ({ default: m.QuickModal })))

export function LazyQuickAdd(props: ComponentProps<typeof QuickAdd>) {
  return (
    <Suspense fallback={<div className="quick"><div className="quick-row"><input className="quick-input" disabled placeholder="e.g. Pay rent 15k on 5th every month" aria-label="Type it" /></div></div>}>
      <QuickAdd {...props} />
    </Suspense>
  )
}
