import type { Config, FileEntry, Project, SourceItem } from './types';

/**
 * Documents and media of a project. What a file holds and what it was used for is written in its Google Drive
 * description (by Claude when it saves a chat's files), or in the app (config.docs), always in this shape:
 *
 *   What it contains, one or two sentences.
 *
 *   Used for: what it was used for in the chat
 *   Chat: title - https://...
 *   Original: https://...
 *   Date: 2026-12-27
 */
export interface DocNote {
  about: string;
  usedFor?: string;
  chat?: { title: string; url?: string };
  original?: string;
  date?: string;
}

export type DocKind = 'doc' | 'sheet' | 'slides' | 'pdf' | 'page' | 'text' | 'image' | 'video' | 'audio' | 'model' | 'other';

export interface ProjectDoc {
  /** Same key the 3D view and the file panel use. */
  key: string;
  noteKey: string;
  item: SourceItem;
  file: FileEntry;
  kind: DocKind;
  media: boolean;
  note?: DocNote;
}

const safeUrl = (s?: string) => (s && /^https?:\/\//i.test(s.trim()) ? s.trim() : undefined);

export function parseNote(text?: string): DocNote | undefined {
  if (!text?.trim()) return undefined;
  const note: DocNote = { about: '' };
  const about: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*(used for|chat|original|date)\s*:\s*(.*)$/i);
    if (!m) {
      about.push(line.trim());
      continue;
    }
    const v = m[2].trim();
    if (!v) continue;
    switch (m[1].toLowerCase()) {
      case 'used for': note.usedFor = v; break;
      case 'original': note.original = safeUrl(v); break;
      case 'date': note.date = v; break;
      case 'chat': {
        const url = v.match(/https?:\/\/\S+/)?.[0].replace(/[)>\].,]+$/, '');
        const title = v.replace(/<?https?:\/\/\S+/, '').replace(/[\s([<–—-]+$/, '').trim();
        note.chat = { title: title || 'Open the chat', url };
      }
    }
  }
  note.about = about.join(' ').replace(/\s+/g, ' ').trim();
  return note;
}

export function formatNote(n: DocNote): string {
  const one = (s?: string) => s?.trim().replace(/\s+/g, ' ');
  const lines: [string, string | undefined][] = [
    ['Used for', one(n.usedFor)],
    ['Chat', n.chat && [n.chat.title, n.chat.url].filter(Boolean).join(' - ')],
    ['Original', n.original],
    ['Date', n.date],
  ];
  return `${one(n.about)}\n\n${lines.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')}`.trim();
}

const BY_EXT: [RegExp, DocKind][] = [
  [/\.(png|jpe?g|gif|webp|svg|bmp|heic|avif)$/i, 'image'],
  [/\.(mp4|mov|webm|m4v|avi|mkv)$/i, 'video'],
  [/\.(mp3|wav|m4a|ogg|flac|aac)$/i, 'audio'],
  [/\.pdf$/i, 'pdf'],
  [/\.(docx?|odt|rtf|pages)$/i, 'doc'],
  [/\.(xlsx?|ods|csv|tsv|numbers)$/i, 'sheet'],
  [/\.(pptx?|odp|key)$/i, 'slides'],
  [/\.(stl|step|stp|3mf|obj|dxf)$/i, 'model'],
  [/\.(md|markdown|txt)$/i, 'text'],
];

/** What kind of document or media this is; null for code, settings and other files that aren't documents. */
export function docKind(file: FileEntry, source: SourceItem['source']): DocKind | null {
  if (file.type === 'dir') return null;
  const mt = file.mimeType ?? '';
  if (mt === 'application/vnd.google-apps.document') return 'doc';
  if (mt === 'application/vnd.google-apps.spreadsheet') return 'sheet';
  if (mt === 'application/vnd.google-apps.presentation') return 'slides';
  if (mt === 'application/vnd.google-apps.drawing') return 'image';
  for (const [re, kind] of BY_EXT) if (re.test(file.name)) return kind;
  const main = mt.split('/')[0];
  if (main === 'image' || main === 'video' || main === 'audio') return main;
  if (mt === 'application/pdf') return 'pdf';
  // A repo's .html files are its code; in Drive an .html file is a saved page.
  if (source === 'github') return null;
  if (mt === 'text/html' || /\.html?$/i.test(file.name)) return 'page';
  return mt.startsWith('text/') ? 'text' : 'other';
}

export const isMedia = (k: DocKind) => k === 'image' || k === 'video' || k === 'audio' || k === 'model';

/** Drive files keep their id when a folder is moved or linked elsewhere, so notes on them follow the file. */
export const noteKey = (item: SourceItem, file: FileEntry) => (item.source === 'drive' ? `drive::${file.id}` : `${item.key}::${file.path}`);

export const fileNote = (item: SourceItem, file: FileEntry, config: Config) => parseNote(config.docs?.[noteKey(item, file)] ?? file.description);

/** Documents and media of a project: described ones first, then Drive before GitHub, newest first. */
export function projectDocs(project: Project, config: Config): ProjectDoc[] {
  const out: ProjectDoc[] = [];
  for (const item of project.members) {
    for (const file of item.files) {
      const note = file.type === 'dir' ? undefined : fileNote(item, file, config);
      const kind = docKind(file, item.source) ?? (note && file.type === 'file' ? 'other' : null);
      if (!kind) continue;
      out.push({ key: `${item.key}::${file.path}`, noteKey: noteKey(item, file), item, file, kind, media: isMedia(kind), note });
    }
  }
  const when = (d: ProjectDoc) => d.note?.date ?? d.file.modified ?? '';
  return out.sort(
    (a, b) =>
      Number(!!b.note) - Number(!!a.note) ||
      Number(b.item.source === 'drive') - Number(a.item.source === 'drive') ||
      when(b).localeCompare(when(a)) ||
      a.file.path.localeCompare(b.file.path),
  );
}

/** Drive folders a project is tied to. */
export const driveMembers = (project: Project) => project.members.filter((m) => m.source === 'drive');
