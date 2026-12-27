import type { FileEntry, Snapshot, SourceItem } from './types';
import { seeded } from './text';

/** A made-up but realistic snapshot so the viewer can be explored before connecting accounts. */
export function demoSnapshot(now = new Date()): Snapshot {
  const day = 86400000;
  const ago = (d: number) => new Date(now.getTime() - d * day).toISOString();
  const items: SourceItem[] = [];

  const repo = (name: string, topics: string[], daysAgo: number, extra: Partial<SourceItem> = {}): SourceItem => {
    const files = repoFiles(name, topics[0] ?? 'misc');
    return {
      key: `gh:demo/${name}`,
      source: 'github',
      name,
      description: `Demo repository ${name}`,
      url: `https://github.com/demo/${name}`,
      topics,
      language: topics.includes('python') ? 'Python' : topics.includes('unity') ? 'C#' : 'TypeScript',
      lastActivity: ago(daysAgo),
      defaultBranch: 'main',
      fullName: `demo/${name}`,
      files,
      references: [],
      recentCommits: [0, 1, 2].map((i) => ({ sha: (name + i).slice(0, 7).padEnd(7, '0'), message: ['Fix layout bug', 'Add tests', 'Update README'][i], date: ago(daysAgo + i * 3) })),
      ...extra,
    };
  };
  const folder = (name: string, daysAgo: number, extra: Partial<SourceItem> = {}): SourceItem => ({
    key: `drive:demo-${name.replace(/\W/g, '')}`,
    source: 'drive',
    name,
    url: 'https://drive.google.com/',
    topics: [],
    lastActivity: ago(daysAgo),
    files: driveFiles(name),
    references: [],
    ...extra,
  });

  items.push(
    repo('brainmap', ['web', 'threejs', 'tools'], 0, { checklist: { done: 9, total: 24, from: ['TODO.md'] } }),
    repo('portfolio-site', ['web'], 12, { checklist: { done: 18, total: 20, from: ['README.md'] }, references: ['demo/brainmap'] }),
    repo('recipe-api', ['web', 'python'], 40, { issues: { open: 3, closed: 11 } }),
    repo('habit-tracker', ['web', 'mobile'], 5, { milestone: { title: 'v1.0', open: 4, closed: 9 } }),
    repo('dotfiles', ['tools'], 3),
    repo('cli-notes', ['tools', 'python'], 90, { checklist: { done: 7, total: 7, from: ['ROADMAP.md'] } }),
    repo('pixel-dungeon-game', ['gamedev', 'unity'], 2, { milestone: { title: 'Alpha', open: 12, closed: 5 }, references: ['demo/sprite-tools'] }),
    repo('sprite-tools', ['gamedev', 'tools'], 25, { issues: { open: 1, closed: 4 } }),
    repo('space-shooter-jam', ['gamedev'], 300, { archived: true, checklist: { done: 10, total: 10, from: ['README.md'] } }),
    repo('ml-playground', ['ml', 'python'], 18, { checklist: { done: 3, total: 15, from: ['TODO.md'] } }),
    repo('sentiment-bot', ['ml', 'python'], 120, { issues: { open: 6, closed: 2 }, references: ['demo/ml-playground'] }),
    repo('home-automation', ['iot', 'python'], 8, { checklist: { done: 5, total: 12, from: ['README.md'] } }),
    repo('plant-sensor', ['iot'], 60),
    repo('budget-sheets-sync', ['finance', 'python'], 33, { checklist: { done: 2, total: 9, from: ['TODO.md'] } }),
    repo('old-blog', ['web'], 700, { archived: true }),
  );
  items.push(
    folder('Brainmap', 1, { checklist: { done: 4, total: 6, from: ['Roadmap (Drive)'] } }),
    folder('Pixel Dungeon Game', 4, { checklist: { done: 6, total: 20, from: ['Design TODO (Drive)'] } }),
    folder('Habit Tracker v2', 9),
    folder('Novel Draft', 14, { topics: ['writing'], checklist: { done: 11, total: 30, from: ['Chapter checklist (Drive)'] } }),
    folder('Short Stories', 200, { topics: ['writing'] }),
    folder('Taxes 2026', 20, { topics: ['finance'], checklist: { done: 3, total: 8, from: ['Tasks (Drive)'] } }),
    folder('Garden Plans', 45, { topics: ['iot'] }),
    folder('Wedding Speech', 400),
  );
  return { version: 1, takenAt: now.toISOString(), githubLogin: 'demo', driveRootName: 'Projects', items, warnings: [] };
}

function repoFiles(name: string, flavor: string): FileEntry[] {
  const paths = ['README.md', 'package.json', '.gitignore', 'LICENSE', 'src', 'src/index.ts', 'src/app.ts', 'src/utils', 'src/utils/math.ts', 'docs', 'docs/notes.md', 'tests', 'tests/app.test.ts'];
  if (flavor === 'gamedev') paths.push('Assets', 'Assets/Sprites', 'Assets/Scenes', 'Assets/Scenes/Main.unity');
  if (flavor === 'python' || flavor === 'ml') paths.push('requirements.txt', 'notebooks', 'notebooks/explore.ipynb');
  const extra = Math.floor(seeded(name) * 6);
  for (let i = 0; i < extra; i++) paths.push(`src/module${i}.ts`);
  return paths.map((p) => ({
    path: p,
    name: p.split('/').pop()!,
    type: p.includes('.') || p === 'LICENSE' ? 'file' : 'dir',
    id: p,
    size: 1200,
    url: `https://github.com/demo/${name}/blob/main/${p}`,
  }));
}

const DEMO_NOTES: Record<string, string> = {
  Notes: 'Meeting notes and open questions, newest first.\n\nUsed for: picking what to build next in the planning chat\nChat: Planning the next release - https://claude.ai/\nDate: 2026-11-20',
  Research: 'Comparison of five similar projects: price, strong points and gaps.\n\nUsed for: deciding which features to leave out\nChat: Market research - https://claude.ai/\nDate: 2026-11-02',
  'Handoff.pdf': 'Everything needed to pick the project up again: how it is built, what works and what is left.\n\nUsed for: moving the work to a new chat when the old one was nearly full\nChat: Building version 2 - https://claude.ai/\nDate: 2026-12-01',
  'Walkthrough.mp4': 'Two-minute screen recording of the main steps.\n\nUsed for: showing a bug that only happens on a phone\nDate: 2026-11-28',
  'Assets/moodboard.png': 'Colors, type and pictures for the look of the project.\n\nUsed for: agreeing on the style before any screens were made\nChat: Design direction - https://claude.ai/\nDate: 2026-10-15',
};

function driveFiles(name: string): FileEntry[] {
  const docs = ['Notes', 'Roadmap', 'Research', 'Handoff.pdf', 'Walkthrough.mp4', 'Assets', 'Assets/moodboard.png', 'Assets/logo.svg', 'Budget'];
  return docs.map((d, i) => ({
    path: d,
    name: d.split('/').pop()!,
    type: d === 'Assets' ? 'dir' : 'file',
    id: `${name}-${i}`,
    description: DEMO_NOTES[d],
    mimeType: d.endsWith('.pdf') ? 'application/pdf' : d.endsWith('.mp4') ? 'video/mp4' : d.endsWith('.svg') ? 'image/svg+xml' : d === 'Assets' ? 'application/vnd.google-apps.folder' : d.endsWith('.png') ? 'image/png' : d === 'Budget' ? 'application/vnd.google-apps.spreadsheet' : 'application/vnd.google-apps.document',
  }));
}
