// Only known, fixed inbox destinations. Do not derive a URL from an email
// address: school domains often have separate mail systems, and doing so
// could send users to an unrelated or unsafe site.
const PROVIDERS = {
  'gmail.com': { label: 'Open Gmail', url: 'https://mail.google.com/mail/u/0/#all' },
  'googlemail.com': { label: 'Open Gmail', url: 'https://mail.google.com/mail/u/0/#all' },
  'outlook.com': { label: 'Open Outlook', url: 'https://outlook.live.com/mail/0/' },
  'hotmail.com': { label: 'Open Outlook', url: 'https://outlook.live.com/mail/0/' },
  'live.com': { label: 'Open Outlook', url: 'https://outlook.live.com/mail/0/' },
  'yahoo.com': { label: 'Open Yahoo Mail', url: 'https://mail.yahoo.com/' },
  'ymail.com': { label: 'Open Yahoo Mail', url: 'https://mail.yahoo.com/' },
}

export function inboxForEmail(email) {
  if (typeof email !== 'string') return null
  const normalized = email.trim().toLowerCase()
  if (normalized.indexOf('@') !== normalized.lastIndexOf('@')) return null
  const domain = normalized.split('@')[1]
  return Object.prototype.hasOwnProperty.call(PROVIDERS, domain)
    ? PROVIDERS[domain]
    : null
}
