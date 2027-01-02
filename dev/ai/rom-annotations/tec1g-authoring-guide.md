# TEC-1G monitors - authoring guide

Read `README.md` beside this file first (rule D4, the levels, the file format, provenance, the tools). This guide adds
what is particular to the TEC-1G's two monitors (`dev/plans/TEC1G_PLAN.md` D12: from scratch, never from their GPL
sources, level 1 scope first). Both files record level 0: the entry points, the API and the tables are labelled, not
every jump target (2026-12-19, `PROVENANCE.md`).

| ROM | What | Sidecar | State |
|---|---|---|---|
| `tec1g-diags.rom` | DIAGs 1.1 (16K, shipped, CRC 89f20df0) | `src/public/roms/tec1g-diags.rom.dis` | 67 labels, 205 data regions; 343 jump targets unlabelled |
| MON3 v1.6 | the user's file (16K, CRC e9f33245; `.local/tec1g/mon3.rom`) | `dev/ai/rom-annotations/staged/tec1g-mon3.rom.dis` | 157 labels, 147 data regions; 839 jump targets unlabelled |

The 1G's TEC-1 monitor chips (MON-1, 1A, 1B, 2) are the TEC-1's files and use `tec1-authoring-guide.md`'s sidecars.

## D4 is sharp here

MON3's and DIAGs' assembler sources are GPL-3.0 and are **not opened** for annotation work, and neither is anything that
quotes their routine names: `dev/plans/TEC1G_PLAN.md`'s implementation notes, `dev/ai/tec-1g.md`,
`src/common/tec1g/monitors.ts` and `codePlacement.ts`, `test/tec1g-hw/`, the harness and core READMEs, the docs pages.
`dev/research/tec-1g/README.md` may be used for **hardware facts only** (ports, latch bits, the memory map); its source
line citations (M3 ..., DS ...) are not followed. MON3's API names published in its manual are not used either: every
name here was given after reading the routine.

DIAGs' menu handlers are named from the menu's own strings in the ROM (`TEST_LCD` for "20x4 LCD Tests"), which are bytes
of the image, not from its source.

## Placement and the kind

