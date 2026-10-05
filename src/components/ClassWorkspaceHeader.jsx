import { useState } from 'react'
import {
  Check,
  Copy,
  Database,
  UsersRound,
  Video,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'

const tabs = [
  { label: 'Overview', suffix: '' },
  { label: 'Resources', suffix: '/resources' },
  { label: 'Students', suffix: '/students' },
]

function ClassWorkspaceHeader({ item }) {
  const basePath = '/classes/' + item.id
  const [copied, setCopied] = useState(false)

  async function copyClassCode() {
    try {
      await navigator.clipboard.writeText(item.classCode)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section className="border-b border-line bg-surface">
      <div className="mx-auto max-w-[1500px] px-4 pt-3 sm:px-5 lg:px-6 xl:px-7">
        <div className="flex items-center gap-2 text-[11px] text-muted">
          <Link to="/classes" className="focus-ring rounded-[6px] hover:text-brand">
            Classes
          </Link>
          <span aria-hidden="true">›</span>
          <span className="truncate font-medium text-[#42516A]">{item.name}</span>
        </div>

        <div className="mt-2.5 flex flex-col gap-3 pb-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-[56px] w-[56px] shrink-0 place-items-center rounded-[12px] bg-brand-soft text-brand">
              <Database size={25} strokeWidth={1.7} aria-hidden="true" />
            </span>

            <div className="min-w-0">
              <h1 className="truncate text-[25px] font-semibold leading-[31px] tracking-[-0.035em] text-ink">
                {item.name}
              </h1>

              <p className="mt-0.5 truncate text-[11.5px] text-muted">
                {item.subject} · {item.institution}
              </p>

              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.8px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <UsersRound size={13.5} strokeWidth={1.8} aria-hidden="true" />
                  {item.students} students
                </span>
                <button
                  type="button"
                  onClick={copyClassCode}
                  className="focus-ring inline-flex items-center gap-1.5 rounded-[6px] hover:text-brand"
                  aria-label={'Copy class code ' + item.classCode}
                >
                  Code <span className="font-semibold tracking-[0.05em] text-[#46546D]">{item.classCode}</span>
                  {copied
                    ? <Check size={13} strokeWidth={2} className="text-success" aria-hidden="true" />
                    : <Copy size={13} strokeWidth={1.8} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>

          <Link
            to={basePath + '/start'}
            className="ui-transition focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-control bg-success px-4 text-[12px] font-semibold text-white shadow-start hover:-translate-y-0.5 hover:bg-success-strong"
          >
            <Video size={16.5} strokeWidth={2} aria-hidden="true" />
            Start class
          </Link>
        </div>

        <nav aria-label="Class sections" className="flex h-10 items-end gap-6 overflow-x-auto">
          {tabs.map((tab) => (
            <NavLink
              key={tab.label}
              to={basePath + tab.suffix}
              end={tab.suffix === ''}
              className={({ isActive }) =>
                [
                  'focus-ring relative flex h-10 shrink-0 items-center px-0.5 text-[12px] font-semibold',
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
