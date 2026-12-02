import type { Model } from './types';

export interface Changes {
  added: string[];
  removed: string[];
  /** project id -> progress delta (-1..1) */
  progress: Map<string, number>;
  /** project ids with new activity since last snapshot */
  active: string[];
}

export const noChanges = (): Changes => ({ added: [], removed: [], progress: new Map(), active: [] });

/** Compare two models built with the same config. Removed entries are project names (they're gone from the map). */
export function diffModels(prev: Model, next: Model): Changes {
  const changes = noChanges();
  for (const p of next.projects) {
    const old = p.members.map((m) => prev.itemToProject.get(m.key)).find(Boolean);
    const before = old ? prev.byId.get(old) : undefined;
    if (!before) {
      changes.added.push(p.id);
      continue;
    }
    if (p.progress.value !== null && before.progress.value !== null) {
      const d = p.progress.value - before.progress.value;
      if (Math.abs(d) >= 0.005) changes.progress.set(p.id, d);
    }
    if (p.lastActivity > before.lastActivity) changes.active.push(p.id);
  }
  for (const p of prev.projects) {
    if (!p.members.some((m) => next.itemToProject.has(m.key))) changes.removed.push(p.name);
  }
  return changes;
}
