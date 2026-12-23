; Sample: Multiplying, Step by Step
; Chapter: Rotating, Shifting and Bit Tricks, "Multiplying Two Bytes"
;
; 173 x 45, as in the table of the chapter: HL after each of the eight rounds. The routine is the chapter's mul8, with
; a call in the loop that prints HL.

.module MultiplyingStepByStep
title: .defb "Multiplying, Step by Step", $FF

run:
  ld hl,text
  call print_text
  ld h,45
  ld e,173
; HL = H * E, both unsigned.  Uses B and D.
mul8:
  ld d,0          ; DE = the multiplicand
  ld l,d          ; L = 0: the result starts empty
  ld b,8          ; eight bits of multiplier
mul8_loop:
  add hl,hl       ; double the result; H's top bit goes into C
  jr nc,mul8_skip ; a 0 bit: nothing to add
  add hl,de       ; a 1 bit: add the multiplicand
mul8_skip:
  call show_round
  djnz mul8_loop
  push hl
  ld hl,result_text
  call print_text
  pop hl
  jp print_dec

show_round:
  ld a,'9'
  sub b           ; round 1 has B = 8
  call print_char
  call print_space
  call print_word_hex
  jp new_line

text:
  .defb 22, 2, 0, "173 x 45, HL after each round:", 13, 13, $FF
result_text:
  .defb 13, "The result: ", $FF
.endmodule
