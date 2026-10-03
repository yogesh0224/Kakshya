import type { Resource } from "../../entities/teaching";

// Purpose-built sample content, never represented as the user's uploaded document.
export function ResourcePreview({
  resource,
  page = resource.resumePage,
  compact = false,
}: {
  resource: Resource;
  page?: number;
  compact?: boolean;
}) {
  return (
    <div
      className={`resource-preview preview-${resource.kind} ${compact ? "compact" : ""}`}
      aria-hidden={compact ? true : undefined}
    >
      {resource.kind === "document" && (
        <>
          <div className="document-eyebrow">DATABASE MANAGEMENT SYSTEMS</div>
          <h3>{page < 14 ? "Database normalization" : "Third Normal Form"}</h3>
          <p className="document-lead">
            A relation is in 3NF when every non-key attribute depends on the
            key, the whole key, and nothing but the key.
          </p>
          <div className="document-rule" />
          <div className="sample-table">
            <div>Student ID</div>
            <div>Department ID</div>
            <div>Department</div>
            <div>1024</div>
            <div>CS-01</div>
            <div>Computing</div>
            <div>1025</div>
            <div>CS-01</div>
            <div>Computing</div>
          </div>
          <p>
            Separate department details into their own relation to remove
            transitive dependencies.
          </p>
          <div className="document-footer">
            Sample lesson material{" "}
            <span>
              {page} / {resource.pages}
            </span>
          </div>
        </>
      )}
      {resource.kind === "diagram" && (
        <>
          <div className="document-eyebrow">LIBRARY DATABASE</div>
          <h3>Entity relationships</h3>
          <svg
            viewBox="0 0 480 240"
            role={compact ? undefined : "img"}
            aria-label={
              compact
                ? undefined
                : "A member borrows a book; each loan links a member and a book"
            }
          >
            <g stroke="currentColor" strokeWidth="2" fill="none">
              <path d="M130 70H350M240 70V170" />
              <rect x="20" y="40" width="110" height="60" rx="5" />
              <rect x="350" y="40" width="110" height="60" rx="5" />
              <rect x="180" y="170" width="120" height="55" rx="5" />
            </g>
            <g fill="currentColor" fontSize="17" textAnchor="middle">
              <text x="75" y="76">
                Member
              </text>
              <text x="240" y="55">
                borrows
              </text>
              <text x="405" y="76">
                Book
              </text>
              <text x="240" y="205">
                Loan
              </text>
            </g>
          </svg>
          <p>One member can have many loans. Every loan belongs to one book.</p>
          <div className="document-footer">Sample diagram</div>
        </>
      )}
      {resource.kind === "practice" && (
        <>
          <div className="document-eyebrow">GUIDED PRACTICE · 12 QUESTIONS</div>
          <h3>SQL Practice</h3>
          <p>01 · Find all students enrolled in the Computing department.</p>
          <pre>
            <code>
              SELECT name FROM students
              <br />
              WHERE department = 'Computing';
            </code>
          </pre>
          <p>02 · What changes when we use an INNER JOIN?</p>
          <div className="document-footer">
            Teacher preparation · Sample exercise
          </div>
        </>
      )}
    </div>
  );
}
