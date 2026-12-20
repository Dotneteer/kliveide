# The Boriel BASIC 2.0.2 setup kits

## Downloads and hashes

The kits are public: `https://files.boriel-basic.net/v2/<file>`. The URL is recorded in each file's
`kMDItemWhereFroms`. Boriel publishes no checksums. The beta25 sizes served on 2026-10-17 equalled
the copies Boriel sent; the beta29 kits were downloaded twice on 2026-10-24, the 2.0.0 kits on 2026-11-15, and the 2.0.2 kits on 2026-12-20, and both
copies hashed the same. CI fetches by pinned URL and verifies the SHA-256, so the archives need not be committed.

In the source tree the kits live in **`dev/vendor/boriel-basic/`**. `kit.json` there is the
authoritative copy of the table below (keys are `process.platform`-`process.arch`), and the
archives sit in the git-ignored `kits/` (see that folder's `README.md`).

| File | Bytes | SHA-256 | Klive installer |
| --- | --- | --- | --- |
| `boriel-basic-v2.0.2_arm64-macos.tar.gz` | 3068253 | `96d7e4755273e65a0ef62ab04a51e0e335827973d07a3bb16480e8399030837e` | mac arm64 |
| `boriel-basic-v2.0.2_x86_64-macos.tar.gz` | 3329762 | `a9302cb8d8c52218b19cc2575aac39caa1d396f1cbbd852f114e0251cc6af73c` | mac x64 |
| `boriel-basic-v2.0.2_x86_64-linux.tar.gz` | 3412113 | `1edede301a13de322958a394e3e44bdd395374e3a7baa8b0ce0d008db3ce10c0` | linux x64 |
| `boriel-basic-v2.0.2_arm64-linux.tar.gz` | 3290404 | `1ea4bca1c75e58fce9cb0690b90f694117f324e43cefa46a1d253b0ae5637502` | linux arm64 |
| `boriel-basic-v2.0.2_x86_64-win.zip` | 13711050 | `6a6abc391ef20de1e278db52157a6d4a516d4de1102434b844ed685c1e1def90` | win x64 |
| `boriel-basic-v2.0.2_arm64-win.zip` | 13109380 | `0ee5dc782491c64bc842ccdebec0d6478a49f4e8d2d7ceaf87fd5105c3f4e60e` | none (no win arm64 build) |
| `boriel-basic-v2.0.2_armv6-linux.tar.gz` | 3664692 | `376149ef173393837110061c8f53161cd393a8b361c62f0319c0736886722b6f` | none (no armv7l build) |

## Layout

- One top-level folder, `boriel-basic-v<version>_<arch>-<os>/`. Strip it on extraction.
- 757 files (Windows: 766; 2.0.0 had 754 and 763, beta25 750 and 759), no symlinks, longest path 88 characters (95
  in the betas, whose folder name is longer). Tarballs use the GNU
  `ustar  ` magic.
- **Nine executables:**
  - root: `zxbc`, `zxbasm`, `zxbpp`;
  - `tools/`: `zxbpack`, `nextcreator`, `modman`;
  - `arch/zx81sd/tools/`: `build_sd81`, `gen_map`, `split_sd81`.

  The tar headers carry mode `0775` for them. Klive's current tar reader drops modes, so the
  installer must apply them, or chmod this list.
- **Binaries:**
  - Linux: statically linked ELF (no libc dependency).
  - macOS: Mach-O, ad-hoc, linker-signed.
  - Windows: PE32+ console, plus `.pdb` files.
- `lib/` (runtime and stdlib, the data zxbc links in) is **identical in all seven kits**. In 2.0.2
  `lib/` is byte-identical to 2.0.0's (and beta29's); `arch/` adds three `-O3` peephole rules
  (`arch/z80/peephole/opts/200_*`, `201_*`, `202_*`) and changes the `NOTICE.md` in
  `arch/z80/peephole/opts/` and `arch/zxnext/peephole/opts/` (hashed, not opened). `arch/`
  differs only in the tool executables' names.
- **Windows `.pdb` files are 34.5 MB of the 46 MB unpacked, and nothing loads them**, so the
  installer leaves them out. Checked without running anything (2026-11-04, beta29, both Windows
  kits): each of the nine executables imports only `KERNEL32.dll` and `ntdll.dll`, has no CodeView
  (`RSDS`) record naming a `.pdb`, and contains no `LoadLibrary` or `dbghelp`.
  `test/main/boriel-install-service.test.ts` ("Boriel BASIC Windows kits") re-checks this on every
  kit version when the kits are fetched.
- No LICENSE file. `lib/NOTICE.md` and `lib/UNLICENSED_FILES.txt` describe the licensing (plan
  B-L1).
- zxbc also searches `~/.local/share/boriel_basic/modules` for `USE` modules (managed by `modman`).

## The macOS first-launch trap

If a binary still carries `com.apple.quarantine` when it is **first** executed, the process blocks:
macOS waits for a Gatekeeper decision that a headless child process can never answer. It was still
blocked after 100 s. Removing the attribute **afterwards does not help**: that file stays blocked,
though a fresh copy of it runs. Stripping the attribute before the first launch makes it start
at once.

- `tar` and Finder propagate the downloaded archive's quarantine to the extracted files. Klive's
  own extractor writes new files and adds none.
- **Installer rule:** never execute anything from the install folder before checking that no file
  carries `com.apple.quarantine`. Strip it with `xattr -dr com.apple.quarantine <folder>` first.
- The version probe must have a timeout and **kill** the process, so a blocked launch becomes a
  clear "macOS blocked zxbc" error instead of a hung IDE.
- The ad-hoc signature is enough on Apple Silicon. `com.apple.provenance` is harmless.

## Platform choice

`process.platform` + `process.arch` → kit:

| Klive (`platform`/`arch`) | Kit |
| --- | --- |
| `darwin`/`arm64` | `arm64-macos` |
| `darwin`/`x64` | `x86_64-macos` |
| `linux`/`x64` | `x86_64-linux` |
| `linux`/`arm64` | `arm64-linux` |
| `linux`/`arm` | `armv6-linux` |
| `win32`/`x64` | `x86_64-win` |
| `win32`/`arm64` | `arm64-win` |

An x64 Klive on Apple Silicon or Windows on ARM runs emulated and gets the x64 kit, which runs
under the same emulation. The macOS x64 kit was verified under Rosetta.
