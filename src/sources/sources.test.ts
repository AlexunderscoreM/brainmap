import { afterEach, describe, expect, it, vi } from 'vitest';
import { scanRepo } from './github';
import { writeJson } from './dataRepo';
import { parseDriveFolderId } from './settings';

const json = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), { status: 200, ...init });

afterEach(() => vi.unstubAllGlobals());

describe('scanRepo', () => {
  it('collects files, checklist, milestone, issues (minus PRs), commits and references', async () => {
    const routes: Record<string, () => Response> = {
      '/repos/me/app/git/trees/main?recursive=1': () =>
        json({ truncated: false, tree: [
          { path: 'src', type: 'tree' },
          { path: 'src/a.ts', type: 'blob', size: 10 },
          { path: 'TODO.md', type: 'blob', size: 50 },
          { path: 'README.md', type: 'blob', size: 50 },
        ] }),
      '/repos/me/app/contents/TODO.md?ref=main': () => new Response('- [x] one\n- [ ] two\n- [x] three'),
      '/repos/me/app/contents/README.md?ref=main': () => new Response('Uses https://github.com/me/lib and https://github.com/me/app'),
      '/repos/me/app/milestones?state=open&sort=due_on&direction=asc&per_page=5': () => json([]),
      '/repos/me/app/issues?state=all&per_page=100': () => json([{ state: 'open' }, { state: 'closed' }, { state: 'closed', pull_request: {} }]),
      '/repos/me/app/commits?per_page=5': () => json([{ sha: 'abcdef123', commit: { message: 'first line\nbody', author: { date: '2026-01-01T00:00:00Z' } } }]),
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const path = url.replace('https://api.github.com', '');
      const r = routes[path];
      if (!r) throw new Error('unexpected ' + path);
      return r();
    }));
    const item = await scanRepo('t', {
      name: 'app', full_name: 'me/app', description: null, html_url: 'https://github.com/me/app', topics: ['web'],
      language: 'TypeScript', archived: false, fork: false, private: true, pushed_at: '2026-01-02T00:00:00Z',
      updated_at: '2026-01-02T00:00:00Z', default_branch: 'main', has_issues: true,
    });
    expect(item.files.map((f) => f.path)).toEqual(['README.md', 'src', 'TODO.md', 'src/a.ts']);
    expect(item.checklist).toEqual({ done: 2, total: 3, from: ['TODO.md'] });
    expect(item.issues).toEqual({ open: 1, closed: 1 });
    expect(item.milestone).toBeUndefined();
    expect(item.references).toEqual(['me/lib']);
    expect(item.recentCommits?.[0]).toEqual({ sha: 'abcdef1', message: 'first line', date: '2026-01-01T00:00:00Z' });
  });
});

describe('writeJson', () => {
  it('sends UTF-8 safe base64 and the previous sha', async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => json({ content: { sha: 'new' } }));
    vi.stubGlobal('fetch', fetchMock);
    const sha = await writeJson('t', 'me/data', 'config.json', { name: 'Café ✓' }, 'old', 'msg');
    expect(sha).toBe('new');
    const body = JSON.parse(fetchMock.mock.calls[0][1]!.body as string);
    expect(body.sha).toBe('old');
    expect(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body.content), (c) => c.charCodeAt(0))))).toEqual({ name: 'Café ✓' });
  });
});

describe('parseDriveFolderId', () => {
  it('accepts URLs and raw ids', () => {
    expect(parseDriveFolderId('https://drive.google.com/drive/folders/1AbC_d-9?usp=sharing')).toBe('1AbC_d-9');
    expect(parseDriveFolderId(' 1AbC ')).toBe('1AbC');
  });
});
