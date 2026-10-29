// Shared wording for resource permissions. Only "class-visible" is listed
// in the student's material browser; present-only works during live teaching.
export const resourceVisibilityOptions = [
  { value: 'teacher-private', label: 'Private to teachers', hint: 'Only teachers can open it. Students cannot see or download it.' },
  { value: 'present-only', label: 'Present during class', hint: 'Not in student materials. It can be shown during a live class.' },
  { value: 'class-visible', label: 'Share with students', hint: 'Enrolled students can open this material and, if supported, download it.' },
]
export function visibilityHint(value) {
  return resourceVisibilityOptions.find((option) => option.value === value)?.hint || ''
}
export function canStudentBrowseResource(resource) {
  return resource?.visibility === 'class-visible'
}
