#!/usr/bin/env node
/*
 * Fetches the RC2014's own software into the git-ignored `.local/rc2014/` for local tests (`dev/plans/RC2014_PLAN.md`
 * §0.2, decision D2). It is other people's software: never ship it, commit it or fetch it in CI. The one exception is the
 * Small Computer Monitor's 8K build, which its author lets anyone pass on with its notice (`dev/research/rc2014/README.md` §11).
 *
 *   npm run rc2014-roms:fetch                        the monitor, the factory ROMs and two CP/M cards: 3 MB, 260 MB unpacked
 *   npm run rc2014-roms:fetch -- --romwbw            RomWBW 3.6.0 as well: 223 MB, 52 MB kept
 *   npm run rc2014-roms:fetch -- --romwbw <file>     the same from a package you already have
 *
 * What is written:
 *   scm/scm-r1.rom, scm/Copyright.txt    the monitor as one 8K image, and its notice
 *   roms/                                the factory images, by their labels
 *   cards/cpm-acia.img, cpm-sio.img      CP/M 2.2 for the Mini II's kit, and for the Pro
 *   romwbw/RCZ80_std.rom, hd1k_combo.img the Zed Pro's ROM and a card
 *
 * A card that is there already is never overwritten, since it may hold your work. The commit and the hashes are pinned;
 * move them forward deliberately, with the research pack.
 */
const { createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { dirname, join, resolve } = require("node:path");
const { REPO_ROOT } = require("./repo-root.cjs");

const OUT = process.env.RC2014_OUT ? resolve(process.env.RC2014_OUT) : join(REPO_ROOT, ".local/rc2014");

const COMMIT = "6eea4589b1b88b1505a2f532d8e87abc9504bf35";
const REPO = `https://raw.githubusercontent.com/RC2014Z80/RC2014/${COMMIT}`;
const SCM = {
  url: "https://rc2014.co.uk/wp-content/uploads/2025/06/SCW020_SCM100_20190124.zip",
  sha1: "fe9a9225e25f054eaa27c981c43d3f81de823aee",
  hex: "SCW020_SCM100_20190124/SCMonitor/Builds/SCMonitor-v100-R1-RC2014-08k-ROM.hex",
  notice: "SCW020_SCM100_20190124/SCMonitor/Source/Copyright.txt",
  romSha1: "d71afa985c4dcc25536b6597a099dabc815a8eb2"
};
const ROMS = {
  "00001000.BIN": "e5f3b528e972f63cd243bd5057e7e7850436b671",
  "24006000.BIN": "ff5b3873abdcbe8ab48f62a9dbdf39314b938e89",
  "24886009.BIN": "e9ac663cb85de4e3e041bce444712c00f46b6eb2",
  "K0001000.BIN": "c1213316746a6e2a7d2030b283f75c4f3a9c177a",
  "R0000009.BIN": "40a030b931ebe6cca654ce056c228297f245b057",
  "R0001000.BIN": "97c204ada65129ef61507faf74e29c8ec7a05064",
  "R0001009.BIN": "0077ab5e669da6e95ed2f66c9e759067c4236e36",
  "R0881099.BIN": "c96e9ebd6ce019c264aaea156532fcf807d4c74c",
  "Mini II v1.2.HEX": "979352115a7a5e9b7465f8fca138cf378ebcce08"
};
const CARDS = [
  {
    out: "cards/cpm-acia.img",
    path: "CPM/CPM 128MB inc transient apps.zip",
    sha1: "2e3ce6f84ffd9d6e0854d84d4aa9dd244c110d41",
    member: "CPM 128MB inc transient apps.img"
  },
  {
    out: "cards/cpm-sio.img",
    path: "CPM/CPM Inc Transient Apps SIO2.img.zip",
    sha1: "92802767275100cf7e5064112eee589f5ff76290",
    member: "CPM Inc Transient Apps SIO2.img"
  }
];
const ROMWBW = {
  url: "https://github.com/wwarthen/RomWBW/releases/download/v3.6.0/RomWBW-v3.6.0-Package.zip",
  files: [
    { member: "Binary/RCZ80_std.rom", out: "romwbw/RCZ80_std.rom", sha1: "087b3094ab250946cacfb2af8ea146b670da39bd" },
    {
      member: "Binary/hd1k_combo.img",
      out: "romwbw/hd1k_combo.img",
      sha1: "2e73b35b1545ad3d0d2e1073adf411fcbad624f8",
      card: true
    }
  ]
};

const sha1 = (bytes) => createHash("sha1").update(bytes).digest("hex");

function check(bytes, expected, what) {
  const got = sha1(bytes);
  if (got !== expected) throw new Error(`${what}: SHA-1 ${got}, expected ${expected}`);
  return bytes;
}

async function download(url) {
  console.log(`Fetching ${url}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

/** Is the file there and right? A card counts as right whatever it holds */
function present(out, expected, card = false) {
  const target = join(OUT, out);
  if (!existsSync(target)) return false;
  if (!card && sha1(readFileSync(target)) !== expected) return false;
  console.log(`${out}: present`);
  return true;
}

function write(out, bytes) {
  const target = join(OUT, out);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, bytes);
  console.log(`${out}: written (${bytes.length} bytes)`);
}

const member = (zip, name) => execFileSync("unzip", ["-p", zip, name], { maxBuffer: 256 * 1024 * 1024 });

/** An Intel HEX file of plain data records as an image, FFh where it says nothing, as in an erased chip */
function hexImage(text, size) {
  const image = Buffer.alloc(size, 0xff);
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith(":")) continue;
    const record = Buffer.from(line.slice(1), "hex");
    if (record.reduce((sum, b) => sum + b, 0) & 0xff) throw new Error(`Bad checksum: ${line}`);
    if (record[3] === 0) record.copy(image, record.readUInt16BE(1), 4, 4 + record[0]);
  }
  return image;
}

async function main() {
  const at = process.argv.indexOf("--romwbw");
  const given = at >= 0 ? process.argv[at + 1] : undefined;
  if (given && !existsSync(given)) throw new Error(`${given}: no such file`);
  const work = mkdtempSync(join(tmpdir(), "rc2014-"));
  try {
    if (!present("scm/scm-r1.rom", SCM.romSha1) || !existsSync(join(OUT, "scm/Copyright.txt"))) {
      const zip = join(work, "scm.zip");
      writeFileSync(zip, check(await download(SCM.url), SCM.sha1, SCM.url));
      const rom = hexImage(member(zip, SCM.hex).toString("latin1"), 0x2000);
      write("scm/scm-r1.rom", check(rom, SCM.romSha1, SCM.hex));
      write("scm/Copyright.txt", member(zip, SCM.notice));
    }
    for (const [name, hash] of Object.entries(ROMS)) {
      if (present(`roms/${name}`, hash)) continue;
      const url = `${REPO}/ROMs/Factory/${encodeURIComponent(name)}`;
      write(`roms/${name}`, check(await download(url), hash, url));
    }
    for (const card of CARDS) {
      if (present(card.out, "", true)) continue;
      const url = `${REPO}/${encodeURI(card.path)}`;
      const zip = join(work, "card.zip");
      writeFileSync(zip, check(await download(url), card.sha1, url));
      write(card.out, member(zip, card.member));
    }
    if (at >= 0) {
      const missing = ROMWBW.files.filter((f) => !present(f.out, f.sha1, f.card));
      if (missing.length > 0) {
        let zip = given;
        if (!zip) {
          zip = join(work, "romwbw.zip");
          writeFileSync(zip, await download(ROMWBW.url));
        }
        for (const f of missing) write(f.out, check(member(zip, f.member), f.sha1, f.member));
      }
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exitCode = 1;
});
