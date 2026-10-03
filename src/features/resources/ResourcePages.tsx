import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { useTeachingDay, useWorkspaceHref } from "../../app/workspace";
import {
  ActionLink,
  Badge,
  Button,
  EmptyState,
  LoadingPage,
  NotFound,
  PageHeader,
  QueryError,
} from "../../components/ui";
import { ResourceList } from "../../components/domain/ResourceList";
import { ResourcePreview } from "../../components/domain/ResourcePreview";

export function LibraryPage() {
  const { data, isPending, isError, refetch } = useTeachingDay();
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  if (isPending) return <LoadingPage />;
  if (isError || !data)
    return (
      <QueryError
        retry={() => {
          void refetch();
        }}
      />
    );
  const resources = data.resources.filter(
    (r) =>
      r.name.toLowerCase().includes(search.toLowerCase().trim()) &&
      (visibility === "all" || r.visibility === visibility),
  );
  return (
    <div className="page">
      <PageHeader eyebrow="Upload once. Reuse everywhere." title="Library" />
      <div className="collection-toolbar">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            aria-label="Search resources"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your teaching material…"
          />
        </label>
        <label className="filter-label">
          Visibility
          <select
            value={visibility}
            onChange={(e) => setVisibility(e.target.value)}
          >
            <option value="all">All resources</option>
            <option>Shared with class</option>
            <option>Teacher only</option>
          </select>
        </label>
      </div>
      <p className="muted small" role="status">
        {resources.length} sample resources · Previews use sample lesson content
      </p>
      <section className="panel library-list">
        {resources.length ? (
          <ResourceList resources={resources} />
        ) : (
          <EmptyState title="No matching resources">
            Try another name or change the visibility filter.
          </EmptyState>
        )}
      </section>
      <p className="muted small">
        Uploads, downloads and cross-class sharing aren’t available in this
        demo.
      </p>
    </div>
  );
}
export function ResourcePage() {
  const { resourceId } = useParams();
  const { data, isPending, isError, refetch } = useTeachingDay();
  const [offset, setOffset] = useState(0);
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
  const resource = data.resources.find((r) => r.id === resourceId);
  if (!resource) return <NotFound home={href("/teacher/library")} />;
  const page = Math.max(
    1,
    Math.min(resource.pages, resource.resumePage + offset),
  );
  return (
    <div className="page">
      <Link className="text-link back-link" to={href("/teacher/library")}>
        <ArrowLeft size={16} /> Library
      </Link>
      <PageHeader
        eyebrow="Private preview · Sample lesson content"
        title={resource.name}
      >
        <ActionLink to={href(`/live/${resource.classId}/preflight`)}>
          Prepare to present <ArrowRight size={16} />
        </ActionLink>
      </PageHeader>
      <div className="resource-detail">
        <section className="document-stage">
          <ResourcePreview resource={resource} page={page} />
          {resource.pages > 1 && (
            <div className="page-controls">
              <Button
                aria-label="Previous page"
                disabled={page === 1}
                onClick={() => setOffset((value) => value - 1)}
              >
                <ChevronLeft size={18} />
              </Button>
              <span role="status">
                Page {page} of {resource.pages}
              </span>
              <Button
                aria-label="Next page"
                disabled={page === resource.pages}
                onClick={() => setOffset((value) => value + 1)}
              >
                <ChevronRight size={18} />
              </Button>
            </div>
          )}
        </section>
        <aside className="panel resource-info">
          <div className="panel-body">
            <Badge tone="info">{resource.visibility}</Badge>
            <h2>Teaching context</h2>
            <p>{resource.description}</p>
            <p className="muted">
              This preview uses authored sample content. It does not render an
              uploaded PDF or image.
            </p>
            <p className="small">
              Page controls demonstrate position continuity; the sample lesson
              is repeated across pages.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
