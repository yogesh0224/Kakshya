// Keep responses from an old class login or an older poll from repainting a
// shared board. This is a UI consistency guard; the backend remains the
// authority for class sessions, expiry and access revocation.
export function createClassLobbyRefreshFence() {
  let generation = 0
  let latestRequest = 0
  let changingSession = false

  return {
    beginRefresh() {
      if (changingSession) return null
      return { generation, request: ++latestRequest }
    },
    shouldApply(ticket) {
      return Boolean(ticket) && !changingSession &&
        ticket.generation === generation && ticket.request === latestRequest
    },
    beginSessionChange() {
      changingSession = true
      generation += 1
      latestRequest = 0
    },
    endSessionChange() {
      generation += 1
      latestRequest = 0
      changingSession = false
    },
    invalidate() {
      generation += 1
      latestRequest = 0
    },
  }
}
