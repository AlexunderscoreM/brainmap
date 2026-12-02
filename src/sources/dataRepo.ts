import { emptyConfig, type Config, type Snapshot } from '../core/types';
import { encodePath, gh } from './github';

/** Read/write JSON files in the private brainmap-data repo through the GitHub contents API. */

export interface Stored<T> {
  data: T;
  sha: string;
}

export async function readJson<T>(token: string, repo: string, path: string, ref?: string): Promise<Stored<T> | null> {
  const q = ref ? `?ref=${encodeURIComponent(ref)}` : '';
  const meta = await gh(token, `/repos/${repo}/contents/${encodePath(path)}${q}`);
  if (meta.status === 404 || meta.status === 409) return null;
  const { sha } = await meta.json();
  const raw = await gh(token, `/repos/${repo}/contents/${encodePath(path)}${q}`, { raw: true });
  return { data: JSON.parse(await raw.text()) as T, sha };
}

export async function getSha(token: string, repo: string, path: string): Promise<string | undefined> {
  const meta = await gh(token, `/repos/${repo}/contents/${encodePath(path)}`);
  if (!meta.ok) return undefined;
  return (await meta.json()).sha;
}

export async function writeJson(token: string, repo: string, path: string, data: unknown, sha: string | undefined, message: string): Promise<string> {
  const res = await gh(token, `/repos/${repo}/contents/${encodePath(path)}`, {
    method: 'PUT',
    body: JSON.stringify({ message, content: toBase64(JSON.stringify(data, null, 1)), sha }),
  });
  if (!res.ok) throw new Error(`Could not write ${path} to ${repo} (${res.status}). Does the repo exist and does the token have Contents: write on it?`);
  return (await res.json()).content.sha;
}

/** The version of `path` from the commit before the latest one that touched it. */
export async function readPreviousJson<T>(token: string, repo: string, path: string): Promise<T | null> {
  const res = await gh(token, `/repos/${repo}/commits?path=${encodeURIComponent(path)}&per_page=2`);
  if (!res.ok) return null;
  const commits: { sha: string }[] = await res.json();
  if (commits.length < 2) return null;
  return (await readJson<T>(token, repo, path, commits[1].sha))?.data ?? null;
}

export async function loadData(token: string, repo: string) {
  const [snap, config, prev] = await Promise.all([
    readJson<Snapshot>(token, repo, 'snapshot.json'),
    readJson<Config>(token, repo, 'config.json'),
    readPreviousJson<Snapshot>(token, repo, 'snapshot.json'),
  ]);
  return {
    snapshot: snap?.data ?? null,
    snapshotSha: snap?.sha,
    config: { ...emptyConfig(), ...(config?.data ?? {}) },
    configSha: config?.sha,
    previous: prev,
  };
}

function toBase64(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
