import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { classDirectory,paginate,assignmentCandidates,canUnassignPerson,
  timetableTeacherCandidates,confirmedTeacherId } from '../src/lib/institutionClasses.js'
const member = (id, role='teacher', extra={}) => ({id,membership_id:id,role,active:true,is_active:true,
  assignment_eligibility:{allowed:true,role:role==='student'?'student':'teacher'},...extra})
test('assignment candidates exclude existing links, denied and unverified eligibility',()=>{
  const members=[member('a'),member('b','student'),member('c','teacher',{is_active:false}),member('d','teacher',{assignment_eligibility:{allowed:false,role:'teacher'}}),member('e','teacher',{assignment_eligibility:undefined}),member('f'),member('g','owner')]
  const result=assignmentCandidates(members,{teachers:[{id:'a'}],students:[],assignment_review:[{id:'f'}]})
  assert.deepEqual(result.eligible.map(p=>p.id),['b','g'])
  assert.deepEqual(result.unavailable.map(p=>p.id),['c','d','e'])
  assert.equal(result.verified,false)
  assert.equal(assignmentCandidates([member('a')],{}).verified,false)
  assert.equal(assignmentCandidates([member('a','student',{assignment_eligibility:{allowed:true,role:'teacher'}})],{assignment_review:[]}).verified,false)
  assert.equal(assignmentCandidates(members.filter(p=>p.id!=='e'),{assignment_review:[]}).verified,true)
})
test('class search and pagination are deterministic and do not mutate source',()=>{
  const classes=Array.from({length:45},(_,i)=>({id:String(i),name:'Grade '+String(i).padStart(2,'0'),subject:i===4?'Science':'Math'})).reverse()
  assert.equal(classDirectory(classes,'science').rows[0].id,'4')
  assert.equal(classDirectory(classes,'',99).rows.length,5)
  assert.equal(classDirectory(classes,'missing').total,0)
  assert.equal(classes[0].id,'44')
  assert.equal(paginate(Array.from({length:26},(_,i)=>i),2).rows.length,1)
})
test('unassignment matches protected creator and owner restrictions',()=>{
  const klass={created_by_id:'creator',status:'active'}
  assert.equal(canUnassignPerson({id:'creator'},member('creator'),klass,'owner'),false)
  assert.equal(canUnassignPerson({id:'owner'},member('owner','owner'),klass,'coordinator'),false)
  assert.equal(canUnassignPerson({id:'owner'},member('owner','owner'),klass,'owner'),true)
  assert.equal(canUnassignPerson({id:'other'},member('other'),{...klass,status:'archived'},'owner'),false)
  assert.equal(canUnassignPerson({id:'other'},member('other'),{},'owner'),false)
})
test('staff projection and write use shared policy and UI fails closed',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
  const api=read('backend/classrooms/institution_views.py'), ui=read('src/pages/InstitutionPage.jsx')
  assert.match(api,/def assignment_eligibility/)
  assert.match(api,/"assignment_eligibility": assignment_eligibility/)
  assert.match(api,/eligibility = assignment_eligibility/)
  assert.match(api,/if not member\.user\.is_active/)
  assert.match(ui,/!candidates\.verified/)
  assert.match(ui,/Assign teacher/)
  assert.match(ui,/Assign student/)
  assert.match(ui,/assignment_review/)
})

test('a class with no teachers can offer eligible institution teachers without including students or disabled accounts', () => {
  const classroom = { id: 'm11', status: 'active', teachers: [], students: [], assignment_review: [] }
  const members = [
    member('maya', 'teacher', { membership_id: 'link-1' }),
    member('learner', 'student'),
    member('paused', 'teacher', { active: false }),
    member('blocked', 'teacher', { assignment_eligibility: { allowed: false, role: 'teacher' } }),
  ]
  const choices = timetableTeacherCandidates(members, classroom)
  assert.deepEqual(choices.map((person) => person.id), ['maya'])
  assert.deepEqual(timetableTeacherCandidates(members, { ...classroom, teachers: [members[0]] }), [])
  assert.deepEqual(timetableTeacherCandidates(members, { ...classroom, assignment_review: [members[0]] }), [])
  assert.deepEqual(timetableTeacherCandidates(members, { ...classroom, status: 'archived' }), [])
  assert.deepEqual(timetableTeacherCandidates(members, { ...classroom, assignment_review: undefined }), [])
})

test('timetable uses the confirmed user ID only for the chosen class and teacher membership', () => {
  const teacher = member('user-1', 'teacher', { membership_id: 'membership-1' })
  const assignment = { classId: 'm11', membershipId: teacher.membership_id }
  const receipt = { class_id: 'm11', role: 'teacher', member: teacher }
  assert.equal(confirmedTeacherId(receipt, assignment, [teacher]), 'user-1')
  for (const invalid of [null, { ...receipt, class_id: 'm12' }, { ...receipt, role: 'student' },
    { ...receipt, member: { ...teacher, id: 'other' } }, { ...receipt, member: { ...teacher, membership_id: 'other' } }]) {
    assert.equal(confirmedTeacherId(invalid, assignment, [teacher]), null)
  }
})
