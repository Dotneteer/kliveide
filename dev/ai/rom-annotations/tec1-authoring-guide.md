# TEC-1 monitors - authoring guide

Read `README.md` beside this file first (rule D4, the levels, the file format, provenance, the tools). This guide adds
what is particular to the TEC-1's monitors. Every sidecar is at level 2 (2026-12-19, `PROVENANCE.md`).

| ROM | What | Sidecar | How |
|---|---|---|---|
| `tec1-mon1.rom` | MON-1 (2K) | `tec1-mon1.rom.dis` | From scratch, rule D4 |
| `tec1-mon1b.rom` | MON-1B | `tec1-mon1b.rom.dis` | `inherits` MON-1; own entries for what changed |
| `tec1-mon1a.rom` | MON-1A | `tec1-mon1a.rom.dis` | `inherits` 1B then MON-1; differs from 1B only at $07E2-$07FF |
| `tec1-mon2.rom` | MON-2 (2K) | `tec1-mon2.rom.dis` | From scratch, rule D4; its own program, no `inherits` |
| `tec1-mon1b2.rom` | the 2732: MON-2 low, MON-1B high | none needed | Its halves are byte for byte the MON-2 and MON-1B images, so the index finds their sidecars by CRC |
| `tec1-scm18-1f.rom` | SCM 1.8, the TEC-1F build (8K) | `tec1-scm18-1f.rom.dis` | Imported from its MIT listing, the Southern Cross exemption (`sc-authoring-guide.md`): `import-scm-listing.cjs --tec1f` |

JMON and the utilities ROM are the user's files: Klive ships nothing for them.

## D4 is sharp here

The GPL monitors' only listings are John Hardy's commented reconstructions (his tec-1 repository), and MAME and the
magazines name the routines too. **None of them is opened for annotation work**, and neither is anything in this
repository that quotes them: `dev/research/tec-1/`, `dev/plans/TEC1_PLAN.md`, `dev/ai/tec-1.md`,
`src/common/tec1/monitors.ts` and `codePlacement.ts`, `test/tec1-hw/`, the harness and core READMEs, the docs pages,
the SCM sidecars and `import-scm-listing.cjs` (SCM carries MON-1's tune code under its listing's names). A comment in
`test/harness/tec1/session.ts` quotes one listing label for the font table; it was seen and not used.

Names come from what the code does: the three MON-1 games are `SHOOT_GAME`, `TAKE_GAME` and `DESCENT_GAME`, not
their published titles; the font tables are `DIGIT_PATTERNS` (MON-1) and `SEGMENT_FONT` (MON-2).

## Tools

- `node dev/ai/rom-annotations/tools/tec1-dis.cjs <from> <to> [sidecar]` with `ROM=tec1-mon1.rom` (or 1a, 1b,
  mon2): plain Z80 from $0000 with the TEC-1D's port names. It ignores `rowBytes`, so its data rows differ from the
  IDE's.
- Runs: `createTec1Session({ model: "tec1", monitor: "mon1" })` (`"tec1b"` for MON-2), with `runTo`, `peek`,
  `keyDown`/`keyUp`, `ioLog()`; scratch tests in a folder of their own under `test/tec1-hw/`, deleted after.
  `bootToPrompt` reads `monitors.ts`: use `runTo` with an address found from the code instead.
- The hardware facts an author may use are the schematic's: ROM $0000-$07FF, RAM $0800-$0FFF, port 0 the keypad
  (bits 0-4 the code: 00h-0Fh digits, 10h +, 11h -, 12h GO, 13h AD; bit 5 low with Shift on the TEC-1B on; NMI on
  every key), port 1 the digit latch (bit 5 the leftmost digit, bit 7 the speaker), port 2 the segments (a0 f1 g2 b3
  dp4 c5 e6 d7), ports 3 and 4 spare latches.

## MON-1, as found

- **Restarts:** $0000 `JP MON_INIT` ($0580). RST $08, $10, $18 start the three games ($0320, $03E0, $0490). RST $28
  and $30 load a tune into HL and play it (`TUNE_FROM_HL` $0041 stores it at $0800, `TUNE_PLAYER` $01B0). RST $38
  points ($0800) at the greeting and scrolls it (`SCROLL_MESSAGE` $0270). RST $20's slot is $FF, so it, and any $FF
  run as code, scrolls the greeting.
