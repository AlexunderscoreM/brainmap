import { useEffect, useState } from 'react';
import type { FileEntry, SourceItem } from '../core/types';
import { encodePath, gh } from '../sources/github';
import { getDriveText, getDriveToken, hasDriveToken } from '../sources/drive';
import type { Settings } from '../sources/settings';

const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;
const BINARY = /\.(zip|gz|tar|exe|dll|so|bin|pdf|mp[34]|mov|wav|ogg|ttf|otf|woff2?|unity|asset|prefab|fbx|blend|psd)$/i;
const MAX_BYTES = 400_000;

type State = { kind: 'idle' | 'loading' | 'needs-signin' | 'none' } | { kind: 'text'; text: string } | { kind: 'image'; url: string } | { kind: 'error'; message: string };

/** Live preview fetched on click (snapshots store metadata only). */
export function Preview({ item, file, settings, demo }: { item: SourceItem; file: FileEntry; settings: Settings; demo: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  const load = async (allowPopup: boolean) => {
    if (demo) return setState({ kind: 'none' });
    if (file.type === 'dir') return setState({ kind: 'none' });
    if ((file.size ?? 0) > MAX_BYTES) return setState({ kind: 'error', message: 'File is too large to preview.' });
    setState({ kind: 'loading' });
    try {
      if (item.source === 'github') {
        if (BINARY.test(file.name)) return setState({ kind: 'none' });
        const res = await gh(settings.githubToken, `/repos/${item.fullName}/contents/${encodePath(file.path)}?ref=${encodeURIComponent(item.defaultBranch ?? '')}`, { raw: true });
        if (!res.ok) return setState({ kind: 'error', message: 'File no longer exists on the default branch.' });
        if (IMG.test(file.name)) return setState({ kind: 'image', url: URL.createObjectURL(await res.blob()) });
        return setState({ kind: 'text', text: await res.text() });
      }
      if (!hasDriveToken() && !allowPopup) return setState({ kind: 'needs-signin' });
      const token = await getDriveToken(settings.googleClientId);
      if (file.mimeType?.startsWith('image/')) {
        const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
        return setState(res.ok ? { kind: 'image', url: URL.createObjectURL(await res.blob()) } : { kind: 'error', message: `Drive ${res.status}` });
      }
      const text = await getDriveText(token, file);
      setState(text === null ? { kind: 'none' } : { kind: 'text', text });
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message });
    }
  };

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key, file.id]);

  useEffect(() => () => {
    if (state.kind === 'image') URL.revokeObjectURL(state.url);
  }, [state]);

  return (
    <div className="preview">
      {state.kind === 'loading' && <p className="muted">Loading preview…</p>}
      {state.kind === 'needs-signin' && <button onClick={() => load(true)}>Sign in to Google to preview</button>}
      {state.kind === 'none' && <p className="muted">{demo ? 'Previews are not available for demo data.' : 'No preview for this kind of file.'}</p>}
      {state.kind === 'error' && <p className="warn">{state.message}</p>}
      {state.kind === 'image' && <img src={state.url} alt={file.name} />}
      {state.kind === 'text' && <pre>{state.text.length > 60_000 ? state.text.slice(0, 60_000) + '\n…' : state.text}</pre>}
    </div>
  );
}
