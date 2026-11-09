/**
 * Permit only the two Django endpoints that stream authenticated PDF bytes.
 * Institution replay uses its own scoped file route because the reviewer
 * might not have permission to access /api/resources/<id>/file/.
 *
 * Keep this an exact relative-path allowlist. Do not accept absolute URLs,
 * protocol-relative URLs, query strings, fragments, or arbitrary API paths.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const classFile = new RegExp('^/api/resources/' + UUID + '/(?:file|rendered)/$', 'i')
const boardTeacherFile = new RegExp(
  '^/api/classroom-access/shifts/' + UUID + '/teaching/materials/' + UUID +
    '/(?:file|rendered)/
  '^/api/institutions/' + UUID + '/memories/' + UUID +
    '/resources/' + UUID + '/(?:file|rendered)/$',
  'i',
)

export function isAllowedProtectedPdfUrl(fileUrl) {
  return typeof fileUrl === 'string' &&
    (classFile.test(fileUrl) || institutionMemoryFile.test(fileUrl) || boardTeacherFile.test(fileUrl))
}
,
  'i',
)
const institutionMemoryFile = new RegExp(
  '^/api/institutions/' + UUID + '/memories/' + UUID +
    '/resources/' + UUID + '/(?:file|rendered)/$',
  'i',
)

export function isAllowedProtectedPdfUrl(fileUrl) {
  return typeof fileUrl === 'string' &&
    (classFile.test(fileUrl) || institutionMemoryFile.test(fileUrl))
}
