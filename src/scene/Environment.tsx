import { useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Grid, MeshDistortMaterial, Sparkles, Stars } from '@react-three/drei';
import * as THREE from 'three';
import type { Theme } from '../themes';
import { ISLAND_RADIUS } from '../core/layout';
import { pixelTexture } from './util';
import { seeded } from '../core/text';

export function Background({ theme }: { theme: Theme }) {
  const { bg, bg2 } = theme.colors;
  return (
    <>
      <color attach="background" args={[bg]} />
      {theme.effects.fog && <fog attach="fog" args={[theme.background === 'sky' ? bg2 : bg, 45, 120]} />}
      <ambientLight intensity={theme.effects.ambient} />
      <directionalLight position={[20, 30, 10]} intensity={theme.effects.key} />
      {theme.background === 'nebula' && (
        <>
          <Stars radius={90} depth={40} count={2500} factor={3} fade speed={0.4} />
          <Sparkles count={120} scale={60} size={3} speed={0.2} color={theme.colors.regions[0]} opacity={0.4} />
          <GradientDome top={bg2} bottom={bg} />
        </>
      )}
      {theme.background === 'stars' && <Stars radius={100} depth={60} count={7000} factor={4} saturation={0.3} fade speed={0.3} />}
      {theme.background === 'sky' && (
        <>
          <GradientDome top={bg} bottom={bg2} />
          <Clouds />
        </>
      )}
      {theme.background === 'grid' && (
        <>
          <Grid position={[0, -10, 0]} args={[200, 200]} cellSize={1} cellThickness={0.5} sectionSize={5} sectionThickness={1} cellColor={bg2} sectionColor={theme.colors.edge} fadeDistance={110} infiniteGrid />
          <GradientDome top={bg2} bottom={bg} />
        </>
      )}
    </>
  );
}

function GradientDome({ top, bottom }: { top: string; bottom: string }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(bottom) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bottom, top, smoothstep(-0.3, 0.8, vP.y)), 1.0);\n#include <colorspace_fragment>\n}',
      }),
    [top, bottom],
  );
  return (
    <mesh material={mat} renderOrder={-1}>
      <sphereGeometry args={[150, 32, 16]} />
    </mesh>
  );
}

function Clouds() {
  const clouds = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const a = seeded('c' + i) * Math.PI * 2;
        const r = 45 + seeded('cr' + i) * 30;
        return { pos: [Math.cos(a) * r, 14 + seeded('cy' + i) * 14, Math.sin(a) * r] as [number, number, number], w: 6 + seeded('cw' + i) * 10, d: 4 + seeded('cd' + i) * 6 };
      }),
    [],
  );
  const group = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (group.current) group.current.rotation.y += dt * 0.004;
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <mesh key={i} position={c.pos}>
          <boxGeometry args={[c.w, 1.6, c.d]} />
          <meshLambertMaterial color="#ffffff" transparent opacity={0.9} />
        </mesh>
      ))}
    </group>
  );
}

export function Island({ theme, onClick }: { theme: Theme; onClick: () => void }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.05 * theme.effects.motion;
  });
  const c = theme.colors;
  return (
    <group ref={ref} onClick={(e) => (e.stopPropagation(), onClick())}>
      {theme.island === 'core' && (
        <>
          <mesh>
            <sphereGeometry args={[ISLAND_RADIUS * 0.7, 64, 64]} />
            <MeshDistortMaterial color={c.island} emissive={c.islandAccent} emissiveIntensity={0.35} distort={0.35} speed={1.5} roughness={0.3} />
          </mesh>
          {[1.1, 1.35, 1.6].map((s, i) => (
            <mesh key={i} rotation={[Math.PI / 2 + i * 0.4, i * 0.7, 0]}>
              <torusGeometry args={[ISLAND_RADIUS * s, 0.02, 6, 96]} />
              <meshBasicMaterial color={c.islandAccent} transparent opacity={0.35} toneMapped={false} />
            </mesh>
          ))}
        </>
      )}
      {theme.island === 'sun' && (
        <>
          <mesh>
            <sphereGeometry args={[ISLAND_RADIUS * 0.75, 48, 48]} />
            <meshBasicMaterial color={c.island} toneMapped={false} />
          </mesh>
          <mesh>
            <sphereGeometry args={[ISLAND_RADIUS * 1.05, 32, 32]} />
            <meshBasicMaterial color={c.islandAccent} transparent opacity={0.12} depthWrite={false} />
          </mesh>
          <pointLight intensity={400} distance={120} color={c.islandAccent} />
        </>
      )}
      {theme.island === 'wireframe' && <WireIsland color={c.island} accent={c.islandAccent} />}
      {theme.island === 'voxel' && <VoxelIsland grass={c.island} dirt={c.islandAccent} />}
    </group>
  );
}

function WireIsland({ color, accent }: { color: string; accent: string }) {
  const hex = useMemo(() => new THREE.EdgesGeometry(new THREE.CylinderGeometry(ISLAND_RADIUS, ISLAND_RADIUS * 0.6, 2, 6, 2)), []);
  return (
    <group>
      <lineSegments geometry={hex}>
        <lineBasicMaterial color={color} />
      </lineSegments>
      {[7, 12, 18, 24].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, -1, 0]}>
          <ringGeometry args={[r - 0.03, r + 0.03, 96]} />
          <meshBasicMaterial color={accent} transparent opacity={0.25} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}

/** A floating island built from instanced cubes: grassy top, tapering earth/stone underside. */
function VoxelIsland({ grass, dirt }: { grass: string; dirt: string }) {
  const { top, under } = useMemo(() => {
    const top: [number, number, number][] = [];
    const under: [number, number, number][] = [];
    const R = ISLAND_RADIUS + 0.5;
    for (let x = -R; x <= R; x++) {
      for (let z = -R; z <= R; z++) {
        const d = Math.hypot(x, z);
        if (d > R) continue;
        top.push([x, 0, z]);
        const depth = Math.floor((1 - d / R) * 5 + seeded(`${x},${z}`) * 1.5);
        for (let y = 1; y <= depth; y++) under.push([x, -y, z]);
      }
    }
    return { top, under };
  }, []);
  const topTex = pixelTexture(grass, 'solid');
  const underTex = pixelTexture(dirt, 'solid');
  return (
    <group position={[0, 0.5, 0]}>
      <Instanced positions={top} map={topTex} />
      <Instanced positions={under} map={underTex} />
    </group>
  );
}

function Instanced({ positions, map }: { positions: [number, number, number][]; map: THREE.Texture }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const m = new THREE.Matrix4();
    positions.forEach((p, i) => ref.current!.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2])));
    ref.current.instanceMatrix.needsUpdate = true;
  }, [positions]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, positions.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshLambertMaterial map={map} />
    </instancedMesh>
  );
}
