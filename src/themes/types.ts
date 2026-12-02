/**
 * A theme is pure configuration: it picks which visual primitive to draw for each
 * part of the scene and supplies colours/effects. Layout and navigation never change.
 * To add a theme: copy one of the files in this folder, change values, register it in index.ts.
 */
export type NodeStyle = 'neuron' | 'planet' | 'block' | 'wire';
export type IslandStyle = 'core' | 'sun' | 'voxel' | 'wireframe';
export type BackgroundStyle = 'nebula' | 'stars' | 'sky' | 'grid';

export interface Theme {
  id: string;
  name: string;
  node: NodeStyle;
  island: IslandStyle;
  background: BackgroundStyle;
  colors: {
    bg: string;
    /** Second background colour (gradient / fog). */
    bg2: string;
    regions: string[];
    island: string;
    islandAccent: string;
    github: string;
    drive: string;
    unknown: string;
    edge: string;
    edgeManual: string;
    /** Glow/ring colour at 0% and 100% complete. */
    progressLow: string;
    progressHigh: string;
    highlight: string;
  };
  effects: {
    /** 0 disables bloom post-processing. */
    bloom: number;
    /** Ambient + key light intensity. */
    ambient: number;
    key: number;
    /** Gentle bobbing / orbit motion multiplier. */
    motion: number;
    fog: boolean;
  };
  ui: {
    font: string;
    mono: string;
    text: string;
    muted: string;
    panelBg: string;
    panelBorder: string;
    accent: string;
    radius: string;
    /** Label pill behind node names in the 3D view. */
    labelBg: string;
  };
}
