import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
} from "lucide-react";
import {
  useOnline,
  useTeachingDay,
  useWorkspaceHref,
} from "../../app/workspace";
import {
  ActionLink,
  Badge,
  Banner,
  Button,
  Dialog,
  EmptyState,
  LoadingPage,
  NotFound,
  PageHeader,
  QueryError,
} from "../../components/ui";
import { ResourcePreview } from "../../components/domain/ResourcePreview";

export default function DemoClassroom() {
  const { classId } = useParams();
  const { data, isPending, isError, refetch } = useTeachingDay();
  const online = useOnline();
  const href = useWorkspaceHref();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [positions, setPositions] = useState<Record<string, number>>({});
  const [presentedId, setPresentedId] = useState<string | null>(null);
  const [presentedPage, setPresentedPage] = useState(1);
  const [deskOpen, setDeskOpen] = useState(true);
  const [endOpen, setEndOpen] = useState(false);
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    if (!isPending) document.querySelector<HTMLElement>("main h1")?.focus();
  }, [isPending, ended]);
  if (isPending)
    return (
      <main>
        <LoadingPage />
      </main>
    );
  if (isError || !data)
    return (
      <main>
        <QueryError
          retry={() => {
            void refetch();
          }}
        />
      </main>
    );
  const c = data.classes.find((item) => item.id === classId);
  if (!c)
    return (
      <main>
        <NotFound />
      </main>
    );
  const resources = data.resources.filter((r) => r.classId === c.id);
  const resource = resources.find((r) => r.id === selectedId) ?? resources[0];
  const page = resource ? (positions[resource.id] ?? resource.resumePage) : 1;
  const presented = resources.find((r) => r.id === presentedId);
  function movePage(delta: number) {
    if (!resource) return;
    const next = Math.max(1, Math.min(resource.pages, page + delta));
    setPositions((previous) => ({ ...previous, [resource.id]: next }));
    if (presentedId === resource.id) setPresentedPage(next);
  }
  if (ended)
    return (
      <main className="preflight-page">
        <div className="preflight-container">
          <PageHeader eyebrow={c.name} title="Demo session ended" />
          <Banner>
            This was a local demo. No participants joined, and no recording or
            session record was saved.
          </Banner>
          <section className="panel summary-panel">
            <div className="panel-header">
              <h2>Last teaching position</h2>
            </div>
            <div className="panel-body">
              <p>
                {resource
                  ? `${resource.name} · Page ${page} of ${resource.pages}`
                  : "No teaching resource was opened."}
              </p>
              <p className="muted">
                This position is shown for review only. It resets when you leave
                or refresh.
              </p>
            </div>
          </section>
          <ActionLink variant="primary" to={href("/teacher/today")}>
            <ArrowLeft size={16} /> Back to Today
          </ActionLink>
        </div>
      </main>
    );
  return (
    <main className={`live-shell ${deskOpen ? "" : "desk-collapsed"}`}>
      <header className="live-topbar">
        <div>
          <Badge tone="info">DEMO CLASSROOM</Badge>
          <h1 tabIndex={-1}>{c.name}</h1>
        </div>
        <Button variant="danger" onClick={() => setEndOpen(true)}>
          End demo
        </Button>
      </header>
      <div className="live-disclosure">
        No broadcast · No participants · Microphone and camera off
      </div>
      {!online && (
        <Banner tone="attention">
          Offline — your local teaching position remains on page {page}. No live
          connection exists in this demo.
        </Banner>
      )}
      <div className="live-workspace">
        {deskOpen && (
          <aside className="teaching-desk">
            <div className="desk-heading">
              <h2>Today’s Desk</h2>
              <Button
                variant="ghost"
                className="icon-button"
                aria-label="Hide teaching desk"
                onClick={() => setDeskOpen(false)}
              >
                <PanelLeftClose size={19} />
              </Button>
            </div>
            <p>Selecting a resource opens a private preview.</p>
            <div className="desk-resources">
              {resources.map((item) => (
                <button
                  key={item.id}
                  className={`desk-resource ${item.id === resource?.id ? "selected" : ""}`}
                  aria-pressed={item.id === resource?.id}
                  onClick={() => setSelectedId(item.id)}
                >
                  <FileText size={19} aria-hidden="true" />
                  <span>
                    <strong>{item.name}</strong>
                    <small>{item.visibility}</small>
                  </span>
                </button>
              ))}
            </div>
            <div className="demo-stage-state">
              <strong>Demo presentation</strong>
              <span>
                {presented
                  ? `${presented.name} · Page ${presentedPage}`
                  : "Nothing presented"}
              </span>
            </div>
          </aside>
        )}
        <section className="live-stage">
          <div className="stage-toolbar">
            {!deskOpen && (
              <Button
                className="icon-button"
                variant="ghost"
                aria-label="Show teaching desk"
                onClick={() => setDeskOpen(true)}
              >
                <PanelLeftOpen size={19} />
              </Button>
            )}
            <span>
              <Eye size={16} aria-hidden="true" />
              {resource?.id === presentedId
                ? "Presented in demo · No viewers"
                : "Private preview"}
            </span>
            {resource && <Badge>{resource.visibility}</Badge>}
          </div>
          {resource ? (
            <div className="live-document">
              <ResourcePreview resource={resource} page={page} />
            </div>
          ) : (
            <div className="live-empty">
              <EmptyState title="Your teaching stage is ready">
                No resources are prepared for this sample class. Return to the
                workspace to explore the library.
              </EmptyState>
            </div>
          )}
          <div className="live-dock">
            <div className="page-controls">
              <Button
                aria-label="Previous page"
                disabled={!resource || page === 1}
                onClick={() => movePage(-1)}
              >
                <ChevronLeft size={18} />
              </Button>
              <span role="status">
                {resource ? `${page} / ${resource.pages}` : "No resource"}
              </span>
              <Button
                aria-label="Next page"
                disabled={!resource || page === resource.pages}
                onClick={() => movePage(1)}
              >
                <ChevronRight size={18} />
              </Button>
            </div>
            {resource && (
              <Button
                variant={presentedId === resource.id ? "secondary" : "primary"}
                disabled={!online}
                onClick={() => {
                  if (presentedId === resource.id) setPresentedId(null);
                  else {
                    setPresentedId(resource.id);
                    setPresentedPage(page);
                  }
                }}
              >
                <Presentation size={17} />
                {presentedId === resource.id
                  ? "Stop demo presentation"
                  : "Present in demo"}
              </Button>
            )}
          </div>
        </section>
      </div>
      <Dialog
        open={endOpen}
        onClose={() => setEndOpen(false)}
        title="End this demo session?"
      >
        <p>
          Your current position will appear in the summary. No session data is
          saved to a server.
        </p>
        <div className="dialog-actions">
          <Button onClick={() => setEndOpen(false)}>Keep teaching</Button>
          <Button
            variant="danger"
            onClick={() => {
              setEndOpen(false);
              setEnded(true);
            }}
          >
            End demo session
          </Button>
        </div>
      </Dialog>
    </main>
  );
}
