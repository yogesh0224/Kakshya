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
