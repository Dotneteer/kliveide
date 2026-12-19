import { describe, expect, it, vi } from "vitest";

import { t } from "@common/i18n/i18n";
import { NEW_PROJECT_FOLDER_SETTINGS_KEY } from "@renderer/appIde/dialogs/newProject/NewProjectModel";

const CREATE_ERROR_TITLE = () => t("dialog.newProject.error.title");

import { deferred } from "../../mvc/deferred";
import {
  anEnv,
  createNewProjectDialog,
  fillForm,
  openNewProjectDialog,
  rejectingValidation
} from "./fakes";
import { expectConsole } from "../../expectedConsole";

describe("NewProjectController — opening", () => {
  it("loads the templates of the machine it opened on", async () => {
    const h = await openNewProjectDialog();

    expect(h.ports.service.getTemplateDirectories).toHaveBeenCalledWith("sp48");
    expect(h.vm.template.options.map((option) => option.value)).toEqual([
      "default",
      "advanced"
    ]);
    expect(h.vm.template.loading).toBe(false);
  });

  it("shows the template list as loading while it is fetched", async () => {
    const gate = deferred<string[]>();
    const h = createNewProjectDialog({
      service: { getTemplateDirectories: () => gate.promise }
    });

    void h.send({ type: "opened" });
    expect(h.vm.template.loading).toBe(true);

    gate.resolve(["default"]);
    await h.settle();
    expect(h.vm.template.loading).toBe(false);
  });

  it("survives a template lookup that fails", async () => {
    // --- The old effect had no failure path: a rejection escaped as an
    // --- unhandled promise and left the dialog loading forever.
    const h = await openNewProjectDialog({
      service: {
        getTemplateDirectories: async () => {
          throw new Error("no templates directory");
        }
      }
    });

    expect(h.vm.template.loading).toBe(false);
    expect(h.vm.template.options).toEqual([]);
  });
});

describe("NewProjectController — choosing a machine", () => {
  it("reloads the templates for the machine that was picked", async () => {
    const h = await openNewProjectDialog();

    await h.dispatch({ type: "machineTypeSelected", machineId: "z88" });

    // --- The type's first model: no machine runs and there are no favourites here
    expect(h.state).toMatchObject({ machineId: "z88", modelId: "OZ50" });
    expect(h.ports.service.getTemplateDirectories).toHaveBeenLastCalledWith("z88");
  });

  it("keeps the chosen template when the new machine also offers it", async () => {
    const h = await openNewProjectDialog();
    await h.dispatch({ type: "templateSelected", templateId: "advanced" });

    await h.dispatch({ type: "machineTypeSelected", machineId: "z88" });

    expect(h.vm.template.value).toBe("advanced");
  });

  it("falls back to the default when the new machine does not offer it", async () => {
    const h = await openNewProjectDialog();
    await h.dispatch({ type: "templateSelected", templateId: "advanced" });
    h.ports.service.getTemplateDirectories.mockResolvedValue(["default", "zxbasic"]);

    await h.dispatch({ type: "machineTypeSelected", machineId: "z88" });

    expect(h.vm.template.value).toBe("default");
  });

  it("ignores a template list that a newer machine has superseded", async () => {
    // --- Switching machines twice quickly used to let the first machine's
    // --- templates land on the second machine's dropdown, because the old
    // --- effect's `cancelled` flag only covered unmount, not overtaking.
    const slow = deferred<string[]>();
    const fast = deferred<string[]>();
    const h = createNewProjectDialog();
    h.ports.service.getTemplateDirectories
      .mockReturnValueOnce(slow.promise)
      .mockReturnValueOnce(fast.promise);

    void h.send({ type: "machineTypeSelected", machineId: "z88" });
    void h.send({ type: "machineTypeSelected", machineId: "spp3e" });

    fast.resolve(["floppy-template"]);
    slow.resolve(["z88-template"]);
    await h.settle();

    expect(h.vm.template.options.map((option) => option.value)).toEqual(["floppy-template"]);
  });
});

