import { afterEach, describe, expect, it, vi } from 'vitest';
import { docKind, formatNote, parseNote, projectDocs } from './docs';
import { buildModel } from './model';
import { demoSnapshot } from './demo';
import { emptyConfig, type Config, type FileEntry } from './types';
import { scanDriveFolder, scanDriveRoot } from '../sources/drive';

const palette = ['#f00', '#0f0', '#00f'];
const file = (name: string, extra: Partial<FileEntry> = {}): FileEntry => ({ path: name, name, type: 'file', id: name, ...extra });

describe('document descriptions', () => {
  const text = 'Wiring plan for the board.\nSecond line.\n\nUsed for: soldering the first unit\nChat: DAQ build: part 2 - https://claude.ai/code/session_1\nOriginal: https://claude.ai/artifact/abc\nDate: 2026-12-01';

  it('reads and writes the same shape', () => {
    const n = parseNote(text)!;
    expect(n).toEqual({
      about: 'Wiring plan for the board. Second line.',
      usedFor: 'soldering the first unit',
      chat: { title: 'DAQ build: part 2', url: 'https://claude.ai/code/session_1' },
      original: 'https://claude.ai/artifact/abc',
      date: '2026-12-01',
    });
    expect(parseNote(formatNote(n))).toEqual(n);
  });

  it('takes a plain Drive description, link styles and bad links', () => {
    expect(parseNote('Just a plain note')).toEqual({ about: 'Just a plain note' });
    expect(parseNote('  ')).toBeUndefined();
    expect(parseNote('x\nChat: Setup (https://claude.ai/code/s_1)')!.chat).toEqual({ title: 'Setup', url: 'https://claude.ai/code/s_1' });
    expect(parseNote('x\nChat: <https://claude.ai/code/s_1>')!.chat).toEqual({ title: 'Open the chat', url: 'https://claude.ai/code/s_1' });
    expect(parseNote('x\nChat: Only a title')!.chat).toEqual({ title: 'Only a title', url: undefined });
    expect(parseNote('x\nOriginal: javascript:alert(1)')!.original).toBeUndefined();
    expect(formatNote({ about: '' })).toBe('');
  });

  it('knows documents and media from code', () => {
    expect(docKind(file('a.ts'), 'github')).toBeNull();
    expect(docKind(file('index.html'), 'github')).toBeNull();
    expect(docKind(file('index.html', { mimeType: 'text/html' }), 'drive')).toBe('page');
    expect(docKind(file('Plan', { mimeType: 'application/vnd.google-apps.document' }), 'drive')).toBe('doc');
    expect(docKind(file('shot.PNG'), 'github')).toBe('image');
    expect(docKind(file('clip', { mimeType: 'video/mp4' }), 'drive')).toBe('video');
    expect(docKind({ ...file('x.pdf'), type: 'dir' }, 'drive')).toBeNull();
  });
});

describe('projectDocs', () => {
  const snap = demoSnapshot(new Date('2026-12-01T00:00:00Z'));

  it('lists described ones first and code never', () => {
    const p = buildModel(snap, emptyConfig(), palette).byId.get('gh:demo/brainmap')!;
    const docs = projectDocs(p, emptyConfig());
    expect(docs[0].file.name).toBe('Handoff.pdf');
    expect(docs[0].note?.usedFor).toContain('nearly full');
    expect(docs.findIndex((d) => !d.note)).toBe(docs.filter((d) => d.note).length);
    expect(docs.some((d) => d.file.name === 'app.ts')).toBe(false);
  });

  it('a description written in the app wins, also on a file that is no document by itself', () => {
    const p = buildModel(snap, emptyConfig(), palette).byId.get('gh:demo/brainmap')!;
    const cfg: Config = { ...emptyConfig(), docs: { 'drive::Brainmap-0': 'Mine', 'gh:demo/brainmap::src/app.ts': 'The main file' } };
    const docs = projectDocs(p, cfg);
    expect(docs.find((d) => d.file.name === 'Notes')!.note).toEqual({ about: 'Mine' });
    expect(docs.find((d) => d.file.name === 'app.ts')!.kind).toBe('other');
  });
});

describe('a Drive folder tied by hand', () => {
  const snap = demoSnapshot(new Date('2026-12-01T00:00:00Z'));

  it('shows at once, before a sync has read it', () => {
    const cfg: Config = { ...emptyConfig(), folders: [{ id: 'resumes', name: 'Resumes', to: 'gh:demo/dotfiles' }] };
    const p = buildModel(snap, cfg, palette).byId.get('gh:demo/dotfiles')!;
    expect(p.members.map((m) => m.key)).toEqual(['gh:demo/dotfiles', 'drive:resumes']);
    expect(p.members[1].pending).toBe(true);
    expect(p.lastActivity).toBe(snap.items.find((i) => i.key === 'gh:demo/dotfiles')!.lastActivity);
  });

  it('uses the synced folder once there is one, and skips a project that is gone', () => {
    const cfg: Config = { ...emptyConfig(), folders: [{ id: 'demo-GardenPlans', name: 'x', to: 'gh:demo/dotfiles' }, { id: 'zz', name: 'y', to: 'gh:gone/gone' }] };
    const m = buildModel(snap, cfg, palette);
    expect(m.byId.get('gh:demo/dotfiles')!.members[1]).toMatchObject({ name: 'Garden Plans' });
    expect(m.itemToProject.has('drive:zz')).toBe(false);
  });
});

describe('Drive scan', () => {
  afterEach(() => vi.unstubAllGlobals());
  const FOLDER = 'application/vnd.google-apps.folder';
  const f = (id: string, name: string, extra = {}) => ({ id, name, mimeType: 'application/pdf', modifiedTime: '2026-12-01T00:00:00Z', ...extra });

  it('keeps descriptions, tells twins apart and gathers loose files', async () => {
    const kids: Record<string, unknown[]> = {
      root: [f('p1', 'DAQ', { mimeType: FOLDER }), f('l1', 'Loose.pdf', { description: 'Lying around' })],
      p1: [f('a', 'Plan.pdf', { description: 'A plan\n\nUsed for: x' }), f('b', 'Plan.pdf')],
    };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = decodeURIComponent(url);
      const list = u.match(/'(\w+)' in parents/);
      return new Response(JSON.stringify(list ? { files: kids[list[1]] } : f('root', 'Projects', { mimeType: FOLDER })));
    }));
    const { folders, loose } = await scanDriveRoot('t', 'root', () => {});
    expect(folders.map((x) => x.name)).toEqual(['DAQ']);
    expect(loose).toMatchObject({ key: 'drive:root', name: 'Projects (loose files)', files: [{ name: 'Loose.pdf', description: 'Lying around' }] });
    const item = await scanDriveFolder('t', folders[0]);
    expect(item.files.map((x) => x.path)).toEqual(['Plan.pdf', 'Plan.pdf (2)']);
    expect(parseNote(item.files[0].description)!.usedFor).toBe('x');
  });
});
