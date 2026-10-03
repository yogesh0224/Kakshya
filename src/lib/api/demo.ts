import type {
  Scenario,
  TeachingClass,
  TeachingDay,
} from "../../entities/teaching";

// Deterministic fixture adapter. Replace at the service boundary when authenticated APIs exist.
// No fixture action claims to broadcast, upload, invite students, or persist to a server.
const classes: TeachingClass[] = [
  {
    id: "dbms",
    name: "Database Management Systems",
    context: "BCA · Semester III",
    students: 42,
    location: "Room A-204",
  },
  {
    id: "web",
    name: "Web Technology",
    context: "BCA · Semester III",
    students: 36,
    location: "Lab C-102",
  },
  {
    id: "c",
    name: "C Programming",
    context: "BCA · Semester I",
    students: 48,
    location: "Room B-203",
  },
  {
    id: "tuition",
    name: "DBMS Tuition",
    context: "Private group · Online",
    students: 11,
    location: "Online",
  },
];
export const demoDay: TeachingDay = {
  referenceTime: "2026-10-03T09:42:00+05:45",
  classes,
  providerReady: true,
  resources: [
    {
      id: "normalization",
      classId: "dbms",
      name: "Normalization.pdf",
      kind: "document",
      description: "Third Normal Form · Continue on page 14",
      pages: 18,
      resumePage: 14,
      visibility: "Shared with class",
    },
    {
      id: "er-diagram",
      classId: "dbms",
      name: "ER Diagram.png",
      kind: "diagram",
      description: "Library database · Used in last class",
      pages: 1,
      resumePage: 1,
      visibility: "Shared with class",
    },
    {
      id: "sql-practice",
      classId: "dbms",
      name: "SQL Practice",
      kind: "practice",
      description: "12 questions · Prepared for today",
      pages: 1,
      resumePage: 1,
      visibility: "Teacher only",
    },
  ],
  sessions: [
    {
      id: "session-dbms",
      classId: "dbms",
      startsAt: "2026-10-03T10:00:00+05:45",
      endsAt: "2026-10-03T10:45:00+05:45",
      status: "upcoming",
    },
    {
      id: "session-web",
      classId: "web",
      startsAt: "2026-10-03T12:15:00+05:45",
      endsAt: "2026-10-03T13:00:00+05:45",
      status: "upcoming",
    },
    {
      id: "session-c",
      classId: "c",
      startsAt: "2026-10-03T14:30:00+05:45",
      endsAt: "2026-10-03T15:15:00+05:45",
      status: "upcoming",
    },
    {
      id: "session-tuition",
      classId: "tuition",
      startsAt: "2026-10-03T16:30:00+05:45",
      endsAt: "2026-10-03T17:15:00+05:45",
      status: "upcoming",
    },
  ],
  attention: [
    {
      id: "prepare-web",
      classId: "web",
      title: "Prepare your next teaching desk",
      description: "Web Technology · No resources prepared",
    },
    {
      id: "tuition-resources",
      classId: "tuition",
      title: "Choose material for tuition",
      description: "DBMS Tuition · Reuse a library resource",
    },
  ],
};

export function getDemoDay(scenario: Scenario): TeachingDay {
  const day = structuredClone(demoDay);
  if (scenario === "empty")
    return { ...day, classes: [], sessions: [], resources: [], attention: [] };
  if (scenario === "unscheduled") day.sessions = [];
  if (scenario === "live") day.sessions[0].status = "live";
  if (scenario === "provider") day.providerReady = false;
  return day;
}

export async function readTeachingDay(
  scenario: Scenario,
  signal?: AbortSignal,
): Promise<TeachingDay> {
  // Abortable latency makes loading/error states reviewable through the same query lifecycle.
  await new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(
      () => {
        signal?.removeEventListener("abort", abort);
        resolve();
      },
      scenario === "loading" ? 2500 : 120,
    );
    signal?.addEventListener("abort", abort, { once: true });
  });
  if (scenario === "error")
    throw new Error("The sample teaching day could not be loaded.");
  return getDemoDay(scenario);
}
