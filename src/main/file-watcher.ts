import fs from "fs";
import path from "path";
import { mainStore } from "./main-store";
import { AppState } from "@state/AppState";
import { Store } from "@state/redux-light";
import { incExploreViewVersionAction } from "@state/actions";
import { broadcastToIdeRenderers } from "./floating-windows-host";

/** How long the folder must be quiet before the changed files are reported: a save is several events */
export const FILE_CHANGE_SETTLE_MS = 150;

/** A folder that never gets quiet (a long build) still reports this often */
export const FILE_CHANGE_MAX_WAIT_MS = 1000;

/**
 * Receives the files changed on disk: absolute paths with forward slashes, as the explorer spells
 * them. `undefined` means the system could not tell which files changed, so any of them may have.
 */
export type FilesChangedListener = (files: string[] | undefined) => void;

/**
 * Watches the open folder. New, renamed and deleted items refresh the explorer; every changed file is
 * reported to the IDE, which reloads the ones it holds. The IDE's own saves are reported too: the IDE
 * tells them apart by comparing the file with what it has (`ProjectService.syncFilesWithDisk`).
 */
export class FileChangeWatcher {
  private _watcher: fs.FSWatcher | null = null;
  private readonly _changed = new Set<string>();
  private _anyChanged = false;
  private _firstChangeAt = 0;
  private _timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly store: Store<AppState>,
    private readonly onFilesChanged: FilesChangedListener
  ) {}

  /**
   * Start watching the changes in the specified folder
   * @param folder Folder to watch
   */
  startWatching(folder: string): void {
    this.stopWatching();
    try {
      this._watcher = fs.watch(
        folder,
        {
          recursive: true,
          persistent: true
        },
        (event, filename) => {
          // --- A .bas rewritten in place may have changed between source text and a tokenised HT-1080Z
          // --- program: the refreshed tree sniffs it again (`dev/plans/HT1080Z_TAPE_VIEWERS_PLAN.md` D2)
          if (event === "rename" || (event === "change" && /\.bas$/i.test(String(filename ?? "")))) {
            this.store.dispatch(incExploreViewVersionAction(), "main");
          }
          // --- An editor may save by renaming a new file over the old one, so a rename counts, too
          this.fileChanged(folder, filename);
        }
      );
      // --- Without a handler, a watch that fails later (the folder is removed) would stop the app
      this._watcher.on("error", (err) => {
        console.error(`Watching ${folder} failed`, err);
        this.stopWatching();
      });
    } catch (err) {
      // --- The folder can be used without the watch: the explorer's Refresh reads it again
      console.error(`Cannot watch ${folder}`, err);
    }
  }

  stopWatching(): void {
    if (this._timer) clearTimeout(this._timer);
    this._timer = undefined;
    this._changed.clear();
    this._anyChanged = false;
    if (this._watcher) {
      this._watcher.close();
      this._watcher = null;
    }
  }

  private fileChanged(folder: string, filename: string | null): void {
    if (filename) {
      this._changed.add(path.join(folder, filename).replace(/\\/g, "/"));
    } else {
      this._anyChanged = true;
    }
    const now = Date.now();
    if (this._timer) {
      clearTimeout(this._timer);
    } else {
      this._firstChangeAt = now;
    }
    const remaining = this._firstChangeAt + FILE_CHANGE_MAX_WAIT_MS - now;
    this._timer = setTimeout(
      () => this.report(),
      Math.max(0, Math.min(FILE_CHANGE_SETTLE_MS, remaining))
    );
  }

  private report(): void {
    this._timer = undefined;
    const files = this._anyChanged ? undefined : [...this._changed];
    this._changed.clear();
    this._anyChanged = false;
    this.onFilesChanged(files);
  }
}

export const fileChangeWatcher = new FileChangeWatcher(mainStore, (files) => {
  void Promise.resolve()
    .then(() => broadcastToIdeRenderers((api) => api.filesChangedOnDisk(files)))
    .catch(() => {
      // --- No IDE window to tell: it reads the files when it opens them
    });
});
