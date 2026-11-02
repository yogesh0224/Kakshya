import BrandMark from './BrandMark'
import BrandIcon from './BrandIcon'

export function Skeleton({ className = '', style = {}, ...props }) {
  return (
    <div
      className={'ui-skeleton ' + className}
      style={style}
      aria-hidden="true"
      {...props}
    />
  )
}

export function SkeletonText({ lines = 3, className = '' }) {
  const widths = ['w-full', 'w-[90%]', 'w-[75%]', 'w-[60%]']
  return (
    <div className={'space-y-2 ' + className} aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          className={'h-3.5 rounded-[6px] ' + (widths[index % widths.length] || 'w-full')}
        />
      ))}
    </div>
  )
}

export function SkeletonCard({ className = '' }) {
  return (
    <div
      className={
        'rounded-[14px] border border-line bg-surface p-5 shadow-panel ' + className
      }
      aria-hidden="true"
    >
      <div className="flex items-center gap-3">
        <Skeleton className="h-10 w-10 shrink-0 rounded-[10px]" />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Skeleton className="h-4 w-3/5 rounded-[6px]" />
          <Skeleton className="h-3 w-2/5 rounded-[5px]" />
        </div>
      </div>
      <div className="mt-4 space-y-2">
        <Skeleton className="h-3 w-full rounded-[5px]" />
        <Skeleton className="h-3 w-4/5 rounded-[5px]" />
      </div>
      <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-3.5">
        <Skeleton className="h-3 w-24 rounded-[5px]" />
        <Skeleton className="h-7 w-20 rounded-[8px]" />
      </div>
    </div>
  )
}

export function SkeletonRow({ className = '' }) {
  return (
    <div
      className={'flex items-center gap-3 px-4 py-3.5 ' + className}
      aria-hidden="true"
    >
      <Skeleton className="h-10 w-10 shrink-0 rounded-[10px]" />
      <div className="min-w-0 flex-1 space-y-1.5">
        <Skeleton className="h-4 w-1/2 rounded-[6px]" />
        <Skeleton className="h-3 w-1/3 rounded-[5px]" />
      </div>
      <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
      <Skeleton className="h-4 w-4 shrink-0 rounded-full" />
    </div>
  )
}

export function SkeletonWorkspacePage({ label = 'Loading your workspace…' }) {
  return (
    <div
      className="flex min-h-screen bg-[#F8FAFD]"
      role="status"
      aria-label="Loading Kakshya"
    >
      {/* Desktop sidebar placeholder */}
      <aside className="sticky top-0 hidden h-screen w-[240px] shrink-0 border-r border-line bg-surface lg:flex lg:flex-col">
        <div className="flex h-[60px] items-center border-b border-line px-5">
          <BrandMark />
        </div>
        <div className="space-y-2 p-3 pt-4">
          {Array.from({ length: 5 }).map((_, index) => (
            <div key={index} className="flex h-10 items-center gap-3 rounded-[9px] px-3">
              <Skeleton className="h-5 w-5 shrink-0 rounded-[6px]" />
              <Skeleton className="h-3.5 w-28 rounded-[5px]" />
            </div>
          ))}
        </div>
        <div className="mt-auto border-t border-line p-3">
          <div className="flex items-center gap-2.5 rounded-[10px] bg-subtle p-2">
            <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-3.5 w-24 rounded-[5px]" />
              <Skeleton className="h-2.5 w-14 rounded-[4px]" />
            </div>
          </div>
        </div>
      </aside>

      {/* Main page skeleton */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-40 flex h-[60px] items-center border-b border-line bg-surface/95 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <div className="hidden items-center gap-2 lg:flex">
            <Skeleton className="h-2 w-2 rounded-full" />
            <Skeleton className="h-3.5 w-24 rounded-[5px]" />
          </div>
          <div className="ml-auto flex items-center gap-2.5">
            <Skeleton className="hidden h-9 w-24 rounded-[8px] sm:block" />
            <Skeleton className="h-9 w-9 rounded-control" />
            <span className="hidden h-5 w-px bg-line sm:block" />
            <Skeleton className="h-8 w-8 rounded-full" />
          </div>
        </header>

        {/* Content canvas */}
        <main className="min-w-0 flex-1">
          <div className="ui-container-standard ui-page">
            <div className="mb-6 flex items-center gap-3 rounded-[12px] border border-line/70 bg-surface px-4 py-3 shadow-xs">
              <BrandIcon animated className="h-9 w-14" />
              <span className="ui-body-sm text-muted" aria-hidden="true">{label}</span>
            </div>
            {/* Header banner */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <Skeleton className="h-3 w-16 rounded-[4px]" />
                <Skeleton className="h-7 w-48 rounded-[8px]" />
                <Skeleton className="h-3.5 w-72 max-w-full rounded-[6px]" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-10 w-28 rounded-[9px]" />
                <Skeleton className="h-10 w-32 rounded-[9px]" />
              </div>
            </div>

            {/* Filter / tabs bar */}
            <div className="mt-6 flex flex-col gap-3 rounded-panel border border-line bg-surface p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-2">
                <Skeleton className="h-8 w-20 rounded-[8px]" />
                <Skeleton className="h-8 w-24 rounded-[8px]" />
                <Skeleton className="h-8 w-24 rounded-[8px]" />
              </div>
              <Skeleton className="h-9 w-full rounded-[8px] sm:w-64" />
            </div>

            {/* Card grid */}
            <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>

            <p className="sr-only">{label}</p>
          </div>
        </main>
      </div>
    </div>
  )
}
