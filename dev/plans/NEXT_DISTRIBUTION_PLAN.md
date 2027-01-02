# ZX Spectrum Next: download System/Next instead of shipping it

Status: **Phases 0 to 4 are done** (2027-01-02); what is left is the release and the clean-up (Phase 5), and the optional Phase 6. Branch: `next-distribution-download`. Target: **0.74.0**.
§8 lists the open questions; none blocks Phases 0 and 1.

## 1. Why

SpecNext Ltd (Phoebus Dokos, e-mails of around 2026-12-30 to 2027-01-02) asked Klive to stop distributing
System/Next and NextZXOS, and the project author accepted. What Klive must meet:

| # | Requirement | Phase |
|---|---|---|
| R1 | No SD card image on kliveide.net or in the installer. A complete image is not a solution either: **hosting is forbidden** | 4, 5 |
| R2 | No Next ROM file in the repository or in Klive, including the releases already published | 4, 5 |
| R3 | Klive downloads the **complete, unchanged** distribution from www.specnext.com or SpecNext's GitLab repository **to the user's own computer**, and takes the ROMs and the SD card contents from there | 1-3 |
| R4 | Klive, its documentation (the README too) and `THIRD_PARTY_NOTICES.md` say that System/Next is a free download from SpecNext under the Next License, is not part of Klive, and is not covered by Klive's MIT license | 3, 4 |
| R5 | A link to the new version goes to Phoebus for checking, **with a list of everything done** and where to see it | 5 |

The project author's additions:

| # | Requirement |
|---|---|
| R6 | The first time the user selects a ZX Spectrum Next and the distribution is not on the computer, **a dialog carries out the download** |
| R7 | The dialog offers a **default folder** and lets the user **choose another** |
| R8 | The download can take long, so the dialog **reports progress** |
| R9 | The **README tells users** about the download |
| R10 | The downloaded distribution is **kept as a `.cim` image**, Klive's own card format |

## 2. What Klive does today

- **ROMs:** `src/public/roms/zxnext/<setId>/` holds five distribution ROMs for each of three sets, packed into
  the app by the `src/public/roms` entry of `extraResources`. `ZxNextWasmV2Machine.loadWasmV2RomImages` reads
  them with `loadRomFromFile(nextRomPath(...))` and checks the page CRCs.
- **SD cards:** the installer carries `nextzxos-26.11.cim.gz`; the other two come from
  `https://kliveide.net/next-sd/`. They are built on a developer's machine without `demos`, `games` and `src`.
- **A gate and a dialog already exist.** `setupZxSpectrumNext` (`src/main/machine-menus/zx-next-menus.ts`)
  calls `offerNextSdCardDownload`, which shows `NEXT_SD_DOWNLOAD_DIALOG`
  (`src/renderer/appEmu/dialogs/nextSdDownload/`, MVC) with progress, Cancel and import. It has no folder choice, covers
  only the card, and is **skipped when a working copy exists**.
- **Startup** falls back to the default Next model when the saved model's card is declined
  (`src/main/index.ts`, `standInMachine.ts`). That relies on the installer's card, which goes away.
- **Tests and CI** read the committed ROMs through `nextRomFile()` (`test/harness/zxnext/core/roms.ts`) and get
  cards with `npm run next-sd:fetch` from kliveide.net.

## 3. What was measured (2027-01-02)

GitLab serves an archive of any commit: `https://gitlab.com/thesmog358/tbblue/-/archive/<commit>/tbblue-<commit>.tar.gz`.
Each of our pinned commits was streamed and compared with the commit's file list:

| Set | NextZXOS | Archive | Unpacked | Files | Same as the commit |
|---|---|---|---|---|---|
| `nextzxos-2.08` | 2.08 | 53.6 MB | 92.6 MB | 1235 | all |
| `nextzxos-2.10` | 2.10 | 72.7 MB | 125.3 MB | 1345 | all |
| `nextzxos-26.11` | 2.10a | 76.6 MB | 133.3 MB | 1501 | all |

- One run each took 30 to 96 seconds here.
- GitLab sends **no `Content-Length`** and answered a range request with the whole file: the total for the progress bar must come from
  our manifest, and an interrupted download starts again.
- specnext.com has only the newest release (`sn-complete-26.11a.zip`, 77.7 MB). The 26.11 address I tried
  (`distro/26.11/sn-complete-26.11.zip`) answers 404, and 2.08 and 2.10 are not on its download page.
