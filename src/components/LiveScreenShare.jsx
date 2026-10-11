import { useEffect, useRef } from 'react'

export default function LiveScreenShare({ track, label = 'Teacher screen sharing' }) {
  const container = useRef(null)

  useEffect(() => {
    if (!track || !container.current) return undefined
    const video = track.attach()
    video.autoplay = true
    video.playsInline = true
    video.muted = true
    video.className = 'h-full max-h-full w-full object-contain'
    container.current.replaceChildren(video)
    return () => {
      track.detach(video)
      video.remove()
    }
  }, [track])

  if (!track) return null
  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[#101828]">
      <div className="shrink-0 px-4 py-2 text-[12px] font-semibold text-white">
        {label} · Live screen
      </div>
      <div ref={container} className="flex min-h-0 flex-1 items-center justify-center overflow-hidden" />
    </div>
  )
}
