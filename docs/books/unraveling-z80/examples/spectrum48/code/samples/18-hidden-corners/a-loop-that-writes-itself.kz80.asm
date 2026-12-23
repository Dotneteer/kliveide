; Sample: A Loop That Writes Itself
; Chapter: Index Registers and Hidden Corners, "Self-Modifying Code"
;
; fill_dir writes `inc hl` or `dec hl` into its own loop. It fills from the middle of the screen, first upwards in
; memory, then downwards.

.module ALoopThatWritesItself
title: .defb "A Loop That Writes Itself", $FF
MIDDLE .equ $5980 ; the first colour of row 12

run:
  ld hl,MIDDLE
  ld b,128        ; four rows
  ld c,%00010000  ; red
  xor a           ; upwards
  call fill_dir
  ld hl,MIDDLE-1
  ld b,128
  ld c,%00001000  ; blue
  ld a,1          ; downwards

; Fills B bytes with C, upwards from HL if A is 0, else down.
fill_dir:
  or a
  ld a,$23        ; the opcode of inc hl
  jr z,patch
  ld a,$2B        ; the opcode of dec hl
patch:
  ld (move_hl),a
fill_loop:
  ld (hl),c
move_hl:
  inc hl          ; or dec hl
  djnz fill_loop
  ret
.endmodule
