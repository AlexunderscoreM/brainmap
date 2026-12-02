export type View =
  | { level: 'overview' }
  | { level: 'project'; id: string }
  | { level: 'file'; id: string; fileKey: string };

export const overview: View = { level: 'overview' };
