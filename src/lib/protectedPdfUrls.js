/**
 * Allow only known, same-origin Django routes that stream authorized PDF
 * documents. An allowlisted URL is NOT authorization: every Django endpoint
 * still validates the personal session or active, PIN-bound room board turn.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const classFile = new RegExp('^/api/resources/' + UUID + '/(?:file|rendered)/$', 'i')
const boardTeacherFile = new RegExp(
  '^/api/classroom-access/(?:shifts|independent)/' + UUID + '/teaching/materials/' + UUID +
    '/(?:file|rendered)/$',
  'i',
)
const institutionMemoryFile = new RegExp(
  '^/api/institutions/' + UUID + '/memories/' + UUID +
    '/resources/' + UUID + '/(?:file|rendered)/$',
  'i',
)

export function isAllowedProtectedPdfUrl(fileUrl) {
  return typeof fileUrl === 'string' &&
    !/[\s\\]/.test(fileUrl) &&
    (classFile.test(fileUrl) ||
      institutionMemoryFile.test(fileUrl) ||
      boardTeacherFile.test(fileUrl))
}