- **NMI ($0066):** `IN A,(0)`, `AND $1F`, `LD I,A`, `RET`: the key code goes into I, nothing is saved, and it ends
  with RET, not RETN. `WAIT_FOR_KEY` ($0131) sets I to $FF and shows the display until I changes; a key whose NMI
  lands between that write and the read is lost, which is the dropped key the harness README describes.
- **RAM:** $0800-$0801 the tune or message pointer (over the user's program area; also `DESCENT_GAME`'s counters at
  $0800-$0802); SP $0FF0; $0FF1-$0FF6 the display buffer, rightmost digit first; $0FF7-$0FF8 the address; $0FF9 the
  mode (0 address entry, $67 data); $0FFA the first-digit flag (and two games' counters); $0FFB `SHOOT_GAME`'s digit.
- **Tunes and messages:** a code's low five bits: $01-$1D a note (`NOTE_DELAYS` $01F8, `NOTE_LENGTHS` $0210), $00 a
  pause, $1E repeat, $1F end. Messages use the same codes through `LETTER_PATTERNS` ($02B3).
- **Quirks, each confirmed by a run:** `FIRST_KEY_CLEAR` always returns NZ, so the first address digit clears only
  the low byte (AD 1 at $0800 gives $8001; four digits give the right address); `SCROLL_MESSAGE` writes into $0FF7;
  `DESCENT_FAIL` sets IX = 0 and shows ROM bytes as segments; $018D is never reached.

## MON-1B and MON-1A

- $0000 jumps to `SAVE_REGS_RESET` ($05F0), which keeps SP at $0FD8 and pushes the registers from $0FEF down (F/I,
  HL', DE', BC', AF', IY, IX, HL, DE, BC, AF), then goes to `MON_INIT`. RST $38 becomes a restart through it, so a
  breakpoint byte saves the registers; the greeting is unreachable. SP is $0FD0.
- `PORT_SEQUENCER` ($05B0, called by nothing) plays a $FF-terminated list at $0800 to port 3 and pairs from $0B00 to
  port 4.
- Four letter patterns changed. 1A is 1B plus 30 bytes at $07E2-$07FF that nothing reads (`LEFTOVER_BYTES`).
- `UNUSED_ROM` ($060B) is a data label so that `SAVE_REGS_RESET`'s span ends before the bytes where 1A differs.

## MON-2, as found

- **Restarts:** $0000 jumps to `RESET_SAVE_REGS` ($0200). Each RST $08-$38 is `LD HL,(vector)` / `JP (HL)` through
  RAM vectors at $08C0-$08CD (HL is lost); only RST $38's is set, to $0000, so any $FF run as code restarts the
  monitor with the registers saved at $08EA-$08FF (SP at $08E8).
- **NMI ($0066):** saves AF, reads port 0 into $08E0, RETN. The main loop never reads port 0.
- **RAM:** stack below $08C0; $08D8-$08DD the display codes, leftmost first (four address nibbles, two data nibbles);
  $08DF the mode flags; $08E0 the key latch; $08D0, $08D2, $08D4, $08D6 and $08E1 pointers and a search byte that
  only a program or the user sets.
- **Shift** adds $14 to the code: Shift+0 `FIND_BYTE`, Shift+3 and Shift+AD addresses from $08D4 and $08D2, Shift++
  `INSERT_BYTE` ($03B0), Shift+- `DELETE_BYTE`; the others jump into the $FF fill or to $FFFF and so restart. Insert
  and delete move memory up to $3FFF, the monitor's own variables included.
- **Data:** the 42-code `SEGMENT_FONT` ($0080), two scroll messages, `NOTE_TABLE` ($0100, 50 entries; six break the
  semitone pattern and are only described). `PLAY_NOTE`, `PLAY_TUNE`, `SCAN_DELAY` and `SCROLL_MESSAGE` are
  utilities nothing in the monitor calls.

## Open

What MON-1A's last 30 bytes are; what MON-1's $0228 is for; the letter names of codes MON-1 $0B/$15 and MON-2's
K, M, W, X (their synopses list the lit segments); whether MON-2's irregular note entries are faults.
