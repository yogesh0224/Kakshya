import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  BookOpen,
  ChevronDown,
  CircleHelp,
  Home,
  Menu,
  Search,
  Users,
  X,
} from "lucide-react";
import { useOnline, useTeachingDay, useWorkspaceHref } from "../app/workspace";
import { Banner, Button, Dialog } from "../components/ui";
import { CommandSearch } from "../features/search/CommandSearch";
import { scenarios } from "../entities/teaching";
import { formatTime } from "../lib/i18n/format";

const navigation = [
  { label: "Today", path: "/teacher/today", icon: Home },
  { label: "Classes", path: "/teacher/classes", icon: Users },
  { label: "Library", path: "/teacher/library", icon: BookOpen },
];
export function TeacherShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOrigin = useRef<HTMLElement | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const href = useWorkspaceHref();
  const online = useOnline();
  const { data, scenario } = useTeachingDay();
  useEffect(() => {
    setMobileOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((value) => {
          if (!value)
            searchOrigin.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
          return !value;
        });
      }
    };
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function Nav() {
    return (
      <nav aria-label="Teacher navigation">
        {navigation.map(({ label, path, icon: Icon }) => (
          <NavLink
            key={path}
            to={href(path)}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
          >
            <Icon size={19} aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
    );
  }
  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <aside className="sidebar">
        <Link
          className="brand"
          to={href("/teacher/today")}
          aria-label="Kakshya Today"
        >
          <span className="brand-mark" aria-hidden="true">
            K
          </span>
          Kakshya
        </Link>
        <span className="nav-label">TEACHING WORKSPACE</span>
        <Nav />
        <div className="sidebar-bottom">
          <p className="sidebar-note">
            Your classes.
            <br />
            One teaching workspace.
          </p>
          <div className="profile">
            <span className="avatar">SA</span>
            <div>
              <strong>Suresh Adhikari</strong>
              <small>Teacher · Demo account</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <Button
            className="icon-button mobile-menu"
            variant="ghost"
            aria-label="Open navigation"
            aria-haspopup="dialog"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={21} />
          </Button>
          <Link className="mobile-brand" to={href("/teacher/today")}>
            Kakshya
          </Link>
          <Button
            className="search-trigger"
            variant="ghost"
            aria-label="Search your workspace"
            onClick={(event) => {
              searchOrigin.current = event.currentTarget;
              setSearchOpen(true);
            }}
          >
            <Search size={18} aria-hidden="true" />
            <span>Search your workspace</span>
            <kbd>⌘ / Ctrl K</kbd>
          </Button>
          <div className="topbar-actions">
            <span className="workspace-label">Teacher workspace</span>
            <Button
              variant="ghost"
              className="icon-button"
              title="Workspace help"
              aria-label="Workspace help"
              onClick={() => setHelpOpen(true)}
            >
              <CircleHelp size={20} />
            </Button>
            <span className="avatar" aria-label="Suresh Adhikari">
              SA
            </span>
          </div>
        </header>
        <div className="demo-notice">
          <span>
            <span className="demo-dot" />
            Demo workspace · Sample data
            {data && (
              <span className="sample-clock">
                {" "}
                · {formatTime(data.referenceTime)} NPT sample clock
              </span>
            )}
          </span>
          <span className="demo-note">
            Changes reset on refresh. No live broadcast.
          </span>
        </div>
        {!online && (
          <div className="network-banner">
            <Banner tone="attention">
              You’re offline. Sample content remains available; starting a
              classroom is unavailable. Uploaded files are not cached in this
              version.
            </Banner>
          </div>
        )}
        <main id="main-content" tabIndex={-1}>
          <Outlet />
        </main>
        {import.meta.env.DEV && (
          <details className="review-states">
            <summary>
              <ChevronDown size={14} /> Developer review states
            </summary>
            <label>
              Teaching day state
              <select
                value={scenario}
                onChange={(e) => {
                  const params = new URLSearchParams(location.search);
                  params.set("scenario", e.target.value);
                  navigate(`${location.pathname}?${params}`);
                }}
              >
                {scenarios.map((state) => (
                  <option value={state} key={state}>
                    {state}
                  </option>
                ))}
              </select>
            </label>
          </details>
        )}
      </div>
      <Dialog
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        title="Navigation"
      >
        <Nav />
        <Button variant="ghost" onClick={() => setMobileOpen(false)}>
          <X size={16} /> Close navigation
        </Button>
      </Dialog>
      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        returnFocus={searchOrigin.current}
      />
      <Dialog
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="About this workspace"
      >
        <p>
          This review build uses sample classes and teaching resources. You can
          explore the teaching day, preview material, test your devices, and
          enter a demo classroom.
        </p>
        <p>
          Media checks ask for your device permission and stop when you leave.
          Nothing is broadcast or saved to a server. Provider connection,
          authentication, uploads, assignments and student participation require
          backend integration.
        </p>
      </Dialog>
    </div>
  );
}
