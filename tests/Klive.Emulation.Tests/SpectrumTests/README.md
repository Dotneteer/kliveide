# ZX Spectrum 48K, 128K and +2A/+3 test programs

Third-party test programs for the ZX Spectrum's ULA, contention, floating bus, snow and interrupt
timing: the 48K, 128K and +2A/+3 programs of the current Klive IDE's accuracy kit
(`dev/vendor/spectrum-tests/` on `master`, commit f0f84414ca), copied for the ZX Spectrum 48K
plan's Q3 (`.ai/plans/ZX_SPECTRUM_48_PLAN.md`), the ZX Spectrum 128K plan's Q3
(`.ai/plans/ZX_SPECTRUM_128_PLAN.md`) and the ZX Spectrum +2A/+3 plan's Q5
(`.ai/plans/ZX_SPECTRUM_P3_PLAN.md`).

They are **not** part of Klive and are never packaged with it: they live in the test project only.
Each one belongs to its author; Klive's MIT licence does not apply to anything in this folder.

## Running them

`SpectrumKit/` in this test project runs them on the port, in the Slow category (`dotnet run
build/klive.cs -- test-all`). A program that reports its own result (PASS or FAIL, a table checked
against its author's real machines) is asserted. A picture is compared with a real machine's
picture (transcribed from the program's ZXE wiki page or its author's photo), never with a golden
recorded from Klive. Every run writes its picture and text to `.local/spectrum-kit/` (git-ignored)
for a check by eye.

## Where they come from

Every file was downloaded from the **ZXE depot** (`https://zxe.io/depot/software/ZX%20Spectrum/`),
which the ZXE wiki's test catalogue (https://github.com/redcode/ZXSpectrum/wiki/Tests) links to.
`kit.json` records, for every download, its URL, size and SHA-256, and whether it was an archive that
was extracted. Archives (`.zip`, `.7z`) are stored extracted; files that were not archives are stored
byte for byte with the depot's file names. Snow Tests is stored in part: `snow.tap`, `snow48+.tap`,
`snow128+.tap` and `ula128.tap`.

## The programs

| Folder | Program | Author, date | Machines (per the ZXE wiki) | Licence |
|---|---|---|---|---|
| `ula48-simple` | ULA 48 Simple Test | azesmbog, 2012 | 48K | not stated |
| `timing-test` | Timing Test v0.3 | Patrik Rak, 2013 | any | GPL (the sources say so); source included |
| `timing-tests-48k` | ZX Spectrum Timing Tests - 48K v1.0 | Richard and Tim Butler, 2010 | 48K | not stated |
| `border-time` | Border Time | Jan Bobrowski, 2011 | any | not stated |
| `screen-time` | Screen Time | Jan Bobrowski, 2011 | any | not stated |
| `floating-spy` | Floating Spy v0.33 (FloatSpy) | RAMSOFT, 2002 | any | not stated; `floatspy.txt` included |
| `float48k` | Float48K | Mark Woodmass, 2008 | 48K | not stated |
| `snow` | Snow | Hikaru, 2014 | any | not stated |
| `snow-contention` | Snow Contention | Mark Woodmass, 2009 | any | not stated |
| `snow-hold` | Snow Hold | Mark Woodmass, 2025 | any | GPLv2 (`COPYING`); source included |
| `snow-r` | Snow R | Neo Spectruman, 2022 | any | not stated |
| `snow-tests` | Snow Tests (`snow.tap`, `snow48+.tap`, `snow128+.tap`, `ula128.tap`) | Weiv, 2022 | any | not stated |
| `snow48` | Snow48 and its ten variants | azesmbog, 2021 | 48K | not stated |
| `ir-contention` | IR Contention | Mark Woodmass, 2023 | 48K | not stated |
| `halt2int` | HALT2INT v3 (`halt2int.tap`, `halt2int128.tap`) | Mark Woodmass, 2022 | 48K, 128K | GPLv2 (`COPYING`); source included |
| `ula128-timing` | ULA 128 Timing Test | azesmbog, 2012 | 128K | not stated |
| `ula128e-plus3` | ULA 128E +3 Test | azesmbog, 2012 | +2A/+3 | not stated |
| `timing-tests-128k` | ZX Spectrum Timing Tests - 128K v1.0 (`.szx`) | Richard and Tim Butler, 2015 | 128K | not stated |
| `float128k` | Float128K | Mark Woodmass, 2008 | 128K | not stated |
| `snow128n` | Snow128N | Weiv, 2023 | 128K | not stated |
| `ula-snow-crash` | ULA Snow Crash | Astamur Panov, 2018 | any | not stated |
| `ir-contention-128` | IR Contention 128 | Mark Woodmass, 2023 | 128K/+2 | not stated |
| `time-to-first-int` | Time to First INT | Peter Helcmanovsky, 2022 | any | MIT (in `rom_first_int.asm`) |

"Any" means the wiki gives no machine. Each program's wiki page (linked in `kit.json`) describes
what it tests and, for many, shows its result on real hardware.

### Notes

- **Real-hardware references.** `halt2int/Real 48k (early).png` and `Real 48k (late).png` are the
  author's photos of a real 48K in early and late timing.
- **Time to First INT is a ROM**, not a tape: `1stint.rom` replaces the machine's ROM.
- **The Butler Timing Tests 128K is a snapshot** (`.szx`), not a tape: the test project's
  `ZxSpectrum128/SzxReader.cs` reads the blocks it holds. Its tests are compared with its authors'
  128K, a late-timing machine.
- **The 128K programs load as the current IDE loads them:** from a hard reset to the start-up menu,
  then ENTER on Tape Loader. The +2A/+3 program loads through the +2A's Loader in the same way.
- **Licences.** The GPL and MIT programs may be copied with their source and licence, as they are
  here. Where the table says "not stated", the program was published freely by its author but
  without a licence; it was in this repository already, on `master`, and this copy is in the same
  repository and, as there, never packaged. If an author asks for a program to be removed, remove it
  here, from `kit.json`, and from `master`'s kit.
