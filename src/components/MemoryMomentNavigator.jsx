import { Search, Star } from 'lucide-react'
import { memoryMomentTimeLabel, searchMemoryMoments } from '../lib/classMemoryPresentation'

const MAX_VISIBLE_RESULTS = 60

export function MemoryMomentNavigator({
  trace,
  query, onQueryChange,
  bookmarkedIndexes = [],
  showBookmarks = false,
  onlyBookmarked = false, onOnlyBookmarkedChange,
  onJump,
  bookmarksLoading = false, bookmarksError = '', onRetryBookmarks,
}) {
  const searching = Boolean(query.trim()) || onlyBookmarked
  const matches = searching
    ? searchMemoryMoments(trace, query, { bookmarkedIndexes, onlyBookmarked })
    : []
  const visible = matches.slice(0, MAX_VISIBLE_RESULTS)

  return (
    <section aria-label="Find moments in this lesson"
      className="mt-4 rounded-[13px] border border-line bg-white px-4 py-3 shadow-xs">
      <div className="flex flex-wrap items-center gap-3 sm:flex-nowrap">
        <label className="relative min-w-[190px] flex-1">
          <Search size={16} aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <span className="sr-only">Search this lesson's teaching moments</span>
          <input type="search" value={query} onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Find a slide, page, whiteboard or moment"
            className="focus-ring min-h-10 w-full rounded-[8px] border border-line bg-white pl-9 pr-3 text-[12px] text-ink placeholder:text-muted" />
        </label>
        {showBookmarks ? (
          <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#475467]">
            <input type="checkbox" checked={onlyBookmarked}
              onChange={(event) => onOnlyBookmarkedChange(event.target.checked)}
              disabled={bookmarksLoading}
              className="focus-ring h-4 w-4" />
            <Star size={15} aria-hidden="true" />
            Bookmarked ({bookmarkedIndexes.length})
          </label>
        ) : null}
      </div>
      {bookmarksLoading ? (
        <p role="status" className="mt-2 text-[11px] text-muted">Loading your saved moments…</p>
      ) : null}
      {bookmarksError ? (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-danger">
          <span>{bookmarksError}</span>
          {onRetryBookmarks ? (
            <button type="button" onClick={onRetryBookmarks}
              className="focus-ring rounded-[6px] border border-danger/30 px-2 py-1 font-semibold">Reload bookmarks</button>
          ) : null}
        </div>
      ) : null}
      {searching ? (
        <div className="mt-3">
          <p role="status" className="mb-2 text-[11px] font-medium text-muted">
            {matches.length} {matches.length === 1 ? 'moment found' : 'moments found'}
            {matches.length > visible.length ? ' · showing first ' + visible.length : ''}
          </p>
          {visible.length ? (
            <div className="grid max-h-60 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {visible.map((result) => (
                <button type="button" key={result.index}
                  onClick={() => onJump(result.index)}
                  className="focus-ring flex min-w-0 items-center gap-2 rounded-[8px] border border-line px-3 py-2 text-left hover:border-brand/30 hover:bg-brand-soft">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-subtle text-[11px] font-bold text-muted">
                    {result.index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12px] font-semibold text-ink">{result.title}</span>
                    <span className="block truncate text-[11px] text-muted">
                      {result.position}
                      {memoryMomentTimeLabel(result) ? ' · ' + memoryMomentTimeLabel(result) : ''}
                    </span>
                  </span>
                  {result.bookmarked ? (
                    <Star size={15} fill="currentColor" className="shrink-0 text-attention" aria-label="Bookmarked" />
                  ) : null}
                </button>
              ))}
            </div>
          ) : <p className="text-[12px] text-muted">No matching moments. Try a material name, page number or whiteboard.</p>}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-muted">
          Search this saved teaching sequence by document name, slide/page number, whiteboard or moment number.
        </p>
      )}
    </section>
  )
}
