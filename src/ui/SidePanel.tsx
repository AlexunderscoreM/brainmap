import { useMemo, useState } from 'react';
import type { Config, FileEntry, Model, Project, SourceItem } from '../core/types';
import type { Settings } from '../sources/settings';
import type { View } from '../scene/view';
import { getDriveToken, getFolder } from '../sources/drive';
import { parseDriveFolderId } from '../sources/settings';
import { DocsSection, NoteBox } from './Docs';
import { Preview } from './Preview';
import { timeAgo } from './format';

interface Props {
  model: Model;
  view: Exclude<View, { level: 'overview' }>;
  config: Config;
  settings: Settings;
  demo: boolean;
  updateConfig: (fn: (c: Config) => Config) => void;
  onSelectProject: (id: string) => void;
  onSelectFile: (projectId: string, fileKey: string) => void;
  onBack: () => void;
}

export function SidePanel(props: Props) {
  const project = props.model.byId.get(props.view.id);
  if (!project) return null;
  if (props.view.level === 'file') {
    const [memberKey, path] = splitFileKey(props.view.fileKey);
    const item = project.members.find((m) => m.key === memberKey);
    const file = item?.files.find((f) => f.path === path);
    if (item && file) return <FilePanel {...props} project={project} item={item} file={file} />;
  }
  return <ProjectPanel {...props} project={project} />;
}

export const splitFileKey = (k: string): [string, string] => {
  const i = k.indexOf('::');
  return [k.slice(0, i), k.slice(i + 2)];
};

function FilePanel({ project, item, file, config, updateConfig, settings, demo, onBack, onSelectFile }: Props & { project: Project; item: SourceItem; file: FileEntry }) {
  const children = file.type === 'dir' ? item.files.filter((f) => f.path.startsWith(file.path + '/') && !f.path.slice(file.path.length + 1).includes('/')) : [];
  return (
    <aside className="panel side">
      <button className="link back" onClick={onBack}>← {project.name}</button>
      <h2 className="file-title">{file.name}{file.type === 'dir' ? '/' : ''}</h2>
      <p className="muted mono">{item.source === 'github' ? item.fullName : 'Drive'} · {file.path}</p>
      <p className="meta">
        {file.size !== undefined && <span>{formatSize(file.size)}</span>}
        {file.modified && <span>edited {timeAgo(file.modified)}</span>}
        {file.mimeType && <span>{file.mimeType.replace('application/vnd.google-apps.', 'Google ')}</span>}
      </p>
      {file.type === 'file' && <NoteBox item={item} file={file} config={config} updateConfig={updateConfig} />}
      {file.url && (
        <a className="button" href={file.url} target="_blank" rel="noreferrer">
          Open in {item.source === 'github' ? 'GitHub' : 'Drive'} ↗
        </a>
      )}
      {file.type === 'dir' ? (
        <FileList files={children} onPick={(f) => onSelectFile(project.id, `${item.key}::${f.path}`)} />
      ) : (
        <Preview item={item} file={file} settings={settings} demo={demo} />
      )}
    </aside>
  );
}

const docCount = (m: SourceItem) => {
  const n = m.files.filter((f) => f.type === 'file').length;
  return `${n} file${n === 1 ? '' : 's'}`;
};

