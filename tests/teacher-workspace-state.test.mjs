import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { verifiedTeacherWorkspace, verifiedDailyPin, approvalPreviewValid, teachingWindowLabel, verifiedShiftApprovalReceipt } from '../src/lib/teacherWorkspaceState.js'
const date='2026-11-28'
test('workspace and PIN must match institution and Nepal date',()=>{
 const workspace={id:'org',local_date:date,display_name:'School',classes:[{id:'a',name:'Class'}],shifts:[{id:'s',classroom_id:'a'}],pin_status:'issued'}
 assert.equal(verifiedTeacherWorkspace(workspace,'org',date),true)
 assert.equal(verifiedTeacherWorkspace(workspace,'other',date),false)
 assert.equal(verifiedTeacherWorkspace(workspace,'org','2026-11-29'),false)
 assert.equal(verifiedTeacherWorkspace({...workspace,shifts:[{id:'s',classroom_id:'b'}]},'org',date),false)
 assert.equal(verifiedDailyPin({local_date:date,pin:'0042'},date),'0042')
 assert.equal(verifiedDailyPin({local_date:'2026-11-27',pin:'0042'},date),'')
 assert.equal(verifiedDailyPin({local_date:date,pin:'123456'},date),'')
 assert.equal(teachingWindowLabel('cancelled'),'Cancelled')
 assert.equal(teachingWindowLabel('unknown'),'Status unavailable')
})
test('approval needs complete target identity, explicit confirmation and unexpired code',()=>{
 const now=Date.parse(date+'T03:00:00Z')
 const preview={shift_id:'shift-a',class_id:'class-a',institution_id:'org-a',teacher_id:'user-a',class_name:'Class',institution_name:'School',shift_label:'Morning',teacher_name:'Teacher',target_board:'101',board_transfer:false,confirmation_required:true,shift_start:date+'T03:00:00Z',shift_end:date+'T04:00:00Z',expires_at:date+'T03:01:00Z'}
 assert.equal(approvalPreviewValid(preview,now),true)
 assert.equal(approvalPreviewValid(preview,now+60000),false)
 assert.equal(approvalPreviewValid({...preview,target_board:''},now),false)
 assert.equal(approvalPreviewValid({...preview,confirmation_required:false},now),false)
 assert.equal(approvalPreviewValid({...preview,shift_end:preview.shift_start},now),false)
})
test('private PIN and approval reject late responses and ambiguous outcomes',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8')
 const teacher=read('src/pages/InstitutionTeacherWorkspacePage.jsx'), approval=read('src/pages/ClassShiftApprovalPage.jsx')
 assert.match(teacher, /key=\{orgId\}/)
 assert.match(teacher, /ticket !== manualVersion\.current/)
 assert.match(teacher, /document\.visibilityState === 'hidden'/)
 assert.match(teacher, /disclosure === pinDisclosureVersion\.current/)
 assert.match(teacher, /verifiedDailyPin\(result\.data, nepalDate\(\)\)/)
 assert.match(approval, /ticket !== version\.current/)
 assert.match(approval, /!approvalPreviewValid\(preview\)/)
 assert.match(approval, /verifiedShiftApprovalReceipt\(result.data, preview, account.current\)/)
 assert.match(approval, /getAuthRevision\(\) === authRevision.current/)
 assert.match(approval, /approving \|\| expired \|\| attempted/)
})


test('interrupted lesson receipt must identify the exact committed session and memory', async () => {
  const { verifiedBoardRecoveryReceipt } = await import('../src/lib/teacherWorkspaceState.js')
  const session = '11111111-1111-4111-8111-111111111111'
  const valid = { saved: true, session_id: session, memory_id: '22222222-2222-4222-8222-222222222222', already_finalized: false }
  assert.equal(verifiedBoardRecoveryReceipt(valid, session), true)
  assert.equal(verifiedBoardRecoveryReceipt({ ...valid, already_finalized: true }, session), true)
  for (const value of [null, {}, { ...valid, saved: 1 }, { ...valid, session_id: valid.memory_id },
    { ...valid, memory_id: '' }, { ...valid, already_finalized: undefined }]) {
    assert.equal(verifiedBoardRecoveryReceipt(value, session), false)
  }
})

test('opening approval receipt matches the previewed shift, class, institution and teacher', () => {
  const preview = { shift_id: 's', class_id: 'c', institution_id: 'o', teacher_id: 't' }
  const receipt = { ...preview, activated: true, teaching_unlocked: false, status: 'active' }
  assert.equal(verifiedShiftApprovalReceipt(receipt, preview, 't'), true)
  for (const key of Object.keys(preview)) {
    assert.equal(verifiedShiftApprovalReceipt({ ...receipt, [key]: 'other' }, preview, 't'), false)
  }
  assert.equal(verifiedShiftApprovalReceipt(receipt, preview, 'other'), false)
  assert.equal(verifiedShiftApprovalReceipt({ ...receipt, teaching_unlocked: true }, preview, 't'), false)
  assert.equal(verifiedShiftApprovalReceipt({ ...receipt, status: 'planned' }, preview, 't'), false)
})
