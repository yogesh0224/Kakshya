export function describeMissingRoute(pathname, authenticated) {
  if (!authenticated) return {
    title: 'Page not found',
    description: 'This link is incomplete or no longer exists. Sign in to see your own classes.',
    backTo: '/auth/login', backLabel: 'Sign in',
  }
  const isStudentClass = pathname.startsWith('/student/classes/')
  const isTeacherClass = pathname.startsWith('/classes/')
  if (isStudentClass) return {
    title: 'Class link not found',
    description: 'This class link may be outdated or invalid. If you are not enrolled, ask the teacher for a current invitation. A missing page does not grant class access.',
    backTo: '/student/classes', backLabel: 'Your joined classes',
  }
  if (isTeacherClass) return {
    title: 'Teaching class link not found',
    description: 'This teaching class address may be outdated or incomplete. Open your teaching class list to find the current lesson.',
    backTo: '/classes?view=teaching', backLabel: 'Teaching classes',
  }
  return {
    title: 'Page not found',
    description: 'This link may be outdated, incomplete, or no longer available.',
    backTo: '/classes', backLabel: 'Open classes',
  }
}

