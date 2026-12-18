import { useState } from 'react'
import '../templates.css'
import { allTemplates, fromTask, toTask } from '../lib/templates'
import type { Task, TaskTemplate } from '../lib/types'
import { Empty, LineIcon, Modal, ask, touchOnly, useApp } from '../ui'
import { MoreMenu } from '../popover'
import { TaskForm } from './Tasks'

/** Pick a template: opens the task form filled in, or adds it to the Inbox as is. */
export function TemplatePicker({ onClose }: { onClose: () => void }) {
  const { state, update, toast } = useApp()
  const [preset, setPreset] = useState<Task | null>(null)
  const list = allTemplates(state)
  if (preset) return <TaskForm preset={preset} onClose={onClose} />
  const make = (tpl: TaskTemplate) => toTask(tpl, { reminders: state.settings.taskReminders })
  const useAsIs = (tpl: TaskTemplate) => {
    const t = { ...make(tpl), inbox: true }
    update((d) => { d.tasks.unshift(t) })
    toast('Added to Inbox')
    onClose()
  }
  return (
    <Modal title="Task from template" onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Cancel</button></>}>
      {list.length === 0 ? <Empty title="No templates yet" text="Open any task and choose Save as template." /> : (
        <ul className="tpl-list">
          {list.map((tpl) => (
            <li key={tpl.id} className="tpl-row">
              <button className="btn ghost tpl-pick" onClick={() => setPreset(make(tpl))}>
                <b>{tpl.name}</b><small>{tpl.steps.length} {tpl.steps.length === 1 ? 'step' : 'steps'}</small>
              </button>
              <button className="btn ghost sm" onClick={() => useAsIs(tpl)}>Use as is</button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

/** Footer button for the task form: asks for a name inline, then saves the task as a template. */
export function SaveAsTemplate({ task }: { task: Task }) {
  const { update, toast } = useApp()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  if (!task.title.trim()) return null
  if (!open) return <button className="btn ghost tpl-save-btn" aria-label="Save as template" onClick={() => { setName(task.title.trim()); setOpen(true) }}><LineIcon name="copy" size={18} /><span className="btn-text"> Save as template</span></button>
  const save = () => {
    const tpl = fromTask(task, name)
    update((d) => { d.templates.push(tpl) })
    toast('Template saved')
    setOpen(false)
  }
  return (
    <span className="tpl-save">
      <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && save()} placeholder="Template name" aria-label="Template name" autoFocus />
      <button className="btn primary" onClick={save} disabled={!name.trim()}>Save template</button>
      <button className="btn ghost" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  )
}

/** Settings section: rename and delete templates. */
export function TemplateSettings() {
  const { state, update, toast } = useApp()
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const list = allTemplates(state)
  const rename = (tpl: TaskTemplate) => {
    const n = name.trim()
    if (!n) return
    update((d) => {
      const own = d.templates.find((x) => x.id === tpl.id)
      if (own) own.name = n
      else {
        // a starter becomes the user's own copy once renamed
        d.templates.push({ ...tpl, name: n, id: tpl.id, starter: undefined })
        d.settings.hiddenStarters = [...(d.settings.hiddenStarters ?? []), tpl.id]
      }
    })
    setEditing(null)
  }
  const remove = async (tpl: TaskTemplate) => {
    if (!(await ask({ title: `Delete "${tpl.name}"?`, body: 'Tasks already made from it are not changed.', ok: 'Delete', danger: true }))) return
    update((d) => {
      if (tpl.starter) d.settings.hiddenStarters = [...(d.settings.hiddenStarters ?? []), tpl.id]
      else d.templates = d.templates.filter((x) => x.id !== tpl.id)
    })
    toast('Template deleted')
  }
  return (
    <>
      <h2 className="st-h">Templates</h2>
      <div className="card st-card">
        {list.length === 0 ? <div className="st-row"><span className="st-desc">No templates yet. Open a task and choose Save as template.</span></div> : list.map((tpl) => (
          editing === tpl.id ? (
            <div key={tpl.id} className="st-row st-rename">
              <input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename(tpl)} aria-label="Template name" autoFocus={!touchOnly()} />
              <span className="st-ctl">
                <button className="btn primary sm" onClick={() => rename(tpl)} disabled={!name.trim()}>Save</button>
                <button className="btn ghost sm" onClick={() => setEditing(null)}>Cancel</button>
              </span>
            </div>
          ) : (
            <div key={tpl.id} className="st-row">
              <div className="st-text"><span className="st-label">{tpl.name}</span><span className="st-desc">{tpl.steps.length} {tpl.steps.length === 1 ? 'step' : 'steps'}</span></div>
              <MoreMenu label={`More for ${tpl.name}`} items={[
                { label: 'Rename', icon: 'tag', onClick: () => { setName(tpl.name); setEditing(tpl.id) } },
                { label: 'Delete', icon: 'close', danger: true, onClick: () => void remove(tpl) },
              ]} />
            </div>
          )
        ))}
      </div>
    </>
  )
}
