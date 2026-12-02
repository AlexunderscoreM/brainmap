import type { Theme } from './types';
import { neural } from './neural';
import { cosmos } from './cosmos';
import { blueprint } from './blueprint';
import { voxel } from './voxel';

export const themes: Theme[] = [neural, cosmos, voxel, blueprint];
export const getTheme = (id: string) => themes.find((t) => t.id === id) ?? neural;
export type { Theme };
