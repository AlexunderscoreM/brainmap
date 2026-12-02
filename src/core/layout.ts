import type { Edge, Project, Region } from './types';
import { seeded } from './text';

export const ISLAND_RADIUS = 4;
const MIN_R = 10;
const MAX_R = 28;
const MIN_GAP = 2.4;

/**
 * Brain-lobe layout, deterministic for a given snapshot:
 * - each region owns an angular sector around the island (sized by project count)
 * - distance from the island = time since last activity (recent = close)
 * - inside a sector, related projects (shared tags / edges) sit next to each other
 * Mutates project.position and returns region descriptors.
 */
export function layoutProjects(projects: Project[], edges: Edge[], now: string, palette: string[]): Region[] {
  const nowMs = Date.parse(now);
  const byRegion = new Map<string, Project[]>();
  for (const p of projects) byRegion.set(p.region, [...(byRegion.get(p.region) ?? []), p]);

  // Big regions first, 'Unsorted' last, so the layout is stable between syncs.
  const names = [...byRegion.keys()].sort((a, b) => {
    if (a === 'Unsorted') return 1;
    if (b === 'Unsorted') return -1;
    return byRegion.get(b)!.length - byRegion.get(a)!.length || a.localeCompare(b);
  });
  const weights = names.map((n) => byRegion.get(n)!.length + 1);
  const totalW = weights.reduce((s, w) => s + w, 0);

  const related = relatedness(edges);
  const regions: Region[] = [];
  let angle = 0;
  names.forEach((name, ri) => {
    const span = (weights[ri] / totalW) * Math.PI * 2;
    const members = orderByRelatedness(byRegion.get(name)!, related);
    const pad = Math.min(0.15, span * 0.12);
    members.forEach((p, i) => {
      const t = members.length === 1 ? 0.5 : i / (members.length - 1);
      const a = angle + pad + t * (span - 2 * pad);
      const ageDays = Math.max(0, (nowMs - Date.parse(p.lastActivity)) / 86400000);
      const age = Math.min(1, Math.sqrt(ageDays / 540));
      const r = MIN_R + age * (MAX_R - MIN_R) + (seeded(p.id + 'r') - 0.5) * 2;
      const y = (seeded(p.id + 'y') - 0.5) * 7 * (0.5 + age);
      p.position = [Math.cos(a) * r, y, Math.sin(a) * r];
    });
    regions.push({ name, color: palette[ri % palette.length], center: [0, 0, 0], projectIds: members.map((m) => m.id) });
    angle += span;
  });

  relax(projects);

  for (const reg of regions) {
    const ps = reg.projectIds.map((id) => projects.find((p) => p.id === id)!);
    const c = ps.reduce((acc, p) => [acc[0] + p.position[0], acc[1] + p.position[1], acc[2] + p.position[2]], [0, 0, 0]);
    // Float the label above and a bit outward of its projects so it doesn't cover them.
    reg.center = [(c[0] / ps.length) * 1.15, c[1] / ps.length + 5, (c[2] / ps.length) * 1.15];
  }
  return regions;
}

function relatedness(edges: Edge[]) {
  const m = new Map<string, Set<string>>();
  for (const e of edges) {
    if (!m.has(e.a)) m.set(e.a, new Set());
    if (!m.has(e.b)) m.set(e.b, new Set());
    m.get(e.a)!.add(e.b);
    m.get(e.b)!.add(e.a);
  }
  return m;
}

function affinity(a: Project, b: Project, related: Map<string, Set<string>>) {
  const shared = a.tags.filter((t) => b.tags.includes(t)).length;
  return shared + (related.get(a.id)?.has(b.id) ? 3 : 0);
}

/** Greedy chain so neighbours in the sector are the most related pairs. */
function orderByRelatedness(ps: Project[], related: Map<string, Set<string>>): Project[] {
  const rest = [...ps].sort((a, b) => b.tags.length - a.tags.length || a.id.localeCompare(b.id));
  const out = [rest.shift()!];
  while (rest.length) {
    const last = out[out.length - 1];
    let best = 0;
    for (let i = 1; i < rest.length; i++) {
      if (affinity(last, rest[i], related) > affinity(last, rest[best], related)) best = i;
    }
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}

/** Push overlapping nodes apart a little. */
function relax(ps: Project[]) {
  for (let iter = 0; iter < 40; iter++) {
    for (let i = 0; i < ps.length; i++) {
      for (let j = i + 1; j < ps.length; j++) {
        const a = ps[i].position;
        const b = ps[j].position;
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
        const d = Math.hypot(dx, dy, dz) || 0.01;
        if (d < MIN_GAP) {
          const push = (MIN_GAP - d) / 2 / d;
          a[0] -= dx * push; a[1] -= dy * push; a[2] -= dz * push;
          b[0] += dx * push; b[1] += dy * push; b[2] += dz * push;
        }
      }
    }
  }
}
