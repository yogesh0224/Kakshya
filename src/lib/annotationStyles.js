export const PEN_COLORS = [
  { id: 'blue', label: 'Blue', value: '#155EEF' },
  { id: 'black', label: 'Black', value: '#101828' },
  { id: 'white', label: 'White chalk', value: '#FFFFFF' },
  { id: 'red', label: 'Red', value: '#D92D20' },
  { id: 'green', label: 'Green', value: '#079455' },
]

export const HIGHLIGHT_COLORS = [
  { id: 'yellow', label: 'Yellow', value: '#FEC84B' },
  { id: 'orange', label: 'Orange', value: '#F79009' },
  { id: 'green', label: 'Green', value: '#32D583' },
  { id: 'pink', label: 'Pink', value: '#F670C7' },
]

export const STROKE_SIZES = {
  pen: [
    { id: 'thin', label: 'Thin', width: 3 },
    { id: 'medium', label: 'Medium', width: 5 },
    { id: 'thick', label: 'Thick', width: 8 },
  ],
  highlight: [
    { id: 'thin', label: 'Thin', width: 14 },
    { id: 'medium', label: 'Medium', width: 22 },
    { id: 'thick', label: 'Thick', width: 32 },
  ],
}

export function annotationColorForTool(tool, preferred) {
  if (preferred) return preferred
  return tool === 'highlight' ? '#F79009' : '#155EEF'
}

export function annotationWidthForTool(tool, preferred) {
  const width = Number(preferred)
  if (Number.isFinite(width) && width > 0) return width
  return tool === 'highlight' ? 18 : 4
}

export function annotationOpacityForTool(tool, preferred) {
  const opacity = Number(preferred)
  if (Number.isFinite(opacity) && opacity > 0 && opacity <= 1) return opacity
  return tool === 'highlight' ? 0.32 : 0.95
}

export function annotationStrokeStyle(stroke = {}) {
  return {
    color: annotationColorForTool(stroke.tool, stroke.color),
    width: annotationWidthForTool(stroke.tool, stroke.width),
    opacity: annotationOpacityForTool(stroke.tool, stroke.opacity),
  }
}
