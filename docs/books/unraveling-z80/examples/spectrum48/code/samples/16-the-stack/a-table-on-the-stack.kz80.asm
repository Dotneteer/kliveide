; Sample: A Table on the Stack
; Chapter: The Stack, "Moving SP on Purpose"
;
; pop is the fastest way to read words, so the program lets SP walk through a table and adds its eight words.

.module ATableOnTheStack
title: .defb "A Table on the Stack", $FF

run:
  ld hl,text
  call print_text
  di              ; no interrupt may use this "stack"
  ld (restore+1),sp ; keep the real SP
  ld sp,table     ; the table is the stack now
  ld hl,0
  ld b,8
add_word:
  pop de          ; the next word
  add hl,de
  djnz add_word
restore:
  ld sp,0         ; the 0 has been replaced by the real SP
  ei
  jp print_dec

table:
  .defw 1, 10, 100, 1000, 10000, 2, 20, 200
text:
  .defb 22, 2, 0, "1+10+100+1000+10000+2+20+200", 13, "= ", $FF
.endmodule
