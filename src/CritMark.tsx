import { LineIcon } from './ui'
import './critical.css'

/** T8: small "Critical" pill; the first reason can follow as a muted line. */
export function CritMark({ reason }: { reason?: string }) {
  return <><span className="crit-pill"><LineIcon name="warn" size={12} />Critical</span>{reason && <span className="crit-why">{reason}</span>}</>
}
