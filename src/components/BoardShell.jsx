import { Monitor } from 'lucide-react'
import BrandMark from './BrandMark'

export default function BoardShell({ children, compact = false, teaching = false }) {
  return <div className="min-h-screen bg-[#F6F8FC] text-[#14243D]">

    <header className="relative z-10 border-b border-[#E1E7F1] bg-white/90">
      <div className="mx-auto flex h-16 w-full max-w-[1020px] items-center justify-between px-4 sm:px-9">
        <span aria-label="Kakshya"><BrandMark/></span>
        <span className="inline-flex items-center gap-2 text-[12px] font-medium text-muted"><Monitor size={15}/> Class board</span>
      </div>
    </header>
    <main className={'relative z-10 mx-auto w-full px-5 pb-16 sm:px-8 ' + (compact ? 'max-w-[550px] pt-6 sm:pt-12' : teaching ? 'max-w-[1440px] pt-5 sm:pt-7' : 'max-w-[1020px] pt-8 sm:pt-11')}>{children}</main>
  </div>
}
