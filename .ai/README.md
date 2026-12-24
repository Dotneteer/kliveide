# .ai

Notes for AI agents working on the new Klive IDE: one line per note, with when to read it. Read
only the notes your task names. Nothing here ships; the rules for writing notes are in
`docs/contributing.md` (Documentation).

- `plans/README.md`: before writing or updating a plan.
- `plans/BUILD_AND_TEST_PLAN.md`: before changing the build, the tests, CI, the kits or the `master`
  guard.
- `plans/DOCUMENTATION_PLAN.md`: before changing `docs/`, `AGENTS.md`, these notes or the
  documentation checks.
- `plans/UI_SHELL_PLAN.md`: before working on the main window, layout, theming, commands, menus or
  documents and panes.
- `plans/ICONS_PLAN.md`: before adding, drawing or changing an icon.
- `plans/ZX_SPECTRUM_48_PLAN.md`: before working on the ZX Spectrum 48K, a machine core, the
  machine thread, the emulator's picture, sound, keyboard or tape.
- `plans/ZX_SPECTRUM_128_PLAN.md`: before working on the ZX Spectrum 128K, the AY, paged memory,
  or running more than one kind of machine.
- `plans/ZX_SPECTRUM_P3_PLAN.md`: before working on the ZX Spectrum +2A, +3, +2E or +3E, the floppy
  controller, or `.dsk` disk images.
- `plans/ZX_SPECTRUM_CLONES_PLAN.md`: before working on the Pentagon, the Scorpion, the Timex
  machines, the Beta 128, TR-DOS disks or Timex cartridges.
- `plans/ZX80_ZX81_PLAN.md`: before working on the ZX80 or the ZX81, their program files, or tapes of more than one
  system.
- `plans/ZX_SPECTRUM_48_PERFORMANCE_PLAN.md`: before tuning the machine's speed, its frame handover,
  the picture's drawing, or adding anything that runs once per frame.
- `performance.md`: before planning or porting a machine, and before changing a core's hot path,
  the frame handover or anything that runs once a frame.
- `avalonia-traps.md`: before writing tests that touch Avalonia objects, deriving or styling a control, or changing the menus,
  the fonts, the icons or a native library (SDL3's sound).
- `current-klive-features.md`: reference, not reading. Search it (grep) for a feature of the
  current Klive IDE; check a plan against it so nothing is lost.
