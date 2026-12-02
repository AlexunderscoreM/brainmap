import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { QuadraticBezierLine } from '@react-three/drei';
import type { Edge, Model } from '../core/types';
import type { Theme } from '../themes';

/** Connections between projects. Curves bow upward; manual ones are brighter, reference ones pulse. */
export function Edges({ model, theme, focusId }: { model: Model; theme: Theme; focusId?: string }) {
  return (
    <>
      {model.edges.map((e) => (
        <EdgeLine key={`${e.a}|${e.b}`} edge={e} model={model} theme={theme} faded={!!focusId && e.a !== focusId && e.b !== focusId} />
      ))}
    </>
  );
}

function EdgeLine({ edge, model, theme, faded }: { edge: Edge; model: Model; theme: Theme; faded: boolean }) {
  const a = model.byId.get(edge.a)!.position;
  const b = model.byId.get(edge.b)!.position;
  const mid: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 4, (a[2] + b[2]) / 2];
  const ref = useRef<any>(null);
  useFrame((_, dt) => {
    if (ref.current?.material && theme.effects.motion > 0) ref.current.material.dashOffset -= dt * 0.8 * theme.effects.motion;
  });
  const manual = edge.kind === 'manual';
  return (
    <QuadraticBezierLine
      ref={ref}
      start={a}
      end={b}
      mid={mid}
      color={manual ? theme.colors.edgeManual : theme.colors.edge}
      lineWidth={manual ? 2.2 : 1.4}
      dashed
      dashSize={manual ? 10 : 0.6}
      gapSize={manual ? 0 : 0.4}
      transparent
      opacity={faded ? 0.12 : 0.75}
      toneMapped={false}
    />
  );
}
