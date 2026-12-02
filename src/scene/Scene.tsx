import { useEffect, useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { CameraControls, Html } from '@react-three/drei';
import { Bloom, EffectComposer } from '@react-three/postprocessing';
import type { Model } from '../core/types';
import type { Theme } from '../themes';
import type { Changes } from '../core/diff';
import type { View } from './view';
import { Background, Island } from './Environment';
import { ProjectNode } from './ProjectNode';
import { Edges } from './Edges';
import { FileNodes } from './FileNodes';
import { add3, fileNodes } from './util';

interface Props {
  model: Model;
  theme: Theme;
  view: View;
  changes: Changes;
  highlightIds: Set<string> | null;
  onSelectProject: (id: string) => void;
  onSelectFile: (projectId: string, fileKey: string) => void;
  onBack: () => void;
}

export function Scene(props: Props) {
  const { theme } = props;
  return (
    <Canvas camera={{ position: [0, 24, 36], fov: 50, near: 0.1, far: 400 }} dpr={[1, 2]}>
      <SceneContent {...props} />
      {theme.effects.bloom > 0 && (
        <EffectComposer>
          <Bloom intensity={theme.effects.bloom} luminanceThreshold={0.25} luminanceSmoothing={0.4} mipmapBlur />
        </EffectComposer>
      )}
    </Canvas>
  );
}

function SceneContent({ model, theme, view, changes, highlightIds, onSelectProject, onSelectFile, onBack }: Props) {
  const controls = useRef<CameraControls>(null);
  const projectId = view.level === 'overview' ? undefined : view.id;
  const project = projectId ? model.byId.get(projectId) : undefined;
  const nodes = useMemo(() => (project ? fileNodes(project) : []), [project]);
  const regionColor = useMemo(() => new Map(model.regions.flatMap((r) => r.projectIds.map((id) => [id, r.color] as const))), [model]);
  const added = useMemo(() => new Set(changes.added), [changes]);

  // Fly the camera whenever the view changes.
  useEffect(() => {
    const c = controls.current;
    if (!c) return;
    if (!project) {
      c.setLookAt(0, 24, 36, 0, 0, 0, true);
      return;
    }
    const p = project.position;
    const out = Math.hypot(p[0], p[2]) || 1;
    const dir = [p[0] / out, 0, p[2] / out];
    // Stand between the island and the project, looking outward: the island stays behind the camera.
    const cam: [number, number, number] = [p[0] - dir[0] * 9, p[1] + 6, p[2] - dir[2] * 9];
    if (view.level === 'file') {
      const node = nodes.find((n) => n.key === view.fileKey);
      if (node) {
        const f = add3(p, node.offset);
        const t = 0.45;
        c.setLookAt(cam[0] + (f[0] - cam[0]) * t, cam[1] + (f[1] - cam[1]) * t, cam[2] + (f[2] - cam[2]) * t, f[0], f[1], f[2], true);
        return;
      }
    }
    c.setLookAt(cam[0], cam[1], cam[2], p[0], p[1], p[2], true);
  }, [view, project, nodes]);

  return (
    <>
      <Background theme={theme} />
      <CameraControls ref={controls} makeDefault minDistance={2} maxDistance={140} smoothTime={0.6} />
      <Island theme={theme} onClick={onBack} />
      {model.regions.map((r) => (
        <Html key={r.name} position={r.center} center distanceFactor={40} style={{ pointerEvents: 'none' }} zIndexRange={[5, 0]}>
          <div className="region-label" style={{ color: r.color, display: view.level === 'overview' ? undefined : 'none' }}>{r.name}</div>
        </Html>
      ))}
      <Edges model={model} theme={theme} focusId={projectId} />
      {model.projects.map((p) => (
        <ProjectNode
          key={p.id}
          project={p}
          theme={theme}
          regionColor={regionColor.get(p.id) ?? theme.colors.unknown}
          selected={p.id === projectId}
          dimmed={(!!projectId && p.id !== projectId) || (!!highlightIds && !highlightIds.has(p.id))}
          isNew={added.has(p.id)}
          delta={changes.progress.get(p.id)}
          showLabel={view.level === 'overview'}
          onSelect={onSelectProject}
        />
      ))}
      {project && (
        <FileNodes
          project={project}
          nodes={nodes}
          theme={theme}
          selectedKey={view.level === 'file' ? view.fileKey : undefined}
          onSelect={(k) => onSelectFile(project.id, k)}
        />
      )}
    </>
  );
}
