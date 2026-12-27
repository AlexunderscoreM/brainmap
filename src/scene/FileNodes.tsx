import { useState } from 'react';
import { Html, Line } from '@react-three/drei';
import type { Project } from '../core/types';
import type { Theme } from '../themes';
import { DriveLink } from './DriveLink';
import { add3, pixelTexture, type FileNode } from './util';

interface Props {
  project: Project;
  nodes: FileNode[];
  theme: Theme;
  selectedKey?: string;
  onSelect: (key: string) => void;
}

/** Files and folders orbiting an opened project. GitHub vs Drive differ in colour; folders are larger. */
export function FileNodes({ project, nodes, theme, selectedKey, onSelect }: Props) {
  return (
    <group position={project.position}>
      <DriveLink project={project} theme={theme} open dimmed={false} onSelect={onSelect} />
      {nodes.map((n) => (
        <FileDot key={n.key} node={n} theme={theme} selected={n.key === selectedKey} onSelect={onSelect} />
      ))}
    </group>
  );
}

function FileDot({ node, theme, selected, onSelect }: { node: FileNode; theme: Theme; selected: boolean; onSelect: (k: string) => void }) {
  const [hover, setHover] = useState(false);
  const color = node.source === 'github' ? theme.colors.github : theme.colors.drive;
  const isDir = node.entry.type === 'dir';
  const size = (isDir ? 0.26 : 0.17) * (node.depth === 2 ? 0.75 : 1) * (hover || selected ? 1.5 : 1);
  const from = node.parentOffset ?? [0, 0, 0];
  return (
    <group>
      <Line points={[from, node.offset]} color={color} lineWidth={1} transparent opacity={0.25} />
      <group
        position={node.offset}
        onClick={(e) => (e.stopPropagation(), onSelect(node.key))}
        onPointerOver={(e) => (e.stopPropagation(), setHover(true), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (setHover(false), (document.body.style.cursor = ''))}
      >
        <mesh>
          {theme.node === 'block' ? (
            <boxGeometry args={[size * 1.6, size * 1.6, size * 1.6]} />
          ) : isDir ? (
            <octahedronGeometry args={[size * 1.2, 0]} />
          ) : (
            <sphereGeometry args={[size, 16, 16]} />
          )}
          {theme.node === 'block' ? (
            <meshLambertMaterial map={pixelTexture(color, 'solid')} />
          ) : theme.node === 'wire' ? (
            <meshBasicMaterial color={selected ? theme.colors.highlight : color} wireframe />
          ) : (
            <meshStandardMaterial color={color} emissive={selected ? theme.colors.highlight : color} emissiveIntensity={selected ? 1.5 : 0.5} toneMapped={false} />
          )}
        </mesh>
        <mesh visible={false}>
          <sphereGeometry args={[0.4, 6, 6]} />
        </mesh>
        <Html center position={[0, 0.45, 0]} distanceFactor={12} style={{ pointerEvents: 'none' }} zIndexRange={[10, 0]}>
          <div className={`file-label${selected ? ' selected' : ''}`} style={{ display: hover || selected || node.depth === 1 ? undefined : 'none' }}>
            {node.entry.name}{isDir ? '/' : ''}
          </div>
        </Html>
      </group>
    </group>
  );
}

export const fileWorldPosition = (project: Project, node: FileNode) => add3(project.position, node.offset);
