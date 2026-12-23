; Sample: Multiplying and Dividing
; Chapter: A Small Arithmetic Library, "Multiplying Words" and "Dividing Words"
;
; The routines are in lib/arithmetic.kz80.asm: mul16, umul32, udiv16 and sdiv16.

.module MultiplyingAndDividing
title: .defb "Multiplying and Dividing", $FF

run:
  ld hl,mul16_text
  call print_text
  ld bc,-3
  ld de,5
  call mul16
  call print_signed

  ld hl,umul32_text
  call print_text
  ld bc,60000
  ld de,50000
  call umul32
  push hl
  ex de,hl
  call print_word_hex ; the upper half
  pop hl
  ld a,h
  call print_hex
  ld a,l
  call print_hex

  ld hl,udiv16_text
  call print_text
  ld bc,50000
  ld de,300
  call udiv16
  call show_result

  ld hl,sdiv16_text
  call print_text
  ld bc,-17
  ld de,5
  call sdiv16

; Prints BC, and HL as the remainder.
show_result:
  push hl
  ld h,b
  ld l,c
  call print_signed
  ld hl,rest_text
  call print_text
  pop hl
  jp print_signed

mul16_text:
  .defb 22, 2, 0, "-3 x 5 = ", $FF
umul32_text:
  .defb 13, "60000 x 50000 = ", $FF
udiv16_text:
  .defb 13, "50000 / 300 = ", $FF
sdiv16_text:
  .defb 13, "-17 / 5 = ", $FF
rest_text:
  .defb ", rest ", $FF
.endmodule
