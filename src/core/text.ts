/** 'My-App_v2' -> 'myappv2' */
export function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Normalized name with trailing version markers removed: 'Brain Map v2' -> 'brainmap'. */
export function stemName(name: string): string {
  return normalizeName(name.replace(/[\s_-]*(v\d+(\.\d+)*|\d{4}|final|old|new|copy)$/i, ''));
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = new Array(b.length + 1).fill(0).map((_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** 0..1 similarity between two display names; 1 means an exact normalized match. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const sa = stemName(a);
  const sb = stemName(b);
  if (sa && sa === sb) return 0.95;
  const shorter = na.length < nb.length ? na : nb;
  const longer = na.length < nb.length ? nb : na;
  if (shorter.length >= 4 && longer.includes(shorter)) return 0.75 + 0.2 * (shorter.length / longer.length);
  return 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
}

/**
 * Count markdown-style checkboxes. Handles "- [ ]", "* [x]", "1. [X]" and the
 * unicode boxes Google Docs uses in plain-text exports.
 */
export function countChecklist(text: string): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const line of text.split(/\r?\n/)) {
    const md = line.match(/^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]/);
    if (md) {
      total++;
      if (md[1] !== ' ') done++;
      continue;
    }
    const uni = line.match(/^\s*([☐☑☒✅⬜])/u);
    if (uni) {
      total++;
      if (uni[1] !== '☐' && uni[1] !== '⬜') done++;
    }
  }
  return { done, total };
}

/** Find 'owner/repo' references to GitHub repos in free text. */
export function findRepoReferences(text: string): string[] {
  const out = new Set<string>();
  const re = /github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const repo = m[2].replace(/\.git$/, '').replace(/[.]+$/, '');
    if (['issues', 'pulls', 'blob', 'tree'].includes(repo)) continue;
    out.add(`${m[1]}/${repo}`.toLowerCase());
  }
  return [...out];
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic pseudo-random in [0,1) from a string seed. */
export function seeded(seed: string): number {
  return (hashString(seed) % 100000) / 100000;
}
