; Sample: Dividing by a Byte
; Chapter: Rotating, Shifting and Bit Tricks, "Dividing a Word by a Byte"
;
; The two examples of the chapter, one more, and a division by 0, which div16 does not
; notice. div16 is in lib/arithmetic.kz80.asm.

.module DividingByAByte
title: .defb "Dividing by a Byte", $FF

run:
  ld hl,text
  call print_text
  ld hl,12345
  ld e,10
  call show_division
  ld hl,300
  ld e,200
  call show_division
  ld hl,65535
  ld e,255
  call show_division
  ld hl,12345
  ld e,0
show_division:
  push hl
  push de
  call print_dec
  ld hl,by_text
  call print_text
  pop de
  push de
  ld a,e
  call print_byte
  ld a,'='
  call print_char
  pop de
  pop hl
  call div16
  push af
  call print_dec
  ld hl,rest_text
  call print_text
  pop af
  call print_byte
  jp new_line

text:
  .defb 22, 2, 0, $FF
by_text:
  .defb "/", $FF
rest_text:
  .defb ", remainder ", $FF
.endmodule
