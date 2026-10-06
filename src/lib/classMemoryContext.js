const LEGACY_SYNTHETIC_FORMATS = new Set(['teaching-slide', 'teaching-note', 'er-diagram'])

function normalizedKind(resource) {
  return resource?.kind || resource?.type || 'pdf'
}

export function isLegacySyntheticTeachingSnapshot(snapshot) {
  return Boolean(snapshot?.format && LEGACY_SYNTHETIC_FORMATS.has(snapshot.format))
}

function isKnownDemoSnapshot(artifact, snapshot) {
  const resourceId = artifact?.resourceId || snapshot?.resourceId || ''
  const expectedFormat = {
    'normalization-slides': 'teaching-slide',
    'dbms-notes': 'teaching-note',
    'er-diagram': 'er-diagram',
  }[resourceId]

  return Boolean(expectedFormat && snapshot?.format === expectedFormat)
}

export function resolveTeachingMomentStrokes(entry, annotations = {}) {
  if (!entry) return []

  if (entry.kind === 'resource') {
    const key = (entry.resourceId || '') + ':' + Number(entry.page || 1)
    return annotations[key] || entry.strokes || []
  }

  if (entry.kind === 'whiteboard') {
    const key = 'whiteboard:' + (entry.boardId || '')
    return annotations[key] || entry.strokes || []
  }

  return entry.strokes || []
}

export function isResourceEligibleForClassMemory(resource) {
  const visibility = resource?.visibility || resource?.access || 'class-visible'
  return !['present-only', 'teacher-private'].includes(visibility)
}

export function buildTeachingContextSnapshot(resource, page = 1) {
  const kind = normalizedKind(resource)
  const sourceVersion = resource?.version || null
  const resourceId = resource?.id || ''
  const resourceName = resource?.name || 'Class resource'

  const base = {
    resourceId,
    resourceName,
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

  if (resourceId === 'normalization-slides') {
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

  if (resourceId === 'dbms-notes') {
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

  if (resourceId === 'er-diagram') {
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
      title: resourceName,
      body: 'This reference was used as part of the explanation during class.',
    }
  }

  return {
    ...base,
    format: 'resource-placeholder',
    eyebrow:
      kind === 'slides'
        ? 'Presentation'
        : kind === 'image'
          ? 'Image'
          : 'Document',
    title: resourceName,
    body: 'This classroom copy preserves the resource identity and position captured during the live session.',
  }
}

export function resolveTeachingContextSnapshot(artifact) {
  const snapshot = artifact?.contextSnapshot

  if (
    snapshot &&
    (!isLegacySyntheticTeachingSnapshot(snapshot) || isKnownDemoSnapshot(artifact, snapshot))
  ) {
    return snapshot
  }

  return buildTeachingContextSnapshot(
    {
      id: artifact?.resourceId || snapshot?.resourceId,
      name: artifact?.resourceName || snapshot?.resourceName,
      kind: artifact?.resourceKind || snapshot?.resourceKind,
      type: artifact?.resourceKind || snapshot?.resourceKind,
      version: snapshot?.sourceVersion || null,
      updatedAt: snapshot?.sourceUpdatedAt || null,
      downloadUrl: snapshot?.sourceUrl || null,
    },
    artifact?.page || snapshot?.page || 1,
  )
}
