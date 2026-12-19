# Front-panel machines

How Klive shows a machine that has no screen - seven-segment digits, LEDs, a keypad - and how to add one.
The Southern Cross (`scross`) is the first; the design is `dev/plans/SOUTHERN_CROSS_PLAN.md` §3.2 and §4.

## The idea

A front-panel machine writes **no rendering code and no keyboard component**. It does two things:

1. Its core includes the shared light model and tells it, after every latch change, which lights are lit.
2. It describes its panel as data: where each digit, LED and key is, and which light or key code each one is.

Everything else - the interactive view, the pixel image for screenshots and recordings, the keys - is shared.

## The parts

| Part | File | What it does |
|---|---|---|
| Light model | `src/emu/machines/common/wasm/indicators.c` | Integrates each light's lit time over the frame, turns it into brightness (`sqrt(duty / IND_DUTY_REF)`, a floor, persistence) and keeps a 0-255 buffer plus a latch view. Up to 256 lights. |
| Panel types | `src/common/frontPanel/frontPanelTypes.ts` | The description: `displayWindow`, `digitGroup`, `sevenSegmentDigit`, `led`, `keypad`, `key`, `label`, and the `raster` rectangle |
| Geometry | `src/common/frontPanel/frontPanelGeometry.ts` | The one definition of every shape (segment polygons, LED circles, key rectangles); the view and the rasterizer both draw from it |
| Colours | `src/common/frontPanel/frontPanelColours.ts` | The L1 colour table; the token layers take it in (`--device-front-panel-*`, `--indicator-led-*`) and the rasterizer reads it directly (`ui-theming-intent-and-lessons.md`, "A Front Panel Is A Device Surface ...") |
| Rasterizer | `src/common/frontPanel/frontPanelRaster.ts` | DOM-free: draws the panel's display part (filter, digits, LEDs; no keys, no text) into an RGBA `Uint32Array`. Coverage is measured once; a frame only blends. |
| Registry | `src/common/frontPanel/frontPanelRegistry.ts`, `MachineInfo.frontPanel` | A machine names its panel by id |
| View | `src/renderer/features/emulator/frontPanel/FrontPanelView.tsx` | One SVG in place of the canvas, scaled to the emulator area. Renders once; `update()` writes each light's opacity through refs every frame. Keys call `setKeyStatus`; a PC key shows its key pressed (`signKeyStatus`). |

`EmulatorPanel` shows the view when the machine has a panel, and `machineHasKeyboard()`
(`src/common/machines/machineHasKeyboard.ts`) returns false for it, so there is no keyboard split.

## Adding a machine

