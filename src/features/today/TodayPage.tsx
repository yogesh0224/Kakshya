import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Play,
  Users,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  useOnline,
  useTeachingDay,
  useWorkspaceHref,
} from "../../app/workspace";
import {
  ActionLink,
  Badge,
  Banner,
  EmptyState,
  LoadingPage,
  PageHeader,
  QueryError,
} from "../../components/ui";
import { ResourceList } from "../../components/domain/ResourceList";
import { formatDay, formatTime, minutesUntil } from "../../lib/i18n/format";

export function TodayPage() {
  const { data, isPending, isError, refetch } = useTeachingDay();
  const href = useWorkspaceHref();
  const online = useOnline();
  if (isPending) return <LoadingPage />;
  if (isError || !data)
    return (
      <QueryError
        retry={() => {
          void refetch();
        }}
      />
    );
  const next =
    data.sessions.find((s) => s.status === "live") ??
    data.sessions.find((s) => s.status === "upcoming");
  const nextClass = data.classes.find((c) => c.id === next?.classId);
  const prepared = data.resources.filter((r) => r.classId === nextClass?.id);
  const live = next?.status === "live";
  return (
    <div className="page today-page">
      <PageHeader
        eyebrow={`Sample day · ${formatDay(data.referenceTime)}`}
        title="Today"
      >
        <ActionLink to={href("/teacher/classes")}>
          <Users size={16} /> Your classes
        </ActionLink>
      </PageHeader>
      {data.classes.length === 0 ? (
        <EmptyState
          title="Your teaching workspace starts with a class"
          action={
            <ActionLink to={href("/teacher/classes")} variant="primary">
              Create your first class <ArrowRight size={16} />
            </ActionLink>
          }
        >
          A college section, a tuition batch, or a small study group — start
          with just a name.
        </EmptyState>
      ) : (
        <>
          <div className="today-grid">
            <div className="primary-column">
              {next && nextClass ? (
                <section
                  className="next-class"
                  aria-labelledby="next-class-title"
                >
                  <div className="section-kicker">
                    <Badge tone={live ? "danger" : "success"}>
                      <span className="status-dot" />
                      {live ? "CLASS IN PROGRESS" : "NEXT CLASS"}
                    </Badge>
                    <span>
                      {live
                        ? "Demo session"
                        : `Starts in ${minutesUntil(next.startsAt, data.referenceTime)} minutes`}
                    </span>
                  </div>
                  <div className="next-class-details">
                    <div className="session-time">
                      <CalendarDays size={16} aria-hidden="true" />
                      {formatTime(next.startsAt)} – {formatTime(next.endsAt)}
                      <span>· {nextClass.location}</span>
                    </div>
                    <h2 id="next-class-title">{nextClass.name}</h2>
                    <p className="class-meta">
                      <Users size={16} aria-hidden="true" />
                      {nextClass.context} · {nextClass.students} students
                    </p>
                  </div>
                  {prepared[0] && (
                    <Link
                      className="continuation"
                      to={href(`/teacher/library/${prepared[0].id}`)}
                    >
                      <span className="continuation-icon">
                        <BookOpen size={21} aria-hidden="true" />
                      </span>
                      <span>
                        <small>CONTINUE FROM LAST CLASS</small>
                        <strong>Normalization · Third Normal Form</strong>
                        <span>Page 14 of 18 · Last teaching position</span>
                      </span>
                      <ChevronRight size={19} aria-hidden="true" />
                    </Link>
                  )}
                  {!data.providerReady && (
                    <Banner tone="attention">
                      Live provider isn’t connected. Review the demo provider in
                      preflight before starting.
                    </Banner>
                  )}
                  <div className="next-class-footer">
                    <span className="readiness">
                      {prepared.length
                        ? `${prepared.length} resources prepared`
                        : "No resources prepared yet"}{" "}
                      ·{" "}
                      {data.providerReady
                        ? "Demo provider available"
                        : "Provider setup needed"}
                    </span>
                    <div className="action-group">
                      <ActionLink
                        to={href(`/teacher/classes/${nextClass.id}/overview`)}
                        variant="ghost"
                      >
                        Class details
                      </ActionLink>
                      {online ? (
                        <ActionLink
                          variant="primary"
                          to={href(
                            live
                              ? `/live/${nextClass.id}/session/demo`
                              : `/live/${nextClass.id}/preflight`,
                          )}
                        >
                          <Play size={16} />
                          {live ? "Return to demo class" : "Start class"}
                        </ActionLink>
                      ) : (
                        <span
                          className="button button-primary disabled"
                          aria-disabled="true"
                        >
                          Start unavailable offline
                        </span>
                      )}
                    </div>
                  </div>
                </section>
              ) : (
                <section className="panel">
                  <EmptyState
                    title="No classes scheduled for this day"
                    action={
                      <ActionLink to={href("/teacher/classes")}>
                        Open a class <ArrowRight size={16} />
                      </ActionLink>
                    }
                  >
                    Your classes and teaching material are still here. Open a
                    class to prepare your next session.
                  </EmptyState>
                </section>
              )}
              <section
                className="panel schedule-panel"
                aria-labelledby="schedule-title"
              >
                <div className="panel-header">
                  <h2 id="schedule-title">Today’s schedule</h2>
                  <span className="muted small">Nepal time · NPT</span>
                </div>
                {data.sessions.length ? (
                  <ol className="schedule-list">
                    {data.sessions.map((session) => {
                      const c = data.classes.find(
                        (item) => item.id === session.classId,
                      );
                      if (!c) return null;
                      const isNext = session.id === next?.id;
                      return (
                        <li
                          className={`schedule-row ${isNext ? "current" : ""}`}
                          key={session.id}
                        >
                          <div className="timeline-marker" />
                          <div className="schedule-time">
                            <strong>{formatTime(session.startsAt)}</strong>
                            <span>{formatTime(session.endsAt)}</span>
                          </div>
                          <div className="schedule-copy">
                            <Link
                              to={href(`/teacher/classes/${c.id}/overview`)}
                            >
                              {c.name}
                            </Link>
                            <span>
                              {c.location} · {c.students} students
                            </span>
                          </div>
                          <Badge
                            tone={
                              session.status === "live"
                                ? "danger"
                                : isNext
                                  ? "info"
                                  : "neutral"
                            }
                          >
                            {session.status === "live"
                              ? "Demo live"
                              : isNext
                                ? "Up next"
                                : session.status === "completed"
                                  ? "Completed"
                                  : "Later"}
                          </Badge>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="panel-empty">
                    No scheduled sessions. Start from any of your classes.
                  </p>
                )}
              </section>
            </div>
            <aside className="support-column">
              <section
                className="panel prepared-panel"
                aria-labelledby="prepared-title"
              >
                <div className="panel-header">
                  <div>
                    <h2 id="prepared-title">Prepared for next class</h2>
                    <p>
                      {nextClass
                        ? nextClass.name
                        : "Choose a class to prepare material"}
                    </p>
                  </div>
                  <Link className="text-link" to={href("/teacher/library")}>
                    Library <ArrowRight size={14} />
                  </Link>
                </div>
                {prepared.length ? (
                  <ResourceList resources={prepared} />
                ) : (
                  <p className="panel-empty">
                    No resources prepared. Explore the sample library to choose
                    material.
                  </p>
                )}
                <div className="panel-footnote">
                  <BookOpen size={14} />
                  Upload once. Reuse across your classes.
                </div>
              </section>
              <section
                className="panel attention-panel"
                aria-labelledby="attention-title"
              >
                <div className="panel-header">
                  <h2 id="attention-title">Needs attention</h2>
                  <span className="attention-count">
                    {data.attention.length}
                  </span>
                </div>
                {data.attention.length ? (
                  <ul className="attention-list">
                    {data.attention.map((item) => (
                      <li key={item.id}>
                        <Link
                          to={href(`/teacher/classes/${item.classId}/overview`)}
                        >
                          <span className="attention-marker" />
                          <span>
                            <strong>{item.title}</strong>
                            <small>{item.description}</small>
                          </span>
                          <ChevronRight size={16} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="panel-empty">Nothing needs your attention.</p>
                )}
              </section>
            </aside>
          </div>
          <section
            className="class-switcher"
            aria-labelledby="class-switcher-title"
          >
            <div className="panel-header">
              <h2 id="class-switcher-title">Your classes</h2>
              <Link className="text-link" to={href("/teacher/classes")}>
                View all <ArrowRight size={14} />
              </Link>
            </div>
            <div className="class-strip">
              {data.classes.map((c) => (
                <Link key={c.id} to={href(`/teacher/classes/${c.id}/overview`)}>
                  <span className="class-monogram" aria-hidden="true">
                    {c.name === "Database Management Systems"
                      ? "DB"
                      : c.name
                          .split(" ")
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join("")}
                  </span>
                  <span>
                    <strong>{c.name}</strong>
                    <small>
                      {c.students} students · {c.context}
                    </small>
                  </span>
                  <ChevronRight size={16} aria-hidden="true" />
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