- GitLab's `master` has moved past our pinned 26.11 commit, so a branch name must never be used as the address.

## 4. Decisions

- **D1 - Source: SpecNext's GitLab, at the set's pinned commit** (`source.commit` in `nextRomSets.json`). It is the
  one allowed source that serves all three releases at addresses that do not change. The host is fixed in code; an
  override works only in a Klive that is not packaged, as now. Redirects are refused.
- **D2 - Complete and unchanged.** Klive downloads the whole archive and puts every file in it on the image, with nothing
  left out, including the license and `src/`. The files' bytes are unchanged; only the container differs (D4).
- **D3 - Verify the contents, not the archive.** GitLab may compress the same commit differently later, so
  an archive hash could fail on good files. The manifest gets a `distribution` record per set: `fileCount`,
  `unpackedSize`, `approxDownloadSize` and a `contentSha256` over the sorted list of `path + file sha256`. The check
  **reads the files back from the finished image**, so it also proves that the image was written correctly. The five ROMs keep their own hashes.
- **D4 - The distribution is kept as one `.cim` image per set: the base image** (R10), `<folder>/<setId>.cim`, for example `nextzxos-26.11.cim`.
  The archive is deleted once the image passes the check, and no unpacked folder is left behind.
  - Default folder: `<Klive home>/next-distro/`; in portable mode inside the portable data folder. The user may choose another.
    The chosen folder is kept in the settings and offered next time. Each set's location is recorded separately, so a later choice does not lose earlier
    downloads; a default location is stored as "default", not as a path, so a portable Klive can move.
  - Klive never overwrites a file it did not make: if `<setId>.cim` exists there and is not a good base image, the dialog says so and asks for another folder.
  - **Klive never writes to a base image after the check**, and the emulated machine never uses it directly. It is marked read-only.
- **D5 - One place answers "where is it".** A new `src/main/next-distro/nextDistributions.ts` owns the location,
  the state (`ready`, `missing`, `damaged`) and **reading a ROM out of the base image** (`machines/next/<rom>`, with `FatFileSystem`, as
  `checkNextSdCard` does now), checked against its hash and kept in memory. A ROM is no longer a file on disk, so a path rule is not enough:
  the main process's `readBinaryFile` and the CLI's file provider answer `roms/zxnext/<setId>/<rom>` for a ROM named in the manifest from this
  module. The emulator and the annotations then need no change of their own. A missing image gives a typed error, not "File does not exist".
- **D6 - The working card is a copy of the base image.** A model's card (`~/Klive/ks3-30303.cim`, ...) is made by copying the base image, and
  **Reset the Default Image** copies it again, offline. The image is built on the user's computer with Klive's FAT32 code
  (moved from `dev/scripts/build-next-sd-image.cjs` into `src/main/next-distro/`, used by both). `EXCLUDED` and
  `sdBaseImage.exclude` go away. Building runs in a worker, so the windows stay live. File dates on the image come from the archive.
- **D7 - The gate is the distribution, not the card.** A Next needs its set's ROMs even when the user has a working
  copy or a card of their own. **Every existing user sees the dialog once after updating**; their cards and
  the files on them are never touched.
- **D8 - Declining keeps the running machine.** At startup the stand-in is a Next model whose distribution is ready, else
  `FALLBACK_SESSION_MACHINE` (ZX Spectrum 48K). The saved machine and the project keep the Next. New projects still
  default to the Next; creating one opens the dialog.
- **D9 - Offline route.** The dialog also takes an archive the user downloaded (`.tar.gz` or `.zip`), or a base image (`.cim`) made by Klive on
  another computer of theirs. Both must pass D3. A wrong release is named in the message. A working card is not accepted, as its files may have changed.
- **D10 - ROM annotations stay.** The `.rom.dis` sidecars are Klive's own work (annotation rule D4) and hold labels,
  comments and addresses. Opening a Next ROM whose set is missing offers the download.
- **D11 - The FPGA boot ROM `bootrom_ab.bin` goes too.** It was not in the e-mail and comes from the GPLv3 FPGA
  sources, but Klive ships it without that notice. Its sidecar and menu entry go with it (Q2).
- **D12 - Tests and CI use the same source.** `npm run next-distro:fetch` makes the same base
  images in the git-ignored `.local/next-distro/`. CI caches it, keyed on the manifest. It is never uploaded as a workflow artifact.

