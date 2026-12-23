; Sample: Typing Digits
; Chapter: Rotating, Shifting and Bit Tricks, "Rotating Digits: RLD and RRD"
;
; Type digits, and rld shifts each into a number of four digits, as on a pocket calculator.

.module TypingDigits
title: .defb "Typing Digits", $FF

run:
  ld hl,0
  ld (number),hl
  ld hl,text
  call print_text
show_number:
  ld hl,place_text
  call print_text
  ld hl,number+1
  ld b,2
  call print_bcd
next_digit:
  call get_key
  cp ' '
  jp z,back_to_menu
  sub '0'
  cp 10
  jr nc,next_digit ; not a digit
; A = the digit typed; number: two bytes, the last two digits first
  ld hl,number    ; the low byte: the last two digits
  rld             ; the new digit in, the tens digit out into A
  inc hl
  rld             ; the tens digit in, the top digit out into A
  jr show_number

number:
  .defw 0
text:
  .defb 22, 2, 0, "Type digits. SPACE ends.", $FF
place_text:
  .defb 22, 5, 0, 19, 1, $FF
.endmodule
