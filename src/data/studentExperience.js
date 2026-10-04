export const studentExperience = {
  student: {
    name: 'Aarav Shrestha',
    initials: 'AS',
  },
  dateLabel: 'Sat, 3 Oct 2026',
  classes: [
    {
      id: 'dbms-tuition',
      title: 'DBMS Tuition',
      subject: 'Database Management Systems',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'live',
      liveTopic: 'Normalization',
      liveStarted: 'Started 12 min ago',
      nextLabel: 'Today · 6:00 PM – 7:00 PM',
      announcement: 'Please review the Normalization slides before class. We will solve more examples and do a short quiz.',
      resources: [
        { id: 'dbms-notes', name: 'DBMS Notes (Units 1–3).pdf', meta: '2.4 MB · PDF', type: 'pdf', access: 'downloadable', status: 'Available offline' },
        { id: 'normalization-slides', name: 'Normalization Slides.pptx', meta: '5.1 MB · Slides', type: 'slides', access: 'present-only', status: 'Visible during live class' },
        { id: 'er-diagram', name: 'ER Diagram (Full).png', meta: '1.2 MB · Image', type: 'image', access: 'class-visible', status: 'Shared by teacher' },
      ],
      assignment: {
        title: 'Normalization Practice',
        due: 'Due tomorrow · 8:00 PM',
        status: 'Not submitted',
      },
    },
    {
      id: 'bca-college-a',
      title: 'BCA 2nd Sem — College A',
      subject: 'Computer Applications',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'upcoming',
      nextLabel: 'Today · 10:00 AM – 11:00 AM',
      nextTopic: 'ER Model & Normalization',
      announcement: 'Bring your ER model exercise sheet for the next class.',
      resources: [
        { id: 'er-model-notes', name: 'ER Model Notes.pdf', meta: '1.7 MB · PDF', type: 'pdf', access: 'downloadable', status: 'Available offline' },
      ],
      assignment: {
        title: 'ER Model Exercise',
        due: 'Due Monday · 6:00 PM',
        status: 'In progress',
      },
    },
    {
      id: 'web-tech-revision',
      title: 'Web Tech Revision',
      subject: 'Web Technologies',
      teacher: 'Suresh Adhikari',
      teacherInitials: 'SA',
      state: 'recent',
      nextLabel: 'Next class · Mon, 5 Oct · 2:00 PM',
      nextTopic: 'CSS Layouts',
      announcement: 'HTML Forms revision material is now available.',
      resources: [
        { id: 'html-forms', name: 'HTML Forms & Validation.pdf', meta: '1.8 MB · PDF', type: 'pdf', access: 'downloadable', status: 'Available offline' },
      ],
      assignment: null,
    },
  ],
  recent: [
    { id: 'r1', label: 'New material', title: 'ER Diagram (Full).png', className: 'DBMS Tuition', time: '1 hour ago' },
    { id: 'r2', label: 'Announcement', title: 'HTML Forms revision material is now available.', className: 'Web Tech Revision', time: 'Yesterday' },
  ],
}

export function getStudentClass(classId) {
  return studentExperience.classes.find((item) => item.id === classId) || studentExperience.classes[0]
}
