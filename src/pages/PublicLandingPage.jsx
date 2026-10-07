import {
  ArrowRight,
  BookOpen,
  FileText,
  Monitor,
  NotebookTabs,
  PenLine,
  School,
  UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark'
import { getAuthSession } from '../lib/localAuth'
import { getLearningClassIds } from '../lib/localMemberships'
import { canCreateClass } from '../lib/localTeachingAccess'

const teachingModes = [
  { label: 'In classroom', icon: School },
  { label: 'Online', icon: Monitor },
  { label: 'Hybrid', icon: UsersRound },
]

const lessonFlow = [
  { label: 'Slide 19', tone: 'brand' },
  { label: 'Whiteboard 1', tone: 'violet' },
  { label: 'Slide 19 again', tone: 'brand' },
  { label: 'Slide 20', tone: 'brand' },
]

const steps = [
  {
    number: '01',
    title: 'Prepare',
    body: 'Bring the slides, PDFs, images, and references you already use.',
    icon: FileText,
  },
  {
    number: '02',
    title: 'Teach',
    body: 'Present materials, write on them, and move to whiteboard sheets when the explanation needs space.',
    icon: PenLine,
  },
  {
    number: '03',
    title: 'Continue',
    body: 'Students revisit the material, teacher writing, and board work in the same teaching order.',
    icon: NotebookTabs,
  },
]

function Header({ signedIn }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex min-h-[72px] w-full max-w-[1180px] items-center gap-5 px-4 sm:px-6">
        <Link to="/" aria-label="Kakshya home" className="focus-ring rounded-[8px]">
          <BrandMark />
        </Link>

        <nav className="ml-auto hidden items-center gap-6 text-[13px] font-semibold text-[#526077] md:flex" aria-label="Public navigation">
          <a href="#how-it-works" className="focus-ring rounded-[6px] px-1 py-1 hover:text-brand">How it works</a>
          <a href="#for-teachers" className="focus-ring rounded-[6px] px-1 py-1 hover:text-brand">For teachers</a>
          <a href="#for-students" className="focus-ring rounded-[6px] px-1 py-1 hover:text-brand">For students</a>
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-4">
          {signedIn ? (
            <Link
              to="/app"
              className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
            >
              Open workspace
              <ArrowRight size={15} strokeWidth={2} />
            </Link>
          ) : (
            <>
              <Link
                to="/auth/login"
                className="focus-ring rounded-[7px] px-2.5 py-2 text-[13px] font-semibold text-[#42516A] hover:bg-subtle hover:text-brand"
              >
                Sign in
              </Link>
              <Link
                to="/auth/register"
                className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
              >
                Get started
              </Link>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function LessonMemoryPreview() {
  return (
    <div className="rounded-[22px] border border-[#DCE4EE] bg-white p-4 shadow-[0_24px_70px_rgba(27,46,94,0.10)] sm:p-5">
      <div className="flex items-start justify-between gap-4 border-b border-line pb-4">
        <div>
          <p className="ui-meta font-semibold uppercase tracking-[0.08em] text-brand">Class Memory</p>
          <h2 className="mt-1 text-[19px] font-semibold tracking-[-0.03em] text-ink">Second Normal Form (2NF)</h2>
          <p className="mt-1 ui-meta text-muted">Wednesday · 42 min · Classroom</p>
        </div>
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand">
          <NotebookTabs size={18} strokeWidth={1.8} />
        </span>
      </div>

      <div className="py-4">
        <p className="ui-meta font-semibold text-[#526077]">How the lesson moved</p>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {lessonFlow.map((item, index) => (
            <div key={item.label} className="flex items-center gap-2">
              <span
                className={
                  'rounded-full px-2.5 py-1.5 text-[12px] font-semibold ' +
                  (item.tone === 'violet'
                    ? 'bg-[#F2EEFF] text-[#7047D8]'
                    : 'bg-brand-soft text-brand')
                }
              >
                {item.label}
              </span>
              {index < lessonFlow.length - 1 ? (
                <ArrowRight size={13} strokeWidth={1.8} className="text-[#98A2B3]" />
              ) : null}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-[15px] border border-line bg-[#F8FAFD] p-4">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          <span className="grid h-8 w-8 place-items-center rounded-[8px] bg-white text-brand shadow-sm">
            <PenLine size={15} strokeWidth={1.9} />
          </span>
          Teacher writing stays with the material
        </div>
        <div className="mt-3 rounded-[12px] border border-line bg-white p-4">
          <div className="h-2.5 w-28 rounded-full bg-[#DCE8FF]" />
          <div className="mt-3 h-2 w-full rounded-full bg-[#E9EEF5]" />
          <div className="mt-2 h-2 w-4/5 rounded-full bg-[#E9EEF5]" />
          <div className="mt-4 h-1.5 w-36 rotate-[-4deg] rounded-full bg-[#D92D20]" />
          <div className="mt-2 h-3 w-44 rotate-[1deg] rounded-full bg-[#FEC84B]/60" />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-2 rounded-[12px] bg-success-soft px-3.5 py-3 text-[13px] font-semibold text-success-strong">
        <BookOpen size={16} strokeWidth={1.9} />
        Saved to every enrolled student&apos;s Class Notebook
      </div>
    </div>
  )
}

function PublicLandingPage() {
  const session = getAuthSession()
  const signedIn = Boolean(session)
  const creationAvailable = canCreateClass(session?.userId)
  const hasLearningClasses = signedIn && getLearningClassIds(session?.userId).length > 0

  const teacherHref = signedIn
    ? creationAvailable
      ? '/classes/new'
      : '/teach'
    : '/auth/register'

  const studentHref = hasLearningClasses ? '/classes?view=learning' : '/join'

  return (
    <div className="min-h-screen bg-white text-ink">
      <Header signedIn={signedIn} />

      <main>
        <section className="border-b border-line bg-[linear-gradient(180deg,#FFFFFF_0%,#F7FAFE_100%)]">
          <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.9fr)] lg:items-center lg:gap-16 lg:py-24">
            <div>
              <div className="flex flex-wrap gap-2">
                {teachingModes.map(({ label, icon: Icon }) => (
                  <span key={label} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1.5 ui-meta font-semibold text-[#526077]">
                    <Icon size={13.5} strokeWidth={1.8} className="text-brand" />
                    {label}
                  </span>
                ))}
              </div>

              <h1 className="mt-6 max-w-[690px] text-[46px] font-semibold leading-[0.98] tracking-[-0.055em] text-ink sm:text-[58px] lg:text-[66px]">
                Teach the class.
                <span className="block text-brand">Keep the learning.</span>
              </h1>

              <p className="mt-5 max-w-[650px] text-[17px] leading-7 text-[#526077] sm:text-[18px]">
                Use your slides, PDFs, and whiteboard in the classroom, online, or both. Kakshya keeps the material, teacher writing, and teaching order together for students to revisit afterward.
              </p>

              <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
                <Link
                  to={teacherHref}
                  className="ui-control ui-control-lg ui-button focus-ring border-brand bg-brand px-5 text-white hover:bg-brand-strong"
                >
                  {signedIn && creationAvailable ? 'Create a class' : 'Start teaching'}
                  <ArrowRight size={16} strokeWidth={2} />
                </Link>
                <Link
                  to={studentHref}
                  className="ui-control ui-control-lg ui-button focus-ring bg-white px-5 text-[#42516A] hover:bg-subtle"
                >
                  {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                </Link>
              </div>

              <p className="mt-4 ui-meta leading-5 text-muted">
                Students do not need another copy of the lesson. Kakshya keeps the one that was actually taught.
              </p>
            </div>

            <LessonMemoryPreview />
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 border-b border-line bg-white">
          <div className="mx-auto w-full max-w-[1180px] px-4 py-16 sm:px-6 sm:py-20">
            <div className="max-w-[640px]">
              <p className="ui-meta font-semibold uppercase tracking-[0.09em] text-brand">How it works</p>
              <h2 className="mt-2 text-[32px] font-semibold tracking-[-0.045em] text-ink sm:text-[38px]">One teaching flow, from preparation to revision.</h2>
            </div>

            <div className="mt-8 grid gap-3 md:grid-cols-3">
              {steps.map(({ number, title, body, icon: Icon }) => (
                <article key={number} className="rounded-[16px] border border-line bg-[#FBFCFE] p-5">
                  <div className="flex items-center justify-between">
                    <span className="ui-meta font-semibold text-[#98A2B3]">{number}</span>
                    <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-brand-soft text-brand">
                      <Icon size={18} strokeWidth={1.8} />
                    </span>
                  </div>
                  <h3 className="mt-5 text-[18px] font-semibold tracking-[-0.02em] text-ink">{title}</h3>
                  <p className="mt-2 ui-body-sm leading-6 text-muted">{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#F8FAFD]">
          <div className="mx-auto grid w-full max-w-[1180px] gap-4 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-2">
            <article id="for-teachers" className="scroll-mt-20 rounded-[18px] border border-line bg-white p-6 sm:p-7">
              <span className="grid h-11 w-11 place-items-center rounded-[11px] bg-brand-soft text-brand">
                <School size={20} strokeWidth={1.8} />
              </span>
              <p className="mt-5 ui-meta font-semibold uppercase tracking-[0.08em] text-brand">For teachers</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-ink">Teach the way the explanation needs.</h2>
              <p className="mt-3 ui-body leading-6 text-muted">
                Present a resource, write over it, move to a whiteboard, return to the slide, and keep going. Kakshya records that teaching path instead of forcing you into a rigid lesson format.
              </p>
              <Link to={teacherHref} className="focus-ring mt-5 inline-flex items-center gap-2 rounded-[7px] text-[14px] font-semibold text-brand hover:underline">
                {signedIn ? 'Open teaching workspace' : 'Create your account'}
                <ArrowRight size={15} strokeWidth={2} />
              </Link>
            </article>

            <article id="for-students" className="scroll-mt-20 rounded-[18px] border border-line bg-white p-6 sm:p-7">
              <span className="grid h-11 w-11 place-items-center rounded-[11px] bg-success-soft text-success">
                <BookOpen size={20} strokeWidth={1.8} />
              </span>
              <p className="mt-5 ui-meta font-semibold uppercase tracking-[0.08em] text-success-strong">For students</p>
              <h2 className="mt-2 text-[28px] font-semibold tracking-[-0.04em] text-ink">Return to the class, not just the file.</h2>
              <p className="mt-3 ui-body leading-6 text-muted">
                Revisit the same material, teacher writing, whiteboards, and lesson order later in Class Notebook—whether the class happened in the room or online.
              </p>
              <Link to={studentHref} className="focus-ring mt-5 inline-flex items-center gap-2 rounded-[7px] text-[14px] font-semibold text-brand hover:underline">
                {hasLearningClasses ? 'Open your classes' : 'Join a class'}
                <ArrowRight size={15} strokeWidth={2} />
              </Link>
            </article>
          </div>
        </section>

        <section className="border-t border-line bg-white">
          <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5 px-4 py-12 sm:px-6 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[25px] font-semibold tracking-[-0.035em] text-ink">The class ends. The learning should not.</h2>
              <p className="mt-1.5 ui-body-sm text-muted">Keep one clear bridge between what was taught and what students revisit.</p>
            </div>
            <div className="flex gap-2.5">
              {!signedIn ? (
                <Link to="/auth/login" className="ui-control ui-control-md ui-button focus-ring bg-white text-[#42516A] hover:bg-subtle">Sign in</Link>
              ) : null}
              <Link to={signedIn ? '/app' : '/auth/register'} className="ui-control ui-control-md ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong">
                {signedIn ? 'Open workspace' : 'Get started'}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-[#FBFCFE]">
        <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-4 px-4 py-7 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <BrandMark />
            <p className="mt-1 ui-meta text-muted">Teaching and learning, kept connected.</p>
          </div>
          <nav className="flex flex-wrap gap-5 ui-meta font-semibold text-[#526077]" aria-label="Footer navigation">
            <a href="#how-it-works" className="hover:text-brand">How it works</a>
            <a href="#for-teachers" className="hover:text-brand">Teachers</a>
            <a href="#for-students" className="hover:text-brand">Students</a>
          </nav>
          <span className="ui-meta text-[#98A2B3]">© 2026 Kakshya</span>
        </div>
      </footer>
    </div>
  )
}

export default PublicLandingPage
