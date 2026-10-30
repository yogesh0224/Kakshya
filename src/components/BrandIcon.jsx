// Shared decorative artwork for all Kakshya brand placements.
// The source Adobe Illustrator PDF uses the alternate wordmark "Kakssyaa";
// the application's accessible product name remains "Kakshya".
export default function BrandIcon({ className = '', animated = false }) {
  return (
    <img
      src="/brand/kakshya-symbol.svg"
      width="54"
      height="36"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={'block shrink-0 object-contain ' + (animated ? 'kakshya-brand-breathe ' : '') + className}
    />
  )
}