- Both monitors run in the ROM window at **$C000-$FFFF**; at RESET the shadow also shows the chip's first 2K at
  $0000-$07FF. Kind `tec1g-monitor` (`romIdentity.ts`), origin $C000. Plain Z80: no restart is followed by inline data
  (MON3's RST $10 takes its call number in C, RST $18 in A).
- A jump to $0000-$07FF (DIAGs' `JP $0100`, MON3's `JP $0070` from RST $10) is not counted as the page's: those
  addresses are the shadow, or MON3's RAM copy of $C000-$C0FF. The label sits at the ROM offset.
- MON3 is not shipped, so it is **not in `KNOWN_ROM_PAGES`** (that table names files in `src/public/roms`, and
  `romAnnotationCatalog.test.ts` checks every one of them is listed) and its sidecar cannot sit in `src/public/roms`:
  `npm run rom:annotations` and `shippedRomSidecars.test.ts` read each sidecar's ROM beside it. It waits in `staged/`
  until the tooling can index a sidecar by its `pages[].crc32` when the ROM is absent. `test/annotations/tec1gRomSidecars.test.ts`
  checks it (format, provenance, labels on instruction starts and the RST $10 table when `.local/tec1g/mon3.rom` exists).

## Tools

- A listing at $C000 with the 1G's port names: copy `tools/tec1-dis.cjs`, use `TEC1G_PORT_MAP` from
  `src/common/tec1g/portMap.ts`, origin $C000 and the ROM path in an environment variable (the session's copy was a
  scratch script). Measuring MON3: `measureRomLevel(bank, bytes, romDecoderFor("tec1g-monitor"))` directly, since its
  CRC is not in `KNOWN_ROM_PAGES`.
- Data blocks were split by a script into `fill` (4+ equal $00/$FF), `text` (3+ printable) and `bytes` runs.

## DIAGs, as found

- **Restarts:** $0000 writes 00h to the latch and `JP $0100` (in the shadow). RST $38 is RETI, NMI is RETN; every other
  restart slot is $FF.
- **Power-on checks** (`START`, $0100-$02BF) run before any RAM is trusted: stackless helpers that jump on through HL
  or BC (`DELAY_THEN_HL`, `PRINT_THEN_BC`, `LCD_READY_THEN`); each stage shows the next hex digit from the font at
  $00EA and HALTs where it fails. The stack is tested by `PUSH $0224 / RET`.
- `MAIN` ($C300) `CALL`s its next instruction and pops the address to show where it runs; then the shadow test (CRC-16
  of RAM $0000-$00FF after an FFh fill must be $5B2F; then ROM vs RAM CRCs at $0822/$0820), the protect check and the
  menu.
- **Menu:** `MENU_LOOP` with keys 10h-13h through `MENU_KEYS` ($C408): + down, - up, GO run, AD leave the GPIO submenu.
  Items are 4 bytes (name, handler): 26 at $DF91, the GPIO menu's at $DFF9.
- **RAM:** $080A-$080F digit codes; $0813-$081E the menu's state; $0820/$0822 CRCs; $0831 the latch copy; $0848 and
  $084D the key state.

## MON3, as found

- **Restarts:** $0000 `JP $C100` (`COLD_START`). RST $08 waits for a key; RST $10 is the API; RST $18 the GLCD calls;
  RST $20 shows the digits from DE, polls a key and falls into RST $28 (LCD wait); RST $30 saves its return address at
  $0914 and shows the registers; RST $38 and NMI go through RAM vectors $0892/$0894 (RETI at $C091, RETN at $C093
  after a cold start).
- **API (RST $10):** `API_DISPATCH` at offset $0070: C < 3Fh, table `API_TABLE` at **$D300, 63 words** (calls 00h-3Eh);
  out of range shows ERROR. Call 02h is the cold start. All 63 entries are labelled with a synopsis that names the call.
- **GLCD (RST $18):** `GLCD_DISPATCH` at $0040: A < 22h, table at **$D280, 34 words**. Entries are `GLCD_00`-`GLCD_21`,
  not described yet.
- **Disk:** API call 2Eh, `DISK_DISPATCH` ($FA78): B < 13h, table at **$FFB1, 19 words**, entries `DISK_00`-`DISK_12`.
- **Cold start:** SP $0880; a cartridge (port 03h bit 4) starts at $8000; shadow off and $C000-$C0FF copied to RAM
  $0000; a warm start when $0800-$080F hold the 16 bytes from $FFF0 (unless Fn or matrix key 02h is held); else the
  defaults at $D400 go to $0886-$089C.
- **RAM:** stack below $0880; $0880-$0885 display codes; $0886 current address; $0888 mode flags; $0889-$088B key
  state; $088F GLCD mode; $0892/$0894 vectors; $0896-$0899 menu state; $089B and $08A8-$08AF the menu stack; $089C Caps,
  $089D the latch copy, $089E PROTECT, $089F EXPAND; $08B0 random seed; $08B1 serial bit time; $08C0-$08C5 form
  parameters; $0900-$0926 a text line; $0929 the disassembler's address; $0E10-$0E19 the GLCD's.
- **Quirk:** API call 2Ah (`SET_SHADOW`) does `AND 01h` then `XOR A`, so it always turns the shadow on.

## Open

Level 1 proper: the remaining jump targets (343 in DIAGs, 839 in MON3) and the data still decoded as code (57 targets
inside an instruction in MON3, mostly menu and form definitions and string tables between routines; one in DIAGs).
The GLCD and disk entries' descriptions. Whether MON3's menu count byte counts the version line. MON3's sidecar ships
once `rom-annotations.cjs` can take the page CRC of a ROM that is not shipped from its sidecar (`buildRomIndex`
takes CRCs; the ZX Spectrum Next's come from its manifest).
