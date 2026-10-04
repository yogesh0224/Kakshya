import { useEffect, useState } from 'react'
import {
  CheckCircle2,
  Download,
  FileImage,
  ExternalLink,
  FileText,
  Presentation,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { getStudentResource, studentExperience } from '../data/studentExperience'
import {
  downloadResource,
  getDownloadState,
  getOfflineFileUrl,
  removeResourceDownload,
} from '../lib/localDownloads'

function ResourcePreview({ resource }) {
  if (resource.type === 'image') {
    return (
      <div className="relative mx-auto h-[300px] max-w-[580px] rounded-[8px] bg-white p-6 shadow-sm">
        <p className="text-[8px] font-medium uppercase tracking-[0.08em] text-muted">Entity relationship model</p>
        <h2 className="mt-1 text-[18px] font-semibold text-ink">ER Diagram</h2>
        <div className="absolute left-[12%] top-[35%] w-[28%] rounded-[7px] border border-brand/30 bg-brand-soft p-3 text-center text-[9px] font-semibold text-ink">STUDENT</div>
        <div className="absolute right-[12%] top-[35%] w-[28%] rounded-[7px] border border-brand/30 bg-brand-soft p-3 text-center text-[9px] font-semibold text-ink">COURSE</div>
        <div className="absolute bottom-[15%] left-1/2 w-[30%] -translate-x-1/2 rounded-[7px] border border-secondary/30 bg-secondary-soft p-3 text-center text-[9px] font-semibold text-ink">ENROLLMENT</div>
        <div className="absolute left-[40%] top-[42%] h-px w-[20%] bg-brand/30" />
        <div className="absolute left-1/2 top-[42%] h-[33%] w-px bg-brand/30" />
      </div>
    )
  }

  if (resource.type === 'slides') {
    return (
      <div className="mx-auto aspect-[16/9] w-full max-w-[620px] overflow-hidden rounded-[8px] bg-white shadow-sm">
        <div className="flex h-full">
          <div className="w-2 bg-[#F05B2B]" />
          <div className="p-6">
            <p className="text-[8px] font-semibold uppercase tracking-[0.08em] text-[#E0561B]">Teaching Slides</p>
            <h2 className="mt-2 text-[20px] font-semibold text-ink">Normalization</h2>
            <p className="mt-2 text-[9.5px] leading-[15px] text-muted">This slide deck is used by your teacher during class.</p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto min-h-[360px] w-full max-w-[620px] rounded-[8px] bg-white px-6 py-7 shadow-sm">
      <p className="text-[8px] font-medium uppercase tracking-[0.08em] text-muted">Study material</p>
      <h2 className="mt-2 text-[20px] font-semibold text-ink">Database Notes</h2>
      <p className="mt-3 text-[10px] leading-[17px] text-[#475467]">
        Normalization organizes attributes and relationships so a database avoids unnecessary duplication while preserving meaningful dependencies.
      </p>
      <div className="mt-5 rounded-[8px] border border-brand/20 bg-brand-soft p-3">
        <p className="text-[9.5px] font-semibold text-brand">Offline-ready preview</p>
        <p className="mt-1 text-[9px] leading-[14px] text-[#42516A]">Downloaded copies stay available on this device without repeated data use.</p>
      </div>
    </div>
  )
}

function StudentResourcePage() {
  const { resourceId } = useParams()
  const resource = getStudentResource(resourceId)
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine))
  const [downloadState, setDownloadState] = useState(() => (resource ? getDownloadState(resource) : { state: 'not-downloaded' }))
  const [message, setMessage] = useState('')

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

  if (!resource) {
    return (
      <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
        <div className="mx-auto max-w-[720px] px-4 py-10 text-center">
          <FileText size={24} strokeWidth={1.7} className="mx-auto text-muted" />
          <h1 className="mt-2 text-[16px] font-semibold text-ink">Resource not found</h1>
          <Link to="/student/classes" className="focus-ring mt-3 inline-block rounded-[7px] px-2 py-1 text-[10px] font-semibold text-brand">Back to classes</Link>
        </div>
      </StudentShell>
    )
  }

  if (resource.access === 'present-only') {
    return (
      <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
        <div className="mx-auto max-w-[720px] px-4 py-10">
          <Link to={'/student/classes/' + resource.classId} className="focus-ring text-[10px] font-medium text-muted hover:text-brand">← Back to class</Link>
          <div className="mt-4 rounded-panel border border-attention/25 bg-attention-soft p-5">
            <Presentation size={24} strokeWidth={1.8} className="text-attention" aria-hidden="true" />
            <h1 className="mt-3 text-[18px] font-semibold text-ink">Available during live class only</h1>
            <p className="mt-2 text-[10px] leading-[16px] text-[#6E5528]">
              Your teacher presented “{resource.name}” during class but did not share it for later access.
            </p>
          </div>
        </div>
      </StudentShell>
    )
  }

  const cached = downloadState.state === 'downloaded' || downloadState.state === 'update-available'
  const canOpen = online || cached
  const downloadable = resource.access === 'downloadable'

  async function download() {
    if (!online) {
      setMessage('Connect to the internet to download this resource.')
      return
    }

    const result = await downloadResource(resource)
    if (!result.ok) {
      setMessage(
        result.reason === 'storage-full'
          ? 'Not enough offline storage. Remove another downloaded file and try again.'
          : ['network-error', 'fetch-failed'].includes(result.reason)
            ? 'The file could not be downloaded. Check your connection and try again.'
            : result.reason === 'cache-unavailable'
              ? 'Offline file storage is not available in this browser.'
              : 'This resource is view-only and cannot be downloaded.',
      )
      return
    }

    setDownloadState(getDownloadState(resource))
    setMessage(result.updated ? 'Offline copy updated.' : 'Saved for offline use.')
  }

  async function remove() {
    await removeResourceDownload(resource.id)
    setDownloadState(getDownloadState(resource))
    setMessage('Offline copy removed. The shared resource is still available online.')
  }

  const Icon = resource.type === 'image' ? FileImage : resource.type === 'slides' ? Presentation : FileText
  const cachedFileUrl = getOfflineFileUrl(resource)
  const fileUrl = online ? resource.downloadUrl : cachedFileUrl

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[900px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <Link
          to={'/student/classes/' + resource.classId + '/resources'}
          className="focus-ring inline-flex items-center gap-1.5 rounded-[7px] text-[10px] font-medium text-muted hover:text-brand"
        >
          <span aria-hidden="true">←</span>
          Resources
        </Link>

        <div className="mt-3 flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
            <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-[9.5px] font-medium text-muted">{resource.classTitle}</p>
            <h1 className="mt-0.5 break-words text-[22px] font-semibold tracking-[-0.025em] text-ink">{resource.name}</h1>
            <p className="mt-1 text-[9.5px] text-muted">{resource.meta} · Shared by {resource.teacher}</p>
          </div>
        </div>

        {!online ? (
          <div role="status" className="mt-4 flex items-start gap-2.5 rounded-row border border-attention/25 bg-attention-soft p-3">
            <WifiOff size={15} strokeWidth={1.8} className="mt-0.5 shrink-0 text-attention" />
            <p className="text-[9.5px] leading-[15px] text-[#6E5528]">
              {cached ? 'Offline copy available. You can keep reading without data.' : 'This resource is not downloaded. Reconnect to open it.'}
            </p>
          </div>
        ) : null}

        {message ? (
          <div role="status" className="mt-3 rounded-control border border-brand/20 bg-brand-soft px-3 py-2.5 text-[9.5px] text-brand">
            {message}
          </div>
        ) : null}

        <section className="mt-4 rounded-panel border border-line bg-[#E8EDF4] p-3 shadow-panel sm:p-5">
          {canOpen ? (
            <>
              <ResourcePreview resource={resource} />
              {downloadable && fileUrl ? (
                <div className="mx-auto mt-3 flex max-w-[620px] justify-end">
                  <a
                    href={fileUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring inline-flex h-9 items-center gap-2 rounded-control bg-white px-3 text-[9.5px] font-semibold text-brand shadow-sm hover:bg-subtle"
                  >
                    <ExternalLink size={13.5} strokeWidth={1.8} aria-hidden="true" />
                    Open actual PDF
                  </a>
                </div>
              ) : null}
            </>
          ) : (
            <div className="grid min-h-[300px] place-items-center rounded-[8px] bg-surface px-5 text-center">
              <div>
                <WifiOff size={24} strokeWidth={1.7} className="mx-auto text-muted" />
                <p className="mt-2 text-[11px] font-semibold text-ink">Reconnect to open this resource</p>
                <p className="mt-1 text-[9px] text-muted">Downloadable files can be saved for offline use when you’re online.</p>
              </div>
            </div>
          )}
        </section>

        <section className="mt-4 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10.5px] font-semibold text-ink">Access</p>
              <p className="mt-1 text-[9px] leading-[14px] text-muted">
                {downloadable
                  ? 'Your teacher allows this file to be downloaded for offline study.'
                  : 'Your teacher shared this resource for viewing in Kakshya. Downloads are not enabled.'}
              </p>
            </div>

            {downloadable ? (
              downloadState.state === 'not-downloaded' ? (
                <button
                  type="button"
                  onClick={download}
                  className="focus-ring inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-control bg-brand px-4 text-[10px] font-semibold text-white hover:bg-brand-strong"
                >
                  <Download size={15} strokeWidth={1.8} />
                  Download for offline
                </button>
              ) : (
                <div className="flex shrink-0 gap-2">
                  {downloadState.state === 'update-available' ? (
                    <button
                      type="button"
                      onClick={download}
                      className="focus-ring inline-flex h-10 items-center gap-2 rounded-control bg-brand px-3 text-[10px] font-semibold text-white hover:bg-brand-strong"
                    >
                      <RefreshCw size={14} strokeWidth={1.8} />
                      Update copy
                    </button>
                  ) : (
                    <span className="inline-flex h-10 items-center gap-2 rounded-control bg-success-soft px-3 text-[10px] font-semibold text-success-strong">
                      <CheckCircle2 size={14} strokeWidth={1.8} />
                      Offline ready
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={remove}
                    aria-label="Remove offline copy"
                    className="focus-ring grid h-10 w-10 place-items-center rounded-control border border-line text-muted hover:bg-subtle hover:text-danger"
                  >
                    <Trash2 size={15} strokeWidth={1.8} />
                  </button>
                </div>
              )
            ) : null}
          </div>
        </section>
      </div>
    </StudentShell>
  )
}

export default StudentResourcePage
