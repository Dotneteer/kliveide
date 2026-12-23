; Sample: Plate by Plate
; Chapter: The Stack, "CALL and RET, Plate by Plate"
;
; Shows SP at each step of two nested calls: two bytes down for each call or push, two up for each ret or
; pop. Each step stores SP in a list.

.module PlateByPlate
title: .defb "Plate by Plate", $FF

run:
  ld bc,$1234
  ld (steps),sp
  call outer
  ld (steps+12),sp

  ld hl,names
  ld ix,steps
  ld c,7
next_step:
  call print_text ; HL stops at the $FF
  inc hl
  push hl
  ld l,(ix+0)
  ld h,(ix+1)
  call print_word_hex
  pop hl
  inc ix
  inc ix
  dec c
  jr nz,next_step
  ret

outer:
  ld (steps+2),sp
  push bc         ; BC = $1234
  ld (steps+4),sp
  call inner
  ld (steps+8),sp
  pop bc
  ld (steps+10),sp
  ret
inner:
  ld (steps+6),sp
  ret

steps:
  .defs 14
names:
  .defb 22, 2, 0, "At the start  ", $FF
  .defb 13, "call outer    ", $FF
  .defb 13, "push bc       ", $FF
  .defb 13, "call inner    ", $FF
  .defb 13, "ret           ", $FF
  .defb 13, "pop bc        ", $FF
  .defb 13, "ret           ", $FF
.endmodule
