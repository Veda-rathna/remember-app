import './critical.css'

/** One muted accent "!" after the title. The reason stays in the aria-label. */
export function CritMark({ reason }: { reason?: string }) {
  return <span className="crit-mark" role="img" aria-label={reason ? `Critical: ${reason}` : 'Critical'} title={reason}> !</span>
}
