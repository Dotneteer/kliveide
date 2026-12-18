import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { machineRegistry } from "@common/machines/machine-registry";

// --- Issue #1744: v0.70.0 registered the `c64` machine but shipped no `project-templates/c64`
// --- folder, so `newp c64 <name>` (and the New Project dialog) could not create a project.
// --- Every machine the IDE offers must ship its default template.
const TEMPLATES = path.join(__dirname, "../../src/public/project-templates");

describe("project templates", () => {
  it.each(machineRegistry.map((m) => m.machineId))("%s ships a default template", (machineId) => {
    const folder = path.join(TEMPLATES, machineId, "default");
    expect(fs.existsSync(folder), `missing ${folder}`).toBe(true);
    expect(fs.existsSync(path.join(folder, "build.ksx")), `missing build.ksx in ${folder}`).toBe(true);
  });
});
