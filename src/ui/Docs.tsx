import { useEffect, useMemo, useState } from 'react';
import type { Config, FileEntry, Project, SourceItem } from '../core/types';
import { fileNote, formatNote, noteKey, projectDocs, type DocKind, type DocNote, type ProjectDoc } from '../core/docs';
import { getDriveBlob, getDriveToken, hasDriveToken } from '../sources/drive';
import type { Settings } from '../sources/settings';

const KIND: Record<DocKind, [icon: string, name: string]> = {
  doc: ['📄', 'Document'], sheet: ['📊', 'Sheet'], slides: ['📽', 'Slides'], pdf: ['📕', 'PDF'], page: ['🌐', 'Web page'], text: ['📝', 'Text'],
  image: ['🖼', 'Picture'], video: ['🎬', 'Video'], audio: ['🎧', 'Audio'], model: ['🧊', '3D model'], other: ['📎', 'File'],
};
const THUMB_MAX = 8_000_000;

interface Props {
  project: Project;
  config: Config;
  settings: Settings;
  demo: boolean;
  onOpen: (key: string) => void;
}

/** Every document and picture of a project, with what it contains and what it was used for. */
export function DocsSection({ project, config, settings, demo, onOpen }: Props) {
  const all = useMemo(() => projectDocs(project, config), [project, config]);
  const [show, setShow] = useState<'all' | 'docs' | 'media'>('all');
  const [find, setFind] = useState('');
  const [signedIn, setSignedIn] = useState(hasDriveToken);
  const [error, setError] = useState('');

  const q = find.trim().toLowerCase();
  const hit = (d: ProjectDoc) =>
    (show === 'all' || d.media === (show === 'media')) &&
    (!q || [d.file.path, d.note?.about, d.note?.usedFor, d.note?.chat?.title].some((t) => t?.toLowerCase().includes(q)));
  // Files of a repo that nobody described are its own readme, icons and so on: kept, but folded away.
  const main = all.filter((d) => d.note || d.item.source === 'drive');
  const repo = all.filter((d) => !d.note && d.item.source === 'github');
  const media = main.filter((d) => d.media).length;
  const pictures = !demo && settings.googleClientId && main.some((d) => d.kind === 'image' && d.item.source === 'drive');

  const card = (d: ProjectDoc) => <DocCard key={d.key} doc={d} token={signedIn} settings={settings} onOpen={() => onOpen(d.key)} />;
  const list = main.filter(hit);
  const repoList = repo.filter(hit);

  return (
    <section>
      <h3>Documents &amp; media {main.length > 0 && <span className="count">{main.length}</span>}</h3>
      {main.length === 0 && <p className="muted small">None saved yet. Files in this project's Drive folder show up here after a sync.</p>}
      {media > 0 && media < main.length && (
        <div className="seg" role="group" aria-label="Show">
          {([['all', `All ${main.length}`], ['docs', `Documents ${main.length - media}`], ['media', `Media ${media}`]] as const).map(([id, label]) => (
            <button key={id} className="ghost" aria-pressed={show === id} onClick={() => setShow(id)}>{label}</button>
          ))}
        </div>
      )}
      {all.length > 6 && <input placeholder="search documents…" aria-label="Search documents" value={find} onChange={(e) => setFind(e.target.value)} />}
      {pictures && !signedIn && (
        <button className="link small signin" onClick={() => getDriveToken(settings.googleClientId).then(() => (setSignedIn(true), setError('')), (e: Error) => setError(e.message))}>
          Sign in to Google to see the pictures here
        </button>
      )}
      {error && <p className="warn small">{error}</p>}
      <ul className="docs">{list.map(card)}</ul>
      {(q || show !== 'all') && list.length === 0 && main.length > 0 && <p className="muted small">Nothing matches.</p>}
      {repoList.length > 0 && (
        <details open={q ? true : undefined}>
          <summary className="small">{repoList.length} more in the repo, no description</summary>
          <ul className="docs">{repoList.slice(0, 100).map(card)}</ul>
        </details>
      )}
    </section>
  );
}

function DocCard({ doc, token, settings, onOpen }: { doc: ProjectDoc; token: boolean; settings: Settings; onOpen: () => void }) {
  const { file, note, kind } = doc;
  const date = note?.date ?? file.modified?.slice(0, 10);
  return (
    <li className="doc">
      <button className="doc-open" onClick={onOpen}>
        <span className="thumb"><Thumb doc={doc} token={token} settings={settings} /></span>
        <span className="doc-text">
          <b>{file.name}</b>
          <span className="muted small"><span className={`dot ${doc.item.source}`} />{KIND[kind][1]} · {doc.item.source === 'drive' ? 'Drive' : 'GitHub'}{date && ` · ${date}`}</span>
          {note?.about ? <span className="doc-about">{note.about}</span> : <span className="muted small">No description yet</span>}
          {note?.usedFor && <span className="doc-used"><i>Used for</i> {note.usedFor}</span>}
        </span>
      </button>
      {note?.chat && <ChatLink chat={note.chat} />}
    </li>
  );
}

const ChatLink = ({ chat }: { chat: NonNullable<DocNote['chat']> }) =>
  chat.url ? <a className="chat small" href={chat.url} target="_blank" rel="noreferrer">💬 {chat.title} ↗</a> : <span className="chat small muted">💬 {chat.title}</span>;

function Thumb({ doc, token, settings }: { doc: ProjectDoc; token: boolean; settings: Settings }) {
  const [url, setUrl] = useState('');
  const { item, file, kind } = doc;
  const on = token && kind === 'image' && item.source === 'drive' && file.mimeType?.startsWith('image/') && (file.size ?? 0) < THUMB_MAX;
  useEffect(() => {
    if (!on) return;
    let made = '';
    let gone = false;
    getDriveToken(settings.googleClientId)
      .then((t) => getDriveBlob(t, file.id))
      .then((b) => { if (!gone) setUrl((made = URL.createObjectURL(b))); })
      .catch(() => { /* the icon stays */ });
    return () => { gone = true; if (made) URL.revokeObjectURL(made); };
  }, [on, file.id, settings.googleClientId]);
  return url ? <img src={url} alt="" /> : <span aria-hidden>{KIND[kind][0]}</span>;
}

/** What it contains and what it was used for, at the top of a file's own panel, with editing. */
export function NoteBox({ item, file, config, updateConfig }: { item: SourceItem; file: FileEntry; config: Config; updateConfig: (fn: (c: Config) => Config) => void }) {
  const note = fileNote(item, file, config);
  const key = noteKey(item, file);
  const [draft, setDraft] = useState<{ about: string; usedFor: string } | null>(null);
  useEffect(() => setDraft(null), [key]);

  const save = () => {
    const text = formatNote({ ...note, about: draft!.about, usedFor: draft!.usedFor || undefined });
    updateConfig((c) => {
      const docs = { ...c.docs };
      if (text && text !== file.description?.trim()) docs[key] = text;
      else delete docs[key];
      return { ...c, docs };
    });
    setDraft(null);
  };

  if (draft) {
    return (
      <form className="note" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <label>What it contains<textarea autoFocus rows={3} value={draft.about} onChange={(e) => setDraft({ ...draft, about: e.target.value })} /></label>
        <label>What it was used for<textarea rows={2} value={draft.usedFor} onChange={(e) => setDraft({ ...draft, usedFor: e.target.value })} /></label>
        <div className="actions">
          <button>Save</button>
          <button type="button" className="ghost" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </form>
    );
  }
  return (
    <div className="note">
      {note?.about && <><h3>What it contains</h3><p>{note.about}</p></>}
      {note?.usedFor && <><h3>What it was used for</h3><p>{note.usedFor}</p></>}
      {(note?.chat || note?.original || note?.date) && (
        <p className="meta">
          {note.chat && <ChatLink chat={note.chat} />}
          {note.original && <a href={note.original} target="_blank" rel="noreferrer">Original ↗</a>}
          {note.date && <span>{note.date}</span>}
        </p>
      )}
      <button className="link small muted" onClick={() => setDraft({ about: note?.about ?? '', usedFor: note?.usedFor ?? '' })}>{note ? 'Edit description' : '+ Add a description'}</button>
    </div>
  );
}
