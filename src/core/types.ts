// ---------- Snapshot: raw facts captured at sync time (stored in brainmap-data/snapshot.json) ----------

export type SourceKind = 'github' | 'drive';

export interface FileEntry {
  /** Path relative to the project root, '/'-separated. */
  path: string;
  name: string;
  type: 'file' | 'dir';
  /** GitHub: path in repo. Drive: file id. */
  id: string;
  size?: number;
  mimeType?: string;
  modified?: string;
  url?: string;
}

export interface Checklist {
  done: number;
  total: number;
  /** Human-readable origin, e.g. "TODO.md" or "Roadmap (Doc)". */
  from: string[];
}

export interface CommitInfo {
  sha: string;
  message: string;
  date: string;
}

/** One repo or one Drive folder, exactly as seen at sync time. */
export interface SourceItem {
  /** 'gh:owner/repo' or 'drive:<folderId>' */
  key: string;
  source: SourceKind;
  name: string;
  description?: string;
  url: string;
  topics: string[];
  language?: string;
  archived?: boolean;
  isPrivate?: boolean;
  lastActivity: string;
  defaultBranch?: string;
  fullName?: string;
  files: FileEntry[];
  /** True if file list was cut off at the cap. */
  filesTruncated?: boolean;
  checklist?: Checklist;
  milestone?: { title: string; open: number; closed: number };
  issues?: { open: number; closed: number };
  recentCommits?: CommitInfo[];
  /** Other repos this item mentions (lowercased 'owner/repo' or names). */
  references: string[];
}

export interface Snapshot {
  version: 1;
  takenAt: string;
  githubLogin?: string;
  driveRootName?: string;
  items: SourceItem[];
  warnings: string[];
}

// ---------- Config: your in-app choices (stored in brainmap-data/config.json, written only by the app) ----------

export interface Config {
  version: 1;
  /** Approved merges between source items (by item key). */
  links: [string, string][];
  /** Suggestions you dismissed. */
  rejected: [string, string][];
  /** Visual connections between projects (by item key of any member). */
  connections: [string, string][];
  /** Tags keyed by any member item key. */
  tags: Record<string, string[]>;
  /** Manual progress 0..1 keyed by any member item key. */
  progress: Record<string, number>;
}

export const emptyConfig = (): Config => ({
  version: 1,
  links: [],
  rejected: [],
  connections: [],
  tags: {},
  progress: {},
});

// ---------- Model: what the viewer renders (computed from snapshot + config) ----------

export type ProgressSource = 'manual' | 'milestone' | 'checklist' | 'issues' | 'unknown';

export interface Progress {
  value: number | null;
  source: ProgressSource;
  label: string;
}

export interface Project {
  /** Key of the primary member (GitHub preferred). */
  id: string;
  name: string;
  members: SourceItem[];
  tags: string[];
  region: string;
  progress: Progress;
  lastActivity: string;
  archived: boolean;
  position: [number, number, number];
}

export interface Region {
  name: string;
  color: string;
  center: [number, number, number];
  projectIds: string[];
}

export interface Suggestion {
  a: string;
  b: string;
  aName: string;
  bName: string;
  score: number;
}

export interface Edge {
  a: string;
  b: string;
  kind: 'reference' | 'manual';
}

export interface Model {
  projects: Project[];
  byId: Map<string, Project>;
  /** Item key -> project id */
  itemToProject: Map<string, string>;
  regions: Region[];
  edges: Edge[];
  suggestions: Suggestion[];
}
