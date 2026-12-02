import { useState, type ReactNode } from 'react';
import type { Changes } from '../core/diff';
import type { Model, Snapshot } from '../core/types';
import { parseDriveFolderId, type Settings } from '../sources/settings';
import { timeAgo } from './format';

export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="panel modal" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          {onClose && <button className="link" onClick={onClose} aria-label="Close">✕</button>}
        </header>
        {children}
      </div>
    </div>
  );
}

export function SettingsDialog({ settings, onSave, onDemo, onClose }: { settings: Settings; onSave: (s: Settings) => void; onDemo: () => void; onClose?: () => void }) {
  const [s, setS] = useState(settings);
  const field = (key: keyof Settings, label: string, hint: ReactNode, type = 'text') => (
    <label className="field">
      <span>{label}</span>
      <input type={type} value={s[key]} onChange={(e) => setS({ ...s, [key]: e.target.value })} autoComplete="off" spellCheck={false} />
      <small className="muted">{hint}</small>
    </label>
  );
  return (
    <Modal title="Settings" onClose={onClose}>
      <p className="muted small">Everything here is stored only in this browser. See SETUP.md in the repo for step-by-step instructions.</p>
      {field('githubToken', 'GitHub token', 'Fine-grained (personal repos) or classic with repo scope (to include org repos). See SETUP.md.', 'password')}
      {field('dataRepo', 'Data repo', <>Private repo that stores snapshots, e.g. <code>you/brainmap-data</code>.</>)}
      {field('googleClientId', 'Google OAuth client ID', 'Web client ID from your Google Cloud project (ends in .apps.googleusercontent.com).')}
      {field('driveRoot', 'Drive root folder', <>Folder URL or ID. Each direct subfolder becomes a project{s.driveRoot ? <> — id <code>{parseDriveFolderId(s.driveRoot)}</code></> : null}.</>)}
      <div className="actions">
        <button onClick={() => onSave({ ...s, dataRepo: s.dataRepo.trim().replace(/^https:\/\/github.com\//, ''), githubToken: s.githubToken.trim() })} disabled={!s.githubToken || !s.dataRepo}>
          Save
        </button>
        <button className="ghost" onClick={onDemo}>Explore demo data</button>
        {settings.githubToken && <button className="ghost danger" onClick={() => onSave({ ...s, githubToken: '' })}>Forget GitHub token</button>}
      </div>
    </Modal>
  );
}

export function SyncDialog({ log, running, error, onClose }: { log: string[]; running: boolean; error?: string; onClose: () => void }) {
  return (
    <Modal title={running ? 'Syncing…' : error ? 'Sync failed' : 'Sync complete'} onClose={running ? undefined : onClose}>
      <pre className="log">{log.join('\n')}</pre>
      {error && <p className="warn">{error}</p>}
      {!running && <div className="actions"><button onClick={onClose}>Close</button></div>}
    </Modal>
  );
}

export function ChangesDialog({ changes, model, previous, onPick, onClose }: { changes: Changes; model: Model; previous: Snapshot | null; onPick: (id: string) => void; onClose: () => void }) {
  const name = (id: string) => model.byId.get(id)?.name ?? id;
  const empty = !changes.added.length && !changes.removed.length && !changes.progress.size && !changes.active.length;
  return (
    <Modal title="Changes since last sync" onClose={onClose}>
      {previous ? <p className="muted small">Compared with the snapshot from {timeAgo(previous.takenAt)}.</p> : <p className="muted">This is your first snapshot — nothing to compare yet.</p>}
      {previous && empty && <p className="muted">No changes.</p>}
      {changes.added.length > 0 && <Group title="New projects">{changes.added.map((id) => <Item key={id} onClick={() => onPick(id)}>{name(id)}</Item>)}</Group>}
      {changes.progress.size > 0 && (
        <Group title="Progress">
          {[...changes.progress].sort((a, b) => b[1] - a[1]).map(([id, d]) => (
            <Item key={id} onClick={() => onPick(id)}>{name(id)} <b className={d > 0 ? 'up' : 'down'}>{d > 0 ? '+' : ''}{Math.round(d * 100)}%</b></Item>
          ))}
        </Group>
      )}
      {changes.active.length > 0 && <Group title="Worked on">{changes.active.map((id) => <Item key={id} onClick={() => onPick(id)}>{name(id)}</Item>)}</Group>}
      {changes.removed.length > 0 && <Group title="Gone">{changes.removed.map((n) => <li key={n} className="muted">{n}</li>)}</Group>}
    </Modal>
  );
}

export function SuggestionsDialog({ model, onDecide, onClose }: { model: Model; onDecide: (a: string, b: string, approve: boolean) => void; onClose: () => void }) {
  return (
    <Modal title="Suggested links" onClose={onClose}>
      <p className="muted small">GitHub repos and Drive folders with similar names. Linking merges them into one project.</p>
      {model.suggestions.length === 0 && <p className="muted">No suggestions.</p>}
      {model.suggestions.map((s) => (
        <div key={s.a + s.b} className="suggestion">
          <span><span className="src github">GitHub</span> {s.aName} ↔ <span className="src drive">Drive</span> {s.bName}</span>
          <span className="muted small">{Math.round(s.score * 100)}%</span>
          <button onClick={() => onDecide(s.a, s.b, true)}>Link</button>
          <button className="ghost" onClick={() => onDecide(s.a, s.b, false)}>Not related</button>
        </div>
      ))}
    </Modal>
  );
}

export function WarningsDialog({ warnings, onClose }: { warnings: string[]; onClose: () => void }) {
  return (
    <Modal title="Sync warnings" onClose={onClose}>
      <ul className="warnings">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
    </Modal>
  );
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h3>{title}</h3>
    <ul className="plain">{children}</ul>
  </section>
);
const Item = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => (
  <li><button className="link" onClick={onClick}>{children}</button></li>
);
