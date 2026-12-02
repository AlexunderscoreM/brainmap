import type { Theme } from './types';

/** Original blocky style: cube islands, pixel textures generated at runtime, chunky pixel font. */
export const voxel: Theme = {
  id: 'voxel',
  name: 'Voxel',
  node: 'block',
  island: 'voxel',
  background: 'sky',
  colors: {
    bg: '#8fd0ff',
    bg2: '#e6f6ff',
    regions: ['#e8664a', '#4ab0e8', '#f2c14e', '#9b5de5', '#43c59e', '#f28fb1', '#f78c2b', '#5f7adb'],
    island: '#5aa86a',
    islandAccent: '#8a6a4f',
    github: '#6f7c8a',
    drive: '#c9a46b',
    unknown: '#9aa1a8',
    edge: '#ffffff',
    edgeManual: '#ffe066',
    progressLow: '#9aa1a8',
    progressHigh: '#5ce07a',
    highlight: '#fff35c',
  },
  effects: { bloom: 0, ambient: 0.75, key: 1.6, motion: 0.6, fog: true },
  ui: {
    font: "'Silkscreen', 'Courier New', monospace",
    mono: "'JetBrains Mono', ui-monospace, monospace",
    text: '#ffffff',
    muted: '#d8dde3',
    panelBg: 'rgba(48, 44, 52, 0.92)',
    panelBorder: '#1c1a1f',
    accent: '#5ce07a',
    radius: '0px',
    labelBg: 'rgba(30, 28, 34, 0.75)',
  },
};
