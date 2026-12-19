// Reference-only outline, not a class assignment or a record of completed teaching.
// Source: Campus Book, 21 August 2022, reproducing the NCF 2076 curriculum.
// Only unambiguous unit allocations visible in the source are included.
export const NEB_CS_SOURCE = Object.freeze({
  url: 'https://learncampusbook.blogspot.com/2022/08/new-syllabus-computer-science-class-11.html',
  published: '2022-08-21',
  framework: 'National Curriculum Framework 2076',
  status: 'Reference outline; latest official edition not independently verified.',
})

const unit = (number, title, hours, topics) => Object.freeze({
  number, title, hours, topics: Object.freeze(topics),
})
const course = (grade, code, units) => Object.freeze({
  grade, code, subject: 'Computer Science', creditHours: 5,
  workingHours: 160, practicalHours: 80, units: Object.freeze(units),
})

export const NEB_CS_COURSES = Object.freeze([
  course(11, 'Com. 427', [
    unit(1, 'Computer system', 20, ['Computer evolution and types', 'Architecture, CPU and buses', 'Memory, peripherals and interfaces']),
    unit(2, 'Number system and Boolean logic', 11, ['Base conversion', 'Binary arithmetic and complements', 'Truth tables, gates and Boolean laws']),
    unit(3, 'Computer software and operating system', 12, ['Software categories', 'OS functions', 'Windows, Linux, UNIX and mobile OS']),
    unit(4, 'Application package', 5, ['Office tools', 'Domain-specific applications']),
    unit(5, 'Programming concepts and logics', null, ['Languages, translators and errors', 'Algorithms and control flow', 'C syntax, data types, arrays and strings']),
    unit(6, 'Web technology I', null, ['Browsers, search and CMS', 'HTML tags and attributes', 'CSS']),
    unit(7, 'Multimedia', 6, ['Text, graphics, sound, video and animation', 'Multimedia applications']),
    unit(8, 'Information security and cyber law', 10, ['Digital ethics and cybercrime', 'Security, intellectual property and signatures', 'Nepal cyber law and ICT policy']),
  ]),
  course(12, 'Com. 428', [
    unit(1, 'Database management system (DBMS)', 12, ['Database concepts and keys', 'DDL and DML', 'Models, normalization and security']),
    unit(2, 'Data communication and networking', 15, ['Communication modes and media', 'LAN, WAN and topologies', 'Network devices, OSI and IP addressing']),
    unit(3, 'Web technology II', null, ['Client and server scripting', 'JavaScript and events', 'PHP, SQL and database connectivity']),
    unit(4, 'Programming II', null, ['C functions and recursion', 'Structures, unions and pointers', 'File operations']),
    unit(5, 'Object-oriented programming (OOP)', null, ['OOP paradigms and features', 'Benefits and applications']),
    unit(6, 'Software process model', null, ['SDLC and development roles', 'Design, quality and process models']),
    unit(7, 'Recent trends in ICT', null, ['Emerging ICT technologies']),
  ]),
])

export function getNebCourse(grade) {
  return NEB_CS_COURSES.find(entry => String(entry.grade) === grade) || null
}

export function searchNebUnits(course, query = '') {
  if (!course) return []
  const words = String(query).trim().toLowerCase().split(/\s+/).filter(Boolean)
  return course.units.filter(entry => {
    const searchable = [entry.number, entry.title, ...entry.topics].join(' ').toLowerCase()
    return words.every(word => searchable.includes(word))
  })
}
