; Sample: Halving a Word
; Chapter: Rotating, Shifting and Bit Tricks, "Shifting Words"
;
; Halves a word until nothing is left. The remainders, read from the bottom up, are its binary digits.

.module HalvingAWord
title: .defb "Halving a Word", $FF

run:
  ld hl,text
  call print_text
  ld hl,1981
next_half:
  push hl
  call print_dec
  call print_space
  pop hl
  srl h           ; halve the high byte; its low bit goes into C
  rr l            ; C enters L at the top; the remainder goes into C
  push hl
  ld a,'0'
  adc a,0         ; the remainder: 0 or 1
  call print_char
  call new_line
  pop hl
  ld a,h
  or l
  jr nz,next_half
  ret

text:
  .defb 22, 2, 0, "HL, and the bit that falls out:", 13, 13, $FF
.endmodule
