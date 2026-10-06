function normalizedKind(resource) {
  return resource?.kind || resource?.type || 'pdf'
}

export function buildTeachingContextSnapshot(resource, page = 1) {
  const kind = normalizedKind(resource)
  const sourceVersion = resource?.version || null
  const resourceId = resource?.id || ''

  const base = {
    resourceId,
    resourceName: resource?.name || 'Class resource',
    resourceKind: kind,
    page: Number(page || 1),
    sourceVersion,
    sourceIdentity: resourceId + '@' + (sourceVersion || 'captured'),
    sourceUpdatedAt: resource?.updatedAt || null,
    sourceUrl:
      resource?.versionUrls?.[sourceVersion] ||
      resource?.downloadUrl ||
      null,
    capturedAt: new Date().toISOString(),
  }

  if (kind === 'slides') {
    return {
      ...base,
      format: 'teaching-slide',
      eyebrow: 'Normalization',
      title: 'Second Normal Form (2NF)',
      body: 'A relation is in 2NF when it is already in 1NF and every non-key attribute depends on the whole candidate key.',
      before: 'StudentCourse(StudentID, CourseID, StudentName, CourseName)',
      after: 'Student(StudentID, StudentName) · Course(CourseID, CourseName)',
      accent: 'orange',
    }
  }

  if (kind === 'image') {
    return {
      ...base,
      format: 'er-diagram',
      eyebrow: 'Entity relationship model',
      title: 'ER Diagram',
      entities: [
        { id: 'student', title: 'STUDENT', detail: 'StudentID · Name · Email' },
        { id: 'course', title: 'COURSE', detail: 'CourseID · Title · Credit' },
        { id: 'enrollment', title: 'ENROLLMENT', detail: 'StudentID · CourseID · Grade' },
      ],
    }
  }

  if (kind === 'link') {
    return {
      ...base,
      format: 'external-reference',
      eyebrow: 'External teaching resource',
      title: resource?.name || 'Teacher reference',
      body: 'This reference was used as part of the explanation during class.',
    }
  }

  return {
    ...base,
    format: 'teaching-note',
    eyebrow: 'Database Management Systems',
    title: '2.3 Normalization',
    body: 'Normalization organizes attributes and relationships so the database avoids unnecessary duplication while preserving meaningful dependencies.',
    calloutTitle: 'Functional dependency',
    calloutBody: 'If attribute A determines attribute B, we write A → B. Candidate keys and partial dependencies help determine the correct normal form.',
    concepts: [
      { title: '1NF', detail: 'Atomic values' },
      { title: '2NF', detail: 'No partial dependency' },
      { title: '3NF', detail: 'No transitive dependency' },
    ],
  }
}

export function resolveTeachingContextSnapshot(artifact) {
  if (artifact?.contextSnapshot) return artifact.contextSnapshot

  return buildTeachingContextSnapshot(
    {
      id: artifact?.resourceId,
      name: artifact?.resourceName,
      kind: artifact?.resourceKind,
      type: artifact?.resourceKind,
    },
    artifact?.page || 1,
  )
}
