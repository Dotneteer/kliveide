; ==============================================================================================================
; The demo-effect programs' common code (test/c64-hw/demo-effects.test.ts). Klive's own code, for the C64 core
; and for VICE x64sc as an oracle: each program is a PRG with a BASIC "SYS" line, runs its effect for a few
; frames and ends through the debug cartridge ($D7FF), where Klive's harness and x64sc's -exitscreenshot stop.
; ==============================================================================================================

; --- The BASIC line "10 SYS 2064" at $0801; the program starts at $0810
BasicStub: .macro()
  .org $0801
  .defw $080b, 10
  .defb $9e
  .defm "2064"
  .defb 0
  .defw 0
  .defb 0, 0, 0
.endm

; --- Exactly n cycles (n >= 2), made of NOPs and a BIT $EA for an odd count
Delay: .macro(n)
  .if ({{n}}) % 2
    bit $ea
    .loop int((({{n}}) - 3) / 2)
      nop
    .endl
  .else
    .loop int(({{n}}) / 2)
      nop
    .endl
  .endif
.endm

; --- Exactly n cycles (n >= 20): loops of 996 cycles (LDX #199; DEX; BNE), then one shorter loop and Delay. Uses X.
; --- The assembler divides in real numbers (the CPU-neutral core's expressions), hence int().
DelayLong: .macro(n)
  .if ({{n}}) >= 1016
    .loop int((({{n}}) - 20) / 996)
      ldx #199
      dex
      bne * - 1
    .endl
    ldx #int(((({{n}}) - 20) % 996 + 15) / 5)
    dex
    bne * - 1
    Delay((({{n}}) - 20) % 996 + 19 - 5 * int(((({{n}}) - 20) % 996 + 15) / 5))
  .else
    ldx #int((({{n}}) - 5) / 5)
    dex
    bne * - 1
    Delay(({{n}}) - 1 - 5 * int((({{n}}) - 5) / 5))
  .endif
.endm

; --- Interrupts off, the CIAs' interrupts off and acknowledged
Quiet: .macro()
  sei
  lda #$7f
  sta $dc0d
  sta $dd0d
  lda $dc0d
  lda $dd0d
.endm

; --- Ends the run: exit code 0 through the debug cartridge, then waits
Exit: .macro()
  lda #0
  sta $d7ff
`stop:
  jmp `stop
.endm

; --- A stable raster. Waits for raster line {{line}} (the top border: no badlines, no sprites there) and
; --- leaves with the same cycle every time: the coarse loop leaves 0-6 cycles late; then six checks, one a
; --- line, each 62 cycles (one less than a line), add a cycle to the phases still in the old line, the earliest, until all
; --- seven phases are one. On the PAL chips (63-cycle lines) the next instruction starts in cycle 58 of raster
; --- line {{line}} + 6 (measured on Klive's core from every phase; the effects' pictures agree with x64sc's).
; --- Uses X.
Sync: .macro(line)
  ldx #{{line}}
`wait:
  cpx $d012
  bne `wait
  Delay(54)
  .loop 6
    inx
    cpx $d012
    bne * + 2
    Delay(54)
  .endl
.endm

; --- A screen to see the effects on: cell i shows screen code i & $3F (@, A-Z, signs, digits) in colour i & 15
; --- (1 for 6, the background), all four pages, so a VC past $07E7 reads known bytes; border 14, background 6.
FillScreen: .macro()
  lda #14
  sta $d020
  lda #6
  sta $d021
  ldx #0
`fill:
  txa
  and #$3f
  sta $0400,x
  sta $0500,x
  sta $0600,x
  sta $0700,x
  txa
  and #$0f
  cmp #6
  bne `colour
  lda #1
`colour:
  sta $d800,x
  sta $d900,x
  sta $da00,x
  sta $db00,x
  inx
  bne `fill
.endm

; --- Sprite n: pointer to block {{block}}, X, Y and colour; does not enable it
SpriteAt: .macro(n, block, xpos, ypos, colour)
  lda #{{block}}
  sta $07f8 + {{n}}
  lda #<{{xpos}}
  sta $d000 + 2 * {{n}}
  lda #{{ypos}}
  sta $d001 + 2 * {{n}}
  lda #{{colour}}
  sta $d027 + {{n}}
  .if ({{xpos}}) > 255
    lda $d010
    ora #1 << {{n}}
    sta $d010
  .endif
.endm

; --- A sprite's 64 bytes: a frame with a bar every fourth row, so stretching, crunching and cuts show
SpriteData: .macro()
  .loop 5
    .defb $ff, $00, $ff
    .defb $80, $18, $01
    .defb $80, $18, $01
    .defb $80, $18, $01
  .endl
  .defb $ff, $ff, $ff
  .defb 0
.endm

; --- Waits for raster line 0: first for a line from 256 on ($D011 bit 7), then for one below it. Uses A.
WaitFrameStart: .macro()
`high:
  lda $d011
  bpl `high
`low:
  lda $d011
  bmi `low
.endm

; --- Waits for raster line {{line}} ($00-$FF; call it after WaitFrameStart for a line below 56). Uses X.
WaitLine: .macro(line)
  ldx #{{line}}
  cpx $d012
  bne * - 3
.endm
