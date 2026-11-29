import { useEffect, useState } from 'react'
import { subscribeToClassroomLoad, getClassroomLoadState, refreshClassroomDirectory } from './classroomStartup'
import { subscribeToMembershipChanges } from './localMemberships'

const CLASS_EVENT = 'kakshya:server-classes-changed'

// Re-render on both same-tab writes and cross-tab cache refreshes. Reading
// classes from localStorage without a subscription froze useMemo-based lists.
export function useClassroomDirectory() {
  const [revision, forceUpdate] = useState(0)
  useEffect(() => {
    const refresh = () => forceUpdate((value) => value + 1)
    const onStorage = (event) => {
      if (event.key === 'kakshya:server-classes:v1') refresh()
    }
    const stopLoading = subscribeToClassroomLoad(refresh)
    const stopMembership = subscribeToMembershipChanges(refresh)
    window.addEventListener(CLASS_EVENT, refresh)
    window.addEventListener('storage', onStorage)
    // The directory can finish loading between the render that reads it
    // and this passive effect. Subscribe first, then re-read the snapshot
    // (including the memoized class rows) so no pre-subscription update
    // can leave the mounted page stuck in its initial loading state.
    refresh()
    return () => {
      stopLoading()
      stopMembership()
      window.removeEventListener(CLASS_EVENT, refresh)
      window.removeEventListener('storage', onStorage)
    }
  }, [])
  return { ...getClassroomLoadState(), revision }
}

export function retryClassroomDirectory() {
  return refreshClassroomDirectory()
}
