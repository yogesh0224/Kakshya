import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Search, Users } from "lucide-react";
import { Dialog } from "../../components/ui";
import { useTeachingDay, useWorkspaceHref } from "../../app/workspace";

export function CommandSearch({
  open,
  onClose,
  returnFocus,
}: {
  open: boolean;
  onClose: () => void;
  returnFocus?: HTMLElement | null;
}) {
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const { data } = useTeachingDay();
  const href = useWorkspaceHref();
  useEffect(() => {
    if (open) {
      setSearch("");
      input.current?.focus();
    }
  }, [open]);
  const entries = [
    ...(data?.classes.map((c) => ({
      id: c.id,
      name: c.name,
      meta: c.context,
      path: `/teacher/classes/${c.id}/overview`,
      icon: Users,
    })) ?? []),
    ...(data?.resources.map((r) => ({
      id: r.id,
      name: r.name,
      meta: r.visibility,
      path: `/teacher/library/${r.id}`,
      icon: BookOpen,
    })) ?? []),
  ].filter((entry) =>
    `${entry.name} ${entry.meta}`
      .toLowerCase()
      .includes(search.toLowerCase().trim()),
  );
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Search your workspace"
      returnFocus={returnFocus}
    >
      <label className="search-field">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          aria-label="Search classes and resources"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Class or resource name…"
        />
      </label>
      <p className="muted small" role="status">
        {entries.length} {entries.length === 1 ? "result" : "results"} · Use Tab
        to select a result
      </p>
      <div className="search-results">
        {entries.map(({ id, name, meta, path, icon: Icon }) => (
          <Link key={id} to={href(path)} onClick={onClose}>
            <Icon size={18} aria-hidden="true" />
            <span>
              <strong>{name}</strong>
              <small>{meta}</small>
            </span>
          </Link>
        ))}
      </div>
      {entries.length === 0 && (
        <p>No matching classes or resources. Try another name.</p>
      )}
    </Dialog>
  );
}
