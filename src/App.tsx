import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Scene } from './scene/Scene';
import { overview, type View } from './scene/view';
import { fileNodes } from './scene/util';
import { SidePanel } from './ui/SidePanel';
import { ChangesDialog, SettingsDialog, SuggestionsDialog, SyncDialog, WarningsDialog } from './ui/Dialogs';
import { timeAgo } from './ui/format';
import { buildModel } from './core/model';
import { projectDocs } from './core/docs';
import { diffModels, noChanges } from './core/diff';
import { demoSnapshot } from './core/demo';
import { emptyConfig, type Config, type Snapshot } from './core/types';
import { getTheme, themes } from './themes';
import { isConfigured, loadSettings, saveSettings, type Settings } from './sources/settings';
import { getSha, loadData, writeJson } from './sources/dataRepo';
import { runSync } from './sources/sync';

type Dialog = null | 'settings' | 'sync' | 'changes' | 'suggestions' | 'warnings';

export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [previous, setPrevious] = useState<Snapshot | null>(null);
  const [config, setConfig] = useState<Config>(emptyConfig);
  const [demo, setDemo] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [view, setView] = useState<View>(overview);
  const [dialog, setDialog] = useState<Dialog>(isConfigured(loadSettings()) ? null : 'settings');
  const [syncLog, setSyncLog] = useState<string[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string>();
  const [query, setQuery] = useState('');
  const [saveState, setSaveState] = useState<'' | 'saving' | 'saved' | 'error'>('');
  const searchRef = useRef<HTMLInputElement>(null);

  const theme = getTheme(settings.theme);

  // Theme -> CSS variables for the 2D interface.
  useEffect(() => {
    const r = document.documentElement.style;
    Object.entries(theme.ui).forEach(([k, v]) => r.setProperty(`--${k}`, v));
    r.setProperty('--github', theme.colors.github);
    r.setProperty('--drive', theme.colors.drive);
    r.setProperty('--hi', theme.colors.progressHigh);
    document.documentElement.dataset.theme = theme.id;
  }, [theme]);

  // Load the latest snapshot + your config from the data repo.
  const load = useCallback(async (s: Settings) => {
    if (!isConfigured(s)) return;
    setLoading(true);
    setLoadError('');
    try {
      const data = await loadData(s.githubToken, s.dataRepo);
      setSnapshot(data.snapshot);
      setPrevious(data.previous);
      setConfig(data.config);
      setDemo(false);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load(settings);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const model = useMemo(() => (snapshot ? buildModel(snapshot, config, theme.colors.regions) : null), [snapshot, config, theme]);
  const prevModel = useMemo(() => (previous ? buildModel(previous, config, theme.colors.regions) : null), [previous, config, theme]);
  const changes = useMemo(() => (model && prevModel ? diffModels(prevModel, model) : noChanges()), [model, prevModel]);
  const changeCount = changes.added.length + changes.removed.length + changes.progress.size;

  // Persist config edits to the data repo (debounced; skipped in demo mode).
  const saveTimer = useRef<number>(undefined);
  const updateConfig = useCallback(
    (fn: (c: Config) => Config) => {
      setConfig((c) => {
        const next = fn(c);
        if (!demo) {
          window.clearTimeout(saveTimer.current);
          setSaveState('saving');
          saveTimer.current = window.setTimeout(async () => {
            try {
              const sha = await getSha(settings.githubToken, settings.dataRepo, 'config.json');
              await writeJson(settings.githubToken, settings.dataRepo, 'config.json', next, sha, 'Update config from Brainmap');
              setSaveState('saved');
            } catch {
              setSaveState('error');
            }
          }, 1000);
        }
        return next;
      });
    },
    [demo, settings],
  );

  const sync = async () => {
    if (!isConfigured(settings)) return setDialog('settings');
    setDialog('sync');
    setSyncing(true);
    setSyncError(undefined);
    setSyncLog([]);
    try {
      const snap = await runSync(settings, config, (m) => setSyncLog((l) => [...l, m]));
      setPrevious(demo ? null : snapshot);
      setSnapshot(snap);
      setDemo(false);
    } catch (e) {
      setSyncError((e as Error).message);
    } finally {
      setSyncing(false);
    }
  };

  const startDemo = () => {
    const now = new Date();
    // Fake "last week" snapshot: same items, minus one new repo, a few with older activity/progress.
    const prev = demoSnapshot(now);
    prev.takenAt = new Date(now.getTime() - 7 * 86400000).toISOString();
    prev.items = prev.items.filter((i) => i.name !== 'dotfiles');
    const weekAgo = (iso: string) => new Date(Math.min(Date.parse(iso), Date.parse(prev.takenAt) - 86400000)).toISOString();
    for (const name of ['brainmap', 'pixel-dungeon-game', 'Brainmap', 'Pixel Dungeon Game']) {
      const it = prev.items.find((i) => i.name === name)!;
      it.lastActivity = weekAgo(it.lastActivity);
    }
    prev.items.find((i) => i.name === 'brainmap')!.checklist = { done: 4, total: 24, from: ['TODO.md'] };
    setPrevious(prev);
    setSnapshot(demoSnapshot(now));
    setConfig(emptyConfig());
    setDemo(true);
    setView(overview);
    setDialog(null);
  };

  const saveSettingsAndLoad = (s: Settings) => {
    saveSettings(s);
    setSettings(s);
    setDialog(null);
    load(s);
  };

  // ---------- navigation ----------
  const ordered = useMemo(
    () => (model ? [...model.projects].sort((a, b) => Math.atan2(a.position[2], a.position[0]) - Math.atan2(b.position[2], b.position[0])) : []),
    [model],
  );
  const selectProject = useCallback((id: string) => setView({ level: 'project', id }), []);
  const selectFile = useCallback((id: string, fileKey: string) => setView({ level: 'file', id, fileKey }), []);
  const back = useCallback(() => setView((v) => (v.level === 'file' ? { level: 'project', id: v.id } : overview)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === 'Escape') {
        if (typing) return (e.target as HTMLElement).blur();
        if (dialog && !syncing) return setDialog(null);
        return back();
      }
      if (typing || dialog || !model) return;
      if (e.key === '/') {
        e.preventDefault();
        return searchRef.current?.focus();
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const cur = view.level === 'overview' ? -1 : ordered.findIndex((p) => p.id === view.id);
        const step = e.key === 'ArrowRight' ? 1 : -1;
        const next = cur === -1 ? (step > 0 ? 0 : ordered.length - 1) : (cur + step + ordered.length) % ordered.length;
        selectProject(ordered[next].id);
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && view.level !== 'overview') {
        e.preventDefault();
        const p = model.byId.get(view.id);
        if (!p) return;
        const nodes = fileNodes(p);
        if (!nodes.length) return;
        const cur = view.level === 'file' ? nodes.findIndex((n) => n.key === view.fileKey) : -1;
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const next = cur === -1 ? (step > 0 ? 0 : nodes.length - 1) : (cur + step + nodes.length) % nodes.length;
        selectFile(p.id, nodes[next].key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [model, ordered, view, dialog, syncing, back, selectProject, selectFile]);

  // ---------- search ----------
  const results = useMemo(() => {
    if (!model || !query.trim()) return [];
    const q = query.toLowerCase();
    return model.projects
      .filter((p) => p.name.toLowerCase().includes(q) || p.tags.some((t) => t.includes(q)) || p.region.toLowerCase().includes(q) || p.members.some((m) => m.name.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [model, query]);
  // Documents by name, content or use: open right at the file.
  const docResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!model || q.length < 2) return [];
    return model.projects
      .flatMap((p) => projectDocs(p, config).map((d) => ({ p, d })))
      .filter(({ d }) => (d.note || d.item.source === 'drive') && [d.file.name, d.note?.about, d.note?.usedFor].some((t) => t?.toLowerCase().includes(q)))
      .slice(0, 6);
  }, [model, config, query]);
  const highlightIds = useMemo(
    () => (query.trim() && (results.length || docResults.length) ? new Set([...results.map((r) => r.id), ...docResults.map((r) => r.p.id)]) : null),
    [query, results, docResults],
  );
  const pickResult = (id: string, fileKey?: string) => {
    if (fileKey) selectFile(id, fileKey);
    else selectProject(id);
    setQuery('');
    searchRef.current?.blur();
  };

  const setTheme = (id: string) => {
    const s = { ...settings, theme: id };
    setSettings(s);
    saveSettings(s);
  };

  return (
    <div className="app">
      {model ? (
        <Scene model={model} theme={theme} view={view} changes={changes} highlightIds={highlightIds} onSelectProject={selectProject} onSelectFile={selectFile} onBack={back} />
      ) : (
        <div className="empty">
          {loading ? <p>Loading snapshot…</p> : loadError ? <p className="warn">{loadError}</p> : isConfigured(settings) ? (
            <>
              <h1>No snapshot yet</h1>
              <p className="muted">Press <b>Sync</b> to capture your GitHub repos and Drive folders.</p>
              <button onClick={sync}>Sync now</button>
            </>
          ) : (
            <h1>Brainmap</h1>
          )}
        </div>
      )}

      <header className="topbar panel">
        <strong className="logo">◉ Brainmap</strong>
        {demo && <span className="chip">demo data</span>}
        <div className="search">
          <input
            ref={searchRef}
            placeholder="Search projects, documents, tags…  ( / )"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (results[0] ? pickResult(results[0].id) : docResults[0] && pickResult(docResults[0].p.id, docResults[0].d.key))}
          />
          {results.length + docResults.length > 0 && (
            <ul className="results panel">
              {results.map((r) => (
                <li key={r.id}><button className="link" onMouseDown={(e) => (e.preventDefault(), pickResult(r.id))}>{r.name} <span className="muted small">{r.region}</span></button></li>
              ))}
              {docResults.map(({ p, d }) => (
                <li key={d.key}><button className="link" onMouseDown={(e) => (e.preventDefault(), pickResult(p.id, d.key))}>📄 {d.file.name} <span className="muted small">{p.name}</span></button></li>
              ))}
            </ul>
          )}
        </div>
        <select value={theme.id} onChange={(e) => setTheme(e.target.value)} aria-label="Theme">
          {themes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        {model && model.suggestions.length > 0 && <button className="ghost" onClick={() => setDialog('suggestions')}>Links <span className="badge">{model.suggestions.length}</span></button>}
        {model && <button className="ghost" onClick={() => setDialog('changes')}>Changes {changeCount > 0 && <span className="badge">{changeCount}</span>}</button>}
        <button onClick={sync} disabled={syncing}>{syncing ? 'Syncing…' : '⟳ Sync'}</button>
        <button className="ghost" onClick={() => setDialog('settings')} aria-label="Settings">⚙</button>
      </header>

      {model && view.level !== 'overview' && (
        <SidePanel model={model} view={view} config={config} settings={settings} demo={demo} updateConfig={updateConfig} onSelectProject={selectProject} onSelectFile={selectFile} onBack={back} />
      )}

      {snapshot && (
        <footer className="statusbar">
          <span>Snapshot {timeAgo(snapshot.takenAt)}</span>
          <span>{model?.projects.length} projects · {snapshot.items.filter((i) => i.source === 'github').length} repos · {snapshot.items.filter((i) => i.source === 'drive').length} <span className="legend">Drive folders</span></span>
          {snapshot.warnings.length > 0 && <button className="link warn" onClick={() => setDialog('warnings')}>{snapshot.warnings.length} warnings</button>}
          {saveState === 'saving' && <span>saving…</span>}
          {saveState === 'error' && <span className="warn">couldn't save your changes</span>}
          <span className="hint">drag to orbit · scroll to zoom · ←/→ projects · ↑/↓ files · Esc back</span>
        </footer>
      )}

      {dialog === 'settings' && <SettingsDialog settings={settings} onSave={saveSettingsAndLoad} onDemo={startDemo} onClose={isConfigured(settings) || snapshot ? () => setDialog(null) : undefined} />}
      {dialog === 'sync' && <SyncDialog log={syncLog} running={syncing} error={syncError} onClose={() => setDialog(null)} />}
      {dialog === 'changes' && model && <ChangesDialog changes={changes} model={model} previous={previous} onPick={(id) => (setDialog(null), selectProject(id))} onClose={() => setDialog(null)} />}
      {dialog === 'suggestions' && model && (
        <SuggestionsDialog model={model} onDecide={(a, b, ok) => updateConfig((c) => (ok ? { ...c, links: [...c.links, [a, b]] } : { ...c, rejected: [...c.rejected, [a, b]] }))} onClose={() => setDialog(null)} />
      )}
      {dialog === 'warnings' && snapshot && <WarningsDialog warnings={snapshot.warnings} onClose={() => setDialog(null)} />}
    </div>
  );
}
