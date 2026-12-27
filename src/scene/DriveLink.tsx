import { useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import type { Project } from '../core/types';
import type { Theme } from '../themes';
import { driveHubs, pixelTexture } from './util';

/**
 * The connection between a project and its Google Drive folders. On the overview it is a small Drive node wired
 * to the project; with the project open, a hub with the folder's name that its files hang from.
 */
export function DriveLink({ project, theme, open, dimmed, hidden, onSelect }: { project: Project; theme: Theme; open: boolean; dimmed: boolean; hidden?: boolean; onSelect: (id: string) => void }) {
  const hubs = driveHubs(project);
  // The overview shows one node for all folders of a project; they are told apart once it is open.
  return hubs.slice(0, open ? undefined : 1).map((h) => {
    const files = (open ? [h.item] : hubs.map((x) => x.item)).reduce((n, m) => n + m.files.filter((f) => f.type === 'file').length, 0);
    return (
      <Hub
        key={h.item.key}
        at={open ? h.offset : [0, -1.7, 0]}
        theme={theme}
        dimmed={dimmed}
        hidden={hidden}
        label={open ? `Drive: ${h.item.name}` : `Drive · ${files}`}
        big={open}
        onClick={() => (open ? window.open(h.item.url, '_blank', 'noreferrer') : onSelect(project.id))}
      />
    );
  });
}

function Hub({ at, theme, dimmed, hidden, label, big, onClick }: { at: [number, number, number]; theme: Theme; dimmed: boolean; hidden?: boolean; label: string; big: boolean; onClick: () => void }) {
  const [hover, setHover] = useState(false);
  const line = useRef<any>(null);
  const color = theme.colors.drive;
  const size = (big ? 0.34 : 0.24) * (hover ? 1.3 : 1);
  const opacity = dimmed ? 0.15 : 1;
  useFrame((_, dt) => {
    if (line.current?.material && theme.effects.motion > 0) line.current.material.dashOffset += dt * 0.5 * theme.effects.motion;
  });
  return (
    <group>
      <Line ref={line} points={[[0, 0, 0], at]} color={color} lineWidth={big ? 3 : 2.2} dashed dashSize={0.22} gapSize={0.1} transparent opacity={0.9 * opacity} />
      <group
        position={at}
        onClick={(e) => hidden || (e.stopPropagation(), onClick())}
        onPointerOver={(e) => hidden || (e.stopPropagation(), setHover(true), (document.body.style.cursor = 'pointer'))}
        onPointerOut={() => (setHover(false), (document.body.style.cursor = ''))}
      >
        {/* A three-sided prism, like Drive's own triangle. */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          {theme.node === 'block' ? <boxGeometry args={[size * 1.6, size * 1.6, size * 1.6]} /> : <cylinderGeometry args={[size, size, size * 0.6, 3]} />}
          {theme.node === 'block' ? (
            <meshLambertMaterial map={pixelTexture(color, 'solid')} transparent opacity={opacity} />
          ) : (
            <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.7} wireframe={theme.node === 'wire'} transparent opacity={opacity} toneMapped={false} />
          )}
        </mesh>
        <mesh visible={false}>
          <sphereGeometry args={[0.5, 6, 6]} />
        </mesh>
        <Html center position={[0, -0.55, 0]} distanceFactor={big ? 11 : 22} style={{ pointerEvents: 'none' }} zIndexRange={big ? [12, 11] : [9, 0]}>
          <div className="drive-label" style={{ display: dimmed || hidden ? 'none' : undefined }}>{label}</div>
        </Html>
      </group>
    </group>
  );
}
