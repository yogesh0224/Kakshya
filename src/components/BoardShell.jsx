import { Monitor } from 'lucide-react'
import BrandMark from './BrandMark'

export default function BoardShell({ children, compact = false, teaching = false }) {
  return <div className="min-h-screen bg-[#F5F7FC] text-[#14243D]">

    <header className="relative z-10 border-b border-[#E1E7F1] bg-white/90">
      <div className="mx-auto flex h-16 w-full max-w-[1020px] items-center justify-between px-4 sm:px-9">
        <span aria-label="Kakshya"><BrandMark/></span>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#D8E3F4] bg-[#F8FAFD] px-2 py-1.5 text-[11px] font-bold text-muted"><Monitor size={15}/> CLASS BOARD</span>
      </div>
    </header>
    <main className={'relative z-10 mx-auto w-full px-5 pb-16 sm:px-8 ' + (compact ? 'max-w-[550px] pt-6 sm:pt-12' : teaching ? 'max-w-[1440px] pt-5 sm:pt-7' : 'max-w-[1020px] pt-8 sm:pt-11')}>{children}</main>
  </div>
}
