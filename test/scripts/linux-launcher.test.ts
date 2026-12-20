import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

/*
 * The Linux launcher (issue #1146): `build/after-pack.cjs` puts `build/linux/klive-ide-launcher.sh` in
 * place of Electron's binary, and the script adds `--no-sandbox` only where Chromium's user-namespace
 * sandbox cannot start. The binary is a stand-in that prints its arguments; /proc and `unshare` come
 * from the script's test hooks, so the cases run the same on macOS and on any Linux.
 */

const REPO = path.resolve(__dirname, "../..");
const LAUNCHER = path.join(REPO, "build", "linux", "klive-ide-launcher.sh");
const { installLinuxLauncher } = createRequire(__filename)(path.join(REPO, "build", "after-pack.cjs"));

const isWindows = process.platform === "win32";

let dir: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "klive-launcher-"));
});

afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

/** A packed app folder: the launcher as `klive-ide` and a `klive-ide.bin` that prints its arguments */
function appFolder(): string {
  const app = path.join(dir, "app");
  fs.mkdirSync(app);
  fs.copyFileSync(LAUNCHER, path.join(app, "klive-ide"));
  fs.chmodSync(path.join(app, "klive-ide"), 0o755);
  fs.writeFileSync(
    path.join(app, "klive-ide.bin"),
    '#!/bin/sh\nfor a in "$@"; do printf "[%s]\\n" "$a"; done\nprintf "node=%s\\n" "${ELECTRON_RUN_AS_NODE:-}"\n'
  );
  fs.chmodSync(path.join(app, "klive-ide.bin"), 0o755);
  return app;
}

/** A /proc folder with the given kernel switches */
function procFolder(kernel: Record<string, string>): string {
  const proc = path.join(dir, "proc");
  fs.mkdirSync(path.join(proc, "sys", "kernel"), { recursive: true });
  for (const [name, value] of Object.entries(kernel)) {
    fs.writeFileSync(path.join(proc, "sys", "kernel", name), `${value}\n`);
  }
  return proc;
}

type RunOptions = {
  kernel?: Record<string, string>;
  /** `true` (namespaces work), `false` (they fail) or a command that does not exist */
  unshare?: string;
  env?: Record<string, string>;
  /** Starts the launcher through another path, given the app folder (a symlink to it) */
  via?: (app: string) => string;
};

/** Runs the launcher and returns the arguments the binary got, and its ELECTRON_RUN_AS_NODE */
function run(args: string[], { kernel = {}, unshare = "true", env = {}, via }: RunOptions = {}) {
  const app = appFolder();
  const result = spawnSync(via ? via(app) : path.join(app, "klive-ide"), args, {
    encoding: "utf8",
    env: {
      PATH: process.env.PATH ?? "/usr/bin:/bin",
      KLIVE_LAUNCHER_PROC: procFolder(kernel),
      KLIVE_LAUNCHER_UNSHARE: unshare,
      ...env
    }
  });
  expect(result.status, result.stderr).toBe(0);
  const lines = result.stdout.split("\n").filter((l) => l !== "");
  const node = lines.pop()!.slice("node=".length);
  return { args: lines.map((l) => l.slice(1, -1)), node };
}

describe.skipIf(isWindows)("the Linux launcher", () => {
  it("adds --no-sandbox when AppArmor restricts user namespaces (Ubuntu 23.10+)", () => {
    const { args } = run(["--showide"], { kernel: { apparmor_restrict_unprivileged_userns: "1" } });
    expect(args).toEqual(["--no-sandbox", "--showide"]);
  });

  it("adds --no-sandbox when Debian's switch turns them off", () => {
    const { args } = run([], { kernel: { unprivileged_userns_clone: "0" } });
    expect(args).toEqual(["--no-sandbox"]);
  });

  it("adds --no-sandbox when a user namespace cannot be created", () => {
    const { args } = run(["a"], { unshare: "false" });
    expect(args).toEqual(["--no-sandbox", "a"]);
  });

  it("keeps the sandbox where user namespaces work", () => {
    const { args } = run(["--showide"], {
      kernel: { apparmor_restrict_unprivileged_userns: "0", unprivileged_userns_clone: "1" }
    });
    expect(args).toEqual(["--showide"]);
  });

  it("keeps the sandbox when there is no switch and no unshare to try", () => {
    const { args } = run(["x"], { unshare: "klive-no-such-command" });
    expect(args).toEqual(["x"]);
  });

  it("passes Node mode (the klive command line) through unchanged", () => {
    const { args, node } = run(["cli.js", "test", "--junit", "r.xml"], {
      kernel: { apparmor_restrict_unprivileged_userns: "1" },
      env: { ELECTRON_RUN_AS_NODE: "1" }
    });
    expect(args).toEqual(["cli.js", "test", "--junit", "r.xml"]);
    expect(node).toBe("1");
  });

  it("does not add --no-sandbox twice", () => {
    const { args } = run(["--no-sandbox", "x"], { kernel: { apparmor_restrict_unprivileged_userns: "1" } });
    expect(args).toEqual(["--no-sandbox", "x"]);
  });

  it("keeps arguments with spaces and empty ones intact", () => {
    const { args } = run(["/home/me/My Projects/game", "", "a  b"], {
      kernel: { apparmor_restrict_unprivileged_userns: "1" }
    });
    expect(args).toEqual(["--no-sandbox", "/home/me/My Projects/game", "", "a  b"]);
  });

  it("finds the binary when started through a symlink", () => {
    const { args } = run(["y"], {
      kernel: { apparmor_restrict_unprivileged_userns: "1" },
      via: (app) => {
        const link = path.join(dir, "usr-bin-klive-ide");
        fs.symlinkSync(path.join(app, "klive-ide"), link);
        return link;
      }
    });
    expect(args).toEqual(["--no-sandbox", "y"]);
  });
});

describe.skipIf(isWindows)("the afterPack hook", () => {
  function packed(): string {
    const app = path.join(dir, "linux-unpacked");
    fs.mkdirSync(app);
    fs.writeFileSync(path.join(app, "klive-ide"), "ELECTRON");
    return app;
  }

  it("moves the binary aside and installs the launcher, executable", () => {
    const app = packed();
    installLinuxLauncher(app, "klive-ide");
    expect(fs.readFileSync(path.join(app, "klive-ide.bin"), "utf8")).toBe("ELECTRON");
    expect(fs.readFileSync(path.join(app, "klive-ide"), "utf8")).toBe(fs.readFileSync(LAUNCHER, "utf8"));
    expect(fs.statSync(path.join(app, "klive-ide")).mode & 0o111).toBe(0o111);
  });

  it("can run twice without wrapping the launcher", () => {
    const app = packed();
    installLinuxLauncher(app, "klive-ide");
    installLinuxLauncher(app, "klive-ide");
    expect(fs.readFileSync(path.join(app, "klive-ide.bin"), "utf8")).toBe("ELECTRON");
  });

  it("refuses an executable name the launcher does not start", () => {
    expect(() => installLinuxLauncher(packed(), "klive")).toThrow(/expects the executable "klive-ide"/);
  });

  it("leaves other platforms alone", async () => {
    const afterPack = createRequire(__filename)(path.join(REPO, "build", "after-pack.cjs"));
    const app = packed();
    await afterPack({ electronPlatformName: "darwin", appOutDir: app, packager: { executableName: "klive-ide" } });
    expect(fs.existsSync(path.join(app, "klive-ide.bin"))).toBe(false);
  });
});
