; Sample: Three-Byte Numbers
; Chapter: Arithmetic and Logic, "Carrying Across Bytes"

.module ThreeByteNumbers
title: .defb "Three-Byte Numbers", $FF

run:
  ld hl,first
  ld de,sum
  ld bc,3
  ldir
  ld hl,sum_text
  call print_text
  ld hl,first+2
  call print_number
  ld a,'+'
  call print_char
  ld hl,second+2
  call print_number
  ld a,'='
  call print_char

  ld de,second
  ld hl,sum
  ld b,3          ; three bytes
  or a            ; clear the carry: nothing comes in to the lowest byte
add24:
  ld a,(de)       ; a byte of one number
  adc a,(hl)      ; plus the byte of the other, plus the carry
  ld (hl),a       ; the sum replaces it
  inc de          ; the 16-bit inc leaves the flags alone,
  inc hl          ; so the carry survives to the next byte
  djnz add24      ; and so does djnz

  ld hl,sum+2
; Prints the three bytes that end at HL, the highest first.
print_number:
  ld b,3
  jp print_bcd    ; it prints two digits for each byte

first:
  .defb $FF, $FF, $01 ; $01FFFF, the lowest byte first
second:
  .defb $34, $12, $00 ; $001234
sum:
  .defs 3
sum_text:
  .defb 22, 2, 0, "In hexadecimal:", 13, 13, $FF
.endmodule
