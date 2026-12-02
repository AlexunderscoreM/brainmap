export interface Settings {
  githubToken: string;
  /** 'owner/brainmap-data' — private repo holding snapshot.json and config.json */
  dataRepo: string;
  googleClientId: string;
  /** Drive folder id (or full folder URL) whose direct subfolders are projects. */
  driveRoot: string;
  theme: string;
}

const KEY = 'brainmap.settings.v1';

export const defaultSettings: Settings = {
  githubToken: '',
  dataRepo: '',
  googleClientId: '',
  driveRoot: '',
  theme: 'neural',
};

export function loadSettings(): Settings {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

export function forgetToken(s: Settings): Settings {
  const next = { ...s, githubToken: '' };
  saveSettings(next);
  return next;
}

/** Accepts a raw id or any Drive folder URL. */
export function parseDriveFolderId(input: string): string {
  const m = input.match(/folders\/([A-Za-z0-9_-]+)/) ?? input.match(/[?&]id=([A-Za-z0-9_-]+)/);
  return (m ? m[1] : input).trim();
}

export const isConfigured = (s: Settings) => Boolean(s.githubToken && s.dataRepo);
