// Extra fields on a task: tags, attachments, bill amount with autopay, and time spent focusing.
import { useMemo, useRef, useState } from 'react'
import { fmtDuration } from '../lib/focus'
import { allTags, normTag } from '../lib/search'
import { api } from '../lib/sync'
import { uid } from '../lib/engine'
import { base64Size, makeEntry, pendingAttachment, queueFile, removeQueued } from '../lib/outbox'
import type { Attachment, Task } from '../lib/types'
import { Field, LineIcon, useApp, ask } from '../ui'
import { AmountInput } from '../inputs'

export function TagInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { state } = useApp()
  const [text, setText] = useState('')
  const known = useMemo(() => allTags(state).map((t) => t.tag), [state])
  const add = (raw: string) => {
    const t = normTag(raw)
    if (t && !value.includes(t)) onChange([...value, t].slice(0, 12))
    setText('')
  }
  const sugg = known.filter((t) => !value.includes(t) && (!text || t.startsWith(normTag(text)))).slice(0, 6)
  return (
    <div className="tag-input">
      <div className="chips">
        {value.map((t) => <span key={t} className="chip tag-chip">#{t}<button type="button" className="icon-btn" aria-label={`Remove tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}><LineIcon name="close" size={14} /></button></span>)}
        <input value={text} onChange={(e) => { if (/[,\s]$/.test(e.target.value)) add(e.target.value); else setText(e.target.value) }} placeholder={value.length ? 'Add tag' : 'e.g. home, office, urgent'} aria-label="Add tag"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(text) } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)) }} onBlur={() => text && add(text)} />
      </div>
      {sugg.length > 0 && <div className="chips sugg">{sugg.map((t) => <button type="button" key={t} className="chip tag-chip ghost" onClick={() => add(t)}>#{t}</button>)}</div>}
    </div>
  )
}

const fmtSize = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`)

export function Attachments({ value, onChange, target }: { value: Attachment[]; onChange: (v: Attachment[]) => void; target?: { kind: 'task' | 'renewal'; id: string } }) {
  const { toast, user } = useApp()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const pick = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true)
    const added: Attachment[] = []
    for (const f of [...files].slice(0, 5)) {
      if (f.size > 3 * 1024 * 1024) { toast(`${f.name} is over 3 MB`); continue }
      try {
        const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] ?? ''); r.onerror = rej; r.readAsDataURL(f) })
        const type = f.type || 'application/octet-stream'
        const queue = async () => {
          const e = makeEntry({ id: uid(), userId: user?.id ?? '', name: f.name, type, data, target: target ?? { kind: 'task', id: '' } })
          await queueFile(e)
          added.push(pendingAttachment(e, base64Size(data)))
        }
        if (!navigator.onLine) await queue()
        else {
          try { added.push(await api.uploadFile(f.name, type, data)) }
          catch (e) { if ((e as { status?: number }).status === 0) await queue(); else throw e }
        }
      } catch (e) { toast((e as Error).message || `Could not upload ${f.name}`) }
    }
    if (added.length) onChange([...value, ...added])
    setBusy(false)
  }
  const remove = async (a: Attachment) => {
    if (!(await ask({ title: `Remove ${a.name}?`, body: a.pending ? 'The file is removed from this phone before it is uploaded.' : 'The file is deleted from your account.', ok: 'Remove', danger: true }))) return
    if (a.pending) await removeQueued(a.id).catch(() => {})
    else await api.deleteFile(a.id).catch(() => {})
    onChange(value.filter((x) => x.id !== a.id))
  }
  return (
    <div className="attach">
      {value.length > 0 && <ul className="attach-list">{value.map((a) => (
        <li key={a.id}>
          <LineIcon name={a.type.startsWith('image/') ? 'file' : 'clip'} size={16} />
          {a.pending
            ? <><span className="attach-wait">{a.name}</span><small className="muted">Waiting to upload</small></>
            : <><a href={`/api/attachments?id=${a.id}`} target="_blank" rel="noopener">{a.name}</a><small className="muted">{fmtSize(a.size)}</small></>}
          <button type="button" className="icon-btn" aria-label={`Remove ${a.name}`} onClick={() => remove(a)}><LineIcon name="close" size={14} /></button>
        </li>
      ))}</ul>}
      <button type="button" className="btn ghost sm" disabled={busy} onClick={() => input.current?.click()}><LineIcon name="clip" size={16} /> {busy ? 'Uploading…' : 'Attach file or photo'}</button>
      <input ref={input} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" onChange={(e) => { void pick(e.target.files); e.target.value = '' }} />
      <span className="hint"> Bills, receipts, warranty cards. Up to 3 MB each.</span>
    </div>
  )
}

export function TaskExtras({ t, set }: { t: Task; set: (p: Partial<Task>) => void }) {
  const { state, go } = useApp()
  const spent = (state.focusSessions ?? []).filter((x) => x.taskId === t.id).reduce((n, x) => n + x.minutes, 0)
  return (
    <>
      <Field label="Tags"><TagInput value={t.tags ?? []} onChange={(v) => set({ tags: v.length ? v : undefined })} /></Field>
      <div className="grid2">
        <Field label="Bill amount (optional)" hint="Shows under Money > Bills and is recorded when paid">
          <AmountInput currency={state.settings.currency} value={t.amount} onChange={(v) => set({ amount: v })} placeholder="e.g. 1,200" />
        </Field>
        <label className="check autopay-check"><input type="checkbox" checked={!!t.autopay} disabled={!t.amount} onChange={(e) => set({ autopay: e.target.checked || undefined })} /> Autopay (bank or card pays it; marked paid on the due date)</label>
      </div>
      <Field label="Attachments"><Attachments target={{ kind: 'task', id: t.id }} value={t.attachments ?? []} onChange={(v) => set({ attachments: v.length ? v : undefined })} /></Field>
      <p className="hint focus-line"><LineIcon name="timer" size={16} /> {spent ? `Time spent focusing: ${fmtDuration(spent)}.` : 'No focus time logged yet.'} <button type="button" className="linklike" onClick={() => go('track', 'timer')}>Open focus timer</button></p>
    </>
  )
}
