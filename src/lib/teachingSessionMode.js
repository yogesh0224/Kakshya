export const TEACHING_MODES = {
  classroom: {
    id: 'classroom',
    label: 'In classroom',
    shortLabel: 'Classroom',
    description: 'Teach on the classroom screen or smart board. Kakshya records materials, writing, and whiteboards for the class notebook.',
    requiresLiveConnection: false,
    requiresMicrophone: false,
    studentAction: 'Follow class',
  },
  online: {
    id: 'online',
    label: 'Online',
    shortLabel: 'Online',
    description: 'Teach remotely. Students follow the teaching desk and can use live audio, questions, and hand raise.',
    requiresLiveConnection: true,
    requiresMicrophone: true,
    studentAction: 'Join class',
  },
  hybrid: {
    id: 'hybrid',
    label: 'Hybrid',
    shortLabel: 'Hybrid',
    description: 'Teach students in the room and online at the same time. The same teaching desk feeds both groups.',
    requiresLiveConnection: true,
    requiresMicrophone: true,
    studentAction: 'Join class',
  },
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