describe("NewProjectController — machine types and models", () => {
  it("starts a picked type on its default model: the running one, else a favourite", async () => {
    const h = await openNewProjectDialog({
      context: {
        running: { machineId: "zx81", modelId: "zx81-1k" },
        favorites: [{ machineId: "spp3e", modelId: "plus3-fdd1" }]
      }
    });
    expect(h.state).toMatchObject({ machineId: "zx81", modelId: "zx81-1k" });

    await h.dispatch({ type: "machineTypeSelected", machineId: "spp3e" });
    expect(h.state.modelId).toBe("plus3-fdd1");

    await h.dispatch({ type: "machineTypeSelected", machineId: "zx81" });
    expect(h.state.modelId).toBe("zx81-1k");
  });

  it("changes only the model when a model is picked", async () => {
    const h = await openNewProjectDialog();
    await h.dispatch({ type: "machineTypeSelected", machineId: "sp128" });
    const calls = h.ports.service.getTemplateDirectories.mock.calls.length;

    await h.dispatch({ type: "modelSelected", modelId: "pentagon" });

    expect(h.state).toMatchObject({ machineId: "sp128", modelId: "pentagon" });
    expect(h.ports.service.getTemplateDirectories.mock.calls.length).toBe(calls);
  });

  it("drops the types without templates from the list", async () => {
    const h = await openNewProjectDialog({
      service: { getTemplateDirectories: async (id: string) => (id === "unknown" ? [] : ["default"]) }
    });

    expect(h.vm.machineType.options.map((o) => o.value)).not.toContain("unknown");
    expect(h.vm.machineType.options.map((o) => o.value)).toContain("zx81");
  });

  it("keeps a type whose template lookup fails", async () => {
    const h = await openNewProjectDialog({
      service: {
        getTemplateDirectories: async (id: string) => {
          if (id === "z88") throw new Error("unreadable");
          return ["default"];
        }
      }
    });

    expect(h.vm.machineType.options.map((o) => o.value)).toContain("z88");
  });

  it("moves to a type with templates when it opened over one without", async () => {
    const h = await openNewProjectDialog({
      context: { running: { machineId: "unknown" }, favorites: [] },
      service: { getTemplateDirectories: async (id: string) => (id === "unknown" ? [] : ["default"]) }
    });

    expect(h.state.machineId).toBe("sp48");
    expect(h.vm.template.options.map((o) => o.value)).toEqual(["default"]);
  });
});

describe("NewProjectController — the folder picker", () => {
  it("fills the folder from the picker", async () => {
    const h = await openNewProjectDialog({ pickFolder: "/picked" });

    await h.dispatch({ type: "selectFolderRequested" });

    expect(h.ports.files.pickFolder).toHaveBeenCalledWith(NEW_PROJECT_FOLDER_SETTINGS_KEY);
    expect(h.vm.projectFolder.value).toBe("/picked");
  });

  it("leaves the folder alone when the picker is dismissed", async () => {
    const h = await openNewProjectDialog();
    await fillForm(h, { folder: "/kept" });

    await h.dispatch({ type: "selectFolderRequested" });

    expect(h.vm.projectFolder.value).toBe("/kept");
  });
});

describe("NewProjectController — creating a project", () => {
  it("runs the whole sequence in order and hands the result back", async () => {
    const order: string[] = [];
    const h = await openNewProjectDialog({
      service: {
        createProject: async () => {
          order.push("create");
          return "/projects/MyProject";
        },
        openFolder: async () => {
          order.push("open");
          return undefined;
        },
        ensureProjectLoaded: async () => {
          order.push("project");
        },
        ensureWorkspaceLoaded: async () => {
          order.push("workspace");
        },
        loadBuildRoots: async () => {
          order.push("buildRoots");
          return ["code/main.kz80.asm"];
        }
      }
    });
    await fillForm(h, { name: "MyProject", folder: "/projects" });

    await h.dispatch({ type: "createRequested" });

    expect(order).toEqual(["create", "open", "project", "workspace", "buildRoots"]);
    // --- The waits are for the new project: the one open before it is still loaded at first
    expect(h.ports.service.ensureProjectLoaded).toHaveBeenCalledWith("/projects/MyProject");
    expect(h.ports.service.ensureWorkspaceLoaded).toHaveBeenCalledWith("/projects/MyProject");
    expect(h.ports.service.createProject).toHaveBeenCalledWith({
      machineId: "sp48",
      modelId: "pal",
      templateId: "default",
      projectName: "MyProject",
      projectFolder: "/projects"
    });
    expect(h.ports.service.navigateTo).toHaveBeenCalledWith("code/main.kz80.asm");
    expect(h.ports.close.created).toHaveBeenCalledWith(
      expect.objectContaining({ projectName: "MyProject" })
    );
  });

  it("navigates nowhere when the new project has no build root", async () => {
    const h = await openNewProjectDialog({ service: { loadBuildRoots: async () => [] } });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.navigateTo).not.toHaveBeenCalled();
    // --- Still a success: a project without a build root is a valid project.
    expect(h.ports.close.created).toHaveBeenCalled();
  });

  it("refuses an incomplete form even when asked directly", async () => {
    const h = await openNewProjectDialog();

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.createProject).not.toHaveBeenCalled();
  });

  it("refuses a form the rules reject", async () => {
    const h = await openNewProjectDialog({
      env: anEnv({ validation: rejectingValidation({ isValidFilename: () => false }) })
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.createProject).not.toHaveBeenCalled();
  });
});

