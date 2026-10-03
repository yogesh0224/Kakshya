export type Scenario =
  | "ready"
  | "empty"
  | "unscheduled"
  | "live"
  | "provider"
  | "offline"
  | "error"
  | "loading";
export const scenarios: Scenario[] = [
  "ready",
  "empty",
  "unscheduled",
  "live",
  "provider",
  "offline",
  "error",
  "loading",
];
export interface TeachingClass {
  id: string;
  name: string;
  context: string;
  students: number;
  location: string;
}
export interface Resource {
  id: string;
  name: string;
  kind: "document" | "diagram" | "practice";
  description: string;
  pages: number;
  resumePage: number;
  classId: string;
  visibility: "Shared with class" | "Teacher only";
}
export interface TeachingSession {
  id: string;
  classId: string;
  startsAt: string;
  endsAt: string;
  status: "upcoming" | "live" | "completed";
}
export interface AttentionItem {
  id: string;
  title: string;
  description: string;
  classId: string;
}
export interface TeachingDay {
  referenceTime: string;
  classes: TeachingClass[];
  resources: Resource[];
  sessions: TeachingSession[];
  attention: AttentionItem[];
  providerReady: boolean;
}
