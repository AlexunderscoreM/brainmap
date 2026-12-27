import type { FileEntry, SourceItem } from '../core/types';
import { countChecklist, findRepoReferences } from '../core/text';
import { MAX_FILES } from './github';

const API = 'https://www.googleapis.com/drive/v3';
const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const FOLDER = 'application/vnd.google-apps.folder';
const GDOC = 'application/vnd.google-apps.document';
const GSHEET = 'application/vnd.google-apps.spreadsheet';
const GSLIDES = 'application/vnd.google-apps.presentation';
const MAX_DEPTH = 4;

interface TokenClient {
  requestAccessToken(opts?: { prompt?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(cfg: {
            client_id: string;
            scope: string;
            callback: (r: { access_token?: string; expires_in?: number; error?: string }) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

let cached: { token: string; expires: number; clientId: string } | null = null;

/** Opens Google's sign-in popup if needed. Token lives in memory only (~1h). */
export function getDriveToken(clientId: string): Promise<string> {
  if (cached && cached.clientId === clientId && Date.now() < cached.expires - 60_000) return Promise.resolve(cached.token);
  return new Promise((resolve, reject) => {
    if (!window.google?.accounts?.oauth2) {
      reject(new Error('Google sign-in script not loaded yet — check your connection and try again.'));
      return;
    }
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(`Google sign-in failed: ${r.error ?? 'no token'}`));
        cached = { token: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000, clientId };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(`Google sign-in ${e.type}${e.message ? `: ${e.message}` : ''}`)),
    });
    client.requestAccessToken({ prompt: cached ? '' : undefined });
  });
}

export const hasDriveToken = () => Boolean(cached && Date.now() < cached.expires - 60_000);

async function drive(token: string, path: string): Promise<Response> {
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).error?.message ?? msg;
    } catch { /* ignore */ }
    throw new Error(`Drive ${res.status} on ${path.split('?')[0]}: ${msg}`);
  }
  return res;
}

interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime: string;
  size?: string;
  webViewLink?: string;
  description?: string;
}

const FIELDS = 'nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink,description)';

export async function listChildren(token: string, folderId: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken = '';
  do {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const res = await drive(
      token,
      `/files?q=${q}&fields=${encodeURIComponent(FIELDS)}&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true${pageToken ? `&pageToken=${pageToken}` : ''}`,
    );
    const json = await res.json();
    out.push(...json.files);
    pageToken = json.nextPageToken ?? '';
  } while (pageToken);
  return out;
}

export async function getFolder(token: string, id: string): Promise<DriveFile> {
  const res = await drive(token, `/files/${id}?fields=id,name,mimeType,modifiedTime,webViewLink,description&supportsAllDrives=true`);
  return res.json();
}

export const getDriveBlob = async (token: string, id: string): Promise<Blob> => (await drive(token, `/files/${id}?alt=media&supportsAllDrives=true`)).blob();

/** Text content of a Drive file for previews / checklist parsing, or null if not text-like. */
export async function getDriveText(token: string, file: { id: string; mimeType?: string }, preferMarkdown = false): Promise<string | null> {
  const mt = file.mimeType ?? '';
  try {
    if (mt === GDOC) {
      if (preferMarkdown) {
        try {
          return await (await drive(token, `/files/${file.id}/export?mimeType=text%2Fmarkdown`)).text();
        } catch { /* fall back to plain text */ }
      }
      return await (await drive(token, `/files/${file.id}/export?mimeType=text%2Fplain`)).text();
    }
    if (mt === GSHEET) return await (await drive(token, `/files/${file.id}/export?mimeType=text%2Fcsv`)).text();
    if (mt === GSLIDES) return await (await drive(token, `/files/${file.id}/export?mimeType=text%2Fplain`)).text();
    if (mt.startsWith('text/') || /json|xml|javascript|markdown/.test(mt)) {
      return await (await drive(token, `/files/${file.id}?alt=media&supportsAllDrives=true`)).text();
    }
  } catch {
    return null;
  }
  return null;
}

const CHECKLIST_DOC = /(roadmap|to-?do|tasks|checklist)/i;

