import { useEffect, useState } from 'react'
import {
  Bell,
  CalendarDays,
  Check,
  Clock3,
  Copy,
  Database,
  EllipsisVertical,
  FileText,
  GraduationCap,
  Plus,
  Presentation,
  UsersRound,
  Video,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import AppShell from '../components/AppShell'
import ClassWorkspaceHeader from '../components/ClassWorkspaceHeader'
import { classOverviewData } from '../data/classOverview'
import { classesPage } from '../data/classesPage'
import { teacherHome } from '../data/teacherHome'
import { getCreatedClasses } from '../lib/localClasses'
import { resolveClassWorkspace } from '../lib/classWorkspace'
import { getLatestClassAnnouncement, saveClassAnnouncement } from '../lib/localAnnouncements'

function resolveClass(classId) {
  const detailed = classOverviewData[classId]
  if (detailed) return detailed

  const summary = [...getCreatedClasses(), ...classesPage.classes].find((item) => item.id === classId)

  if (!summary) return classOverviewData['dbms-tuition']

  return {
    id: summary.id,
    name: summary.title,
    subject: summary.subject || 'Not specified',
    institution: summary.context || 'Not specified',
    students: summary.students || 0,
    classCode: summary.joinCode || '—',
    nextClass: summary.nextLabel
      ? {
          label: 'Next class',
          time: summary.nextLabel,
          lastTaught: summary.nextTopic || 'No teaching history yet',
          lastPosition: '',
        }
      : null,
    announcement: null,
    resources: [],
    studentsPreview: [],
    recentActivity: [],
  }
}

function ResourceArtwork({ type }) {
  if (type === 'pdf') {
    return (
      <span className="relative grid h-11 w-11 shrink-0 place-items-end overflow-hidden rounded-[8px] bg-[#FDE9E7] pb-1.5" aria-hidden="true">
        <span className="absolute inset-[7px] rounded-[5px] bg-danger" />
        <span className="relative z-10 text-[9.5px] font-semibold text-white">PDF</span>
      </span>
    )
  }

  if (type === 'slides') {
    return (
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] bg-[#FFF0E6]" aria-hidden="true">
        <span className="grid h-8 w-7 place-items-center rounded-[4px] bg-[#F05B2B] text-[15px] font-semibold text-white">
          P
        </span>
      </span>
    )
  }

  return (
    <span className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[8px] border border-line bg-[#F7FAFF]" aria-hidden="true">
      <span className="absolute left-[7px] top-[9px] h-[12px] w-[16px] rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute right-[7px] top-[9px] h-[12px] w-[16px] rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute bottom-[6px] left-1/2 h-[13px] w-[18px] -translate-x-1/2 rounded-[2px] border border-brand/40 bg-white" />
      <span className="absolute left-[21px] top-[15px] h-px w-[11px] bg-brand/40" />
      <span className="absolute left-1/2 top-[21px] h-[6px] w-px -translate-x-1/2 bg-brand/40" />
    </span>
  )
}

function ClassHeader({ item }) {
  return (
    <section className="border-b border-line bg-surface">
      <div className="mx-auto max-w-[1500px] px-4 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex items-center gap-2 text-[11.5px] text-muted">
          <Link to="/classes" className="focus-ring rounded-[6px] hover:text-brand">
            Classes
          </Link>
          <span aria-hidden="true">›</span>
          <span className="font-medium text-[#42516A]">{item.name}</span>
        </div>

        <div className="mt-3 flex flex-col gap-4 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid h-[70px] w-[70px] shrink-0 place-items-center rounded-[13px] bg-brand-soft text-brand">
              <Database size={31} strokeWidth={1.7} aria-hidden="true" />
            </span>

            <div className="min-w-0">
              <h1 className="truncate text-[29px] font-semibold leading-[36px] tracking-[-0.035em] text-ink">
                {item.name}
              </h1>

              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] leading-5 text-[#3E4D68]">
                <span>{item.subject}</span>
                <span className="text-line-strong">|</span>
                <span>{item.institution}</span>
              </p>

              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] leading-4 text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={14.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.students} students
                </span>
                <span className="text-line-strong">|</span>
                <button
                  type="button"
                  className="focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
                  aria-label={'Copy class code ' + item.classCode}
                >
                  Class code: <span className="font-semibold text-[#46546D]">{item.classCode}</span>
                  <Copy size={13.5} strokeWidth={1.8} aria-hidden="true" />
                </button>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              className="ui-transition focus-ring inline-flex h-11 min-w-[185px] items-center justify-center gap-2 rounded-control bg-success px-5 text-[13px] font-semibold text-white shadow-start hover:bg-success-strong"
            >
              <Video size={18} strokeWidth={2} aria-hidden="true" />
              Start Class
            </button>
            <button
              type="button"
              aria-label="More class actions"
              className="ui-transition focus-ring grid h-11 w-11 place-items-center rounded-control border border-line bg-surface text-[#4B5870] hover:bg-subtle"
            >
              <EllipsisVertical size={19} strokeWidth={1.8} />
            </button>
          </div>
        </div>

        <nav aria-label="Class sections" className="flex h-11 items-end gap-7 overflow-x-auto">
          {['Overview', 'Resources', 'Students'].map((label) => (
            <button
              key={label}
              type="button"
              aria-current={label === 'Overview' ? 'page' : undefined}
              className={[
                'focus-ring relative h-11 shrink-0 px-0.5 text-[12.5px] font-semibold',
                label === 'Overview' ? 'text-brand' : 'text-[#536078] hover:text-ink',
              ].join(' ')}
            >
              {label}
              {label === 'Overview' ? (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </nav>
      </div>
    </section>
  )
}

function NextClassPanel({ item }) {
  if (!item.nextClass) {
    return (
      <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
        <h2 className="text-[15px] font-semibold text-ink">Next Class</h2>
        <p className="mt-2 text-[11.5px] text-muted">No regular session is scheduled yet.</p>
      </section>
    )
  }

  return (
    <section className="overflow-hidden rounded-panel border border-success/30 bg-surface shadow-panel">
      <div className="flex h-11 items-center justify-between border-b border-success/20 bg-success-soft/50 px-4">
        <div className="flex items-center gap-2.5">
          <CalendarDays size={18} strokeWidth={1.9} className="text-success" aria-hidden="true" />
          <h2 className="text-[15px] font-semibold text-ink">Next Class</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[10.5px] font-semibold text-success-strong">
          <span className="h-2 w-2 rounded-full bg-success" />
          {item.nextClass.label}
        </span>
      </div>

      <div className="p-4">
        <div>
          <div className="flex min-w-0 items-center gap-4">
            <span className="grid h-[64px] w-[64px] shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand">
              <Database size={29} strokeWidth={1.7} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-[20px] font-semibold leading-7 tracking-[-0.025em] text-ink">{item.name}</h3>
              <p className="mt-1 text-[12px] font-medium text-ink">
                Today &nbsp;·&nbsp; <span className="tabular-nums">{item.nextClass.time}</span>
              </p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={13.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.students} students
                </span>
                <span className="text-line-strong">|</span>
                <span>Class code: <span className="font-semibold text-[#46546D]">{item.classCode}</span></span>
              </p>
            </div>
          </div>

        </div>

        <button
          type="button"
          className="ui-transition focus-ring mt-3 flex h-10 w-full items-center gap-2.5 rounded-control bg-[#F5F7FB] px-3 text-left hover:bg-brand-soft/40"
        >
          <span className="text-[17px]" aria-hidden="true">▣</span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-muted">
            Last taught:&nbsp;
            <span className="font-semibold text-[#34415B]">
              {item.nextClass.lastTaught}{item.nextClass.lastPosition ? ' — ' + item.nextClass.lastPosition : ''}
            </span>
          </span>
          <span className="text-muted" aria-hidden="true">›</span>
        </button>
      </div>
    </section>
  )
}

function AnnouncementPanel({ announcement, onPost }) {
  const [composing, setComposing] = useState(false)
  const [text, setText] = useState('')

  function submit(event) {
    event.preventDefault()
    const next = text.trim()
    if (!next) return

    onPost(next)
    setText('')
    setComposing(false)
  }

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-control bg-brand-soft text-brand">
            <Bell size={17} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <h2 className="text-[14px] font-semibold text-ink">Class Announcement</h2>
        </div>
        <button
          type="button"
          onClick={() => setComposing((value) => !value)}
          className="ui-transition focus-ring h-9 rounded-control border border-brand/20 bg-brand-soft/40 px-3 text-[11.5px] font-semibold text-brand hover:bg-brand-soft"
        >
          {composing ? 'Cancel' : 'Post announcement'}
        </button>
      </div>

      {composing ? (
        <form onSubmit={submit} className="border-b border-line py-3">
          <label className="block text-[10.5px] font-semibold text-ink" htmlFor="class-announcement">
            Announcement
          </label>
          <textarea
            id="class-announcement"
            value={text}
            onChange={(event) => setText(event.target.value)}
            maxLength={280}
            rows={3}
            placeholder="Share a short class update…"
            className="focus-ring mt-1.5 w-full resize-none rounded-control border border-line bg-surface px-3 py-2.5 text-[11px] leading-[17px] text-ink outline-none placeholder:text-muted hover:border-line-strong"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-[9.5px] text-muted">{text.length}/280 · Class-scoped update</span>
            <button
              type="submit"
              disabled={!text.trim()}
              className="focus-ring h-9 rounded-control bg-brand px-3.5 text-[10.5px] font-semibold text-white hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-45"
            >
              Post
            </button>
          </div>
        </form>
      ) : null}

      {announcement ? (
        <div className="pt-3">
          <div className="flex gap-3">
            <p className="min-w-0 flex-1 text-[11.5px] leading-[18px] text-[#33415D]">{announcement.text}</p>
            <button
              type="button"
              aria-label="More announcement actions"
              className="focus-ring grid h-8 w-8 shrink-0 place-items-center rounded-control text-muted hover:bg-subtle"
            >
              <EllipsisVertical size={16} strokeWidth={1.8} />
            </button>
          </div>
          <p className="mt-1 text-[10px] text-muted">{announcement.posted}</p>
        </div>
      ) : (
        <p className="pt-3 text-[11.5px] text-muted">No announcement has been posted yet.</p>
      )}
    </section>
  )
}

function ResourcesPanel({ resources, classId }) {
  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileText size={18} strokeWidth={1.8} className="text-[#1C3158]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-ink">Class Resources</h2>
        </div>
        <Link
          to={'/classes/' + classId + '/resources'}
          className="focus-ring rounded-[7px] px-1 text-[11.5px] font-semibold text-brand hover:bg-brand-soft"
        >
          View all resources
        </Link>
      </div>

      <div className="mt-3 divide-y divide-line">
        {resources.length ? (
          resources.map((resource) => (
            <div key={resource.id} className="grid min-h-[60px] grid-cols-[44px_minmax(0,1fr)_auto] items-center gap-3 py-2">
              <ResourceArtwork type={resource.type} />
              <div className="min-w-0">
                <p className="truncate text-[11.5px] font-semibold leading-4 text-ink">{resource.name}</p>
                <p className="mt-0.5 truncate text-[9.8px] leading-[14px] text-muted">{resource.meta}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="ui-transition focus-ring hidden h-8 min-w-[70px] items-center justify-center rounded-control border border-line bg-surface px-3 text-[10.5px] font-semibold text-brand hover:bg-subtle sm:inline-flex"
                >
                  Open
                </button>
                <button
                  type="button"
                  className="ui-transition focus-ring hidden h-8 min-w-[92px] items-center justify-center gap-1.5 rounded-control bg-brand px-3 text-[10.5px] font-semibold text-white hover:bg-brand-strong md:inline-flex"
                >
                  <Presentation size={14} strokeWidth={1.9} aria-hidden="true" />
                  Present
                </button>
                <button
                  type="button"
                  aria-label={'More actions for ' + resource.name}
                  className="focus-ring grid h-8 w-8 place-items-center rounded-control text-muted hover:bg-subtle"
                >
                  <EllipsisVertical size={16} strokeWidth={1.8} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="py-6 text-center">
            <p className="text-[11.5px] text-muted">No resources yet.</p>
            <button type="button" className="focus-ring mt-2 rounded-[7px] px-2 py-1 text-[11px] font-semibold text-brand hover:bg-brand-soft">
              Add a resource
            </button>
          </div>
        )}
      </div>
    </section>
  )
}

function AboutPanel({ item }) {
  const rows = [
    { label: 'Subject', value: item.subject, icon: FileText },
    { label: 'Institution', value: item.institution, icon: GraduationCap },
    { label: 'Class code', value: item.classCode, icon: CalendarDays, copy: true },
  ]

  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="grid h-7 w-7 place-items-center rounded-full border border-line text-[12px] font-semibold text-[#1C3158]">i</span>
          <h2 className="text-[14px] font-semibold text-ink">About This Class</h2>
        </div>
        <button type="button" className="focus-ring rounded-[7px] px-1 text-[11px] font-semibold text-brand hover:bg-brand-soft">
          Edit
        </button>
      </div>

      <div className="mt-3 space-y-3">
        {rows.map(({ label, value, icon: Icon, copy }) => (
          <div key={label} className="grid grid-cols-[104px_minmax(0,1fr)] items-start gap-2 text-[10.8px]">
            <span className="inline-flex items-center gap-2 text-muted">
              <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
              {label}
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#46546D]">
              <span className="truncate">{value}</span>
              {copy ? <Copy size={12.5} strokeWidth={1.8} className="shrink-0" aria-hidden="true" /> : null}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

function StudentsPanel({ item }) {
  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-2.5">
        <div className="flex items-center gap-2.5">
          <UsersRound size={18} strokeWidth={1.8} className="text-[#1C3158]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-ink">Students</h2>
        </div>
        <Link
          to={'/classes/' + item.id + '/students'}
          className="focus-ring rounded-[7px] px-1 text-[11px] font-semibold text-brand hover:bg-brand-soft"
        >
          View all
        </Link>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-[26px] font-semibold leading-8 tracking-[-0.03em] text-ink">{item.students}</p>
          <p className="text-[10.5px] text-muted">Total students</p>
        </div>

        <div className="flex -space-x-1.5">
          {item.studentsPreview.slice(0, 5).map((initials, index) => (
            <span
              key={initials}
              className={[
                'grid h-8 w-8 place-items-center rounded-full border-2 border-surface text-[9.5px] font-semibold',
                index % 3 === 0
                  ? 'bg-brand-soft text-brand'
                  : index % 3 === 1
                    ? 'bg-success-soft text-success-strong'
                    : 'bg-secondary-soft text-secondary',
              ].join(' ')}
            >
              {initials}
            </span>
          ))}
          {item.students > 5 ? (
            <span className="grid h-8 w-8 place-items-center rounded-full border-2 border-surface bg-[#F2F4F7] text-[9.5px] font-semibold text-muted">
              +{Math.max(item.students - 5, 0)}
            </span>
          ) : null}
        </div>
      </div>

      <Link
        to={'/classes/' + item.id + '/students'}
        className="ui-transition focus-ring mt-3 inline-flex h-9 w-full items-center justify-center gap-2 rounded-control border border-brand/20 bg-brand-soft/40 px-3 text-[11.5px] font-semibold text-brand hover:bg-brand-soft"
      >
        <Plus size={16} strokeWidth={2} aria-hidden="true" />
        Invite Students
      </Link>
    </section>
  )
}

function ActivityIcon({ type }) {
  const map = {
    class: { icon: Video, tone: 'bg-success-soft text-success' },
    resource: { icon: FileText, tone: 'bg-secondary-soft text-secondary' },
    students: { icon: UsersRound, tone: 'bg-brand-soft text-brand' },
    announcement: { icon: Bell, tone: 'bg-attention-soft text-attention' },
  }
  const value = map[type] || map.resource
  const Icon = value.icon

  return (
    <span className={['grid h-8 w-8 shrink-0 place-items-center rounded-full', value.tone].join(' ')}>
      <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

function ActivityPanel({ items }) {
  return (
    <section className="rounded-panel border border-line bg-surface p-4 shadow-panel">
      <div className="flex items-center justify-between gap-3 border-b border-line pb-2.5">
        <div className="flex items-center gap-2.5">
          <Clock3 size={18} strokeWidth={1.8} className="text-[#1C3158]" aria-hidden="true" />
          <h2 className="text-[14px] font-semibold text-ink">Recent Activity</h2>
        </div>
        <button type="button" className="focus-ring rounded-[7px] px-1 text-[11px] font-semibold text-brand hover:bg-brand-soft">
          View all
        </button>
      </div>

      <div className="divide-y divide-line">
        {items.length ? (
          items.map((item) => (
            <div key={item.id} className="flex min-h-[52px] items-center gap-3 py-2">
              <ActivityIcon type={item.type} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[10.8px] font-semibold leading-4 text-ink">{item.title}</p>
                {item.detail ? <p className="mt-0.5 truncate text-[9.8px] leading-[14px] text-muted">{item.detail}</p> : null}
              </div>
              <span className="shrink-0 text-[9.5px] text-muted">{item.date}</span>
            </div>
          ))
        ) : (
          <p className="py-4 text-[10.8px] text-muted">No recent activity yet.</p>
        )}
      </div>
    </section>
  )
}

function ClassOverviewPage() {
  const { classId } = useParams()
  const item = resolveClassWorkspace(classId)
  const [announcement, setAnnouncement] = useState(
    () => getLatestClassAnnouncement(item.id) || item.announcement,
  )

  useEffect(() => {
    setAnnouncement(getLatestClassAnnouncement(item.id) || item.announcement)
  }, [item.id, item.announcement])

  function postAnnouncement(text) {
    const next = saveClassAnnouncement(item.id, text)
    if (next) setAnnouncement(next)
  }

  return (
    <AppShell teacher={teacherHome.teacher} dateLabel={teacherHome.topBarDate}>
      <ClassWorkspaceHeader item={item} />

      <div className="mx-auto max-w-[1500px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <div className="grid gap-3.5 xl:grid-cols-[minmax(0,1.78fr)_minmax(300px,.88fr)] xl:items-start">
          <div className="space-y-3.5">
            <NextClassPanel item={item} />
            <AnnouncementPanel announcement={announcement} onPost={postAnnouncement} />
            <ResourcesPanel resources={item.resources} classId={item.id} />
          </div>

          <div className="space-y-3.5">
            <AboutPanel item={item} />
            <StudentsPanel item={item} />
            <ActivityPanel items={item.recentActivity} />
          </div>
        </div>
      </div>
    </AppShell>
  )
}

export default ClassOverviewPage
