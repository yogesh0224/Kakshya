// Application validation belongs to this flow, not the shared account/session API.
// Django remains authoritative for email verification, duplicate requests and grants.
export function validateInstitutionDraft({ name, email, seats, message = '' }) {
  const institution_name = String(name || '').trim()
  const contact_email = String(email || '').trim()
  const rawSeats = String(seats ?? '').trim()
  const note = String(message || '').trim()
  const requested_teacher_seats = Number(rawSeats)
  const errors = {}
  if (institution_name.length < 2 || institution_name.length > 180) {
    errors.name = 'Enter your school or college name (2–180 characters).'
  }
  if (contact_email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact_email)) {
    errors.email = 'Enter a valid school contact email.'
  }
  if (!/^[0-9]{1,5}$/.test(rawSeats) || !Number.isInteger(requested_teacher_seats) ||
      requested_teacher_seats < 1 || requested_teacher_seats > 500) {
    errors.seats = 'Enter an estimated number of teachers between 1 and 500.'
  }
  if (note.length > 1000) {
    errors.message = 'Keep your note under 1,000 characters.'
  }
  return {
    ok: Object.keys(errors).length === 0,
    errors,
    values: { institution_name, contact_email, requested_teacher_seats, message: note },
  }
}

export function getInstitutionApplicantState({ loading, error, history }) {
  if (loading) return 'loading'
  if (error) return 'unavailable'
  if (history.some((item) => item.status === 'pending')) return 'pending'
  if (history[0]?.status === 'approved') return 'approved'
  return 'applying'
}
