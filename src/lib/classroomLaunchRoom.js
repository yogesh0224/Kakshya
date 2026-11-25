// Never guess which physical board should receive a manual classroom launch.
// A single eligible room is unambiguous; multiple rooms require a deliberate choice.
export function resolveLaunchRoom(pairedRooms, selectedRoomId = '') {
  const rooms = Array.isArray(pairedRooms) ? pairedRooms.filter((room) =>
    room && room.paired === true && room.id) : []
  if (rooms.length === 1) return rooms[0]
  if (rooms.length === 0 || !selectedRoomId) return null
  return rooms.find((room) => String(room.id) === String(selectedRoomId)) || null
}
