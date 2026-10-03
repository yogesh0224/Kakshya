import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ArrowLeft, X } from "lucide-react";

export function Button({
  variant = "secondary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
}) {
  return (
    <button
      type="button"
      className={`button button-${variant} ${className}`}
      {...props}
    />
  );
}
export function ActionLink({
  to,
  children,
  variant = "secondary",
  className = "",
}: {
  to: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  className?: string;
}) {
  return (
    <Link className={`button button-${variant} ${className}`} to={to}>
      {children}
    </Link>
  );
}
export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "success" | "info" | "attention" | "danger";
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}
export function Banner({
  children,
  tone = "info",
}: {
  children: ReactNode;
  tone?: "info" | "attention" | "danger";
}) {
  return (
    <div
      className={`banner banner-${tone}`}
      role={tone === "danger" ? "alert" : "status"}
    >
      <AlertCircle size={18} aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </div>
  );
}
export function PageHeader({
  eyebrow,
  title,
  children,
}: {
  eyebrow?: string;
  title: string;
  children?: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <div className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
      </div>
      {children}
    </div>
  );
}
export function Dialog({
  open,
  onClose,
  title,
  children,
  returnFocus: focusOrigin,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  returnFocus?: HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const returnFocus =
      focusOrigin ??
      (document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    const openingUrl = window.location.href;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      // Explicit restoration also covers Escape and asynchronous content updates.
      // A route change owns focus itself; do not steal it back into the old page.
      if (window.location.href === openingUrl && returnFocus?.isConnected) {
        returnFocus.focus({ preventScroll: true });
      }
    };
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-content">
        <header>
          <h2>{title}</h2>
          <Button
            variant="ghost"
            className="icon-button"
            aria-label={`Close ${title}`}
            onClick={onClose}
          >
            <X size={20} />
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
export function LoadingPage() {
  return (
    <div
      className="loading-page"
      role="status"
      aria-label="Loading your teaching workspace"
    >
      <span className="sr-only">Loading your teaching workspace…</span>
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-panel" />
      <div className="skeleton skeleton-panel" />
    </div>
  );
}
export function QueryError({ retry }: { retry: () => void }) {
  return (
    <EmptyState
      title="Your teaching day couldn’t load"
      action={<Button onClick={retry}>Try again</Button>}
    >
      Your class context is safe. Check your connection and try again.
    </EmptyState>
  );
}
export function NotFound({ home = "/teacher/today" }: { home?: string }) {
  return (
    <div className="page">
      <PageHeader title="This page isn’t available" />
      <EmptyState
        title="We couldn’t find that page"
        action={
          <ActionLink to={home}>
            <ArrowLeft size={16} /> Return to Today
          </ActionLink>
        }
      >
        The link may be incorrect or the sample item may no longer exist.
      </EmptyState>
    </div>
  );
}
