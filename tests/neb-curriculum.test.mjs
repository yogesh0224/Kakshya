import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NEB_CS_COURSES, NEB_CS_SOURCE, getNebCourse, searchNebUnits } from '../src/lib/nebCurriculum.js'
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('grade-specific reference catalog has distinct subject codes and sequential unit numbers', () => {
  assert.deepEqual(NEB_CS_COURSES.map(c => [c.grade, c.code, c.units.length]), [[11, 'Com. 427', 8], [12, 'Com. 428', 7]])
  for (const course of NEB_CS_COURSES) {
    assert.equal(course.workingHours, 160)
    assert.equal(course.creditHours, 5)
    assert.equal(course.practicalHours, 80)
    assert.deepEqual(course.units.map(u => u.number), Array.from({ length: course.units.length }, (_, i) => i + 1))
    assert.ok(course.units.every(u => u.topics.length && (u.hours === null || Number.isInteger(u.hours))))
  }
})
test('grade must be selected explicitly, never inferred from a classroom', () => {
  for (const value of [null, undefined, '', 'M68', 'SM87', '13', 11]) assert.equal(getNebCourse(value), null)
  assert.equal(getNebCourse('11').grade, 11)
  assert.equal(getNebCourse('12').grade, 12)
})
test('topic search is case-insensitive, grade-scoped and supports empty results', () => {
  const eleven = getNebCourse('11'), twelve = getNebCourse('12')
  assert.deepEqual(searchNebUnits(eleven, 'BOOLEAN').map(u => u.number), [2])
  assert.deepEqual(searchNebUnits(twelve, 'database normalization').map(u => u.number), [1])
  assert.deepEqual(searchNebUnits(eleven, 'normalization'), [])
  assert.equal(searchNebUnits(eleven, '  ').length, 8)
  assert.deepEqual(searchNebUnits(null, 'anything'), [])
})
test('uncertain unit allocations remain unknown and source is clearly attributed', () => {
  assert.equal(getNebCourse('11').units[4].hours, null)
  assert.equal(getNebCourse('11').units[5].hours, null)
  assert.equal(getNebCourse('12').units[2].hours, null)
  assert.equal(getNebCourse('11').units[0].hours, 20)
  assert.match(NEB_CS_SOURCE.url, /^https:\/\/learncampusbook\.blogspot\.com\//)
  assert.match(NEB_CS_SOURCE.status, /not independently verified/)
})
test('curriculum uses the existing teacher access boundary and does not write progress', () => {
  const app = read('src/App.jsx'), header = read('src/components/ClassWorkspaceHeader.jsx')
  const page = read('src/pages/ClassCurriculumPage.jsx')
  assert.match(app, /path="\/classes\/:classId\/curriculum" element=\{<RequireAuth><RequireTeachingEntitlement><RequireTeachingClassAccess><ClassCurriculumPage \/>/)
  assert.doesNotMatch(header, /label: 'Curriculum', suffix: '\/curriculum'/)
  assert.match(page, /getNebCourse\(params.get\('grade'\)\)/)
  assert.match(page, /No class progress is recorded/)
  assert.doesNotMatch(page, /localStorage|sessionStorage|requestKakshya|fetch\(/)
})
