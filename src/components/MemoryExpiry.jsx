const deadline = new Intl.DateTimeFormat(undefined, {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
})

export default function MemoryExpiry({ expiresAt }) {
  if (!expiresAt || !Number.isFinite(Date.parse(expiresAt))) return null
  return (
    <small className="block text-xs font-normal text-muted">
      Available until {deadline.format(new Date(expiresAt))}
    </small>
  )
}
