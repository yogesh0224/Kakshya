import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Plus, Search, Users } from "lucide-react";
import {
  useOnline,
  useTeachingDay,
  useWorkspaceHref,
} from "../../app/workspace";
import {
  ActionLink,
  Badge,
  Button,
  Dialog,
  EmptyState,
  LoadingPage,
  NotFound,
  PageHeader,
  QueryError,
} from "../../components/ui";
import { ResourceList } from "../../components/domain/ResourceList";
import type { TeachingDay } from "../../entities/teaching";
import { formatTime } from "../../lib/i18n/format";

export function ClassesPage() {
  const { data, isPending, isError, refetch, scenario } = useTeachingDay();
  const [search, setSearch] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const client = useQueryClient();
  const navigate = useNavigate();
  const href = useWorkspaceHref();
  if (isPending) return <LoadingPage />;
  if (isError || !data)
    return (
      <QueryError
        retry={() => {
          void refetch();
        }}
      />
    );
  const filtered = data.classes.filter((c) =>
    `${c.name} ${c.context}`
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  function createClass(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter a class name.");
      return;
    }
    const id = `sample-${crypto.randomUUID()}`;
    client.setQueryData<TeachingDay>(
      ["demo-teaching-day", scenario],
      (previous) =>
        previous
          ? {
              ...previous,
              classes: [
                ...previous.classes,
                {
                  id,
                  name: name.trim(),
                  context: "Private group",
                  students: 0,
                  location: "Not set",
                },
              ],
            }
          : previous,
    );
    setCreateOpen(false);
    setName("");
    setError("");
    navigate(href(`/teacher/classes/${id}/overview`));
  }
  return (
    <div className="page">
      <PageHeader eyebrow="Your teaching workspace" title="Classes">
        <Button
          variant="primary"
          onClick={() => {
            setCreateOpen(true);
            setError("");
          }}
        >
          <Plus size={17} /> Create class
        </Button>
      </PageHeader>
      <label className="search-field collection-search">
        <Search size={18} aria-hidden="true" />
        <input
          aria-label="Search classes"
          placeholder="Search by class name or subject…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <p className="muted small" role="status">
        {filtered.length} {filtered.length === 1 ? "class" : "classes"}
      </p>
      <div className="class-collection">
        {filtered.map((c) => {
          const next = data.sessions.find((s) => s.classId === c.id);
          return (
            <Link
              className="class-collection-row"
              to={href(`/teacher/classes/${c.id}/overview`)}
              key={c.id}
            >
              <span className="class-monogram">
                <Users size={21} aria-hidden="true" />
              </span>
              <div>
                <h2>{c.name}</h2>
                <p>
                  {c.context} · {c.students} students
                </p>
              </div>
              <span className="class-next">
                {next
                  ? `${formatTime(next.startsAt)} · ${c.location}`
                  : "No session scheduled"}
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          );
        })}
      </div>
      {filtered.length === 0 && (
        <EmptyState
          title={
            data.classes.length
              ? "No matching classes"
              : "Create your first class"
          }
        >
          {data.classes.length
            ? "Try a different name or clear your search."
            : "A name is all you need. Institution, subject, and schedule can come later."}
        </EmptyState>
      )}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create a sample class"
      >
        <form onSubmit={createClass} noValidate>
          <p className="muted">
            This class is local to the demo and resets on refresh.
          </p>
          <label className="form-field">
            Class name
            <input
              autoFocus
              maxLength={100}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              aria-invalid={!!error}
              aria-describedby={error ? "class-name-error" : "class-name-help"}
            />
          </label>
          {error ? (
            <p id="class-name-error" role="alert" className="field-error">
              {error}
            </p>
          ) : (
            <p id="class-name-help" className="muted small">
              For example, BCA Database Systems or Evening Tuition.
            </p>
          )}
          <div className="dialog-actions">
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button variant="primary" type="submit">
              Create sample class
            </Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
export function ClassPage() {
  const { classId } = useParams();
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
  const c = data.classes.find((item) => item.id === classId);
  if (!c) return <NotFound home={href("/teacher/classes")} />;
  const resources = data.resources.filter((r) => r.classId === c.id);
  const next = data.sessions.find((s) => s.classId === c.id);
  return (
    <div className="page">
      <Link className="text-link back-link" to={href("/teacher/classes")}>
        <ArrowLeft size={16} /> All classes
      </Link>
      <PageHeader eyebrow={c.context} title={c.name}>
        {online && (
          <ActionLink variant="primary" to={href(`/live/${c.id}/preflight`)}>
            Start class <ArrowRight size={16} />
          </ActionLink>
        )}
      </PageHeader>
      <div className="class-context">
        <Badge tone="info">{c.students} students</Badge>
        <span>{c.location}</span>
        <span>
          {next
            ? `Next session · ${formatTime(next.startsAt)} – ${formatTime(next.endsAt)} NPT`
            : "No session scheduled"}
        </span>
      </div>
      <div className="class-overview-grid">
        <section className="panel">
          <div className="panel-header">
            <h2>Teaching desk</h2>
            <Link className="text-link" to={href("/teacher/library")}>
              Open library <ArrowRight size={14} />
            </Link>
          </div>
          {resources.length ? (
            <ResourceList resources={resources} />
          ) : (
            <EmptyState
              title="Prepare your next lesson"
              action={
                <ActionLink to={href("/teacher/library")}>
                  Explore sample resources
                </ActionLink>
              }
            >
              Open the library to explore sample material. Uploads and resource
              sharing aren’t available in this demo.
            </EmptyState>
          )}
        </section>
        <section className="panel">
          <div className="panel-header">
            <h2>Class continuity</h2>
          </div>
          <div className="panel-body">
            {resources.length ? (
              <>
                <p className="eyebrow">LAST TEACHING POSITION</p>
                <h3>Third Normal Form</h3>
                <p>Normalization.pdf · Page 14 of 18</p>
                <ActionLink to={href("/teacher/library/normalization")}>
                  Resume resource <ArrowRight size={16} />
                </ActionLink>
              </>
            ) : (
              <>
                <h3>A clean start</h3>
                <p>
                  No previous teaching position in this sample class. You can
                  enter an empty demo classroom.
                </p>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
