import { describe, expect, it } from 'vitest';
import { countChecklist, findRepoReferences, nameSimilarity, normalizeName } from './text';
import { buildModel, computeProgress } from './model';
import { diffModels } from './diff';
import { demoSnapshot } from './demo';
import { emptyConfig, type Config, type SourceItem } from './types';

const palette = ['#f00', '#0f0', '#00f'];

describe('text helpers', () => {
  it('normalizes names', () => {
    expect(normalizeName('My-App_v2')).toBe('myappv2');
    expect(normalizeName('Pixel Dungeon Game')).toBe(normalizeName('pixel-dungeon-game'));
  });

  it('scores near names as similar but below exact', () => {
    expect(nameSimilarity('habit-tracker', 'Habit Tracker')).toBe(1);
    const s = nameSimilarity('habit-tracker', 'Habit Tracker v2');
    expect(s).toBeGreaterThanOrEqual(0.7);
    expect(s).toBeLessThan(1);
    expect(nameSimilarity('dotfiles', 'Wedding Speech')).toBeLessThan(0.5);
  });

  it('counts markdown and unicode checklists', () => {
    const text = ['- [x] done', '- [ ] todo', '* [X] also done', '1. [ ] numbered', 'not a [ ] box', '☑ doc done', '☐ doc todo'].join('\n');
    expect(countChecklist(text)).toEqual({ done: 3, total: 6 });
  });

  it('finds repo references', () => {
    expect(findRepoReferences('see https://github.com/Me/Other-Repo.git and github.com/me/x/issues/3')).toEqual(['me/other-repo', 'me/x']);
  });
});

describe('buildModel', () => {
  const snap = demoSnapshot(new Date('2026-12-01T00:00:00Z'));

  it('auto-links exact name matches across GitHub and Drive', () => {
    const m = buildModel(snap, emptyConfig(), palette);
    const p = m.byId.get('gh:demo/pixel-dungeon-game')!;
    expect(p.members.map((x) => x.source).sort()).toEqual(['drive', 'github']);
    expect(m.itemToProject.get('drive:demo-PixelDungeonGame')).toBe(p.id);
  });

  it('suggests fuzzy matches, and approving one merges them', () => {
    const m = buildModel(snap, emptyConfig(), palette);
    const s = m.suggestions.find((x) => x.bName === 'Habit Tracker v2');
    expect(s?.aName).toBe('habit-tracker');
    const cfg: Config = { ...emptyConfig(), links: [[s!.a, s!.b]] };
    const m2 = buildModel(snap, cfg, palette);
    expect(m2.byId.get('gh:demo/habit-tracker')!.members).toHaveLength(2);
    expect(m2.suggestions.find((x) => x.bName === 'Habit Tracker v2')).toBeUndefined();
  });

  it('rejecting a pair blocks both the auto-link and the suggestion', () => {
    const cfg: Config = { ...emptyConfig(), rejected: [['drive:demo-Brainmap', 'gh:demo/brainmap']] };
    const m = buildModel(snap, cfg, palette);
    expect(m.byId.get('gh:demo/brainmap')!.members).toHaveLength(1);
  });

  it('uses tags first, then shared topics, then Unsorted for regions', () => {
    const cfg: Config = { ...emptyConfig(), tags: { 'drive:demo-WeddingSpeech': ['life'] } };
    const m = buildModel(snap, cfg, palette);
    expect(m.byId.get('drive:demo-WeddingSpeech')!.region).toBe('life');
    expect(m.byId.get('gh:demo/pixel-dungeon-game')!.region).toBe('gamedev');
    expect(m.regions.at(-1)?.name).not.toBe('life');
  });

  it('creates edges from references', () => {
    const m = buildModel(snap, emptyConfig(), palette);
    expect(m.edges).toContainEqual({ a: 'gh:demo/portfolio-site', b: 'gh:demo/brainmap', kind: 'reference' });
  });

  it('places recent projects closer to the island than stale ones', () => {
    const m = buildModel(snap, emptyConfig(), palette);
    const dist = (id: string) => Math.hypot(...m.byId.get(id)!.position);
    expect(dist('gh:demo/dotfiles')).toBeLessThan(dist('gh:demo/old-blog'));
  });
});

describe('progress precedence', () => {
  const base: SourceItem = { key: 'gh:a/b', source: 'github', name: 'b', url: '', topics: [], lastActivity: '', files: [], references: [] };

  it('manual > milestone > checklist > issues > unknown', () => {
    const full = { ...base, milestone: { title: 'm', open: 1, closed: 3 }, checklist: { done: 1, total: 2, from: ['x'] }, issues: { open: 9, closed: 1 } };
    expect(computeProgress([full], { ...emptyConfig(), progress: { 'gh:a/b': 0.4 } })).toMatchObject({ value: 0.4, source: 'manual' });
    expect(computeProgress([full], emptyConfig())).toMatchObject({ value: 0.75, source: 'milestone' });
    expect(computeProgress([{ ...full, milestone: undefined }], emptyConfig())).toMatchObject({ value: 0.5, source: 'checklist' });
    expect(computeProgress([{ ...base, issues: { open: 9, closed: 1 } }], emptyConfig())).toMatchObject({ value: 0.1, source: 'issues' });
    expect(computeProgress([base], emptyConfig())).toMatchObject({ value: null, source: 'unknown' });
  });

  it('merges checklists across linked members', () => {
    const a = { ...base, checklist: { done: 1, total: 4, from: ['TODO.md'] } };
    const b = { ...base, key: 'drive:x', source: 'drive' as const, checklist: { done: 3, total: 4, from: ['Roadmap'] } };
    expect(computeProgress([a, b], emptyConfig()).value).toBe(0.5);
  });
});

describe('diffModels', () => {
  it('reports added, removed and progress changes', () => {
    const prevSnap = demoSnapshot(new Date('2026-11-01T00:00:00Z'));
    prevSnap.items = prevSnap.items.filter((i) => i.name !== 'dotfiles');
    const nextSnap = demoSnapshot(new Date('2026-12-01T00:00:00Z'));
    nextSnap.items = nextSnap.items.filter((i) => i.name !== 'Wedding Speech');
    nextSnap.items.find((i) => i.name === 'ml-playground')!.checklist = { done: 9, total: 15, from: ['TODO.md'] };
    const d = diffModels(buildModel(prevSnap, emptyConfig(), palette), buildModel(nextSnap, emptyConfig(), palette));
    expect(d.added).toEqual(['gh:demo/dotfiles']);
    expect(d.removed).toEqual(['Wedding Speech']);
    expect(d.progress.get('gh:demo/ml-playground')).toBeCloseTo(0.4);
  });
});
