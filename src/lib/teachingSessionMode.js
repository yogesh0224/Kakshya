export const TEACHING_MODES = {
  classroom: {
    id: 'classroom',
    label: 'In classroom',
    shortLabel: 'Classroom',
    description: 'Smartboard or classroom screen',
    requiresLiveConnection: false,
    requiresMicrophone: false,
    studentAction: 'Follow class',
  },
  online: {
    id: 'online',
    label: 'Online',
    shortLabel: 'Online',
    description: 'Remote students',
    requiresLiveConnection: true,
    requiresMicrophone: true,
    studentAction: 'Join class',
  },
  hybrid: {
    id: 'hybrid',
    label: 'Hybrid',
    shortLabel: 'Hybrid',
    description: 'Room + remote students',
    requiresLiveConnection: true,
    requiresMicrophone: true,
    studentAction: 'Join class',
  },
}

// MVP release gate: keep all mode metadata for reading old sessions, but
// only let teachers start new in-person classes until remote media is reliable.
export function isTeachingModeAvailable(value) {
  return value === 'classroom'
}

export function normalizeTeachingMode(value) {
  return TEACHING_MODES[value] ? value : 'online'
}

export function getTeachingMode(value) {
  return TEACHING_MODES[normalizeTeachingMode(value)]
}

export function isClassroomTeaching(value) {
  return normalizeTeachingMode(value) === 'classroom'
}

export function supportsRemoteParticipation(value) {
  return normalizeTeachingMode(value) !== 'classroom'
}
