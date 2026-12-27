import { useLayoutEffect, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/** Plain text, or pieces of [class name, text]. */
type Text = string | [string, string][];

interface Props {
  position: [number, number, number];
  /** Text size: bigger reads from farther away. */
  factor: number;
  /** Stacking order for the farthest and nearest label. */
  z: [number, number];
  className: string;
  text: Text;
  hidden?: boolean;
  color?: string;
}

const at = new THREE.Vector3();
const eye = new THREE.Vector3();
const forward = new THREE.Vector3();

/**
 * A text label that follows a point in the scene. drei's <Html> gives every label its own React root, and taking
 * those away while the map updates crashes React 19 (blank map after a sync). This is a bare element instead.
 */
export function Label({ position, factor, z, className, text, hidden, color }: Props) {
  const spot = useRef<THREE.Group>(null);
  const [el] = useState(() => {
    const outer = document.createElement('div');
    outer.style.cssText = 'position:absolute;top:0;left:0;transform-origin:0 0;pointer-events:none;display:none';
    const inner = outer.appendChild(document.createElement('div'));
    inner.style.cssText = 'position:absolute;transform:translate(-50%,-50%)';
    inner.appendChild(document.createElement('div'));
    return outer;
  });
  const parent = useThree((s) => s.gl.domElement.parentNode);

  useLayoutEffect(() => {
    parent?.appendChild(el);
    return () => el.remove();
  }, [parent, el]);

  const parts = JSON.stringify(text);
  useLayoutEffect(() => {
    const box = el.firstElementChild!.firstElementChild as HTMLElement;
    box.className = className;
    box.style.color = color ?? '';
    if (typeof text === 'string') box.textContent = text;
    else
      box.replaceChildren(
        ...text.map(([cls, t]) => {
          const s = document.createElement('span');
          s.className = cls;
          s.textContent = t;
          return s;
        }),
      );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el, className, color, parts]);

  useFrame(({ camera, size }) => {
    if (!spot.current) return;
    const cam = camera as THREE.PerspectiveCamera;
    at.setFromMatrixPosition(spot.current.matrixWorld);
    eye.setFromMatrixPosition(cam.matrixWorld);
    const dist = at.distanceTo(eye);
    const behind = at.clone().sub(eye).dot(cam.getWorldDirection(forward)) <= 0;
    if (hidden || behind) {
      el.style.display = 'none';
      return;
    }
    const scale = factor / (2 * Math.tan((cam.fov * Math.PI) / 360) * dist);
    at.project(cam);
    el.style.display = '';
    el.style.zIndex = String(Math.round(z[1] - ((z[1] - z[0]) * dist) / cam.far));
    el.style.transform = `translate3d(${(at.x * 0.5 + 0.5) * size.width}px,${(0.5 - at.y * 0.5) * size.height}px,0) scale(${scale})`;
  });

  return <group ref={spot} position={position} />;
}
