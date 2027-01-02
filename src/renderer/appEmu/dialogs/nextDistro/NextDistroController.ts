import { LatestRun } from "@mvc/core/LatestRun";
import { UiController } from "@mvc/core/UiController";
import { messageOf } from "@mvc/core/errors";
import type { NextDistroDialogData } from "@common/zxnext/nextDistribution";

import type { NextDistroIntent } from "./NextDistroIntents";
import {
  initialState,
  reduce,
  type NextDistroEvent,
  type NextDistroSource,
  type NextDistroState
} from "./NextDistroModel";
import { POLL_MS, type NextDistroPorts } from "./NextDistroPorts";
import { selectViewModel, type NextDistroViewModel } from "./NextDistroViewModel";

/**
 * Orchestrates the ZX Spectrum Next system software dialog: the main process does the work, the controller
 * starts it, polls its progress, and closes the dialog with "ready" once the distribution is here. No React,
 * no DOM.
 */
export class NextDistroController extends UiController<
  NextDistroState,
  NextDistroIntent,
  NextDistroEvent,
  NextDistroViewModel
> {
  private readonly pollRun = new LatestRun();
  /** A system picker is open: nothing else may start behind it */
  private picking = false;

  constructor(private readonly ports: NextDistroPorts, data: NextDistroDialogData) {
    super(initialState(data), reduce, selectViewModel);
  }

  protected async handle(intent: NextDistroIntent): Promise<void> {
    switch (intent.type) {
      case "downloadRequested":
        if (this.idle) await this.work("download");
        return;
      case "copyRequested": {
        const file = await this.pick(() => this.ports.service.pickCopy());
        if (file && this.idle) await this.work("copy", file);
        return;
      }
      case "browseRequested": {
        const folder = await this.pick(() => this.ports.service.pickFolder(this.state.folder));
        if (folder && this.idle) this.emit({ type: "folderChosen", folder });
        return;
      }
      case "defaultFolderRequested":
        if (this.idle) this.emit({ type: "folderChosen", folder: this.state.data.defaultFolder });
        return;
      case "licenseRequested":
        await this.ports.service.showLicense();
        return;
      case "copyUrlRequested":
        await this.ports.clipboard.writeText(this.state.data.url);
        this.emit({ type: "urlCopied" });
        return;
      case "closeRequested":
        await this.close();
        return;
    }
  }

  private get idle(): boolean {
    return this.state.phase !== "working" && !this.picking;
  }

  private async pick(ask: () => Promise<string | undefined>): Promise<string | undefined> {
    if (!this.idle) return undefined;
    this.picking = true;
    try {
      return await ask();
    } finally {
      this.picking = false;
    }
  }

  private async work(source: NextDistroSource, file?: string): Promise<void> {
    const { service, clock, close } = this.ports;
    const { modelId, setId } = this.state.data;
    const run = this.pollRun.begin();
    this.emit({ type: "started", source, now: clock.now() });
    try {
      await service.start(modelId, this.state.folder, file);
      while (run.isCurrent()) {
        await clock.wait(POLL_MS);
        if (!run.isCurrent()) return;
        const status = await service.status(setId);
        if (!run.isCurrent()) return;
        switch (status.state) {
          case "running":
            this.emit({ type: "polled", progress: status.progress, now: clock.now() });
            break;
          case "done":
            close.close("ready");
            return;
          case "failed":
            this.emit({ type: "failed", error: status.error });
            return;
          case "cancelled":
          case "idle":
            // --- Cancelled from elsewhere (the dialog's own cancel closed it already)
            this.emit({ type: "failed", error: { kind: "cancelled", message: "" } });
            return;
        }
      }
    } catch (error) {
      if (run.isCurrent()) this.emit({ type: "failed", error: { kind: "failed", message: messageOf(error) } });
    }
  }

  /** Cancel, the X and Escape: the work is stopped, and leaves no unfinished file */
  private async close(): Promise<void> {
    if (this.picking) return;
    if (this.state.phase === "working") {
      this.pollRun.cancelAll();
      try {
        await this.ports.service.cancel(this.state.data.setId);
      } catch {
        // --- The dialog closes either way; work that could not be stopped finishes on its own
      }
    }
    this.ports.close.close("declined");
  }

  dispose(): void {
    this.pollRun.cancelAll();
    super.dispose();
  }
}
