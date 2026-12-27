import { useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import type { Project } from '../core/types';
import type { Theme } from '../themes';
import { DriveLink } from './DriveLink';
import { pixelTexture, progressColor } from './util';
import { seeded } from '../core/text';

interface Props {
  project: Project;
  theme: Theme;
  regionColor: string;
  selected: boolean;
  dimmed: boolean;
  isNew: boolean;
  delta?: number;
  showLabel: boolean;
  onSelect: (id: string) => void;
}

export function ProjectNode({ project, theme, regionColor, selected, dimmed, isNew, delta, showLabel, onSelect }: Props) {
  const group = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const v = project.progress.value;
  const phase = seeded(project.id) * Math.PI * 2;

  useFrame(({ clock }) => {
    if (!group.current) return;
    const t = clock.elapsedTime;
    group.current.position.y = project.position[1] + Math.sin(t * 0.6 + phase) * (selected ? 0 : 0.25) * theme.effects.motion;
    const target = hover || selected ? 1.25 : 1;
    group.current.scale.lerp(new THREE.Vector3(target, target, target), 0.15);
  });

  const handlers = {
    onClick: (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      onSelect(project.id);
    },
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setHover(true);
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      setHover(false);
      document.body.style.cursor = '';
    },
  };

  const opacity = (project.archived ? 0.35 : 1) * (dimmed ? 0.25 : 1);
  const pct = v === null ? '?' : `${Math.round(v * 100)}%`;

  return (
    <group ref={group} position={project.position}>
      <group {...handlers}>
        {theme.node === 'neuron' && <Neuron theme={theme} v={v} regionColor={regionColor} opacity={opacity} seed={project.id} />}
        {theme.node === 'planet' && <Planet theme={theme} v={v} regionColor={regionColor} opacity={opacity} seed={project.id} />}
        {theme.node === 'wire' && <Wire theme={theme} v={v} regionColor={regionColor} opacity={opacity} />}
        {theme.node === 'block' && <Blocks theme={theme} v={v} regionColor={regionColor} opacity={opacity} />}
        {/* generous invisible hit target */}
        <mesh visible={false}>
          <sphereGeometry args={[1.1, 8, 8]} />
        </mesh>
      </group>
      {/* An open project's hubs are drawn with its files (FileNodes), which this group's scale must not move.
          Hidden, not unmounted: see the label below. */}
      <group visible={!selected}>
        <DriveLink project={project} theme={theme} open={false} dimmed={dimmed} hidden={selected} onSelect={onSelect} />
      </group>
      {(isNew || selected) && <Halo color={selected ? theme.colors.highlight : theme.colors.progressHigh} />}
      {/* Always mounted (toggling drei <Html> mount/unmount races React 19's commit); visibility via CSS. */}
      <Html position={[0, theme.node === 'block' ? 3 : 1.5, 0]} center distanceFactor={selected ? 9 : 22} style={{ pointerEvents: 'none' }} zIndexRange={[10, 0]}>
        <div className={`node-label${selected ? ' selected' : ''}`} style={{ display: (showLabel || hover || selected) && !dimmed ? undefined : 'none' }}>
          <span className="node-name">{project.name}</span>
          <span className="node-pct">
            {pct}
            {delta ? <b className={delta > 0 ? 'up' : 'down'}> {delta > 0 ? '+' : ''}{Math.round(delta * 100)}%</b> : null}
            {isNew ? <b className="up"> new</b> : null}
          </span>
        </div>
      </Html>
    </group>
  );
}

interface StyleProps {
  theme: Theme;
  v: number | null;
  regionColor: string;
  opacity: number;
  seed?: string;
}

/** Progress arc: a torus that covers v * 360°. */
function ProgressRing({ v, color, radius, tube = 0.06, rotation = [Math.PI / 2, 0, 0] as [number, number, number], opacity = 1 }: { v: number | null; color: THREE.Color | string; radius: number; tube?: number; rotation?: [number, number, number]; opacity?: number }) {
  if (v === null || v <= 0) return null;
  return (
    <mesh rotation={rotation}>
      <torusGeometry args={[radius, tube, 8, 64, Math.PI * 2 * Math.min(1, v)]} />
      <meshBasicMaterial color={color} transparent opacity={opacity} toneMapped={false} />
    </mesh>
  );
}

