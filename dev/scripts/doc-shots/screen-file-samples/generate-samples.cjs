// Writes the sample screen files of samples.js into this folder, for the screen file viewers'
// manual tests and the `screen-file-viewers` doc-shots recipe:
//   node dev/scripts/doc-shots/screen-file-samples/generate-samples.cjs
// The files are generated, so they are reproducible; the README beside them says what each one is
// for and what a viewer should show.
const fs = require("fs");
const path = require("path");
const screenSamples = require("./samples.js");

const { REPO_ROOT: REPO } = require("../../repo-root.cjs");
const font = fs.readFileSync(path.join(REPO, "src", "public", "roms", "sp48.rom")).subarray(0x3d00, 0x3d00 + 768);
const out = __dirname;
fs.mkdirSync(out, { recursive: true });

const { files } = screenSamples(font);
for (const f of files) {
  fs.writeFileSync(path.join(out, f.name), f.bytes);
  console.log(`${f.name.padEnd(22)} ${String(f.bytes.length).padStart(6)} bytes`);
}
