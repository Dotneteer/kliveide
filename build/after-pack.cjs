/*
 * electron-builder's afterPack hook (package.json `build.afterPack`).
 *
 * Linux: renames Electron's binary to `<executable>.bin` and puts `build/linux/klive-ide-launcher.sh`
 * in its place, which adds `--no-sandbox` where Chromium's sandbox cannot start (issue #1146; the
 * script's header says when). Runs before the AppImage is made, so AppRun, the desktop entry and the
 * `klive` command line all go through the launcher. Other platforms are left alone.
 */
const fs = require("fs");
const path = require("path");

const LAUNCHER = path.join(__dirname, "linux", "klive-ide-launcher.sh");

/**
 * Installs the launcher in a packed Linux app folder.
 * @param {string} appOutDir The packed app's folder
 * @param {string} executableName The binary's name (`klive-ide`)
 */
function installLinuxLauncher(appOutDir, executableName) {
  if (executableName !== "klive-ide") {
    // --- The launcher starts `klive-ide.bin` by name: a renamed executable needs the script changed too
    throw new Error(`after-pack: the launcher expects the executable "klive-ide", got "${executableName}"`);
  }
  const exe = path.join(appOutDir, executableName);
  const bin = `${exe}.bin`;
  if (!fs.existsSync(bin)) {
    if (!fs.existsSync(exe)) throw new Error(`after-pack: no executable at ${exe}`);
    fs.renameSync(exe, bin);
  }
  fs.copyFileSync(LAUNCHER, exe);
  fs.chmodSync(exe, 0o755);
}

async function afterPack(context) {
  if (context.electronPlatformName !== "linux") return;
  installLinuxLauncher(context.appOutDir, context.packager.executableName);
}

module.exports = afterPack;
module.exports.default = afterPack;
module.exports.installLinuxLauncher = installLinuxLauncher;
