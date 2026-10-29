// A topic name alone is not evidence that a class has been scheduled.
// Don't dedicate a large block to unconfirmed sessions on the student home.
export function hasUpcomingStudentClass(nextLabel) {
  const label = String(nextLabel || '').trim()
  if (!label) return false
  return !/^(?:no\s+(?:class|session|upcoming|scheduled)|not\s+scheduled|nothing\s+scheduled|schedule\s+pending|schedule\s+unavailable|to\s+be\s+announced|tba|none)\b/i.test(label)
}

// Presentation-only cleanup: never change the original resource filename or URL.
export function readableStudentMaterialName(name) {
  return String(name || 'Untitled material').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim()
}
