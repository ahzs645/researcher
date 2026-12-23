# Running with no server

`researcher` already runs fully in the browser. This page records what that
actually covers, what still needs the network, and what no-server genuinely
cannot do — so the trade is a decision rather than a surprise.

## The three ways to run

| Mode           | What backs it                              | When to use                                                                                           |
| -------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **Static web** | Dexie / IndexedDB in the visitor's browser | The deployed site. No server, no account, no database.                                                |
| **Local dev**  | The same Dexie bridge                      | `npx nx start twenty-front` → `http://localhost:3001`. The bridge engages automatically on localhost. |
| **Convex**     | A [Convex](../convex/README.md) deployment | Optional backend parity. Not the default.                                                             |

The static build is produced by
[`.github/workflows/deploy-github-pages.yaml`](../.github/workflows/deploy-github-pages.yaml),
which builds `twenty-front` with `REACT_APP_DATA_MODE=local` and a project base
path, copies `index.html` to `404.html` for SPA deep links, and publishes to
GitHub Pages. Nothing in that pipeline needs `twenty-server`, Postgres or Redis.

Mode is resolved by `twenty-local/isLocalTwentyDataMode.ts`, in this order:
the `/convex` or `/localdb` path prefix, a `?data=convex` / `?localdb=1` query
parameter, the `REACT_APP_DATA_MODE` build variable, a previously persisted
choice in `sessionStorage`, and finally the hostname — `localhost`, `127.0.0.1`
and `::1` default to the local bridge.

## What works with zero network

Verified by reading the implementations, not by assumption:

