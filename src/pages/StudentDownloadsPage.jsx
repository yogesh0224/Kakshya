/**
 * @deprecated ARCHIVED DEMO-ERA UI
 * This standalone student downloads page is unrouted and superseded by SharedMaterialsPage.jsx (/materials).
 */
import { useEffect, useMemo, useState } from 'react'
import {
  ExternalLink,
  HardDrive,
  RefreshCw,
  Trash2,
  WifiOff,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import WorkspaceShell from '../components/WorkspaceShell'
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
    <WorkspaceShell>
      <main className="app-page-enter ui-container-standard ui-page">
        <div>
          <p className="ui-label text-muted">Low-data access</p>
          <h1 className="mt-1 ui-page-title text-ink">Downloads</h1>
          <p className="mt-1 ui-body text-muted">
            Files saved on this device for study without repeated data use.
          </p>
        </div>

        <section className="app-panel-interactive mt-5 rounded-panel border border-line bg-surface p-4 shadow-panel">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
              <HardDrive size={18} strokeWidth={1.8} aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-3">
                <p className="ui-label text-ink">Offline storage</p>
                <p className="ui-meta text-muted">{formatBytes(usage.usedBytes)} of {formatBytes(usage.limitBytes)}</p>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEF2F6]">
                <div className="h-full rounded-full bg-brand" style={{ width: percent + '%' }} />
              </div>
              <p className="mt-2 ui-meta text-muted">
                Removing a local copy never removes the teacher’s shared resource.
              </p>
            </div>
          </div>
        </section>

        {message ? (
          <div role="status" className="mt-3 rounded-control border border-brand/20 bg-brand-soft px-3 py-2.5 ui-meta text-brand">
            {message}
          </div>
        ) : null}

        <section className="mt-4 overflow-hidden rounded-panel border border-line bg-surface shadow-panel">
          <div className="flex min-h-[56px] items-center justify-between gap-3 border-b border-line px-4">
            <div>
              <h2 className="ui-panel-title text-ink">Saved offline</h2>
              <p className="mt-0.5 ui-meta text-muted">
                {downloads.length} {downloads.length === 1 ? 'file' : 'files'} on this device
              </p>
            </div>
          </div>

          {downloads.length ? (
            <div className="divide-y divide-line">
              {downloads.map((item) => {
                const updateAvailable = (item.version || 1) < (item.resource.version || 1)

                return (
                  <div
                    key={item.resourceId}
                    className="app-row-interactive grid gap-3 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_150px_auto] sm:items-center"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[11px] bg-success-soft text-success">
                        <HardDrive size={18} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <Link
                          to={'/student/resources/' + item.resource.id}
                          className="focus-ring block truncate rounded-[5px] text-[13.5px] font-semibold text-ink hover:text-brand"
                        >
                          {item.resource.name}
                        </Link>
                        <p className="mt-0.5 truncate ui-meta text-muted">
                          {item.resource.classTitle} · {formatBytes(item.sizeBytes)}
                        </p>
                      </div>
                    </div>

                    <div className="ml-[56px] sm:ml-0">
                      {updateAvailable ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-attention-soft px-2.5 py-1 ui-meta font-semibold text-attention-strong">
                          <RefreshCw size={12} strokeWidth={1.8} />
                          Update available
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-2.5 py-1 ui-meta font-semibold text-success-strong">
                          <WifiOff size={12} strokeWidth={1.8} />
                          Offline ready
                        </span>
                      )}
                      <p className="mt-1 ui-meta text-muted">
                        Saved {new Date(item.downloadedAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="ml-[56px] flex gap-2 sm:ml-0">
                      {updateAvailable ? (
                        <button
                          type="button"
                          onClick={() => update(item.resource)}
                          className="ui-control ui-control-sm ui-button focus-ring border-brand bg-brand text-white hover:bg-brand-strong"
                        >
                          <RefreshCw size={13.5} strokeWidth={1.8} />
                          Update
                        </button>
                      ) : (
                        <a
                          href={item.cachedUrl || item.resource.downloadUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="ui-control ui-control-sm ui-button focus-ring bg-white text-brand hover:bg-subtle"
                        >
                          <ExternalLink size={13.5} strokeWidth={1.8} aria-hidden="true" />
                          Open
                        </a>
                      )}

                      <button
                        type="button"
                        onClick={() => remove(item.resourceId)}
                        aria-label={'Remove offline copy of ' + item.resource.name}
                        className="ui-icon-button focus-ring rounded-control border border-line bg-white text-muted hover:bg-subtle hover:text-danger"
                      >
                        <Trash2 size={14.5} strokeWidth={1.8} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="px-5 py-10 text-center">
              <HardDrive size={22} strokeWidth={1.7} className="mx-auto text-muted" />
              <p className="mt-2 ui-label text-ink">No offline files</p>
              <p className="mt-1 ui-meta text-muted">Save approved class resources when you want lower-data access.</p>
              <Link
                to="/materials"
                className="ui-control ui-control-md ui-button focus-ring mt-4 border-brand bg-brand text-white hover:bg-brand-strong"
              >
                Browse materials
              </Link>
            </div>
          )}
        </section>
      </main>
    </WorkspaceShell>
  )
}

export default StudentDownloadsPage
