// Smooth list changes: when a row is added, removed or moves (a task is done, a filter
// changes, an item is deleted), it slides and fades instead of jumping. Runs on every
// list in the app, found by class name, so pages need no extra code.
// The animations are Web Animations that end on their own; nothing stays applied.

const LISTS = [
  'ul.list', 'ul.mini-list', 'ul.habit-list', 'ul.attach-list', 'ul.timeline', 'ul.ag-list', 'ul.autoplan-list',
  '.cards', '.chips', '.alerts', '.tp-list', '.goal-grid', '.side-pins', '.mv-list',
].join(', ')

export async function startListMotion() {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  // loaded after the first paint, so it never slows down opening the app
  const { default: autoAnimate } = await import('@formkit/auto-animate')
  const seen = new WeakSet<Element>()
  const scan = (root: ParentNode) => {
    const found: Element[] = root instanceof Element && root.matches(LISTS) ? [root] : []
    found.push(...root.querySelectorAll(LISTS))
    for (const el of found) {
      if (seen.has(el)) continue
      seen.add(el)
      // long lists stay instant, so scrolling through hundreds of rows never slows down
      if (el.childElementCount > 150) continue
      autoAnimate(el as HTMLElement, { duration: 220, easing: 'cubic-bezier(.2, .7, .2, 1)' })
    }
  }
  scan(document)
  new MutationObserver((list) => {
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof Element) scan(n) })
  }).observe(document.body, { childList: true, subtree: true })
}