function ProjectPanel({ project, model, config, settings, demo, updateConfig, onSelectProject, onSelectFile, onBack }: Props & { project: Project }) {
  const [tagInput, setTagInput] = useState('');
  const [fileFilter, setFileFilter] = useState('');
  const memberKeys = project.members.map((m) => m.key);
  const ownTags = memberKeys.flatMap((k) => config.tags[k] ?? []);
  const manual = memberKeys.map((k) => config.progress[k]).find((v) => typeof v === 'number');
  const pct = project.progress.value;
  const suggestions = model.suggestions.filter((s) => memberKeys.includes(s.a) || memberKeys.includes(s.b));
  const connections = model.edges.filter((e) => e.a === project.id || e.b === project.id);
  const regionColor = model.regions.find((r) => r.name === project.region)?.color;

  const allFiles = useMemo(
    () => project.members.flatMap((m) => m.files.map((f) => ({ m, f }))).filter(({ f }) => !fileFilter || f.path.toLowerCase().includes(fileFilter.toLowerCase())),
    [project, fileFilter],
  );

  const setTags = (tags: string[]) =>
    updateConfig((c) => {
      const next = { ...c.tags };
      memberKeys.forEach((k) => delete next[k]);
      if (tags.length) next[project.id] = tags;
      return { ...c, tags: next };
    });
  const setProgress = (v: number | null) =>
    updateConfig((c) => {
      const next = { ...c.progress };
      memberKeys.forEach((k) => delete next[k]);
      if (v !== null) next[project.id] = v;
      return { ...c, progress: next };
    });
  const unlink = (key: string) =>
    updateConfig((c) => ({
      ...c,
      links: c.links.filter(([a, b]) => a !== key && b !== key),
      folders: c.folders.filter((f) => `drive:${f.id}` !== key),
      rejected: [...c.rejected, ...project.members.filter((m) => m.key !== key).map((m) => [m.key, key] as [string, string])],
    }));
  const decide = (a: string, b: string, approve: boolean) =>
    updateConfig((c) => (approve ? { ...c, links: [...c.links, [a, b]] } : { ...c, rejected: [...c.rejected, [a, b]] }));
  const disconnect = (other: string) =>
    updateConfig((c) => ({
      ...c,
      connections: c.connections.filter(([a, b]) => {
        const pa = model.itemToProject.get(a), pb = model.itemToProject.get(b);
        return !((pa === project.id && pb === other) || (pb === project.id && pa === other));
      }),
    }));

  return (
    <aside className="panel side">
      <button className="link back" onClick={onBack}>← All projects</button>
      <h2>{project.name}</h2>
      <p className="meta">
        <span className="chip" style={{ borderColor: regionColor, color: regionColor }}>{project.region}</span>
        <span>active {timeAgo(project.lastActivity)}</span>
        {project.archived && <span className="chip">archived</span>}
      </p>

      <section>
        <div className="progress">
          <div className="bar"><div style={{ width: `${(pct ?? 0) * 100}%` }} /></div>
          <strong>{pct === null ? '—' : `${Math.round(pct * 100)}%`}</strong>
        </div>
        <p className="muted small">from {project.progress.label}</p>
        <details>
          <summary className="small">Set progress manually</summary>
          <input type="range" min={0} max={100} value={Math.round((manual ?? pct ?? 0) * 100)} onChange={(e) => setProgress(Number(e.target.value) / 100)} />
          {manual !== undefined && <button className="link small" onClick={() => setProgress(null)}>Clear — use automatic</button>}
        </details>
      </section>

      <section>
        <h3>Sources</h3>
        {project.members.map((m) => (
          <div key={m.key} className="member">
            <span className={`src ${m.source}`}>{m.source === 'github' ? 'GitHub' : 'Drive'}</span>
            <a href={m.url} target="_blank" rel="noreferrer">{m.fullName ?? m.name} ↗</a>
            {m.source === 'drive' && !m.pending && <span className="muted small"> {docCount(m)}</span>}
            {project.members.length > 1 && <button className="link small" title="Split this source into its own project" onClick={() => unlink(m.key)}>unlink</button>}
            {m.description && <p className="muted small">{m.description}</p>}
            {m.pending && <p className="muted small">Tied. Press Sync to read what's in it.</p>}
          </div>
        ))}
        {suggestions.map((s) => {
          const other = memberKeys.includes(s.a) ? s.bName : s.aName;
          return (
            <div key={s.a + s.b} className="suggestion">
              Link with <b>{other}</b>?
              <button onClick={() => decide(s.a, s.b, true)}>Link</button>
              <button className="ghost" onClick={() => decide(s.a, s.b, false)}>No</button>
            </div>
          );
        })}
        <TieDrive project={project} model={model} settings={settings} demo={demo} updateConfig={updateConfig} />
      </section>

      <DocsSection key={project.id} project={project} config={config} settings={settings} demo={demo} onOpen={(k) => onSelectFile(project.id, k)} />

      <section>
        <h3>Tags</h3>
        <div className="tags">
          {ownTags.map((t) => (
            <span key={t} className="chip own">{t}<button onClick={() => setTags(ownTags.filter((x) => x !== t))}>×</button></span>
          ))}
          {project.tags.filter((t) => !ownTags.includes(t)).map((t) => <span key={t} className="chip">{t}</span>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); const t = tagInput.trim().toLowerCase(); if (t && !ownTags.includes(t)) setTags([...ownTags, t]); setTagInput(''); }}>
          <input placeholder="add tag (first tag = region)" value={tagInput} onChange={(e) => setTagInput(e.target.value)} />
        </form>
      </section>

      <section>
        <h3>Connections</h3>
        {connections.length === 0 && <p className="muted small">None.</p>}
        {connections.map((e) => {
          const other = e.a === project.id ? e.b : e.a;
          return (
            <div key={other} className="row">
              <button className="link" onClick={() => onSelectProject(other)}>{model.byId.get(other)?.name}</button>
              <span className="muted small">{e.kind === 'manual' ? 'yours' : 'referenced'}</span>
              {e.kind === 'manual' && <button className="link small" onClick={() => disconnect(other)}>remove</button>}
            </div>
          );
        })}
        <select value="" onChange={(e) => e.target.value && updateConfig((c) => ({ ...c, connections: [...c.connections, [project.id, e.target.value]] }))}>
          <option value="">Connect to…</option>
          {model.projects.filter((p) => p.id !== project.id && !connections.some((c) => c.a === p.id || c.b === p.id)).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </section>

      {project.members.some((m) => m.recentCommits?.length) && (
        <section>
          <h3>Recent commits</h3>
          {project.members.flatMap((m) => m.recentCommits ?? []).slice(0, 5).map((c) => (
            <div key={c.sha + c.message} className="commit"><code>{c.sha}</code> {c.message} <span className="muted small">{timeAgo(c.date)}</span></div>
          ))}
        </section>
      )}

      <section>
        <h3>Files</h3>
        <input placeholder="filter files…" value={fileFilter} onChange={(e) => setFileFilter(e.target.value)} />
        <ul className="files">
          {allFiles.slice(0, 300).map(({ m, f }) => (
            <li key={m.key + f.path} style={{ paddingLeft: `${(f.path.split('/').length - 1) * 12}px` }}>
              <button className="link" onClick={() => onSelectFile(project.id, `${m.key}::${f.path}`)}>
                <span className={`dot ${m.source}`} /> {f.name}{f.type === 'dir' ? '/' : ''}
              </button>
            </li>
          ))}
        </ul>
        {allFiles.length > 300 && <p className="muted small">…and {allFiles.length - 300} more (use the filter)</p>}
        {project.members.some((m) => m.filesTruncated) && <p className="muted small">Very large project: only the first files were captured.</p>}
      </section>
    </aside>
  );
}

/** Tie the project to a Drive folder: one that is already on the map, or any other one by its link. */
function TieDrive({ project, model, settings, demo, updateConfig }: Pick<Props, 'model' | 'settings' | 'demo' | 'updateConfig'> & { project: Project }) {
  const [link, setLink] = useState('');
  const others = model.projects.filter((p) => p.id !== project.id && p.members.every((m) => m.source === 'drive'));
  // A pair that was once split must not stay blocked.
  const allow = (rejected: Config['rejected'], key: string) => rejected.filter((r) => !(r.includes(key) && project.members.some((m) => r.includes(m.key))));

  const add = async () => {
    const id = parseDriveFolderId(link);
    if (!/^[\w-]{10,}$/.test(id)) return;
    let name = 'Drive folder';
    if (!demo && settings.googleClientId) {
      try {
        name = (await getFolder(await getDriveToken(settings.googleClientId), id)).name;
      } catch { /* the next sync brings the name */ }
    }
    updateConfig((c) => ({ ...c, rejected: allow(c.rejected, `drive:${id}`), folders: [...c.folders.filter((f) => f.id !== id), { id, name, to: project.id }] }));
    setLink('');
  };

  return (
    <details>
      <summary className="small">Tie a Google Drive folder</summary>
      {others.length > 0 && (
        <select value="" aria-label="Drive folder on the map" onChange={(e) => { const k = e.target.value; if (k) updateConfig((c) => ({ ...c, rejected: allow(c.rejected, k), links: [...c.links, [project.id, k]] })); }}>
          <option value="">One that's on the map…</option>
          {others.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      )}
      <form className="row" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input placeholder="or paste a folder link" aria-label="Drive folder link" value={link} onChange={(e) => setLink(e.target.value)} />
        <button disabled={!link.trim()}>Tie</button>
      </form>
    </details>
  );
}

function FileList({ files, onPick }: { files: FileEntry[]; onPick: (f: FileEntry) => void }) {
  return (
    <ul className="files">
      {files.map((f) => (
        <li key={f.path}><button className="link" onClick={() => onPick(f)}>{f.name}{f.type === 'dir' ? '/' : ''}</button></li>
      ))}
    </ul>
  );
}

function formatSize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}
