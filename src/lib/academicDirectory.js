const order = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })

export function academicDirectory(overview) {
  const classes = new Map(overview.classes.map((item) => [item.id, item]))
  const linked = new Set()
  const grades = overview.academics.grades
    .map((grade) => ({
      ...grade,
      sections: grade.sections
        .map((section) => {
          const students = new Map(),
            teachers = new Map()
          const roster = new Set((overview.academics.enrolled?.[section.id] || []).map(e => e.user))
          for (const person of overview.members || []) if (roster.has(person.id)) students.set(person.id,person)
          const subjects = section.subjects
            .map((item) => {
              linked.add(item.id)
              const classroom = classes.get(item.id)
              if (!classroom) return null
              for (const person of classroom.students) students.set(person.id, person)
              for (const person of classroom.teachers) teachers.set(person.id, person)
              return { ...item, classroom, teacher: classroom.teachers.map((t) => t.name).join(', ') }
            })
            .filter(Boolean)
            .sort(order)
          return {
            ...section,
            subjects,
            students: [...students.values()].sort(order),
            teachers: [...teachers.values()].sort(order),
          }
        })
        .sort(order),
    }))
    .sort(order)
  return {
    grades,
    available: overview.classes.filter((c) => !linked.has(c.id) && c.status === 'active').sort(order),
  }
}

export function weeklyPeriods(subjects, rules, day, today) {
  const byId = new Map(subjects.map((x) => [x.id, x.name]))
  return rules
    .flatMap((r) => {
      if (
        !r.enabled ||
        !byId.has(r.class_id) ||
        r.effective_from > today ||
        (r.effective_until && r.effective_until < today)
      )
        return []
      return (r.periods?.length ? r.periods : [r])
        .filter((p) => p.weekdays.includes(day))
        .map((p) => ({ ...p, classId: r.class_id, name: byId.get(r.class_id), room: r.room_name }))
    })
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
}
