import './wp3.css'
// Money between people: "Owed" (who owes you, who you owe) and "Groups" (shared trips and outings).
import { useEffect, useMemo, useRef, useState } from 'react'
import { nice, relative, today } from '../lib/dates'
import { uid } from '../lib/engine'
import {
  ENTRY_SIGN, ME, expenseShares, groupBalances, groupTotal, memberInUse, memberSummary, myGroupShare,
  parseQuickExpense, peopleTotals, personBalance, settleKind, settleUp, sortedEntries, type Transfer,
} from '../lib/ledger'
import type { ExpenseGroup, GroupExpense, MoneyPerson, PersonEntry, PersonEntryKind } from '../lib/types'
import { AmountInput, DateInput } from '../inputs'
import { MoreMenu } from '../popover'
import { AnimatedNumber, CategorySelect, Empty, Field, LineIcon, Modal, ask, money, stagger, useApp } from '../ui'

const r2 = (n: number) => Math.round(n * 100) / 100
const people_ = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`
const initial = (name: string) => (name.trim()[0] ?? '?').toUpperCase()

/* =====================================================================
   Owed: people who owe you, and people you owe
   ===================================================================== */

export const ENTRY_LABEL: Record<PersonEntryKind, string> = {
  lent: 'I gave them',
  repaid: 'They paid me back',
  borrowed: 'They gave me',
  paid: 'I paid them back',
}
const ENTRY_LINE: Record<PersonEntryKind, string> = { lent: 'You gave', repaid: 'Paid you back', borrowed: 'You borrowed', paid: 'You paid back' }
const KINDS: PersonEntryKind[] = ['lent', 'repaid', 'borrowed', 'paid']

/** "Ravi owes you ₹3,000" / "You owe Ravi ₹500" / "All settled" */
function balanceText(name: string, b: number, cur: string) {
  if (b > 0) return `${name} owes you ${money(b, cur)}`
  if (b < 0) return `You owe ${name} ${money(-b, cur)}`
  return 'All settled'
}

/** Add money to a person: new person, or a new entry for someone already in the list. */
function PersonForm({ onClose, onSaved }: { onClose: () => void; onSaved?: (id: string) => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [name, setName] = useState('')
  const [owesMe, setOwesMe] = useState(true)
  const [amount, setAmount] = useState<number | undefined>()
  const [date, setDate] = useState(today())
  const [due, setDue] = useState<string | undefined>()
  const [note, setNote] = useState('')
  const people = state.people ?? []
  const match = people.find((p) => p.name.trim().toLowerCase() === name.trim().toLowerCase())
  const ok = !!name.trim() && !!amount && amount > 0
  const save = () => {
    if (!ok) return
    const entry: PersonEntry = { id: uid(), date, kind: owesMe ? 'lent' : 'borrowed', amount: amount!, note: note.trim() || undefined }
    let id = match?.id
    update((d) => {
      d.people ??= []
      const p = match && d.people.find((x) => x.id === match.id)
      if (p) { p.entries.push(entry); if (due) p.dueDate = due }
      else { id = uid(); d.people.unshift({ id, name: name.trim(), dueDate: due, entries: [entry], createdAt: today() }) }
    })
    const more = match ? ' more' : ''
    toast(owesMe ? `${name.trim()} owes you ${money(amount, cur)}${more}` : `You owe ${name.trim()} ${money(amount, cur)}${more}`)
    onClose()
    if (id) onSaved?.(id)
  }
  return (
    <Modal title="Add money owed" onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="seg" role="group" aria-label="Who owes whom">
        <button aria-pressed={owesMe} className={owesMe ? 'seg-btn on' : 'seg-btn'} onClick={() => setOwesMe(true)}>They owe me</button>
        <button aria-pressed={!owesMe} className={!owesMe ? 'seg-btn on' : 'seg-btn'} onClick={() => setOwesMe(false)}>I owe them</button>
      </div>
      <Field label="Person" hint={match ? `Already in your list (${balanceText(match.name, personBalance(match), cur)}). This adds to it.` : undefined}>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ravi" autoFocus autoComplete="off" />
      </Field>
      {people.length > 0 && !name && <div className="person-picks">{people.slice(0, 8).map((p) => <button key={p.id} className="chip" onClick={() => setName(p.name)}>{p.name}</button>)}</div>}
      <Field label="Amount"><AmountInput big currency={cur} value={amount} onChange={setAmount} onEnter={save} /></Field>
      <div className="grid2">
        <Field label={owesMe ? 'Given on' : 'Taken on'}><DateInput past value={date} onChange={(v) => v && setDate(v)} /></Field>
        <Field label="Pay back by (optional)"><DateInput optional value={due} onChange={setDue} /></Field>
      </div>
      <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Hospital bill, hand loan" /></Field>
    </Modal>
  )
}

/** One money movement with a person: add or edit. */
function EntryForm({ person, entry, kind: startKind, onClose }: { person: MoneyPerson; entry?: PersonEntry; kind?: PersonEntryKind; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [kind, setKind] = useState<PersonEntryKind>(entry?.kind ?? startKind ?? 'lent')
  const [amount, setAmount] = useState<number | undefined>(entry?.amount)
  const [date, setDate] = useState(entry?.date ?? today())
  const [note, setNote] = useState(entry?.note ?? '')
  const others = person.entries.filter((e) => e.id !== entry?.id)
  const after = r2(personBalance({ entries: others }) + (amount ? ENTRY_SIGN[kind] * amount : 0))
  const ok = !!amount && amount > 0
  const save = () => {
    if (!ok) return
    const out: PersonEntry = { ...(entry ?? { id: uid() }), kind, amount: amount!, date, note: note.trim() || undefined }
    update((d) => {
      const p = d.people.find((x) => x.id === person.id)
      if (!p) return
      const i = p.entries.findIndex((x) => x.id === out.id)
      if (i >= 0) p.entries[i] = out; else p.entries.push(out)
    })
    toast(entry ? 'Saved' : `${ENTRY_LINE[kind]} ${money(amount, cur)}`)
    onClose()
  }
  return (
    <Modal title={entry ? 'Edit entry' : person.name} onClose={onClose}
      footer={<>
        {entry && <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: 'Delete this entry?', ok: 'Delete', danger: true }))) return
          update((d) => { const p = d.people.find((x) => x.id === person.id); if (p) p.entries = p.entries.filter((x) => x.id !== entry.id) })
          toast('Entry deleted'); onClose()
        }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Save</button></>}>
      <div className="seg kind-seg" role="group" aria-label="What happened">
        {KINDS.map((k) => <button key={k} aria-pressed={kind === k} className={kind === k ? 'seg-btn on' : 'seg-btn'} onClick={() => setKind(k)}>{ENTRY_LABEL[k]}</button>)}
      </div>
      <Field label="Amount"><AmountInput big autoFocus currency={cur} value={amount} onChange={setAmount} onEnter={save} /></Field>
      <div className="grid2">
        <Field label="Date"><DateInput past value={date} onChange={(v) => v && setDate(v)} /></Field>
        <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. GPay" /></Field>
      </div>
      <p className={`owed-after ${after > 0 ? 'pos' : after < 0 ? 'neg' : ''}`}>After this: {balanceText(person.name, after, cur)}</p>
    </Modal>
  )
}

function PersonEdit({ person, onClose, onDeleted }: { person: MoneyPerson; onClose: () => void; onDeleted: () => void }) {
  const { update, toast } = useApp()
  const [name, setName] = useState(person.name)
  const [due, setDue] = useState(person.dueDate)
  const [note, setNote] = useState(person.note ?? '')
  return (
    <Modal title="Edit person" onClose={onClose}
      footer={<>
        <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: `Delete ${person.name}?`, body: 'All their entries are deleted too.', ok: 'Delete', danger: true }))) return
          update((d) => { d.people = d.people.filter((x) => x.id !== person.id) })
          toast(`${person.name} deleted`); onDeleted()
        }}>Delete</button>
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!name.trim()} onClick={() => {
          update((d) => { const p = d.people.find((x) => x.id === person.id); if (p) { p.name = name.trim(); p.dueDate = due; p.note = note.trim() || undefined } })
          toast('Saved'); onClose()
        }}>Save</button></>}>
      <Field label="Name"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label="Pay back by (optional)"><DateInput optional value={due} onChange={setDue} /></Field>
      <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Cousin, office friend" /></Field>
    </Modal>
  )
}

function PersonDetail({ person, onClose }: { person: MoneyPerson; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const [entry, setEntry] = useState<{ e?: PersonEntry; kind?: PersonEntryKind } | null>(null)
  const [editing, setEditing] = useState(false)
  const b = personBalance(person)
  const list = sortedEntries(person.entries)
  const late = b > 0 && person.dueDate && person.dueDate < today()
  const settle = () => {
    const e: PersonEntry = { id: uid(), date: today(), kind: settleKind(b), amount: Math.abs(b), note: 'Settled in full' }
    update((d) => { d.people.find((x) => x.id === person.id)?.entries.push(e) })
    toast(`Settled with ${person.name}`, () => update((d) => { const p = d.people.find((x) => x.id === person.id); if (p) p.entries = p.entries.filter((x) => x.id !== e.id) }))
  }
  return (
    <Modal title={person.name} onClose={onClose}
      footer={<><button className="btn ghost" onClick={() => setEditing(true)}>Edit person</button><span className="spacer" /><button className="btn ghost" onClick={onClose}>Close</button></>}>
      <div className={`owed-hero ${b > 0 ? 'pos' : b < 0 ? 'neg' : ''}`}>
        <span className="owed-hero-label">{b > 0 ? 'Owes you' : b < 0 ? 'You owe' : 'Balance'}</span>
        <b className="owed-hero-n">{money(Math.abs(b), cur)}</b>
        {person.dueDate && b !== 0 && <span className={late ? 'warn-text' : 'muted'}>{late ? 'Was due' : 'Pay back by'} {nice(person.dueDate, true)} ({relative(person.dueDate, today())})</span>}
        {person.note && <span className="cap muted">{person.note}</span>}
      </div>
      <div className="owed-actions">
        {b !== 0 && <button className="btn primary" onClick={settle}>{b > 0 ? 'Paid back in full' : 'I paid it all back'}</button>}
        <MoreMenu label="More ways to record" items={[
          { label: 'Got some back', icon: 'down', hidden: !(b > 0), onClick: () => setEntry({ kind: 'repaid' }) },
          { label: 'Paid some back', icon: 'up', hidden: !(b < 0), onClick: () => setEntry({ kind: 'paid' }) },
          { label: 'Gave more', icon: 'plus', onClick: () => setEntry({ kind: 'lent' }) },
          { label: 'Borrowed', icon: 'minus', onClick: () => setEntry({ kind: 'borrowed' }) },
        ]} />
      </div>
      <h3 className="sub-title">History</h3>
      {list.length === 0 ? <p className="muted">No entries yet.</p> : (
        <ul className="owed-history">
          {list.map((e) => (
            <li key={e.id}>
              <button className="linklike owed-entry" onClick={() => setEntry({ e })}>
                <span className="oe-date">{nice(e.date, true)}</span>
                <span className="oe-what">{ENTRY_LINE[e.kind]}{e.note ? <span className="cap muted"> · {e.note}</span> : null}</span>
                <b className={ENTRY_SIGN[e.kind] > 0 ? 'oe-amt up' : 'oe-amt down'}>{ENTRY_SIGN[e.kind] > 0 ? '+' : '−'}{money(e.amount, cur)}</b>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">+ means they owe you more, − means they owe you less (or you owe them).</p>
      {entry && <EntryForm person={person} entry={entry.e} kind={entry.kind} onClose={() => setEntry(null)} />}
      {editing && <PersonEdit person={person} onClose={() => setEditing(false)} onDeleted={() => { setEditing(false); onClose() }} />}
    </Modal>
  )
}

export function OwedView({ adding, setAdding }: { adding: boolean; setAdding: (v: boolean) => void }) {
  const { state, focus } = useApp()
  const cur = state.settings.currency
  const people = state.people ?? []
  const [openId, setOpenId] = useState<string | null>(() => (people.some((p) => p.id === focus) ? focus! : null))
  const [showSettled, setShowSettled] = useState(false)
  const totals = peopleTotals(people)
  const ref = today()
  const rows = useMemo(() => people.map((p) => ({ p, b: personBalance(p), last: sortedEntries(p.entries)[0]?.date }))
    .sort((a, b) => (Math.abs(b.b) > 0 ? 1 : 0) - (Math.abs(a.b) > 0 ? 1 : 0) || b.b - a.b), [people])
  const active = rows.filter((r) => r.b !== 0)
  const settled = rows.filter((r) => r.b === 0)
  const open = people.find((p) => p.id === openId)
  return (
    <>
      <div className="cards">
        <div className={`card stat enter ${totals.owedToMe ? 'tint-ok' : ''}`} style={stagger(0)}><span className="stat-label">People owe you</span><span className="stat-n"><AnimatedNumber value={totals.owedToMe} format={(n) => money(n, cur)} /></span><small className="muted">{people_(active.filter((r) => r.b > 0).length)}</small></div>
        <div className={`card stat enter ${totals.iOwe ? 'tint-bad' : ''}`} style={stagger(1)}><span className="stat-label">You owe</span><span className="stat-n"><AnimatedNumber value={totals.iOwe} format={(n) => money(n, cur)} /></span><small className="muted">{people_(active.filter((r) => r.b < 0).length)}</small></div>
      </div>
      {people.length === 0 ? (
        <Empty place="money-owed" action={{ label: 'Add money owed', onClick: () => setAdding(true) }} />
      ) : (
        <>
          <ul className="list">
            {active.map(({ p, b, last }, k) => {
              const late = b > 0 && !!p.dueDate && p.dueDate < ref
              return (
                <li key={p.id} className={`row owed-row ${late ? 'row-overdue' : b > 0 ? 'row-ok' : 'row-due'} enter`} style={stagger(k)}>
                  <span className="row-icon avatar" aria-hidden>{initial(p.name)}</span>
                  <button className="row-main linklike" onClick={() => setOpenId(p.id)}>
                    <span className="row-title">{p.name}</span>
                    <span className="row-sub">{b > 0 ? 'Owes you' : 'You owe'}{late ? ` · was due ${nice(p.dueDate)}` : p.dueDate ? ` · by ${nice(p.dueDate)}` : last ? ` · last ${nice(last)}` : ''}</span>
                  </button>
                  <b className={`amount ${b > 0 ? 'up' : 'down'}`}>{money(Math.abs(b), cur)}</b>
                </li>
              )
            })}
          </ul>
          {active.length === 0 && <p className="muted">Everyone is settled up.</p>}
          {settled.length > 0 && <button className="linklike link small more-link" onClick={() => setShowSettled(!showSettled)}>{showSettled ? 'Hide' : 'Show'} settled ({settled.length})</button>}
          {showSettled && <ul className="list">{settled.map(({ p, last }) => (
            <li key={p.id} className="row owed-row settled">
              <span className="row-icon avatar" aria-hidden>{initial(p.name)}</span>
              <button className="row-main linklike" onClick={() => setOpenId(p.id)}><span className="row-title">{p.name}</span><span className="row-sub">Settled{last ? ` · last ${nice(last)}` : ''}</span></button>
            </li>
          ))}</ul>}
        </>
      )}
      {adding && <PersonForm onClose={() => setAdding(false)} />}
      {open && <PersonDetail person={open} onClose={() => setOpenId(null)} />}
    </>
  )
}

/* =====================================================================
   Groups: shared spending, e.g. "Ooty trip"
   ===================================================================== */

const memberName = (g: ExpenseGroup, id: string) => (id === ME ? 'You' : g.members.find((m) => m.id === id)?.name ?? 'Someone')

function GroupForm({ group, onClose, onSaved }: { group?: ExpenseGroup; onClose: () => void; onSaved?: (id: string) => void }) {
  const { state, update, toast } = useApp()
  const [g, setG] = useState<ExpenseGroup>(group ?? { id: uid(), name: '', members: [{ id: ME, name: 'You' }], expenses: [], countMyShare: true, createdAt: today() })
  const [who, setWho] = useState('')
  const [solo, setSolo] = useState(!!group && group.members.length === 1)
  const set = (p: Partial<ExpenseGroup>) => setG((x) => ({ ...x, ...p }))
  const othersInUse = !!group && group.members.some((m) => m.id !== ME && memberInUse(group, m.id))
  const addMember = (raw = who) => {
    const names = raw.split(/[,\n]/).map((s) => s.trim()).filter(Boolean)
    if (!names.length) return
    setG((x) => {
      const have = new Set(x.members.map((m) => m.name.toLowerCase()))
      const add = names.filter((n) => !have.has(n.toLowerCase()) && n.toLowerCase() !== 'you' && n.toLowerCase() !== 'me')
      return { ...x, members: [...x.members, ...add.map((name) => ({ id: uid(), name }))] }
    })
    setWho('')
  }
  const suggestions = (state.people ?? []).map((p) => p.name).filter((n) => !g.members.some((m) => m.name.toLowerCase() === n.toLowerCase())).slice(0, 8)
  const ok = !!g.name.trim() && (solo || g.members.length >= 2 || !!who.trim())
  return (
    <Modal title={group ? 'Edit group' : 'New group'} onClose={onClose}
      footer={<>
        {group && <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: `Delete ${group.name}?`, body: 'All its expenses are deleted too.', ok: 'Delete', danger: true }))) return
          update((d) => { d.groups = d.groups.filter((x) => x.id !== group.id) })
          toast('Group deleted'); onClose(); onSaved?.('')
        }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button>
        <button className="btn primary" disabled={!ok} onClick={() => {
          const extra = !solo && who.trim() ? who.split(/[,\n]/).map((s) => s.trim()).filter((n) => n && !g.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) : []
          const out = { ...g, name: g.name.trim(), members: solo ? g.members.filter((m) => m.id === ME) : [...g.members, ...extra.map((name) => ({ id: uid(), name }))] }
          update((d) => { d.groups ??= []; const i = d.groups.findIndex((x) => x.id === out.id); if (i >= 0) d.groups[i] = out; else d.groups.unshift(out) })
          toast(group ? 'Group saved' : `${out.name} created`); onClose(); onSaved?.(out.id)
        }}>{group ? 'Save' : 'Create group'}</button></>}>
      <div className="seg" role="group" aria-label="Who is in it">
        <button aria-pressed={!solo} className={!solo ? 'seg-btn on' : 'seg-btn'} onClick={() => setSolo(false)}>With others</button>
        <button aria-pressed={solo} className={solo ? 'seg-btn on' : 'seg-btn'} disabled={othersInUse} title={othersInUse ? 'Others already have expenses in this group' : undefined} onClick={() => setSolo(true)}>Just me</button>
      </div>
      <Field label="Group name"><input value={g.name} onChange={(e) => set({ name: e.target.value })} placeholder={solo ? 'e.g. Wedding shopping, house repair, Goa trip' : 'e.g. Ooty trip, flat expenses'} autoFocus /></Field>
      {solo ? <p className="hint">A solo group keeps your own spending for one thing together, like a trip or a project. You can add people later.</p> : <>
      <Field label="People" hint="Type a name and press Enter. Separate several with commas.">
        <div className="member-box">
          {g.members.map((m) => {
            const locked = m.id === ME || (group ? memberInUse(group, m.id) : false)
            return (
              <span key={m.id} className="member-chip">
                {m.id === ME ? 'You' : m.name}
                {!locked && <button className="icon-btn xs" aria-label={`Remove ${m.name}`} onClick={() => set({ members: g.members.filter((x) => x.id !== m.id) })}><LineIcon name="close" size={14} /></button>}
              </span>
            )
          })}
          <input value={who} onChange={(e) => setWho(e.target.value)} placeholder={g.members.length < 2 ? 'Add a friend' : 'Add more'} aria-label="Add a person"
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addMember() } else if (e.key === 'Backspace' && !who && g.members.length > 1) { const lastM = g.members[g.members.length - 1]; if (!(group && memberInUse(group, lastM.id))) set({ members: g.members.slice(0, -1) }) } }}
            onBlur={() => addMember()} />
        </div>
      </Field>
      {suggestions.length > 0 && <div className="person-picks">{suggestions.map((n) => <button key={n} className="chip" onClick={() => addMember(n)}>+ {n}</button>)}</div>}
      </>}
      <div className="grid2">
        <Field label={solo ? 'Category' : 'Category for your share'}><CategorySelect value={g.categoryId} onChange={(v) => set({ categoryId: v })} /></Field>
      </div>
      <label className="check"><input type="checkbox" checked={g.countMyShare} onChange={(e) => set({ countMyShare: e.target.checked })} /> {solo ? 'Count these as my spending' : 'Count my share as my spending'} (shows in reports and budgets)</label>
      {group && <label className="check"><input type="checkbox" checked={!!g.archived} onChange={(e) => set({ archived: e.target.checked || undefined })} /> Finished (moves it to the finished list)</label>}
    </Modal>
  )
}

/** Full form for one group expense or payment, with exact amounts per person. */
function GroupExpenseForm({ group, expense, start, onClose }: { group: ExpenseGroup; expense?: GroupExpense; start?: Partial<GroupExpense>; onClose: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const ids = group.members.map((m) => m.id)
  const [x, setX] = useState<GroupExpense>(expense ?? { id: uid(), date: today(), title: '', amount: 0, paidBy: ME, kind: 'expense', among: ids, ...start })
  const [exact, setExact] = useState(!!expense?.shares && Object.keys(expense.shares).length > 0)
  const set = (p: Partial<GroupExpense>) => setX((v) => ({ ...v, ...p }))
  const among = x.among?.length ? x.among : ids
  const shares = x.shares ?? {}
  const assigned = r2(Object.values(shares).reduce((n, v) => n + (v || 0), 0))
  const left = r2(x.amount - assigned)
  const settle = x.kind === 'settle'
  const ok = x.amount > 0 && (settle ? !!x.to && x.to !== x.paidBy : exact ? Math.abs(left) < 0.005 && assigned > 0 : among.length > 0)
  const each = !exact && among.length ? expenseShares({ ...x, shares: undefined, among }, ids) : {}
  const save = () => {
    if (!ok) return
    const out: GroupExpense = settle
      ? { id: x.id, date: x.date, title: x.title.trim() || 'Payment', amount: x.amount, paidBy: x.paidBy, kind: 'settle', to: x.to }
      : { id: x.id, date: x.date, title: x.title.trim() || 'Expense', amount: x.amount, paidBy: x.paidBy, kind: 'expense', ...(exact ? { shares: Object.fromEntries(Object.entries(shares).filter(([, v]) => v > 0)) } : { among: among.length === ids.length ? undefined : among }) }
    update((d) => { const gg = d.groups.find((v) => v.id === group.id); if (!gg) return; const i = gg.expenses.findIndex((v) => v.id === out.id); if (i >= 0) gg.expenses[i] = out; else gg.expenses.push(out) })
    toast(expense ? 'Saved' : settle ? 'Payment recorded' : 'Expense added'); onClose()
  }
  const toggle = (id: string) => set({ among: among.includes(id) ? among.filter((v) => v !== id) : [...among, id] })
  return (
    <Modal title={expense ? (settle ? 'Edit payment' : 'Edit expense') : settle ? 'Record a payment' : `Add to ${group.name}`} onClose={onClose}
      footer={<>
        {expense && <button className="btn danger ghost" onClick={async () => {
          if (!(await ask({ title: settle ? 'Delete this payment?' : 'Delete this expense?', ok: 'Delete', danger: true }))) return
          update((d) => { const gg = d.groups.find((v) => v.id === group.id); if (gg) gg.expenses = gg.expenses.filter((v) => v.id !== expense.id) })
          toast('Deleted'); onClose()
        }}>Delete</button>}
        <span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>Save</button></>}>
      {!expense && ids.length > 1 && <div className="seg" role="group" aria-label="Type">
        <button aria-pressed={!settle} className={!settle ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ kind: 'expense', to: undefined })}>Expense</button>
        <button aria-pressed={settle} className={settle ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ kind: 'settle', to: ids.find((v) => v !== x.paidBy) })}>Payment between people</button>
      </div>}
      <div className="grid2">
        {!settle && <Field label="What"><input value={x.title} onChange={(e) => set({ title: e.target.value })} placeholder="e.g. Dinner, petrol, room" /></Field>}
        <Field label="Amount"><AmountInput currency={cur} value={x.amount || undefined} onChange={(v) => set({ amount: v ?? 0 })} /></Field>
        <Field label="Date"><DateInput past value={x.date} onChange={(v) => v && set({ date: v })} /></Field>
      </div>
      {ids.length > 1 && <><Field label={settle ? 'Paid by' : 'Who paid'}>
        <div className="chip-row">{group.members.map((m) => <button key={m.id} aria-pressed={x.paidBy === m.id} className={x.paidBy === m.id ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ paidBy: m.id, ...(settle && x.to === m.id ? { to: ids.find((v) => v !== m.id) } : {}) })}>{memberName(group, m.id)}</button>)}</div>
      </Field>
      {settle ? (
        <Field label="Paid to">
          <div className="chip-row">{group.members.filter((m) => m.id !== x.paidBy).map((m) => <button key={m.id} aria-pressed={x.to === m.id} className={x.to === m.id ? 'seg-btn on' : 'seg-btn'} onClick={() => set({ to: m.id })}>{memberName(group, m.id)}</button>)}</div>
        </Field>
      ) : (
        <>
          <div className="seg" role="group" aria-label="How to split">
            <button aria-pressed={!exact} className={!exact ? 'seg-btn on' : 'seg-btn'} onClick={() => { setExact(false); set({ shares: undefined }) }}>Split equally</button>
            <button aria-pressed={exact} className={exact ? 'seg-btn on' : 'seg-btn'} onClick={() => { setExact(true); set({ shares: { ...each } }) }}>Exact amounts</button>
          </div>
          {exact ? (
            <div className="share-grid">
              {group.members.map((m) => (
                <label key={m.id} className="share-line"><span>{memberName(group, m.id)}</span>
                  <AmountInput currency={cur} label={`${memberName(group, m.id)}'s part`} value={shares[m.id] || undefined} onChange={(v) => set({ shares: { ...shares, [m.id]: v ?? 0 } })} />
                </label>
              ))}
              <p className={Math.abs(left) < 0.005 ? 'hint' : 'warn-text small'}>{!x.amount ? 'Enter the total amount first.' : Math.abs(left) < 0.005 ? 'Parts add up to the total.' : left > 0 ? `${money(left, cur)} still to share out` : `${money(-left, cur)} more than the total`}</p>
            </div>
          ) : (
            <Field label="Split between">
              <div className="chip-row">{group.members.map((m) => <button key={m.id} aria-pressed={among.includes(m.id)} className={among.includes(m.id) ? 'seg-btn on' : 'seg-btn'} onClick={() => toggle(m.id)}>{memberName(group, m.id)}{each[m.id] ? <span className="cap"> {money(each[m.id], cur)}</span> : null}</button>)}</div>
            </Field>
          )}
        </>
      )}</>}
    </Modal>
  )
}

