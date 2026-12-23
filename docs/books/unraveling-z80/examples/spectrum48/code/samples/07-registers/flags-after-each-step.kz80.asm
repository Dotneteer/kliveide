; Sample: Flags after Each Step
; Chapter: The Registers, "The Flags Bit by Bit"
;
; Runs the three arithmetic instructions of the chapter's table, and shows A and the flags after each.

.module FlagsAfterEachStep
title: .defb "Flags after Each Step", $FF

run:
  ld hl,text
  call print_text
  ld a,$7f   ; 127, the largest positive signed byte
  add a,1    ; one more
  push af    ; keep A and the flags...
  add a,$80  ; add -128
  push af    ; ...after each step
  sub 1      ; and take one away
  push af
  pop hl
  ld (steps+4),hl
  pop hl
  ld (steps+2),hl
  pop hl
  ld (steps),hl

  ld ix,steps
  ld hl,names
  ld c,3
next_step:
  call print_text ; the instruction; HL stops at its $FF
  inc hl
  ld a,(ix+1)
  call print_byte_hex
  call print_space
  ld e,(ix+0)     ; the flags
  call print_flags
  inc ix
  inc ix
  dec c
  jr nz,next_step
  ret

; Prints the names of the flags that are set in E, and a dot for the others. Changes A, B and DE.
print_flags:
  push hl
  ld hl,letters
  ld b,8
next_flag:
  ld a,(hl)
  inc hl
  rl e            ; the next flag into C
  jr c,flag_set
  ld a,'.'
flag_set:
  call print_char
  djnz next_flag
  pop hl
  ret

letters:
  .defb "SZ5H3PNC"
steps:
  .defs 6         ; F and A after each instruction
text:
  .defb 22, 2, 0, "A starts at $7F.", 13, $FF
names:
  .defb 13, "add a,1    ", $FF
  .defb 13, "add a,$80  ", $FF
  .defb 13, "sub 1      ", $FF
.endmodule
