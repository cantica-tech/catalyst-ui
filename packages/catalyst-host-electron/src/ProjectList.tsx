import type { TrackedProject } from "./state.js";

export interface ProjectListProps {
  /** The tracked projects, in the order shown. */
  projects: readonly TrackedProject[];
  /** The person picked a project to see its graph. */
  onSelect: (projectId: string) => void;
  /** The person asked for a project's Studio. */
  onOpenStudio: (projectId: string) => void;
}

/**
 * The main window's list of tracked projects, each with its path and its
 * Open Studio button (electron-DESKTOP-000001-UVqkd7cL). The column is
 * narrow and a path has no spaces: it breaks anywhere rather than run past
 * the column's edge (BUG-000111-UVqkd7cL).
 */
export function ProjectList({ projects, onSelect, onOpenStudio }: ProjectListProps) {
  return (
    <ul>
      {projects.map((project) => (
        <li key={project.id}>
          <button
            style={{ maxWidth: "100%", overflowWrap: "anywhere", textAlign: "left" }}
            onClick={() => {
              onSelect(project.id);
            }}
          >
            {project.projectRoot}
          </button>{" "}
          <button
            onClick={() => {
              onOpenStudio(project.id);
            }}
          >
            Open Studio
          </button>
        </li>
      ))}
    </ul>
  );
}