function Neuron({ theme, v, regionColor, opacity, seed = '' }: StyleProps) {
  const col = progressColor(theme, v);
  const spikes = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const a = seeded(seed + i) * Math.PI * 2;
        const b = (seeded(seed + 'b' + i) - 0.5) * Math.PI;
        return new THREE.Euler(b, a, 0);
      }),
    [seed],
  );
  return (
    <group>
      <mesh>
        <icosahedronGeometry args={[0.55, 3]} />
        <meshStandardMaterial color={regionColor} emissive={col} emissiveIntensity={v === null ? 0.2 : 0.6 + v * 2.2} roughness={0.4} transparent opacity={opacity} toneMapped={false} />
      </mesh>
      {spikes.map((r, i) => (
        <mesh key={i} rotation={r}>
          <cylinderGeometry args={[0.015, 0.06, 2.1, 5]} />
          <meshBasicMaterial color={regionColor} transparent opacity={0.45 * opacity} />
        </mesh>
      ))}
      <ProgressRing v={v} color={col} radius={0.9} opacity={opacity} />
    </group>
  );
}

function Planet({ theme, v, regionColor, opacity, seed = '' }: StyleProps) {
  const col = progressColor(theme, v);
  const tilt = (seeded(seed) - 0.5) * 0.8;
  return (
    <group>
      <mesh>
        <sphereGeometry args={[0.6, 32, 32]} />
        <meshStandardMaterial color={regionColor} roughness={0.75} metalness={0.1} transparent opacity={opacity} />
      </mesh>
      <mesh rotation={[Math.PI / 2 + tilt, 0, 0]}>
        <torusGeometry args={[1.0, 0.015, 6, 64]} />
        <meshBasicMaterial color={theme.colors.unknown} transparent opacity={0.5 * opacity} />
      </mesh>
      <ProgressRing v={v} color={col} radius={1.0} tube={0.07} rotation={[Math.PI / 2 + tilt, 0, 0]} opacity={opacity} />
    </group>
  );
}

function Wire({ theme, v, regionColor, opacity }: StyleProps) {
  const edges = useMemo(() => new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.7, 1)), []);
  const col = progressColor(theme, v);
  return (
    <group>
      <lineSegments geometry={edges}>
        <lineBasicMaterial color={regionColor} transparent opacity={opacity} />
      </lineSegments>
      {v !== null && (
        <mesh scale={0.15 + 0.45 * v}>
          <icosahedronGeometry args={[0.7, 1]} />
          <meshBasicMaterial color={col} transparent opacity={0.35 * opacity} />
        </mesh>
      )}
      <ProgressRing v={v} color={col} radius={1.05} tube={0.025} opacity={opacity} />
    </group>
  );
}

const TOWER = 4;
function Blocks({ theme, v, regionColor, opacity }: StyleProps) {
  const filled = v === null ? 0 : Math.round(v * TOWER);
  const solid = pixelTexture(regionColor, 'solid');
  const glass = pixelTexture(theme.colors.progressHigh, 'glass');
  const unknown = pixelTexture(theme.colors.unknown, 'solid');
  return (
    <group position={[0, -0.9, 0]}>
      {v === null ? (
        <mesh position={[0, 0.3, 0]}>
          <boxGeometry args={[0.6, 0.6, 0.6]} />
          <meshLambertMaterial map={unknown} transparent opacity={opacity} />
        </mesh>
      ) : (
        Array.from({ length: TOWER }, (_, i) => (
          <mesh key={i} position={[0, i * 0.6 + 0.3, 0]}>
            <boxGeometry args={[0.6, 0.6, 0.6]} />
            {i < filled ? (
              <meshLambertMaterial map={solid} transparent opacity={opacity} />
            ) : (
              <meshLambertMaterial map={glass} transparent opacity={0.9 * opacity} depthWrite={false} />
            )}
          </mesh>
        ))
      )}
      {filled === TOWER && (
        <mesh position={[0, TOWER * 0.6 + 0.2, 0]}>
          <boxGeometry args={[0.25, 0.25, 0.25]} />
          <meshBasicMaterial color={theme.colors.highlight} />
        </mesh>
      )}
    </group>
  );
}

function Halo({ color }: { color: string }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    const s = 1.4 + Math.sin(clock.elapsedTime * 3) * 0.15;
    ref.current.scale.setScalar(s);
    ref.current.rotation.z = clock.elapsedTime * 0.5;
  });
  return (
    <mesh ref={ref} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[1, 0.03, 6, 48]} />
      <meshBasicMaterial color={color} transparent opacity={0.8} toneMapped={false} />
    </mesh>
  );
}
