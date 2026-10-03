import {
  Copy,
  Database,
  EllipsisVertical,
  UsersRound,
  Video,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'

const tabs = [
  { label: 'Overview', suffix: '' },
  { label: 'Resources', suffix: '/resources' },
  { label: 'Students', suffix: '/students', disabled: true },
]

function ClassWorkspaceHeader({ item }) {
  const basePath = '/classes/' + item.id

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
          {tabs.map((tab) =>
            tab.disabled ? (
              <button
                key={tab.label}
                type="button"
                aria-disabled="true"
                className="relative h-11 shrink-0 cursor-default px-0.5 text-[12.5px] font-semibold text-[#536078]"
              >
                {tab.label}
              </button>
            ) : (
              <NavLink
                key={tab.label}
                to={basePath + tab.suffix}
                end={tab.suffix === ''}
                className={({ isActive }) =>
                  [
                    'focus-ring relative flex h-11 shrink-0 items-center px-0.5 text-[12.5px] font-semibold',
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
            ),
          )}
        </nav>
      </div>
    </section>
  )
}

export default ClassWorkspaceHeader
