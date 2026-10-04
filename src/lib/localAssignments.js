import { assignmentSeed } from '../data/assignmentData'

const ASSIGNMENTS_KEY = 'kakshya:assignments:v1'
const SUBMISSIONS_KEY = 'kakshya:student-submissions:v1'
const STUDENT_ID = 'aarav-shrestha'

function readJson(key, fallback) {
  if (typeof window === 'undefined') return fallback

  try {
    const raw = window.localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key, value) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(key, JSON.stringify(value))
}

export function getAssignments(classId) {
  const stored = readJson(ASSIGNMENTS_KEY, null)
  const assignments = Array.isArray(stored) ? stored : assignmentSeed
  return classId ? assignments.filter((assignment) => assignment.classId === classId) : assignments
}

export function getAssignment(assignmentId) {
  return getAssignments().find((assignment) => assignment.id === assignmentId) || null
}

export function createAssignment(input) {
  const current = getAssignments()
  const assignment = {
    id: 'assignment-' + Date.now(),
    classId: input.classId,
    title: input.title.trim(),
    instructions: input.instructions.trim(),
    dueAt: input.dueAt,
    dueLabel: input.dueLabel,
    status: 'published',
    resourceRefs: input.resourceRefs || [],
    createdAt: new Date().toISOString(),
    submissionSummary: { submitted: 0, pending: input.studentCount || 0 },
  }

  writeJson(ASSIGNMENTS_KEY, [assignment, ...current])
  return assignment
}

const seedSubmissions = {
  [STUDENT_ID + ':html-forms-reflection']: {
    id: 'submission-html-forms-reflection',
    assignmentId: 'html-forms-reflection',
    studentId: STUDENT_ID,
    state: 'submitted',
    text: 'Client-side validation improves feedback, but it should never replace server validation.',
    files: [],
    updatedAt: '2026-09-30T17:32:00',
    submittedAt: '2026-09-30T17:32:00',
  },
}

function readSubmissions() {
  const stored = readJson(SUBMISSIONS_KEY, null)
  if (!stored || typeof stored !== 'object') return seedSubmissions
  return stored
}

export function getStudentSubmission(assignmentId) {
  const submissions = readSubmissions()
  return submissions[STUDENT_ID + ':' + assignmentId] || null
}

export function saveStudentDraft(assignmentId, patch) {
  const submissions = readSubmissions()
  const key = STUDENT_ID + ':' + assignmentId
  const previous = submissions[key] || {
    id: 'submission-' + assignmentId,
    assignmentId,
    studentId: STUDENT_ID,
    state: 'draft',
    text: '',
    files: [],
    updatedAt: null,
    submittedAt: null,
  }

  const next = {
    ...previous,
    ...patch,
    state: previous.state === 'submitted' ? 'submitted' : 'draft',
    updatedAt: new Date().toISOString(),
  }

  submissions[key] = next
  writeJson(SUBMISSIONS_KEY, submissions)
  return next
}

export function submitStudentAssignment(assignmentId) {
  const submissions = readSubmissions()
  const key = STUDENT_ID + ':' + assignmentId
  const previous = submissions[key] || {
    id: 'submission-' + assignmentId,
    assignmentId,
    studentId: STUDENT_ID,
    text: '',
    files: [],
  }

  const next = {
    ...previous,
    state: 'submitted',
    submittedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }

  submissions[key] = next
  writeJson(SUBMISSIONS_KEY, submissions)
  return next
}

export function getAssignmentStudentState(assignment) {
  const submission = getStudentSubmission(assignment.id)
  if (submission?.state === 'submitted') return 'submitted'
  if (submission?.text?.trim() || submission?.files?.length) return 'draft'

  const due = new Date(assignment.dueAt).getTime()
  if (Number.isFinite(due) && due < Date.now()) return 'past'
  return 'not-started'
}