1. **The core.** Before including `indicators.c`, define `IND_EXPORT_PREFIX`, `IND_LIGHT_COUNT`,
   `IND_DUTY_REF` (the duty that shows as full brightness: measure what the machine's own monitor scans
   at, and set it a little under), `IND_FLOOR` and `IND_PERSIST_K`. Call `indSetLit(bitmap, frameTact)`
   whenever what is lit changes, `indEndFrame(frameTacts)` at frame end, and `indReset()` at power-on.
   Number the lights so one digit's a-g, dp are eight consecutive lights. A board with a segment latch and a
   digit latch includes `common/wasm/trainer/latch-display.c` (bit tables, extra lights) instead of writing
   this; `sc-display.c` is the example. The 74C923 (`trainer/mm74c923.c`) and a one-bit speaker
   (`trainer/speaker-audio.c`) are shared the same way, and the TypeScript side is
   `src/emu/machines/trainer/TrainerWasmMachine.ts`.
   Export `<prefix>IndicatorBufferPtr`, `IndicatorLatchPtr`, `GetIndicatorCount`,
   `RefreshIndicatorLatchView` (add them to the build script's export list).
2. **The machine.** Implement `getIndicatorBuffer(kind)` over the two views, and draw `getPixelBuffer()`
   with `createFrontPanelRaster(panel).draw(buffer)`; `screenWidthInPixels`/`HeightInPixels` are the
   raster's size. Do not declare `MF_ALLOW_SCAN_LINES`.
3. **The panel.** Write `<machine>FrontPanel.ts` beside the machine (`scFrontPanel.ts`), register it in
   `frontPanelRegistry.ts`, and set `frontPanel` on the machine's registry entry. Texts on the panel are
   the board's print, shown verbatim like a virtual keyboard's legends, not translated. Get the layout
   approved as a mockup first (`dev/plans/southern-cross/front-panel-mockup.html`).
4. **Tests.** `test/frontPanel/geometry.test.ts` checks every registered panel (each light once and in
   range, everything inside the panel); add a display-model test for the core's duty and brightness, as
   `test/sc-hw/display-model.test.ts`.
5. **Check it running**: a doc-shots recipe like `dev/scripts/doc-shots/recipes/southern-cross.cjs` asserts
   the lit lights in the real app and photographs the panel.

A new element kind (`ledMatrix`, `toggleSwitch`, `slideSwitch` are the named ones) is a type, a geometry function, a
case in the view and a case in the rasterizer. **`ledBar`** (the TEC-1G's STATUS bar) is a row of rectangular LEDs,
`lights` leftmost first, each an ordinary light of the indicator buffer (`ledBarRects`).

**`characterLcd`** (the TEC-1G's 20x4, built in its milestone c) is the one kind that is not lights: the machine
overrides `getCharacterLcdState()` (the visible cells, CGRAM, display/cursor/blink), and both the view's `update()`
and the rasterizer's `draw()` take that state beside the indicator buffer. `characterLcdGeometry` places the bezel,
the glass and every dot; `characterLcdCellRows` turns a cell into eight rows of dots from the HD44780 A00 font
(`hd44780Font.ts`, read from a cited table) or CGRAM. The core side is the shared `common/wasm/hd44780.c`. The view
draws one path of lit dots per cell and rewrites it only when that cell changes.

## Decisions and traps

- **Brightness is what the eye integrates, not what is lit now.** A multiplexed display lights each digit
  a few percent of the time; drawing the latches as they are shows one digit at a time. The persisted
  buffer is the picture; the latch view is for a paused machine that needs the instant state.
- **The panel's state is the core's.** The buffer lives in the core, so state files, reverse debugging
  and the harness see exactly what the panel shows.
- **A device surface is theme-invariant**, and the colours exist once, for the view and the rasterizer.
- **The latch view is a machine setting, not a paused-only mode.** The Southern Cross's
  **Show the Display Latches** (`SETTING_EMU_SC_LATCH_VIEW`, the `SC_LATCH_VIEW` machine property) makes
  `getIndicatorBuffer()` default to the latch view; `EmulatorPanel` sets the property and calls
  `refreshFrontPanel()`, so a paused panel redraws at once. The core's latch-view buffer is volatile: only
  the host reads it.
- **A panel shows what the program did; the I/O log shows how.** A front-panel machine is a teaching
  machine, so its core should include the shared I/O log (`z80-io-log.c`) and publish an `IoPortMap`, which
  gives the I/O Log document its device and bit names, port breakpoints their mask and the disassembly its
  port comments (`dev/ai/southern-cross.md`, "Rules").
- **Measure `IND_DUTY_REF`, do not compute it.** The SCM 1.8 scan counted 3.4 % from the source and
  measured 3.3 % in the core; a reference of 3.4 % left the monitor's digits at 252-254.
  The TEC-1's MON-1 family scans much longer, 11.07 % per digit at any clock, so its reference is 0.10 (under 10.2 %, the lowest
  duty of one frame at 250 kHz, where a frame holds only 3.26 scan passes; check the slowest clock too): a
  monitor's duty depends on its scan loop, not on the board, and a reference copied from another machine
  shows one monitor too dim or another too bright.
- **A panel can differ by model.** `getFrontPanel(id, modelId)` looks the model up first (`MODEL_PANELS` in
  `frontPanelRegistry.ts`; the TEC-1's Shift key exists from the TEC-1B on), and the machine's `frontPanel`
  getter returns the same panel, so the view, the rasterizer and the harness agree. Register every variant in
  `FRONT_PANELS`, so the geometry tests check each.
- **Check a panel by eye from the rasterizer.** `createFrontPanelRaster(panel).draw(lights)` and
  `encodePng` (`common/imaging/png.ts`) give the picture the emulator shows, from a harness session, with no
  app running.
- **Run a monitor-started program to its entry, not past it.** A trainer's monitor starts the program on a key
  (GO), so the Run flow's keys start it while the IDE is still in the flow, with breakpoints not yet armed. The flow
  ends with `ReachExecPoint` at `"entry"` (the injected code's entry, while the queued keys play) and `KeepPc`:
  Debug then starts a program paused at its first instruction, with the monitor's stack. Switching to debug mode
  after `WaitKeyQueue` let a short program finish before its first breakpoint (found by
  `dev/scripts/tec1g-ide-check.cjs`; the TEC-1 and the Southern Cross had it too). A monitor that drops the key
  (MON-1, about one in 35) leaves the run waiting at the key loop: stop it and run again.
- **Anything the IDE reads must not move a device's schedule.** The TEC-1G's RX line starts the host's next queued
  byte when the CPU reads it, so the Ports panel, the history context and the IDE's port read peek instead; the
  journal replay suite (`journal-replay-determinism.test.ts`) catches a reader that does not.
- **A character LCD is a panel element** (`characterLcd`): the view draws one path of lit dots per cell from the
  core's view buffer, so a recipe compares the paths to see whether the text changed.
