; Sample: Six Digits from Two Ports
; Chapter: Talking to the Outside World, "Six Digits from Two Ports"
;
; Shows the numbers 1 to 6 with scan, which is in lib/display.kz80.asm. Choose Machine > SLOW Clock to see
; that only one digit is lit at a time. Fn ends it.

.module SixDigits
run:
  ld hl,numbers
  ld de,display
  ld bc,6
  ldir
main:
  call scan       ; stop calling it, and the display goes dark
  call leave_on_fn
  jr main

numbers:
  .defb $06, $5B, $4F, $66, $6D, $7D
.endmodule