/** Hashtags in a folder's description become topics: "#game #unity" -> ['game', 'unity'] */
const hashtags = (s?: string) => [...(s ?? '').matchAll(/#([\p{L}\p{N}_-]+)/gu)].map((m) => m[1].toLowerCase());

export async function scanDriveRoot(token: string, rootId: string, log: (s: string) => void) {
  const root = await getFolder(token, rootId);
  const children = await listChildren(token, rootId);
  const folders = children.filter((c) => c.mimeType === FOLDER);
  log(`Drive: "${root.name}" has ${folders.length} project folders`);
  return { rootName: root.name, folders, loose: looseFiles(root, children.filter((c) => c.mimeType !== FOLDER)) };
}

/** Files lying directly in the Projects folder belong to no project; they are shown together as one. */
function looseFiles(root: DriveFile, files: DriveFile[]): SourceItem | null {
  if (!files.length) return null;
  return {
    key: `drive:${root.id}`,
    source: 'drive',
    name: `${root.name} (loose files)`,
    url: root.webViewLink ?? `https://drive.google.com/drive/folders/${root.id}`,
    topics: [],
    lastActivity: files.map((f) => f.modifiedTime).sort().at(-1)!,
    files: files.slice(0, MAX_FILES).reduce<FileEntry[]>((all, c) => [...all, fileEntry(c, freePath(all, c.name))], []),
    references: [],
  };
}

/** Drive allows two files with one name in a folder; paths must differ, they are used as keys. */
function freePath(files: FileEntry[], path: string): string {
  const taken = (p: string) => files.some((f) => f.path === p);
  let p = path;
  for (let n = 2; taken(p); n++) p = `${path} (${n})`;
  return p;
}

const fileEntry = (c: DriveFile, path: string): FileEntry => ({
  path,
  name: c.name,
  type: c.mimeType === FOLDER ? 'dir' : 'file',
  id: c.id,
  mimeType: c.mimeType,
  size: c.size ? Number(c.size) : undefined,
  modified: c.modifiedTime,
  url: c.webViewLink,
  description: c.description || undefined,
});

export async function scanDriveFolder(token: string, folder: DriveFile): Promise<SourceItem> {
  const files: FileEntry[] = [];
  let latest = folder.modifiedTime;
  let truncated = false;
  const checklistDocs: { file: DriveFile; path: string }[] = [];

  // Breadth-first so shallow files are kept when we hit the cap.
  let frontier: { id: string; path: string }[] = [{ id: folder.id, path: '' }];
  for (let d = 0; d < MAX_DEPTH && frontier.length; d++) {
    const next: typeof frontier = [];
    for (const f of frontier) {
      for (const c of await listChildren(token, f.id)) {
        if (files.length >= MAX_FILES) {
          truncated = true;
          break;
        }
        const path = freePath(files, f.path ? `${f.path}/${c.name}` : c.name);
        files.push(fileEntry(c, path));
        if (c.modifiedTime > latest) latest = c.modifiedTime;
        if (c.mimeType === FOLDER) next.push({ id: c.id, path });
        else if (CHECKLIST_DOC.test(c.name) && (c.mimeType === GDOC || c.mimeType.startsWith('text/'))) checklistDocs.push({ file: c, path });
      }
    }
    frontier = next;
  }
  if (frontier.length) truncated = true;

  let done = 0, total = 0;
  const from: string[] = [];
  const refs = new Set<string>();
  for (const { file, path } of checklistDocs.slice(0, 5)) {
    const text = await getDriveText(token, file, true);
    if (!text) continue;
    const c = countChecklist(text);
    if (c.total) {
      done += c.done;
      total += c.total;
      from.push(`${path} (Drive)`);
    }
    findRepoReferences(text).forEach((r) => refs.add(r));
  }

  return {
    key: `drive:${folder.id}`,
    source: 'drive',
    name: folder.name,
    description: folder.description?.replace(/#[\p{L}\p{N}_-]+/gu, '').trim() || undefined,
    url: folder.webViewLink ?? `https://drive.google.com/drive/folders/${folder.id}`,
    topics: hashtags(folder.description),
    lastActivity: latest,
    files,
    filesTruncated: truncated,
    checklist: total ? { done, total, from } : undefined,
    references: [...refs],
  };
}
