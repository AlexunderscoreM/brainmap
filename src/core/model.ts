import type { Config, Edge, Model, Progress, Project, Snapshot, SourceItem, Suggestion } from './types';
import { nameSimilarity, normalizeName } from './text';
import { layoutProjects } from './layout';

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

class UnionFind {
  parent = new Map<string, string>();
  find(x: string): string {
    let p = this.parent.get(x) ?? x;
    if (p !== x) {
      p = this.find(p);
      this.parent.set(x, p);
    }
    return p;
  }
  union(a: string, b: string) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export const SUGGEST_THRESHOLD = 0.7;

/** A Drive folder you just tied to a project shows at once, empty until the next sync reads it. */
function withLinkedFolders(items: SourceItem[], config: Config): SourceItem[] {
  const have = new Set(items.map((i) => i.key));
  const fresh = (config.folders ?? []).filter((f) => !have.has(`drive:${f.id}`) && have.has(f.to));
  return [
    ...items,
    ...fresh.map((f): SourceItem => ({
      key: `drive:${f.id}`, source: 'drive', name: f.name, url: `https://drive.google.com/drive/folders/${f.id}`,
      topics: [], lastActivity: '', files: [], references: [], pending: true,
    })),
  ];
}

/** Pure: snapshot + your choices -> everything the viewer draws. */
export function buildModel(snapshot: Snapshot, config: Config, regionPalette: string[]): Model {
  const items = withLinkedFolders(snapshot.items, config);
  const itemByKey = new Map(items.map((i) => [i.key, i]));
  const rejected = new Set(config.rejected.map(([a, b]) => pairKey(a, b)));
  const uf = new UnionFind();
  items.forEach((i) => uf.find(i.key));

  // 1. Auto-link exact normalized name matches across sources.
  const ghByName = new Map<string, SourceItem[]>();
  for (const i of items) {
    if (i.source !== 'github') continue;
    const n = normalizeName(i.name);
    ghByName.set(n, [...(ghByName.get(n) ?? []), i]);
  }
  for (const d of items) {
    if (d.source !== 'drive') continue;
    for (const g of ghByName.get(normalizeName(d.name)) ?? []) {
      if (!rejected.has(pairKey(g.key, d.key))) uf.union(g.key, d.key);
    }
  }
  // 2. Links you approved.
  for (const [a, b] of config.links) {
    if (itemByKey.has(a) && itemByKey.has(b)) uf.union(a, b);
  }

  for (const f of config.folders ?? []) if (itemByKey.has(f.to)) uf.union(f.to, `drive:${f.id}`);

  // 3. Group into projects.
  const groups = new Map<string, SourceItem[]>();
  for (const i of items) {
    const r = uf.find(i.key);
    groups.set(r, [...(groups.get(r) ?? []), i]);
  }

  // Topic popularity decides regions: a topic shared by 2+ projects becomes a region.
  const topicCount = new Map<string, number>();
  const groupTags = new Map<string, string[]>();
  for (const [root, members] of groups) {
    const tags = unique(members.flatMap((m) => config.tags[m.key] ?? []));
    groupTags.set(root, tags);
    for (const t of unique(members.flatMap((m) => m.topics))) topicCount.set(t, (topicCount.get(t) ?? 0) + 1);
  }

  const projects: Project[] = [];
  const itemToProject = new Map<string, string>();
  for (const [root, members] of groups) {
    members.sort((a, b) => (a.source === b.source ? a.key.localeCompare(b.key) : a.source === 'github' ? -1 : 1));
    const primary = members[0];
    const tags = groupTags.get(root)!;
    const topics = unique(members.flatMap((m) => m.topics));
    const region =
      tags[0] ??
      topics
        .filter((t) => (topicCount.get(t) ?? 0) >= 2)
        .sort((a, b) => (topicCount.get(b)! - topicCount.get(a)!) || a.localeCompare(b))[0] ??
      'Unsorted';
    const github = members.filter((m) => m.source === 'github');
    const project: Project = {
      id: primary.key,
      name: primary.name,
      members,
      tags: unique([...tags, ...topics]),
      region,
      progress: computeProgress(members, config),
      lastActivity: members.map((m) => m.lastActivity).sort().at(-1) ?? snapshot.takenAt,
      archived: github.length > 0 && github.every((m) => m.archived),
      position: [0, 0, 0],
    };
    projects.push(project);
    members.forEach((m) => itemToProject.set(m.key, project.id));
  }
  projects.sort((a, b) => a.name.localeCompare(b.name));
  const byId = new Map(projects.map((p) => [p.id, p]));

  // 4. Edges: repo references + your manual connections.
  const ghLower = new Map(items.filter((i) => i.source === 'github').map((i) => [i.key.slice(3).toLowerCase(), i.key]));
  const edgeSet = new Map<string, Edge>();
  const addEdge = (ka: string, kb: string, kind: Edge['kind']) => {
    const a = itemToProject.get(ka);
    const b = itemToProject.get(kb);
    if (!a || !b || a === b) return;
    const k = pairKey(a, b);
    if (!edgeSet.has(k) || kind === 'manual') edgeSet.set(k, { a, b, kind });
  };
  for (const i of items) {
    for (const ref of i.references) {
      const target = ghLower.get(ref.toLowerCase());
      if (target) addEdge(i.key, target, 'reference');
    }
  }
  for (const [a, b] of config.connections) addEdge(a, b, 'manual');

  // 5. Suggestions: fuzzy GitHub <-> Drive name matches not already linked or rejected.
  const suggestions: Suggestion[] = [];
  const ghItems = items.filter((i) => i.source === 'github');
  for (const d of items) {
    if (d.source !== 'drive') continue;
    for (const g of ghItems) {
      if (itemToProject.get(g.key) === itemToProject.get(d.key)) continue;
      if (rejected.has(pairKey(g.key, d.key))) continue;
      const score = nameSimilarity(g.name, d.name);
      if (score >= SUGGEST_THRESHOLD) suggestions.push({ a: g.key, b: d.key, aName: g.name, bName: d.name, score });
    }
  }
  suggestions.sort((x, y) => y.score - x.score);

  const regions = layoutProjects(projects, [...edgeSet.values()], snapshot.takenAt, regionPalette);
  return { projects, byId, itemToProject, regions, edges: [...edgeSet.values()], suggestions };
}

export function computeProgress(members: SourceItem[], config: Config): Progress {
  for (const m of members) {
    const v = config.progress[m.key];
    if (typeof v === 'number') return { value: clamp01(v), source: 'manual', label: 'set by you' };
  }
  for (const m of members) {
    const ms = m.milestone;
    if (ms && ms.open + ms.closed > 0) {
      return {
        value: ms.closed / (ms.open + ms.closed),
        source: 'milestone',
        label: `milestone "${ms.title}" (${ms.closed}/${ms.open + ms.closed} issues)`,
      };
    }
  }
  const lists = members.map((m) => m.checklist).filter((c) => c && c.total > 0) as NonNullable<SourceItem['checklist']>[];
  if (lists.length) {
    const done = lists.reduce((s, c) => s + c.done, 0);
    const total = lists.reduce((s, c) => s + c.total, 0);
    return { value: done / total, source: 'checklist', label: `checklist in ${lists.flatMap((c) => c.from).join(' + ')} (${done}/${total})` };
  }
  const issues = members.map((m) => m.issues).filter((i) => i && i.open + i.closed > 0) as NonNullable<SourceItem['issues']>[];
  if (issues.length) {
    const closed = issues.reduce((s, i) => s + i.closed, 0);
    const total = issues.reduce((s, i) => s + i.open + i.closed, 0);
    return { value: closed / total, source: 'issues', label: `issues (${closed}/${total} closed)` };
  }
  return { value: null, source: 'unknown', label: 'no progress signal found' };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const unique = <T,>(xs: T[]) => [...new Set(xs)];
