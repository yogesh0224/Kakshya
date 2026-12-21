import BoardPinButton from './BoardPinButton'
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
        <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-[48px] w-[48px] shrink-0 place-items-center rounded-[13px] bg-[#E8EEFF] text-brand shadow-[inset_0_0_0_1px_rgba(21,94,239,0.1)]">
              <BookOpenText size={22} strokeWidth={1.7} aria-hidden="true" />
            </span>

            <div className="min-w-0">
              <nav aria-label="Class breadcrumb">
                <Link to="/classes" className="focus-ring text-xs font-medium text-muted hover:text-brand">‹ Classes</Link>
                <h1 aria-current="page" className="break-words text-[21px] font-semibold leading-[30px] tracking-[-0.035em] text-ink">
                  {item.name}
                </h1>
              </nav>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 break-words text-[12px] text-muted">
                {item.subject && item.subject !== 'No subject selected' && <span>{item.subject}</span>}
                {item.institution && item.institution !== 'Kakshya class' && <span>{item.institution}</span>}
                {item.operationalStatus && item.operationalStatus !== 'active' ? (
                  <span role="status" className="rounded-full bg-attention-soft px-2 py-0.5 font-semibold text-attention-strong">
                    {item.operationalStatus === 'archived' ? 'Archived' : 'Teaching paused'}
                  </span>
                ) : null}
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={13.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.students} {Number(item.students) === 1 ? 'student' : 'students'}
                </span>
                {!item.organizationId && (item.classCode ? <button
                  type="button"
                  onClick={copyClassCode}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
                  aria-label={'Copy class code ' + item.classCode}
                >
                  Join code <span className="font-semibold tracking-[0.05em] text-[#46546D]">{item.classCode}</span>
                  {copied
                    ? <Check size={13} strokeWidth={2} className="text-success" aria-hidden="true" />
                    : <Copy size={13} strokeWidth={1.8} aria-hidden="true" />}
                </button> : <span>Class code unavailable</span>)}
                {copied ? <span role="status" className="font-semibold text-success-strong">Class code copied</span> : null}
                {copyError ? <span role="alert" className="font-semibold text-danger">{copyError}</span> : null}
              </div>
            </div>
          </div>

          {showActions && (!item.operationalStatus || item.operationalStatus === 'active') ? (
            <div className="flex flex-wrap items-center gap-2 max-[369px]:w-full max-[369px]:flex-col max-[369px]:items-stretch">
              <BoardPinButton key={item.id} item={item} />
              <Link
                to={item.serverBacked && item.organizationId
                  ? '/institution-workspace/' + encodeURIComponent(item.organizationId)
                  : basePath + '/start'}
                className="focus-ring inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-[13px] font-semibold text-white hover:bg-brand-strong"
              >
                <Presentation size={16.5} strokeWidth={2} aria-hidden="true" />
                {item.serverBacked && item.organizationId ? 'Board access & PIN' : 'Start teaching'}
              </Link>
            </div>
          ) : null}
        </div>

        <nav aria-label="Class sections" className="flex flex-wrap items-end justify-between gap-x-1.5 sm:justify-start sm:gap-x-6 max-[369px]:grid max-[369px]:grid-cols-3">
          {tabs.map((tab) => (
            <NavLink
              key={tab.label}
              to={basePath + tab.suffix}
              end={tab.suffix === ''}
              className={({ isActive }) =>
                [
                  'focus-ring relative flex h-10 shrink-0 items-center justify-center text-[11.5px] min-[420px]:text-[13px] font-semibold',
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