/** Turn what is left between you and the others into entries on the Owed list, and settle them in the group. */
function moveToOwed(g: ExpenseGroup, transfers: Transfer[], d: { people: MoneyPerson[]; groups: ExpenseGroup[] }) {
  const gg = d.groups.find((v) => v.id === g.id)
  if (!gg) return 0
  let n = 0
  for (const t of transfers) {
    if (t.from !== ME && t.to !== ME) continue
    const other = t.from === ME ? t.to : t.from
    const name = memberName(g, other)
    let p = d.people.find((v) => v.name.trim().toLowerCase() === name.trim().toLowerCase())
    if (!p) { p = { id: uid(), name, entries: [], createdAt: today() }; d.people.unshift(p) }
    p.entries.push({ id: uid(), date: today(), kind: t.to === ME ? 'lent' : 'borrowed', amount: t.amount, note: g.name, groupId: g.id })
    gg.expenses.push({ id: uid(), date: today(), title: 'Moved to Owed', amount: t.amount, paidBy: t.from, to: t.to, kind: 'settle' })
    n++
  }
  return n
}

function GroupDetail({ group, onBack }: { group: ExpenseGroup; onBack: () => void }) {
  const { state, update, toast } = useApp()
  const cur = state.settings.currency
  const ids = group.members.map((m) => m.id)
  const [text, setText] = useState('')
  const [paidBy, setPaidBy] = useState<string>(ME)
  const [among, setAmong] = useState<string[]>(ids)
  const [bad, setBad] = useState(false)
  const [form, setForm] = useState<{ x?: GroupExpense; settle?: Partial<GroupExpense> } | null>(null)
  const [editing, setEditing] = useState(false)
  const box = useRef<HTMLInputElement>(null)
  // keep the split list in step when people are added or removed
  useEffect(() => { setAmong((a) => { const keep = a.filter((v) => ids.includes(v)); const added = ids.filter((v) => !a.includes(v)); return [...keep, ...added] }) }, [ids.join()]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!ids.includes(paidBy)) setPaidBy(ME) }, [ids.join()]) // eslint-disable-line react-hooks/exhaustive-deps

  const net = groupBalances(group)
  const transfers = settleUp(net)
  const total = groupTotal(group)
  const mine = myGroupShare(group)
  const sum = memberSummary(group)
  const myNet = net[ME] ?? 0
  const parsed = parseQuickExpense(text)
  const all = among.length === ids.length
  const list = [...group.expenses].map((x, i) => ({ x, i })).sort((a, b) => (a.x.date === b.x.date ? b.i - a.i : a.x.date < b.x.date ? 1 : -1)).map((v) => v.x)
  const days = list.reduce<{ date: string; items: GroupExpense[] }[]>((acc, x) => { const last = acc[acc.length - 1]; if (last && last.date === x.date) last.items.push(x); else acc.push({ date: x.date, items: [x] }); return acc }, [])

  const quickAdd = () => {
    const p = parseQuickExpense(text)
    if (!p || !among.length) { setBad(true); box.current?.focus(); return }
    const x: GroupExpense = { id: uid(), date: today(), title: p.title, amount: p.amount, paidBy, kind: 'expense', among: all ? undefined : [...among] }
    update((d) => { d.groups.find((v) => v.id === group.id)?.expenses.push(x) })
    toast(`${p.title} ${money(p.amount, cur)} added`, () => update((d) => { const gg = d.groups.find((v) => v.id === group.id); if (gg) gg.expenses = gg.expenses.filter((v) => v.id !== x.id) }))
    setText(''); setBad(false); box.current?.focus()
  }
  const toggle = (id: string) => setAmong((a) => (a.includes(id) ? a.filter((v) => v !== id) : [...a, id]))
  const record = (t: Transfer) => {
    const x: GroupExpense = { id: uid(), date: today(), title: 'Settled', amount: t.amount, paidBy: t.from, to: t.to, kind: 'settle' }
    update((d) => { d.groups.find((v) => v.id === group.id)?.expenses.push(x) })
    toast(`${memberName(group, t.from)} paid ${memberName(group, t.to)} ${money(t.amount, cur)}`, () => update((d) => { const gg = d.groups.find((v) => v.id === group.id); if (gg) gg.expenses = gg.expenses.filter((v) => v.id !== x.id) }))
  }
  const mineT = transfers.filter((t) => t.from === ME || t.to === ME)
  const solo = group.members.length === 1
  const count = group.expenses.filter((x) => x.kind === 'expense').length
  const daysSpan = list.length ? Math.round((Date.parse(list[0].date) - Date.parse(list[list.length - 1].date)) / 864e5) + 1 : 0

  return (
    <div className="group-detail">
      <div className="group-head">
        <button className="btn ghost sm" onClick={onBack} aria-label="All groups"><LineIcon name="back" size={18} /> Groups</button>
        <h2 className="group-title">{group.name}{group.archived ? <span className="cap muted"> · finished</span> : null}</h2>
        <span className="spacer" />
        <button className="btn ghost sm" onClick={() => setEditing(true)}>Edit group</button>
      </div>
      {solo ? <div className="cards">
        <div className="card stat enter" style={stagger(0)}><span className="stat-label">Spent</span><span className="stat-n"><AnimatedNumber value={total} format={(n) => money(n, cur)} /></span><small className="muted">{count} expense{count === 1 ? '' : 's'}</small></div>
        <div className="card stat enter" style={stagger(1)}><span className="stat-label">Biggest</span><span className="stat-n">{money(Math.max(0, ...group.expenses.map((x) => x.amount)), cur)}</span><small className="muted">{count ? group.expenses.reduce((a, b) => (b.amount > a.amount ? b : a)).title : 'Nothing yet'}</small></div>
        <div className="card stat enter" style={stagger(2)}><span className="stat-label">Per day</span><span className="stat-n">{money(daysSpan ? Math.round(total / daysSpan) : 0, cur)}</span><small className="muted">over {daysSpan} day{daysSpan === 1 ? '' : 's'}</small></div>
      </div> : <div className="cards">
        <div className="card stat enter" style={stagger(0)}><span className="stat-label">Group spent</span><span className="stat-n"><AnimatedNumber value={total} format={(n) => money(n, cur)} /></span><small className="muted">{group.members.length} people</small></div>
        <div className="card stat enter" style={stagger(1)}><span className="stat-label">Your share</span><span className="stat-n">{money(mine, cur)}</span><small className="muted">You paid {money(sum.paid[ME] ?? 0, cur)}</small></div>
        <div className={`card stat enter ${myNet > 0 ? 'tint-ok' : myNet < 0 ? 'tint-bad' : ''}`} style={stagger(2)}><span className="stat-label">{myNet > 0 ? 'You get back' : myNet < 0 ? 'You owe' : 'Your balance'}</span><span className="stat-n">{money(Math.abs(myNet), cur)}</span><small className="muted">{myNet === 0 ? 'All square' : myNet > 0 ? 'from the others' : 'to the others'}</small></div>
      </div>}

      {!group.archived && (
        <div className="card quick-add enter" style={stagger(3)}>
          <form className="qa-line" onSubmit={(e) => { e.preventDefault(); quickAdd() }}>
            <input ref={box} value={text} onChange={(e) => { setText(e.target.value); setBad(false) }} placeholder="e.g. Dinner 1800" aria-label="What and how much" aria-invalid={bad || undefined} className={bad ? 'bad' : ''} autoComplete="off" enterKeyHint="done" />
            <button className="btn primary" type="submit" disabled={!parsed || !among.length}>Add</button>
          </form>
          {!solo && <><div className="qa-opts">
            <span className="qa-label">Paid by</span>
            <div className="chip-row">{group.members.map((m) => <button type="button" key={m.id} aria-pressed={paidBy === m.id} className={paidBy === m.id ? 'seg-btn on' : 'seg-btn'} onClick={() => setPaidBy(m.id)}>{memberName(group, m.id)}</button>)}</div>
          </div>
          <div className="qa-opts">
            <span className="qa-label">Split</span>
            <div className="chip-row">
              <button type="button" aria-pressed={all} className={all ? 'seg-btn on' : 'seg-btn'} onClick={() => setAmong(all ? [] : ids)}>Everyone</button>
              {group.members.map((m) => <button type="button" key={m.id} aria-pressed={!all && among.includes(m.id)} className={!all && among.includes(m.id) ? 'seg-btn on' : 'seg-btn'} onClick={() => (all ? setAmong([m.id]) : toggle(m.id))}>{memberName(group, m.id)}</button>)}
            </div>
          </div></>}
          <p className="hint qa-hint">
            <span>{parsed && solo ? <>Adds <b>{parsed.title}</b> {money(parsed.amount, cur)} for today.</> : parsed ? <>Adds <b>{parsed.title}</b> {money(parsed.amount, cur)}, paid by {memberName(group, paidBy).toLowerCase() === 'you' ? 'you' : memberName(group, paidBy)}, {among.length ? `${money(parsed.amount / among.length, cur)} each for ${all ? 'everyone' : among.map((v) => memberName(group, v)).join(', ')}` : 'pick who shares it'}.</> : bad ? <span className="warn-text">Type what it was and the amount, e.g. Petrol 2500.</span> : <>Type what it was and how much. Amounts like 2.5k work.</>}</span>
            <button type="button" className="linklike link" onClick={() => setForm({})}>More options</button>
          </p>
        </div>
      )}

      <div className={solo ? 'group-cols solo' : 'two-col group-cols'}>
        {!solo && <div className="card enter" style={stagger(4)}>
          <h3 className="sub-title">Settle up</h3>
          {transfers.length === 0 ? <p className="muted">{group.expenses.length ? 'Everyone is square.' : 'Add expenses to see who owes whom.'}</p> : (
            <ul className="settle-list">
              {transfers.map((t, k) => (
                <li key={k}>
                  <span><b>{memberName(group, t.from)}</b> {t.from === ME ? 'pay' : 'pays'} <b>{memberName(group, t.to)}</b></span>
                  <b className="amount">{money(t.amount, cur)}</b>
                  <button className="btn ghost sm" onClick={() => record(t)}>Paid</button>
                </li>
              ))}
            </ul>
          )}
          {mineT.length > 0 && <p className="hint settle-hint">Not paying now? <button className="linklike link" onClick={async () => {
            if (!(await ask({ title: 'Move to Owed?', body: `Your part (${mineT.map((t) => `${memberName(group, t.from)} to ${memberName(group, t.to)} ${money(t.amount, cur)}`).join(', ')}) moves to the Owed list, and is marked settled here.`, ok: 'Move' }))) return
            let n = 0
            update((d) => { d.people ??= []; n = moveToOwed(group, transfers, d) })
            toast(`${n} moved to Owed`)
          }}>Move your part to Owed</button></p>}
          <h3 className="sub-title">Each person</h3>
          <table className="member-table">
            <thead><tr><th>Person</th><th>Paid</th><th>Share</th><th>Balance</th></tr></thead>
            <tbody>{group.members.map((m) => {
              const b = net[m.id] ?? 0
              return <tr key={m.id}><td>{memberName(group, m.id)}</td><td>{money(sum.paid[m.id] ?? 0, cur)}</td><td>{money(sum.share[m.id] ?? 0, cur)}</td><td className={b > 0 ? 'up' : b < 0 ? 'down' : 'muted'}>{b > 0 ? '+' : b < 0 ? '−' : ''}{money(Math.abs(b), cur)}</td></tr>
            })}</tbody>
          </table>
          <p className="hint">+ gets money back, − still has to pay.</p>
        </div>}
        <div className="card enter" style={stagger(5)}>
          <h3 className="sub-title">Expenses <span className="cap muted">{count}</span></h3>
          {days.length === 0 ? <p className="muted">Nothing added yet. Type the first one above, like "Train tickets 3200".</p> : days.map((dd) => (
            <div key={dd.date} className="gx-day">
              <h4 className="gx-date">{nice(dd.date, true)}</h4>
              <ul className="gx-list">{dd.items.map((x) => {
                const s = expenseShares(x, ids)
                const n = Object.keys(s).length
                return (
                  <li key={x.id}>
                    <button className={`linklike gx-row ${x.kind === 'settle' ? 'settle' : ''}`} onClick={() => setForm({ x })}>
                      <span className="gx-main">
                        <span className="gx-title">{x.kind === 'settle' ? `${memberName(group, x.paidBy)} paid ${memberName(group, x.to ?? '')}` : x.title}</span>
                        <span className="gx-sub">{x.kind === 'settle' ? x.title : solo ? '' : `${memberName(group, x.paidBy)} paid · ${x.shares && Object.keys(x.shares).length ? 'exact split' : n === ids.length ? 'everyone' : `${n} of ${ids.length}`}${s[ME] ? ` · your part ${money(s[ME], cur)}` : ''}`}</span>
                      </span>
                      <b className="gx-amt">{money(x.amount, cur)}</b>
                    </button>
                  </li>
                )
              })}</ul>
            </div>
          ))}
          {!group.archived && !solo && <button className="btn ghost sm" onClick={() => setForm({ settle: { kind: 'settle', among: undefined, paidBy: ids.find((v) => v !== ME) ?? ME, to: ME } })}>Record a payment</button>}
        </div>
      </div>
      {form && <GroupExpenseForm group={group} expense={form.x} start={form.settle} onClose={() => setForm(null)} />}
      {editing && <GroupForm group={group} onClose={() => setEditing(false)} onSaved={(id) => { if (!id) onBack() }} />}
    </div>
  )
}

