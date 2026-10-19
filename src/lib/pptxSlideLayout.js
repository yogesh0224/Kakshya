// Text boxes in a PPTX use absolute slide coordinates. When the slide is resized,
// its type must resize with it; fixed px fonts clip as the viewer gets smaller.
// 960 CSS pixels is the reference slide width used by the existing layout.
export const PPTX_LAYOUT_REFERENCE_WIDTH = 960

export function pptxTextSizeCqw(fontSize = 18) {
  const requested = Number(fontSize)
  const baseSize = Math.max((Number.isFinite(requested) ? requested : 18) * 0.88, 8)
  return (baseSize * 100 / PPTX_LAYOUT_REFERENCE_WIDTH).toFixed(4) + 'cqw'
}
