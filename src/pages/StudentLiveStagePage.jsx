import { useMemo, useState } from 'react'
import {
  Hand,
  MessageCircleQuestion,
  Mic,
  Send,
  Video,
  Wifi,
  X,
} from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { getStudentClass } from '../data/studentExperience'

const teacherStage = {
  resourceId: 'dbms-notes',
  page: 14,
}

function PdfStage({ resource, page }) {
  return (
    <div className="mx-auto w-full max-w-[760px] rounded-[7px] bg-white px-6 py-7 shadow-[0_18px_55px_rgba(16,24,40,0.18)] sm:px-10 sm:py-9">
      <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">Database Management Systems</p>
      <h2 className="mt-2 text-[21px] font-semibold tracking-[-0.03em] text-ink">2.3 Normalization</h2>
      <p className="mt-2 text-[11px] leading-[18px] text-[#475467]">
        Normalization organizes attributes and relationships so a database avoids unnecessary duplication while preserving meaningful dependencies.
      </p>

      <div className="mt-5 rounded-[9px] border border-brand/20 bg-brand-soft p-3.5">
        <p className="text-[11px] font-semibold text-brand">Functional dependency</p>
        <p className="mt-1 text-[11px] leading-[17px] text-[#34415B]">
          If attribute A determines attribute B, we write A → B. Candidate keys and partial dependencies help determine the correct normal form.
        </p>
      </div>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-3">
        {[
          ['1NF', 'Atomic values'],
          ['2NF', 'No partial dependency'],
          ['3NF', 'No transitive dependency'],
        ].map(([title, detail]) => (
          <div key={title} className="rounded-[8px] border border-line bg-[#FCFDFE] p-3">
            <p className="text-[12px] font-semibold text-ink">{title}</p>
            <p className="mt-1 text-[10.5px] leading-[15px] text-muted">{detail}</p>
          </div>
        ))}
      </div>

      <div className="mt-7 flex items-center justify-between border-t border-line pt-3 text-[10.5px] text-muted">
        <span>{resource.name}</span>
        <span>Page {page} of 42</span>
      </div>
    </div>
  )
}

function SlidesStage({ resource }) {
  return (
    <div className="mx-auto aspect-[16/9] w-full max-w-[820px] overflow-hidden rounded-[8px] bg-white shadow-[0_18px_55px_rgba(16,24,40,0.18)]">
      <div className="flex h-full">
        <div className="w-[10px] bg-[#F05B2B]" />
        <div className="flex flex-1 flex-col p-8 sm:p-10">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#E0561B]">Normalization</p>
          <h2 className="mt-3 text-[24px] font-semibold tracking-[-0.03em] text-ink">Second Normal Form (2NF)</h2>
          <p className="mt-2 max-w-[620px] text-[11px] leading-[18px] text-[#475467]">
            A relation is in 2NF when it is already in 1NF and every non-key attribute depends on the whole candidate key.
          </p>

          <div className="mt-6 grid flex-1 grid-cols-[1fr_40px_1fr] items-center gap-3">
            <div className="rounded-[10px] border border-danger/20 bg-danger-soft p-4">
              <p className="text-[11px] font-semibold text-danger">Before</p>
              <p className="mt-2 text-[10.5px] leading-[16px] text-[#475467]">StudentCourse(StudentID, CourseID, StudentName, CourseName)</p>
            </div>
            <div className="text-center text-[18px] text-muted">→</div>
            <div className="rounded-[10px] border border-success/20 bg-success-soft p-4">
              <p className="text-[11px] font-semibold text-success-strong">After</p>
              <p className="mt-2 text-[10.5px] leading-[16px] text-[#475467]">Student(StudentID, StudentName)<br/>Course(CourseID, CourseName)</p>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-between text-[10.5px] text-muted">
            <span>{resource.name}</span>
            <span>Presentation</span>
          </div>
        </div>
      </div>
    </div>
  )
}

function ImageStage({ resource }) {
  return (
    <div className="mx-auto w-full max-w-[760px] rounded-[8px] bg-white p-7 shadow-[0_18px_55px_rgba(16,24,40,0.18)]">
      <div>
        <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-muted">Entity relationship model</p>
        <h2 className="mt-1 text-[20px] font-semibold tracking-[-0.03em] text-ink">ER Diagram</h2>
      </div>

      <div className="relative mx-auto mt-7 h-[330px] max-w-[620px]">
        <div className="absolute left-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="text-[11px] font-semibold text-ink">STUDENT</p>
          <p className="mt-1 text-[10.5px] text-muted">StudentID · Name · Email</p>
        </div>
        <div className="absolute right-[4%] top-[8%] w-[29%] rounded-[8px] border-2 border-brand/30 bg-brand-soft p-3 text-center">
          <p className="text-[11px] font-semibold text-ink">COURSE</p>
          <p className="mt-1 text-[10.5px] text-muted">CourseID · Title · Credit</p>
        </div>
        <div className="absolute bottom-[8%] left-1/2 w-[32%] -translate-x-1/2 rounded-[8px] border-2 border-secondary/30 bg-secondary-soft p-3 text-center">
          <p className="text-[11px] font-semibold text-ink">ENROLLMENT</p>
          <p className="mt-1 text-[10.5px] text-muted">StudentID · CourseID · Grade</p>
        </div>
        <div className="absolute left-[33%] top-[22%] h-px w-[34%] bg-brand/30" />
        <div className="absolute left-1/2 top-[22%] h-[54%] w-px -translate-x-1/2 bg-brand/30" />
      </div>

      <p className="mt-3 truncate text-[10.5px] text-muted">{resource.name}</p>
    </div>
  )
}

