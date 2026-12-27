import { useEffect, useState } from 'react';
import type { FileEntry, SourceItem } from '../core/types';
import { encodePath, gh } from '../sources/github';
import { getDriveBlob, getDriveText, getDriveToken, hasDriveToken } from '../sources/drive';
import type { Settings } from '../sources/settings';

const IMG = /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i;
const FRAME = /\.(pdf|html?)$/i;
const AV = /\.(mp4|mov|webm|m4v|mp3|wav|m4a|ogg|aac|flac)$/i;
const BINARY = /\.(zip|gz|tar|exe|dll|so|bin|pdf|mp[34]|mov|wav|ogg|ttf|otf|woff2?|unity|asset|prefab|fbx|blend|psd)$/i;
const MAX_BYTES = 400_000;
const MAX_MEDIA_BYTES = 80_000_000;

type State = { kind: 'idle' | 'loading' | 'needs-signin' | 'none' } | { kind: 'text'; text: string } | { kind: 'image' | 'video' | 'audio' | 'pdf'; url: string } | { kind: 'page'; html: string } | { kind: 'error'; message: string };

/** Live preview fetched on click (snapshots store metadata only). */
export function Preview({ item, file, settings, demo }: { item: SourceItem; file: FileEntry; settings: Settings; demo: boolean }) {
  const [state, setState] = useState<State>({ kind: 'idle' });

  const load = async (allowPopup: boolean) => {
    if (demo) return setState({ kind: 'none' });
    if (file.type === 'dir') return setState({ kind: 'none' });
    const mt = file.mimeType ?? '';
    const big = IMG.test(file.name) || AV.test(file.name) || FRAME.test(file.name) || /^(image|video|audio)\//.test(mt) || mt === 'application/pdf';
    if ((file.size ?? 0) > (big ? MAX_MEDIA_BYTES : MAX_BYTES)) return setState({ kind: 'error', message: 'File is too large to preview.' });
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
      const kind = mt === 'application/pdf' ? 'pdf' : (['image', 'video', 'audio'] as const).find((k) => mt.startsWith(`${k}/`));
      if (kind) return setState({ kind, url: URL.createObjectURL(await getDriveBlob(token, file.id)) });
      if (mt === 'text/html') return setState({ kind: 'page', html: await (await getDriveBlob(token, file.id)).text() });
      const text = await getDriveText(token, file);
      setState(text === null ? { kind: 'none' } : { kind: 'text', text });
    } catch (e) {
      setState({ kind: 'error', message: (e as Error).message });
    }
  };

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key, file.id, demo]);

  useEffect(() => () => {
    if ('url' in state) URL.revokeObjectURL(state.url);
  }, [state]);

  return (
    <div className="preview">
      {state.kind === 'loading' && <p className="muted">Loading preview…</p>}
      {state.kind === 'needs-signin' && <button onClick={() => load(true)}>Sign in to Google to preview</button>}
      {state.kind === 'none' && <p className="muted">{demo ? 'Previews are not available for demo data.' : 'No preview for this kind of file.'}</p>}
      {state.kind === 'error' && <p className="warn">{state.message}</p>}
      {state.kind === 'image' && <img src={state.url} alt={file.name} />}
      {state.kind === 'video' && <video src={state.url} controls playsInline />}
      {state.kind === 'audio' && <audio src={state.url} controls />}
      {state.kind === 'pdf' && <iframe src={state.url} title={file.name} />}
      {/* No same-origin: a saved page can run its own scripts but can't reach this app or its tokens. */}
      {state.kind === 'page' && <iframe srcDoc={state.html} sandbox="allow-scripts" title={file.name} />}
      {state.kind === 'text' && <pre>{state.text.length > 60_000 ? state.text.slice(0, 60_000) + '\n…' : state.text}</pre>}
    </div>
  );
}