export function GroupsView({ adding, setAdding, openId, setOpenId }: { adding: boolean; setAdding: (v: boolean) => void; openId: string | null; setOpenId: (id: string | null) => void }) {
  const { state } = useApp()
  const cur = state.settings.currency
  const groups = state.groups ?? []
  const [showDone, setShowDone] = useState(false)
  const open = groups.find((g) => g.id === openId)
  if (open) return (
    <>
      <GroupDetail group={open} onBack={() => setOpenId(null)} />
      {adding && <GroupForm onClose={() => setAdding(false)} onSaved={(id) => id && setOpenId(id)} />}
    </>
  )
  const live = groups.filter((g) => !g.archived)
  const done = groups.filter((g) => g.archived)
  const card = (g: ExpenseGroup, k: number) => {
    const b = groupBalances(g)[ME] ?? 0
    return (
      <button key={g.id} className={`card group-card lift enter ${g.archived ? 'done' : ''}`} style={stagger(k)} onClick={() => setOpenId(g.id)}>
        <span className="group-card-head"><LineIcon name="suitcase" size={20} /><b>{g.name}</b></span>
        <span className="muted small">{g.members.length === 1 ? 'Just you' : g.members.map((m) => (m.id === ME ? 'You' : m.name)).join(', ')}</span>
        <span className="group-card-nums"><span><span className="cap muted">Spent</span> {money(groupTotal(g), cur)}</span>
          {g.members.length === 1 ? <span className="muted">{g.expenses.length} expense{g.expenses.length === 1 ? '' : 's'}</span> : <span className={b > 0 ? 'up' : b < 0 ? 'down' : 'muted'}>{b > 0 ? `You get back ${money(b, cur)}` : b < 0 ? `You owe ${money(-b, cur)}` : 'All square'}</span>}</span>
      </button>
    )
  }
  return (
    <>
      {groups.length === 0 ? (
        <Empty place="money-groups" text={'Going on a trip or sharing a flat? Make a group, add your friends and type each expense as it happens. Remember works out who owes whom. A "Just me" group keeps your own spending for one thing together.'} action={{ onClick: () => setAdding(true) }} />
      ) : (
        <>
          <p className="muted small group-explain">Split costs for trips and shared homes. Settle up when you are back.</p>
          {live.length > 0 ? <div className="group-grid">{live.map(card)}<button className="group-new" onClick={() => setAdding(true)}><LineIcon name="plus" size={18} />New group</button></div> : <p className="muted">No open groups.</p>}
          {done.length > 0 && <button className="linklike link small more-link" onClick={() => setShowDone(!showDone)}>{showDone ? 'Hide' : 'Show'} finished ({done.length})</button>}
          {showDone && <div className="group-grid">{done.map(card)}</div>}
        </>
      )}
      {adding && <GroupForm onClose={() => setAdding(false)} onSaved={(id) => id && setOpenId(id)} />}
    </>
  )
}
