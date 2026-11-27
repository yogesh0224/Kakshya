// Same-document browser history can change institution, class, date or tab.
// Explicit PUSH/REPLACE actions are checked at the initiating controls.
export function shouldBlockInstitutionHistory({ currentLocation, nextLocation, historyAction }, needsConfirmation) {
  if (historyAction !== 'POP' || !needsConfirmation) return false
  return currentLocation.pathname !== nextLocation.pathname
    || currentLocation.search !== nextLocation.search
    || currentLocation.hash !== nextLocation.hash
}
