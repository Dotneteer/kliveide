; Sample: One Press, One Digit
; Chapter: Talking to the Outside World, "Reading the Keypad"; rld is from "Rotating, Shifting and Bit
; Tricks", "Rotating Digits: RLD and RRD"
;
; Collects digits as a calculator does. The chapter describes the rule in words: after a key, wait until bit 5
; is 0 again. new_key, in lib/keypad.kz80.asm, does that. Type 0 to 9. Fn ends it.

.module TypingDigits
run:
  ld hl,0
  ld (number),hl
show_number:
  ld de,display+2 ; the four digits on the right
  ld a,(number+1)
  call two_digits
  ld a,(number)
  call two_digits
next_digit:
  call new_key
  cp KEY_FN
  jp z,back_to_menu
  cp 10
  jr nc,next_digit ; not a decimal digit
; A = the digit typed; number: two bytes, the last two digits first
  ld hl,number    ; the low byte: the last two digits
  rld             ; the new digit in, the tens digit out into A
  inc hl
  rld             ; the tens digit in, the top digit out into A
  jr show_number

number:
  .defw 0
.endmodule
