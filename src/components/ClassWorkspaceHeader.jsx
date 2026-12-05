import { useState } from 'react'
import {
  Check,
  Copy,
  BookOpenText,
  UsersRound,
  Presentation,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'

const tabs = [
  { label: 'Overview', suffix: '' },
  { label: 'Resources', suffix: '/resources' },
  { label: 'Curriculum', suffix: '/curriculum' },
  { label: 'Past lessons', suffix: '/memories' },
  { label: 'Students', suffix: '/students' },
]

function ClassWorkspaceHeader({ item, showActions = true }) {
  const basePath = '/classes/' + item.id
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState('')

  async function copyClassCode() {
    if (!item.classCode) return
    try {
      await navigator.clipboard.writeText(item.classCode)
      setCopyError('')
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
      setCopyError('Could not copy the code. Select it manually instead.')
    }
  }

  return (
    <section className="border-b border-line bg-white">
      <div className="ui-container-wide pt-4">
        <nav aria-label="Class breadcrumb" className="flex min-w-0 items-center gap-2 text-[12px] text-muted">
          <Link to="/classes" className="focus-ring shrink-0 rounded-[6px] hover:text-brand">
            Classes
          </Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page" className="min-w-0 truncate font-medium text-[#42516A]">{item.name}</span>
        </nav>

        <div className="mt-3 flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-[48px] w-[48px] shrink-0 place-items-center rounded-[13px] bg-[#E8EEFF] text-brand shadow-[inset_0_0_0_1px_rgba(21,94,239,0.1)]">
              <BookOpenText size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>

            <div className="min-w-0">
              <h1 className="break-words text-[24px] font-semibold leading-[30px] tracking-[-0.035em] text-ink">
                {item.name}
              </h1>

              <p className="mt-0.5 break-words text-[12.5px] text-muted">
                {item.subject} · {item.institution}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
                {item.operationalStatus && item.operationalStatus !== 'active' ? (
                  <span role="status" className="rounded-full bg-attention-soft px-2 py-0.5 font-semibold text-attention-strong">
                    {item.operationalStatus === 'archived' ? 'Archived' : 'Teaching paused'}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={13.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.students} students
                </span>
                {item.classCode ? <button
                  type="button"
                  onClick={copyClassCode}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
                  aria-label={'Copy class code ' + item.classCode}
                >
                  Code <span className="font-semibold tracking-[0.05em] text-[#46546D]">{item.classCode}</span>
                  {copied
                    ? <Check size={13} strokeWidth={2} className="text-success" aria-hidden="true" />
                    : <Copy size={13} strokeWidth={1.8} aria-hidden="true" />}
                </button> : <span>Class code unavailable</span>}
                {copied ? <span role="status" className="font-semibold text-success-strong">Class code copied</span> : null}
                {copyError ? <span role="alert" className="font-semibold text-danger">{copyError}</span> : null}
              </div>
            </div>
          </div>

          {showActions && (!item.operationalStatus || item.operationalStatus === 'active') ? (
            <Link
              to={item.serverBacked && item.organizationId
                ? '/institution-workspace/' + encodeURIComponent(item.organizationId)
                : basePath + '/start'}
              className="ui-control ui-control-md ui-button ui-priority-action focus-ring"
            >
              <Presentation size={16.5} strokeWidth={2} aria-hidden="true" />
              {item.serverBacked && item.organizationId ? 'Board access & PIN' : 'Start teaching'}
            </Link>
          ) : null}
        </div>

        <nav aria-label="Class sections" className="no-scrollbar flex h-10 items-end gap-6 overflow-x-auto pr-4">
          {tabs.map((tab) => (
            <NavLink
              key={tab.label}
              to={basePath + tab.suffix}
              end={tab.suffix === ''}
              className={({ isActive }) =>
                [
                  'focus-ring relative flex h-10 shrink-0 items-center px-0.5 text-[13px] font-semibold',
                  isActive ? 'text-brand' : 'text-[#536078] hover:text-ink',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  {tab.label}
                  {isActive ? (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-brand" aria-hidden="true" />
                  ) : null}
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>
    </section>
  )
}

export default ClassWorkspaceHeader
