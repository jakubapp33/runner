import { useSync } from '../lib/sync'
import { Icon } from './Icon'

/** stan pobierania ze Stravy */
export function SyncBanner({ quietWhenDone = true }: { quietWhenDone?: boolean }) {
  const s = useSync()
  if (s.phase === 'idle' || (quietWhenDone && s.phase === 'done')) return null
  const pct = s.total ? Math.round((s.done / s.total) * 100) : 0
  return (
    <div className={'banner' + (s.phase === 'error' ? ' bad' : s.phase === 'paused' ? ' warn' : '')} role="status" aria-live="polite">
      {s.running ? <span className="spin" /> : <Icon name={s.phase === 'error' ? 'info' : s.phase === 'paused' ? 'clock' : 'check'} size={18} />}
      <div className="spacer">
        <div>{s.message}</div>
        {s.phase === 'details' && s.total > 0 && (
          <div className="progress" style={{ marginTop: 6 }}>
            <i style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </div>
  )
}
