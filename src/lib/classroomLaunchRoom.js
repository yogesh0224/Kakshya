// Never guess which physical board should receive a manual classroom launch.
// A single eligible room is unambiguous; multiple rooms require a deliberate choice.
export function resolveLaunchRoom(pairedRooms, selectedRoomId = '') {
  const rooms = Array.isArray(pairedRooms) ? pairedRooms.filter((room) =>
    room && room.paired === true && room.id) : []
  // An explicit choice remains binding even if a refresh leaves just one
  // different room paired. Never silently redirect to that remaining board.
  if (selectedRoomId) return rooms.find((room) => String(room.id) === String(selectedRoomId)) || null
  return rooms.length === 1 ? rooms[0] : null
}
