import BrandIcon from './BrandIcon'

function BrandMark({ compact = false, inverse = false }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandIcon className={compact ? 'h-[31px] w-[47px]' : 'h-[34px] w-[51px]'} />
      {!compact && (
        <span className={'text-[21px] font-semibold tracking-[-0.035em] ' + (inverse ? 'text-white' : 'text-ink')}>
          Kakshya
        </span>
      )}
    </span>
  )
}

export default BrandMark
