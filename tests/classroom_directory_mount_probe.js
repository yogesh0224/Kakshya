// Test-only React fixture served by Vite in an isolated browser context.
import { createElement, useLayoutEffect, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { useClassroomDirectory } from '../src/lib/useClassroomDirectory'
import { getServerClasses, replaceServerClasses } from '../src/lib/localClasses'

replaceServerClasses([])

function DirectoryMountProbe() {
  const directory = useClassroomDirectory()
  const rows = useMemo(() => getServerClasses(), [directory.revision])
  const initialCount = useRef(rows.length)
  useLayoutEffect(() => {
    // The initial render already read zero classes. Layout effects run
    // before the production hook's passive subscription is installed.
    replaceServerClasses([{ id: 'mount-probe', title: 'Assigned during mount' }])
  }, [])

  return createElement('div', null,
    createElement('p', { 'data-testid': 'initial-directory-count' }, String(initialCount.current)),
    createElement('p', { 'data-testid': 'directory-rows' }, rows.map(row => row.title).join(', ') || 'No classes'),
    createElement('button', { onClick: () => replaceServerClasses([
      { id: 'mount-probe', title: 'Assigned after mount' },
    ]) }, 'Publish updated class'),
    createElement('button', { onClick: () => replaceServerClasses([]) }, 'Remove class'),
  )
}

createRoot(document.getElementById('root')).render(createElement(DirectoryMountProbe))
