; Sample: A Beep
; Chapter: Talking to the Outside World, "Sound from One Bit"

.module ABeep
title: .defb "A Beep", $FF

run:
  ld hl,text
  call print_text
  halt
  jp beep

; Beeps for about an eighth of a second. Changes A, B and C.
beep:
  di              ; nothing may disturb the timing
  ld a,2          ; red border, bit 4 is 0
  ld c,220        ; 220 moves are 110 full waves
move:
  out ($fe),a
  xor %00010000   ; the other position, the same border
  ld b,150        ; the pause sets the pitch
pause:
  djnz pause
  dec c
  jr nz,move
  ei
  ret

text:
  .defb 22, 2, 0, "110 waves, 881 a second: an A.", $FF
.endmodule
