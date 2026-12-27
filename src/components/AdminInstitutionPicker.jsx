import { ChevronRight } from 'lucide-react'

// Keep one selected record across wide and narrow layouts.
export default function AdminInstitutionPicker({ label, rows, selectedId, onSelect, busy }) {
  return (
    <>
      <div className="org-list" role="group" aria-label={label}>
        {rows.map(row => (
          <button key={row.id} type="button" disabled={busy}
            aria-pressed={selectedId === row.id} onClick={() => onSelect(row.id)}>
            <span>
              <strong>{row.name}</strong>
              <span>{row.description}</span>
              <small data-attention={row.attention}>{row.status}</small>
            </span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        ))}
      </div>
      <select className="org-select" aria-label={label} disabled={busy}
        value={selectedId} onChange={event => onSelect(event.target.value)}>
        {rows.map(row => <option key={row.id} value={row.id}>
          {row.name} · {row.description}
        </option>)}
      </select>
    </>
  )
}
