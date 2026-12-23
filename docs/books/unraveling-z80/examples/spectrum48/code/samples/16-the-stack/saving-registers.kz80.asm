; Sample: Saving Registers
; Chapter: The Stack, "Saving Registers"
;
; Colours the 24 rows twice. First, the routine that draws a row saves the registers it uses; then the
; caller saves the one it needs.

.module SavingRegisters
title: .defb "Saving Registers", $FF

run:
  call CalleeSaves.draw
  call next_step_key
  jp CallerSaves.draw

.module CalleeSaves
draw:
  ld hl,$5800
  ld b,24         ; 24 rows
rows:
  call draw_row   ; B comes back unchanged
  djnz rows
  ret
; Draws one row. Changes only A and the flags.
draw_row:
  push bc
  push de
  ld a,%00101000  ; cyan paper
  ld b,32         ; the work uses B
fill:
  ld (hl),a
  inc hl
  djnz fill
  pop de
  pop bc
  ret
.endmodule

.module CallerSaves
draw:
  ld hl,$5800
  ld b,24         ; 24 rows
rows:
  push bc         ; keep the row counter
  call draw_row   ; changes A, B, C, D and E
  pop bc          ; the row counter again
  djnz rows
  ret
draw_row:
  ld a,b
  and 1
  ld c,%00110000  ; yellow paper
  jr z,colour_ok
  ld c,%00100000  ; green paper
colour_ok:
  ld b,32
fill:
  ld (hl),c
  inc hl
  djnz fill
  ret
.endmodule
.endmodule
