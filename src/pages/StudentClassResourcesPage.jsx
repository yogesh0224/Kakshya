import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Download,
  FileImage,
  FileText,
  Presentation,
  WifiOff,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
import {
  getStudentClass,
  getStudentVisibleResources,
} from '../data/studentExperience'
import { getDownloadState } from '../lib/localDownloads'

function iconFor(resource) {
  if (resource.type === 'slides') return Presentation
  if (resource.type === 'image') return FileImage
  return FileText
}

function StudentClassResourcesPage() {
  const { classId } = useParams()
  const item = getStudentClass(classId)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const resources = useMemo(() => getStudentVisibleResources(classId), [classId])

  useEffect(() => {
    function sync() {
      setOnline(navigator.onLine)
    }

    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [])

  return (
    <WorkspaceShell>
      <div className="mx-auto max-w-[1050px] px-4 pb-8 pt-4 sm:px-5 lg:px-6 xl:px-7">
        <Link
          to={'/student/classes/' + item.id}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[10px] font-medium text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          {item.title}
        </Link>
        <span className="mx-2 text-muted">·</span>
        <Link
          to="/materials"
          className="focus-ring inline-flex items-center rounded-[7px] text-[10.5px] font-medium text-muted hover:text-brand"
        >
          All materials
        </Link>

        <div className="mt-3">
          <p className="text-[11.5px] font-medium text-muted">Shared material</p>
          <h1 className="mt-0.5 text-[25px] font-semibold tracking-[-0.035em] text-ink sm:text-[28px]">Resources</h1>
          <p className="mt-1 text-[12px] text-muted">Open what your teacher shared and keep approved files available offline.</p>
        </div>

        {!online ? (
          <div role="status" className="mt-4 flex items-start gap-2.5 rounded-row border border-attention/25 bg-attention-soft p-3">
            <WifiOff size={16} strokeWidth={1.8} className="mt-0.5 shrink-0 text-attention" aria-hidden="true" />
            <div>
              <p className="text-[10.5px] font-semibold text-attention-strong">You’re offline</p>
              <p className="mt-0.5 text-[10.5px] leading-[14px] text-[#6E5528]">
                Downloaded resources can still open. Other files will need a connection.
              </p>
            </div>
          </div>
        ) : null}

        <section className="mt-5 space-y-2.5">
          {resources.map((resource) => {
            const Icon = iconFor(resource)
            const downloadState = getDownloadState(resource)
            const availableOffline = downloadState.state === 'downloaded' || downloadState.state === 'update-available'
            const disabledOffline = !online && !availableOffline

            return (
              <Link
                key={resource.id}
                to={disabledOffline ? '#' : '/student/resources/' + resource.id}
                onClick={(event) => {
                  if (disabledOffline) event.preventDefault()
                }}
                aria-disabled={disabledOffline}
                className={
                  'focus-ring flex items-center gap-3 rounded-row border bg-surface p-3.5 shadow-panel ' +
                  (disabledOffline
                    ? 'cursor-not-allowed border-line opacity-60'
                    : 'border-line hover:border-brand/20 hover:bg-subtle')
                }
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[11px] font-semibold text-ink">{resource.name}</span>
                  <span className="mt-0.5 block text-[10px] text-muted">{resource.meta}</span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-2 text-[10.5px]">
                    {resource.access === 'downloadable' ? (
                      <span className="inline-flex items-center gap-1 text-[#42516A]">
                        <Download size={11.5} strokeWidth={1.8} aria-hidden="true" />
                        Download allowed
                      </span>
                    ) : (
                      <span className="text-[#42516A]">View in Kakshya</span>
                    )}

                    {downloadState.state === 'downloaded' ? (
                      <span className="rounded-full bg-success-soft px-2 py-0.5 font-semibold text-success-strong">Available offline</span>
                    ) : downloadState.state === 'update-available' ? (
                      <span className="rounded-full bg-attention-soft px-2 py-0.5 font-semibold text-attention-strong">Update available</span>
                    ) : null}
                  </span>
                </span>

                <ArrowRight size={16} strokeWidth={1.8} className="shrink-0 text-muted" aria-hidden="true" />
              </Link>
            )
          })}
        </section>

        {!resources.length ? (
          <div className="mt-5 rounded-row border border-dashed border-line-strong bg-surface px-4 py-8 text-center">
            <p className="text-[10px] font-medium text-ink">No shared resources yet</p>
            <p className="mt-1 text-[10px] text-muted">Material your teacher shares will appear here.</p>
          </div>
        ) : null}

        <Link
          to="/student/downloads"
          className="focus-ring mt-5 inline-flex h-10 items-center rounded-control border border-line bg-surface px-4 text-[10px] font-semibold text-brand shadow-panel hover:bg-subtle"
        >
          View offline downloads
        </Link>
      </div>
    </WorkspaceShell>
  )
}

export default StudentClassResourcesPage
