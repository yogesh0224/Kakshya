import { useEffect, useRef } from 'react'
import { Laptop } from 'lucide-react'

export default function LiveScreenShare({
  track,
  title = 'Screen share',
  emptyTitle = 'Screen sharing is not active',
  emptyDetail = 'Shared applications and screens appear here.',
}) {
  const videoRef = useRef(null)

  useEffect(() => {
    const element = videoRef.current
    if (!track || !element) return undefined

    track.attach(element)
    return () => {
      try {
        track.detach(element)
      } catch {
        // Track cleanup is best effort during room reconnect/unmount.
      }
    }
  }, [track])

  if (!track) {
    return (
      <div className="mx-auto flex h-full min-h-[500px] w-full max-w-[1100px] items-center justify-center rounded-[10px] bg-[#101828] shadow-[0_18px_55px_rgba(16,24,40,0.22)]">
        <div className="px-6 text-center">
          <Laptop size={44} strokeWidth={1.5} className="mx-auto text-[#84ADFF]" aria-hidden="true" />
          <p className="mt-4 text-[16px] font-semibold text-white">{emptyTitle}</p>
          <p className="mt-1 text-[12px] text-[#98A2B3]">{emptyDetail}</p>
        </div>
      </div>
    )
  }

  return (
    <div className="relative mx-auto flex h-full min-h-[500px] w-full max-w-[1180px] items-center justify-center overflow-hidden rounded-[10px] bg-black shadow-[0_18px_55px_rgba(16,24,40,0.22)]">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="max-h-full max-w-full object-contain"
        aria-label={title}
      />
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
        {title}
      </span>
    </div>
  )
}