function TeacherPresence({ teacher, initials = 'SA' }) {
  return (
    <aside className="order-1 flex h-[44px] shrink-0 items-center justify-end sm:order-2 sm:h-full sm:min-h-0 sm:items-start">
      <div className="live-teacher-card flex items-center gap-2 rounded-[10px] border border-white/10 bg-[#101828] px-2 py-1.5 shadow-[0_8px_24px_rgba(16,24,40,0.18)] sm:w-full sm:flex-col sm:items-stretch sm:gap-0 sm:overflow-hidden sm:p-0">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand text-[10.5px] font-semibold text-white sm:h-[92px] sm:w-full sm:rounded-none sm:bg-[#1D2939]">
          <span className="grid h-8 w-8 place-items-center rounded-full bg-brand sm:h-10 sm:w-10">{initials}</span>
        </div>
        <div className="min-w-0 sm:px-2.5 sm:py-2">
          <p className="truncate text-[10.5px] font-semibold text-white">{teacher}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[#98A2B3]">
            <span className="h-1.5 w-1.5 rounded-full bg-success" />
            Teaching now
          </p>
        </div>
      </div>
    </aside>
  )
}

function QuestionSheet({ open, questions, questionText, setQuestionText, onAsk, onClose }) {
  if (!open) return null

  return (
    <div className="live-overlay-enter fixed inset-0 z-50 flex items-end bg-black/40 lg:items-center lg:justify-center lg:px-4">
      <div className="live-sheet-enter w-full rounded-t-[16px] border border-line bg-white p-4 shadow-[0_-12px_40px_rgba(16,24,40,0.18)] lg:max-w-[540px] lg:rounded-[16px]">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-semibold text-ink">Ask your teacher</p>
            <p className="mt-0.5 text-[10.5px] text-muted">Questions appear without interrupting the presentation.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close questions"
            className="focus-ring grid h-9 w-9 place-items-center rounded-control text-muted hover:bg-subtle"
          >
            <X size={17} strokeWidth={1.8} />
          </button>
        </div>

        <div className="mt-4 max-h-[230px] space-y-2 overflow-y-auto">
          {questions.length ? questions.map((question) => (
            <div key={question.id} className="rounded-row border border-line bg-[#FCFDFE] p-3">
              <p className="text-[11px] leading-[17px] text-[#42516A]">{question.text}</p>
              <p className="mt-1 text-[10.5px] text-muted">You · {question.time}</p>
            </div>
          )) : (
            <div className="rounded-row border border-dashed border-line px-3 py-6 text-center">
              <p className="text-[11px] font-medium text-ink">No questions yet</p>
              <p className="mt-1 text-[10.5px] text-muted">Ask when you need clarification.</p>
            </div>
          )}
        </div>

        <div className="mt-3 flex gap-2">
          <input
            value={questionText}
            onChange={(event) => setQuestionText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') onAsk()
            }}
            placeholder="Type a question…"
            className="focus-ring h-10 min-w-0 flex-1 rounded-control border border-line px-3 text-[11px] outline-none placeholder:text-muted"
          />
          <button
            type="button"
            onClick={onAsk}
            disabled={!questionText.trim()}
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-4 text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={14.5} strokeWidth={1.9} />
            Ask
          </button>
        </div>
      </div>
    </div>
  )
}

function StudentLiveStagePage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const item = getStudentClass(classId)

  const [handRaised, setHandRaised] = useState(false)
  const [questionsOpen, setQuestionsOpen] = useState(false)
  const [questions, setQuestions] = useState([])
  const [questionText, setQuestionText] = useState('')
  const [micOn, setMicOn] = useState(location.state?.microphone ?? true)
  const [camOn, setCamOn] = useState(location.state?.camera ?? false)

  const activeResource = useMemo(
    () => item.resources.find((resource) => resource.id === teacherStage.resourceId) || item.resources[0],
    [item.resources],
  )
  const page = teacherStage.page

  function askQuestion() {
    const text = questionText.trim()
    if (!text) return
    setQuestions((current) => [...current, { id: 'q-' + Date.now(), text, time: 'just now' }])
    setQuestionText('')
  }

  const stageMeta =
    activeResource.type === 'pdf'
      ? 'Page ' + page
      : activeResource.type === 'slides'
        ? 'Presentation'
        : 'Image'

  return (
    <div className="live-room-enter flex h-screen flex-col overflow-hidden bg-[#0B1220]">
      <header className="flex h-[60px] shrink-0 items-center border-b border-white/10 px-3 text-white sm:px-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-danger px-2 py-0.5 text-[10.5px] font-semibold tracking-[0.04em]">LIVE</span>
            <h1 className="truncate text-[12px] font-semibold">{item.title}</h1>
          </div>
          <p className="mt-0.5 truncate text-[10.5px] text-[#98A2B3]">{item.teacher}</p>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full bg-white/5 px-2.5 py-1.5 text-[10.5px] font-medium text-[#D0D5DD] sm:inline-flex">
            <Wifi size={12.5} strokeWidth={1.8} className="text-success" aria-hidden="true" />
            Stable
          </span>
          <button
            type="button"
            onClick={() => navigate('/student/classes/' + item.id)}
            className="focus-ring rounded-[7px] px-2.5 py-1.5 text-[10.5px] font-semibold text-[#D0D5DD] hover:bg-white/[0.05]"
          >
            Leave
          </button>
        </div>
      </header>

      <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#E8EDF4] pb-[78px]">
        <div className="flex min-h-[50px] shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-3 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-semibold text-ink">{activeResource.name}</p>
            <p className="mt-0.5 text-[10.5px] text-muted">{stageMeta}</p>
          </div>

          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1.5 text-[10.5px] font-semibold text-success-strong">
            <span className="live-follow-dot h-1.5 w-1.5 rounded-full bg-success" />
            Following teacher
          </span>
        </div>

        <div className="grid min-h-0 flex-1 grid-rows-[44px_minmax(0,1fr)] gap-2 p-2 sm:grid-cols-[minmax(0,1fr)_116px] sm:grid-rows-1 sm:gap-3 sm:p-3">
          <TeacherPresence teacher={item.teacher} />

          <div className="order-2 min-h-0 overflow-auto rounded-[10px] bg-[#DDE4EE] sm:order-1">
            <div
              key={activeResource.id + ':' + page}
              className="live-stage-swap flex min-h-full items-start justify-center p-2 sm:p-3"
            >
              {activeResource.type === 'slides' ? (
                <SlidesStage resource={activeResource} />
              ) : activeResource.type === 'image' ? (
                <ImageStage resource={activeResource} />
              ) : (
                <PdfStage resource={activeResource} page={page} />
              )}
            </div>
          </div>
        </div>
      </main>

      <div className="live-dock-enter fixed inset-x-0 bottom-3 z-30 flex justify-center px-3">
        <div className="flex items-center gap-1 rounded-[13px] border border-white/10 bg-[#0B1220]/95 p-1.5 shadow-[0_14px_42px_rgba(0,0,0,0.32)] backdrop-blur">
          <button
            type="button"
            onClick={() => setHandRaised((value) => !value)}
            aria-pressed={handRaised}
            className={
              'focus-ring flex h-11 min-w-[72px] flex-col items-center justify-center rounded-[8px] px-2 text-[10.5px] font-medium transition-all ' +
              (handRaised
                ? 'bg-attention/20 text-[#FEC84B]'
                : 'text-[#98A2B3] hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white')
            }
          >
            <Hand size={16} strokeWidth={1.9} aria-hidden="true" />
            <span className="mt-0.5">{handRaised ? 'Hand raised' : 'Raise hand'}</span>
          </button>

          <button
            type="button"
            onClick={() => setQuestionsOpen(true)}
            className="focus-ring flex h-11 min-w-[62px] flex-col items-center justify-center rounded-[8px] px-2 text-[10.5px] font-medium text-[#98A2B3] transition-all hover:-translate-y-0.5 hover:bg-white/[0.05] hover:text-white"
          >
            <MessageCircleQuestion size={16} strokeWidth={1.9} aria-hidden="true" />
            <span className="mt-0.5">Ask</span>
          </button>

          <span className="mx-0.5 h-7 w-px bg-white/10" />

          <button
            type="button"
            onClick={() => setMicOn((value) => !value)}
            aria-pressed={micOn}
            className={'focus-ring grid h-11 w-11 place-items-center rounded-[8px] transition-colors ' + (micOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
            aria-label={micOn ? 'Mute microphone' : 'Unmute microphone'}
          >
            <Mic size={16} strokeWidth={1.9} />
          </button>
          <button
            type="button"
            onClick={() => setCamOn((value) => !value)}
            aria-pressed={camOn}
            className={'focus-ring grid h-11 w-11 place-items-center rounded-[8px] transition-colors ' + (camOn ? 'bg-white/10 text-white' : 'text-[#667085] hover:bg-white/[0.05]')}
            aria-label={camOn ? 'Turn camera off' : 'Turn camera on'}
          >
            <Video size={16} strokeWidth={1.9} />
          </button>
        </div>
      </div>

      <QuestionSheet
        open={questionsOpen}
        questions={questions}
        questionText={questionText}
        setQuestionText={setQuestionText}
        onAsk={askQuestion}
        onClose={() => setQuestionsOpen(false)}
      />
    </div>
  )
}

export default StudentLiveStagePage
