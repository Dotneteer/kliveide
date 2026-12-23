; Sample: Waiting for Frames
; Chapter: Interrupts at Work, "Fifty Bells a Second"
;
; Prints a star every second, for ten seconds, with the ROM's own interrupt routine. wait_frames is in
; lib/interrupts.kz80.asm.

.module WaitingForFrames
title: .defb "Waiting for Frames", $FF

run:
  ld hl,text
  call print_text
  ld c,10
next_second:
  ld b,50
  call wait_frames
  ld a,'*'
  call print_char
  dec c
  jr nz,next_second
  ret

text:
  .defb 22, 2, 0, "A star for each second:", 13, 13, $FF
.endmodule
