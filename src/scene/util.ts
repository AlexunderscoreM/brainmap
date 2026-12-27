import * as THREE from 'three';
import type { FileEntry, Project, SourceItem } from '../core/types';
import type { Theme } from '../themes';
import { hashString } from '../core/text';
import { driveMembers } from '../core/docs';

export function progressColor(theme: Theme, v: number | null): THREE.Color {
  if (v === null) return new THREE.Color(theme.colors.unknown);
  return new THREE.Color(theme.colors.progressLow).lerp(new THREE.Color(theme.colors.progressHigh), v);
}

const texCache = new Map<string, THREE.CanvasTexture>();

/** Original 16x16 pixel-noise texture in a given colour, for the Voxel theme. */
export function pixelTexture(base: string, variant: 'solid' | 'top' | 'side' | 'glass' = 'solid'): THREE.CanvasTexture {
  const key = `${base}:${variant}`;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d')!;
  const col = new THREE.Color(base);
  let seed = hashString(key);
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const k = 0.82 + rnd() * 0.3;
      let px = col.clone().multiplyScalar(k);
      if (variant === 'side' && y < 4 + Math.floor(rnd() * 2)) px = new THREE.Color('#5aa86a').multiplyScalar(k);
      if (variant === 'glass') {
        const edge = x === 0 || y === 0 || x === 15 || y === 15 || (x === y && x > 3 && x < 8);
        g.fillStyle = edge ? `rgba(255,255,255,0.9)` : `rgba(${col.r * 255},${col.g * 255},${col.b * 255},0.12)`;
      } else {
        g.fillStyle = `#${px.getHexString()}`;
      }
      g.fillRect(x, y, 1, 1);
    }
  }
  if (variant === 'solid') {
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.strokeRect(0.5, 0.5, 15, 15);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  texCache.set(key, tex);
  return tex;
}

export interface FileNode {
  key: string;
  memberKey: string;
  source: 'github' | 'drive';
  entry: FileEntry;
  depth: 1 | 2;
  /** Offset from the project centre. */
  offset: [number, number, number];
  parentOffset?: [number, number, number];
}

const MAX_TOP = 22;
const MAX_CHILDREN = 5;

export interface DriveHub {
  item: SourceItem;
  offset: [number, number, number];
}

/** One hub per Drive folder a project is tied to: below the project when it is open, so its files visibly hang from Drive. */
export const driveHubs = (project: Project): DriveHub[] =>
  driveMembers(project).map((item, i, all) => ({ item, offset: [(i - (all.length - 1) / 2) * 2.4, -2.1, 0] }));

/**
 * Files shown as orbiting nodes at the project level: top-level entries in a ring
 * (one ring per source, tilted differently), plus a few children of each folder.
 * Everything deeper is listed in the side panel instead.
 */
export function fileNodes(project: Project): FileNode[] {
  const out: FileNode[] = [];
  const hubs = new Map(driveHubs(project).map((h) => [h.item.key, h.offset]));
  project.members.forEach((m, mi) => {
    const top = m.files.filter((f) => !f.path.includes('/')).sort(dirsFirst).slice(0, MAX_TOP);
    const tilt = mi === 0 ? 0.25 : -0.6;
    const radius = 3.2 + mi * 1.4;
    top.forEach((f, i) => {
      const a = (i / top.length) * Math.PI * 2 + mi * 0.4;
      const offset: [number, number, number] = [Math.cos(a) * radius, Math.sin(a) * radius * Math.sin(tilt), Math.sin(a) * radius * Math.cos(tilt)];
      out.push({ key: `${m.key}::${f.path}`, memberKey: m.key, source: m.source, entry: f, depth: 1, offset, parentOffset: hubs.get(m.key) });
      if (f.type !== 'dir') return;
      const kids = m.files.filter((c) => c.path.startsWith(f.path + '/') && !c.path.slice(f.path.length + 1).includes('/')).sort(dirsFirst).slice(0, MAX_CHILDREN);
      kids.forEach((c, j) => {
        const spread = (j - (kids.length - 1) / 2) * 0.35;
        const r2 = radius + 1.3;
        const off: [number, number, number] = [Math.cos(a + spread) * r2, offset[1] + (j % 2 ? 0.4 : -0.4), Math.sin(a + spread) * r2 * Math.cos(tilt)];
        out.push({ key: `${m.key}::${c.path}`, memberKey: m.key, source: m.source, entry: c, depth: 2, offset: off, parentOffset: offset });
      });
    });
  });
  return out;
}

const dirsFirst = (a: FileEntry, b: FileEntry) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1);

export const add3 = (a: number[], b: number[]): [number, number, number] => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
