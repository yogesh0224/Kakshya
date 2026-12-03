// Directory metadata does not carry PDF/PPTX page counts. The preview
// does. A late directory response must not overwrite already loaded
// pagination for the same authorized attachment with a default of one.
export function mergeLiveResourceMetadata(current, fresh) {
  const merged = { ...current, ...fresh }
  const count = Number(current?.pageCount)
  const freshCount = Number(fresh?.pageCount)
  const sameAsset = Boolean(current?.assetId && fresh?.assetId &&
    current.id === fresh.id && current.assetId === fresh.assetId &&
    current.classId === fresh.classId && current.ownerUserId === fresh.ownerUserId &&
    current.kind === fresh.kind)
  if (sameAsset && Number.isSafeInteger(count) && count > 0 &&
      !(Number.isSafeInteger(freshCount) && freshCount > 0)) {
    return { ...merged, total: count, pageCount: count }
  }
  // Do not inherit a previous attachment's count when authorization or
  // document identity changed, even if the classroom resource ID is reused.
  if (!sameAsset && !(Number.isSafeInteger(freshCount) && freshCount > 0)) {
    delete merged.pageCount
  }
  return merged
}
