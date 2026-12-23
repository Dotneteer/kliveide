; Sample: What Key Is It?
; Chapter: Arithmetic and Logic, "Comparing: CP" and "Is It in the List?"
;
; Tells whether a key is a digit, with a range check in two instructions, and whether it is one of the five
; letters N, S, E, W and Q, with cpir.

.module WhatKeyIsIt
title: .defb "What Key Is It?", $FF

run:
  ld hl,text
  call print_text
next_key:
  call get_key
  cp ' '
  jp z,back_to_menu
  cp 13
  jr z,next_key
  push af
  ld hl,key_text
  call print_text
  pop af
  push af
  call print_char
  pop af
  push af
  call digit
  pop af
  call letter
  jr next_key

digit:
  sub '0'         ; A - '0': the digits '0' to '9' become 0 to 9
  cp 10           ; C is set only for 0 to 9
  ret nc
  push af
  ld hl,digit_text
  call print_text
  pop af
  jp print_byte

letter:
  ld hl,letters   ; where to look
  ld bc,5         ; how many bytes
  cpir
  ret nz          ; not one of our letters
  ld hl,letter_text ; found: BC = 0 for Q, 1 for W, up to 4 for N
  call print_text
  ld a,c
  jp print_byte
letters:
  .defm "NSEWQ"

text:
  .defb 22, 2, 0, "Press keys. SPACE ends.", $FF
key_text:
  .defb 22, 5, 0, "Key                             "
  .defb 22, 5, 4, $FF
digit_text:
  .defb ": a digit, its value is ", $FF
letter_text:
  .defb ": in the list, BC = ", $FF
.endmodule
