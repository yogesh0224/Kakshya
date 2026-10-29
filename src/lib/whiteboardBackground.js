// Classroom presets are shared by the live board and Class Memory.
// Never allow arbitrary CSS supplied by the API or an old browser draft.
export const WHITEBOARD_BACKGROUNDS = [
  { id: 'grid', label: 'Light grid', color: '#ffffff', dark: false },
  { id: 'white', label: 'Plain white', color: '#ffffff', dark: false },
  { id: 'ruled', label: 'Ruled paper', color: '#fffefa', dark: false },
  { id: 'dots', label: 'Dotted paper', color: '#ffffff', dark: false },
  { id: 'cream', label: 'Warm cream', color: '#fff5df', dark: false },
  { id: 'dark', label: 'Dark board', color: '#131a2b', dark: true },
  { id: 'green', label: 'Green chalkboard', color: '#164b3b', dark: true },
]

export function normalizeWhiteboardBackground(value) {
  return WHITEBOARD_BACKGROUNDS.some((preset) => preset.id === value) ? value : 'grid'
}

export function whiteboardBackgroundStyle(value) {
  switch (normalizeWhiteboardBackground(value)) {
    case 'white': return { backgroundColor: '#ffffff' }
    case 'ruled': return {
      backgroundColor: '#fffefa',
      backgroundImage: 'linear-gradient(to bottom, transparent 35px, #d9e5ef 35px, #d9e5ef 36px)',
      backgroundSize: '100% 36px',
    }
    case 'dots': return {
      backgroundColor: '#ffffff',
      backgroundImage: 'radial-gradient(#c9d4e4 1px, transparent 1.2px)',
      backgroundSize: '24px 24px',
    }
    case 'cream': return { backgroundColor: '#fff5df' }
    case 'dark': return { backgroundColor: '#131a2b' }
    case 'green': return { backgroundColor: '#164b3b' }
    default: return {
      backgroundColor: '#ffffff',
      backgroundImage: 'linear-gradient(#e8edf4 1px, transparent 1px), linear-gradient(90deg, #e8edf4 1px, transparent 1px)',
      backgroundSize: '30px 30px',
    }
  }
}

export function isDarkWhiteboardBackground(value) {
  return WHITEBOARD_BACKGROUNDS.find((preset) => preset.id === normalizeWhiteboardBackground(value))?.dark || false
}
