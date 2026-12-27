# Brainmap

A 3D map of your projects from **GitHub** and **Google Drive**. Projects orbit a central island, grouped
into brain-like regions. How close a project sits to the island shows how recently you worked on it, and
its glow or ring shows how close it is to done.

- **Snapshot, not a service.** Press **Sync** and the app reads your repos and Drive folders, then commits one
  `snapshot.json` to your private `brainmap-data` repo. Git history is your timeline, and **Changes** compares
  this snapshot with the previous one.
- **Three levels.** All projects → one project (its files and folders orbit it) → one file (live preview,
  open in GitHub or Drive).
- **Documents and media.** Open a project to see its documents, pictures and videos, each with what it contains and
  what it was used for, and a link to the chat it came from. Search finds them by name, content or use.
- **Drive connections.** A project tied to a Google Drive folder has a Drive node wired to it. Open the project and
  its Drive files hang from that node; click the node to open the folder.
- **Swappable themes.** Neural, Cosmos, Voxel and Blueprint. Each is one file in `src/themes/`.
- **Keyboard.** `/` search · `←`/`→` previous or next project · `↑`/`↓` step through files · `Esc` back.

Click **Explore demo data** in Settings to try it without connecting anything. To connect your accounts, see [SETUP.md](SETUP.md).

## Layout of the code

| Path | What |
|---|---|
| `src/sources/` | GitHub, Drive and data-repo access, plus `sync.ts`, which builds the snapshot |
| `src/core/` | Pure logic: linking, progress, regions/layout, diff (unit-tested) |
| `src/core/docs.ts` | Documents of a project and the shape of their descriptions |
| `src/themes/` | One config file per theme |
| `src/scene/` | React Three Fiber scene |
| `src/ui/` | Panels and dialogs |

## Adding a theme

Copy `src/themes/cosmos.ts`, change the colours and pick a `node` / `island` / `background` style, then register
it in `src/themes/index.ts`. A brand-new visual primitive (e.g. a new node shape) goes in `src/scene/ProjectNode.tsx`
and `src/scene/Environment.tsx`, with its name added to the unions in `src/themes/types.ts`.

## Development

```bash
npm install
npm run dev
npm test
npm run build
```
