; Sample: Searching a String
; Chapter: Arithmetic and Logic, "The Length of a String" and "CPI in a Loop of Your Own"

.module SearchingAString
title: .defb "Searching a String", $FF

run:
  ld hl,text
  call print_text
  ld hl,string
  call print_string
  ld hl,length_text
  call print_text
  ld hl,string
  call length
  push hl
  call print_dec
  ld hl,count_text
  call print_text
  pop bc          ; BC = the length
  ld hl,string
  ld a,'A'
  call count_byte
  ex de,hl
  jp print_dec

; HL = the address of the string. Returns HL = its length.
length:
  xor a           ; look for a 0; this also clears C
  ld b,a
  ld c,a          ; BC = 0: up to 65,536 bytes
  cpir
  ld hl,$FFFF
  sbc hl,bc       ; C is still 0
  ret

; A = the byte, HL = the block, BC = its length. Returns DE = the count.
count_byte:
  ld de,0
count:
  cpi             ; Z: a match; P/V: more bytes to come
  jr nz,no_match
  inc de          ; changes no flags, so P/V survives
no_match:
  jp pe,count     ; P/V is set: go on
  ret

print_string:
  ld a,(hl)
  or a
  ret z
  call print_char
  inc hl
  jr print_string

string:
  .defb "A BANANA AND AN APPLE", 0
text:
  .defb 22, 2, 0, $FF
length_text:
  .defb 13, 13, "Its length, by cpir: ", $FF
count_text:
  .defb 13, "How many As, by cpi: ", $FF
.endmodule
