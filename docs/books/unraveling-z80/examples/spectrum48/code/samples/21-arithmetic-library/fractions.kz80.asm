; Sample: Multiplying Fractions
; Chapter: A Small Arithmetic Library, "Multiplying Fractions"
;
; 2.5 x 1.5 with umul88. The program prints the whole part, and two decimals of the lower byte, which counts 256ths.

.module Fractions
title: .defb "Multiplying Fractions", $FF

run:
  ld hl,text
  call print_text
  ld bc,$0280     ; 2.5
  ld de,$0180     ; 1.5
  call umul88
  push hl
  call print_word_hex
  ld hl,equals_text
  call print_text
  pop hl
  push hl
  ld a,h
  call print_byte
  ld a,'.'
  call print_char
  pop hl
  ld h,100        ; the lower byte times 100, divided by 256
  ld e,l
  call mul8       ; so H has the two decimals
  ld l,h
  ld h,0
  call to_bcd
  ld a,e
  jp print_hex

text:
  .defb 22, 2, 0, "2.5 is $0280, and 1.5 is $0180.", 13, 13, "The product: ", $FF
equals_text:
  .defb " = ", $FF
.endmodule