| Capability                                                 | Why it needs nothing                                                                                                                                                                                                                                                                                                                                 |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The whole workspace — objects, views, nav, records         | Dexie/IndexedDB; `getResearchSeedMode.ts` decides blank vs demo seed                                                                                                                                                                                                                                                                                 |
| Manuscript composing and editing                           | Records and Markdown in the browser                                                                                                                                                                                                                                                                                                                  |
| **Citation formatting**                                    | The 15 CSL styles and the `en-US` locale are compiled into the bundle as raw XML (`manuscript/csl-styles/*.csl` imported with Vite's `?raw`). There is no CDN fallback because there is no fetch.                                                                                                                                                    |
| Importing `.docx` / `.pdf` / `.md` / `.txt` / portable ZIP | Unzipped with the platform's native `DecompressionStream`; no zip or PDF library ships. Text-based PDFs only — scanned ones have no extractable text.                                                                                                                                                                                                |
| DOCX, PDF, HTML, JATS export                               | Rendered client-side. The `fetch()` in the DOCX and PDF exporters is guarded by `isImageDataUrl`, so it reads `data:` URLs locally and never leaves the machine. The exporters deliberately refuse to pull remote figures — the source comment notes that doing so "sends the author's figures to a third party and fails outright with no network". |
| Equations, Mermaid diagrams, charts                        | KaTeX → MathML, Mermaid rendered once per export, charts generated as SVG and rasterised in-browser                                                                                                                                                                                                                                                  |
| Merged-cell tables, cross-references, numbering            | Pure functions over records                                                                                                                                                                                                                                                                                                                          |

## What needs the network

Six call sites, all optional enrichment rather than core authoring:

| Feature                                                       | Endpoint                                    |
| ------------------------------------------------------------- | ------------------------------------------- |
| Add a reference by DOI                                        | `doi.org` content negotiation               |
| Zotero library import                                         | Zotero Web API                              |
| Grant/scholarship discovery scan                              | The configured source URLs                  |
| A figure stored as a remote URL rather than an embedded image | That URL, at export time                    |
| [Saving to Google Drive](#google-drive)                       | `accounts.google.com`, `www.googleapis.com` |

Everything above degrades to "unavailable", not "broken": a manuscript with
embedded figures and a hand-entered or pasted CSL-JSON bibliography exports
completely offline.

## What no-server genuinely cannot do

This is the real cost, and it is not a bug to be fixed later:

- **Data lives in one browser profile.** IndexedDB is per-origin, per-browser,
  per-device. There is no live sync. A second computer gets the work when you
  import a backup there, for example [from Google Drive](#google-drive).
- **No sharing or collaboration.** No accounts, no permissions, no multi-user
  anything. Two people cannot work on one manuscript.
- **Clearing site data destroys the workspace and its history.** So does
  `/reset`, once you confirm it. A workspace export is the backup — see
  [Backing up a workspace](#backing-up-a-workspace).
- **No server-side jobs.** Nothing scheduled, no background processing, no
  email.

If you need any of those, that is what the Convex mode exists for; it is
parity work, not the default.

## Seeding and reset

| URL                        | Effect                                                               |
| -------------------------- | -------------------------------------------------------------------- |
| `/`                        | Your workspace, blank in a fresh browser. Also leaves the demo       |
| `/demo` or `?demo=1`       | The demo, with sample manuscripts, figures and references            |
| `/reset`                   | Asks what to erase, offers a copy, and erases only what is confirmed |
| `/localdb` or `?localdb=1` | Forces the local bridge on a non-localhost host                      |

A first-time visitor on the bare URL gets the starter journal-template library
but no sample research records, so formatting works immediately while the
workspace stays free of demo content.

### The demo is a separate workspace

`/demo` opens databases of its own (`data-source/bridgeDatabaseNames.ts`), so it
cannot clear, change or mix with your workspace. What you write in the demo stays
in the demo. The choice lasts for the browser tab; a banner shows it, and `/`
leaves it.

Before December 2026 the samples were loaded into the workspace itself. Nothing
was moved or deleted when the two were separated: those samples, and any edits
made to them, are still in the workspace at `/`. Opening `/demo` now shows fresh
samples, and its banner says how many papers the workspace holds.

### Erasing

`/reset` by itself changes nothing. It opens a page that counts and names the
papers that would go, says that save points go with them, and offers a complete
[workspace export](#backing-up-a-workspace). If the workspace is too damaged for
that, it offers a ZIP with one portable research ZIP per paper. Erasing needs a typed word and a click, and
covers the workspace or the demo, not both.

An automated test can confirm beforehand from a script on the page, which no link
can do. It works once, and erases the workspace and the demo:

```js
window.sessionStorage.setItem('researcher-confirm-reset', 'erase');
window.location.assign('/reset');
```

## How text is kept safe

- **Sections save while you type**: 0.8 s after a pause, at least every 3 s
  without one, and when the tab is hidden. Closing the tab with unsaved text
  gives the browser's warning, and saves in the background.
- **The label in the composer's header** covers everything the paper holds. It
  says "Saved" only when nothing is unsaved, being saved or failed. After a
  failed save the text stays on screen and "Retry save" repeats every save that
  failed.
- **Two tabs**: a change shows up in the other tabs. If two tabs change the same
  text, the later save waits while a dialog shows both versions. "Keep both" puts
  the other tab's text in a section of its own that is left out of exports.
- **Deleting** a section, figure, table or reference offers Undo for 15 seconds.
- **Storage**: after the first save Researcher asks the browser not to clear its
  data (`navigator.storage.persist`). The composer says whether the browser
  agreed. It warns when less than 100 MB is left, and says so when a save fails
  because storage is full.

For code that saves: go through the data source, which compares each text with
what the tab last read. A form that holds a copy of a record calls
`useHeldRecord`, and reports its text with `useManuscriptDraft`. Code that writes
to Dexie directly must call `announceWorkspaceChange(…, { isUnknownHere: true })`
afterwards, so open editors and other tabs read the new text.

## Paper history

The **History** tab of a paper keeps save points, much as Git keeps commits.
One save point holds the whole paper: its details, sections, figures with their
images and charts, references, and the journal template it was set in. It works
the same in both data modes, because papers live in this browser in both.

- **When one is made.** When the author saves a version, with a short note if
  they like. The app adds one before and after an import, before and after a
  restore, and at each export. The app adds none when
  nothing changed. A version saved by hand is always kept with its note, and one
  without a new note is only skipped on top of another saved by hand.
- **Compare.** Any two save points, or one with the paper as it is now: words
  added and removed, sections moved, figures side by side, and in plain words
  which settings, table cells or chart points changed. A chart that looks
  different only because the paper's shared chart style changed is listed too.
- **Restore.** The whole paper, or one section, figure or reference. The current
  version is saved first and nothing leaves the history, so a restore can be
  undone. All of it lands or none of it. Other tabs show the restored text at
  once; one that holds unsaved text asks which version to keep. The journal
  template is left alone when it was edited since, because other papers may use
  it.
- **Not included.** Data sets, projects and people a paper points at. They have
  a life of their own, and the paper keeps only the link.

**Where it lives.** In an IndexedDB database of its own, named after the records
database with `-history` added. Records are stored under the SHA-256 of their
content and images under that of their bytes, so an unchanged section or image
takes no more space however many save points hold it. An image pasted into the
text of a section is the exception: it is stored again when that section
changes. Every save point is checked against its fingerprint when it is read,
and a damaged one is refused. The code is in
`packages/twenty-front/src/modules/local-db/research/history/`, and
`researchHistoryTypes.ts` there defines the format.

**Space.** The tab shows how much space the history takes. Nothing is removed by
itself. The author can remove older automatic save points; the ones they saved,
the ten most recent automatic ones and the latest version always stay.

## Backing up a workspace

There is no server to back up, so the export **is** the backup, wherever you
keep it: as a file, in a folder, or in [your Google Drive](#google-drive). **Work ›
Workspace backup** (`/backup`) exports the whole workspace as one ZIP and brings
it back. The page says when the last backup was made and whether anything
changed since; so does the button above the list of papers and in the composer.
The first-run dialog also offers to import a backup.

**Before an update.** Export a backup first. A new version of the app can raise
the workspace version (`schemaVersion` in
`packages/twenty-front/src/modules/local-db/data-source/buildBridgeDataSource.ts`,
14 since 23 December 2026). It upgrades the workspace in the browser when it
opens it, and an older version of the app cannot open that workspace afterwards.

**In the ZIP:** every paper with its sections, figures, tables and references,
every project, data set, journal template, submission, grant and application,
notes and tasks, records that were deleted (marked as such), and every save
point. **Left out:** sign-in details, access tokens, connected mail and calendar
accounts, and the app's own settings. `workspaceArchiveObjects.ts` lists both,
and a test fails when a new kind of record is in neither list.

### What the folder looks like

```text
researcher-workspace.json        every file with its SHA-256, and counts
README.md  .gitattributes
papers/<title>-<id>/
  paper.json                     title, authors, cover letter, export settings
  sections.json  sections/*.md   one Markdown file per section
  figures.json   figures/*       images, .chart.json, .mmd, .table.md, .tex
  references.json
  record-details.json            when and by whom, apart from the content
workspace/                       everything that belongs to no single paper
  projects.json  datasets.json  journal-templates.json  …
  record-details.json
history/
  history.json                   the newest save point of each paper
  record-versions.json           earlier versions of records without save points
  save-points/<paper>/<id>.json
  objects/<2 letters>/<hash>.*   older versions, each stored once
```

Unpacked, it works as a Git repository. Names and key order do not change
between exports, and no file says when it was exported, so an unchanged
workspace gives identical files and an edited section shows up as one changed
`.md` file, its line in `record-details.json`, and the list of checksums.

**Save to a folder** (Chrome and Edge) writes those files straight into a folder
you choose, such as a Git checkout. Only files that differ are written. A file
is removed only if the app wrote it, no longer needs it, and nobody edited it
since. Next to other files the app uses a `researcher-workspace` folder of its
own. It asks first when the folder holds a version from elsewhere, for example
after `git pull`, or when files were edited outside the app.

Edit in the app, not in the files: an import checks every checksum and refuses a
folder that was changed by hand. For the same reason, do not let Git merge two
versions of the folder. Check out the other version, import it in the app, which
merges by record, and save again.

### Importing

Into an empty workspace, an import restores everything exactly, save points
included. Into one with content it compares record by record:

| Situation                                                    | What happens                                         |
| ------------------------------------------------------------ | ---------------------------------------------------- |
| The same on both sides                                       | Skipped                                              |
| Only in the file                                             | Added                                                |
| Changed only in the file since the two were last equal       | Updated, or deleted if it was deleted there          |
| Changed only here, or only here                              | Kept                                                 |
| Changed on both sides, or no earlier shared version is known | You choose: keep mine, take the file's, or keep both |

"Last equal" comes from the newest save point both sides have. Records that
belong to no paper have no save points; for those the app remembers the versions
that left in an export or arrived in an import.

Counts and choices are shown before anything is written. Every paper that is
about to change gets a save point first, and all records land in one transaction
or none do. A damaged, oversized or altered file, one with unsafe paths, or one
from a newer version of the app is refused as a whole.

### Google Drive

The backup page can put the same ZIP into the author's own Google Drive, and
bring it back on another computer.

- **Saving.** Each save is a new file, named by date and time, in a folder the
  app makes: "Researcher backups". It counts as a backup only after Drive reports
  the same size and SHA-256 as the ZIP. The app never overwrites a file. It
  removes one only if the author switches tidying on, only among the backups of
  the same browser, and only to Drive's trash, which Google empties after 30
  days.
- **By itself.** Off until switched on. Saves after changes, at most once in the
  chosen time, from one tab at a time, **only while the app is open**.
- **Permission.** Google's permission lasts about an hour and is gone after a
  reload, because the app does not store it. The app never opens Google's window
  by itself: a button on the backup page, and one above the papers when saving by
  itself is on, asks to continue.
- **Two computers.** Before it sends anything, the app looks for a backup from
  another browser that this one has not imported. If there is one, it offers to
  merge first. Use the same client ID on both; with a different one Google does
  not show the backups to the app.
- **Restoring** goes through the same check and preview as any other import.
- **Interrupted uploads** carry on from where Drive says they stopped, as long as
  the tab stays open. After a reload the upload starts again, and Drive keeps no
  half file.
- **Not in the demo**, and only on an `https` address or `localhost`.

#### Without any setup

Install [Google Drive for desktop](https://support.google.com/drive/answer/10838124)
and use **Save to a folder** with a new folder inside "My Drive". Drive uploads
what the app writes there. This needs Chrome or Edge on a computer.

#### Making a client ID

Google lets a site ask for permission only if it has a client ID. It is public,
not a password. There is no client secret in this app and none is needed.

For **one person**, once:

1. Sign in to the Google account whose Drive you want to use and open Google's
   [page for personal use](https://console.cloud.google.com/auth/overview/personal).
   Create a project there. The client will work for this account only. In return
   there is no review by Google, no warning screen, and the permission does not
   expire after seven days.
2. Choose the application type **Web application**. Under **Authorized
   JavaScript origins** add the address of the site, without a path:

   - `https://projects.ahmadjalil.com` for the live site
   - `http://localhost` and `http://localhost:3001` for a copy on your computer

   Leave the redirect URIs empty. If the page does not ask for origins, finish
   first and then open the client on the
   [Clients page](https://console.developers.google.com/auth/clients) to add them.

3. Agree to the terms, press **Continue** and copy the **client ID**. It ends in
   `.apps.googleusercontent.com`. Do not use the client secret.
4. [Switch on the Google Drive API](https://console.cloud.google.com/apis/enableflow;apiid=drive.googleapis.com)
   for the same project.
5. Paste the client ID on the backup page and press **Connect Google Drive**. A
   new origin can take from five minutes to a few hours to work. Until then
   Google shows `origin_mismatch`.

For **several people**, for example to build one client ID into the site:

1. Create a project in the [Google Cloud console](https://console.cloud.google.com/)
   and switch on the Google Drive API as above.
2. Open [Google Auth Platform › Branding](https://console.developers.google.com/auth/branding),
   press **Get started**, give the app a name and an email address, and choose
   the audience **External**. Add the site's domain under **Authorized domains**.
3. Under **Data access** add the scope `https://www.googleapis.com/auth/drive.file`.
   Google counts it as non-sensitive.
4. Under **Clients** create a client of the type **Web application** with the
   origins above.
5. Under **Audience** either add the people as **test users** (at most 100; they
   see a warning, and must give permission again every seven days), or press
   **Publish app**. With only this scope Google does not require a review for
   publishing. It does if the consent screen is to show a name and logo.

Google deletes a client that was not used for six months; it can be restored for
30 days. Names and places in the console change now and then. These steps follow
Google's pages of December 2026:
[audience](https://support.google.com/cloud/answer/15549945),
[clients](https://support.google.com/cloud/answer/15549257),
[token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model).

To build an ID into the site, set `REACT_APP_GOOGLE_CLIENT_ID`. The Pages
workflow takes it from the repository variable `GOOGLE_CLIENT_ID` (Settings ›
Secrets and variables › Actions › Variables). One typed in on the page takes its
place in that browser.

#### What Google sees

- Google's sign-in script is loaded when the author presses the button to
  connect, not before.
- The app asks for `drive.file`: it can see and change only the files it made or
  that were opened with it, not the rest of the Drive.
- **The ZIP is not encrypted by the app.** It holds unpublished papers, save
  points, and reviewers' comments if they are kept with a paper. It is in the
  author's own Drive, under the terms of that account, so a university's
  administrator may have access to a university account. Anyone the folder is
  shared with can read it.
- Next to each file the app stores a random number for the browser, its kind
  (such as "Chrome on Mac") and the checksum.
- The token is held in memory only. It is not written to IndexedDB, save points,
  exports, logs or addresses. The browser keeps the client ID, the account's name
  and email, and the settings, in its backup database, which exports leave out.
- **Disconnect** withdraws the permission. The backups stay. The permission is
  also listed on [the Google account's page](https://myaccount.google.com/permissions).

The site sends no content security policy. If one is added, it needs
`script-src https://accounts.google.com/gsi/client`,
`frame-src https://accounts.google.com/gsi/`, and
`connect-src https://accounts.google.com/gsi/ https://www.googleapis.com`. A
`Cross-Origin-Opener-Policy` must be `same-origin-allow-popups`, or the app does
not hear back from Google's window.

#### Another service

`workspace-archive/cloud/cloudBackupService.ts` is all the page knows of a
service: connect, disconnect, list, upload, download, move to trash.
`google-drive/` implements it. `cloudBackup.ts` decides when to save, what to
ask and what counts as saved, for any service. The tests run against
`__tests__/fakeGoogleDrive.ts`, written from Google's documentation.

### One paper

The portable research ZIP (`manuscriptPortableZip.ts`) holds one paper. Exported
from the app it also names the paper's records, so importing a newer one offers
to **update** the paper by the same rules, or to add it as a new paper. See
[the manuscript format](manuscript-format.md#the-portable-zip).

The code is in `packages/twenty-front/src/modules/local-db/research/`:
`workspace-archive/` for the format and the merge, `workspace-backup/` for the
page.
