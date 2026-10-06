function normalizedKind(resource) {
  return resource?.kind || resource?.type || 'pdf'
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

  return {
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
    format: 'resource-placeholder',
    eyebrow:
      kind === 'slides'
        ? 'Presentation'
        : kind === 'image'
          ? 'Image'
          : kind === 'link'
            ? 'External reference'
            : 'Document',
    title: resourceName,
    body:
      kind === 'link'
        ? 'This reference was used during the live explanation.'
        : 'This classroom copy preserves the resource identity, position, and teacher marks captured during the live session.',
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