## 5. The dialog

It replaces `nextSdDownload` and keeps its MVC structure. Draft (English) content:

> **ZX Spectrum Next system software**
>
> The ZX Spectrum Next (KS3, core 3.03.03) needs System/Next with NextZXOS 2.10a. It is a free download from SpecNext Ltd
> under the **Next License**. It is not part of Klive IDE, and Klive's MIT license does not cover it.
>
> Klive keeps it on your computer as an SD card image (`.cim`).
>
> Download: about 77 MB · Space needed: (measured in Phase 1)
>
> Folder: `~/Klive/next-distro`  **[Browse...] [Use default]**
>
> **[Download]** [Use a downloaded copy...] [Cancel]

(The sizes come from the manifest. The space needed is the archive, the base image and the model's working card together: about 355 MB for 26.11, of which about 280 MB stays.) The license name opens the license on SpecNext's GitLab.

**Checks before the download starts:** the folder can be written to, has room, and is not inside the
app. The working card goes to the Klive folder, so its room is checked there. If the chosen folder already holds a good base image of the set, Klive uses it and downloads nothing.

**Progress.** One overall bar, with the current step named under it:

| Step | Shown |
|---|---|
| 1. Downloading | `31.4 MB of about 77 MB · 2.1 MB/s · about 20 s left` |
| 2. Making the image | files done of the manifest's `fileCount` |
| 3. Checking | files read back from the image |
| 4. Making the SD card | MB copied; skipped when a working copy exists |

- The download total is approximate (§3). The bar stops at 99% of the step until the data ends; going over never shows more than 100%.
- No time estimate in the first few seconds. If nothing arrives for 30 seconds, the dialog says the connection is stalled; Cancel stays available.
- Progress reaches the dialog by the existing 200 ms poll of the main process.

**Cancel and failure.** The archive and the image are written as `<setId>.download.partial` and `<setId>.cim.partial`; the image gets its name only after step 3, so a stopped download never looks
complete. Cancel deletes both. A leftover from a crash is removed at the next start of a download. Each failure has its own message
(no connection, server error, disk full, no permission, wrong contents) with **Try again**, **Choose another folder** and the
offline route. If only step 4 fails, the base image is kept and the card is made again at the next start.

**When it opens:** choosing a Next in the Machine menu, a favourite or the Select Machine dialog; creating or opening a Next
project; starting Klive on a saved Next; switching to a Next model of another set; `--machine zxnext`. The two 3.03.03 models share one
download.

**Afterwards:** Machine > SD Card > *Downloaded SD Cards* becomes *System/Next Downloads*: size, location, Show in Folder, Delete.
An image that was moved or deleted opens the dialog again.

## 6. Phases

Phases 1 to 4 are each a commit or a small PR on the branch. **No release may be made from the branch between Phases 1 and 4.**

### Phase 0 - A private mirror, before any change: done (2027-01-02)
`https://github.com/Dotneteer/kliveide-archive`, private, Actions off. It holds the repository as it was at `7158b033b09`:

- `master`, the other branches and all tags, with full history and the same commit IDs as the original.
- **`website-gh-pages`: the latest 50 commits of `gh-pages`** (the author's choice; the original has 934). Their files are identical, but their commit IDs
  differ because the history is cut. The tip's file tree is the original's (`24fae9c1e29`).
- Not copied: releases and their installers, issues, PRs. Save the installers worth keeping **before Phase 5 deletes them**.

Rules for it:
- **Never push a branch named `gh-pages` there.** GitHub then publishes it as a public website by itself, even from a private repository. This happened during
  the copy, and the site with the SD cards was public for under half an hour before Pages was switched off and the branch renamed.
- Keep it private: it holds the Next ROMs and SD cards.
- To update it before Phase 6, push `master`, the other branches and the tags only, never `--mirror`.

### Phase 1 - The distribution service (no UI): done (2027-01-02)
`src/main/next-distro/`; nothing in the app calls it yet.

| File | What it does |
|---|---|
| `obtainDistribution.ts` | Checks the folder and its room, downloads or takes the user's file, makes and checks the image. Knows no settings |
| `imageJob.ts`, `distroWorker.ts`, `runDistroWorker.ts` | Making and checking an image, in a worker |
| `cardImage.ts`, `cimReader.ts`, `distroContents.ts` | The image builder, a reader that never opens an image for writing, the contents digest |
| `nextDistributions.ts` | Where each set is (setting `emuOptions.nextDistroLocations`), its state, and its ROMs |
| `plainFetch.ts` | The download client |

`npm run next-distro:fetch` runs the same code for developers; `npm run next-distro:record` writes a set's `distribution` record.

**Measured** (the author's Mac, 2027-01-02):

| Set | Files | Archive | Image | Download | Make the image | Check it |
|---|---|---|---|---|---|---|
| `nextzxos-2.08` | 1235 | 53.6 MB | 97.1 MB | 33 s | 0.6 s | 0.3 s |
| `nextzxos-2.10` | 1345 | 72.7 MB | 130.4 MB | 80 s | 0.7 s | 0.3 s |
| `nextzxos-26.11` | 1501 | 76.6 MB | 138.5 MB | 59 s | 0.8 s | 0.3 s |

Reading and checking a set's five ROMs takes 1 to 3 ms, so start-up does not get slower. All four Next models booted from copies of the new images.
Given the old card's files, the new builder gave the published 26.11 card byte for byte (before the fix to names below).

What the later phases must know:
- **GitLab refuses archives (HTTP 406) to Node's `fetch` and Electron's `net.fetch`**, which mark each request as a web page's (`Sec-Fetch-Mode`). A copy in GitLab's cache
  hides it. `plainFetch.ts` uses Node's HTTPS client and must stay. It does not use the system's proxy: a user behind one needs the offline route (D9), and the dialog should say so.
- **Base images are read-only files, and a copy inherits that**: the working card must be made writable (Phase 3). Klive's readers of a `.cim` other than `CimReader` try to open it for writing.
- Steps 2 and 3 of the dialog take about a second together; only the download needs a time estimate.
- `obtainDistribution` does not record the folder: the caller calls `recordDistribution` after success.
- **Two old bugs were fixed on the way, for the changeset:** a name that is 8.3 but for its spaces lost them on Next SD cards (`docs/cpm/BIOS API.txt` became `BIOSAPI.txt`, also on the cards
  Klive ships today and with `ncp`), and lower-case 8.3 names were listed in upper case by the Disk Explorer.
- `dev/scripts/build-next-sd-image.cjs` still makes the published cards; it goes in Phase 4 with them.

### Phase 2 - Reading the ROMs from it: done (2027-01-02)
1. Reading ROMs out of the base image (D5) in the main process and the CLI. The CLI reads the app's recorded location, accepts
   `--next-distro <folder>` (the folder with the `.cim` images), and otherwise stops with a message saying how to get it; it never downloads by itself.
2. `readNextRom()` and `nextSdBaseImage()` read the images in `.local/next-distro/`, with an error that names the fetch command. `nextRomFile()` returns a
   path, which no longer exists: its callers change to `readNextRom()` and it is removed. Move the direct readers
   (`test/annotations/nextRomDecoder.test.ts`, `_memory-helpers.ts`, `wasm-next-boot-trace.ts`, ...) to them.
3. CI: replace the `next-sd:fetch` steps in `test.yml`, `slow-tests.yml` and `release-artifacts.yml`. The release build needs no Next files at all.
4. Re-record what depends on the card's contents (boot traces, goldens), after looking at each difference: the card is now complete.

*Done when* every Next test passes with `src/public/roms/zxnext/**/*.rom` renamed away.

**Result.** With the 15 ROM files renamed away, the unit, fast and slow tiers and the 21 headless screen cases pass, the built app runs and debugs a Next project
(`boriel-ide-check.cjs next`), and the built command line runs one. No picture golden or boot trace changed.
- `distributionRoms.ts` (no settings, no Electron) reads and checks the ROMs; `nextRomOfPath()` in `romSets.ts` tells a distribution ROM by its public path. The main process,
  the unit-test worker (an extra reader: it gets the image paths with its job), the command line, the tests and the tools all use them.
- A development run without an image of the user's takes `.local/next-distro/` (`KLIVE_NEXT_DISTRO_DEV`; empty for none, which shows the "missing" state).
- **Two tests changed because the card did.** The published 2.08 card was not the clean release: it carried `.DS_Store` files, a changed `config.ini` and a CP/M drive
  (`nextzxos/cpm-a.p3d`), which NextZXOS mapped as A:. A new card has no A: until the user installs CP/M. So the boot reads 193 sectors, not 328, and the first `SAVE` takes longer.
- **Not done: `release-artifacts.yml` still runs `next-sd:fetch`.** `build:app` stages the installer's card from it; both go together in Phase 4.

What Phase 3 must know:
- Without the distribution, opening a Next project now ends in the message box "The project could not be loaded", naming the ROM that could not be read. D7 and D8 must catch it earlier.
- The working card is still made from the old cards (`src/main/next-sd/`, `writeCardFrom`), which check the old hashes.
- The command line finds the images through `~/Klive/klive.settings`; a portable Windows Klive keeps its settings elsewhere, so there it needs `--next-distro`.
- `npm run test:visual -- --tier browser` times out waiting for the program. It did so before this phase too.

### Phase 3 - The dialog and the gate: done (2027-01-02), not checked on Windows
1. The dialog of §5, with English texts and translator context (`npm run i18n:keys`).
2. Move the gate to the start of `setupZxSpectrumNext` (D7). Keep the card check after it.
3. The startup and project stand-in (D8).
4. Menus, "download needed" marks, the Downloads submenu, ROM annotation entries (D10), and a System/Next line in Help > About (R4).
5. Offer to delete the old `~/Klive/next-sd/` cards, which Klive no longer uses. Never delete them unasked.

*Tests:* controller tests for every state and failure; setup tests for first use, update with an existing card, a user's own card, decline, decline at
startup and a moved folder. Then a check in the running app on macOS, and on Windows for paths and permissions.

**Result.** In the built app on macOS, with no Next files at all: opening a Next project offers the download; the real 26.11 download took 29 seconds, left a read-only image and a
writable card, and the Next booted. Cancel leaves no file and the 48K running; starting Klive on a saved Next project asks once, runs the 48K, and keeps the project and the settings on the Next.
- **The dialog is shorter than §5's draft** (the author found the first version crowded; it did not fit the emulator window): one sentence with the sizes, one about the license with a *Show License*
  link, and the folder. The progress takes the folder's place during the work; *Use Default* appears for a changed folder, and the link to copy after a failed download.
- The code is `src/main/next-distro/` (`nextModelGate.ts`, `distroService.ts`, `distroJobs.ts`, `prepareModel.ts`, `workingCards.ts`) and `dialogs/nextDistro/`. The old download dialog and service are gone.
- The old cards are offered for deletion in Machine > SD Card > *System/Next Downloads*, only when there are any.
- A ROM annotation of a missing set offers the download from the menu and from `rom-ann-open`/`rom-ann-new`.
- A project the IDE reopens at startup waits for the session's machine (`startupMachine.ts`): the author's own project met "Machine controller not available" when the dialog stayed open a while.
- After a declined download, a message names the machine that runs instead and says why (`standInMessage.ts`), at startup and when opening a Next project.

What Phase 4 must know:
- **Windows is unchecked**: paths, permissions, the read-only image, and a portable Klive, whose data folder lies inside the program's folder (the "inside the app" check uses the resources folder there).
- Nothing in the app uses the installer's card, the ROM files or `next-sd:*` any more.
- The new texts are English only until `npm run i18n:todo`; the screenshot `get-started/next-sd-download.webp` shows the old dialog (its recipe already takes the new one).

### Phase 4 - Remove the files and add the notices: done (2027-01-02)
1. Delete the 15 distribution ROMs and the two `bootrom_ab.bin` files. Keep the distribution ROMs' sidecars.
2. Remove the `next-sd` entry of `extraResources`, `stage-next-sd.cjs`, and the `next-sd:*` and `next-roms:*` scripts that are no longer needed.
3. **A guard:** a test fails if a tracked file has the name or hash of a distribution ROM, or if a card image is tracked; a release step
   checks the same in the unpacked app. It replaces `check-packaged-sd-cards.cjs`.
4. `README.md`: the changes in "The README" below. `THIRD_PARTY_NOTICES.md`: the R4 statement, © SpecNext Ltd for System/Next and © Garry Lancaster for NextZXOS, with links.
5. Docs: `sd-card.mdx`, `next-models.mdx`, `first-next-program.mdx`, `command-line.mdx`, the landing page if it says a Next works out of the box, and new dialog
   screenshots. Translations go through their own workflow.
6. Update `dev/ai/zxnext-models.md` (D7, D9 and "Adding a model"), `AGENTS.md`, `dev/ai/release-guide.md` and the affected tests.
7. One changeset of type `breaking` or `feature` for the whole plan (Q4).

*Done when* `npm run build:check`, `test:fast`, `test:slow`, `doc:build` and `doc:check` pass, and a packaged build on a clean user account boots each Next model after its download.

**Result.** The 15 ROMs, the two boot ROMs (Q2), the installer's card and the `next-sd:*`/`next-roms:*` scripts are gone. All checks of *Done when* pass. A packaged macOS app, built
without the distribution and run on an empty home folder, downloaded each release from GitLab and booted all four Next models.
- **The guard** is `npm run next-files:check` (`dev/scripts/check-next-files.cjs`): a unit test on the tracked files, and a step of each release job on the packaged app, `.asar` included.
- **The build does not need the distribution**: the ROM annotation index takes the Next's page CRCs from the manifest.
- **A new ROM set** is recorded with `npm run next-distro:record -- <setId> --ref <ref>`, which replaces `next-roms:fetch`.
- **Still open:** Windows is unchecked; the dialog's texts are English only until the next `npm run i18n:todo`; and four files in `dev/` are byte-identical to files of the
  distribution, though not ROMs or cards and never shipped (Q5).

#### The README
A user should learn about the download before installing Klive, not from the dialog. Three changes:

1. **A section right after the installer paragraph of "Getting Started":**

   > ### ZX Spectrum Next: one extra download
   >
   > The ZX Spectrum Next needs its system software, **System/Next** with NextZXOS, which is **not part of Klive IDE**. The first time you select a
   > ZX Spectrum Next, Klive offers to download it (54 to 77 MB, depending on the model) from SpecNext's official
   > [GitLab repository](https://gitlab.com/thesmog358/tbblue) to your computer. You can choose the folder; Klive keeps the files there as an SD card image (`.cim`). You need to be online for this step only; you can
   > also use a copy of the same release that you downloaded yourself. All other machines work without this download.
   >
   > System/Next is a free download from [SpecNext Ltd](https://www.specnext.com) under the
   > [Next License](https://gitlab.com/thesmog358/tbblue/-/blob/master/LICENSE.md). Klive's MIT license does not cover it. NextZXOS is © Garry Lancaster.
   > [More about the Next's SD card](https://kliveide.net/en/guides/next/sd-card/)

2. **"At a Glance", Machines:** "ZX Spectrum Next" gets "(system software downloaded on first use)", linked to that section.
3. **Building from source:** one line after the commands: the ZX Spectrum Next tests need `npm run next-distro:fetch`; building and running Klive do not.

The README describes 0.74.0, and GitHub shows `master`'s README to everyone, so it reaches `master` with the release, not earlier.
Before the release, check the sizes against the manifest, and that the text agrees with the dialog and `sd-card.mdx`.

### Phase 5 - Release and clean-up (the author's steps, each confirmed first)
1. Release 0.74.0 and download it once as a user would.
2. Remove `next-sd/` from `gh-pages`, and its `clean-exclude` line from `deploy-doc.yml`. Klive 0.73.0 and older can then no
   longer download the 2.08 and 2.10 cards.
3. Published releases: 36 of the 58 (v0.32.0 to v0.73.0) have Next ROMs in their tagged source. Delete their installers and keep the release notes
   with a line pointing to 0.74.0. A script lists what it would delete first. This cannot be undone.
   **GitHub adds "Source code" archives to every release, and those still contain the ROMs** (Q1).
4. Write the e-mail to Phoebus (R5): "The e-mail to Phoebus" below. The author reviews and sends it.

#### The e-mail to Phoebus
Written last, when steps 1 to 3 are done, so that every line is already true. It follows his own three points, and each line says what was done and
where he can see it. Before it is written, check each item from outside: signed out of GitHub, and with Klive installed from the public 0.74.0 installer.

| He asked for | What the e-mail says | Where he can check |
|---|---|---|
| 1. SD card images off kliveide.net | Removed; nothing of System/Next is hosted | The three old addresses, `https://kliveide.net/next-sd/<setId>.cim.gz`, answer 404 |
| 1. SD card images out of the installer | Removed | The 0.74.0 installer; its resources have no `next-sd` folder |
| 1. ROM files out of the repository and Klive | Removed, with an automatic check against their return | `src/public/roms/zxnext` on `master`, which now holds only Klive's own annotations; the check's source file |
| 1. Releases already published | Installers of v0.32.0 to v0.73.0 removed, release notes kept | The releases page |
| 2. Download the complete, unchanged distribution | Klive downloads it from SpecNext's GitLab to the user's computer, checks that it is complete, keeps every file unchanged in one SD card image on that computer, and takes the ROMs and SD card contents from it | The steps below; the three commit links |
| 3. Statements | In the dialog, Help > About, the README, the documentation and `THIRD_PARTY_NOTICES.md` | A link to each, and a screenshot of the dialog |

It also contains:
- **The link to 0.74.0** at the top, and the request to add Klive IDE to the emulator list at the end.
- **How to try it in a few steps:** install, select ZX Spectrum Next, see the dialog, choose a folder, download, see NextZXOS start.
- **What is not done, said plainly:** old commits, and the "Source code" archives GitHub adds to old releases, still contain the ROMs, unless
  Q1 or Phase 6 settled it. He should hear this from us, not find it. Ask whether he is satisfied with that.
- **`bootrom_ab.bin`**, if it was removed (Q2): one line, as he did not ask for it.
- Q3, if it is still unanswered: will the pinned GitLab commits stay available?

Leave out anything not finished, or say that it is not finished. If Phase 6 is done later, send a short follow-up.

### Phase 6 - Optional: rewrite the Git history
Not promised in the e-mail. It is the only step that also cleans the "Source code" archives while keeping the tags.

1. Announce it, and merge or close open PRs (none on 2027-01-02). Bring the Phase 0 mirror up to date first; it is the backup.
2. In a fresh bare clone, use `git filter-repo` to remove every historical path of the Next ROMs (`src/public/roms/zxnext/**/*.rom`, the older
   `src/public/roms/en*.rom`), `bootrom_ab.bin`, the old SD images, and `next-sd/` on `gh-pages`. Build the path list from history by file hash as well as name, because the files have moved.
3. Check that no blob with a known hash is left, and that the current tree of `master` is unchanged.
4. Force-push all branches and tags, check the releases still match their tags, then ask GitHub Support to remove the cached old commits.
5. Everyone makes a fresh clone.

Every commit ID from June 2024 on changes, so links to those commits break.
**Forks are not changed (15 on 2027-01-02):** they keep the old history and the ROMs, GitHub may serve old commits through them, and a fork must be made again
before it can send a clean PR. So this phase reduces the exposure but cannot remove every copy.

## 7. Risks

| Risk | Answer |
|---|---|
| GitLab is down, slow or limits requests | Clear message, Try again, and the offline route (D9) |
| SpecNext rewrites its repository and a pinned commit disappears | A new pinned commit in a Klive update; the offline route works meanwhile. Ask Phoebus to keep them (Q3) |
| Users are offline at the first start after the update | Klive starts on another machine and keeps the saved one (D8) |
| CI fails because GitLab is unreachable | The cache; a new download only when the manifest changes |
| Old projects or tools use a path in `roms/zxnext/` | Reads of the ROMs by those names still work inside Klive and its CLI (D5); outside tools no longer find the files |
| A `.cim` image is damaged later | The ROM hashes catch it when a ROM is read; the dialog then offers a new download |
| A complete card boots differently from today's | Boot tests for every model in Phase 2 |

## 8. Open questions

- **Q1 (author):** What happens to the "Source code" archives of the 36 old releases? Keep them and tell Phoebus, delete the tags too, or do Phase 6.
  *Recommended:* tell him plainly when sending the link, and do Phase 6 if he objects.
- **Q2 (author, decided: removed):** Remove `bootrom_ab.bin` (D11), or keep it with a GPLv3 notice? *Recommended:* remove it in 0.74.0.
- **Q3 (Phoebus):** Is downloading from GitLab at a fixed commit the address he prefers, and will those commits stay?
  *Recommended:* ask now; the plan does not wait for the answer, as he named GitLab himself.
- **Q5 (author):** What about the four files in `dev/` that are also in the distribution: `dev/experiments/testprojects/disann/ScrollNutter.nex` and `nxmodplayer.nex`,
  `dev/research/NextZXOS_and_esxDOS_APIs.pdf` and `dev/research/nexload.asm`? *Recommended:* remove them before the release. No test reads them; `ScrollNutter.nex` is photographed by the `landing` screenshot recipe, which can take it from the distribution's image.
- **Q4 (author, decided: `feature`):** Changeset type. Every Next user must download once, and old versions lose two cards. *Recommended:* `feature`, with a highlight that says so.
