# Brainmap setup

About 15 minutes, once. Everything runs in your browser. There is no server, and your
tokens are stored only in the browser you set it up in.

## 1. GitHub repos

1. Create **`brainmap`** (public). This repo holds the app code.
2. Create **`brainmap-data`** (**private**, empty, no README needed). Snapshots and your in-app choices go here.
3. In `brainmap` → **Settings → Pages → Source: GitHub Actions**. Each push to `main` deploys the app to
   `https://<your-user>.github.io/brainmap/`.

## 2. GitHub token

Pick **one**:

- **Only personal repos:** fine-grained token (Settings → Developer settings → Fine-grained tokens)
  - Repository access: **All repositories**
  - Permissions: **Contents: Read and write**, **Issues: Read**, **Metadata: Read**
  - Write access is used only on `brainmap-data`. The app never writes to any other repo.
- **You also want organisation repos:** a fine-grained token covers only one owner (you *or* one org).
  For everything at once, use a **classic token** with the `repo` scope (and `read:org`).

## 3. Google Drive access

1. Go to <https://console.cloud.google.com/> and create a project, e.g. "Brainmap".
2. **APIs & Services → Library**: enable **Google Drive API**.
3. **APIs & Services → OAuth consent screen**: choose *External*, fill in the app name and your email, add the scope
   `.../auth/drive.readonly`, and under **Test users** add your own Google account.
   Leave the app in **Testing**. Only you will use it, so it doesn't need Google's review.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Application type: **Web application**
   - Authorized JavaScript origins: `https://<your-user>.github.io` and `http://localhost:5173`
     (and `http://localhost:4173` if you use `npm run preview`)
   - Copy the **Client ID**.
5. In Google Drive, make a folder, e.g. **Projects**. Every direct subfolder is one project.
   Copy the folder's URL.

> Google sign-in tokens last about an hour, so Sync opens a small Google popup each time. That's expected.

## 4. Fill in Settings in the app

Open the app, click ⚙ and enter:

| Field | Value |
|---|---|
| GitHub token | from step 2 |
| Data repo | `<your-user>/brainmap-data` |
| Google OAuth client ID | from step 3.4 |
| Drive root folder | the folder URL from step 3.5 |

Then press **⟳ Sync**.

## Running locally instead

```bash
npm install
npm run dev     # http://localhost:5173
```

## Tips

- **Tags**: on the project panel, the first tag you add sets the project's region. GitHub repo *topics* are used
  automatically. Drive folders can get topics too: write `#hashtags` in the folder's *description*.
- **Progress**, using the first of these that exists:
  1. a value you set in the app
  2. the open GitHub milestone
  3. checkboxes (`- [ ]` / `- [x]`) in `README`/`TODO`/`ROADMAP`/`TASKS` files, or in a Google Doc in the
     project folder whose name contains *roadmap*, *todo*, *tasks* or *checklist*
  4. the closed/total issue ratio
- **Descriptions**: a file's description in Drive is shown with the file. Write it like this (each line after the first is optional):

  ```
  What it contains, one or two sentences.

  Used for: what it was used for
  Chat: title - https://claude.ai/...
  Original: https://...
  Date: 2026-12-27
  ```

  You can also add or change one in the app (open the file → *Edit description*). That version is kept in `brainmap-data`
  and wins over the one in Drive; the app never writes to Drive.
- **Drive folders elsewhere**: open a project → *Tie a Google Drive folder* → paste the folder's link, then Sync.
- **Loose files** lying directly in the Projects folder show up together as one project, "Projects (loose files)".
- **Linking**: a repo and a Drive folder whose names match (`pixel-dungeon` = "Pixel Dungeon") merge automatically.
  Near matches appear under **Links**.
