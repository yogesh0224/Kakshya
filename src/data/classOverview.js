export const classOverviewData = {
  'dbms-tuition': {
    id: 'dbms-tuition',
    name: 'DBMS Tuition',
    subject: 'Database Management Systems',
    institution: 'College A',
    students: 12,
    classCode: '7K4B9D',
    nextClass: {
      label: 'Today',
      time: '6:00 PM – 7:00 PM',
      lastTaught: 'Normalization',
      lastPosition: 'page 14',
    },
    announcement: {
      text: 'Please review the Normalization slides before today’s class. We will solve more examples and do a short quiz.',
      posted: 'Posted 2 hours ago',
    },
    resources: [
      {
        id: 'dbms-notes',
        name: 'DBMS Notes (Units 1–3).pdf',
        meta: '2.4 MB · PDF · Added 12 Apr 2025',
        type: 'pdf',
      },
      {
        id: 'normalization-slides',
        name: 'Normalization Slides.pptx',
        meta: '5.1 MB · PPTX · Added 20 Apr 2025',
        type: 'slides',
      },
      {
        id: 'er-diagram',
        name: 'ER Diagram (Full).png',
        meta: '1.2 MB · PNG · Added 18 Apr 2025',
        type: 'image',
      },
    ],
    studentsPreview: ['AR', 'PK', 'RM', 'NS', 'KV'],
    recentActivity: [
      {
        id: 'conducted',
        type: 'class',
        title: 'Class conducted',
        detail: 'Normalization — page 14',
        date: 'Tue, 22 Apr',
      },
      {
        id: 'resource',
        type: 'resource',
        title: 'Added resource',
        detail: 'Normalization Slides.pptx',
        date: 'Sun, 20 Apr',
      },
      {
        id: 'students',
        type: 'students',
        title: '2 new students joined',
        detail: '',
        date: 'Fri, 18 Apr',
      },
      {
        id: 'announcement',
        type: 'announcement',
        title: 'Announcement posted',
        detail: 'Please review the slides before…',
        date: 'Thu, 17 Apr',
      },
    ],
  },
}
