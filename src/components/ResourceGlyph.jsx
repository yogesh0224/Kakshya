import { FileImage, FileText, Link2, Presentation } from 'lucide-react'

export default function ResourceGlyph({ type, compact = false }) {
  const map = {
    pdf: FileText,
    slides: Presentation,
    image: FileImage,
    link: Link2,
  }
  const Icon = Object.hasOwn(map, type) ? map[type] : FileText
  const size = compact ? 'h-9 w-9' : 'h-11 w-11'
  const tone =
    type === 'slides'
      ? 'bg-[#FFF0E6] text-[#E0561B]'
      : type === 'image'
        ? 'bg-success-soft text-success-strong'
        : type === 'link'
          ? 'bg-secondary-soft text-secondary'
          : 'bg-danger-soft text-danger'

  return (
    <span className={'grid shrink-0 place-items-center rounded-control ' + size + ' ' + tone}>
      <Icon size={19} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}
