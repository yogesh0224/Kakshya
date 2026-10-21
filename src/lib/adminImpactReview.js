// Keep consequence copy centralized so impactful admin actions cannot become opaque one-click mutations.
export function describeAdminImpact(kind, { subject = 'this record', field = '', before = '', after = '' } = {}) {
  const target = String(subject || 'this record')
  switch (kind) {
    case 'remove-roster-member':
      return `Remove ${target} from this institution? Their roster membership and associated institutional seat will be changed. Continue?`
    case 'institution-status':
      return `${after === 'active' ? 'Activate' : 'Pause'} ${target}? This changes the institution's operational availability. Continue?`
    case 'create-subscription':
      return `Create a ${String(after)} subscription for ${target}? This creates a new commercial and seat-access record. Continue?`
    case 'subscription-update':
      return `Update ${field.replaceAll('_', ' ')} for ${target} from "${String(before || 'none')}" to "${String(after || 'none')}"? This changes the stored subscription record and may affect seat availability. Continue?`
    case 'support-resolve':
      return `Resolve support case "${target}"? The resolution note will be visible in the case history. Continue?`
    case 'class-moderation':
      return `Change "${target}" from ${before} to ${after}? Suspending or archiving stops active teaching sessions, while class data is retained. The reason is audited. Continue?`
    default:
      throw new Error('Unknown admin action: ' + kind)
  }
}
