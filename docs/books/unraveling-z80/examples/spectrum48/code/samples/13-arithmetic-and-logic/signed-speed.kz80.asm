; Sample: A Signed Speed
; Chapter: Arithmetic and Logic, "Adding a Signed Speed to a Position"
;
; Adds a signed byte to a 16-bit position: the sign becomes the upper half of DE.

.module SignedSpeed
title: .defb "A Signed Speed", $FF

run:
  ld hl,300
  ld (xpos),hl
  ld hl,text
  call print_text
  ld a,5
  ld (speed),a
  call five_steps
  ld hl,left_text
  call print_text
  ld a,-60
  ld (speed),a
five_steps:
  ld b,5
next_step:
  push bc
  call move
  ld hl,(xpos)
  call print_signed
  call print_space
  pop bc
  djnz next_step
  ret

move:
  ld a,(speed)    ; the signed speed, -128..+127
  ld e,a          ; it is the low byte of DE
  add a,a         ; bit 7, the sign, moves into C
  sbc a,a         ; $00 for a positive speed, $FF for negative
  ld d,a          ; DE is now the speed as a 16-bit number
  ld hl,(xpos)
  add hl,de       ; move the sprite either way
  ld (xpos),hl
  ret

speed:
  .defb 0
xpos:
  .defw 0
text:
  .defb 22, 2, 0, "From 300, with a speed of 5:", 13, $FF
left_text:
  .defb 13, 13, "Then with a speed of -60:", 13, $FF
.endmodule