describe("NewProjectController — a name that is already taken (issue #1768)", () => {
  const takenAt = (path: string, name = "MyProject") => async (projectName: string) =>
    projectName === name ? path : undefined;

  it("says so under the name field while the user types, and blocks Create", async () => {
    const h = await openNewProjectDialog({
      service: { getExistingProjectFolder: takenAt("/projects/MyProject") }
    });

    await fillForm(h, { name: "MyProject", folder: "/projects" });

    expect(h.ports.service.getExistingProjectFolder).toHaveBeenLastCalledWith("MyProject", "/projects");
    expect(h.vm.projectName.error).toBe(
      t("dialog.newProject.error.nameTaken", { path: "/projects/MyProject" })
    );
    expect(h.vm.submitEnabled).toBe(false);
  });

  it("clears the message once the name is free", async () => {
    const h = await openNewProjectDialog({
      service: { getExistingProjectFolder: takenAt("/projects/MyProject") }
    });
    await fillForm(h, { name: "MyProject" });

    await h.dispatch({ type: "projectNameEdited", name: "MyProject2" });

    expect(h.vm.projectName.error).toBeUndefined();
    expect(h.vm.submitEnabled).toBe(true);
  });

  it("checks again when the folder changes, from the field or the picker", async () => {
    const h = await openNewProjectDialog({
      pickFolder: "/elsewhere",
      service: {
        getExistingProjectFolder: async (name: string, folder: string) =>
          folder === "/elsewhere" ? `${folder}/${name}` : undefined
      }
    });
    await fillForm(h, { name: "MyProject", folder: "/projects" });
    expect(h.vm.projectName.error).toBeUndefined();

    await h.dispatch({ type: "selectFolderRequested" });

    expect(h.vm.projectName.error).toBe(
      t("dialog.newProject.error.nameTaken", { path: "/elsewhere/MyProject" })
    );
  });

  it("does not ask about a name the rules reject", async () => {
    const h = await openNewProjectDialog({
      env: anEnv({ validation: rejectingValidation({ isValidFilename: () => false }) })
    });

    await fillForm(h);

    expect(h.ports.service.getExistingProjectFolder).not.toHaveBeenCalled();
  });

  it("ignores an answer for a name the user has already typed past", async () => {
    const slow = deferred<string | undefined>();
    const h = await openNewProjectDialog({
      service: {
        getExistingProjectFolder: (name: string) =>
          name === "My" ? slow.promise : Promise.resolve(undefined)
      }
    });

    void h.send({ type: "projectNameEdited", name: "My" });
    void h.send({ type: "projectNameEdited", name: "MyProject" });
    slow.resolve("/projects/My");
    await h.settle();

    expect(h.vm.projectName.error).toBeUndefined();
    expect(h.vm.submitEnabled).toBe(true);
  });

  it("leaves the name unmarked when the lookup fails", async () => {
    const h = await openNewProjectDialog({
      service: {
        getExistingProjectFolder: async () => {
          throw new Error("no IPC");
        }
      }
    });

    await fillForm(h);

    expect(h.vm.projectName.error).toBeUndefined();
    expect(h.vm.submitEnabled).toBe(true);
  });

  it("shows a folder that appeared after typing under the name, not in an error box", async () => {
    let taken = false;
    const h = await openNewProjectDialog({
      service: {
        getExistingProjectFolder: async () => (taken ? "/projects/MyProject" : undefined)
      }
    });
    await fillForm(h);
    expect(h.vm.submitEnabled).toBe(true);
    taken = true;

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.createProject).not.toHaveBeenCalled();
    expect(h.ports.service.notify).not.toHaveBeenCalled();
    expect(h.ports.close.created).not.toHaveBeenCalled();
    expect(h.vm.projectName.error).toBe(
      t("dialog.newProject.error.nameTaken", { path: "/projects/MyProject" })
    );
    expect(h.vm.submitting).toBe(false);
  });
});

