import { useEffect, useMemo, useState } from 'react'
import {
  ExternalLink,
  HardDrive,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import StudentShell from '../components/StudentShell'
import { studentExperience } from '../data/studentExperience'
import {
  downloadResource,
  formatBytes,
  getDownloadedResources,
  getStorageUsage,
  removeResourceDownload,
} from '../lib/localDownloads'
import { getPreferences } from '../lib/localSettings'

function StudentDownloadsPage() {
  const [downloads, setDownloads] = useState(() => getDownloadedResources())
  const [message, setMessage] = useState('')
  const usage = useMemo(() => getStorageUsage(), [downloads])
  const percent = Math.min((usage.usedBytes / usage.limitBytes) * 100, 100)

  useEffect(() => {
    if (getPreferences('student').downloads.askBeforeUpdates) return

    let cancelled = false

    async function updatePendingFiles() {
      const pending = getDownloadedResources().filter(
        (item) => (item.version || 1) < (item.resource.version || 1),
      )

      if (!pending.length) return

      let updated = 0
      for (const item of pending) {
        const result = await downloadResource(item.resource)
        if (result.ok) updated += 1
      }

      if (!cancelled && updated) {
        setDownloads(getDownloadedResources())
        setMessage(updated + ' offline file' + (updated === 1 ? '' : 's') + ' updated automatically.')
      }
    }

    updatePendingFiles()
    return () => {
      cancelled = true
    }
  }, [])

  function refresh() {
    setDownloads(getDownloadedResources())
  }

  async function remove(resourceId) {
    await removeResourceDownload(resourceId)
    refresh()
    setMessage('Offline copy removed.')
  }

  async function update(resource) {
    const result = await downloadResource(resource)
    if (!result.ok) {
      setMessage(
        result.reason === 'storage-full'
          ? 'Storage is full. Remove an offline copy before updating.'
          : ['network-error', 'fetch-failed'].includes(result.reason)
            ? 'Could not download the newer file. Check your connection and try again.'
            : 'This resource can no longer be downloaded.',
      )
      return
    }

    refresh()
    setMessage('Offline copy updated.')
  }

  return (
    <StudentShell student={studentExperience.student} dateLabel={studentExperience.dateLabel}>
      <div className="mx-auto max-w-[860px] px-4 pb-8 pt-5 sm:px-5 lg:px-7 lg:pt-7">
        <div>
          <p className="text-[10.5px] font-medium text-muted">Low-data access</p>
          <h1 className="mt-0.5 text-[26px] font-semibold tracking-[-0.035em] text-ink sm:text-[30px]">Downloads</h1>
          <p className="mt-1 text-[11px] text-muted">Material saved on this device for study without repeated data use.</p>
        </div>

        <section className="mt-5 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
              <HardDrive size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold text-ink">Offline storage</p>
                <p className="text-[9px] text-muted">{formatBytes(usage.usedBytes)} of {formatBytes(usage.limitBytes)}</p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF2F6]">
                <div className="h-full rounded-full bg-brand" style={{ width: percent + '%' }} />
              </div>
              <p className="mt-2 text-[8.8px] leading-[14px] text-muted">
                Remove local copies anytime. The teacher’s shared resource stays in Kakshya.
              </p>
            </div>
          </div>
        </section>

        {message ? (
          <div role="status" className="mt-3 rounded-control border border-brand/20 bg-brand-soft px-3 py-2.5 text-[9.5px] text-brand">
            {message}
          </div>
        ) : null}

        <section className="mt-4 space-y-2.5">
          {downloads.map((item) => {
            const updateAvailable = (item.version || 1) < (item.resource.version || 1)
            return (
              <article key={item.resourceId} className="rounded-row border border-line bg-surface p-3.5 shadow-panel">
                <div className="flex items-start gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-success-soft text-success">
                    <HardDrive size={17} strokeWidth={1.8} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link
                      to={'/student/resources/' + item.resource.id}
                      className="focus-ring block truncate rounded-[5px] text-[11px] font-semibold text-ink hover:text-brand"
                    >
                      {item.resource.name}
                    </Link>
                    <p className="mt-0.5 text-[9px] text-muted">{item.resource.classTitle} · {formatBytes(item.sizeBytes)}</p>
                    <p className="mt-1.5 text-[8.8px] text-[#42516A]">
                      Downloaded {new Date(item.downloadedAt).toLocaleDateString()}
                    </p>
                    {updateAvailable ? (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2 py-1 text-[8.5px] font-semibold text-attention-strong">
                        <RefreshCw size={11} strokeWidth={1.8} />
                        Newer version available
                      </p>
                    ) : (
                      <p className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2 py-1 text-[8.5px] font-semibold text-success-strong">
                        <WifiOff size={11} strokeWidth={1.8} />
                        Ready offline
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex gap-2 border-t border-line pt-3">
                  {updateAvailable ? (
                    <button
                      type="button"
                      onClick={() => update(item.resource)}
                      className="focus-ring inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-control bg-brand text-[9.5px] font-semibold text-white hover:bg-brand-strong"
                    >
                      <RefreshCw size={13} strokeWidth={1.8} />
                      Update
                    </button>
                  ) : (
                    <a
                      href={item.cachedUrl || item.resource.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="focus-ring inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-control border border-line text-[9.5px] font-semibold text-brand hover:bg-subtle"
                    >
                      <ExternalLink size={13} strokeWidth={1.8} aria-hidden="true" />
                      Open file
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(item.resourceId)}
                    className="focus-ring inline-flex h-9 items-center justify-center gap-1.5 rounded-control border border-line px-3 text-[9.5px] font-semibold text-muted hover:bg-subtle hover:text-danger"
                  >
                    <Trash2 size={13} strokeWidth={1.8} />
                    Remove
                  </button>
                </div>
              </article>
            )
          })}
        </section>

        {!downloads.length ? (
          <div className="mt-4 rounded-row border border-dashed border-line-strong bg-surface px-4 py-9 text-center">
            <HardDrive size={22} strokeWidth={1.7} className="mx-auto text-muted" />
            <p className="mt-2 text-[10.5px] font-semibold text-ink">No offline files</p>
            <p className="mt-1 text-[9px] text-muted">Download approved class resources to study with less data.</p>
            <Link to="/student/classes" className="focus-ring mt-3 inline-flex h-9 items-center rounded-control bg-brand px-4 text-[9.5px] font-semibold text-white">
              Open classes
            </Link>
          </div>
        ) : null}
      </div>
    </StudentShell>
  )
}

export default StudentDownloadsPage
