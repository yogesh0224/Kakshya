import { ArrowUpRight, FileText, Image, LockKeyhole } from "lucide-react";
import { Link } from "react-router-dom";
import type { Resource } from "../../entities/teaching";
import { useWorkspaceHref } from "../../app/workspace";
import { ResourcePreview } from "./ResourcePreview";

export function ResourceList({ resources }: { resources: Resource[] }) {
  const href = useWorkspaceHref();
  return (
    <ul className="resource-list">
      {resources.map((resource) => (
        <li key={resource.id}>
          <Link
            className="resource-row"
            to={href(`/teacher/library/${resource.id}`)}
          >
            <div className="resource-thumbnail">
              <ResourcePreview resource={resource} compact />
            </div>
            <div className="resource-row-copy">
              <strong>{resource.name}</strong>
              <span>{resource.description}</span>
              <small>
                {resource.visibility === "Teacher only" && (
                  <LockKeyhole size={12} aria-hidden="true" />
                )}
                {resource.visibility}
              </small>
            </div>
            <span className="resource-row-icon" aria-hidden="true">
              {resource.kind === "diagram" ? (
                <Image size={17} />
              ) : (
                <FileText size={17} />
              )}
              <ArrowUpRight size={14} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
