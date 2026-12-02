import type { CommitInfo, FileEntry, SourceItem } from '../core/types';
import { countChecklist, findRepoReferences } from '../core/text';

const API = 'https://api.github.com';
export const MAX_FILES = 1500;

export class GitHubError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function gh(token: string, path: string, init: RequestInit & { raw?: boolean } = {}): Promise<Response> {
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: init.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok && res.status !== 404 && res.status !== 409) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).message ?? msg;
    } catch { /* ignore */ }
    throw new GitHubError(res.status, `GitHub ${res.status} on ${path}: ${msg}`);
  }
  return res;
}

async function ghJson<T>(token: string, path: string): Promise<T | null> {
  const res = await gh(token, path);
  if (res.status === 404 || res.status === 409) return null;
  return res.json();
}

async function ghAll<T>(token: string, path: string, maxPages = 10): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = path;
  for (let page = 0; url && page < maxPages; page++) {
    const res = await gh(token, url);
    if (!res.ok) break;
    out.push(...((await res.json()) as T[]));
    const next = res.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/);
    url = next ? next[1] : null;
  }
  return out;
}

export async function getRawFile(token: string, fullName: string, path: string, ref?: string): Promise<string | null> {
  const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const res = await gh(token, `/repos/${fullName}/contents/${encodePath(path)}${q}`, { raw: true });
  if (!res.ok) return null;
  return res.text();
}

export const encodePath = (p: string) => p.split('/').map(encodeURIComponent).join('/');

export async function getLogin(token: string): Promise<string> {
  const u = await ghJson<{ login: string }>(token, '/user');
  if (!u) throw new Error('Could not read GitHub user — check the token.');
  return u.login;
}

interface RepoJson {
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  topics?: string[];
  language: string | null;
  archived: boolean;
  fork: boolean;
  private: boolean;
  pushed_at: string;
  updated_at: string;
  default_branch: string;
  has_issues: boolean;
}

export async function listRepos(token: string): Promise<RepoJson[]> {
  return ghAll<RepoJson>(token, '/user/repos?affiliation=owner,organization_member&per_page=100&sort=pushed');
}

const CHECKLIST_FILE = /^(docs\/)?(readme|todo|roadmap|tasks)(\.(md|markdown|txt))?$/i;

export async function scanRepo(token: string, repo: RepoJson): Promise<SourceItem> {
  const branch = repo.default_branch;
  const item: SourceItem = {
    key: `gh:${repo.full_name}`,
    source: 'github',
    name: repo.name,
    description: repo.description ?? undefined,
    url: repo.html_url,
    topics: repo.topics ?? [],
    language: repo.language ?? undefined,
    archived: repo.archived,
    isPrivate: repo.private,
    lastActivity: repo.pushed_at ?? repo.updated_at,
    defaultBranch: branch,
    fullName: repo.full_name,
    files: [],
    references: [],
  };

  const [tree, milestones, issues, commits] = await Promise.all([
    ghJson<{ tree: { path: string; type: string; size?: number }[]; truncated: boolean }>(
      token,
      `/repos/${repo.full_name}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    ),
    ghJson<{ title: string; open_issues: number; closed_issues: number }[]>(
      token,
      `/repos/${repo.full_name}/milestones?state=open&sort=due_on&direction=asc&per_page=5`,
    ),
    repo.has_issues
      ? ghAll<{ state: string; pull_request?: unknown }>(token, `/repos/${repo.full_name}/issues?state=all&per_page=100`, 3)
      : Promise.resolve([]),
    ghJson<{ sha: string; commit: { message: string; author: { date: string } | null } }[]>(
      token,
      `/repos/${repo.full_name}/commits?per_page=5`,
    ),
  ]);

  if (tree) {
    const entries = tree.tree
      .filter((t) => t.type === 'blob' || t.type === 'tree')
      .sort((a, b) => depth(a.path) - depth(b.path) || a.path.localeCompare(b.path));
    item.filesTruncated = tree.truncated || entries.length > MAX_FILES;
    item.files = entries.slice(0, MAX_FILES).map<FileEntry>((t) => ({
      path: t.path,
      name: t.path.split('/').pop()!,
      type: t.type === 'tree' ? 'dir' : 'file',
      id: t.path,
      size: t.size,
      url: `${repo.html_url}/${t.type === 'tree' ? 'tree' : 'blob'}/${encodeURIComponent(branch)}/${encodePath(t.path)}`,
    }));

    const docs = entries.filter((t) => t.type === 'blob' && CHECKLIST_FILE.test(t.path) && (t.size ?? 0) < 512_000);
    let done = 0, total = 0;
    const from: string[] = [];
    const refs = new Set<string>();
    for (const d of docs) {
      const text = await getRawFile(token, repo.full_name, d.path, branch);
      if (!text) continue;
      const c = countChecklist(text);
      if (c.total) {
        done += c.done;
        total += c.total;
        from.push(d.path);
      }
      findRepoReferences(text).forEach((r) => refs.add(r));
    }
    refs.delete(repo.full_name.toLowerCase());
    item.references = [...refs];
    if (total) item.checklist = { done, total, from };
  }

  const ms = milestones?.find((m) => m.open_issues + m.closed_issues > 0);
  if (ms) item.milestone = { title: ms.title, open: ms.open_issues, closed: ms.closed_issues };

  const realIssues = issues.filter((i) => !i.pull_request);
  if (realIssues.length) {
    item.issues = {
      open: realIssues.filter((i) => i.state === 'open').length,
      closed: realIssues.filter((i) => i.state === 'closed').length,
    };
  }

  item.recentCommits = (commits ?? []).map<CommitInfo>((c) => ({
    sha: c.sha.slice(0, 7),
    message: c.commit.message.split('\n')[0],
    date: c.commit.author?.date ?? '',
  }));
  return item;
}

const depth = (p: string) => p.split('/').length;
