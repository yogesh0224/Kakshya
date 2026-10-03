// Locale-sensitive formatting lives outside components; English UI copy is the first slice.
export const teachingTimeZone = "Asia/Kathmandu";
export function formatTime(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: teachingTimeZone,
  }).format(new Date(value));
}
export function formatDay(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: teachingTimeZone,
  }).format(new Date(value));
}
export function minutesUntil(startsAt: string, referenceTime: string) {
  return Math.max(
    0,
    Math.ceil((Date.parse(startsAt) - Date.parse(referenceTime)) / 60000),
  );
}
