import type { Config, Snapshot, SourceItem } from '../core/types';
import { getLogin, listRepos, scanRepo } from './github';
import { getDriveToken, getFolder, scanDriveFolder, scanDriveRoot } from './drive';
import { parseDriveFolderId, type Settings } from './settings';
import { getSha, writeJson } from './dataRepo';

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/** Take a fresh snapshot of GitHub + Drive and commit it to the data repo. */
export async function runSync(settings: Settings, config: Config, log: (msg: string) => void): Promise<Snapshot> {
  const warnings: string[] = [];
  const items: SourceItem[] = [];
  const snapshot: Snapshot = { version: 1, takenAt: new Date().toISOString(), items, warnings };

  // Ask for Google first: the popup must open while the click is still "fresh" or browsers block it.
  const driveRoot = parseDriveFolderId(settings.driveRoot);
  let driveToken: string | null = null;
  if (driveRoot && settings.googleClientId) {
    log('Signing in to Google…');
    try {
      driveToken = await getDriveToken(settings.googleClientId);
    } catch (e) {
      warnings.push(String((e as Error).message));
      log(`⚠ ${(e as Error).message}`);
    }
  } else {
    warnings.push('Google Drive not configured — snapshot has GitHub only.');
  }

  log('Reading GitHub repos…');
  const login = await getLogin(settings.githubToken);
  snapshot.githubLogin = login;
  const dataRepo = settings.dataRepo.toLowerCase();
  const repos = (await listRepos(settings.githubToken)).filter((r) => !r.fork && r.full_name.toLowerCase() !== dataRepo);
  log(`GitHub: ${repos.length} repos (forks skipped)`);
  let n = 0;
  const ghItems = await pool(repos, 6, async (r) => {
    try {
      const item = await scanRepo(settings.githubToken, r);
      log(`  [${++n}/${repos.length}] ${r.full_name}`);
      return item;
    } catch (e) {
      warnings.push(`${r.full_name}: ${(e as Error).message}`);
      log(`  ⚠ ${r.full_name}: ${(e as Error).message}`);
      return null;
    }
  });
  items.push(...(ghItems.filter(Boolean) as SourceItem[]));

  if (driveToken) {
    try {
      const { rootName, folders, loose } = await scanDriveRoot(driveToken, driveRoot, log);
      snapshot.driveRootName = rootName;
      if (loose) items.push(loose);
      // Folders elsewhere in Drive that you tied to a project.
      for (const l of config.folders) {
        if (l.id === driveRoot || folders.some((f) => f.id === l.id)) continue;
        try {
          folders.push(await getFolder(driveToken, l.id));
        } catch (e) {
          warnings.push(`Drive "${l.name}": ${(e as Error).message}`);
        }
      }
      let m = 0;
      const dItems = await pool(folders, 4, async (f) => {
        try {
          const item = await scanDriveFolder(driveToken!, f);
          log(`  [${++m}/${folders.length}] ${f.name}`);
          return item;
        } catch (e) {
          warnings.push(`Drive "${f.name}": ${(e as Error).message}`);
          return null;
        }
      });
      items.push(...(dItems.filter(Boolean) as SourceItem[]));
    } catch (e) {
      warnings.push(`Drive: ${(e as Error).message}`);
      log(`⚠ Drive: ${(e as Error).message}`);
    }
  }

  log('Committing snapshot.json…');
  await writeJson(
    settings.githubToken,
    settings.dataRepo,
    'snapshot.json',
    snapshot,
    await getSha(settings.githubToken, settings.dataRepo, 'snapshot.json'),
    `Sync ${snapshot.takenAt.slice(0, 16).replace('T', ' ')} — ${items.length} items`,
  );
  log(`Done: ${items.length} items, ${warnings.length} warnings.`);
  return snapshot;
}