describe("NewProjectController — when a step fails", () => {
  it("stops after a failed creation and reports it", async () => {
    const consoleError = expectConsole("error");
    const h = await openNewProjectDialog({
      service: {
        createProject: async () => {
          throw new Error("disk full");
        }
      }
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.openFolder).not.toHaveBeenCalled();
    expect(h.ports.service.notify).toHaveBeenCalledWith("error", CREATE_ERROR_TITLE(), "disk full");
    expect(h.ports.close.created).not.toHaveBeenCalled();
    // --- The dialog stays open with what the user typed still in it.
    expect(h.vm.projectName.value).toBe("MyProject");
    expect(h.vm.submitEnabled).toBe(true);
    expect(consoleError).toHaveBeenCalledWith(
      "New Klive project creation failed",
      expect.objectContaining({ message: "disk full" })
    );
  });

  it("treats a folder that reports a problem as a failure", async () => {
    const consoleError = expectConsole("error");
    // --- The main process reports this one as a value, not a rejection, so it
    // --- would otherwise sail straight past.
    const h = await openNewProjectDialog({
      service: { openFolder: async () => "no such directory" }
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.ensureProjectLoaded).not.toHaveBeenCalled();
    expect(h.ports.service.notify).toHaveBeenCalledWith(
      "error",
      CREATE_ERROR_TITLE(),
      "Error opening folder: no such directory"
    );
    expect(h.ports.close.created).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith(
      "New Klive project creation failed",
      expect.objectContaining({ message: "Error opening folder: no such directory" })
    );
  });

  it("stops after the project fails to load", async () => {
    const consoleError = expectConsole("error");
    const h = await openNewProjectDialog({
      service: {
        ensureProjectLoaded: async () => {
          throw new Error("project is corrupt");
        }
      }
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.ensureWorkspaceLoaded).not.toHaveBeenCalled();
    expect(h.ports.service.notify).toHaveBeenCalledWith(
      "error",
      CREATE_ERROR_TITLE(),
      "project is corrupt"
    );
    expect(consoleError).toHaveBeenCalledWith(
      "New Klive project creation failed",
      expect.objectContaining({ message: "project is corrupt" })
    );
  });

  it("reports a step that overran its budget", async () => {
    const consoleError = expectConsole("error");
    const h = await openNewProjectDialog({
      timeoutMs: 10,
      service: { createProject: () => new Promise<string>(() => undefined) }
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    expect(h.ports.service.notify).toHaveBeenCalledWith(
      "error",
      CREATE_ERROR_TITLE(),
      "Creating the Klive project timed out after 0.01 seconds."
    );
    // --- And the dialog comes back to life rather than staying stuck busy.
    expect(h.vm.submitting).toBe(false);
    expect(consoleError).toHaveBeenCalledWith(
      "New Klive project creation failed",
      expect.objectContaining({ message: "Creating the Klive project timed out after 0.01 seconds." })
    );
  });

  it("does not let a failing message box replace the failure it reports", async () => {
    const consoleError = expectConsole("error");
    const h = await openNewProjectDialog({
      service: {
        createProject: async () => {
          throw new Error("disk full");
        },
        notify: async () => {
          throw new Error("no window to show it in");
        }
      }
    });
    await fillForm(h);

    await h.dispatch({ type: "createRequested" });

    // --- The dialog is still usable, which is the point: the second failure
    // --- must not take the first one's place or wedge the form.
    expect(h.vm.submitting).toBe(false);
    expect(h.vm.submitEnabled).toBe(true);
    // --- Both failures are logged, the original one first.
    expect(consoleError).toHaveBeenCalledWith(
      "New Klive project creation failed",
      expect.objectContaining({ message: "disk full" })
    );
    expect(consoleError).toHaveBeenCalledWith(
      "Displaying the new project error failed",
      expect.objectContaining({ message: "no window to show it in" })
    );
  });
});

describe("NewProjectController — work in flight", () => {
  it("shows the form as submitting while the sequence runs", async () => {
    const gate = deferred<string>();
    const h = await openNewProjectDialog({ service: { createProject: () => gate.promise } });
    await fillForm(h);

    void h.send({ type: "createRequested" });
    expect(h.vm.submitting).toBe(true);
    expect(h.vm.submitEnabled).toBe(false);

    gate.resolve("/projects/MyProject");
    await h.settle();
    expect(h.vm.submitting).toBe(false);
  });

  it("creates once when Create is pressed twice", async () => {
    const gate = deferred<string>();
    const h = await openNewProjectDialog({ service: { createProject: () => gate.promise } });
    await fillForm(h);

    void h.send({ type: "createRequested" });
    void h.send({ type: "createRequested" });
    gate.resolve("/projects/MyProject");
    await h.settle();

    expect(h.ports.service.createProject).toHaveBeenCalledTimes(1);
    expect(h.ports.close.created).toHaveBeenCalledTimes(1);
  });

  it("creates the project as it was described when Create was pressed", async () => {
    const gate = deferred<string>();
    const h = await openNewProjectDialog({ service: { createProject: () => gate.promise } });
    await fillForm(h, { name: "First" });

    void h.send({ type: "createRequested" });
    // --- `send`, not `dispatch`: dispatch drains every pending handler, and the
    // --- creation it would wait for is the one this test is holding open.
    await h.send({ type: "projectNameEdited", name: "Second" });

    gate.resolve("/projects/First");
    await h.settle();

    expect(h.ports.close.created).toHaveBeenCalledWith(
      expect.objectContaining({ projectName: "First" })
    );
  });

  it("does not settle a dialog that was torn down mid-sequence", async () => {
    const gate = deferred<string>();
    const h = await openNewProjectDialog({ service: { createProject: () => gate.promise } });
    await fillForm(h);

    void h.send({ type: "createRequested" });
    // --- Torn down while the project is being created (the name check before it has passed)
    await vi.waitFor(() => expect(h.ports.service.createProject).toHaveBeenCalled());
    h.dispose();
    gate.resolve("/projects/MyProject");
    await h.settle();

    expect(h.ports.close.created).not.toHaveBeenCalled();
    expect(h.ports.service.navigateTo).not.toHaveBeenCalled();
  });

  it("does not report a failure to a dialog that was torn down", async () => {
    const gate = deferred<string>();
    const h = await openNewProjectDialog({ service: { createProject: () => gate.promise } });
    await fillForm(h);

    void h.send({ type: "createRequested" });
    // --- Torn down while the project is being created (the name check before it has passed)
    await vi.waitFor(() => expect(h.ports.service.createProject).toHaveBeenCalled());
    h.dispose();
    gate.reject(new Error("disk full"));
    await h.settle();

    expect(h.ports.service.notify).not.toHaveBeenCalled();
  });

  it("survives a dispose/activate cycle and still creates", async () => {
    const h = await openNewProjectDialog();
    h.controller.dispose();
    h.controller.activate();

    await fillForm(h);
    await h.dispatch({ type: "createRequested" });

    expect(h.ports.close.created).toHaveBeenCalled();
  });
});

describe("NewProjectController — closing", () => {
  it("cancels without creating anything", async () => {
    const h = await openNewProjectDialog();
    await fillForm(h);

    await h.dispatch({ type: "cancelRequested" });

    expect(h.ports.close.cancelled).toHaveBeenCalledTimes(1);
    expect(h.ports.service.createProject).not.toHaveBeenCalled();
  });
});

describe("NewProjectController — environment", () => {
  it("re-validates against a rule set that arrived while the dialog was open", async () => {
    const h = await openNewProjectDialog();
    await fillForm(h);
    expect(h.vm.submitEnabled).toBe(true);

    await h.dispatch({
      type: "environmentChanged",
      env: anEnv({ validation: rejectingValidation({ isValidFilename: () => false }) })
    });

    expect(h.vm.submitEnabled).toBe(false);
  });

  it("keeps the same view model when an unchanged environment is pushed in", async () => {
    const h = await openNewProjectDialog();
    const before = h.vm;

    await h.dispatch({ type: "environmentChanged", env: { validation: h.env.validation } });

    expect(h.vm).toBe(before);
  });
});

describe("a model that needs a download first (NEXT_SD_CARDS_PLAN phase 5)", () => {
  it("is marked in the model list with the download's size", async () => {
    const h = await openNewProjectDialog({
      service: { getModelsNeedingDownload: async () => ({ "zxnext/ks2-30204": 58_595_114 }) }
    });
    await h.dispatch({ type: "machineTypeSelected", machineId: "zxnext" });
    const labels = Object.fromEntries(h.vm.model.options.map((o) => [o.value, o.label]));
    expect(labels["ks2-30204"]).toBe("ZX Spectrum Next (KS2, core 3.02.04) (download needed, 58.6 MB)");
    expect(labels["ks3-30303"]).toBe("ZX Spectrum Next (KS3, core 3.03.03)");
  });

  it("lists the models plain when the answer does not come", async () => {
    const h = await openNewProjectDialog({
      service: { getModelsNeedingDownload: async () => Promise.reject(new Error("no main process")) }
    });
    await h.dispatch({ type: "machineTypeSelected", machineId: "zxnext" });
    expect(h.vm.model.options.every((o) => !o.label.includes("download needed"))).toBe(true);
  });
});
