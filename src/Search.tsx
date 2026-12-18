// Search everything (Ctrl+K or the search button). "#tag" shows tasks with that tag.
import { useEffect, useMemo, useRef, useState } from 'react'
import { allTags, searchAll, type HitKind } from './lib/search'
import { looksLikeEntry, parseEntry, summarize } from './lib/quick'
import { today } from './lib/dates'
import { Layer, LineIcon, type LineName, touchOnly, useApp, useDialog, useExitAnimation } from './ui'
import { TABS } from './Shell'
import './Search.css'

const ICON: Record<HitKind, LineName> = { task: 'tasks', asset: 'assets', subscription: 'repeat', income: 'income', received: 'gift', expense: 'receipt', plan: 'plan', habit: 'flame', goal: 'piggy', person: 'person', group: 'suitcase', trade: 'trend', renewal: 'repeat', account: 'bank', lifegoal: 'target' }
const KIND: Record<HitKind, string> = { task: 'Task', asset: 'Asset', subscription: 'Subscription', income: 'Income', received: 'Received', expense: 'Expense', plan: 'Plan', habit: 'Habit', goal: 'Savings', person: 'Owed', group: 'Group', trade: 'Trade', renewal: 'Renewal', account: 'Account', lifegoal: 'Goal' }

const RECENT_KEY = 'remember.recentSearch'
const readRecent = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string').slice(0, 5) : [] } catch { return [] }
}
const saveRecent = (q: string) => {
  const t = q.trim()
  if (!t) return
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([t, ...readRecent().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 5))) } catch { /* ignore */ }
}

export default function Search({ onClose }: { onClose: () => void }) {
  const { state, go, open: openModal } = useApp()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const found = useMemo(() => searchAll(state, q), [state, q])
  // a sentence that reads like an entry gets "Add: ..." as the first result
  const entry = useMemo(() => (looksLikeEntry(q) ? summarize(parseEntry(q, today(), state)) : ''), [state, q])
  const hits = useMemo(() => (entry ? [{ kind: 'add' as const, id: 'quick-add', title: `Add: ${entry}`, sub: 'Check it, then save in one tap', tab: 'tasks' as const, focus: '', score: 0 }, ...found] : found), [entry, found])
  const tags = useMemo(() => allTags(state).slice(0, 12), [state])
  const [recent] = useState(readRecent)
  const box = useRef<HTMLDivElement>(null)
  const back = useRef<HTMLDivElement>(null)
  useDialog(box, onClose)
  useExitAnimation(back)
  useEffect(() => { if (!touchOnly()) input.current?.focus() }, [])
  useEffect(() => setSel(0), [q])
  const open = (i: number) => {
    const h = hits[i]
    if (!h) return
    if (h.kind === 'add') { openModal?.({ kind: 'quick', text: q.trim() }); return }
    saveRecent(q)
    go(h.tab, h.focus); onClose()
  }
  return (
    <Layer>
      <div className="backdrop search-back" ref={back} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
        <div className="search-box" role="dialog" aria-modal="true" aria-label="Search everything" ref={box} tabIndex={-1}>
          <label className="search-field">
            <LineIcon name="search" size={20} />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search everything" aria-label="Search everything" aria-describedby="search-hint"
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(hits.length - 1, s + 1)) }
                else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
                else if (e.key === 'Enter') open(sel)
              }} />
            <button className="icon-btn" aria-label="Close" onClick={onClose}><LineIcon name="close" size={18} /></button>
          </label>
          {!q.trim() ? (
            <div className="search-empty">
              <p className="search-hint" id="search-hint">Tasks, bills, assets, habits or #tag<span className="kbd-tip"> · Ctrl+K opens this from anywhere</span></p>
              <div className="search-recent">
                <span className="field-label">Go to</span>
                {TABS.filter((t) => t.nav !== false).map((t) => <button key={t.id} type="button" className="recent-row" onClick={() => { go(t.id); onClose() }}><LineIcon name={t.icon} size={18} /><span>{t.label}</span></button>)}
              </div>
              {recent.length > 0 && (
                <div className="search-recent">
                  <span className="field-label">Recent</span>
                  {recent.map((r) => <button key={r} type="button" className="recent-row" onClick={() => setQ(r)}><LineIcon name="search" size={16} /><span>{r}</span></button>)}
                </div>
              )}
              {tags.length > 0 && <><span className="field-label">Tags</span><div className="chips">{tags.map((t) => <button key={t.tag} className="chip tag-chip" onClick={() => setQ(`#${t.tag}`)}>#{t.tag} <small>{t.count}</small></button>)}</div></>}
            </div>
          ) : hits.length === 0 ? <div className="search-empty"><p className="muted">Nothing found for “{q}”. Try a shorter word, or type a sentence like 'Petrol 500' to add it.</p></div> : (
            <ul className="search-hits" role="listbox">
              {hits.map((h, i) => (
                <li key={h.kind + h.id} role="option" aria-selected={i === sel}>
                  <button className={i === sel ? 'hit on' : 'hit'} onMouseEnter={() => setSel(i)} onClick={() => open(i)}>
                    <span className="hit-icon"><LineIcon name={h.kind === 'add' ? 'plus' : ICON[h.kind]} size={18} /></span>
                    <span className="hit-main"><b>{h.title}</b><small>{h.sub}</small></span>
                    <span className="hit-kind">{h.kind === 'add' ? 'Quick add' : KIND[h.kind]}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Layer>
  )
}
